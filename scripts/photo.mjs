// Turns 1 photo into the 3 WebP sizes the site uses:
//   pnpm photo ~/Pictures/soup.jpg my-soup
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const [file, name] = process.argv.slice(2);
if (!file || !/^[a-z0-9-]+$/.test(name ?? '')) {
  console.error('Use: pnpm photo <file> <name>, with a name like "bean-stew"');
  process.exit(1);
}
await mkdir('public/photos', { recursive: true });
let size;
for (const width of [480, 960, 1600]) {
  // Turned the right way up; location and camera data are left out.
  const info = await sharp(file)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 76 })
    .toFile(`public/photos/${name}-${width}.webp`);
  size = [info.width, info.height];
}
console.log(`Saved public/photos/${name}-480, -960, and -1600.webp
Write "Photo: ${name}" in the recipe. For good alt text and credit, add this to content/photos.ts:
  '${name}': { alt: '…', size: [${size}], title: '…', author: '…', license: '…', source: '…' },`);
