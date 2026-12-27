// #452 lib/aviso: (1) o mapa único de erro (todo status conhecido tem texto; nenhum texto leva stack, JSON nem id interno);
// (2) pedidos que voltam 500, 429, 409 ou sem rede viram frase humana (com "código ABC123" no 5xx) e nunca erro cru;
// (3) as telas principais, com 500 e com a rede caída, mostram a frase e o "Tentar de novo"; (4) o toast (5 s, Desfazer, role);
// (5) o app não usa console fora de lib/aviso/log.ts. Tudo com dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { STATUS_CONHECIDOS, mensagem, refDe, textoDoStatus } from "../src/lib/aviso/mapa.ts";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const CRU = /Error\b|Error:|\{|\}|"error"|\bat \S+ \(|HTTP \d{3}|Failed to fetch|undefined|\[object|[0-9a-f]{8}-[0-9a-f]{4}|SQLITE|D1_/;
const STACK = "TypeError: Cannot read properties of undefined\n    at handler (/srv/app/api.ts:10:5)";

// ---------- (1) o mapa ----------
test("mapa: todo status conhecido tem texto humano, sem stack nem id interno", () => {
  for (const s of [...STATUS_CONHECIDOS, 418, 451, 520, 599]) {
    const t = textoDoStatus(s);
    assert.ok(t.length >= 10 && t.endsWith("."), `${s}: ${t}`);
    assert.doesNotMatch(t, CRU, `${s}: ${t}`);
  }
  for (const s of [400, 401, 403, 404, 409, 412, 413, 415, 429, 500, 502, 503, 504]) assert.ok(STATUS_CONHECIDOS.includes(s), `falta o ${s}`);
});

test("mapa: 401 reentrar, 403 explica, 409/412 recarregar, 429 esperar, 5xx tentar de novo", () => {
  assert.match(textoDoStatus(401), /Entre de novo/);
  assert.match(textoDoStatus(403), /não pode fazer isso/);
  assert.match(textoDoStatus(409), /Recarregue/); assert.match(textoDoStatus(412), /Recarregue/);
  assert.match(textoDoStatus(429), /Espere/);
  for (const s of [500, 502, 503, 504]) assert.match(textoDoStatus(s), /Tente de novo/);
});

test("mapa: 5xx nunca usa o texto do servidor; leva o código só no formato do Worker", () => {
  assert.equal(mensagem(500, { error: STACK }), textoDoStatus(500));
  assert.equal(mensagem(500, { error: "erro interno", ref: "ABC234" }), `${textoDoStatus(500)} (código ABC234)`);
  assert.equal(mensagem(503, { ref: "<script>alert(1)</script>" }), textoDoStatus(503), "ref fora do formato não entra");
  assert.equal(refDe({ ref: "ABC234" }), "ABC234"); assert.equal(refDe({ ref: "abc" }), null); assert.equal(refDe(null), null);
});

test("mapa: 4xx usa o texto do servidor só se o Worker marcou msg_humana; sem a marca, o texto do status", () => {
  assert.equal(mensagem(400, { error: "peso entre 30 e 300 kg", msg_humana: true }), "Peso entre 30 e 300 kg");
  assert.equal(mensagem(404, { error: "exercício não encontrado", msg_humana: true }), "Exercício não encontrado");
  for (const ruim of [STACK, "Error: boom", '{"error":"x"}', "JSON inválido", "label obrigatório", "HTTP 502", "x", "", null, undefined, 42, "a".repeat(300)]) {
    assert.equal(mensagem(400, { error: ruim }), textoDoStatus(400), `sem marca: ${String(ruim)}`);
  }
  assert.equal(mensagem(400, { error: "a".repeat(300), msg_humana: true }), textoDoStatus(400), "longo demais não passa");
  assert.equal(mensagem(500, { error: "pode vir de exceção", msg_humana: true }), textoDoStatus(500), "5xx nunca usa o texto do servidor");
  assert.match(mensagem(401, { error: "não autorizado", code: "entrar" }), /Entre de novo/);
  assert.match(mensagem(401, { error: "confirme", code: "faceid" }), /Face ID/);
  assert.match(mensagem(409, { error: "x", code: "conta_mudou" }), /conta mudou/);
});

