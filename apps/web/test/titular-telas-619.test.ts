// #619 Telas dos direitos do titular, renderizadas de verdade (Preact + DOM mínimo): consequência antes de confirmar, código antes de
// a sessão cair, nenhum sucesso antes de `comprovado`, desfazer que falha sem mentir e nada apagado voltando pela fila. Tudo fictício.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#conta/dados");

// como no navegador, setItem mora no protótipo de Storage (é o que a tela trava depois de confirmar a exclusão)
class Storage { setItem(k: string, v: string) { nav.mem.set(k, String(v)); } }
const antigo = (globalThis as any).localStorage, ls = new Storage();
for (const k of ["getItem", "removeItem", "clear"]) Object.defineProperty(ls, k, { value: antigo[k] });
Object.defineProperties(ls, { length: { get: () => nav.mem.size }, key: { value: (i: number) => [...nav.mem.keys()][i] ?? null } });
Object.assign(globalThis, { Storage, localStorage: ls });
const gravar = Storage.prototype.setItem;
const ouvintes: Record<string, (e: unknown) => void> = {};
(globalThis as any).addEventListener = (t: string, f: (e: unknown) => void) => { ouvintes[t] = f; };

type Pedido = { m: string; p: string; body: any };
const chamadas: Pedido[] = [];
let responder: (p: Pedido) => Response | null = () => null;
(globalThis as any).fetch = async (p: string, init: RequestInit = {}) => {
  const x = { m: init.method ?? "GET", p, body: init.body ? JSON.parse(String(init.body)) : null };
  chamadas.push(x);
  if (p === "/auth/legal") return Response.json({ controlador: { email: "contato@exemplo.test" } });
  return responder(x) ?? Response.json({ ok: true });
};

let M: any, dir = "";
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ciclo-619-"));
  const saida = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { flush, perfilDaConta, queue } from "./src/lib/api/index.ts";
      export { limparCopias } from "./src/screens/conta/limpar-aparelho.ts";
      export { S } from "./src/lib/store/index.ts";
      export { avisarAmbiente } from "./src/lib/ambiente.ts";
      export { Titular } from "./src/screens/conta/titular.tsx";
      export { ApagarConta } from "./src/screens/conta/apagar-conta.tsx";
      export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: saida, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(saida).href);
});
process.on("exit", () => { if (dir) rmSync(dir, { recursive: true, force: true }); });

const tick = () => new Promise((r) => setTimeout(r, 5));
const ate = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await tick(); };
let raiz: No | null = null;
function montar(el: unknown) { if (raiz) M.render(null, raiz); raiz = document.createElement("div") as unknown as No; M.render(el, raiz); return raiz; }
const achar = (rotulo: string, onde = raiz!) => onde.todos().filter((e) => e.localName === "button" || e.localName === "a").find((e) => texto(e).startsWith(rotulo));
const tocar = async (rotulo: string, onde = raiz!) => { const b = achar(rotulo, onde); assert.ok(b, `botão "${rotulo}" não existe em: ${texto(onde)}`); b.click(); await tick(); await tick(); };
const digitar = async (palavra: string) => { const i = raiz!.todos().find((e) => e.localName === "input")!; i.value = palavra; i.dispatch("input"); await tick(); };
const enviar = async () => { raiz!.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick(); await tick(); };
const posts = () => chamadas.filter((x) => x.m !== "GET").map((x) => [x.p, x.body]);

const CODIGO = "ABCD2345EFGH6789JKLM";
const EM = Date.UTC(2026, 11, 23, 15, 0), DEPOIS = Date.UTC(2098, 11, 30, 15, 0) /* longe: a tela compara com o relógio */;
const pedido = (x: Record<string, unknown> = {}) => ({ id: "p1", tipo: "eliminar_conta", categoria: null, estado: "em_carencia", codigo: CODIGO, criadoEm: EM, confirmadoEm: EM, executarEm: DEPOIS, encerradoEm: null, ...x });
const zeros = Object.fromEntries(["treinos", "comida", "dores", "exames", "medidas", "diario", "midia", "conversas_ia", "academias"].map((c) => [c, { registros: 0, fora: false }]));
const DADOS = { categorias: { ...zeros, exames: { registros: 3, fora: false } }, recebe: { google: false, chaves: ["openai"], iaConectada: false, avisos: false, espelho: false, iaDoApp: [] } };
const semRede = () => { throw new TypeError("Failed to fetch"); };
const corpo = () => (document as any).body as No;
beforeEach(() => {
  chamadas.length = 0; responder = () => null; Storage.prototype.setItem = gravar;
  for (const n of [...corpo().childNodes]) { M?.render(null, n); corpo().removeChild(n); }
});

