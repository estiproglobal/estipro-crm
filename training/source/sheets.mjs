// Contact sheets: 4 slides per image (2 x 2), each slide 960 x 540, with its number.
import sharp from "sharp";
import { readdirSync, mkdirSync } from "node:fs";
const dir = process.argv[2], out = process.argv[3];
const only = process.argv[4] ? process.argv[4].split(",").map(Number) : null;
mkdirSync(out, { recursive: true });
let files = readdirSync(dir).filter((f) => /^s\d+\.png$/.test(f)).sort();
if (only) files = files.filter((f) => only.includes(Number(f.slice(1, -4))));
for (let i = 0; i < files.length; i += 4) {
  const group = files.slice(i, i + 4);
  const tiles = await Promise.all(group.map(async (f, j) => {
    const img = await sharp(`${dir}/${f}`).resize(960, 540).toBuffer();
    const label = Buffer.from(`<svg width="60" height="34"><rect width="60" height="34" fill="#c00"/><text x="30" y="24" font-size="20" fill="#fff" text-anchor="middle" font-family="Arial">${Number(f.slice(1, -4))}</text></svg>`);
    return [{ input: img, left: (j % 2) * 970, top: Math.floor(j / 2) * 550 }, { input: label, left: (j % 2) * 970, top: Math.floor(j / 2) * 550 }];
  }));
  const name = `${out}/sheet-${String(i / 4 + 1).padStart(2, "0")}.jpg`;
  await sharp({ create: { width: 1930, height: 1090, channels: 3, background: "#888" } }).composite(tiles.flat()).jpeg({ quality: 82 }).toFile(name);
  console.log(name);
}
