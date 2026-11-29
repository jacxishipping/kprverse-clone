// Render every page in headless Chrome, capture local 404s, download missing files from origin, repeat.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

const SITE = path.join(__dirname, 'public');
const ORIGIN = 'https://kprverse.com';
const PORT = 3999;
const PAGES = ['/', '/about', '/gallery', '/journal', '/media', '/protocol',
  '/journal/our-origin-story', '/legal/legal-license', '/legal/privacy-policy', '/legal/terms-of-service'];

// --- tiny static server (reuse logic from server.js) ---
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.ktx2':'application/octet-stream','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream','.wasm':'application/wasm','.hdr':'application/octet-stream','.zip':'application/zip','.txt':'text/plain'};
function resolveFile(urlPath) {
  let p; try { p = decodeURIComponent(urlPath); } catch { p = urlPath; }
  p = p.split('?')[0].split('#')[0];
  const safe = path.normalize(p).replace(/^([/\\])+/, '').replace(/\.\.(?=[/\\]|$)/g, '');
  const base = path.join(SITE, safe);
  const cands = [];
  if (p.endsWith('/')) cands.push(path.join(base, 'index.html'));
  cands.push(base);
  if (!path.extname(base)) { cands.push(base + '.html'); cands.push(path.join(base, 'index.html')); }
  for (const c of cands) { try { const st = fs.statSync(c); if (st.isFile()) return c; if (st.isDirectory() && fs.existsSync(path.join(c,'index.html'))) return path.join(c,'index.html'); } catch {} }
  return null;
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      // Nuxt returns SPA HTML (200) for unknown routes; don't save it as an asset.
      const ctype = (res.headers['content-type'] || '').toLowerCase();
      const wantsHtml = /\.html?(\?|#|$)/i.test(dest);
      if (ctype.includes('text/html') && !wantsHtml) { res.resume(); reject(new Error('HTML response, not an asset')); return; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

(async () => {
  const server = http.createServer((req, res) => {
    const f = resolveFile(req.url);
    if (!f) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(PORT, r));

  const puppeteer = require('puppeteer');
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--ignore-certificate-errors'] });

  const ROUNDS = 4;
  for (let round = 1; round <= ROUNDS; round++) {
    const missing = new Set();
    for (const pg of PAGES) {
      const page = await browser.newPage();
      page.on('response', r => {
        if (r.status() === 404 && r.url().startsWith('http://localhost:' + PORT)) {
          const u = new URL(r.url());
          missing.add(decodeURIComponent(u.pathname));
        }
      });
      try {
        await page.goto('http://localhost:' + PORT + pg, { waitUntil: 'networkidle2', timeout: 45000 });
        await new Promise(r => setTimeout(r, 2500));
      } catch {}
      await page.close();
    }
    console.log(`round ${round}: ${missing.size} unique missing local resources`);
    if (missing.size === 0) break;
    let got = 0;
    for (const p of [...missing].sort()) {
      const dest = path.join(SITE, p.replace(/^\/+/, ''));
      try { await download(ORIGIN + p, dest); got++; } catch {}
    }
    console.log(`  downloaded ${got} from origin`);
    if (got === 0) break;
  }

  await browser.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