test("apagar categoria: consequência, cópias e Exportar antes; só confirma com a palavra, limpa fila e cópias e não anuncia sucesso", async () => {
  M.queue.length = 0; M.S.account = { id: "conta-ana" };
  M.queue.push({ method: "POST", path: "/api/exames", body: { x: 1 }, conta: "conta-ana" }, { method: "POST", path: "/api/sessions", body: { x: 2 }, conta: "conta-ana" });
  nav.mem.set("ciclo:v1:srv:2026-12-23", "{}"); nav.mem.set("ciclo:aparencia", "{}");
  responder = (x) => x.p === "/api/titular/dados" ? Response.json(DADOS)
    : x.p === "/api/titular/pedidos" ? Response.json({ pedido: pedido({ tipo: "eliminar_categoria", categoria: "exames", estado: "aguardando_confirmacao" }) }, { status: 201 })
    : x.p.endsWith("/confirmar") ? Response.json({ ok: true, pedido: pedido({ tipo: "eliminar_categoria", categoria: "exames", estado: "executando" }) })
    : x.p === "/api/exames" || x.p === "/api/sessions" ? semRede() : null;
  montar(M.h(M.Titular, { parte: "guarda", categoria: "exames" }));
  await ate(() => /Hoje: 3 registros/.test(texto(raiz!)));
  const t = texto(raiz!);
  assert.match(t, /O que sai/); assert.match(t, /Não tem volta/); assert.ok(achar("Exportar meus dados"));
  await enviar();
  assert.deepEqual(posts(), [], "sem a palavra nada sai");
  await digitar("apagar"); await enviar();
  await ate(() => nav.loc.hash === "#conta/dados/pedidos");
  assert.deepEqual(posts().filter(([p]) => String(p).startsWith("/api/titular")), [["/api/titular/pedidos", { tipo: "eliminar_categoria", categoria: "exames" }], ["/api/titular/pedidos/p1/confirmar", { palavra: "apagar" }]]);
  assert.deepEqual(M.queue.map((q: any) => q.path), ["/api/sessions"], "o exame sai da fila; o treino, de outra categoria, fica");
  assert.equal(nav.mem.has("ciclo:v1:srv:2026-12-23"), false, "a cópia de tela saiu");
  assert.equal(nav.mem.has("ciclo:aparencia"), true);
  assert.doesNotMatch(texto(raiz!), /apagado e conferido|Apagado com sucesso/i);
  M.queue.length = 0; M.S.account = null;
});

test("Meus pedidos: só o comprovado diz que apagou; executando, falhou e expirado dizem a verdade", async () => {
  const base = { tipo: "eliminar_categoria", categoria: "exames", executarEm: null };
  responder = () => Response.json({ pedidos: [pedido({ ...base, id: "a", estado: "executando" }), pedido({ ...base, id: "b", estado: "falhou" }),
    pedido({ ...base, id: "c", estado: "expirado" })] });
  montar(M.h(M.Titular, { parte: "pedidos" }));
  await ate(() => /Apagar Exames/.test(texto(raiz!)));
  const t = texto(raiz!);
  assert.doesNotMatch(t, /apagado e conferido/i);
  assert.match(t, /parte desses dados pode já ter sido apagada/i);
  assert.match(t, /nada foi apagado/i);
});

