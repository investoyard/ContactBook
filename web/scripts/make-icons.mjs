// Builds the PNG app icons from public/favicon.svg
import sharp from 'sharp';
import fs from 'node:fs';
const svg = fs.readFileSync('public/favicon.svg');
const out = (size, file) => sharp(svg, { density: 384 }).resize(size, size).png().toFile(`public/${file}`);
await out(192, 'icon-192.png');
await out(512, 'icon-512.png');
await out(180, 'apple-touch-icon.png');
// maskable: full-bleed background with the artwork inside the 80% safe zone
const inner = await sharp(svg, { density: 384 }).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#6d28d9' } })
  .composite([{ input: inner, gravity: 'center' }]).png().toFile('public/icon-maskable-512.png');
console.log('icons done');
