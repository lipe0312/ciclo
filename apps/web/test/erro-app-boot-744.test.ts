// #744 As duas entradas do app (index.html e autorizar.html) de verdade: exceção antes do 1º desenho mostra a tela de
// recuperação (nunca #app vazio), sem recarregar sozinho; a tela de consentimento que quebra não permite nada. Tudo fictício.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type Plugin } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

// pdf.js é pesado e não roda aqui: módulo vazio no lugar (a tela de exames não é exercitada)
const semPdf: Plugin = { name: "sem-pdf", setup(b) {
  b.onResolve({ filter: /^pdfjs-dist/ }, (a) => ({ path: a.path, namespace: "vazio" }));
  b.onLoad({ filter: /.*/, namespace: "vazio" }, () => ({ contents: "module.exports = {}", loader: "js" }));
} };

const dir = mkdtempSync(join(tmpdir(), "ciclo-744-boot-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 400 && !ok(); i++) await tick(); }
async function entrada(arquivo: string) {
  const out = join(dir, `${arquivo.replace(/\W/g, "-")}.mjs`);
  await build({
    entryPoints: [join(import.meta.dirname, "..", arquivo)], bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"], plugins: [semPdf], define: { "import.meta.env.DEV": "false" },
  });
  await import(pathToFileURL(out).href);
}
// globais que o navegador já tem e o mini-dom não: window e os agendadores (sem segurar o processo)
const prepararJanela = () => Object.assign(globalThis, { window: globalThis, requestIdleCallback: () => 0, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, onstorage: null, onpageshow: null });
const intervalo = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = intervalo(f, ms); t.unref(); return t; };

test("as duas páginas têm o aviso estático: sem script, aparece por atraso em CSS (mesmo com 'reduzir movimento'), com role=alert", () => {
  for (const [arquivo, frase] of [["index.html", /O que já foi enviado continua guardado/], ["autorizar.html", /Nada foi permitido/]] as const) {
    const html = readFileSync(join(import.meta.dirname, "..", arquivo), "utf8");
    const [, atributos, bloco] = /<div id="falha-abrir"([^>]*)>(.*?)<\/div>/s.exec(html) ?? [];
    assert.ok(bloco, `${arquivo}: sem #falha-abrir`);
    assert.match(atributos!, /class="[^"]*\bespera\b[^"]*"/, arquivo);
    assert.match(atributos!, /role="alert"/, arquivo); assert.match(atributos!, /tabindex="-1"/, arquivo);
    assert.doesNotMatch(atributos!, /\bhidden\b/, `${arquivo}: tem de aparecer sozinho se o JS nunca rodar`);
    assert.match(bloco, frase, arquivo);
    assert.match(bloco, /<a [^>]*href=""[^>]*>Tentar de novo<\/a>/);
    assert.doesNotMatch(bloco, /<script|onclick|http-equiv|registros/i);
    const css = /<style>([^<]*#falha-abrir[^<]*)<\/style>/.exec(html)?.[1] ?? "";
    assert.match(css, /#falha-abrir\.espera\{visibility:hidden;animation:falha-abrir 0s (1[5-9]|[2-9]\d)s forwards!important\}/, `${arquivo}: atraso longo, que o 'animation:none' do reduzir movimento não apaga`);
    assert.match(css, /@keyframes falha-abrir\{to\{visibility:visible\}\}/);
  }
});

const aviso = () => { let focos = 0; const n = Object.assign(new No(1, "div"), { hidden: false, focus() { focos++; } }); n.setAttribute("class", "entrar-app espera"); return { n, focos: () => focos }; };

test("boot que lança antes de desenhar: mostra a recuperação, relata e não recarrega sozinho", async () => {
  const { mem } = instalarNavegador("#hoje");
  prepararJanela();
  mem.set("ciclo:v1:conta", JSON.stringify("conta-ficticia"));
  const pedidos: { path: string; body?: string }[] = [];
  let recargas = 0;
  (globalThis as any).location.reload = () => { recargas++; };
  (globalThis as any).fetch = async (path: string, init?: RequestInit) => { pedidos.push({ path, body: init?.body as string }); return path === "/api/erro-app" ? new Response(null, { status: 204 }) : Response.json({ error: "x" }, { status: 503 }); };
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
  const { n: falha, focos } = aviso();
  (document as any).getElementById = (id: string) => { if (id === "app") throw new RangeError("falha fictícia antes do desenho"); return id === "falha-abrir" ? falha : null; };
  await entrada("src/main.tsx");
  await ate(() => !falha.hidden && pedidos.some((p) => p.path === "/api/erro-app"));
  assert.equal(falha.hidden, false, "a tela de recuperação não apareceu");
  assert.doesNotMatch(falha.getAttribute("class")!, /espera/, "na falha conhecida aparece na hora");
  assert.equal(focos(), 1, "o foco vai ao aviso");
  assert.equal(recargas, 0);
  assert.equal(JSON.parse(pedidos.find((p) => p.path === "/api/erro-app")!.body!).classe, "RangeError");
});

test("/autorizar que quebra ao desenhar: diz que nada foi permitido, não decide nada e relata a própria tela", async () => {
  instalarNavegador("");
  prepararJanela();
  const rid = "a".repeat(32);
  (globalThis as any).location.search = `?req=${rid}`;
  let recargas = 0;
  (globalThis as any).location.reload = () => { recargas++; };
  const pedidos: { path: string; method?: string; body?: string }[] = [];
  // resposta fora do formato (escopos não é lista): a tela lança ao desenhar
  (globalThis as any).fetch = async (path: string, init?: RequestInit) => { pedidos.push({ path, method: init?.method, body: init?.body as string }); return path === "/api/erro-app" ? new Response(null, { status: 204 }) : Response.json({ destino: "claude.ai", verificado: true, conta: null, escopos: 5 }); };
  const raiz = document.createElement("div") as unknown as No;
  const { n: falha } = aviso();
  (document as any).getElementById = (id: string) => (id === "app" ? raiz : id === "falha-abrir" ? falha : null);
  await entrada("src/screens/autorizar/main.tsx");
  await ate(() => /Tentar de novo/.test(texto(raiz)) && pedidos.some((p) => p.path === "/api/erro-app"));
  assert.match(texto(raiz), /nada foi permitido/i);
  assert.equal(falha.hidden, true, "o módulo rodou: o aviso estático sai de cena");
  assert.ok(!raiz.todos().some((n) => n.localName === "button" && /Permitir/.test(texto(n))));
  assert.ok(!pedidos.some((p) => p.path === "/oauth/decidir"), "nada foi decidido");
  const relato = JSON.parse(pedidos.find((p) => p.path === "/api/erro-app")!.body!);
  assert.equal(relato.tela, "autorizar"); assert.equal(relato.classe, "TypeError");
  raiz.todos().find((n) => n.localName === "button" && /Tentar de novo/.test(texto(n)))!.click();
  assert.equal(recargas, 1, "só o toque recarrega");
  assert.ok(!pedidos.some((p) => p.path === "/oauth/decidir"));
});

test("tela de consentimento que sai no meio do Face ID não manda o permitir depois", async () => {
  instalarNavegador("");
  prepararJanela();
  (globalThis as any).window = Object.assign(globalThis, { PublicKeyCredential: class {} });
  const saiuDoDestino: string[] = [];
  (globalThis as any).location.replace = (u: string) => { saiuDoDestino.push(u); };
  let soltar!: () => void;
  const faceId = new Promise<void>((r) => { soltar = r; });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, credentials: { get: async () => { await faceId; return { id: "cred-ficticia", type: "public-key", response: { clientDataJSON: new ArrayBuffer(4), authenticatorData: new ArrayBuffer(4), signature: new ArrayBuffer(4), userHandle: null } }; } } } });
  const pedidos: string[] = [];
  (globalThis as any).fetch = async (path: string, init?: RequestInit) => {
    pedidos.push(`${init?.method ?? "GET"} ${path}`);
    if (path.startsWith("/oauth/pedido/")) return Response.json({ destino: "claude.ai", verificado: true, conta: { id: "c1", nome: "Ana" }, escopos: ["ler"] });
    if (path === "/oauth/decidir") return pedidos.filter((p) => p.endsWith("/oauth/decidir")).length === 1 ? Response.json({ error: "confirme", code: "reauth" }, { status: 403 }) : Response.json({ redirect: "https://claude.ai/volta?code=abc" });
    if (path === "/auth/reauth/options") return Response.json({ challengeId: "c".repeat(32), options: { challenge: "AAAA", allowCredentials: [] } });
    return Response.json({ ok: true });
  };
  const out = join(dir, "aut.mjs");
  await build({
    stdin: { contents: `export { Autorizar } from "./src/screens/autorizar/index.tsx"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  const M: any = await import(pathToFileURL(out).href);
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Autorizar, { req: "a".repeat(32) }), r);
  const permitir = () => r.todos().find((n) => n.localName === "button" && /Permitir com Face ID/.test(texto(n)));
  await ate(() => !!permitir());
  permitir()!.click();
  await ate(() => pedidos.includes("POST /auth/reauth/options"));
  M.render(null, r); // a tela caiu (ou saiu) com o Face ID aberto
  soltar();
  await ate(() => pedidos.includes("POST /auth/reauth"));
  for (let i = 0; i < 10; i++) await tick();
  assert.equal(pedidos.filter((p) => p === "POST /oauth/decidir").length, 1, "o permitir não foi reenviado");
  assert.deepEqual(saiuDoDestino, []);
});

test("boot normal desarma o aviso estático antes de esperar o servidor (abertura lenta não mostra erro)", () => {
  const src = readFileSync(join(import.meta.dirname, "..", "src/main.tsx"), "utf8");
  const corpo = src.slice(src.indexOf("async function boot()"));
  const desarma = corpo.indexOf("aviso.hidden = true");
  assert.ok(desarma > 0 && desarma < corpo.indexOf("await "), "o desarme vem antes do 1º await do boot()");
});
