// #626 Sair sem internet, renderizado de verdade (Preact + DOM mínimo): a marca no aparelho (só o horário), nada da conta até o
// logout chegar ao servidor, outra aba, login novo e a tela com o aviso. Tudo fictício.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type PluginBuild } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#conta");
No.prototype.focus = function () {};
(No.prototype as any).getContext = () => null; // o app de verdade liga a Onda (canvas) depois de pintar
delete (navigator as any).serviceWorker; // sem SW no teste (o app pergunta `"serviceWorker" in navigator`)
let recargas = 0;
nav.loc.reload = () => { recargas++; };
const ouvintes: Record<string, ((e?: unknown) => void)[]> = {};
(globalThis as any).addEventListener = (t: string, f: (e?: unknown) => void) => { (ouvintes[t] ??= []).push(f); };
// Web Locks: a mesma fila para todas as "abas" (módulos separados, mesmo navegador)
let cadeia: Promise<unknown> = Promise.resolve();
(navigator as any).locks = { request: (_n: string, f: () => Promise<unknown>) => { const r = cadeia.then(f); cadeia = r.catch(() => {}); return r; } };
// o app de verdade (main.tsx) agenda sondas que não param: timer longo não segura o processo do teste
for (const nome of ["setTimeout", "setInterval"] as const) {
  const real = globalThis[nome] as (...a: unknown[]) => { unref?: () => void };
  (globalThis as any)[nome] = (f: unknown, ms = 0, ...r: unknown[]) => { const t = real(f, ms, ...r); if (ms > 100) t.unref?.(); return t; };
}
const app = new No(1, "div");
const g = globalThis as any;
g.onstorage = g.onpageshow = null; // no navegador já existem; em módulo, atribuir a global que não existe é erro
// cookies do aparelho (só o que o teste precisa: gravar, ler, apagar com Max-Age=0)
const potes = new Map<string, string>(), escritos: string[] = [];
let cookiesRecusados = false;
Object.defineProperty(document, "cookie", { configurable: true,
  get: () => [...potes].map(([k, v]) => `${k}=${v}`).join("; "),
  set: (c: string) => { if (cookiesRecusados) return; escritos.push(c); const [par, ...attrs] = c.split(";"); const [k, v] = par.split("="); if (attrs.some((a) => a.trim() === "Max-Age=0")) potes.delete(k); else potes.set(k, v); } });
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
beforeEach(() => { nav.mem.clear(); potes.clear(); pedidos.length = 0; responder = () => null; recargas = 0; nav.loc.hash = "#conta"; M?.render(null, app); (navigator as any).onLine = true; });
const pendente = () => nav.mem.set(CHAVE, "1");

test("Sair sem internet: limpa o aparelho, deixa só a marca e a hora (nada pessoal) e fica no aviso, sem recarregar", async () => {
  nav.mem.set("ciclo:v1:state", '{"name":"Ana Fictícia"}'); nav.mem.set("ciclo:pp-rascunho", '{"weightKg":70}');
  semRede();
  await M.sair();
  assert.deepEqual([...nav.mem.keys()].sort(), ["ciclo:v1:saindo", "ciclo:v1:saiu"]);
  assert.equal(marca(), "1");
  assert.match(texto(app), /Falta terminar a saída/); assert.match(texto(app), /Não empreste o aparelho/);
  assert.equal(recargas, 0, "sem service worker a recarga sem rede cairia no erro do navegador");
});

test("aparelho sem espaço (gravar falha): a marca vai no cookie; sem storage nenhum, o logout é tentado do mesmo jeito", async () => {
  const real = localStorage.setItem;
  try {
    nav.mem.set("ciclo:v1:state", "cheio");
    localStorage.setItem = (k: string, v: string) => { if (nav.mem.has("ciclo:v1:state")) throw new Error("QuotaExceededError"); nav.mem.set(k, v); };
    semRede(); await M.sair();
    assert.match(document.cookie, /__Host-saindo=1/, "a marca se perdeu com o armazenamento cheio");
    nav.mem.clear(); potes.clear(); pedidos.length = 0; responder = () => null;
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
  assert.deepEqual([...nav.mem.keys()].sort(), [CHAVE, "ciclo:v1:saiu"]);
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
  await ate(() => /Falta terminar a saída/.test(texto(app)));
  assert.ok(marca()); assert.match(texto(app), /Falta terminar a saída/);
  M.render(null, raiz);
});

test("aparelho que recusa gravar (localStorage e cookie) e sem internet: avisa que a saída não terminou e não recarrega", async () => {
  const real = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error("SecurityError"); };
    cookiesRecusados = true;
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
  } finally { localStorage.setItem = real; cookiesRecusados = false; }
});

