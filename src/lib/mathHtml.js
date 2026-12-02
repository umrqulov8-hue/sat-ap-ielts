import katex from 'katex'

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }
const decode = s => s.replace(/&(lt|gt|amp|quot|#39|nbsp);/g, m => ENTITIES[m])

const MATH_TOKEN = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$<]+?)\$/g

/**
 * Turn $latex$ and $$latex$$ segments of an ALREADY SAFE html string into KaTeX markup.
 * Call it on the output of sanitizeHtml()/escapeHTML(), never on raw input:
 * KaTeX output is trusted (throwOnError:false, trust:false), the surrounding
 * text is not.
 */
export function renderMath(safeHtml) {
  if (!safeHtml || typeof safeHtml !== 'string') return safeHtml || ''
  if (!safeHtml.includes('$') && !safeHtml.includes('\\(') && !safeHtml.includes('\\[')) return safeHtml
  let s = safeHtml.replace(/\\\$/g, '\uE000').replace(/(^|[^$])\$([^$\n]+?)\$\$(?!\$)/gm, '$1$$$$$2$$$$')
  s = s.replace(MATH_TOKEN, (whole, blockDollar, blockBracket, inlineParen, inlineDollar) => {
    const displayMode = blockDollar !== undefined || blockBracket !== undefined
    const tex = (blockDollar ?? blockBracket ?? inlineParen ?? inlineDollar ?? '').replace(/\uE000/g, '\\$')
    try {
      return katex.renderToString(decode(tex).trim(), { displayMode, throwOnError: false, output: 'html', trust: false, strict: 'ignore' })
    } catch {
      return whole
    }
  })
  return s.replace(/\uE000/g, '$')
}
