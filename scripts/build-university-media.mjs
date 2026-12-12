/* Builds public/dc/universities-media.js: one campus photo and a short description for every built-in university,
   from Wikipedia and Wikimedia Commons (free images; the credit and licence travel with each picture).
   Run again whenever universities are added:  node scripts/build-university-media.mjs  */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const root = path.resolve(import.meta.dirname, '..')
const UA = 'SATAP-UniMedia/1.0 (educational site; https://satap.vercel.app)'
const src = fs.readFileSync(path.join(root, 'public/dc/universities-data.js'), 'utf8')
const ctx = { window: {} }
vm.runInNewContext(src, ctx)
const rows = ctx.window.UFQ_UNIS

async function j(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
      if (r.ok) return await r.json()
      if (r.status === 404) return null
    } catch (e) { /* retry */ }
    await new Promise((r) => setTimeout(r, 600 * (i + 1)))
  }
  return null
}

const GOOD = /campus|yard|aerial|quad|quadrangle|hall|library|tower|building|oval|panorama|view|entrance|gate|chapel|memorial|bell|green|plaza|court|front|main|skyline|dome|fountain|arch|lake|garden|clock|stadium/i
const BAD = /logo|seal|coat_of_arms|arms|flag|map|signature|portrait|president|statue|football|basketball|players|game|vs\.|team|commencement|graduation|protest|poster|diagram|chart|plaque|medal|crest|wordmark|icon|\.svg|\.pdf|\.tif|\.gif|student|professor|dean|nobel|alumn|band|rowing|crew|hockey|baseball|soccer|lacrosse|portrait|bust|grave|interior|lab\b|laboratory|medical_school|hospital|diploma|letter|1\d{3}_|map_of|secretary|members|lithograph|great_valley|filming|condo|(?:^|[_ (])1[0-9]{3}(?:[_. )]|$)|ca_\d{4}|[a-z]1[78]\d\d|auditorium_at|recital|liberated|zone|encampment|occupation|rally|march_|riot/i

function score(file, slugTokens) {
  const n = file.replace(/^File:/, '')
  if (BAD.test(n)) return -100
  if (!/\.(jpe?g|png|webp)$/i.test(n)) return -100
  let s = 0
  if (GOOD.test(n)) s += 4
  for (const t of slugTokens) if (t.length > 3 && n.toLowerCase().includes(t)) s += 3
  if (/panorama/i.test(n)) s -= 1
  return s
}

async function titleFor(name) {
  const s = await j('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(name.replace(/ /g, '_')) + '?redirect=true')
  if (s && s.type === 'standard') return s
  const o = await j('https://en.wikipedia.org/w/api.php?action=opensearch&limit=1&format=json&search=' + encodeURIComponent(name))
  const t = o && o[1] && o[1][0]
  return t ? await j('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(t.replace(/ /g, '_'))) : null
}

const strip = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const out = {}
const report = []
for (const r of rows) {
  const [slug, name, city, state] = r
  const sum = await titleFor(name)
  if (!sum) { report.push(slug + ': NO PAGE'); continue }
  const title = sum.title
  const ml = await j('https://en.wikipedia.org/api/rest_v1/page/media-list/' + encodeURIComponent(title.replace(/ /g, '_')))
  const tokens = [slug, ...name.toLowerCase().split(/[^a-z]+/)].filter((t) => t.length > 3 && !/university|college|institute|technology/.test(t))
  const files = ((ml && ml.items) || []).filter((i) => i.type === 'image').map((i) => i.title)
  const ranked = files.map((f, idx) => ({ f, s: score(f, tokens) - idx * 0.05 })).filter((x) => x.s > -50).sort((a, b) => b.s - a.s).slice(0, 8)
  let pick = null
  if (ranked.length) {
    const info = await j('https://en.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=900&titles=' + encodeURIComponent(ranked.map((x) => x.f).join('|')))
    const pages = info && info.query && info.query.pages ? Object.values(info.query.pages) : []
    const byTitle = {}
    pages.forEach((p) => { if (p.imageinfo && p.imageinfo[0]) byTitle[p.title] = p.imageinfo[0] })
    for (const x of ranked) {
      const ii = byTitle[x.f.replace(/_/g, ' ')] || byTitle[x.f]
      if (!ii || !ii.thumburl) continue
      if (ii.width < 1100 || ii.width / ii.height < 1.25) continue
      const lic = strip(ii.extmetadata && ii.extmetadata.LicenseShortName && ii.extmetadata.LicenseShortName.value)
      if (/non-?commercial|fair use|all rights/i.test(lic)) continue
      pick = {
        img: ii.thumburl.replace(/\?.*$/, ''),
        credit: strip(ii.extmetadata && ii.extmetadata.Artist && ii.extmetadata.Artist.value).slice(0, 80) || 'Wikimedia Commons',
        license: lic || 'CC',
        page: ii.descriptionshorturl || ii.descriptionurl,
      }
      break
    }
  }
  out[slug] = {
    img: pick ? pick.img : '', credit: pick ? pick.credit : '', license: pick ? pick.license : '', imgPage: pick ? pick.page : '',
    desc: sum.description || '',
    about: (sum.extract || '').split(/(?<=[.!?])\s+/).slice(0, 3).join(' ').slice(0, 520),
    lat: sum.coordinates ? Math.round(sum.coordinates.lat * 1e4) / 1e4 : null,
    lon: sum.coordinates ? Math.round(sum.coordinates.lon * 1e4) / 1e4 : null,
    wiki: sum.content_urls && sum.content_urls.desktop ? sum.content_urls.desktop.page : '',
  }
  report.push(slug + ': ' + (pick ? 'photo' : 'NO PHOTO') + ' | ' + title)
  await new Promise((r) => setTimeout(r, 120))
}
fs.writeFileSync(
  path.join(root, 'public/dc/universities-media.js'),
  '/* Campus photos and descriptions from Wikipedia / Wikimedia Commons (built by scripts/build-university-media.mjs). Each photo keeps its credit and licence. */\nwindow.UFQ_UNI_MEDIA = ' + JSON.stringify(out) + ';\n'
)
console.log(report.join('\n'))
console.log('photos:', Object.values(out).filter((v) => v.img).length, '/', rows.length)
