// checks every authored Desmos way in real Desmos: the value of v must equal the known answer
import fs from 'fs';
import { chromium } from '/private/tmp/claude-501/-Users-macbookm3-Movies-Ufqwebapp/2b4c3d2c-e804-4ae9-b797-d647e2747299/scratchpad/harness.mjs';
const dir = new URL('.', import.meta.url).pathname;
const ans = JSON.parse(fs.readFileSync(dir + 'answers.json', 'utf8'));
const files = fs.readdirSync(dir + 'src').filter((f) => f.endsWith('.json'));
const only = process.argv[2] ? new Set(process.argv.slice(2).map((f) => f)) : null;
const b = await chromium.launch({ executablePath: '/Users/macbookm3/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
const p = await b.newPage();
await p.setContent('<div id=c style="width:500px;height:400px"></div>');
await p.addScriptTag({ url: 'https://www.desmos.com/api/v1.9/calculator.js?apiKey=dcb31709b452b1cf9dc26972add0fda6' });
const results = {};
for (const f of files) {
  if (only && !only.has(f)) continue;
  const list = JSON.parse(fs.readFileSync(dir + 'src/' + f, 'utf8'));
  const out = await p.evaluate(async ({ list, ans }) => {
    const res = [];
    const c = Desmos.GraphingCalculator(document.getElementById('c'), { expressions: true });
    for (const e of list) {
      c.setBlank();
      c.setExpressions(e.l.map((latex, k) => ({ id: 'e' + k, latex: typeof latex === 'string' ? latex : latex.latex })));
      const h = c.HelperExpression({ latex: e.v });
      let val = NaN;
      for (let t = 0; t < 40; t++) { await new Promise((r) => setTimeout(r, 25)); val = h.numericValue; if (typeof val === 'number' && !isNaN(val)) break; }
      const want = ans[e.i] || [];
      const ok = want.some((w) => Math.abs(val - w) <= 1e-6 * Math.max(1, Math.abs(w)));
      // an expression that Desmos cannot parse is an error
      const bad = Object.values(c.expressionAnalysis || {}).some((a) => a && a.isError);
      res.push({ i: e.i, ok, val, want, bad });
      h.unobserve && 0;
    }
    return res;
  }, { list, ans });
  out.forEach((r) => { results[r.i] = r; });
}
fs.writeFileSync(dir + 'results.json', JSON.stringify(results));
const bad = Object.values(results).filter((r) => !r.ok);
console.log('checked', Object.keys(results).length, 'wrong', bad.length);
bad.slice(0, 60).forEach((r) => console.log(r.i, 'got', r.val, 'want', JSON.stringify(r.want)));
await b.close();
