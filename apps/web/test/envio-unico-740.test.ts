// #740 Envio interrompido no aparelho: nada some da fila sem confirmação, nada sai duas vezes com chaves diferentes, a fila volta sozinha
// com recuo e a tela diz a verdade (pendente, enviando, falhou). O servidor falso guarda por chave, como o de verdade. Dados fictícios.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador, type No } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#hoje");
// só os ouvintes do app aberto agora (o reaberto não divide o aparelho com o anterior)
let ouve = new Map<string, (() => void)[]>();
const ouvinte = (t: string, f: () => void) => { ouve.set(t, [...(ouve.get(t) ?? []), f]); };
Object.assign(globalThis, { addEventListener: ouvinte }); Object.assign(document, { addEventListener: ouvinte });
const dispara = (t: string) => ouve.get(t)?.forEach((f) => f());
type Pedido = { m: string; p: string; body: any; chave: string | null; conta: string | null };
let pedidos: Pedido[] = [], registros = new Map<string, string>(), avisos: string[] = [];
/** O que acontece com cada pedido: null = responde bem; "antes" = cai sem chegar; "depois" = grava e a resposta se perde; Response = erro. */
let rede: (x: Pedido) => null | "antes" | "depois" | "corta" | "portal" | Response = () => null;
let sinal: AbortSignal | undefined;
(globalThis as any).fetch = async (p: string, init?: any) => {
  const h = init?.headers ?? {}, x: Pedido = { m: init?.method ?? "GET", p, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body ?? null, chave: h["X-Ciclo-Envio"] ?? null, conta: h["X-Ciclo-Conta"] ?? null };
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
    stdin: { contents: `export { api, send, flush, queue, perfilDaConta, setHttpErrorHandler, tentarDeNovo, descartarRecusados, recarga, enfileirar, estadoDaFila } from "./src/lib/api/index.ts"; export { textoConexao, Conexao } from "./src/lib/faixa/conexao.tsx"; export { onQueue } from "./src/lib/api/index.ts";
      export { limparNavegador } from "./src/screens/conta/comum.tsx"; export { agendar as adiar, efetivarNaSaida } from "./src/lib/conversa/fila-desfazer.ts"; export { saveCheckin, D } from "./src/lib/diario/estado.ts";
      export { Checkin, salvoCheckin } from "./src/screens/diario/checkin.tsx"; export { mexerCampos, camposDe, apagarRascunho } from "./src/lib/store/rascunhos.ts"; export { valoresDoRascunho } from "@ciclo/core"; export { default as TreinoAtual } from "./src/screens/perfil/treino-atual.tsx"; export { Toast, toast } from "./src/lib/aviso/toast.tsx"; export { S, commit } from "./src/lib/store/index.ts"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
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
  rede = () => null;
  // #739 o 401 levou ao #entrar: nada sai até o servidor confirmar a conta depois do login (aqui, a marca é solta como o loadServer faz)
  localStorage.removeItem("ciclo:v1:cache-conferir");
  await M.tentarDeNovo();
  assert.equal(M.queue.length, 0); assert.equal(registros.size, 1);
});

test("recusa definitiva não some calada: avisa, fica marcada, continua depois de insistir e só sai com sucesso ou descarte", async () => {
  await naFila(() => comida("arroz"));
  rede = () => erro(400);
  await M.flush();
  assert.equal(M.queue.length, 1); assert.equal(M.estadoDaFila().falhas, 1); assert.equal(avisos.length, 1);
  pedidos = []; await M.flush(); assert.equal(pedidos.length, 0, "não gira");
  await M.tentarDeNovo();
  assert.equal(pedidos.length, 1); assert.equal(avisos.length, 2);
  assert.equal(M.queue.length, 1, "recusado de novo: continua"); assert.equal(guardada().length, 1); assert.equal(M.estadoDaFila().recusados, 1);
  await naFila(() => comida("feijão")); assert.equal(M.queue.length, 2);
  let recarregou = 0; M.recarga.app = () => recarregou++;
  M.descartarRecusados(); // o pendente que não foi recusado não vai junto
  assert.deepEqual(guardada().map((q) => q.body.text), ["feijão"]); assert.equal(recarregou, 1, "a tela mostrava o registro descartado");
  rede = () => null; await M.tentarDeNovo(); assert.equal(M.queue.length, 0); assert.equal(registros.size, 1);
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

// ---- segunda rodada: os casos que as revisões acharam ----
/** Relógio falso: passa `ms` em passos de meio segundo e devolve os pedidos feitos. */
async function passa(t: any, ms: number) {
  pedidos = [];
  for (let s = 0; s < ms; s += 500) { t.mock.timers.tick(500); for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); }
  return pedidos.length;
}
test("erro do servidor (ou Retry-After) seguido de queda de rede: o recuo vale e, no limite, vira falha visível", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  for (const r of [() => erro(500), () => erro(429, undefined, { "Retry-After": "30" })]) {
    await novoApp(); rede = r; await comida("arroz"); assert.equal(M.queue.length, 1);
    t.mock.timers.setTime(Date.now() + 400_000); rede = () => "antes";
    const minuto = await passa(t, 60_000); assert.ok(minuto <= 8, `${minuto} pedidos em 1 min`);
    await passa(t, 40 * 60_000); assert.equal(await passa(t, 20 * 60_000), 0, "parou de tentar sozinho");
    assert.equal(M.estadoDaFila().falhas, 1); assert.equal(guardada().length, 1, "parou, mas guardou");
    rede = () => null; dispara("online"); await passa(t, 1000); assert.equal(M.queue.length, 0, "a rede voltou");
  }
});

test("muitos itens com o recuo vencido e o servidor ocupado: sem rajada; quem espera outro não acorda o relógio", async (t) => {
  await naFila(async () => { for (let i = 0; i < 6; i++) await comida(`item ${i}`); });
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  rede = () => erro(429); await M.flush().catch(() => {}); t.mock.timers.setTime(Date.now() + 400_000);
  await M.flush().catch(() => {}); const n = await passa(t, 30_000); assert.ok(n <= 10, `${n} pedidos em 30 s`);
});

test("sair com um envio no ar: a falha que chega depois não regrava nada no aparelho", async () => {
  for (const como of ["mesma aba", "outra aba", "perfil"]) {
    await novoApp(); localStorage.clear();
    const f = globalThis.fetch; let derruba!: () => void; const seguiu: string[] = [];
    (globalThis as any).fetch = (p: string) => (seguiu.push(p), new Promise((_, rej) => { derruba = () => rej(new TypeError("timeout")); }));
    try {
      const envio = como === "perfil" ? M.send("PATCH", "/api/profile", { data: { minutes: 30 } }) : comida("arroz da ana");
      M.perfilDaConta.atual = () => "ana"; await tick(40);
      localStorage.setItem("ciclo:v1:saindo", "1");
      if (como === "outra aba") { localStorage.removeItem("ciclo:v1:queue"); localStorage.removeItem("ciclo:v1:saindo"); localStorage.setItem("ciclo:v1:saiu", "1"); }
      else M.limparNavegador();
      derruba(); await envio.catch(() => {}); await tick(40);
      assert.doesNotMatch(localStorage.getItem("ciclo:v1:queue") ?? "", /arroz|minutes/, como); assert.equal(M.queue.length, 0, como);
      if (como !== "outra aba") { seguiu.length = 0; M.enfileirar("POST", "/api/food", { text: "tardio" }); dispara("online"); await tick(40); assert.deepEqual(seguiu, [], como); assert.doesNotMatch(localStorage.getItem("ciclo:v1:queue") ?? "", /tardio/); }
    } finally { globalThis.fetch = f; }
  }
});

test("item de outra conta não conta na tela, não sai e não é mexido pelo toque desta", async () => {
  await naFila(() => comida("arroz")); rede = () => erro(400); await M.flush(); await naFila(() => comida("feijão"));
  const antes = JSON.stringify(M.queue); assert.equal(M.estadoDaFila().total, 2);
  M.perfilDaConta.atual = () => "bia"; rede = () => null; pedidos = [];
  assert.deepEqual([M.estadoDaFila().falhas, M.estadoDaFila().recusados, M.estadoDaFila().total], [0, 0, 0]);
  await M.tentarDeNovo(); M.recarga.app = () => {}; M.descartarRecusados(); dispara("online"); await tick(40);
  assert.equal(JSON.stringify(M.queue), antes); assert.equal(pedidos.length, 0);
});

test("duas abas: uma não apaga o que a outra guardou nem ressuscita o que ela já mandou", async () => {
  await naFila(() => comida("comum"));
  const A = M, B = await novoApp("ana", false), manda = (X: any, text: string) => X.send("POST", "/api/food", { text });
  rede = () => "antes"; await manda(A, "da A"); await manda(B, "da B");
  assert.deepEqual(guardada().map((q) => q.body.text).sort(), ["comum", "da A", "da B"]);
  rede = () => null; await A.flush(); assert.deepEqual(guardada().map((q) => q.body.text), ["da B"]);
  pedidos = []; await B.flush();
  assert.deepEqual(pedidos.map((x) => x.body.text), ["da B"], "o que a A mandou não sai de novo"); assert.equal(guardada().length, 0);
});

test("duas abas: a versão antiga de um registro não volta por cima da nova", async () => {
  const ck = (X: any, energy: number) => X.send("PUT", "/api/checkin/2026-01-05", { energy });
  await naFila(() => ck(M, 1)); const A = M, B = await novoApp("ana", false);
  await ck(B, 5); pedidos = []; await A.flush(); assert.equal(pedidos.length, 0); assert.equal(guardada().length, 0);
});

test("aberto sem sinal (a tela ainda sem conta): o envio leva o dono do item; recusado por ser de outra conta, fica guardado", async () => {
  await comida("aquece"); await novoApp(null); pedidos = []; // o aparelho lembra a ana
  await comida("arroz"); assert.equal(pedidos.at(-1)!.conta, "ana");
  rede = () => erro(409, "conta_mudou"); assert.equal(await comida("feijão"), null);
  assert.equal(M.queue.length, 1); assert.equal(guardada()[0].conta, "ana");
});

test("fechar o app com o Desfazer no ar: a comida é gravada antes e sai com a mesma chave; depois de Sair, nada", async () => {
  const adia = () => M.adiar({ id: "p1", texto: "Comida registrada", conta: "ana", saida: { url: "/api/food", corpo: { text: "ovo" } }, desfazer() {}, efetivar: async () => {} }, 60_000);
  adia(); rede = () => "antes"; M.efetivarNaSaida(); await tick();
  assert.equal(guardada().length, 1, "o keepalive falhou e a comida ficou"); assert.equal(guardada()[0].chave, pedidos.at(-1)!.chave);
  adia(); rede = () => "depois"; M.efetivarNaSaida(); await tick();
  await novoApp(); rede = () => null; await M.flush(); assert.equal(registros.size, 2); assert.equal(guardada().length, 0);
  adia(); M.efetivarNaSaida(); await tick(); assert.equal(guardada().length, 0, "chegou: não fica pendente"); assert.equal(registros.size, 3);
  adia(); M.limparNavegador(); pedidos = []; M.efetivarNaSaida(); await tick(); assert.equal(pedidos.length, 0); assert.equal(guardada().length, 0);
});

test("check-in: só diz salvo quando o servidor confirmou", async () => {
  const v = { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0 };
  assert.equal(await M.saveCheckin("2026-01-05", v), "ok");
  rede = () => "antes"; assert.equal(await M.saveCheckin("2026-01-05", v), "fila"); M.queue.length = 0;
  rede = () => erro(400); assert.equal(await M.saveCheckin("2026-01-05", v), "erro");
});

// #739 o que a pessoa marcou no check-in mora no rascunho preso à conta (lib/store/rascunhos.ts)
const rascunhoDoCheckin = () => `ck:${M.D.sel}`;
const marcar = (v: object) => { M.apagarRascunho(rascunhoDoCheckin()); M.mexerCampos(rascunhoDoCheckin(), M.salvoCheckin(M.D.sel), v); };
const marcado = () => M.valoresDoRascunho(M.camposDe(rascunhoDoCheckin(), M.salvoCheckin(M.D.sel)));

test("check-in e treino atual: a tela só escreve \"salvo\" com a confirmação; sem ela, diz que está neste aparelho", async () => {
  (globalThis as any).window ??= globalThis; (document as any).getElementById ??= () => null; // o ditado do check-in pergunta ao navegador
  const raiz = document.createElement("div") as unknown as No, texto = () => raiz.textContent.replace(/\s+/g, " ");
  const toca = async (Tela: any, rotulo: RegExp) => {
    M.render(null, raiz); M.render(M.h("div", {}, M.h(Tela, {}), M.h(M.Toast, {})), raiz); await tick(150);
    const b = raiz.todos().find((e) => e.localName === "button" && rotulo.test(e.textContent)); assert.ok(b, texto()); b.click(); await tick(120);
    return raiz.todos().find((e) => /toast-raiz/.test(e.className))!.textContent;
  };
  await M.send("PATCH", "/api/profile", { data: { minutes: 30 } }).catch(() => {}); M.perfilDaConta.atual = () => "ana"; M.queue.length = 0; // o store carregado assume a conta
  const checkin = () => { M.D.checkins = {}; M.S.week.checkins = {}; marcar({ sleepH: 7, energy: 0, soreness: 0, stress: 0, food: 0 }); return toca(M.Checkin, /Salvar/); };
  M.S.profile = { ...M.S.profile, treinoAtual: { divisoes: [{ nome: "Treino A", grupos: ["biceps"], exercicios: [{ nome: "Rosca fictícia", grupo: "biceps" }] }] } };
  const treino = () => toca(M.TreinoAtual, /Concluir Treino A/);
  assert.match(await checkin(), /Check-in salvo/); assert.match(await treino(), /Treino A salvo/);
  rede = () => "antes";
  for (const t of [await checkin(), await treino()]) { assert.match(t, /guardado neste aparelho/); assert.doesNotMatch(t, /salvo/i); }
  assert.doesNotMatch(texto(), /Treino A salvo/); M.render(null, raiz);
});

/** Monta a peça como na casca (redesenha a cada mudança da fila) e guarda tudo o que a região viva disse. */
async function peca() {
  const raiz = document.createElement("div") as unknown as No, falas: string[] = [], regioes = () => raiz.todos().filter((e) => e.getAttribute("role") === "status" && !/descartar/.test(e.textContent));
  const desenha = () => { M.render(M.h("div", {}, M.h(M.Conexao, {})), raiz); };
  desenha(); await tick(120); const regiao = regioes()[0]!; assert.ok(regiao, "a região já existe antes de haver o que dizer"); assert.equal(regiao.textContent, "");
  const olha = async (ms = 150) => { for (let i = 0; i < ms / 10; i++) { desenha(); await tick(10); assert.ok(regioes().some((e) => e === regiao), "a região continua montada"); assert.ok(regioes().filter((e) => e.textContent).length <= 1); const f = regiao.textContent; if (f !== (falas.at(-1) ?? "")) falas.push(f); } };
  M.onQueue(desenha);
  return { raiz, falas, olha, fim: () => M.render(null, raiz), botao: (r: RegExp) => raiz.todos().find((e) => e.localName === "button" && r.test(e.textContent))! };
}
test("leitor de tela: a peça de conexão anuncia o estado, não cada tentativa", async (t) => {
  const p = await peca(); rede = () => "antes"; await comida("arroz"); await p.olha();
  assert.equal(p.falas.length, 1); assert.match(p.falas[0]!, /esperando/);
  for (let i = 0; i < 4; i++) { await M.flush().catch(() => {}); await p.olha(60); }
  await comida("feijão"); await p.olha(); assert.equal(p.falas.length, 1, p.falas.join(" | "));
  rede = () => erro(400); await M.flush(); await p.olha(); assert.match(p.falas.at(-1)!, /não foram salvas/);
  const f0 = globalThis.fetch; (globalThis as any).fetch = async (u: string, i: any) => { await tick(60); return f0(u, i); }; t.after(() => { globalThis.fetch = f0; });
  p.falas.length = 0; p.falas.push("x"); p.botao(/tentar de novo/).click(); await p.olha(400); assert.ok(p.falas.some((f) => /Enviando/.test(f)) && /não foram salvas/.test(p.falas.at(-1)!), "o toque da pessoa tem resposta: " + p.falas.join(" | "));
  rede = () => null; p.botao(/tentar de novo/).click(); await p.olha(400); assert.match(p.falas.at(-1)!, /Tudo enviado/); p.fim();
});

test("descartar diz o que vai sair", async () => {
  const p = await peca(); await naFila(async () => { await comida("arroz"); }); rede = () => erro(400); await M.flush(); await p.olha(300);
  const b = () => p.botao(/descartar/); assert.match(b().textContent, /descartar 1 registro/); assert.match(b().textContent, /comida/); assert.equal(b().getAttribute("aria-label"), null);
  b().click(); await p.olha(60); assert.match(b().textContent, /descartar 1 registro/); assert.match(b().textContent, /toque de novo/);
  await naFila(() => M.send("PUT", "/api/checkin/2026-01-05", { energy: 1 })); await M.flush(); await p.olha(); assert.match(b().textContent, /2 registros/); p.fim();
});

test("check-in recusado na hora: não fica como feito e o que a pessoa marcou continua na tela", async () => {
  const v = { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, note: "nota fictícia" }, d = M.D.sel;
  M.D.checkins = {}; M.S.week.checkins = {}; rede = () => erro(422);
  assert.equal(await M.saveCheckin(d, v), "erro"); assert.equal(M.D.checkins[d], undefined); assert.equal(M.S.week.checkins[d], undefined);
  rede = () => null; await M.saveCheckin(d, v); rede = () => erro(422); await M.saveCheckin(d, { ...v, energy: -1 });
  assert.equal(M.D.checkins[d].energy, 2, "volta o que o servidor tem");
  // na tela: o cartão segue aberto, com o motivo
  (globalThis as any).window ??= globalThis; (document as any).getElementById ??= () => null;
  M.D.checkins = {}; M.S.week.checkins = {}; marcar(v);
  const raiz = document.createElement("div") as unknown as No, desenha = () => M.render(M.h("div", {}, M.h(M.Checkin, {})), raiz); desenha();
  raiz.todos().find((e) => e.localName === "button" && /Salvar check-in/.test(e.textContent))!.click(); await tick(60); desenha(); await tick(60);
  assert.match(raiz.textContent, /não foi salvo/i); assert.ok(raiz.todos().some((e) => e.localName === "button" && /Salvar check-in/.test(e.textContent))); M.render(null, raiz);
  assert.equal(marcado().energy, 2); assert.equal(marcado().note, "nota fictícia");
});

test("série no treino em andamento: recusada, na hora ou pela fila, ou não gravada, gera aviso", async () => {
  rede = () => erro(422); await assert.rejects(serie()); assert.equal(avisos.length, 1, "na hora");
  await naFila(() => serie()); rede = () => erro(422); await M.flush(); assert.equal(avisos.length, 2, "pela fila");
  rede = () => Response.json({ ok: true, saved: false }); await assert.rejects(serie("Remada")); assert.equal(avisos.length, 3); assert.match(avisos[2]!, /série não entrou/);
  // o aviso é o toast do app (main.tsx), que fica fora do cabeçalho: vale também no modo treino
  assert.match(readFileSync(join(WEB, "src/main.tsx"), "utf8"), /setHttpErrorHandler\(\(msg, e\) => \{.*toast\(msg/);
  const raiz = document.createElement("div") as unknown as No; M.render(M.h(M.Toast, {}), raiz); M.setHttpErrorHandler((m: string) => M.toast(m, "erro"));
  rede = () => erro(422); await assert.rejects(serie()); await tick(120); assert.ok(raiz.textContent.length > 10, "aparece na tela"); M.render(null, raiz);
});
