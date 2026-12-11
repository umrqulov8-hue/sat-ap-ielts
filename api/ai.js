const MODEL = 'openai/gpt-4o-mini'
const MAX_PROMPT_LENGTH = 24000

const MISTAKE_TYPES = ['Calculation', 'Misread', "Didn't know", 'Ran out of time', 'Guessed wrong']

const PURPOSE_CONFIG = {
  similar_question: {
    maxTokens: 600,
    systemPrompt: [
      'You are an expert Digital SAT question writer.',
      'Given a missed SAT question (skill, domain, difficulty, stem), write ONE brand-new practice question testing the same skill at the same difficulty.',
      'Do NOT copy the original question or numbers.',
      'Return ONLY valid JSON with no markdown fences and no extra text:',
      '{"stem":"...","options":["A","B","C","D"],"correct_index":0,"answer":"...","explanation":"..."}',
      'Rules:',
      '- For multiple choice: "options" must have exactly 4 distinct non-empty strings, "correct_index" is 0..3, and "answer" equals options[correct_index].',
      '- For Math grid-in (student-produced response): "options" is [], "correct_index" is 0, and "answer" is a single clean number or fraction (e.g. "12", "3/4", "-2.5").',
      '- Keep "explanation" concise (1-3 sentences) and mathematically/grammatically verified.'
    ].join('\n'),
  },
  result_summary: {
    maxTokens: 450,
    systemPrompt: [
      'You are an expert Digital SAT tutor.',
      'Given a student\'s anonymized mock test summary (domain accuracy, missed skills, and timing), provide exactly 3 priorities.',
      'For each priority, state the issue and give 1 concrete, specific action for their next study session.',
      'Keep the total response under 220 words, clear and encouraging, using numbered items (1., 2., 3.).'
    ].join('\n'),
  },
  mistake_type: {
    maxTokens: 150,
    systemPrompt: [
      'You classify why a student missed an SAT question.',
      'Choose EXACTLY ONE label from: Calculation, Misread, Didn\'t know, Ran out of time, Guessed wrong.',
      'Return ONLY valid JSON: {"mistake_type":"...","reason":"..."} with a 1-sentence reason.'
    ].join('\n'),
  },
  text_summary: {
    maxTokens: 300,
    systemPrompt: [
      'You are a concise reading tutor.',
      'Summarize the provided public-domain or Creative Commons text excerpt in about 120 words.',
      'Focus on the main events, ideas, and tone. Do not invent details outside the excerpt.'
    ].join('\n'),
  },
  personal_statement: {
    maxTokens: 600,
    systemPrompt: [
      'You are a college admissions essay coach.',
      'Review the student\'s personal statement draft and return ONLY valid JSON with no markdown fences:',
      '{"clarity":"...","specificity":"...","story":"...","length":"...","grammar":"...","suggested_edits":[{"original":"...","suggestion":"...","why":"..."}]}',
      'Rules:',
      '- Give brief, constructive notes (1-2 sentences each) for clarity, specificity, story, length, and grammar.',
      '- Provide AT MOST 3 items in "suggested_edits", each targeting a single sentence from the draft.',
      '- NEVER rewrite the whole essay.'
    ].join('\n'),
  },
}

function evalSimpleNumeric(raw) {
  const s = String(raw == null ? '' : raw).trim().replace(/,/g, '')
  if (!s) return null
  if (!/^[0-9+\-*/().\s]+$/.test(s)) return null
  try {
    const val = Function('"use strict"; return (' + s + ')')()
    return typeof val === 'number' && Number.isFinite(val) ? val : null
  } catch {
    return null
  }
}

function parseJsonObject(raw) {
  let s = String(raw || '').trim()
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  const first = s.indexOf('{')
  const last = s.lastIndexOf('}')
  if (first >= 0 && last > first) s = s.slice(first, last + 1)
  return JSON.parse(s)
}

