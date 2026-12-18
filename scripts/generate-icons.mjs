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
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2c559c"/>
      <stop offset="1" stop-color="#131e33"/>
    </linearGradient>
    <linearGradient id="feather" x1="0.1" y1="0.9" x2="0.9" y2="0.1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#8ab4ff"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="27" fill="url(#bg)" stroke="#4a7fd4" stroke-width="4"/>
  <path d="M103 21 C 72 20, 44 36, 33 68 C 28 83, 30 97, 37 102 C 55 105, 82 91, 94 64 C 99 51, 102 36, 103 21 Z" fill="url(#feather)"/>
  <path d="M25 106 L 87 44" stroke="#182a4a" stroke-width="7" stroke-linecap="round"/>
  <path d="M49 68 L 78 71 M 58 50 L 86 52" stroke="#3a65b0" stroke-width="4" stroke-linecap="round" opacity="0.55"/>
</svg>`;

for (const size of [16, 32, 48, 128]) {
  const target = resolve(outDir, `icon${size}.png`);
  await sharp(Buffer.from(svg)).resize(size, size, { fit: 'fill' }).png().toFile(target);
  console.log('generated', target);
}
