// #772, #646 e #774 no aparelho: a hora que cada escrita leva, o relógio errado, duas abas e o item sem dono depois de apagar uma
// categoria. O app de verdade (api, fila e limpeza), com um servidor de mentira. Tudo fictício.
import { test, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { AGORA_HEADER, APAGADO_HEADER, FEITA_HEADER, horaDaEscrita, lerFeita } from "@ciclo/core/envio-unico";
import { ate } from "./ate.ts";
import { instalarNavegador } from "./mini-dom.ts";

const H = 3600_000, FILA = "ciclo:v1:queue";
const nav = instalarNavegador("#hoje"), janela = new EventTarget();
Object.assign(globalThis, { window: globalThis, addEventListener: janela.addEventListener.bind(janela), removeEventListener: janela.removeEventListener.bind(janela), dispatchEvent: janela.dispatchEvent.bind(janela) });

// o relógio do aparelho = o de verdade (o do servidor) + torto
const real = Date.now.bind(Date);
let torto = 0;
Date.now = () => real() + torto;

type Pedido = { m: string; p: string; body: any; hora: number | undefined; espera: number | undefined };
let pedidos: Pedido[] = [], rede = true;
let responder: (x: Pedido) => Response | null = () => null;
(globalThis as any).fetch = async (p: string, init: any = {}) => {
  if (!rede) throw new TypeError("sem rede");
  const f = lerFeita(init.headers?.[FEITA_HEADER]), x = { m: init.method ?? "GET", p: String(p), body: init.body ? JSON.parse(init.body) : null, hora: f?.hora, espera: f?.espera };
  pedidos.push(x);
  const r = responder(x) ?? Response.json(x.p.startsWith("/api/state") ? { account: { id: "ana" }, profile: {}, lidoEm: real() } : { ok: true });
  r.headers.set(AGORA_HEADER, String(real()));
  return r;
};
const apagada = (cats: string) => Response.json({ error: "Você apagou isto depois.", code: "categoria_apagada", msg_humana: true }, { status: 409, headers: { [APAGADO_HEADER]: cats } });

let dir = "", saida = "", n = 0;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ciclo-772-")); saida = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * from "./src/lib/api/index.ts"; export { limparCopias } from "./src/screens/conta/limpar-aparelho.ts";
      export { S, loadServer } from "./src/lib/store/index.ts";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: saida, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
});
process.on("exit", () => { if (dir) rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { nav.mem.clear(); pedidos = []; rede = true; torto = 0; responder = () => null; });
const abas: any[] = [];
afterEach(() => { for (const a of abas.splice(0)) a.esvaziarFila(); });
/** Uma aba nova do app, com a conta aberta. */
async function aba() {
  const mod = await import(`${pathToFileURL(saida).href}?aba=${n++}`), m = Object.create(mod, { avisos: { value: [] } });
  abas.push(m);
  m.setHttpErrorHandler((t: string) => m.avisos.push(t));
  await m.loadServer();
  pedidos = [];
  return m;
}
const disco = () => JSON.parse(nav.mem.get(FILA) ?? "[]");
const avisarAbas = (key: string) => { const e: any = new Event("storage"); e.key = key; e.newValue = nav.mem.get(key) ?? null; janela.dispatchEvent(e); };
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const escritas = () => pedidos.filter((x) => x.m !== "GET");
const perto = (a: number | undefined, b: number) => assert.ok(a !== undefined && Math.abs(a - b) < 500, `${a} longe de ${b}`);
const comida = (m: any) => m.send("POST", "/api/food", { text: "fictício" });

for (const erro of [-5 * H, 5 * H])
  test(`relógio do aparelho ${erro / H} h fora: direto ou pela fila, a hora que vai é a do servidor`, async () => {
    torto = erro;
    const m = await aba();
    await comida(m); perto(escritas()[0]!.hora, real());
    rede = false; await comida(m); const quando = real(); await tick(60);
    rede = true; await m.flush();
    perto(escritas()[1]!.hora, quando);
    assert.ok(escritas()[1]!.espera! >= 50, "e diz há quanto tempo esperava");
  });

test("relógio acertado com a escrita na fila: a hora dela não muda", async () => {
  torto = 5 * H;
  const m = await aba();
  rede = false; await comida(m); const quando = real();
  torto = 0; rede = true;
  await m.api("GET", "/api/version"); await m.flush();
  perto(escritas()[0]!.hora, quando);
});

test("duas escritas no mesmo instante saem em ordem; item de versão antiga sem hora vai como o mais velho", async () => {
  const m = await aba();
  const fixo = Date.now; const t = Date.now(); Date.now = () => t;
  const a = m.enfileirar("PUT", "/api/measurements/2027-01-01", { armCm: 30 }), b = m.enfileirar("PUT", "/api/measurements/2027-01-01", { armCm: 31 });
  Date.now = fixo;
  assert.ok(b.feita > a.feita, `${a.feita} ${b.feita}`);
  m.queue.push({ method: "PUT", path: "/api/gyms/g", body: { name: "x" }, conta: "ana" });
  await m.flush();
  assert.equal(escritas().find((x) => x.p === "/api/gyms/g")!.hora, 0);
});

test("relógio atrasado com o app aberto: a escrita de agora, recusada como antiga, vai de novo com a hora certa; a da fila não", async () => {
  const m = await aba();
  torto = -3 * H;
  responder = (x) => (x.m !== "GET" && x.hora! < real() - H ? apagada("comida") : null);
  await comida(m);
  assert.equal(escritas().length, 2); perto(escritas()[1]!.hora, real());
  assert.deepEqual([m.queue.length, m.avisos.length], [0, 0], "entrou, sem aviso");
  // uma que esperava de verdade: recusada uma vez só, e a pessoa fica sabendo
  pedidos = [];
  m.queue.push({ method: "POST", path: "/api/food", body: {}, conta: "ana", em: Date.now() - 2 * H, feita: real() - 2 * H, chave: "chave-ficticia-0001" });
  await m.flush();
  assert.equal(escritas().length, 1);
  assert.match(m.avisos.join(), /Você apagou isto depois/);
  assert.match(m.queue[0].falha, /Você apagou/, "não some calada: fica marcada até a pessoa descartar");
});

for (const volta of [-2000, -2 * H])
  for (const acertou of [false, true])
    test(`relógio volta ${-volta / 1000} s entre duas mudanças sem sinal${acertou ? " e é acertado antes de sair" : ""}: a última digitada continua a mais nova`, async () => {
      const m = await aba(), vistas: number[] = [];
      rede = false;
      await m.send("PUT", "/api/measurements/2027-01-01", { armCm: 30 }); await tick(20);
      torto = volta;
      await m.send("PUT", "/api/measurements/2027-01-01", { armCm: 31 }); await tick(20);
      if (acertou) torto = 0;
      responder = (x) => { if (x.m === "PUT") vistas.push(horaDaEscrita(x, real())); return null; };
      rede = true; await m.flush();
      assert.deepEqual(escritas().map((x) => x.body.armCm), [30, 31]);
      assert.ok(vistas[1]! > vistas[0]!, vistas.join());
      // e a seguinte, já com sinal
      torto = volta; await m.send("PUT", "/api/measurements/2027-01-01", { armCm: 32 });
      assert.ok(vistas[2]! > vistas[1]!, vistas.join());
    });

test("resposta lida depois de o celular dormir: a hora dela não serve para acertar o relógio", async () => {
  const m = await aba(), antes = nav.mem.get("ciclo:v1:relogio");
  responder = () => { torto = 2 * H; return null; }; // o relógio andou 2 h com o pedido no ar, e o contador da página, quase nada
  await m.api("GET", "/api/version");
  assert.equal(nav.mem.get("ciclo:v1:relogio"), antes);
  responder = () => null; torto = 0;
  await comida(m); perto(escritas()[0]!.hora, real());
});

test("relógio mudado entre o toque e a resposta: a escrita recusada como de antes do apagar não vai de novo com outra hora", async () => {
  const m = await aba();
  responder = (x) => { if (x.m === "GET") return null; torto = -30_000; return apagada("comida"); };
  await assert.rejects(comida(m));
  assert.equal(escritas().length, 1);
  assert.match(m.avisos.join(), /Você apagou isto depois/);
});

test("tela lida antes do apagar: o aviso fala da tela, não de um registro antigo", async () => {
  const m = await aba();
  responder = (x) => (x.m === "PUT" ? Response.json({ ok: true }, { headers: { [APAGADO_HEADER]: "comida;tela" } }) : null);
  await m.send("PUT", "/api/measurements/2027-01-01", { armCm: 30 });
  await ate(() => m.avisos.length, "o aviso");
  assert.deepEqual(m.avisos, ["Esta tela estava desatualizada. Confira Comida."]);
});

test("parte da escrita não valeu: avisa o que não entrou e relê o servidor", async () => {
  const m = await aba();
  responder = (x) => (x.m === "PUT" ? Response.json({ ok: true }, { headers: { [APAGADO_HEADER]: "medidas" } }) : null);
  await m.send("PUT", "/api/checkin/2027-01-01", { sleepH: 7, weightKg: 71 });
  await ate(() => pedidos.some((x) => x.p.startsWith("/api/state")), "a releitura");
  assert.match(m.avisos.join(), /Você apagou Peso e medidas.* não foi salva/);
});

test("#774 aba aberta antes do apagar: a cópia dela não regrava o peso, nem na fila nem no ar; o registrado depois fica", async () => {
  const a = await aba(), b = await aba();
  rede = false;
  await b.send("PUT", "/api/checkin/2027-01-01", { sleepH: 7, weightKg: 71 });
  await b.send("PUT", "/api/measurements/2027-01-01", { armCm: 30 });
  avisarAbas(FILA);
  assert.equal(disco().length, 2);
  await tick();
  a.limparCopias("medidas", "ana"); avisarAbas(FILA); avisarAbas("ciclo:v1:purga");
  b.changed(); // qualquer mexida na outra aba grava a fila que ela tem na memória
  assert.deepEqual(disco().map((q: any) => q.body), [{ sleepH: 7 }]);
  assert.deepEqual(b.queue.map((q: any) => q.body), [{ sleepH: 7 }]);
  await tick();
  await b.send("PUT", "/api/measurements/2027-01-02", { armCm: 33 });
  rede = true; await b.flush();
  assert.deepEqual(escritas().map((x) => JSON.stringify(x.body)).sort(), ['{"armCm":33}', '{"sleepH":7}']);
});

test("#774 aba que não soube do apagar: antes de mandar, a fila da memória larga só o que é de antes", async () => {
  const a = await aba(), b = await aba();
  rede = false;
  await comida(b); await tick();
  a.limparCopias("comida", "ana"); await tick();
  // sem o aviso entre abas, com o aparelho regravado por ela
  const velho = { method: "POST", path: "/api/food", body: { text: "velho" }, conta: "ana", em: Date.now() - H, feita: real() - H, chave: "chave-ficticia-0002" };
  b.queue.push(velho);
  await b.send("POST", "/api/food", { text: "novo" });
  rede = true; await b.flush();
  assert.deepEqual(escritas().map((x) => x.body.text), ["novo"]);
});

test("#774 item sem dono: apagar uma categoria não o descarta; a pergunta continua, e \"são meus\" diz por que não entrou", async () => {
  const m = await aba();
  m.queue.push({ method: "POST", path: "/api/food", body: { text: "fictício" }, semDono: 1, em: Date.now() - H, feita: real() - H, chave: "chave-ficticia-0003" }); m.changed();
  m.limparCopias("comida", "ana");
  assert.equal(m.orfaos().length, 1);
  responder = (x) => (x.m === "POST" ? apagada("comida") : null);
  assert.equal(m.enviarOrfaos(), 1);
  await ate(() => m.queue[0]?.falha, "a recusa marcada no item");
  assert.match(m.avisos.join(), /Você apagou/);
});