// ---------- (2) e (3) pedidos e telas, com a camada de rede trocada ----------
const nav = instalarNavegador("#hoje");
type Fn = (path: string) => Response | Promise<Response>;
let resposta: Fn = () => Response.json({ ok: true });
(globalThis as any).fetch = async (path: string) => resposta(path);
const f500 = (ref = "K7M2PQ") => Response.json({ error: STACK, code: "interno", ref }, { status: 500 });
const semRede: Fn = () => { throw new TypeError("Failed to fetch"); };

let M: any;
const dir = mkdtempSync(join(tmpdir(), "ciclo-452-"));
before(async () => {
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { default as Hoje } from "./src/screens/hoje/index.tsx";
        export { default as Evolucao } from "./src/screens/evolucao/index.tsx";
        export { H } from "./src/screens/hoje/estado.ts";
        export { api, send, queue, HttpError, setHttpErrorHandler } from "./src/lib/api/index.ts";
        export { textoDoErro } from "./src/lib/aviso/texto.ts";
        export { Estado, Esqueleto } from "./src/lib/aviso/index.tsx";
        export { toast, Toast } from "./src/lib/aviso/index.tsx";
        export { S, C } from "./src/lib/store/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); rmSync(dir, { recursive: true, force: true }); });
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 300 && !ok(); i++) await tick(); }
function montar(comp: unknown, props: Record<string, unknown> = {}) {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(comp, props), r);
  return r;
}
const pegar = async <T>(f: () => Promise<T>) => { try { await f(); } catch (e) { return e as any; } throw new Error("devia falhar"); };

test("pedido com 500 vira frase humana com o código do log; nunca o texto cru do servidor", async () => {
  resposta = () => f500("K7M2PQ");
  const e = await pegar(() => M.api("GET", "/api/home"));
  assert.equal(e.status, 500);
  assert.match(e.message, /Algo deu errado do nosso lado\. Tente de novo\. \(código K7M2PQ\)/);
  assert.doesNotMatch(e.message.replace(/K7M2PQ/, ""), CRU);
  assert.equal(M.textoDoErro(e, "outra"), e.message, "HttpError é texto humano");
});

test("429, 409 e 403: frase do mapa (ou a do servidor, se humana)", async () => {
  resposta = () => Response.json({ error: "muitas requisições; tente de novo em instantes" }, { status: 429 });
  assert.match((await pegar(() => M.api("POST", "/api/x", { a: 1 }))).message, /^Muitas tentativas seguidas\. Espere um instante/);
  resposta = () => Response.json({ error: "este convite não vale mais", msg_humana: true }, { status: 400 });
  assert.equal((await pegar(() => M.api("POST", "/api/x", { a: 1 }))).message, "Este convite não vale mais");
  resposta = () => new Response("<html>Bad gateway</html>", { status: 502, headers: { "Content-Type": "text/html" } });
  const e502 = await pegar(() => M.api("GET", "/api/x"));
  assert.match(e502.message, /O servidor não respondeu agora/); assert.doesNotMatch(e502.message, CRU);
  resposta = () => Response.json({ error: "x", code: "outro" }, { status: 409 });
  assert.match((await pegar(() => M.api("PATCH", "/api/x", { a: 1 }))).message, /Recarregue a tela/);
});

test("rede caída: frase pronta, não é HttpError (a escrita ainda vai para a fila) e o texto cru do navegador não passa", async () => {
  resposta = semRede;
  const e = await pegar(() => M.api("GET", "/api/home"));
  assert.ok(!(e instanceof M.HttpError)); assert.ok(e instanceof TypeError);
  assert.equal(e.message, "Sem conexão. Confira o sinal e tente de novo.");
  assert.equal(M.textoDoErro(e, "outra"), e.message);
  assert.equal(M.textoDoErro(new Error("Cannot read properties of undefined"), "Não deu agora."), "Não deu agora.", "exceção interna nunca vira texto");
  assert.equal(M.textoDoErro("Failed to fetch", "Não deu agora."), "Não deu agora.");
});

