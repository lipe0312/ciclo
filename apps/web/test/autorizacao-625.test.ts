// #625 A tela de verdade (Preact + DOM mínimo): sem a autorização, nenhum bloco do mapa é pedido e o microfone não liga; o
// pedido diz o que vai, para quem e em que país; "Agora não" não grava nada; aceitar libera; sem resposta do servidor, nada sai.
// Leaflet e o reconhecimento de voz são falsos, servidor falso, dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { avisoDoEnvio } from "@ciclo/core/envio-terceiros";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#academias/novo");
const g = globalThis as any;
g.tiles = []; g.gravacoes = 0;
// o que a folha usa e o DOM mínimo não tem
Object.assign(No.prototype, { contains(this: No, n: No): boolean { return n === this || this.childNodes.some((c) => (c as any).contains(n)); }, querySelectorAll: () => [], getClientRects: () => [] });
g.window ??= g;
g.window.SpeechRecognition = class { onstart: any; onend: any; start() { g.gravacoes++; } stop() {} };
g.window.isSecureContext = true;

let estado: "ok" | "sem_aceite" | "desligado" | "rede" = "desligado";
const pedidos: { m: string; p: string; body?: any }[] = [];
const situacao = (r: "mapa" | "voz") => ({ estado, disponivel: true, aviso: avisoDoEnvio(r) });
g.fetch = async (p: string, init?: RequestInit) => {
  const m = init?.method ?? "GET";
  pedidos.push({ m, p, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
  if (estado === "rede") throw new TypeError("Failed to fetch");
  if (p === "/api/account/consent") { estado = "ok"; return Response.json({ ok: true }); }
  if (p === "/api/terceiros") return Response.json({ mapa: situacao("mapa"), voz: situacao("voz") });
  return Response.json({});
};

/** Leaflet falso: anota cada camada de blocos pedida. */
const leafletFalso = { name: "leaflet-falso", setup(b: any) {
  b.onResolve({ filter: /^leaflet(\/.*)?$/ }, (a: any) => ({ path: a.path, namespace: "falso" }));
  b.onLoad({ filter: /.*/, namespace: "falso" }, () => ({ contents: `
    const nada = () => ({ addTo() { return this; }, setView() { return this; }, on() {}, remove() {}, invalidateSize() {}, setLatLng() { return this; } });
    export const map = nada, marker = nada, divIcon = () => ({});
    export const tileLayer = (url) => { globalThis.tiles.push(url); return nada(); };
  `, loader: "js" }));
} };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-625-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Mapa, SeletorDeLocal } from "./src/screens/academias/mapa.tsx"; export { Mic } from "./src/lib/voz/index.tsx";
      export { consultarEnvio } from "./src/lib/autorizacao/index.ts"; export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, plugins: [leafletFalso],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); });
const tick = () => new Promise((r) => setTimeout(r, 5));
const espera = async () => { for (let i = 0; i < 8; i++) await tick(); };
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); assert.ok(ok(), "a tela não chegou no estado esperado"); }
function montar(nome: string, props: object) {
  const r = document.createElement("div") as unknown as No; raizes.push(r); M.render(M.h(M[nome], props), r);
  return r;
}
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e) === t);
const desmontar = () => { for (const r of raizes.splice(0)) M.render(null, r); };
const zerar = (e: typeof estado) => { desmontar(); estado = e; g.tiles.length = 0; pedidos.length = 0; };
const sel = () => montar("SeletorDeLocal", { ponto: null, endereco: "Rua Fictícia, 100", onChange: () => {} });

test("desligado (como hoje): nenhum bloco do mapa, sem busca, com o caminho sem mapa dito na tela", async () => {
  zerar("desligado");
  const r = sel();
  await ate(() => /desligado/.test(texto(r)));
  await espera();
  assert.deepEqual(g.tiles, []);
  assert.match(texto(r), /salvar o lugar sem ele/);
  assert.ok(!botao(r, "Buscar"), "sem busca de endereço");
  assert.ok(!pedidos.some((p) => p.p.includes("geocode") || p.p === "/api/account/consent"));
});

