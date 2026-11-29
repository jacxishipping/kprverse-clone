// Download root-relative assets referenced inside JS (wget can't see them).
const fs = require('fs');
const path = require('path');
const https = require('https');

const SITE = path.join(__dirname, 'public');
const NUXT = path.join(SITE, '_nuxt');
const ORIGIN = 'https://kprverse.com';
const EXT = '(mp3|wav|ogg|mp4|webm|mov|png|jpg|jpeg|svg|webp|avif|woff2?|ttf|otf|json|ktx2|hdr|exr|glb|gltf|bin|wasm|zip)';

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      const ctype = (res.headers['content-type'] || '').toLowerCase();
      if (ctype.includes('text/html')) { res.resume(); reject(new Error('HTML response, not an asset')); return; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

(async () => {
  const re = new RegExp('["\'`/](/[a-zA-Z0-9_./-]+\\.' + EXT + ')', 'gi');
  const refs = new Set();
  for (const f of fs.readdirSync(NUXT)) {
    if (!f.endsWith('.js')) continue;
    const txt = fs.readFileSync(path.join(NUXT, f), 'utf8');
    let m;
    while ((m = re.exec(txt))) refs.add(m[1].split('#')[0].split('?')[0]);
  }
  // also scan html/css at site root
  function walk(dir, files = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, files); else files.push(p);
    }
    return files;
  }
  for (const f of walk(SITE)) {
    if (f.startsWith(NUXT)) continue;
    if (!/\.(html|css)$/.test(f)) continue;
    const txt = fs.readFileSync(f, 'utf8');
    let m;
    while ((m = re.exec(txt))) refs.add(m[1].split('#')[0].split('?')[0]);
  }

  let ok = 0, skipped = 0, failed = 0;
  for (const ref of [...refs].sort()) {
    const dest = path.join(SITE, ref);
    if (fs.existsSync(dest)) { skipped++; continue; }
    try { await download(ORIGIN + ref, dest); ok++; }
    catch (e) { failed++; /* not every match is a real file */ }
  }
  console.log(`downloaded: ${ok}, already present: ${skipped}, unavailable: ${failed}`);
})().catch(e => { console.error(e); process.exit(1); });
