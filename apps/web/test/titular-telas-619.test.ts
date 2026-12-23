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
// a limpeza das cópias percorre o localStorage, que o DOM mínimo não enumera
Object.defineProperties((globalThis as any).localStorage, { length: { get: () => nav.mem.size }, key: { value: (i: number) => [...nav.mem.keys()][i] ?? null } });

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
    stdin: { contents: `export { queue } from "./src/lib/api/index.ts";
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
const EM = Date.UTC(2026, 11, 23, 15, 0), DEPOIS = Date.UTC(2026, 11, 30, 15, 0);
const pedido = (x: Record<string, unknown> = {}) => ({ id: "p1", tipo: "eliminar_conta", categoria: null, estado: "em_carencia", codigo: CODIGO, criadoEm: EM, confirmadoEm: EM, executarEm: DEPOIS, encerradoEm: null, ...x });
const zeros = Object.fromEntries(["treinos", "comida", "dores", "exames", "medidas", "diario", "midia", "conversas_ia", "academias"].map((c) => [c, { registros: 0, fora: false }]));
const DADOS = { categorias: { ...zeros, exames: { registros: 3, fora: false } }, recebe: { google: false, chaves: ["openai"], iaConectada: false, avisos: false, espelho: false, iaDoApp: [] } };
beforeEach(() => { chamadas.length = 0; responder = () => null; });

test("apagar categoria: consequência, cópias e Exportar antes; só confirma com a palavra, limpa fila e cópias e não anuncia sucesso", async () => {
  M.queue.length = 0;
  M.queue.push({ method: "POST", path: "/api/exams", body: { x: 1 } }, { method: "POST", path: "/api/sessions", body: { x: 2 } });
  nav.mem.set("ciclo:v1:srv:2026-12-23", "{}"); nav.mem.set("ciclo:aparencia", "{}");
  responder = (x) => x.p === "/api/titular/dados" ? Response.json(DADOS)
    : x.p === "/api/titular/pedidos" ? Response.json({ pedido: pedido({ tipo: "eliminar_categoria", categoria: "exames", estado: "aguardando_confirmacao" }) }, { status: 201 })
    : x.p.endsWith("/confirmar") ? Response.json({ ok: true, pedido: pedido({ tipo: "eliminar_categoria", categoria: "exames", estado: "executando" }) })
    : x.p.startsWith("/api/exams") || x.p === "/api/sessions" ? Response.json({ error: "x" }, { status: 503 }) : null;
  montar(M.h(M.Titular, { parte: "apagar", categoria: "exames" }));
  await ate(() => /Hoje: 3 registros/.test(texto(raiz!)));
  const t = texto(raiz!);
  assert.match(t, /O que sai/); assert.match(t, /Não tem volta/); assert.ok(achar("Exportar meus dados"));
  await enviar();
  assert.deepEqual(posts(), [], "sem a palavra nada sai");
  await digitar("apagar"); await enviar();
  await ate(() => nav.loc.hash === "#conta/dados/pedidos");
  assert.deepEqual(posts().filter(([p]) => String(p).startsWith("/api/titular")), [["/api/titular/pedidos", { tipo: "eliminar_categoria", categoria: "exames" }], ["/api/titular/pedidos/p1/confirmar", { palavra: "apagar" }]]);
  assert.equal(M.queue.some((q: any) => q.path === "/api/exams"), false, "a fila não traz o exame de volta");
  assert.equal(nav.mem.has("ciclo:v1:srv:2026-12-23"), false, "a cópia de tela saiu");
  assert.equal(nav.mem.has("ciclo:aparencia"), true);
  assert.doesNotMatch(texto(raiz!), /apagado e conferido|Apagado com sucesso/i);
  M.queue.length = 0;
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
  responder = (x) => x.p === "/api/titular/pedidos" ? Response.json({ pedido: pedido({ estado: "aguardando_confirmacao", codigo: null, confirmadoEm: null, executarEm: null }) }, { status: 201 })
    : x.p.endsWith("/confirmar") ? Response.json({ ok: true, pedido: pedido() }) : null;
  montar(M.h(M.ApagarConta, { donaComOutras: false, conta: "conta-ana" }));
  assert.match(texto(raiz!), /7 dias/);
  await tocar("Apagar minha conta");
  assert.match(texto(raiz!), /sem volta/); assert.match(texto(raiz!), /aparece um código/);
  await enviar();
  assert.deepEqual(posts(), [], "sem a palavra nada sai");
  await digitar("apagar"); await enviar();
  const corpo = (document as any).body as No;
  await ate(() => /Pedido confirmado/.test(texto(corpo)));
  assert.deepEqual(posts(), [["/api/titular/pedidos", { tipo: "eliminar_conta" }], ["/api/titular/pedidos/p1/confirmar", { palavra: "apagar" }]]);
  const t = texto(corpo);
  assert.match(t, /será apagada em 30\/12 às 12:00/); assert.match(t, /ABCD/); assert.match(t, /Como desfazer/);
  assert.ok(achar("Copiar código", corpo)); assert.ok(achar("Ir para o login", corpo));
  assert.equal(nav.mem.has("ciclo:v1:srv:2026-12-23"), false);
  for (const n of [...corpo.childNodes]) { M.render(null, n); corpo.removeChild(n); }
});

test("apagar conta: confirmação recusada (503) não mostra comprovante e diz que nada foi apagado", async () => {
  responder = (x) => x.p === "/api/titular/pedidos" ? Response.json({ pedido: pedido({ estado: "aguardando_confirmacao", codigo: null }) })
    : x.p.endsWith("/confirmar") ? Response.json({ error: "indisponível", code: "exclusao_indisponivel" }, { status: 503 }) : null;
  montar(M.h(M.ApagarConta, { donaComOutras: false }));
  await tocar("Apagar minha conta");
  await digitar("apagar"); await enviar();
  await ate(() => /nada foi apagado/.test(texto(raiz!)));
  assert.match(texto(raiz!), /Não dá para apagar agora/);
  assert.equal(((document as any).body as No).childNodes.length, 0);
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
