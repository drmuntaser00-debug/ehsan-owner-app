// Tiny static build: copies the page to dist/, hashes css/js names, fills the CSP host.
// Usage: node build.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';

const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

const config = readFileSync('config.js', 'utf8');
const m = config.match(/API_BASE:\s*"([^"]+)"/);
if (!m) throw new Error('API_BASE not found in config.js');
const apiOrigin = new URL(m[1]).origin;

let html = readFileSync('index.html', 'utf8').replaceAll('__API_ORIGIN__', apiOrigin);

for (const file of ['styles.css', 'strings.ar.js', 'qrcode.js', 'app.js']) {
  const buf = readFileSync(file);
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 8);
  const name = file.replace(/(\.[a-z]+)$/, `.${hash}$1`).replace('.ar.', '.ar.');
  writeFileSync(`${out}/${name}`, buf);
  html = html.replace(`"${file}"`, `"${name}"`);
}
writeFileSync(`${out}/config.js`, config);
writeFileSync(`${out}/index.html`, html);
writeFileSync(`${out}/.nojekyll`, '');

// Used by Cloudflare Pages (GitHub Pages ignores this file and relies on the meta tag).
const csp = `default-src 'self'; script-src 'self' https://telegram.org; img-src 'self' https: data: blob:; connect-src 'self' ${apiOrigin}; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors https://web.telegram.org https://*.telegram.org`;
writeFileSync(`${out}/_headers`, `/*
  Content-Security-Policy: ${csp}
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff

/index.html
  Cache-Control: public, max-age=60

/config.js
  Cache-Control: public, max-age=60

/*.js
  Cache-Control: public, max-age=31536000, immutable

/*.css
  Cache-Control: public, max-age=31536000, immutable
`);
console.log('built', out, 'for', apiOrigin);
