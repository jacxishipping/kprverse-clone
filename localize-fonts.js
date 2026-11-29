// Localize Google Fonts (Noto Sans JP/SC/TC) for full offline rendering.
const fs = require('fs');
const path = require('path');
const https = require('https');

const SITE = path.join(__dirname, 'public');
const ASSETS = path.join(SITE, '_assets');
const FONT_DIR = path.join(ASSETS, 'fonts.gstatic.com');
const CSS_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700;900&family=Noto+Sans+SC:wght@400;700;900&family=Noto+Sans+TC:wght@400;700;900&display=swap';
const OUT_CSS = path.join(ASSETS, 'google-fonts.css');

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode + ' ' + url)); return; }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    }).on('error', reject);
  });
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

function walk(dir, files = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, files); else files.push(p);
  }
  return files;
}

(async () => {
  let css = (await get(CSS_URL)).toString('utf8');

  // find gstatic font urls
  const urls = [...new Set([...css.matchAll(/https:\/\/fonts\.gstatic\.com\/[^)'"]+/g)].map(m => m[0]))];
  console.log('gstatic font files:', urls.length);
  for (const u of urls) {
    const rel = u.replace('https://fonts.gstatic.com/', '').split('?')[0];
    const dest = path.join(FONT_DIR, rel);
    try { await download(u, dest); css = css.split(u).join('/_assets/fonts.gstatic.com/' + rel); }
    catch (e) { console.error('font fail', u, e.message); }
  }

  fs.mkdirSync(ASSETS, { recursive: true });
  fs.writeFileSync(OUT_CSS, css);

  // rewrite references to googleapis css
  const targets = walk(SITE).filter(f => /\.(html|css|js)$/.test(f));
  let rewritten = 0;
  for (const f of targets) {
    const txt = fs.readFileSync(f, 'utf8');
    // match the full URL (with any &amp; variant)
    const re = /https:\/\/fonts\.googleapis\.com\/css2\?family=Noto\+Sans\+JP[^"')\s;]*/g;
    const out = txt.replace(re, '/_assets/google-fonts.css');
    if (out !== txt) { fs.writeFileSync(f, out); rewritten++; }
  }
  console.log('rewritten files:', rewritten);
})().catch(e => { console.error(e); process.exit(1); });