test("desfazer com 503 tente_de_novo: a exclusão continua marcada, Tentar de novo, e só então Pedido desfeito com o código", async () => {
  let falha = true;
  responder = (x) => x.p === "/api/titular/pedidos" ? Response.json({ pedidos: [pedido()] })
    : x.p.endsWith("/desfazer") ? (falha ? Response.json({ error: "tente de novo", code: "tente_de_novo" }, { status: 503 }) : Response.json({ ok: true, pedido: pedido({ estado: "cancelado" }) })) : null;
  montar(M.h(M.Titular, { parte: "pedidos" }));
  await ate(() => !!achar("Desfazer"));
  await tocar("Desfazer");
  await ate(() => !!achar("Tentar de novo"));
  assert.match(texto(raiz!), /A exclusão continua marcada e nada mudou/);
  assert.doesNotMatch(texto(raiz!), /Pedido desfeito|Não dá para saber/);
  assert.match(texto(raiz!), /contato@exemplo\.test/);
  falha = false;
  await tocar("Tentar de novo");
  await ate(() => /Pedido desfeito/.test(texto(raiz!)));
  assert.match(texto(raiz!), /ABCD/);
});

test("apagar conta: aviso dos 7 dias antes, nada pedido sem a palavra, e o comprovante com código, data e como desfazer", async () => {
  nav.mem.set("ciclo:v1:srv:2026-12-23", "{}");
  nav.mem.set("ciclo:v1:rascunhos", JSON.stringify({ conta: "conta-ana", itens: { chat: { em: Date.now(), v: { t: "fictício" } }, "dor:lombar": { em: Date.now(), v: { nota: "fictício" } } } }));
  responder = (x) => x.p === "/api/titular/pedidos" ? Response.json({ pedido: pedido({ estado: "aguardando_confirmacao", codigo: null, confirmadoEm: null, executarEm: null }) }, { status: 201 })
    : x.p.endsWith("/confirmar") ? Response.json({ ok: true, pedido: pedido() }) : null;
  montar(M.h(M.ApagarConta, { donaComOutras: false, conta: "conta-ana" }));
  assert.match(texto(raiz!), /7 dias/);
  await tocar("Apagar minha conta");
  assert.match(texto(raiz!), /sem volta/); assert.match(texto(raiz!), /aparece um código/);
  await enviar();
  assert.deepEqual(posts(), [], "sem a palavra nada sai");
  await digitar("apagar"); await enviar();
  await ate(() => /Pedido confirmado/.test(texto(corpo())));
  assert.deepEqual(posts(), [["/api/titular/pedidos", { tipo: "eliminar_conta" }], ["/api/titular/pedidos/p1/confirmar", { palavra: "apagar" }]]);
  const t = texto(corpo());
  assert.match(t, /será apagada em 30\/12 às 12:00/); assert.match(t, /ABCD/); assert.match(t, /Como desfazer/);
  assert.ok(achar("Copiar código", corpo())); assert.ok(achar("Ir para o login", corpo()));
  assert.equal(nav.mem.has("ciclo:v1:srv:2026-12-23"), false);
  assert.equal(nav.mem.has("ciclo:v1:rascunhos"), false, "#757 o rascunho do Chat e o da nota de dor saem junto");
});

test("apagar conta: confirmação recusada (503) não mostra comprovante e diz que nada foi apagado", async () => {
  responder = (x) => x.p === "/api/titular/pedidos" ? Response.json({ pedido: pedido({ estado: "aguardando_confirmacao", codigo: null }) })
    : x.p.endsWith("/confirmar") ? Response.json({ error: "indisponível", code: "exclusao_indisponivel" }, { status: 503 }) : null;
  montar(M.h(M.ApagarConta, { donaComOutras: false }));
  await tocar("Apagar minha conta");
  await digitar("apagar"); await enviar();
  await ate(() => /nada foi apagado/.test(texto(raiz!)));
  assert.match(texto(raiz!), /Não dá para apagar agora/);
  assert.equal(corpo().childNodes.length, 0);
});

test("o que o app guarda: contagem do servidor por categoria; sem resposta, nunca zeros; quem recebe só o ligado", async () => {
  responder = () => Response.json(DADOS);
  montar(M.h(M.Titular, { parte: "guarda" }));
  await ate(() => /3 registros/.test(texto(raiz!)));
  assert.match(texto(raiz!), /Sim, tratamos dados seus|Exames/);
  assert.match(texto(raiz!), /Base legal/);
  montar(M.h(M.Titular, { parte: "recebe" }));
  await ate(() => /Cloudflare/.test(texto(raiz!)));
  assert.match(texto(raiz!), /OpenAI/);
  assert.doesNotMatch(texto(raiz!), /Google Gemini|Confirma quem você é|Serviço de notificação/);
  responder = () => Response.json({ error: "x" }, { status: 500 });
  montar(M.h(M.Titular, { parte: "guarda" }));
  await ate(() => /Não consegui carregar/.test(texto(raiz!)));
  assert.doesNotMatch(texto(raiz!), /nada guardado/);
});

