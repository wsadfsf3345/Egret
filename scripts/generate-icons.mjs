// Generates the extension toolbar icons from one vector source using sharp.
// Run: node scripts/generate-icons.mjs
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/icons');
await mkdir(outDir, { recursive: true });

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect x="4" y="4" width="120" height="120" rx="18" fill="#1f2a3d" stroke="#3a537a" stroke-width="4"/>
  <path d="M103 21 C 72 20, 44 36, 33 68 C 28 83, 30 97, 37 102 C 55 105, 82 91, 94 64 C 99 51, 102 36, 103 21 Z" fill="#dbe7ff"/>
  <path d="M25 106 L 87 44" stroke="#162238" stroke-width="7" stroke-linecap="round"/>
</svg>`;

for (const size of [16, 32, 48, 128]) {
  const target = resolve(outDir, `icon${size}.png`);
  await sharp(Buffer.from(svg)).resize(size, size, { fit: 'fill' }).png().toFile(target);
  console.log('generated', target);
}
