// Gera ícones (legado, redondo e adaptativo) e splash do app Android a partir do logo do RA Invest.
// Uso: node scripts/android-assets.mjs  (depois de `npx cap add android`)
import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const RES = path.resolve("android/app/src/main/res");
const BG = "#0b0d0e";
const glyph = `<path d="M17 46V18h12.5c6 0 9.5 3.2 9.5 8.3 0 4-2.2 6.8-6 7.7L40 46h-6.6l-6.5-11.4H23V46h-6Zm6-16.3h6.1c2.6 0 4-1.2 4-3.4s-1.4-3.4-4-3.4H23v6.8Z" fill="#eceff0"/><path d="M38 46l9-28h.4L56 46h-6l-2.8-9h0" fill="none" stroke="#10b981" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`;
// o desenho ocupa x 17–56, y 18–46: centraliza num quadro 64×64 sem fundo
const glyphSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g transform="translate(-4.5 0)">${glyph}</g></svg>`);
const full = await readFile(path.resolve("public/icons/icon.svg"));

const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const png = (svg, size) => sharp(svg, { density: 1200 }).resize(size, size).png().toBuffer();

for (const [d, k] of Object.entries(DENS)) {
  const dir = path.join(RES, `mipmap-${d}`);
  const legacy = Math.round(48 * k);
  await writeFile(path.join(dir, "ic_launcher.png"), await png(full, legacy));
  // redondo: fundo circular + desenho
  const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${BG}"/><g transform="translate(32 32) scale(.82) translate(-36.5 -32)">${glyph}</g></svg>`);
  await writeFile(path.join(dir, "ic_launcher_round.png"), await png(circle, legacy));
  // adaptativo: 108dp, desenho dentro da zona segura (66dp)
  const fg = Math.round(108 * k), inner = Math.round(84 * k);
  const g = await png(glyphSvg, inner);
  await sharp({ create: { width: fg, height: fg, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: g, gravity: "center" }]).png().toFile(path.join(dir, "ic_launcher_foreground.png"));
}
await writeFile(path.join(RES, "values/ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`);

// splash: logo centralizado sobre fundo escuro, mantendo as dimensões de cada arquivo
const splashes = ["drawable/splash.png", ...["land", "port"].flatMap((o) => Object.keys(DENS).map((d) => `drawable-${o}-${d}/splash.png`))];
for (const rel of splashes) {
  const file = path.join(RES, rel);
  const { width, height } = await sharp(file).metadata();
  const logo = await png(full, Math.round(Math.min(width, height) * 0.22));
  const out = await sharp({ create: { width, height, channels: 3, background: "#08090a" } }).composite([{ input: logo, gravity: "center" }]).png().toBuffer();
  await writeFile(file, out);
}
console.log("Ícones e splash do Android gerados.");
