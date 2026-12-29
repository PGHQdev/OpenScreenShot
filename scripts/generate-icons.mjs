// Generates the extension icons (16/48/128 px) from a single SVG source.
// Run with: npm run icons
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';

const outDir = 'public/icons';

/**
 * "Ink viewfinder": capture brackets in warm ink around a vermilion shutter
 * dot, on a continuous-curvature squircle paper tile with an inner highlight
 * and faint keyline. The depth is restrained so the mark stays crisp at 16px.
 * Source of truth: media/brand-mark.svg (keep both copies in sync).
 */
function svg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/>
      <stop offset="1" stop-color="#F2F1EE"/>
    </linearGradient>
    <radialGradient id="shutter" cx="0.35" cy="0.3" r="0.75">
      <stop offset="0" stop-color="#FF6E5A"/>
      <stop offset="1" stop-color="#E24330"/>
    </radialGradient>
  </defs>
  <path d="M40 4 L88 4 C114 4 124 14 124 40 L124 88 C124 114 114 124 88 124 L40 124 C14 124 4 114 4 88 L4 40 C4 14 14 4 40 4 Z" fill="url(#tile)"/>
  <path d="M40 5.5 L88 5.5 C112.5 5.5 122.5 15.5 122.5 40 L122.5 88 C122.5 112.5 112.5 122.5 88 122.5 L40 122.5 C15.5 122.5 5.5 112.5 5.5 88 L5.5 40 C5.5 15.5 15.5 5.5 40 5.5 Z" fill="none" stroke="#FFFFFF" stroke-width="1.5" opacity="0.9"/>
  <path d="M40 4 L88 4 C114 4 124 14 124 40 L124 88 C124 114 114 124 88 124 L40 124 C14 124 4 114 4 88 L4 40 C4 14 14 4 40 4 Z" fill="none" stroke="#1D1D1F" stroke-width="1.5" opacity="0.12"/>
  <g stroke="#1D1D1F" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M28 48 V39 A11 11 0 0 1 39 28 H48"/>
    <path d="M80 28 H89 A11 11 0 0 1 100 39 V48"/>
    <path d="M100 80 V89 A11 11 0 0 1 89 100 H80"/>
    <path d="M48 100 H39 A11 11 0 0 1 28 89 V80"/>
  </g>
  <circle cx="64" cy="64" r="14" fill="url(#shutter)"/>
</svg>`;
}

await mkdir(outDir, { recursive: true });

for (const size of [16, 48, 128]) {
  await sharp(Buffer.from(svg())).resize(size, size).png().toFile(`${outDir}/icon${size}.png`);
  console.log(`✓ generated ${outDir}/icon${size}.png`);
}

// Website icons (site/public/ is copied verbatim into site-dist/ by astro build):
//  - favicon.ico  — multi-size ICO (PNG-compressed entries); /favicon.ico is
//    fetched by browsers, crawlers, and feed readers regardless of <link> tags
//  - apple-touch-icon.png — requested by iOS for Add to Home Screen
const webDir = 'site/public';
await mkdir(webDir, { recursive: true });

const icoSizes = [16, 32, 48];
const pngs = await Promise.all(
  icoSizes.map((size) => sharp(Buffer.from(svg())).resize(size, size).png().toBuffer()),
);

// ICO container: header + per-image directory + PNG payloads.
const headerSize = 6;
const dirSize = 16 * pngs.length;
let offset = headerSize + dirSize;
const dir = Buffer.alloc(dirSize);
const parts = [];
for (let i = 0; i < pngs.length; i++) {
  const d = dir.subarray(i * 16, i * 16 + 16);
  d.writeUInt8(icoSizes[i] < 256 ? icoSizes[i] : 0, 0); // width
  d.writeUInt8(icoSizes[i] < 256 ? icoSizes[i] : 0, 1); // height
  d.writeUInt8(0, 2); // palette
  d.writeUInt8(0, 3); // reserved
  d.writeUInt16LE(1, 4); // color planes
  d.writeUInt16LE(32, 6); // bits per pixel
  d.writeUInt32LE(pngs[i].length, 8); // payload size
  d.writeUInt32LE(offset, 12); // payload offset
  offset += pngs[i].length;
  parts.push(pngs[i]);
}
const header = Buffer.alloc(headerSize);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type = icon
header.writeUInt16LE(pngs.length, 4); // image count
await writeFile(`${webDir}/favicon.ico`, Buffer.concat([header, dir, ...parts]));
console.log(`✓ generated ${webDir}/favicon.ico`);

await sharp(Buffer.from(svg())).resize(180, 180).png().toFile(`${webDir}/apple-touch-icon.png`);
console.log(`✓ generated ${webDir}/apple-touch-icon.png`);

// site.webmanifest icons — Android's "Add to Home Screen" and Base.astro's
// <link rel="manifest">.
for (const size of [192, 512]) {
  await sharp(Buffer.from(svg())).resize(size, size).png().toFile(`${webDir}/icon-${size}.png`);
  console.log(`✓ generated ${webDir}/icon-${size}.png`);
}

const manifest = {
  name: 'OpenScreenShot',
  short_name: 'OpenScreenShot',
  start_url: '/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#ffffff',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
  ],
};
await writeFile(`${webDir}/site.webmanifest`, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`✓ generated ${webDir}/site.webmanifest`);

console.log('Icons generated.');