// ---------- a entrada do app de verdade (main.tsx) e a de /autorizar, rodando ----------
/** Empacota uma entrada; `quebrar` troca o módulo por um que não baixa (chunk fora do cache). */
async function empacotar(entrada: string, quebrar?: RegExp) {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-626e-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, "e.mjs");
  await build({ entryPoints: [join(WEB, entrada)], bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
    plugins: [{ name: "vite-url", setup: (b) => { // `?url` é do Vite
      b.onResolve({ filter: /\?url$/ }, (a) => ({ path: a.path, namespace: "url" }));
      b.onLoad({ filter: /./, namespace: "url" }, () => ({ contents: 'export default "";', loader: "js" }));
    } }, ...(quebrar ? [{ name: "sem-chunk", setup: (b: PluginBuild) => { b.onLoad({ filter: quebrar }, () => ({ contents: 'throw new Error("chunk fora do cache");', loader: "js" })); } }] : [])] });
  return () => import(pathToFileURL(out).href + `?${Math.random()}`);
}
const tipos = ["storage", "pageshow", "online"] as const;
/** Abre uma "aba" pela entrada e devolve como disparar só os eventos DELA. */
async function abrirAba(abrir: () => Promise<unknown>) {
  const antes = Object.fromEntries(tipos.map((t) => [t, ouvintes[t]?.length ?? 0]));
  g.window = g; g.requestAnimationFrame ??= (f: () => void) => setTimeout(f, 0); g.cancelAnimationFrame ??= clearTimeout; g.innerHeight ??= 844; g.innerWidth ??= 390;
  for (const t of tipos) g[`on${t}`] = null;
  await abrir(); await tick(); await tick();
  const meus = Object.fromEntries(tipos.map((t) => [t, ouvintes[t]?.slice(antes[t]) ?? []]));
  const props = Object.fromEntries(tipos.map((t) => [t, g[`on${t}`]]));
  return (t: (typeof tipos)[number], e: object = { persisted: true }) => { props[t]?.(e); for (const f of meus[t]) f(e); };
}
const semSessao = () => { responder = (p) => (p.startsWith("/api/") ? Response.json({ error: "x", code: "entrar" }, { status: 401 }) : null); };

/** Sai noutra aba e devolve as chaves que ela gravou ou apagou: os eventos `storage` que a aba parada recebe ao voltar. */
async function sairNoutraAba() {
  const outra = await aba(), chaves: string[] = [], real = { ...localStorage } as Storage;
  localStorage.setItem = (k, v) => { chaves.push(k); nav.mem.set(k, v); };
  localStorage.removeItem = (k) => { chaves.push(k); nav.mem.delete(k); };
  try { await outra.sair(); } finally { Object.assign(localStorage, { setItem: real.setItem, removeItem: real.removeItem }); }
  return chaves;
}

test("aba suspensa que volta depois de OUTRA aba concluir a saída (a marca já sumiu): some da tela e recarrega", async () => {
  const principal = await empacotar("src/main.tsx");
  for (const volta of ["cache do navegador", "eventos de storage"] as const) {
    nav.mem.clear(); recargas = 0; responder = () => null; semSessao();
    const suspensa = await abrirAba(principal);
    suspensa("pageshow", { persisted: false }); suspensa("storage", { key: "ciclo:v1:queue" });
    assert.equal(recargas, 0, "sem ninguém sair não recarrega");
    responder = () => null;
    const chaves = await sairNoutraAba();
    assert.equal(marca(), undefined, "a outra aba concluiu: não há mais marca");
    recargas = 0; (document as any).body.hidden = false;
    if (volta === "cache do navegador") suspensa("pageshow", { persisted: true });
    else for (const key of chaves) suspensa("storage", { key });
    assert.ok(recargas >= 1, `${volta}: a conta antiga continuaria na tela`);
    assert.equal((document as any).body.hidden, true, "o que estava desenhado some antes da recarga");
  }
});

