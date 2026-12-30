// #744 Limite de erro por tela e captura global: tela que lança não derruba o app; rejeição solta vira um relato; enxurrada fica
// no teto; o que o app já trata não vira relato; o relato leva só classe, tela, versão e plataforma. Tudo fictício.
import { test, before, after } from "node:test";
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

// globais que o navegador já tem e o mini-dom não: window e os agendadores (sem segurar o processo)
const prepararJanela = () => Object.assign(globalThis, { window: globalThis, requestIdleCallback: () => 0, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, onstorage: null, onpageshow: null });
const nav = instalarNavegador("#treino/exercicios?nome=Maria");
prepararJanela();
const pedidos: { path: string; init: RequestInit }[] = [];
let responder = async () => new Response(null, { status: 204 });
(globalThis as any).fetch = async (path: string, init: RequestInit) => { pedidos.push({ path, init }); return responder(); };
const intervalo = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = intervalo(f, ms); t.unref(); return t; };
const CANARIO = "Maria Fictícia 82,5 kg maria@exemplo.test";

let M: any;
const dir = mkdtempSync(join(tmpdir(), "ciclo-744-"));
before(async () => {
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { LimiteTela } from "./src/lib/erro-app/limite.tsx";
        export { iniciarCaptura, marcarTela, relatarErro } from "./src/lib/erro-app/captura.ts";
        export { App } from "./src/app.tsx";
        export { relatar, zerarRelatos } from "./src/lib/erro-app/relato.ts";
        export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, ".."), loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"], plugins: [semPdf], define: { "import.meta.env.DEV": "false" },
  });
  M = await import(pathToFileURL(out).href);
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); rmSync(dir, { recursive: true, force: true }); });
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 300 && !ok(); i++) await tick(); }
const zerar = () => { pedidos.length = 0; M.zerarRelatos(); M.marcarTela("treino"); localStorage.clear(); nav.loc.hash = "#treino/exercicios?nome=Maria"; };
const corpos = () => pedidos.map((p) => JSON.parse(p.init.body as string));
const nova = () => { const r = document.createElement("div") as unknown as No; raizes.push(r); return r; };

test("tela que lança: o resto do app fica de pé, há 'Tentar de novo' e caminho para o início, e sai um relato sem a mensagem", async () => {
  zerar();
  let quebra = true;
  const Tela = () => { if (quebra) throw new RangeError(CANARIO); return M.h("p", {}, "tela ok"); };
  const r = nova();
  M.render(M.h("div", {}, M.h("nav", {}, "navegação"), M.h(M.LimiteTela, { chave: "a" }, M.h(Tela, {}))), r);
  await ate(() => /Tentar de novo/.test(texto(r)) && pedidos.length > 0);
  const t = texto(r);
  assert.match(t, /navegação/); assert.match(t, /Tentar de novo/); assert.match(t, /Ir para o início/);
  assert.match(t, /Não consegui montar esta tela\. O que já foi enviado continua guardado\./);
  assert.doesNotMatch(t, /registros estão salvos/);
  assert.doesNotMatch(t, /Maria|82,5/);
  assert.ok(r.todos().some((n) => n.localName === "a" && n.getAttribute("href") === "#hoje"));
  assert.deepEqual(corpos(), [{ classe: "RangeError", tela: "treino", versao: "dev", plataforma: "web" }]);
  assert.equal(pedidos[0]!.path, "/api/erro-app");
  quebra = false;
  r.todos().find((n) => n.localName === "button" && /Tentar de novo/.test(texto(n)))!.click();
  await tick();
  assert.match(texto(r), /tela ok/);
});

test("trocar de rota limpa o erro, inclusive quando a própria troca é que quebra (sem laço)", async () => {
  zerar();
  const Tela = ({ q }: { q: boolean }) => { if (q) throw new TypeError("x"); return M.h("p", {}, "outra rota ok"); };
  const r = nova();
  const pintar = (chave: string, q: boolean) => M.render(M.h(M.LimiteTela, { chave }, M.h(Tela, { q })), r);
  pintar("a", false); assert.match(texto(r), /ok/);
  pintar("b", true); await ate(() => /Tentar de novo/.test(texto(r)));
  assert.match(texto(r), /Tentar de novo/);
  pintar("c", false); await tick();
  assert.match(texto(r), /outra rota ok/);
});

test("captura global: rejeição solta vira um relato; repetida não; enxurrada fica no teto", async () => {
  zerar();
  const alvo = new EventTarget();
  M.iniciarCaptura(alvo);
  const rejeitar = (reason: unknown) => alvo.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
  const e = new TypeError(CANARIO);
  rejeitar(e); rejeitar(e);
  await ate(() => pedidos.length > 0); await tick();
  assert.deepEqual(corpos(), [{ classe: "TypeError", tela: "treino", versao: "dev", plataforma: "web" }]);
  for (let i = 0; i < 50; i++) { M.marcarTela(["hoje", "comida", "diario", "corpo", "perfil", "vida", "semana", "conta", "mais", "chat"][i % 10]!); rejeitar(new RangeError(String(i))); }
  await tick(); await tick();
  assert.equal(pedidos.length, 5, "teto da sessão");
  assert.ok(!JSON.stringify(corpos()).includes("Maria"));
});

