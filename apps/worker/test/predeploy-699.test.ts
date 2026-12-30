// #699 Trava do dist: o predeploy recusa source map, segredo, .git, backup e qualquer tipo fora da lista de permitidos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CATALOGO } from "@ciclo/core/consentimento";
import { problemasDoDist } from "../../../scripts/predeploy.mjs";

const LIMPO = ["index.html", "autorizar.html", "_headers", "sw.js", "manifest.webmanifest", "icon.svg", "icon-192.png",
  "assets/main-abc.js", "assets/main-abc.css", "assets/pdf.worker.min-abc.mjs", "fonts/a.woff2", "fonts/OFL.txt", "img/ap/LICENCAS.json"];

function dist(extra: Record<string, string> = {}) {
  const d = mkdtempSync(join(tmpdir(), "ciclo-dist-"));
  for (const [nome, corpo] of Object.entries({ ...Object.fromEntries(LIMPO.map((n) => [n, "x"])), ...extra })) {
    mkdirSync(dirname(join(d, nome)), { recursive: true });
    writeFileSync(join(d, nome), corpo);
  }
  return d;
}
const conferir = (extra?: Record<string, string>) => {
  const d = dist(extra);
  try { return problemasDoDist(d); } finally { rmSync(d, { recursive: true, force: true }); }
};

test("dist limpo passa", () => assert.deepEqual(conferir(), []));

// #572 o leitor de código de barras carrega o zxing em WASM do próprio app (ADR-0025): só .wasm em assets/
test("o .wasm do leitor (assets/) passa; fora de assets/ é recusado", () => {
  assert.deepEqual(conferir({ "assets/zxing_reader-abc.wasm": "x" }), []);
  assert.equal(conferir({ "img/x.wasm": "x" }).length, 1);
});

test("arquivo plantado é recusado e a mensagem o nomeia", () => {
  for (const nome of ["assets/main-abc.js.map", ".env", ".env.production", ".dev.vars", ".git/config", "img/.DS_Store", "backup.zip",
    "img/x.tar", "x.tar.gz", "d.sqlite", "d.db", "dados-Backup.json", "c.pem", "c.key", "notas.md", "src/app.ts", "LEIAME", "img/_headers"]) {
    const p = conferir({ [nome]: "falso" });
    assert.equal(p.length, 1, `${nome}: ${p.join()}`);
    assert.ok(p[0].includes(`apps/web/dist/${nome === ".git/config" ? ".git" : nome}:`), p[0]); // pasta oculta é barrada inteira
  }
});

test("source map embutido no próprio arquivo também é recusado", () => {
  const p = conferir({ "assets/main-abc.js": "a()\n//# sourceMappingURL=data:application/json;base64,e30=" });
  assert.equal(p.length, 1, p.join());
  assert.match(p[0], /main-abc\.js.*source map/);
});

test("link simbólico é recusado (poderia apontar para fora do dist)", () => {
  const d = dist();
  symlinkSync("/dev/null", join(d, "a.js"));
  try { assert.match(problemasDoDist(d).join(), /a\.js.*link/); } finally { rmSync(d, { recursive: true, force: true }); }
});

test("dist ausente é recusado", () => assert.match(problemasDoDist(join(tmpdir(), "ciclo-nao-existe-699")).join(), /npm run build/));

test("a trava está ligada: sourcemap false no Vite e --with-build no deploy-dry, staging e produção", () => {
  const ler = (f: string) => readFileSync(new URL(`../../../${f}`, import.meta.url), "utf8");
  assert.match(ler("apps/web/vite.config.ts"), /build: \{[^\n]*sourcemap: false/);
  assert.match(JSON.parse(ler("package.json")).scripts["deploy:dry"], /predeploy\.mjs --static --with-build/);
  assert.match(ler(".github/workflows/deploy.yml"), /predeploy\.mjs --staging --with-build/);
  assert.match(ler(".github/workflows/deploy.yml"), /predeploy\.mjs --with-build/);
});

// Imagem de outro host só carrega se o img-src deixar; host a mais no img-src é porta aberta à toa.
// ADR-0010 (#625): o host dos tiles do OSM só entra com o item transferencia_osm em vigor.
test("img-src tem exatamente os hosts de imagem que o front usa (tiles do OSM só com o item em vigor)", () => {
  const raiz = new URL("../../web/", import.meta.url);
  const fontes = ["index.html", "autorizar.html", "public/sw.js", "public/manifest.webmanifest",
    ...readdirSync(new URL("src/", raiz), { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css)$/.test(f)).map((f) => `src/${f}`)];
  const IMAGEM = [/tileLayer\(\s*["'`](https?:\/\/[^/"'`]+)/g, /<img\b[^>]*?\bsrc=["'](https?:\/\/[^/"']+)/g, /url\(\s*["']?(https?:\/\/[^/"')]+)/g,
    /["'`](https?:\/\/[^/"'`\s]+)\/[^"'`\s]*\.(?:png|jpe?g|gif|webp|avif|svg)\b/g];
  const usados = new Set(fontes.flatMap((f) => { const t = readFileSync(new URL(f, raiz), "utf8"); return IMAGEM.flatMap((re) => [...t.matchAll(re)].map((m) => m[1])); }));
  if (!CATALOGO.transferencia_osm.vigente) assert.ok(usados.delete("https://tile.openstreetmap.org"), "o mapa não usa mais os tiles do OSM: tire a exceção");
  const csp = /Content-Security-Policy: (.+)/.exec(readFileSync(new URL("public/_headers", raiz), "utf8"))![1];
  const liberados = /img-src ([^;]+)/.exec(csp)![1].split(/\s+/).filter((v) => !["'self'", "blob:", "data:"].includes(v));
  assert.deepEqual(liberados.sort(), [...usados].sort());
});
