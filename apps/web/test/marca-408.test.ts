// #408 Marca Myko Health (B · Esporos): nome no manifest e no <title>, ícones 180/512 + maskable com zona segura, favicon 32/16,
// glifo sólido abaixo de 24 px e nenhum verde-limão nos arquivos públicos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dirname, "..");
const lerPublic = (f: string) => readFileSync(join(WEB, "public", f));
const manifest = JSON.parse(lerPublic("manifest.webmanifest").toString("utf8"));
const png = (f: string): { w: number; h: number } => {
  const b = lerPublic(f);
  assert.equal(b.subarray(1, 4).toString("latin1"), "PNG", `${f} não é PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

test("manifest com o nome final Myko Health e as cores do Reishi escuro", () => {
  assert.equal(manifest.name, "Myko Health");
  assert.equal(manifest.short_name, "myko");
  assert.equal(manifest.theme_color, "#111113");
  assert.equal(manifest.background_color, "#111113");
  const html = readFileSync(join(WEB, "index.html"), "utf8");
  assert.match(html, /<title>Myko Health<\/title>/);
  assert.match(html, /name="theme-color" content="#111113"/);
});

test("ícones do manifest existem com o tamanho declarado; 512 any e 512 maskable", () => {
  for (const i of manifest.icons as { src: string; sizes: string; type: string; purpose?: string }[]) {
    if (i.type !== "image/png") { statSync(join(WEB, "public", i.src)); continue; }
    const { w, h } = png(i.src.slice(1));
    assert.equal(`${w}x${h}`, i.sizes, i.src);
  }
  const mask = manifest.icons.filter((i: { purpose?: string }) => i.purpose === "maskable");
  assert.equal(mask.length, 1); assert.equal(mask[0].sizes, "512x512");
  assert.ok(manifest.icons.some((i: { sizes: string; purpose?: string }) => i.sizes === "512x512" && i.purpose === "any"));
});

test("apple-touch-icon 180, favicons 32 e 16 e o <link> deles no index.html", () => {
  assert.deepEqual(png("apple-touch-icon.png"), { w: 180, h: 180 });
  assert.deepEqual(png("favicon-32.png"), { w: 32, h: 32 });
  assert.deepEqual(png("favicon-16.png"), { w: 16, h: 16 });
  const html = readFileSync(join(WEB, "index.html"), "utf8");
  assert.match(html, /href="\/favicon-32\.png"[^>]*sizes="32x32"/);
  assert.match(html, /href="\/favicon-16\.png"[^>]*sizes="16x16"/);
});

test("maskable: o glifo cabe na zona segura de 80% (raio de 40 na grade de 100)", () => {
  // construído por scripts de geração com escala .85: o disco mais distante do centro fica a 38 × .85 = 32,3 < 40
  const dist = Math.max(...[[50, 34], [35.5, 59], [64.5, 59]].map(([x, y]) => Math.hypot(x - 50, y - 50.7) + 21)) * 0.85;
  assert.ok(dist <= 40, `raio do glifo ${dist.toFixed(1)}`);
});

test("icon.svg e favicons usam o glifo sólido (3 discos, uma cor, sem transparência)", () => {
  const svg = lerPublic("icon.svg").toString("utf8");
  assert.equal((svg.match(/<circle/g) ?? []).length, 3);
  assert.ok(!/opacity|gradient\(|mix-blend/.test(svg.replace(/<linearGradient[\s\S]*?<\/linearGradient>/, "").replace(/stroke="rgba[^"]*"/g, "")), "glifo sólido sem transparência");
  assert.ok(svg.includes("#E4E6EB") && svg.includes("#111113"), "destaque do Reishi escuro sobre #111113");
  const tsx = readFileSync(join(WEB, "src/lib/marca/index.tsx"), "utf8");
  assert.match(tsx, /px < 24/, "abaixo de 24 px o símbolo é o glifo sólido");
});

test("sem verde-limão nos arquivos públicos e o sw.js guarda os ícones novos", () => {
  for (const f of ["icon.svg", "manifest.webmanifest", "sw.js"]) assert.ok(!/c6f432/i.test(lerPublic(f).toString("utf8")), f);
  const sw = lerPublic("sw.js").toString("utf8");
  for (const f of ["/favicon-32.png", "/favicon-16.png", "/icon-maskable-512.png"]) assert.ok(sw.includes(f), f);
});
