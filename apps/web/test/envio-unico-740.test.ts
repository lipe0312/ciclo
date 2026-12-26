// #740 Envio interrompido no aparelho: nada some da fila sem confirmação, nada sai duas vezes com chaves diferentes, a fila volta sozinha
// com recuo e a tela diz a verdade (pendente, enviando, falhou). O servidor falso guarda por chave, como o de verdade. Dados fictícios.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#hoje");
// só os ouvintes do app aberto agora (o reaberto não divide o aparelho com o anterior)
let ouve = new Map<string, (() => void)[]>();
const ouvinte = (t: string, f: () => void) => { ouve.set(t, [...(ouve.get(t) ?? []), f]); };
Object.assign(globalThis, { addEventListener: ouvinte }); Object.assign(document, { addEventListener: ouvinte });
const dispara = (t: string) => ouve.get(t)?.forEach((f) => f());
type Pedido = { m: string; p: string; body: any; chave: string | null };
let pedidos: Pedido[] = [], registros = new Map<string, string>(), avisos: string[] = [];
/** O que acontece com cada pedido: null = responde bem; "antes" = cai sem chegar; "depois" = grava e a resposta se perde; Response = erro. */
let rede: (x: Pedido) => null | "antes" | "depois" | "corta" | "portal" | Response = () => null;
let sinal: AbortSignal | undefined;
(globalThis as any).fetch = async (p: string, init?: any) => {
  const h = init?.headers ?? {}, x: Pedido = { m: init?.method ?? "GET", p, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body ?? null, chave: h["X-Ciclo-Envio"] ?? null };
  pedidos.push(x); sinal = init?.signal;
  const r = rede(x);
  if (r === "antes") throw new TypeError("Failed to fetch");
  if (r === "portal") return new Response("<html>Entre no Wi-Fi</html>", { headers: { "Content-Type": "text/html" } });
  if (r instanceof Response) return r;
  const k = x.chave ?? `sem-chave-${registros.size}`;
  if (!registros.has(k)) registros.set(k, `id-${registros.size}`);
  if (r === "depois") throw new TypeError("network connection was lost");
  if (r === "corta") return new Response('{"ok":tr', { headers: { "Content-Type": "application/json" } });
  return Response.json({ ok: true, id: registros.get(k) });
};
const erro = (status: number, code?: string, h: Record<string, string> = {}) => Response.json({ error: "x", code }, { status, headers: h });

