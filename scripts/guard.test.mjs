import { expect, test } from 'vitest';
import { violations } from './guard.mjs';

test('blocks images, PDFs and backups outside public/', () => {
  expect(
    violations([
      'receipt.jpg', 'a/b/IMG_1.HEIC', 'scan.pdf', 'src/x.png',
      'grocery-backup-2026-12-30.json', 'public/grocery-backup-x.json',
      'public/icon-192.png', 'src/main.ts', 'package.json',
    ]),
  ).toEqual([
    'receipt.jpg', 'a/b/IMG_1.HEIC', 'scan.pdf', 'src/x.png',
    'grocery-backup-2026-12-30.json', 'public/grocery-backup-x.json',
  ]);
});