test("app aberto com a marca e sem rede: só o logout é pedido e a tela é o aviso", async () => {
  pendente(); semRede();
  await abrirAba(await empacotar("src/main.tsx"));
  await ate(() => !!app.todos().length);
  assert.deepEqual([...new Set(feitos())], ["POST /auth/logout"]);
  assert.match(texto(app), /Falta terminar a saída/);
});

test("a tela de aviso não baixou: nada da conta é pedido, o texto do index.html aparece e a volta da rede recarrega", async () => {
  assert.match(readFileSync(join(WEB, "index.html"), "utf8"), /<div id="sem-tela" class="entrar-app" hidden><p class="main">A saída ainda não terminou\. Não empreste o aparelho\. <a class="botao pri cheio" href="">Tentar de novo<\/a><\/p><\/div>/);
  const reserva = new No(1, "div") as No & { hidden: boolean };
  reserva.hidden = true;
  const real = document.getElementById;
  (document as any).getElementById = (id: string) => (id === "sem-tela" ? reserva : real(id));
  try {
    pendente();
    const disparar = await abrirAba(await empacotar("src/main.tsx", /lib\/saida\/tela\.tsx$/));
    await ate(() => !reserva.hidden);
    assert.equal(reserva.hidden, false);
    assert.deepEqual(feitos(), []);
    assert.equal(app.todos().length, 0);
    disparar("online"); assert.equal(recargas, 1);
  } finally { (document as any).getElementById = real; }
});

test("/autorizar: saiu noutra aba (mesmo já concluída) ou voltou do cache: recarrega e não mostra a conta", async () => {
  const pagina = await empacotar("src/screens/autorizar/main.tsx");
  const disparar = await abrirAba(pagina);
  disparar("pageshow", { persisted: false }); disparar("storage", { key: "ciclo:v1:queue" }); assert.equal(recargas, 0, "sem saída não recarrega");
  disparar("pageshow"); assert.equal(recargas, 1);
  nav.mem.clear(); recargas = 0;
  const outra = await abrirAba(pagina);
  const chaves = await sairNoutraAba();
  recargas = 0; for (const key of chaves) outra("storage", { key });
  assert.ok(recargas >= 1, "a saída concluída noutra aba passou batida");
  M.render(null, app);
});

test("/autorizar com a saída pendente: sem rede avisa e tenta sozinha quando ela volta; sem o módulo, avisa em vez de tela vazia", async () => {
  for (const [quebrar, nome] of [[undefined, "sem rede"], [/lib\/saida\/concluir\.ts$/, "módulo não baixou"]] as const) {
    M.render(null, app); app.childNodes.length = 0; nav.mem.clear(); recargas = 0; pedidos.length = 0;
    pendente(); semRede();
    const disparar = await abrirAba(await empacotar("src/screens/autorizar/main.tsx", quebrar));
    await ate(() => !!app.todos().length);
    assert.match(texto(app), /Falta terminar a saída/, nome);
    assert.match(texto(app), /Tentar de novo/, nome);
    assert.ok(feitos().every((f) => f === "POST /auth/logout"), nome);
    disparar("online"); assert.equal(recargas, 1, `${nome}: a volta da rede não retoma`);
  }
  M.render(null, app);
});

