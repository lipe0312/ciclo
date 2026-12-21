// #408 Marca Myko Health (B · Esporos): nome no manifest e no <title>, ícones 180/512 + maskable com zona segura, favicon 32/16,
// glifo sólido abaixo de 24 px e nenhum verde-limão nos arquivos públicos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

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
  assert.equal(manifest.short_name, "Myko");
  assert.ok(!manifest.icons.some((i: { src: string }) => i.src.includes("favicon")), "favicons ficam só no <link> do index.html");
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

// decodificador mínimo de PNG (8 bits, sem entrelaçamento) com o zlib do Node: o teste lê os pixels do arquivo entregue
function pixels(f: string): { w: number; h: number; px: (x: number, y: number) => [number, number, number] } {
  const b = lerPublic(f);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), prof = b[24], tipo = b[25], entr = b[28];
  assert.ok(prof === 8 && entr === 0 && (tipo === 2 || tipo === 6), `${f}: PNG ${prof} bits, tipo ${tipo}, entrelaçado ${entr}`);
  const canais = tipo === 6 ? 4 : 3, larg = w * canais, dados: Buffer[] = [];
  for (let o = 8; o < b.length;) { const n = b.readUInt32BE(o), nome = b.subarray(o + 4, o + 8).toString("latin1"); if (nome === "IDAT") dados.push(b.subarray(o + 8, o + 8 + n)); o += 12 + n; }
  const raw = inflateSync(Buffer.concat(dados)), img = Buffer.alloc(h * larg);
  for (let y = 0; y < h; y++) {
    const filtro = raw[y * (larg + 1)];
    for (let i = 0; i < larg; i++) {
      const x = raw[y * (larg + 1) + 1 + i], a = i >= canais ? img[y * larg + i - canais] : 0, c = y ? img[(y - 1) * larg + i] : 0, d = y && i >= canais ? img[(y - 1) * larg + i - canais] : 0;
      const p = a + c - d, pa = Math.abs(p - a), pb = Math.abs(p - c), pc = Math.abs(p - d);
      img[y * larg + i] = (x + (filtro === 0 ? 0 : filtro === 1 ? a : filtro === 2 ? c : filtro === 3 ? (a + c) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? c : d)) & 255;
    }
  }
  return { w, h, px: (x, y) => [img[y * larg + x * canais], img[y * larg + x * canais + 1], img[y * larg + x * canais + 2]] };
}

test("maskable: todo pixel do glifo (≠ fundo) cabe no círculo de 80% (zona segura), lido do PNG", () => {
  const { w, h, px } = pixels("icon-maskable-512.png");
  assert.deepEqual([w, h], [512, 512]);
  const fundo = px(2, 2);
  assert.deepEqual(fundo, [0x11, 0x11, 0x13], "fundo cheio #111113");
  let raioMax = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = px(x, y);
    if (Math.abs(p[0] - fundo[0]) + Math.abs(p[1] - fundo[1]) + Math.abs(p[2] - fundo[2]) > 12) { n++; raioMax = Math.max(raioMax, Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2)); }
  }
  assert.ok(n > 5000, "glifo não encontrado");
  assert.ok(raioMax <= 0.4 * w, `raio do glifo ${raioMax.toFixed(1)} px > ${0.4 * w} px (80% de ${w})`);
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
