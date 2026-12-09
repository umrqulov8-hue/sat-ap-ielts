const MODEL = 'openai/gpt-4o-mini'
const MAX_PROMPT_LENGTH = 24000

export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return response.status(405).json({ error: 'Only POST requests are supported.' })
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY
  const providerKey = process.env.OPENROUTER_API_KEY
  const accessToken = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1]

  if (!supabaseUrl || !supabaseKey) {
    return response.status(503).json({ error: 'Sign-in is unavailable right now.' })
  }
  if (!accessToken) {
    return response.status(401).json({ error: 'Sign in to use AI help.' })
  }

  try {
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    })
    if (!authResponse.ok) {
      return response.status(401).json({ error: 'Your session has expired. Sign in again.' })
    }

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
      return response.status(502).json({ error: 'The AI service is not responding right now.' })
    }

    const result = await providerResponse.json()
    const content = result.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content) {
      return response.status(502).json({ error: 'The AI service returned an empty answer.' })
    }
    return response.status(200).json({ content })
  } catch (error) {
    console.error('AI function request failed:', error?.name || 'Error')
    return response.status(502).json({ error: 'Lost connection to the AI service. Try again later.' })
  }
}