const fila = async (itens: any[], resposta: (x: Pedido) => Response | null, atual: string | null = "conta-ana") => {
  M.queue.length = 0; M.queue.push(...itens); M.perfilDaConta.atual = () => atual; chamadas.length = 0; responder = resposta;
  await M.flush();
  return { enviados: chamadas.filter((x) => x.m === "POST").map((x) => x.p), ficou: M.queue.map((q: any) => q.path), donos: M.queue.map((q: any) => q.conta) };
};
const item = (path: string, conta?: string) => ({ method: "POST", path, body: {}, ...(conta ? { conta } : {}) });
const erro = (status: number, code: string) => (x: Pedido) => x.p === "/api/a" ? Response.json({ error: "x", code }, { status }) : null;

test("fila: item sem dono não sai em conta nenhuma, não ganha dono e não trava os outros", async () => {
  for (const atual of ["conta-ana", "conta-bia", null]) {
    const r = await fila([item("/api/velho"), item("/api/a", atual ?? "conta-ana")], () => null, atual);
    assert.deepEqual(r.enviados, ["/api/a"], String(atual));
    assert.deepEqual([r.ficou, r.donos], [["/api/velho"], [undefined]]);
  }
  M.queue.length = 0; M.perfilDaConta.atual = () => null;
});

test("fila: 401 guarda o item e para a drenagem, na ordem", async () => {
  for (const code of ["entrar", "faceid"]) {
    const r = await fila([item("/api/a", "conta-ana"), item("/api/b", "conta-ana"), item("/api/c", "conta-ana")], erro(401, code));
    assert.deepEqual(r.enviados.filter((p) => p !== "/auth/logout"), ["/api/a"], code);
    assert.deepEqual(r.ficou, ["/api/a", "/api/b", "/api/c"]);
  }
  M.queue.length = 0; M.perfilDaConta.atual = () => null;
});

test("fila: conta presa ou aceite pendente: o item espera e o próximo da mesma conta não passa na frente", async () => {
  for (const [status, code] of [[423, "conta_em_carencia"], [423, "conta_bloqueada"], [423, "conta_revisao"], [403, "aceite"], [409, "conta_mudou"]] as const) {
    const r = await fila([item("/api/a", "conta-ana"), item("/api/b", "conta-ana"), item("/api/c", "conta-bia")], erro(status, code), null);
    // presa ou sem aceite, a sessão inteira para (#740); com o cookie de outra conta, o que é dela ainda pode sair
    assert.deepEqual(r.enviados, code === "conta_mudou" ? ["/api/a", "/api/c"] : ["/api/a"], code);
    assert.deepEqual(r.ficou, code === "conta_mudou" ? ["/api/a", "/api/b"] : ["/api/a", "/api/b", "/api/c"], code);
  }
  M.queue.length = 0;
});

test("administração: o pedido de apagar a conta também passa pelo Face ID", async () => {
  Object.assign(navigator, { credentials: { get: async () => ({ id: "c", type: "public-key", response: { clientDataJSON: new ArrayBuffer(1), authenticatorData: new ArrayBuffer(1), signature: new ArrayBuffer(1), userHandle: null } }) } });
  let n = 0;
  responder = (x) => x.p === "/auth/reauth/options" ? Response.json({ challengeId: "c", options: { challenge: "AAAA" } })
    : x.p === "/api/titular/pedidos" ? (n++ ? Response.json({ pedido: pedido({ estado: "aguardando_confirmacao" }) }, { status: 201 }) : Response.json({ error: "confirme", code: "reauth" }, { status: 403 }))
    : x.p.endsWith("/confirmar") ? Response.json({ ok: true, pedido: pedido() }) : null;
  montar(M.h(M.ApagarConta, { donaComOutras: false }));
  await tocar("Apagar minha conta"); await digitar("apagar"); await enviar();
  await ate(() => /Pedido confirmado/.test(texto(corpo())));
  assert.deepEqual(chamadas.filter((x) => x.m === "POST").map((x) => x.p), ["/api/titular/pedidos", "/auth/reauth/options", "/auth/reauth", "/api/titular/pedidos", "/api/titular/pedidos/p1/confirmar"]);
});