test("send(): erro HTTP chama o aviso com a frase pronta e o HttpError; sem rede não avisa (vai para a fila)", async () => {
  const vistos: [string, number | undefined][] = [];
  M.setHttpErrorHandler((m: string, e?: { status: number }) => vistos.push([m, e?.status]));
  resposta = () => f500("AAAA22");
  await pegar(() => M.send("PUT", "/api/preferencias", { tema: "lume" }, "conta-1")); // #740 a aparência sobe o 5xx para a tela dela
  assert.deepEqual(vistos, [[`Algo deu errado do nosso lado. Tente de novo. (código AAAA22)`, 500]]);
  assert.doesNotMatch(vistos[0][0].replace("AAAA22", ""), CRU);
});

test("send(): sem rede a escrita entra na fila de verdade (sem aviso); #740 5xx também espera na fila; ao voltar a rede, a fila sai", async () => {
  const avisos: string[] = [];
  M.setHttpErrorHandler((m: string) => avisos.push(m));
  M.queue.length = 0;
  resposta = semRede;
  const r = await M.send("POST", "/api/food", { text: "arroz" }, "conta-1");
  assert.equal(r, null, "send() devolve null quando enfileira");
  assert.equal(M.queue.length, 1);
  assert.deepEqual([M.queue[0].method, M.queue[0].path, M.queue[0].conta], ["POST", "/api/food", "conta-1"]);
  assert.deepEqual(avisos, [], "sem rede não mostra erro: vai para a fila");
  const idas: string[] = [];
  resposta = (p) => { idas.push(p); return Response.json({ ok: true }); }; // a rede volta: o próximo send() esvazia a fila antes de gravar
  await M.send("POST", "/api/food", { text: "suco" }, "conta-1");
  assert.equal(M.queue.length, 0, "a fila saiu");
  assert.equal(idas.filter((p) => p === "/api/food").length, 2, "o item da fila e o novo");
  resposta = () => f500("BBBB33");
  assert.equal(await M.send("POST", "/api/food", { text: "feijão" }, "conta-1"), null);
  assert.equal(M.queue.length, 1, "servidor fora do ar: o registro não se perde"); assert.equal(avisos.length, 0);
  M.queue.length = 0;
  resposta = () => Response.json({ error: "x" }, { status: 400 });
  await pegar(() => M.send("POST", "/api/food", { text: "feijão" }, "conta-1"));
  assert.equal(M.queue.length, 0, "recusa definitiva não vai para a fila");
  assert.equal(avisos.length, 1);
});

const SEM_CRU = (t: string) => assert.doesNotMatch(t.replace(/código [A-Z0-9]{6}/g, ""), CRU, t);

test("Hoje com 500 e com rede caída: frase, 'Tentar de novo' e nada de erro cru", async () => {
  for (const [nome, r] of [["500", () => f500()], ["rede", semRede]] as const) {
    resposta = r as Fn; M.H.view = null; M.H.erro = false;
    M.S.profile = M.C.perfilVazio(); M.S.account = { id: "conta-teste", email: "teste@exemplo.test", name: "Teste", createdAt: 1 };
    const tela = montar(M.Hoje);
    await ate(() => M.H.erro);
    M.render(M.h(M.Hoje, {}), tela);
    await ate(() => /Tentar de novo/.test(texto(tela)));
    const t = texto(tela);
    assert.match(t, /Não deu para carregar/, nome); assert.match(t, /Tentar de novo/, nome); SEM_CRU(t);
  }
});

test("Evolução com 500 e com rede caída: Estado de erro com 'Tentar de novo', sem erro cru", async () => {
  nav.loc.hash = "#evolucao";
  for (const [nome, r] of [["500", () => f500()], ["rede", semRede]] as const) {
    resposta = r as Fn;
    const tela = montar(M.Evolucao, { route: { screen: "evolucao", parts: ["treino"], query: {} } });
    await ate(() => /Tentar de novo/.test(texto(tela)));
    const t = texto(tela);
    assert.match(t, /Tentar de novo/, `${nome}: ${t}`); SEM_CRU(t);
  }
});