test("sem aceite: diz o que vai, para quem e o país; Agora não não grava nada; aceitar libera o mapa", async () => {
  zerar("sem_aceite");
  const r = montar("Mapa", { ponto: { lat: -23.5, lng: -46.6 }, rotulo: "Mapa fictício" });
  await ate(() => !!botao(r, "Aceitar"));
  await espera();
  for (const s of ["O que vai", "Para quem e em que país", "OpenStreetMap", "fora do Brasil"]) assert.ok(texto(r).includes(s), `falta "${s}" em: ${texto(r)}`);
  assert.deepEqual(g.tiles, [], "nada antes do aceite");
  botao(r, "Agora não")!.click();
  await ate(() => !!botao(r, "Ver o mapa"));
  assert.ok(!pedidos.some((p) => p.m === "POST"), "recusar não grava nada");
  assert.deepEqual(g.tiles, []);
  botao(r, "Ver o mapa")!.click();
  await ate(() => !!botao(r, "Aceitar"));
  botao(r, "Aceitar")!.click();
  await ate(() => g.tiles.length === 1);
  const post = pedidos.find((p) => p.m === "POST")!;
  assert.deepEqual(post.body, { itens: { transferencia_osm: true }, controle: "privacidade", versoes: { transferencia_osm: avisoDoEnvio("mapa").versao } });
});

test("sem resposta do servidor: nada carrega", async () => {
  zerar("rede");
  assert.equal(await M.consultarEnvio("mapa"), null);
  const r = montar("Mapa", { ponto: null, rotulo: "Mapa fictício" });
  await ate(() => /desligado/.test(texto(r)));
  assert.deepEqual(g.tiles, []);
});

test("microfone: desligado não grava; sem aceite e Agora não também não; só o aceite liga o ditado", async () => {
  zerar("desligado");
  let frase = "";
  const r = montar("Mic", { value: "", onChange: () => {}, label: "Falar", onStatus: (s: string) => { frase = s; } });
  const folha = document.createElement("div") as unknown as No; raizes.push(folha);
  const desenhar = () => M.render(M.h(M.Folha, { tick: Math.random() }), folha);
  M.setSheetRerender(desenhar); desenhar();
  const mic = () => r.todos().find((e) => e.localName === "button")!;
  if (mic().getAttribute("aria-label") !== "Falar") assert.fail("sem o botão do microfone");
  mic().click();
  await ate(() => /desligado/.test(frase));
  assert.equal(g.gravacoes, 0);
  estado = "sem_aceite";
  mic().click();
  await ate(() => !!botao(folha, "Agora não"));
  assert.match(texto(folha), /O áudio do que você falar/);
  assert.equal(g.gravacoes, 0);
  botao(folha, "Agora não")!.click();
  await ate(() => /nada foi captado/.test(frase));
  assert.equal(g.gravacoes, 0);
  mic().click();
  await ate(() => !!botao(folha, "Aceitar"));
  botao(folha, "Aceitar")!.click();
  await ate(() => g.gravacoes === 1);
});

test("arquivo novo que fale com o mapa ou com o ditado do navegador tem de passar pela autorização", () => {
  const src = join(WEB, "src");
  const achados = (readdirSync(src, { recursive: true }) as string[]).filter((a) => /\.tsx?$/.test(a) && !a.endsWith(".d.ts")
    && /tileLayer|tile\.openstreetmap|openstreetmap\.org\/\?|linkMapa\(|SpeechRecognition/.test(readFileSync(join(src, a), "utf8")));
  assert.deepEqual(achados.sort(), ["lib/voz/index.tsx", "screens/academias/index.tsx", "screens/academias/mapa.tsx"]);
  for (const a of achados) assert.match(readFileSync(join(src, a), "utf8"), /autorizacao\/aviso\.tsx/, a);
});
