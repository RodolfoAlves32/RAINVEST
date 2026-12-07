// Gera os ícones PNG do PWA a partir de public/icons/icon.svg
import sharp from "sharp";
import { readFile } from "node:fs/promises";

const svg = await readFile(new URL("../public/icons/icon.svg", import.meta.url));
for (const size of [192, 512]) {
  await sharp(svg, { density: 512 }).resize(size, size).png().toFile(new URL(`../public/icons/icon-${size}.png`, import.meta.url).pathname);
  // versão "maskable" com área de segurança
  const inner = Math.round(size * 0.8);
  const icon = await sharp(svg, { density: 512 }).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: "#0b0d0e" } })
    .composite([{ input: icon, gravity: "center" }]).png()
    .toFile(new URL(`../public/icons/maskable-${size}.png`, import.meta.url).pathname);
}
await sharp(svg, { density: 512 }).resize(180, 180).png().toFile(new URL("../public/icons/apple-touch-icon.png", import.meta.url).pathname);
console.log("Ícones gerados em public/icons");
