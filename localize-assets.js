// Scan mirrored site, download external assets (Storyblok CDN), rewrite refs to local /_assets/...
const fs = require('fs');
const path = require('path');
const https = require('https');

const SITE = path.join(__dirname, 'public');
const ASSETS_DIR = path.join(SITE, '_assets');
const EXTERNAL_HOSTS = ['a.storyblok.com'];
const TEXT_EXTS = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml', '.webmanifest']);

function walk(dir, files = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, files);
    else files.push(p);
  }
  return files;
}

function findExternalUrls(text) {
  const urls = new Set();
  const re = /https?:\/\/[^\s"'`)<>\\]+/g;
  let m;
  while ((m = re.exec(text))) {
    let u = m[0].replace(/[.,;]+$/, '');
    if (u.includes('${')) continue; // template placeholder
    let host;
    try { host = new URL(u).host; } catch { continue; }
    if (!EXTERNAL_HOSTS.includes(host)) continue;
    urls.add(u);
  }
  return urls;
}

function localName(u) {
  const url = new URL(u);
  // strip query for stable filename
  let p = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  // sanitize
  p = p.split('/').map(seg => seg.replace(/[^a-zA-Z0-9._-]/g, '_')).join('/');
  return path.posix.join('_assets', url.host, p);
}

function download(u, dest) {
  return new Promise((resolve, reject) => {
    // strip query for download (original asset)
    const clean = u.split('#')[0];
    https.get(clean, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        download(new URL(res.headers.location, clean).href, dest).then(resolve, reject);
        res.resume();
        return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`HTTP ${res.statusCode} for ${clean}`)); return; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

(async () => {
  const files = walk(SITE);
  // gather urls from text files, skipping our own output dir
  const texts = new Map();
  const allUrls = new Set();
  for (const f of files) {
    if (f.startsWith(ASSETS_DIR)) continue;
    if (!TEXT_EXTS.has(path.extname(f).toLowerCase())) continue;
    let content;
    try { content = fs.readFileSync(f, 'utf8'); } catch { continue; }
    texts.set(f, content);
    for (const u of findExternalUrls(content)) allUrls.add(u);
  }

  // Also match URLs split with query strings: remember variants map -> clean base
  const baseToVariants = new Map(); // baseUrl(no query/hash) -> Set(original strings)
  for (const u of allUrls) {
    const base = u.split('#')[0].split('?')[0];
    if (!baseToVariants.has(base)) baseToVariants.set(base, new Set());
    baseToVariants.get(base).add(u);
  }

  console.log(`Found ${baseToVariants.size} unique external asset URLs`);

  // download
  const replacements = []; // {original, local}
  let ok = 0, fail = 0;
  for (const [base, variants] of baseToVariants) {
    const local = localName(base);
    const dest = path.join(SITE, local);
    try {
      if (!fs.existsSync(dest)) await download(base, dest);
      ok++;
    } catch (e) {
      fail++;
      console.error('FAILED', base, e.message);
      continue;
    }
    // rewrite every original variant string to local public path
    for (const v of variants) {
      replacements.push({ original: v, local: '/' + local });
    }
    // also rewrite bare base occurrences
    replacements.push({ original: base, local: '/' + local });
  }

  // apply replacements (longest first to avoid partial overlaps)
  replacements.sort((a, b) => b.original.length - a.original.length);
  for (const [f, content] of texts) {
    let out = content;
    for (const r of replacements) {
      if (out.includes(r.original)) out = out.split(r.original).join(r.local);
    }
    if (out !== content) fs.writeFileSync(f, out);
  }

  console.log(`Downloaded OK: ${ok}, failed: ${fail}`);
})().catch(e => { console.error(e); process.exit(1); });
