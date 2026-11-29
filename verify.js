// Crawl local server: fetch every page + referenced local asset, report broken links.
const http = require('http');

const BASE = 'http://localhost:' + (process.env.PORT || 3000);
const PAGES = ['/', '/about', '/gallery', '/journal', '/media', '/protocol',
  '/journal/our-origin-story', '/legal/legal-license', '/legal/privacy-policy', '/legal/terms-of-service'];

function get(url) {
  return new Promise((resolve) => {
    http.get(BASE + url, (res) => {
      res.resume();
      resolve({ url, status: res.statusCode });
    }).on('error', (e) => resolve({ url, status: 'ERR', error: e.message }));
  });
}

(async () => {
  // 1. fetch pages
  const pageResults = await Promise.all(PAGES.map(get));
  console.log('=== PAGES ===');
  for (const r of pageResults) console.log(r.status, r.url);

  // 2. collect local asset refs from all pages
  const refs = new Set();
  for (const p of PAGES) {
    const html = await new Promise((resolve) => {
      http.get(BASE + p, (res) => {
        let d = '';
        res.on('data', (c) => d += c);
        res.on('end', () => resolve(d));
      }).on('error', () => resolve(''));
    });
    const re = /(?:href|src|poster|data-src)="([^"]+)"|url\(["']?([^"')]+)["']?\)/g;
    let m;
    while ((m = re.exec(html))) {
      let ref = m[1] || m[2];
      if (!ref) continue;
      if (/^(https?:)?\/\//.test(ref) && !ref.startsWith(BASE)) continue; // external
      if (/^(data|mailto|tel|javascript|#)/.test(ref)) continue;
      if (ref.startsWith('//')) continue;
      // resolve relative
      const abs = new URL(ref, BASE + p).pathname;
      refs.add(abs);
    }
  }
  console.log(`\n=== checking ${refs.size} local asset refs from pages ===`);
  const results = await Promise.all([...refs].map(get));
  const broken = results.filter(r => r.status !== 200);
  console.log(`OK: ${results.length - broken.length}, broken: ${broken.length}`);
  for (const b of broken.slice(0, 50)) console.log('BROKEN', b.status, b.url);
})();