let dir: string, M: any, versao = 0;
const abrir = async () => import(`${pathToFileURL(join(dir, "m.mjs")).href}?v=${++versao}`); // módulo novo = app reaberto
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ciclo-740-"));
  await build({
    stdin: { contents: `export { api, send, flush, queue, perfilDaConta, setHttpErrorHandler, tentarDeNovo, estadoDaFila } from "./src/lib/api/index.ts"; export { textoConexao } from "./src/lib/faixa/conexao.tsx";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: join(dir, "m.mjs"), write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
});
const novoApp = async (conta: string | null = "ana", fecha = true) => { if (M && fecha) M.queue.length = 0; M = await abrir(); M.perfilDaConta.atual = () => conta; M.setHttpErrorHandler((m: string) => avisos.push(m)); return M; };
beforeEach(async () => { localStorage.clear(); location.hash = "#hoje"; ouve = new Map(); pedidos = []; registros = new Map(); avisos = []; rede = () => null; await novoApp(); });

const serie = (ex = "Supino", n = 1) => M.send("POST", "/api/sessions/s1/sets", { exerciseId: ex, setNo: n, reps: 10 });
const comida = (text: string) => M.send("POST", "/api/food", { text });
const guardada = () => JSON.parse(localStorage.getItem("ciclo:v1:queue") ?? "[]") as any[];
const naFila = async (f: () => Promise<unknown>) => { const r = rede; rede = () => "antes"; await f(); rede = r; };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test("item da fila: 5xx, 429, 408 e 401 mantêm a série; sucesso tira", async () => {
  for (const [s, c] of [[500], [502], [503], [429], [408], [401, "entrar"], [401, "faceid"], [423, "conta_revisao"], [403, "aceite"]] as [number, string?][]) {
    await novoApp(); M.queue.length = 0;
    await naFila(() => serie());
    rede = (x) => (x.p === "/api/account" ? erro(401, "entrar") : erro(s, c));
    await M.flush().catch(() => {});
    assert.equal(M.queue.length, 1, `${s} ${c ?? ""}`); assert.equal(guardada().length, 1);
  }
  rede = () => null; await M.tentarDeNovo();
  assert.equal(M.queue.length, 0); assert.equal(registros.size, 1);
});

test("recusa definitiva não some calada: avisa, fica marcada e só sai depois de a pessoa insistir", async () => {
  await naFila(() => comida("arroz"));
  rede = () => erro(400);
  await M.flush();
  assert.equal(M.queue.length, 1); assert.equal(M.estadoDaFila().falhas, 1); assert.equal(avisos.length, 1);
  pedidos = []; await M.flush(); assert.equal(pedidos.length, 0, "não gira");
  await M.tentarDeNovo();
  assert.equal(pedidos.length, 1); assert.equal(M.queue.length, 0); assert.equal(avisos.length, 2);
});

test("o registro novo tira o antigo recusado: insistir não desfaz a correção; perfil novo não passa na frente do antigo", async () => {
  const ck = (energy: number) => M.send("PUT", "/api/checkin/2026-01-05", { energy });
  await naFila(() => ck(9)); rede = () => erro(400); await M.flush(); assert.equal(M.estadoDaFila().falhas, 1);
  rede = () => null; await ck(3); assert.equal(M.queue.length, 0);
  const pf = (minutes: number) => M.send("PATCH", "/api/profile", { data: { minutes } });
  await pf(30).catch(() => {}); M.perfilDaConta.atual = () => "ana"; M.queue.length = 0; // o módulo do perfil traz o store, que assume a conta
  await naFila(() => pf(45)); rede = () => erro(503); assert.equal(await pf(60), null); assert.equal(M.queue.length, 2);
  rede = () => null; pedidos = []; await M.flush(); assert.deepEqual(pedidos.map((x) => x.body.data.minutes), [45, 60]);
});

test("interromper antes, depois ou no meio da resposta: um registro só, com a mesma chave", async () => {
  for (const como of ["antes", "depois", "corta"] as const) {
    registros = new Map(); pedidos = [];
    rede = () => como;
    assert.equal(await comida(`arroz ${como}`), null, "vai para a fila");
    rede = () => null; await M.flush();
    assert.equal(registros.size, 1, como); assert.equal(M.queue.length, 0);
    assert.equal(new Set(pedidos.map((x) => x.chave)).size, 1); assert.match(pedidos[0]!.chave!, /^[\w-]{16,64}$/);
  }
});

test("app morto com o envio no ar: o registro já está no aparelho e, ao reabrir, sai com a mesma chave", async () => {
  let solta!: () => void;
  const f = globalThis.fetch;
  (globalThis as any).fetch = async (p: string, i: any) => { await f(p, i); return new Promise(() => { solta = () => {}; }); }; // grava e nunca responde
  void comida("feijão"); await tick();
  assert.equal(guardada().length, 1, "gravado antes de sair"); assert.equal(M.queue.length, 0, "no ar não é pendência na tela");
  (globalThis as any).fetch = f; void solta;
  await novoApp();
  assert.equal(M.queue.length, 1); await M.flush();
  assert.equal(registros.size, 1); assert.equal(guardada().length, 0);
});

test("o mesmo item em duas abas sai duas vezes com a mesma chave: um registro", async () => {
  await naFila(() => comida("pão"));
  const A = M, B = await novoApp("ana", false);
  await Promise.all([A.flush(), B.flush()]);
  assert.equal(pedidos.filter((x) => x.p === "/api/food").length, 3); assert.equal(registros.size, 1);
});

test("série com o servidor fora do ar (5xx) espera na fila; recusa definitiva sobe para a tela", async () => {
  rede = () => erro(503);
  assert.equal(await serie(), null); assert.equal(M.queue.length, 1); assert.equal(avisos.length, 0);
  rede = () => erro(400);
  await assert.rejects(M.send("POST", "/api/cardio", { minutes: 1 })); assert.equal(M.queue.length, 1); assert.equal(avisos.length, 1);
});

test("ordem: a série espera a sessão; comida não fica presa; o envio novo não passa na frente", async () => {
  await naFila(async () => { await M.send("POST", "/api/sessions", { id: "s1" }); await serie("Supino"); await comida("arroz"); });
  pedidos = [];
  rede = (x) => (x.p === "/api/sessions" ? erro(500) : null);
  await M.flush();
  assert.deepEqual(pedidos.map((x) => x.p).sort(), ["/api/food", "/api/sessions"]);
  pedidos = [];
  assert.equal(await serie("Remada"), null); assert.deepEqual(pedidos, [], "atrás da sessão que não foi");
  rede = () => null; await M.tentarDeNovo();
  assert.deepEqual(pedidos.map((x) => x.body.exerciseId ?? x.body.id), ["s1", "Supino", "Remada"]);
});

test("recuo e teto: não repete antes da hora, respeita o Retry-After e para de girar", async (t) => {
  await naFila(() => comida("arroz"));
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  const roda = async () => { pedidos = []; await M.flush(); return pedidos.length; };
  rede = () => erro(500);
  assert.equal(await roda(), 1); assert.equal(await roda(), 0, "ainda no recuo");
  let vezes = 1;
  for (let i = 0; i < 40; i++) { t.mock.timers.setTime(Date.now() + 6 * 60_000); vezes += await roda(); }
  assert.ok(vezes >= 5 && vezes <= 12, `${vezes} tentativas`); assert.equal(M.queue.length, 1, "parou, mas guardou"); assert.equal(M.estadoDaFila().falhas, 1);
  rede = () => erro(429, undefined, { "Retry-After": "120" });
  dispara("online"); await new Promise((r) => setImmediate(r)); await M.flush().catch(() => {});
  t.mock.timers.setTime(Date.now() + 60_000); assert.equal(await roda(), 0, "o servidor pediu 2 min");
  rede = () => null; t.mock.timers.setTime(Date.now() + 61_000); assert.equal(await roda(), 1); assert.equal(M.queue.length, 0);
});

test("a rede volta ou o app volta para a frente: a fila sai sozinha", async () => {
  for (const volta of ["online", "visibilitychange"]) {
    await naFila(() => comida("arroz")); assert.equal(M.queue.length, 1);
    dispara(volta); await tick(60); assert.equal(M.queue.length, 0, volta); assert.equal(M.queue.length, 0);
  }
});

test("sem sessão ou com a conta barrada a fila não fica perguntando sozinha; os dados da conta carregados a soltam", async (t) => {
  await naFila(async () => { await comida("arroz"); await comida("feijão"); }); pedidos = [];
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const passa = async (ms: number) => { t.mock.timers.tick(ms); for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  rede = (x) => (x.p === "/api/account" ? erro(401, "entrar") : erro(401, "faceid"));
  await M.flush(); assert.equal(pedidos.filter((x) => x.p === "/api/food").length, 1, "a resposta vale para todos"); pedidos = [];
  for (let i = 0; i < 5; i++) await passa(600_000);
  assert.equal(pedidos.length, 0); assert.equal(M.queue.length, 2);
  rede = () => null; await M.api("GET", "/api/state?date=2026-01-05"); await passa(10); await passa(3000);
  assert.equal(M.queue.length, 0);
});

test("Wi-Fi com página de login não conta como gravado; todo pedido tem prazo", async () => {
  rede = () => "portal";
  assert.equal(await comida("arroz"), null); assert.equal(M.queue.length, 1);
  assert.ok(sinal instanceof AbortSignal);
});

test("item parado há mais de 30 dias pede confirmação antes de sair", async () => {
  await naFila(() => comida("antiga")); M.queue[0].em = Date.now() - 31 * 86_400_000;
  pedidos = []; await M.flush(); assert.equal(pedidos.length, 0); assert.equal(M.estadoDaFila().falhas, 1);
  await M.tentarDeNovo(); assert.equal(M.queue.length, 0);
});

test("item antigo sem chave ganha uma, gravada antes de sair", async () => {
  M.queue.push({ method: "POST", path: "/api/food", body: { text: "x" }, conta: "ana" });
  rede = () => "depois"; await M.flush().catch(() => {});
  assert.ok(guardada()[0].chave); rede = () => null; await M.tentarDeNovo();
  assert.equal(registros.size, 1);
});

test("foto: tentar de novo com o mesmo arquivo leva a mesma chave; outro arquivo, outra", async () => {
  const f = (s: string) => new Blob([s], { type: "image/png" });
  rede = () => "depois"; await assert.rejects(M.api("POST", "/api/media?equipmentId=x", null, f("foto-1")));
  rede = () => null; const r = await M.api("POST", "/api/media?equipmentId=x", null, f("foto-1")); assert.ok(r.id);
  await M.api("POST", "/api/media?equipmentId=x", null, f("foto-2"));
  assert.equal(registros.size, 2); assert.equal(pedidos[0]!.chave, pedidos[1]!.chave);
});

test("a peça de conexão não diz que salvou antes da confirmação", () => {
  const t = (fila: number, e = {}) => M.textoConexao(true, true, fila, false, false, e);
  assert.deepEqual(t(2, { enviando: true }), ["enviando", "Enviando", "2 alterações", ""]);
  assert.deepEqual(t(1), ["pendente", "1 pendente", "enviar agora", ""]);
  assert.deepEqual(t(3, { falhas: 1 }), ["falhou", "1 não foi salva", "tentar de novo", "3 alterações na fila"]);
  for (const x of [t(2, { enviando: true }), t(1), t(3, { falhas: 2 })]) assert.doesNotMatch(x!.join(" "), /salvo|sem conexão/i);
});