function validateSimilarQuestion(rawContent, isMath) {
  let parsed
  try {
    parsed = parseJsonObject(rawContent)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null

  const stem = typeof parsed.stem === 'string' ? parsed.stem.trim() : ''
  const explanation = typeof parsed.explanation === 'string' ? parsed.explanation.trim() : ''
  if (stem.length < 10 || explanation.length < 5) return null

  const rawOpts = Array.isArray(parsed.options) ? parsed.options : []
  const options = rawOpts.map((o) => String(o == null ? '' : o).trim()).filter(Boolean)
  let correctIndex = Number(parsed.correct_index)
  let answer = String(parsed.answer == null ? '' : parsed.answer).trim()

  if (options.length === 4) {
    if (new Set(options.map((o) => o.toLowerCase())).size < 4) return null
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) return null
    if (!answer) answer = options[correctIndex]
    if (isMath) {
      const optNum = evalSimpleNumeric(options[correctIndex])
      const ansNum = evalSimpleNumeric(answer)
      if (optNum !== null && ansNum !== null && Math.abs(optNum - ansNum) > 1e-6) {
        return null
      }
    }
  } else if (rawOpts.length === 0) {
    correctIndex = 0
    if (!answer) return null
    if (isMath) {
      const ansNum = evalSimpleNumeric(answer)
      if (ansNum === null) return null
    }
  } else {
    return null
  }

  return { stem, options, correct_index: correctIndex, answer, explanation }
}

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
  const rawPurpose = String(request.body?.purpose || '').trim()
  const purpose = Object.prototype.hasOwnProperty.call(PURPOSE_CONFIG, rawPurpose) ? rawPurpose : 'general'
  const feature = (purpose !== 'general' ? purpose : String(request.body?.feature || 'general')).slice(0, 64)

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

    const { systemPrompt, prompt, imageUrl, maxTokens = 1000, isMath } = request.body || {}
    const cfg = PURPOSE_CONFIG[purpose]
    const resolvedSystemPrompt = cfg ? cfg.systemPrompt : systemPrompt
    const resolvedMaxTokens = cfg
      ? Math.max(1, Math.min(Number(maxTokens) || cfg.maxTokens, cfg.maxTokens))
      : Math.max(1, Math.min(Number(maxTokens) || 1000, 2000))

    if (typeof resolvedSystemPrompt !== 'string' || typeof prompt !== 'string' || !prompt.trim()) {
      return response.status(400).json({ error: 'The AI request is incomplete.' })
    }
    if (resolvedSystemPrompt.length > 4000 || prompt.length > MAX_PROMPT_LENGTH) {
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
          { role: 'system', content: resolvedSystemPrompt },
          { role: 'user', content: userContent },
        ],
        temperature: purpose === 'mistake_type' ? 0.2 : 0.4,
        max_tokens: resolvedMaxTokens,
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

    if (purpose === 'similar_question') {
      const mathHint = Boolean(isMath) || /\bmath\b/i.test(prompt.slice(0, 240))
      const question = validateSimilarQuestion(content, mathHint)
      if (!question) {
        await logAiUsage(supabaseUrl, serviceKey, {
          user_id: userId,
          feature,
          model: MODEL,
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          ok: false,
        })
        return response.status(422).json({ error: "Couldn't make a reliable one, try again." })
      }
      await logAiUsage(supabaseUrl, serviceKey, {
        user_id: userId,
        feature,
        model: MODEL,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        ok: true,
      })
      return response.status(200).json({ content: JSON.stringify(question), question })
    }

    if (purpose === 'mistake_type') {
      try {
        const parsed = parseJsonObject(content)
        const label = MISTAKE_TYPES.find((t) => t.toLowerCase() === String(parsed?.mistake_type || '').trim().toLowerCase())
        if (label) {
          const normalized = { mistake_type: label, reason: String(parsed?.reason || '').trim().slice(0, 200) }
          await logAiUsage(supabaseUrl, serviceKey, {
            user_id: userId,
            feature,
            model: MODEL,
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            ok: true,
          })
          return response.status(200).json({ content: JSON.stringify(normalized), ...normalized })
        }
      } catch { /* fall through with raw content */ }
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