test("depois de confirmar a exclusão nada regrava no aparelho, e o comprovante aponta para onde conferir sem entrar", async () => {
  M.S.session = { id: "s1", sets: {} };
  responder = (x) => x.p === "/api/titular/pedidos" ? Response.json({ pedido: pedido({ estado: "aguardando_confirmacao" }) }) : x.p.endsWith("/confirmar") ? Response.json({ ok: true, pedido: pedido() }) : null;
  montar(M.h(M.ApagarConta, { donaComOutras: false }));
  await tocar("Apagar minha conta"); await digitar("apagar"); await enviar();
  await ate(() => /Pedido confirmado/.test(texto(corpo())));
  assert.equal(M.S.session, null, "o treino aberto saiu da memória");
  (globalThis as any).localStorage.setItem("ciclo:v1:srv:sessao", "{}");
  assert.equal(nav.mem.has("ciclo:v1:srv:sessao"), false, "algo regravou depois da confirmação");
  assert.match(texto(corpo()), /Consultar exclusão.*rodapé da tela de entrar/);
  assert.ok(achar("Abrir Consultar exclusão", corpo()));
  assert.ok(nav.mem.has("ciclo:v1:apagada"), "as outras abas são avisadas");
});

test("outra aba: avisada da exclusão, para de gravar no aparelho e recarrega", () => {
  let recarregou = 0; nav.loc.reload = () => { recarregou++; };
  ouvintes.storage!({ key: "ciclo:v1:queue", newValue: "[]" });
  assert.equal(recarregou, 0);
  ouvintes.storage!({ key: "ciclo:v1:apagada", newValue: "1" });
  assert.equal(recarregou, 1);
  (globalThis as any).localStorage.setItem("ciclo:v1:srv:sessao", "{}");
  assert.equal(nav.mem.has("ciclo:v1:srv:sessao"), false);
});

test("desfazer com a resposta perdida: relê a conta e só diz que desfez se ela não está mais marcada", async () => {
  let marcada = true, conta = "conta-ana";
  responder = (x) => x.p === "/api/titular/pedidos" ? Response.json({ pedidos: [pedido()] }) : x.p.endsWith("/desfazer") ? semRede()
    : x.p === "/api/account" ? Response.json({ account: { id: conta }, emRevisao: false, ...(marcada ? { carenciaAte: DEPOIS } : {}) }) : null;
  montar(M.h(M.Titular, { parte: "pedidos" }));
  await ate(() => !!achar("Desfazer"));
  await tocar("Desfazer");
  await ate(() => /Não dá para saber/.test(texto(raiz!)));
  assert.doesNotMatch(texto(raiz!), /Pedido desfeito/);
  // outra aba entrou em outra conta: a falta de data de exclusão é dela, não desta
  marcada = false; conta = "conta-bia"; chamadas.length = 0;
  await tocar("Desfazer");
  await ate(() => chamadas.some((x) => x.p === "/api/account"));
  await new Promise((r) => setTimeout(r, 50));
  assert.doesNotMatch(texto(raiz!), /Pedido desfeito/);
  conta = "conta-ana";
  await ate(() => !!achar("Desfazer"));
  await tocar("Desfazer");
  await ate(() => /Pedido desfeito/.test(texto(raiz!)));
  assert.match(texto(raiz!), /ABCD/); assert.doesNotMatch(texto(raiz!), /Não dá para saber/);
});

