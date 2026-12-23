// #626 Sair sem internet, renderizado de verdade (Preact + DOM mínimo): a marca no aparelho (só o horário), nada da conta até o
// logout chegar ao servidor, outra aba, login novo e a tela com o aviso. Tudo fictício.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#conta");
No.prototype.focus = function () {};
let recargas = 0;
nav.loc.reload = () => { recargas++; };
const ouvintes: Record<string, ((e?: unknown) => void)[]> = {};
(globalThis as any).addEventListener = (t: string, f: (e?: unknown) => void) => { (ouvintes[t] ??= []).push(f); };
// Web Locks: a mesma fila para todas as "abas" (módulos separados, mesmo navegador)
let cadeia: Promise<unknown> = Promise.resolve();
(navigator as any).locks = { request: (_n: string, f: () => Promise<unknown>) => { const r = cadeia.then(f); cadeia = r.catch(() => {}); return r; } };
const app = new No(1, "div");
(document as any).getElementById = (id: string) => (id === "app" ? app : null);

const pedidos: { m: string; p: string; cab: string[] }[] = [];
let responder: (p: string) => Response | Promise<Response> | null = () => null;
(globalThis as any).fetch = async (p: string, init: RequestInit = {}) => {
  pedidos.push({ m: init.method ?? "GET", p, cab: Object.keys(init.headers ?? {}) });
  return (await responder(p)) ?? Response.json({ ok: true });
};
const semRede = () => { responder = () => { throw new TypeError("Failed to fetch"); }; };
const feitos = () => pedidos.map((x) => `${x.m} ${x.p}`);

const CHAVE = "ciclo:v1:saindo";
const marca = () => nav.mem.get(CHAVE);
let M: any, pacote = "";
const aba = () => import(pathToFileURL(pacote).href + `?${Math.random()}`);
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-626-"));
  pacote = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { api, send, queue } from "./src/lib/api/index.ts";
      export { sair } from "./src/screens/conta/comum.tsx";
      export { saidaPendente } from "./src/lib/saida/marca.ts";
      export { concluirSaida } from "./src/lib/saida/concluir.ts";
      export { abrirComSaidaPendente } from "./src/lib/saida/tela.tsx";
      export { default as Entrar } from "./src/screens/entrar/index.tsx";
      export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: pacote, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await aba();
});
process.on("exit", () => { if (pacote) rmSync(join(pacote, ".."), { recursive: true, force: true }); });

const tick = () => new Promise((r) => setTimeout(r, 5));
const ate = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await tick(); };
beforeEach(() => { nav.mem.clear(); pedidos.length = 0; responder = () => null; recargas = 0; nav.loc.hash = "#conta"; M?.render(null, app); (navigator as any).onLine = true; });
const pendente = () => nav.mem.set(CHAVE, "1");

test("Sair sem internet: limpa o aparelho, deixa só a marca (um horário, nada pessoal) e vai ao login", async () => {
  nav.mem.set("ciclo:v1:state", '{"name":"Ana Fictícia"}'); nav.mem.set("ciclo:pp-rascunho", '{"weightKg":70}');
  semRede();
  await M.sair();
  assert.deepEqual([...nav.mem.keys()], [CHAVE]);
  assert.equal(marca(), "1");
  assert.equal(nav.loc.hash, "#entrar"); assert.equal(recargas, 1);
});

test("aparelho sem espaço (gravar falha): a limpeza vem antes da marca; sem storage nenhum, o logout é tentado do mesmo jeito", async () => {
  const real = localStorage.setItem;
  try {
    nav.mem.set("ciclo:v1:state", "cheio");
    localStorage.setItem = (k: string, v: string) => { if (nav.mem.has("ciclo:v1:state")) throw new Error("QuotaExceededError"); nav.mem.set(k, v); };
    semRede(); await M.sair();
    assert.ok(marca(), "a marca se perdeu com o armazenamento cheio");
    nav.mem.clear(); pedidos.length = 0; responder = () => null;
    localStorage.setItem = () => { throw new Error("SecurityError"); };
    await M.sair();
    assert.deepEqual(feitos(), ["POST /auth/logout"]);
  } finally { localStorage.setItem = real; }
});

test("Sair com internet: encerra no servidor e não deixa marca", async () => {
  await M.sair();
  assert.deepEqual(feitos(), ["POST /auth/logout"]);
  assert.equal(marca(), undefined);
});