// ---------- o que a marca tem de aguentar ----------
test("Sair nunca passa por um instante sem a marca, e a marca é a primeira coisa gravada", async () => {
  nav.mem.set("ciclo:v1:state", '{"name":"Ana Fictícia"}'); nav.mem.set("ciclo:v1:queue", "[]"); semRede();
  const real = { ...localStorage } as Storage, ops: string[] = [], semMarca: string[] = [];
  let marcou = false;
  const olhar = (op: string) => { ops.push(op); if (nav.mem.has(CHAVE)) marcou = true; else if (marcou) semMarca.push(op); };
  localStorage.setItem = (k, v) => { nav.mem.set(k, v); olhar(`set ${k}`); };
  localStorage.removeItem = (k) => { nav.mem.delete(k); olhar(`del ${k}`); };
  localStorage.clear = () => { nav.mem.clear(); olhar("clear"); };
  try { await M.sair(); } finally { Object.assign(localStorage, { setItem: real.setItem, removeItem: real.removeItem, clear: real.clear }); }
  assert.equal(ops[0], `set ${CHAVE}`);
  assert.deepEqual(semMarca, []);
  assert.equal(nav.mem.get("ciclo:v1:state"), undefined);
});

test("aparelho que recusa o localStorage: a marca vai num cookie próprio e, ao reabrir com rede, o logout vem antes de tudo", async () => {
  const real = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error("SecurityError"); };
    semRede(); await M.sair();
    assert.match(document.cookie, /__Host-saindo=1/);
    assert.doesNotMatch(texto(app), /não feche o app/, "com a marca guardada, fechar o app é seguro");
    M.render(null, app);
    responder = () => null; pedidos.length = 0;
    await (await aba()).api("GET", "/api/state"); // aba nova: a memória da anterior não existe mais
    assert.deepEqual(feitos(), ["POST /auth/logout", "GET /api/state"]);
    assert.doesNotMatch(document.cookie, /__Host-saindo=/);
  } finally { localStorage.setItem = real; }
});

test("2xx que não é o nosso servidor (portal cativo) em login e recuperação não encerra a pendência", async () => {
  const portal = () => new Response("<html>Entre no Wi-Fi</html>", { headers: { "Content-Type": "text/html" } });
  for (const resposta of [portal, () => Response.json({ portal: true })]) {
    for (const rota of ["/auth/login", "/auth/register", "/auth/recover"]) {
      pendente(); responder = resposta;
      await M.api("POST", rota, {});
      assert.ok(marca(), `${rota} apagou a marca`);
    }
  }
});

test("Google com a saída pendente (caso raro aceito): a marca fica e a próxima abertura sai, sem mostrar a conta anterior nem prender", async () => {
  pendente(); responder = (p) => (p === "/auth/logout" ? Response.json({ error: "x" }, { status: 500 }) : Response.json({ url: "https://accounts.google.com/x" }));
  await M.api("POST", "/auth/google/inicio", { intencao: "entrar" });
  assert.ok(marca());
  responder = () => null; pedidos.length = 0;
  await M.api("GET", "/api/state");
  assert.deepEqual(feitos(), ["POST /auth/logout", "GET /api/state"]);
  assert.equal(marca(), undefined);
});

// ---------- só limpa o aparelho a aba que fez o logout, dentro da trava ----------
const deBia: [string, string][] = [["ciclo:v1:queue", '[{"method":"POST","path":"/api/diario","body":{},"conta":"conta-bia"}]'], ["ciclo:v1:session", '{"treino":"aberto de Bia"}']];
const gravarDeBia = () => { for (const [k, v] of deBia) nav.mem.set(k, v); };
const deBiaIntacto = () => { for (const [k, v] of deBia) assert.equal(nav.mem.get(k), v, `${k} de quem entrou foi apagado`); };
const tocar = (rotulo: string) => app.todos().find((e) => e.localName === "button" && texto(e) === rotulo)!.click();

test("aba parada no aviso volta depois de OUTRA pessoa entrar noutra aba: só recarrega; fila e treino dela ficam intactos", async () => {
  pendente(); semRede(); (navigator as any).onLine = false;
  assert.equal(await M.abrirComSaidaPendente(), false);
  await ate(() => !!app.todos().length);
  (navigator as any).onLine = true; responder = () => null;
  await (await aba()).api("POST", "/auth/login", {}); // a outra aba sai e a segunda pessoa entra
  assert.equal(marca(), undefined);
  gravarDeBia(); pedidos.length = 0; recargas = 0;
  tocar("Tentar de novo");
  await ate(() => recargas > 0);
  deBiaIntacto(); assert.deepEqual(feitos(), []);
});

