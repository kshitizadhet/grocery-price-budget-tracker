// Fails if the initial app shell (index.html + its directly loaded JS/CSS) exceeds 100 KB gzipped. PRS §15.2.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMIT = 100 * 1024;
const html = readFileSync('dist/index.html', 'utf8');
const assets = [...html.matchAll(/(?:src|href)="\/grocery-price-budget-tracker\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
let total = gzipSync(html).length;
for (const a of assets) {
  const gz = gzipSync(readFileSync('dist/' + a)).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(7)} KB  ${a}`);
}
console.log(`${(total / 1024).toFixed(1).padStart(7)} KB  shell total (limit 100 KB)`);
if (!assets.length) throw new Error('size: no assets found in dist/index.html');
if (total > LIMIT) process.exit(1);
