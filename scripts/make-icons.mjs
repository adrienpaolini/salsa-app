// Renders the SVG icons in public/ to the PNG sizes the web-app manifest needs.
import sharp from 'sharp'
const jobs = [
  ['public/icon.svg', 'public/icon-192.png', 192],
  ['public/icon.svg', 'public/icon-512.png', 512],
  ['public/icon-maskable.svg', 'public/icon-maskable-512.png', 512],
  ['public/icon.svg', 'public/apple-touch-icon.png', 180],
]
for (const [src, out, size] of jobs) await sharp(src, { density: 300 }).resize(size, size).flatten({ background: '#ffffff' }).png().toFile(out)
console.log('icons written')