test("abrir com a marca que some antes da trava (outra aba entrou): recarrega sem apagar o que é dela", async () => {
  pendente();
  const nova = await aba();
  nav.mem.delete(CHAVE); gravarDeBia();
  assert.equal(await nova.abrirComSaidaPendente(), false, "a memória desta aba é de antes: não segue o carregamento");
  assert.equal(recargas, 1); deBiaIntacto(); assert.deepEqual(feitos(), []);
});

test("Sair que espera a trava e encontra a marca já apagada (outra aba entrou): não apaga o que é dela", async () => {
  let soltar!: () => void;
  void (navigator as any).locks.request("ciclo-saida", () => new Promise<void>((r) => { soltar = r; }));
  const indo = M.sair();
  await tick();
  nav.mem.delete(CHAVE); gravarDeBia(); soltar();
  await indo;
  deBiaIntacto(); assert.deepEqual(feitos(), []);
});

test("cookie de reserva: __Host-saindo (Secure, Path=/, sem Domain) e só o nome exato conta", async () => {
  for (const [nome, valor] of [["saindo", "1"], ["x__Host-saindo", "1"], ["__Host-saindo", "10"], ["nao-saindo", "1"]]) {
    potes.clear(); potes.set(nome, valor);
    assert.ok(!M.saidaPendente(), `${nome}=${valor} não é a marca`);
  }
  potes.set("a", "b"); potes.set("__Host-saindo", "1");
  assert.ok(M.saidaPendente());
  potes.clear(); escritos.length = 0;
  const real = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error("SecurityError"); };
    semRede(); await M.sair();
    assert.equal(escritos[0], "__Host-saindo=1; Path=/; Max-Age=31536000; SameSite=Strict; Secure");
  } finally { localStorage.setItem = real; }
});

test("o vigia do app não depende de baixar nada: sem nenhum módulo de saída além da marca, a aba que volta recarrega", async () => {
  nav.mem.clear(); recargas = 0; responder = () => null; semSessao();
  const disparar = await abrirAba(await empacotar("src/main.tsx", /lib\/saida\/(vigia|concluir|tela)\.tsx?$/));
  responder = () => null;
  const chaves = await sairNoutraAba();
  recargas = 0; for (const key of chaves) disparar("storage", { key });
  assert.ok(recargas >= 1, "a saída concluída noutra aba passou batida");
  M.render(null, app);
});

test("o vigia de /autorizar vai junto da página, não num pedaço pedido depois", async () => {
  const outdir = mkdtempSync(join(tmpdir(), "ciclo-626v-"));
  process.on("exit", () => rmSync(outdir, { recursive: true, force: true }));
  const { metafile } = await build({ entryPoints: [join(WEB, "src/main.tsx"), join(WEB, "src/screens/autorizar/main.tsx")], bundle: true, splitting: true, format: "esm",
    platform: "neutral", mainFields: ["module", "main"], outdir, metafile: true, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
    plugins: [{ name: "vite-url", setup: (b) => { b.onResolve({ filter: /\?url$/ }, (a) => ({ path: a.path, namespace: "url" })); b.onLoad({ filter: /./, namespace: "url" }, () => ({ contents: 'export default "";', loader: "js" })); } }] });
  const saidas = metafile.outputs;
  const entrada = Object.keys(saidas).find((k) => /autorizar\/main\.tsx$/.test(saidas[k].entryPoint ?? ""))!;
  const deInicio = new Set([entrada]);
  for (const k of deInicio) for (const i of saidas[k].imports) if (i.kind === "import-statement" && saidas[i.path]) deInicio.add(i.path);
  assert.ok([...deInicio].some((k) => Object.entries(saidas[k].inputs).some(([f, x]) => f.endsWith("lib/saida/vigia.ts") && x.bytesInOutput > 0)));
});
