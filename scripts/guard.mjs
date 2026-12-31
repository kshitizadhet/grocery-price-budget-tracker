// Blocks private data (receipt images, PDFs, backups) from the repo. PRS §15.6.
// Usage: node scripts/guard.mjs [--staged]   (default: all tracked files)
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const BLOCKED = /\.(jpe?g|png|gif|webp|heic|heif|tiff?|bmp|pdf)$/i;
const BACKUP = /(^|\/)grocery-backup-[^/]*\.json$/i;

export function violations(files) {
  return files.filter(
    (f) => BACKUP.test(f) || (BLOCKED.test(f) && !f.startsWith('public/')),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.includes('--staged')
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
    : ['ls-files', '-z'];
  const files = execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean);
  const bad = violations(files);
  if (bad.length) {
    console.error('guard: these files look like private data and must not be committed:');
    for (const f of bad) console.error('  ' + f);
    process.exit(1);
  }
  console.log(`guard: ok (${files.length} files checked)`);
}
