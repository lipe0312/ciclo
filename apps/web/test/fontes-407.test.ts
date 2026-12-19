// #407 Plus Jakarta Sans (títulos) e Inter (texto e números), self-host: arquivos woff2 no próprio domínio, soma ≤ 80 KB,
// font-display: swap, tokens --f-tit/--f-corpo/--f-num, tabular-nums nos números, CSP sem CDN e fontes no cache offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dirname, "..");
const css = readFileSync(join(WEB, "src/app.css"), "utf8");
const FONTES = ["inter-latin.woff2", "jakarta-latin.woff2"];

test("woff2 em public/fonts, soma ≤ 80 KB", () => {
  let total = 0;
  for (const f of FONTES) {
    const b = readFileSync(join(WEB, "public/fonts", f));
    assert.equal(b.subarray(0, 4).toString("latin1"), "wOF2", `${f} não é woff2`);
    total += statSync(join(WEB, "public/fonts", f)).size;
  }
  assert.ok(total <= 80 * 1024, `fontes somam ${(total / 1024).toFixed(1)} KB`);
});

test("@font-face: variável 400 a 800, swap, só do próprio domínio", () => {
  const faces = [...css.matchAll(/@font-face\{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(faces.length, 2);
  for (const f of faces) {
    assert.match(f, /font-weight:400 800/);
    assert.match(f, /font-display:swap/);
    const url = f.match(/url\(([^)]+)\)/)?.[1] ?? "";
    assert.ok(url.startsWith("/fonts/") && !/^https?:/.test(url), url);
  }
  assert.ok(faces.some((f) => /"Inter"/.test(f)) && faces.some((f) => /"Plus Jakarta Sans"/.test(f)));
  assert.ok(!/fonts\.(googleapis|gstatic)\.com|@import/.test(css), "nada de CDN");
});

test("tokens de fonte e uso: títulos em Jakarta, texto e números em Inter com tabular-nums", () => {
  assert.match(css, /--f-tit:"Plus Jakarta Sans",system-ui,-apple-system,sans-serif/);
  assert.match(css, /--f-corpo:"Inter",system-ui/);
  assert.match(css, /--f-num:"Inter",system-ui/);
  assert.match(css, /h1,h2,h3\{[^}]*font-family:var\(--f-tit\)[^}]*letter-spacing:-\.022em/);
  assert.match(css, /h1\{font-size:clamp\(28px,7\.2vw,32px\);font-weight:700\}/);
  assert.match(css, /h2\{font-size:20px;font-weight:700\}/);
  assert.match(css, /h3\{font-size:16px;font-weight:650\}/);
  assert.match(css, /\.num,\.big\{font-family:var\(--f-num\);font-variant-numeric:tabular-nums\}/);
  assert.match(css, /body\{[^}]*font-family:var\(--f-corpo\);font-size:16px;line-height:1\.45/);
});

test("licença OFL 1.1 completa ao lado das fontes", () => {
  const t = readFileSync(join(WEB, "public/fonts/OFL.txt"), "utf8");
  for (const trecho of ["SIL OPEN FONT LICENSE Version 1.1", "PERMISSION & CONDITIONS", "DISCLAIMER", "The Inter Project Authors", "Plus Jakarta Sans Project Authors"]) assert.ok(t.includes(trecho), trecho);
});

test("CSP permite fonte do mesmo domínio (sem font-src aberto) e o cache offline guarda as fontes", () => {
  const h = readFileSync(join(WEB, "public/_headers"), "utf8");
  const csp = h.match(/Content-Security-Policy: ([^\n]+)/)?.[1] ?? "";
  assert.match(csp, /default-src 'self'/);
  const fontSrc = csp.match(/font-src ([^;]+)/)?.[1];
  assert.ok(fontSrc === undefined || fontSrc.trim() === "'self'", `font-src: ${fontSrc}`);
  const sw = readFileSync(join(WEB, "public/sw.js"), "utf8");
  for (const f of FONTES) assert.ok(sw.includes(`/fonts/${f}`), `${f} fora do SHELL do sw.js`);
});

test("#559 /fonts/* tem cache de 30 dias sem immutable (o nome do arquivo não leva hash; o sw.js troca de versão a cada build)", () => {
  const h = readFileSync(join(WEB, "public/_headers"), "utf8");
  const bloco = h.match(/\n\/fonts\/\*\n((?:[ \t]+[^\n]*\n?)+)/)?.[1] ?? "";
  assert.match(bloco, /Cache-Control: public, max-age=2592000/);
  assert.ok(!/immutable/.test(bloco), bloco);
});