test("só a resposta ok do servidor termina a saída; 401, 5xx, 429 e página de portal cativo seguem pendentes", async () => {
  for (const [r, fim] of [[() => Response.json({ error: "x" }, { status: 500 }), false], [() => new Response("x", { status: 429 }), false],
    [() => new Response("<html>", { headers: { "Content-Type": "text/html" } }), false], [() => Response.json({ error: "x" }, { status: 401 }), false], [() => Response.json({ ok: true }), true]] as const) {
    pendente(); responder = r;
    assert.equal(await M.concluirSaida(), fim);
    assert.equal(marca() === undefined, fim);
  }
  assert.deepEqual(pedidos[0].cab, ["Content-Type"], "o aparelho não informa idade nem horário ao servidor");
});

test("pendente: nenhum dado é pedido antes do logout; sem conseguir, o pedido não sai e nada entra na fila", async () => {
  pendente(); semRede();
  await assert.rejects(() => M.api("GET", "/api/state"));
  await assert.rejects(() => M.send("POST", "/api/diario", { a: 1 }));
  await assert.rejects(() => M.api("GET", "/oauth/pedido/x"));
  assert.deepEqual([...new Set(feitos())], ["POST /auth/logout"]);
  assert.equal(M.queue.length, 0);
  responder = () => null; pedidos.length = 0;
  await M.api("GET", "/api/state");
  assert.deepEqual(feitos(), ["POST /auth/logout", "GET /api/state"]);
  assert.equal(marca(), undefined);
});

test("app reaberto com a marca: a fila da conta que saiu sai da memória e do aparelho, e nada dela é enviado", async () => {
  nav.mem.set("ciclo:v1:queue", '[{"method":"POST","path":"/api/diario","body":{},"conta":"conta-ana"}]'); pendente();
  const nova = await aba();
  await nova.abrirComSaidaPendente();
  assert.equal(nova.queue.length, 0);
  assert.equal(nav.mem.get("ciclo:v1:queue"), undefined);
  assert.deepEqual(feitos(), ["POST /auth/logout"]);
});

test("abrir pendente sem internet: só o aviso, nada da conta; quando a rede volta, sai e vai ao login", async () => {
  nav.mem.set("ciclo:v1:state", '{"name":"Ana Fictícia"}'); pendente(); semRede(); (navigator as any).onLine = false;
  const antes = ouvintes.online?.length ?? 0;
  assert.equal(await M.abrirComSaidaPendente(), false);
  await ate(() => (ouvintes.online?.length ?? 0) > antes); // os efeitos da tela já ouvem a rede
  assert.match(texto(app), /Sem internet: terminamos de sair quando a conexão voltar\. Não empreste o aparelho até lá\./);
  assert.deepEqual([...nav.mem.keys()], [CHAVE]);
  responder = () => null; (navigator as any).onLine = true; pedidos.length = 0;
  for (const f of ouvintes.online ?? []) f();
  await ate(() => recargas > 0);
  assert.equal(marca(), undefined); assert.equal(nav.loc.hash, "#entrar");
  assert.equal(feitos()[0], "POST /auth/logout");
});

test("abrir pendente com o servidor fora: avisa sem dizer que é falta de internet; 'Tentar de novo' conclui", async () => {
  pendente(); responder = () => Response.json({ error: "x" }, { status: 503 });
  assert.equal(await M.abrirComSaidaPendente(), false);
  await ate(() => !!app.todos().length);
  assert.match(texto(app), /Não conseguimos terminar de sair/); assert.doesNotMatch(texto(app), /Sem internet/);
  responder = () => null;
  app.todos().find((e) => e.localName === "button" && texto(e) === "Tentar de novo")!.click();
  await ate(() => recargas > 0);
  assert.equal(marca(), undefined);
});

test("abrir pendente com internet: termina de sair e o app segue para o carregamento normal", async () => {
  pendente();
  assert.equal(await M.abrirComSaidaPendente(), true);
  assert.equal(app.todos().length, 0); assert.equal(marca(), undefined);
});

test("entrar de novo com sucesso limpa a marca e nenhum logout sai depois (a sessão nova fica)", async () => {
  pendente(); responder = (p) => (p === "/auth/logout" ? Response.json({ error: "x" }, { status: 500 }) : null);
  await M.api("POST", "/auth/login", {});
  assert.equal(marca(), undefined);
  pedidos.length = 0;
  await M.api("GET", "/api/state");
  assert.deepEqual(feitos(), ["GET /api/state"]);
});

