const MODEL = 'openai/gpt-4o-mini'
const MAX_PROMPT_LENGTH = 24000

function serviceHeaders(serviceKey) {
  const key = serviceKey.trim()
  const isSecret = key.startsWith('sb_secret_')
  return isSecret ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }
}

/* Waits for the insert (at most 2 s) before the answer is sent: Vercel may stop the function
   as soon as the response is out, which would lose a fire-and-forget write. Never throws. */
async function logAiUsage(supabaseUrl, serviceKey, payload) {
  if (!supabaseUrl || !serviceKey || !payload?.user_id) return
  try {
    const baseUrl = supabaseUrl.replace(/\/+$/, '')
    await fetch(`${baseUrl}/rest/v1/ai_usage`, {
      method: 'POST',
      headers: {
        ...serviceHeaders(serviceKey),
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2000),
    })
  } catch {
    // Ignore logging errors so AI responses are never affected
  }
}

async function isOverDailyCap(supabaseUrl, serviceKey, userId) {
  if (!supabaseUrl || !serviceKey || !userId) return false
  let dailyLimit = Number(process.env.AI_DAILY_LIMIT) || 200
  const baseUrl = supabaseUrl.replace(/\/+$/, '')
  const headers = serviceHeaders(serviceKey)

  try {
    const roleRes = await fetch(
      `${baseUrl}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(userId)}`,
      { headers, signal: AbortSignal.timeout(4000) }
    )
    if (roleRes.ok) {
      const rows = await roleRes.json()
      const role = Array.isArray(rows) ? rows[0]?.role : rows?.role
      if (role === 'admin' || role === 'owner') return false
    }

    try {
      const limRes = await fetch(
        `${baseUrl}/rest/v1/site_settings?key=eq.ai_daily_limit&select=value`,
        { headers, signal: AbortSignal.timeout(2500) }
      )
      if (limRes.ok) {
        const limRows = await limRes.json()
        const v = Array.isArray(limRows) ? limRows[0]?.value : limRows?.value
        if (v && Number(v.limit) > 0) dailyLimit = Number(v.limit)
      }
    } catch { /* fallback to env */ }

    const todayStart = new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z'
    const countRes = await fetch(
      `${baseUrl}/rest/v1/ai_usage?select=id&user_id=eq.${encodeURIComponent(userId)}&created_at=gte.${encodeURIComponent(todayStart)}&limit=1`,
      {
        headers: { ...headers, Prefer: 'count=exact' },
        signal: AbortSignal.timeout(4000),
      }
    )
    if (!countRes.ok) return false
    const contentRange = countRes.headers.get('content-range') || ''
    const total = Number(contentRange.split('/')[1])
    return Number.isFinite(total) && total >= dailyLimit
  } catch {
    return false
  }
}

export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return response.status(405).json({ error: 'Only POST requests are supported.' })
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  const providerKey = process.env.OPENROUTER_API_KEY
  const accessToken = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1]

  if (!supabaseUrl || !supabaseKey) {
    return response.status(503).json({ error: 'Sign-in is unavailable right now.' })
  }
  if (!accessToken) {
    return response.status(401).json({ error: 'Sign in to use AI help.' })
  }

  let userId = ''
  const feature = String(request.body?.purpose || request.body?.feature || 'general').slice(0, 64)

  try {
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    })
    if (!authResponse.ok) {
      return response.status(401).json({ error: 'Your session has expired. Sign in again.' })
    }
    const authUser = await authResponse.json()
    userId = authUser?.id || ''

    if (!providerKey) {
      return response.status(503).json({ error: 'The AI service is not set up yet. Try again later.' })
    }

    const { systemPrompt, prompt, imageUrl, maxTokens = 1000 } = request.body || {}
    if (typeof systemPrompt !== 'string' || typeof prompt !== 'string' || !prompt.trim()) {
      return response.status(400).json({ error: 'The AI request is incomplete.' })
    }
    if (systemPrompt.length > 4000 || prompt.length > MAX_PROMPT_LENGTH) {
      return response.status(413).json({ error: 'The AI request is too large.' })
    }

    if (await isOverDailyCap(supabaseUrl, serviceKey, userId)) {
      return response.status(429).json({ error: 'Daily AI limit reached, try again tomorrow.' })
    }

    let safeImageUrl = ''
    if (typeof imageUrl === 'string' && imageUrl.trim()) {
      const raw = imageUrl.trim()
      if (/^https?:\/\//i.test(raw)) safeImageUrl = raw
      else if (raw.startsWith('/') && request.headers.host) safeImageUrl = `https://${request.headers.host}${raw}`
    }

    const userContent = safeImageUrl
      ? [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: safeImageUrl } },
        ]
      : prompt

    const providerResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${providerKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://ufq-sat.vercel.app',
        'X-Title': 'UFQ',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
        temperature: 0.4,
        max_tokens: Math.max(1, Math.min(Number(maxTokens) || 1000, 2000)),
      }),
      signal: AbortSignal.timeout(45000),
    })
    if (!providerResponse.ok) {
      console.error('AI provider request failed:', providerResponse.status)
      await logAiUsage(supabaseUrl, serviceKey, {
        user_id: userId,
        feature,
        model: MODEL,
        prompt_tokens: 0,
        completion_tokens: 0,
        ok: false,
      })
      return response.status(502).json({ error: 'The AI service is not responding right now.' })
    }

    const result = await providerResponse.json()
    const content = result.choices?.[0]?.message?.content
    const promptTokens = Number(result?.usage?.prompt_tokens) || 0
    const completionTokens = Number(result?.usage?.completion_tokens) || 0

    if (typeof content !== 'string' || !content) {
      await logAiUsage(supabaseUrl, serviceKey, {
        user_id: userId,
        feature,
        model: MODEL,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        ok: false,
      })
      return response.status(502).json({ error: 'The AI service returned an empty answer.' })
    }

    await logAiUsage(supabaseUrl, serviceKey, {
      user_id: userId,
      feature,
      model: MODEL,
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      ok: true,
    })
    return response.status(200).json({ content })
  } catch (error) {
    console.error('AI function request failed:', error?.name || 'Error')
    await logAiUsage(supabaseUrl, serviceKey, {
      user_id: userId,
      feature,
      model: MODEL,
      prompt_tokens: 0,
      completion_tokens: 0,
      ok: false,
    })
    return response.status(502).json({ error: 'Lost connection to the AI service. Try again later.' })
  }
}
