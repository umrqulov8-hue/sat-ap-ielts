// <ufq-math text="..."> for the design pages: question text from the bank (HTML with $latex$) shown as real,
// textbook-style math (KaTeX). Built to public/dc/math.js by vite.math.config.js.
import katex from 'katex'

const ALLOWED = new Set(['P', 'BR', 'DIV', 'SPAN', 'B', 'I', 'EM', 'STRONG', 'U', 'SUB', 'SUP', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'UL', 'OL', 'LI'])
const ENTITIES = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }
const decode = s => s.replace(/&(lt|gt|amp|quot|#39|nbsp);/g, m => ENTITIES[m])
const escHtml = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])

// Rebuild the markup keeping only plain formatting tags and centering; everything else becomes text.
function clean(node, out) {
  for (const child of node.childNodes) {
    if (child.nodeType === 3) { out.appendChild(document.createTextNode(child.nodeValue)); continue }
    if (child.nodeType !== 1) continue
    if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue
    if (child.tagName === 'IMG') {
      const src = child.getAttribute('src') || ''
      if (/^(https:|\/|data:image\/)/.test(src)) { const img = document.createElement('img'); img.src = src; img.alt = child.getAttribute('alt') || ''; img.style.cssText = 'display:block;max-width:100%;max-height:300px;margin:.6em auto'; out.appendChild(img) }
      continue
    }
    if (!ALLOWED.has(child.tagName)) { clean(child, out); continue }
    const el = document.createElement(child.tagName)
    if (/text-align\s*:\s*center/i.test(child.getAttribute('style') || '') || child.getAttribute('align') === 'center') el.style.textAlign = 'center'
    clean(child, el)
    out.appendChild(el)
  }
}

export function toHtml(raw) {
  let s = String(raw ?? '')
  // Protect escaped currency dollar signs (\$) before tokenizing math delimiters
  s = s.replace(/\\\$/g, '\uE000')
  // Normalize accidental single-to-double delimiter mismatches like $(x-1)=0$$
  s = s.replace(/(^|[^$])\$([^$\n]+?)\$\$(?!\$)/gm, '$1$$$$$2$$$$')
  // Wrap a bare LaTeX expression (e.g. a fraction answer without $ signs)
  if (!s.includes('$') && (/\\(d?frac|tfrac|sqrt|cdot|pi|le|leq|ge|geq|ne|neq|pm|mp|times|div|overline|underline|begin|left|right|sin|cos|tan|theta|alpha|beta|circ|degree|infty|approx)\b/.test(s) || /\^\s*\{?\\circ\}?/.test(s))) {
    s = '$' + s + '$'
  }

  // Extract all math regions BEFORE HTML parsing and newline conversion so multiline blocks (e.g. cases) stay intact
  const tokens = []
  const stash = (tex, display) => {
    const idx = tokens.length
    tokens.push({ tex, display })
    return `@@UFQM${idx}@@`
  }
  s = s
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => stash(tex, true))
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => stash(tex, true))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => stash(tex, false))
    .replace(/\$([^$]+?)\$/g, (_, tex) => stash(tex, false))

  // Clean remaining non-math prose: markdown bold, literal $ currency, and newlines outside tables/lists
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>')
  s = s.replace(/\uE000/g, '$')
  s = s.replace(/\\?displaystyle\b\s*/g, '')

  if (!/<(p|br|div)\b/i.test(s)) {
    const blocks = []
    s = s.replace(/<(table|ul|ol)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => {
      blocks.push(m)
      return `@@UFQB${blocks.length - 1}@@`
    })
    s = s.replace(/^\n+|\n+$/g, '').replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>')
    s = s.replace(/@@UFQB(\d+)@@/g, (_, i) => blocks[Number(i)]).replace(/(<\/(?:table|ul|ol)>)(?:<br>\s*)+/gi, '$1')
  }

  const doc = new DOMParser().parseFromString('<body>' + s + '</body>', 'text/html')
  const box = document.createElement('div')
  clean(doc.body, box)

  return box.innerHTML.replace(/@@UFQM(\d+)@@/g, (_, i) => {
    const tok = tokens[Number(i)]
    if (!tok) return ''
    const cleanTex = decode(tok.tex).replace(/\uE000/g, '\\$').replace(/\\displaystyle\b\s*/g, '').trim()
    const expr = tok.display ? cleanTex : '\\displaystyle ' + cleanTex
    try {
      return katex.renderToString(expr, { displayMode: tok.display, throwOnError: false, output: 'html', trust: false, strict: 'ignore' })
    } catch {
      return escHtml(cleanTex)
    }
  })
}

class UfqMath extends HTMLElement {
  static get observedAttributes() { return ['text'] }
  connectedCallback() { this.draw() }
  attributeChangedCallback() { this.draw() }
  draw() {
    const raw = this.getAttribute('text') || ''
    if (raw.startsWith('{{') || raw === this._raw) return
    this._raw = raw
    this.innerHTML = toHtml(raw)
  }
}
if (!customElements.get('ufq-math')) customElements.define('ufq-math', UfqMath)