test("evento 'error': vira relato; recurso sem exceção e script de fora (extensão) não", async () => {
  zerar();
  const alvo = new EventTarget();
  M.iniciarCaptura(alvo);
  const lancar = (extra: object) => alvo.dispatchEvent(Object.assign(new Event("error"), extra));
  lancar({}); // imagem que não carregou, "Script error." de outra origem
  lancar({ error: new TypeError("x"), filename: "chrome-extension://abc/c.js" });
  await tick();
  assert.equal(pedidos.length, 0);
  lancar({ error: new SyntaxError("x"), filename: `${nav.loc.origin}/assets/a.js` });
  await ate(() => pedidos.length > 0);
  assert.equal(corpos()[0].classe, "SyntaxError");
});

test("não vira relato: HttpError já mostrado, cancelamento, chunk que sumiu, sem rede e rota pública sem conta no aparelho", async () => {
  zerar();
  M.relatar(Object.assign(new Error("recusa"), { status: 400, data: {} }));
  M.relatar(Object.assign(new Error("x"), { name: "AbortError" }));
  M.relatar(new TypeError("Failed to fetch dynamically imported module: x"));
  (navigator as any).onLine = false; M.relatar(new TypeError("y")); (navigator as any).onLine = true;
  for (const h of ["#entrar?volta=x", "#convite/CODIGO", "#termos"]) { nav.loc.hash = h; M.relatar(new TypeError("z")); }
  await tick();
  assert.equal(pedidos.length, 0);
});

test("relato que falha é descartado: sem nova tentativa, sem fila e sem erro novo", async () => {
  zerar();
  responder = async () => { throw new TypeError("Failed to fetch"); };
  M.relatar(new TypeError("x"));
  await tick(); await tick();
  assert.equal(pedidos.length, 1);
  assert.ok(!(localStorage.getItem("ciclo:v1:queue") ?? "").includes("erro-app"));
  responder = async () => new Response(null, { status: 500 });
  M.relatar(new RangeError("x")); await tick();
  assert.equal(pedidos.length, 2);
  responder = async () => new Response(null, { status: 204 });
});

test("com sessão, rota pública não é descartada", async () => {
  zerar();
  localStorage.setItem("ciclo:v1:conta", JSON.stringify("conta-ficticia"));
  nav.loc.hash = "#termos";
  M.marcarTela("termos");
  M.relatar(new TypeError("x"));
  await tick();
  assert.deepEqual(corpos().map((c) => c.tela), ["termos"]);
});

test("relata a tela desenhada, não o hash; tela de saúde desenhada vira 'outro'", async () => {
  zerar();
  nav.loc.hash = "#naoexiste";
  M.marcarTela("conta");
  M.relatarErro(new TypeError("x"));
  await ate(() => pedidos.length > 0);
  M.marcarTela("comida");
  M.relatarErro(new RangeError("x"));
  await ate(() => pedidos.length > 1);
  assert.deepEqual(corpos().map((c) => c.tela), ["conta", "outro"]);
});

test("o App avisa qual tela desenhou (#claude e rota inexistente não são o nome do hash)", async () => {
  zerar();
  nav.loc.hash = "#naoexiste";
  const r = nova();
  M.render(M.h(M.App, {}), r);
  await tick(); await tick();
  pedidos.length = 0; M.zerarRelatos();
  M.relatarErro(new URIError("x"));
  await ate(() => pedidos.some((p) => p.path === "/api/erro-app"));
  assert.equal(JSON.parse(pedidos.find((p) => p.path === "/api/erro-app")!.init.body as string).tela, "hoje");
  M.render(null, r);
});

test("hash desconhecido: 'Ir para o início' limpa o erro; o aviso é um alerta com a explicação e recebe o foco", async () => {
  zerar();
  let quebra = true;
  const Tela = () => { if (quebra) throw new RangeError("x"); return M.h("p", {}, "tela ok"); };
  const focados: No[] = [], antes = (No.prototype as any).focus;
  (No.prototype as any).focus = function (this: No) { focados.push(this); };
  try {
    nav.loc.hash = "#naoexiste";
    const r = nova();
    M.render(M.h(M.LimiteTela, { chave: "hoje" }, M.h(Tela, {})), r);
    await ate(() => /Tentar de novo/.test(texto(r)));
    const alertas = r.todos().filter((n) => n.getAttribute("role") === "alert");
    assert.equal(alertas.length, 1, "um alerta só, sem aninhar");
    assert.match(texto(alertas[0]!), /Não consegui montar esta tela.*se repetir, avise/);
    assert.equal(alertas[0]!.getAttribute("tabindex"), "-1");
    assert.equal(focados.filter((n) => n === alertas[0]).length, 1, "o foco vai ao aviso uma vez");
    quebra = false;
    r.todos().find((n) => n.localName === "a" && /Ir para o início/.test(texto(n)))!.click();
    await ate(() => /tela ok/.test(texto(r)));
    assert.match(texto(r), /tela ok/);
  } finally { (No.prototype as any).focus = antes; }
});

test("a frase da Evolução não promete 'registros salvos'", () => {
  for (const a of ["limite.tsx", "estado.ts"]) {
    const src = readFileSync(join(import.meta.dirname, "..", "src/screens/evolucao", a), "utf8");
    const frases = src.match(/Não consegui montar a Evolução[^"`]*/g) ?? [];
    assert.ok(frases.length, a);
    for (const f of frases) assert.match(f, /O que já foi enviado continua guardado\./, `${a}: ${f}`);
  }
});