test("Estado e Esqueleto: papéis de acessibilidade e a ação única", () => {
  const raiz = (n: unknown) => { const r = document.createElement("div") as unknown as No; raizes.push(r); M.render(n, r); return r; };
  const erro = raiz(M.h(M.Estado, { tipo: "erro", acao: { label: "Tentar de novo", onClick() {} } }, "Confira o sinal."));
  assert.ok(erro.todos().some((n) => n.attrs.role === "alert"), "erro usa role=alert");
  assert.equal(erro.porClasse("botao").length, 1);
  const vazio = raiz(M.h(M.Estado, { tipo: "vazio", titulo: "Sem exames", acao: { label: "Enviar exame", href: "#diario" } }, "Os resultados aparecem aqui."));
  assert.match(texto(vazio), /Sem exames.*Os resultados aparecem aqui.*Enviar exame/);
  assert.ok(!vazio.todos().some((n) => n.attrs.role === "alert"));
  const esq = raiz(M.h(M.Esqueleto, {}));
  assert.ok(esq.todos().some((n) => n.attrs["aria-busy"] === "true" && n.attrs.role === "status"));
});

// ---------- (4) toast ----------
test("toast: baixa no primeiro uso, 5 s, role=status ou alert, Desfazer chama a função e fecha", async () => {
  const raiz = document.createElement("div") as unknown as No; raizes.push(raiz);
  M.render(M.h(M.Toast, {}), raiz);
  const host = raiz.porClasse("toast-raiz")[0];
  assert.ok(host, "lugar do toast");
  const timers: { f: () => void; ms: number }[] = [];
  const st = globalThis.setTimeout; (globalThis as any).setTimeout = (f: () => void, ms?: number) => { if (ms === 5000) { timers.push({ f, ms }); return 0 as any; } return st(f, ms); };
  try {
    M.toast("Série salva");
    await ate(() => host.porClasse("toast").length === 2);
    const [status, alerta] = host.porClasse("toast");
    assert.equal(status.attrs.role, "status"); assert.equal(alerta.attrs.role, "alert");
    assert.ok(!status.className.includes("show") && /Série salva/.test(texto(status)), "o 1º toast monta fechado (a máscara entra no quadro seguinte)");
    await ate(() => status.className.includes("show"));
    assert.ok(status.className.includes("show"), "e abre logo depois");
    assert.equal(timers.at(-1)?.ms, 5000, "fecha em 5 s");
    let desfeito = 0;
    M.toast("Refeição apagada", { acao: { rotulo: "Desfazer", fn: () => { desfeito++; } } });
    await ate(() => /Desfazer/.test(texto(host)));
    host.porClasse("toast-acao")[0].click();
    assert.equal(desfeito, 1);
    await ate(() => !host.porClasse("toast")[0].className.includes("show"));
    M.toast("Não deu para salvar", { tom: "erro" });
    await ate(() => host.porClasse("toast")[1].className.includes("show"));
    assert.ok(/Não deu para salvar/.test(texto(host.porClasse("toast")[1])));
    assert.ok(!host.porClasse("toast")[0].className.includes("show"), "o status sai quando entra o alert");
    timers.at(-1)!.f();
    await ate(() => !host.porClasse("toast")[1].className.includes("show"));
  } finally { (globalThis as any).setTimeout = st; }
});

// ---------- (5) log ----------
test("o app não usa console fora de lib/aviso/log.ts (e lá só em dev, sem a mensagem)", () => {
  const achados: string[] = [];
  const varrer = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) varrer(p); else if (/\.(ts|tsx)$/.test(n) && !p.endsWith(join("aviso", "log.ts"))) { if (/\bconsole\./.test(readFileSync(p, "utf8"))) achados.push(p.replace(WEB, "")); } } };
  varrer(join(WEB, "src"));
  assert.deepEqual(achados, []);
  const log = readFileSync(join(WEB, "src/lib/aviso/log.ts"), "utf8");
  assert.match(log, /import\.meta\.env\.DEV/); assert.doesNotMatch(log, /\.message/);
});
