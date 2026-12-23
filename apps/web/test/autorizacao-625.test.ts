// #625 A tela de verdade (Preact + DOM mínimo): sem a autorização, nenhum bloco do mapa é pedido e o microfone não liga; o
// pedido diz o que vai, para quem, para quê, em que país e a frase gravada; "Agora não" não grava nada e é lembrado; aceitar libera;
// o foco relê o aceite; sem resposta do servidor, nada sai e a tela não diz "desligado".
// Leaflet e o reconhecimento de voz são falsos, servidor falso, dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { DESTINO_DO_PEDIDO, avisoDoEnvio } from "@ciclo/core/envio-terceiros";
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
const aoFocar: (() => void)[] = [];
g.addEventListener = (t: string, f: () => void) => { if (t === "focus") aoFocar.push(f); };
g.removeEventListener = (t: string, f: () => void) => { const i = aoFocar.indexOf(f); if (t === "focus" && i >= 0) aoFocar.splice(i, 1); };

type Pedido = keyof typeof DESTINO_DO_PEDIDO;
let estado: "ok" | "sem_aceite" | "desligado" | "rede" | "lento" = "desligado";
let soltar = () => {};
const aceitos = new Set<string>();
const pedidos: { m: string; p: string; body?: any }[] = [];
const aviso = (r: Pedido) => avisoDoEnvio(DESTINO_DO_PEDIDO[r]);
const situacao = (r: Pedido) => ({ estado: aceitos.has(aviso(r).item) ? "ok" : estado, disponivel: true, emVigor: true, aviso: aviso(r) });
g.fetch = async (p: string, init?: RequestInit) => {
  const m = init?.method ?? "GET";
  pedidos.push({ m, p, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
  if (estado === "rede") throw new TypeError("Failed to fetch");
  if (estado === "lento") await new Promise<void>((r) => { soltar = () => { estado = "ok"; r(); }; });
  if (p === "/api/account/consent") { for (const i of Object.keys(JSON.parse(String(init!.body)).itens)) aceitos.add(i); return Response.json({ ok: true }); }
  if (p === "/api/terceiros") return Response.json(Object.fromEntries((Object.keys(DESTINO_DO_PEDIDO) as Pedido[]).map((r) => [r, situacao(r)])));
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
    stdin: { contents: `export { Mapa, SeletorDeLocal } from "./src/screens/academias/mapa.tsx"; export { Mic } from "./src/lib/voz/index.tsx"; export { NovaChave } from "./src/screens/conta/chaves.tsx";
      export { consultarEnvio } from "./src/lib/autorizacao/index.ts"; export { AvisoIaPropria } from "./src/lib/autorizacao/aviso.tsx"; export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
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
function novaFolha() {
  const folha = document.createElement("div") as unknown as No; raizes.push(folha);
  const desenhar = () => M.render(M.h(M.Folha, { tick: Math.random() }), folha);
  M.setSheetRerender(desenhar); desenhar();
  return folha;
}
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e) === t);
const desmontar = () => { for (const r of raizes.splice(0)) M.render(null, r); };
const zerar = (e: typeof estado) => { desmontar(); estado = e; g.tiles.length = 0; pedidos.length = 0; aceitos.clear(); g.localStorage.removeItem("ciclo:v1:agora-nao"); };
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

test("sem aceite: diz o que vai, para quem, para quê, o país e a frase; Agora não não grava e é lembrado; aceitar libera o mapa", async () => {
  zerar("sem_aceite");
  const mapa = () => montar("Mapa", { ponto: { lat: -23.5, lng: -46.6 }, rotulo: "Mapa fictício" });
  let r = mapa();
  await ate(() => !!botao(r, "Aceitar"));
  await espera();
  const a = aviso("mapa");
  for (const s of ["O que vai", "ponto exato", "Para quem e em que país", "OpenStreetMap", "fora do Brasil", "Para quê", a.quem[0].para, `você marca: “${a.frase}”`]) assert.ok(texto(r).includes(s), `falta "${s}" em: ${texto(r)}`);
  assert.deepEqual(g.tiles, [], "nada antes do aceite");
  botao(r, "Agora não")!.click();
  await ate(() => !!botao(r, "Autorizar"));
  desmontar(); r = mapa();
  await ate(() => !!botao(r, "Autorizar"));
  assert.ok(!botao(r, "Aceitar"), "quem disse agora não não é perguntado de novo");
  assert.ok(!pedidos.some((p) => p.m === "POST"), "recusar não grava nada");
  assert.deepEqual(g.tiles, []);
  const folha = novaFolha();
  botao(r, "Autorizar")!.click();
  await ate(() => !!botao(folha, "Aceitar"));
  botao(folha, "Aceitar")!.click();
  await ate(() => g.tiles.length === 1);
  const post = pedidos.find((p) => p.m === "POST")!;
  assert.deepEqual(post.body, { itens: { transferencia_osm: true }, controle: "na_hora", versoes: { transferencia_osm: a.versao } });
});

test("voltar o foco relê o aceite: retirado em outro lugar, o mapa e o link para o site saem da tela", async () => {
  zerar("ok");
  const r = montar("SeletorDeLocal", { ponto: { lat: -23.5, lng: -46.6 }, endereco: "", onChange: () => {} });
  await ate(() => g.tiles.length === 1 && !!botao(r, "Buscar"));
  estado = "sem_aceite";
  for (const f of [...aoFocar]) f();
  await ate(() => !!botao(r, "Aceitar"));
  assert.ok(!botao(r, "Buscar"));
  assert.match(texto(r), /serviço do fabricante/, "a localização avisa");
});

test("sem resposta do servidor: nada carrega, e a tela não diz que está desligado", async () => {
  zerar("rede");
  assert.equal(await M.consultarEnvio("mapa"), null);
  const r = montar("Mapa", { ponto: null, rotulo: "Mapa fictício" });
  await ate(() => /sem internet/.test(texto(r)));
  assert.doesNotMatch(texto(r), /desligado/);
  assert.ok(botao(r, "Tentar de novo"));
  assert.deepEqual(g.tiles, []);
});

test("ditado: cada motor tem o seu pedido; recusar não grava nem capta, e só o aceite do navegador liga o do navegador", async () => {
  zerar("desligado");
  let frase = "";
  const r = montar("Mic", { value: "", onChange: () => {}, label: "Falar", onStatus: (s: string) => { frase = s; } });
  const folha = novaFolha();
  const mic = () => r.todos().find((e) => e.getAttribute("aria-label") === "Falar")!;
  mic().click();
  await ate(() => /desligado/.test(frase));
  assert.equal(g.gravacoes, 0);
  estado = "sem_aceite";
  mic().click();
  await ate(() => !!botao(folha, "Agora não"));
  assert.match(texto(folha), /O áudio do que você falar.*dados de saúde/);
  assert.match(texto(folha), /Google, Apple ou Microsoft/);
  assert.doesNotMatch(texto(folha), /Cloudflare/, "o pedido é só do motor que será usado");
  botao(folha, "Agora não")!.click();
  await ate(() => /nada foi captado/.test(frase) && !!botao(r, "Autorizar"));
  mic().click();
  await espera();
  assert.ok(!botao(folha, "Aceitar"), "não pergunta de novo");
  assert.equal(g.gravacoes, 0);
  assert.ok(!pedidos.some((p) => p.m === "POST"));
  botao(r, "Autorizar")!.click();
  await ate(() => !!botao(folha, "Aceitar"));
  botao(folha, "Aceitar")!.click();
  await ate(() => aceitos.has("transferencia_voz_navegador"));
  await espera();
  mic().click();
  await ate(() => g.gravacoes === 1);
});

test("IA da própria pessoa: o aviso diz destino, país (DeepSeek: China) e dado de saúde, sem gravar aceite; chave, conexão e Permitir o mostram", async () => {
  zerar("ok");
  const s = { ...situacao("ia_propria"), emVigor: false };
  const chave = montar("AvisoIaPropria", { s, nome: "DeepSeek" });
  assert.match(texto(chave), /DeepSeek \(China\), fora do Brasil, com dados de saúde/);
  assert.doesNotMatch(texto(chave), /OpenAI/);
  assert.match(texto(montar("AvisoIaPropria", { s })), /Anthropic \(Estados Unidos\).*DeepSeek \(China\)/);
  await espera();
  assert.ok(!pedidos.some((p) => p.m === "POST"));
  const fonte = (f: string) => readFileSync(join(WEB, "src", f), "utf8");
  assert.match(fonte("screens/conta/chaves.tsx"), /<AvisoIaPropria /);
  assert.match(fonte("screens/conta/conectar.tsx"), /<AvisoIaPropria /);
  assert.match(fonte("screens/autorizar/index.tsx"), /sai do Brasil, com dados de saúde.*DeepSeek, na China/);
});

test("cadastro de chave: enquanto confere ou sem resposta, não salva (ninguém cadastra sem ver destino e país)", async () => {
  const salvar = (r: No) => r.todos().find((e) => e.localName === "button" && (e.getAttribute("class") ?? "").includes("chv-salvar"))!;
  zerar("lento");
  let r = montar("NovaChave", {});
  await ate(() => !!salvar(r));
  await espera();
  assert.equal(texto(salvar(r)), "Conferindo…");
  assert.ok(salvar(r).hasAttribute("disabled"));
  soltar();
  await ate(() => texto(salvar(r)) === "Validar e salvar" && !salvar(r).hasAttribute("disabled"));
  zerar("rede");
  r = montar("NovaChave", {});
  await ate(() => !!salvar(r) && texto(salvar(r)) === "Tentar de novo");
  assert.equal(salvar(r).getAttribute("type"), "button", "tentar de novo não envia o formulário");
  r.todos().find((e) => e.localName === "form")!.dispatch("submit");
  await espera();
  assert.ok(!pedidos.some((p) => p.m === "POST"), "nada é salvo sem a situação");
  estado = "ok";
  salvar(r).click();
  await ate(() => texto(salvar(r)) === "Validar e salvar");
});

test("arquivo novo que fale com o mapa ou com o ditado do navegador tem de passar pela autorização", () => {
  const src = join(WEB, "src");
  const achados = (readdirSync(src, { recursive: true }) as string[]).filter((a) => /\.tsx?$/.test(a) && !a.endsWith(".d.ts")
    && /tileLayer|tile\.openstreetmap|openstreetmap\.org\/\?|linkMapa\(|SpeechRecognition/.test(readFileSync(join(src, a), "utf8")));
  assert.deepEqual(achados.sort(), ["lib/voz/index.tsx", "screens/academias/index.tsx", "screens/academias/mapa.tsx"]);
  for (const a of achados) assert.match(readFileSync(join(src, a), "utf8"), /autorizacao\/aviso\.tsx/, a);
});