test("conta marcada: Seus dados não oferece apagar de novo e as telas levam ao pedido; Falta confirmar tem Confirmar agora", async () => {
  responder = (x) => x.p === "/api/account" ? Response.json({ account: { id: "conta-ana" }, carenciaAte: DEPOIS, carenciaEstado: "em_carencia" }) : null;
  montar(M.h(M.ApagarConta, { donaComOutras: false }));
  await ate(() => !!achar("Ver pedido / Desfazer"));
  assert.match(texto(raiz!), /será apagada em 30\/12 às 12:00/);
  assert.equal(achar("Apagar minha conta"), undefined);
  responder = () => Response.json({ error: "parada", code: "conta_em_carencia" }, { status: 423 });
  montar(M.h(M.Titular, { parte: "guarda" }));
  await ate(() => !!achar("Ver pedido / Desfazer"));
  assert.doesNotMatch(texto(raiz!), /Espere um pouco/);
  responder = () => Response.json({ pedidos: [pedido({ tipo: "eliminar_categoria", categoria: "exames", estado: "aguardando_confirmacao" })] });
  montar(M.h(M.Titular, { parte: "pedidos" }));
  await ate(() => !!achar("Confirmar agora"));
  assert.equal(achar("Confirmar agora")!.getAttribute("href"), "#conta/dados/guarda/exames");
});

test("limpar o aparelho: treino aberto só sai em Treinos; rascunho filtrado só na mesma conta; item de outra conta ou sem dono fica", () => {
  const rascunho = () => JSON.parse(nav.mem.get("ciclo:pp-rascunho")!);
  const semear = (conta: string) => {
    M.S.session = { id: "s1" };
    nav.mem.set("ciclo:v1:srv:sessao", '{"id":"s1"}'); nav.mem.set("ciclo:v1:srv:2026-12-23", "{}");
    nav.mem.set("ciclo:pp-rascunho", JSON.stringify({ conta, data: { weightKg: 70, diet: { kcal: 2000 } }, de: { weightKg: 71, age: 30 }, em: { weightKg: 1, diet: 2 } }));
  };
  const DELA = { "ck:2026-12-23": { em: Date.now(), v: { pesoTxt: { de: "x", v: "71" }, energy: { de: "x", v: 2 } } }, "comida:texto": { em: Date.now(), v: { texto: "fictício" } } };
  for (const dona of ["conta-ana", "conta-bia"]) {
    nav.mem.set("ciclo:v1:rascunhos", JSON.stringify({ conta: dona, itens: DELA })); M.limparCopias("medidas", "conta-ana");
    const itens = JSON.parse(nav.mem.get("ciclo:v1:rascunhos")!).itens;
    assert.equal("pesoTxt" in itens["ck:2026-12-23"].v, dona === "conta-bia", "o peso que esperava no rascunho sai; o de outra conta não muda");
    assert.ok(itens["ck:2026-12-23"].v.energy && itens["comida:texto"], "o resto fica");
  }
  M.queue.length = 0; M.queue.push({ method: "POST", path: "/api/exames", body: {}, conta: "conta-bia" }, { method: "POST", path: "/api/exames", body: {} });
  semear("conta-ana"); M.limparCopias("medidas", "conta-ana");
  assert.equal(M.S.session.id, "s1"); assert.ok(nav.mem.has("ciclo:v1:srv:sessao"));
  assert.equal(nav.mem.has("ciclo:v1:srv:2026-12-23"), false);
  assert.deepEqual(rascunho(), { conta: "conta-ana", data: { diet: { kcal: 2000 } }, de: { age: 30 }, em: { diet: 2 } }, "#646 o que fica guarda de onde partiu e desde quando espera");
  semear("conta-bia"); M.limparCopias("medidas", "conta-ana");
  assert.equal(rascunho().data.weightKg, 70, "rascunho de outra conta não muda");
  // #774 o sem dono não some calado: ninguém sabe de quem é, e a pergunta de #739 decide
  for (const conta of ["conta-ana", null]) { semear("conta-ana"); M.limparCopias("exames", conta); assert.deepEqual(M.queue.map((q: any) => q.conta), ["conta-bia", undefined]); }
  assert.equal(rascunho().data.weightKg, 70);
  semear("conta-ana"); M.limparCopias("treinos", "conta-ana");
  assert.equal(M.S.session, null); assert.equal(nav.mem.has("ciclo:v1:srv:sessao"), false);
  M.queue.length = 0;
});
