// Transitively download _nuxt JS+CSS chunks referenced inside JS but missing on disk.
const fs = require('fs');
const path = require('path');
const https = require('https');

const NUXT_DIR = path.join(__dirname, 'public', '_nuxt');
const ORIGIN = 'https://kprverse.com/_nuxt/';

function download(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

function referencedChunks(txt) {
  const names = new Set();
  const re = /(?:\.\/)?([A-Za-z0-9_.-]+\.(?:m?js|css))\b/g;
  let m;
  while ((m = re.exec(txt))) names.add(m[1].split('/').pop());
  return names;
}

(async () => {
  const seen = new Set();
  let fetched = 0;
  const queue = [];

  function scanFile(f) {
    let txt;
    try { txt = fs.readFileSync(f, 'utf8'); } catch { return; }
    for (const name of referencedChunks(txt)) {
      const dest = path.join(NUXT_DIR, name);
      if (!fs.existsSync(dest) && !seen.has(name)) { seen.add(name); queue.push(name); }
    }
  }

  for (const f of fs.readdirSync(NUXT_DIR)) {
    if (f.endsWith('.js')) scanFile(path.join(NUXT_DIR, f));
  }

  while (queue.length) {
    const name = queue.shift();
    const dest = path.join(NUXT_DIR, name);
    try {
      await download(ORIGIN + name, dest);
      fetched++;
      if (name.endsWith('.js')) scanFile(dest);
    } catch (e) {
      // not every referenced name is a real chunk
    }
  }
  console.log('fetched missing chunks:', fetched);
})().catch(e => { console.error(e); process.exit(1); });