test("login recusado mantém a saída pendente", async () => {
  pendente(); responder = (p) => Response.json({ error: "x" }, { status: p === "/auth/login" ? 401 : 500 });
  await assert.rejects(() => M.api("POST", "/auth/login", {}));
  assert.ok(marca());
});

test("duas abas: o login espera o logout que a outra ainda está refazendo (a resposta dele não apaga o cookie novo)", async () => {
  pendente();
  let soltar!: () => void;
  const presa = new Promise<void>((r) => { soltar = r; });
  responder = async (p) => { if (p === "/auth/logout") await presa; return null; };
  const b = await aba();
  const retry = M.concluirSaida(), login = b.api("POST", "/auth/login", {});
  await ate(() => pedidos.length > 0); await tick();
  assert.deepEqual(feitos(), ["POST /auth/logout"]);
  soltar(); await retry; await login;
  assert.deepEqual(feitos(), ["POST /auth/logout", "POST /auth/login"]);
});

test("'Sair desta conta' no Face ID de novo, sem internet: deixa a saída pendente", async () => {
  semRede();
  const raiz = new No(1, "div");
  M.render(M.h(M.Entrar, { route: { screen: "entrar", parts: [], query: { modo: "faceid" } } }), raiz);
  await tick();
  raiz.todos().find((e) => e.localName === "button" && texto(e) === "Sair desta conta")!.click();
  await ate(() => recargas > 0);
  assert.ok(marca()); assert.equal(nav.loc.hash, "#entrar");
  M.render(null, raiz);
});

test("aparelho que recusa gravar a marca e sem internet: não vai calado ao login, avisa que a saída não terminou", async () => {
  const real = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error("SecurityError"); };
    semRede();
    const antes = ouvintes.storage?.length ?? 0;
    await M.sair();
    assert.equal(recargas, 0, "recarregar abriria a conta: o cookie continua valendo");
    assert.notEqual(nav.loc.hash, "#entrar");
    assert.match(texto(app), /A saída não terminou/);
    assert.match(texto(app), /não feche o app/);
    await ate(() => (ouvintes.storage?.length ?? 0) > antes);
    for (const f of ouvintes.storage!.slice(antes)) f(); // outra aba mexeu no storage: o aviso fica
    assert.equal(recargas, 0);
    responder = () => null;
    app.todos().find((e) => e.localName === "button" && texto(e) === "Tentar de novo")!.click();
    await ate(() => recargas > 0);
    assert.equal(nav.loc.hash, "#entrar");
  } finally { localStorage.setItem = real; }
});

test("a tela de aviso não baixou: o texto do index.html aparece com 'Tentar de novo' (link para a própria página, sem JS)", () => {
  const html = readFileSync(join(WEB, "index.html"), "utf8");
  assert.match(html, /<div id="sem-tela" class="entrar-app" hidden><p class="main">A saída ainda não terminou\. Não empreste o aparelho\. <a class="botao pri cheio" href="">Tentar de novo<\/a><\/p><\/div>/);
  assert.match(readFileSync(join(WEB, "src/main.tsx"), "utf8"), /abrirComSaidaPendente\(\), \(\) => \{\s*document\.getElementById\("sem-tela"\)!\.hidden = false;[^\n]*\s*addEventListener\("online"/);
});

test("/autorizar voltando do cache do navegador (pageshow) com saída pendente: recarrega e não mostra a conta", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-626a-"));
  const out = join(dir, "a.mjs");
  await build({ entryPoints: [join(WEB, "src/screens/autorizar/main.tsx")], bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" } });
  const antes = ouvintes.pageshow?.length ?? 0;
  await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
  const novos = ouvintes.pageshow?.slice(antes) ?? [];
  assert.equal(novos.length, 1, "/autorizar não ouve pageshow");
  novos[0](); assert.equal(recargas, 0, "sem marca não recarrega");
  pendente(); novos[0](); assert.equal(recargas, 1);
  M.render(null, app);
});

test("abertura do app e /autorizar conferem a marca antes de qualquer dado, e a outra aba recarrega ao vê-la", () => {
  const main = readFileSync(join(WEB, "src/main.tsx"), "utf8");
  const i = main.indexOf("saidaPendente()");
  assert.ok(i > 0 && i < main.indexOf("await loadServer()"), "a marca vem antes de qualquer dado");
  assert.match(main, /onstorage = onpageshow = [^\n]*saidaPendente\(\)/);
  assert.match(readFileSync(join(WEB, "src/screens/autorizar/main.tsx"), "utf8"), /saidaPendente\(\)[\s\S]*concluirSaida/);
});
