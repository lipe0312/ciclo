// #171 Telas de confiança. (1) Guarda de textos: nenhuma promessa que o código não cumpre nas telas de segurança e no Sobre.
// (2) Os links para o GitHub apontam para arquivos que existem. (3) A página pública abre sem sessão e traz as seções e o
// "Para quem é técnico" recolhido. (4) Mais > Sobre mostra o commit do /api/health, com link. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { AUDITORIA, LINKS_CHAVE, SECOES, VERSAO_LINKS, REPO_ARQUIVO } from "../src/screens/seguranca/textos.ts";

/** Tira comentários de bloco, de JSX e de linha (sem pegar o // de uma URL): o mesmo da guarda de marca em textos.test.ts. */
const semComentarios = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").split("\n").map((l) => l.replace(/(^|[^:"'`\\])\/\/.*$/, "$1")).join("\n");

const WEB = join(import.meta.dirname, "..");
const RAIZ = join(WEB, "..", "..");

// Expressões que não podem aparecer nessas telas (a guarda é de texto, no estilo da guarda de nomes de modelo).
export const PROIBIDO = /imposs[ií]vel|100\s?%\s*seguro|inviol[aá]vel|ponta a ponta|ponta-a-ponta|nunca ser[aá] hackead|à prova de|open[- ]source|\bMIT\b|totalmente seguro|invulner[aá]vel/i;
const arquivosSeguranca = () => [
  ...readdirSync(join(WEB, "src/screens/seguranca")).filter((n) => /\.(tsx?)$/.test(n)).map((n) => join(WEB, "src/screens/seguranca", n)),
  join(WEB, "src/screens/mais/sobre.tsx"),
];

test("guarda de textos: o detector pega cada expressão proibida, mas não texto honesto", () => {
  for (const t of ["é impossível acessar", "100% seguro", "100 % seguro", "inviolável", "criptografia de ponta a ponta", "nunca será hackeado", "é open source", "licença MIT", "à prova de falhas"]) assert.match(t, PROIBIDO, t);
  for (const t of ["Nenhuma proteção é absoluta", "o código é público para auditoria", "só aparece o final (••••a1b2)", "permitido"]) assert.doesNotMatch(t, PROIBIDO, t);
});

test("guarda de textos: as telas de segurança e o Sobre não prometem o que o código não cumpre", () => {
  const achados: string[] = [];
  for (const f of arquivosSeguranca()) {
    semComentarios(readFileSync(f, "utf8")).split("\n").forEach((l, i) => { if (PROIBIDO.test(l)) achados.push(`${f.slice(WEB.length + 1)}:${i + 1}: ${l.trim().slice(0, 100)}`); });
  }
  assert.deepEqual(achados, [], `use "código público", "reduz o risco", "não garante":\n${achados.join("\n")}`);
});

test("links do GitHub: todo arquivo citado existe no repositório", () => {
  const todos = [...SECOES.flatMap((s) => s.links), ...LINKS_CHAVE, ...VERSAO_LINKS];
  assert.ok(todos.length >= 15);
  for (const l of todos) {
    assert.ok(existsSync(join(RAIZ, l.caminho)), `link morto: ${l.caminho}`);
    assert.equal(REPO_ARQUIVO(l.caminho), `https://github.com/lipe0312/ciclo/blob/main/${l.caminho}`);
  }
});

test("a página cobre os temas pedidos, sem dado de conta, e cada seção tem fonte técnica", () => {
  assert.deepEqual(SECOES.map((s) => s.id), ["login", "isolamento", "saude", "chave", "filtro", "segredos", "incidente"]);
  for (const s of SECOES) { assert.ok(s.simples.length > 0 && s.tecnico.length > 0 && s.links.length > 0, s.id); }
});

// ---- render de verdade (Preact + DOM mínimo, empacotado com o esbuild do repo) ----
const nav = instalarNavegador("#seguranca");
const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
let saude: Record<string, unknown> = { ok: true, version: SHA, ambiente: null };
const chamadas: string[] = [];
(globalThis as any).fetch = async (path: string) => { chamadas.push(String(path)); return Response.json(saude); };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-seg-"));
  const out = join(dir, "seg.mjs");
  await build({
    stdin: {
      contents: `export { default as Seguranca } from "./src/screens/seguranca/index.tsx";
        export { default as Mais } from "./src/screens/mais/index.tsx";
        export { S } from "./src/lib/store/index.ts";
        export { paraEntrar } from "./src/lib/api/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 60)); // o Preact roda o efeito depois da pintura (até ~50 ms sem rAF)
const montar = async (C: unknown, props: object = {}) => { const raiz = document.createElement("div") as unknown as No; M.render(M.h(C, props), raiz); await tick(); await tick(); return raiz; };
const links = (n: No) => n.todos().filter((e) => e.localName === "a");

test("#seguranca abre sem sessão: não pede login, tem as 8 seções e o 'Para quem é técnico' recolhido", async () => {
  chamadas.length = 0; M.S.account = null;
  const raiz = await montar(M.Seguranca, { route: { screen: "seguranca", parts: [], query: {} } });
  assert.deepEqual(chamadas, ["/api/health"], "só lê a versão (pública); nada de conta");
  const secoes = raiz.todos().filter((e) => e.localName === "section");
  assert.equal(secoes.length, 8);
  const detalhes = raiz.todos().filter((e) => e.localName === "details");
  assert.equal(detalhes.length, 8);
  for (const d of detalhes) { assert.equal(d.hasAttribute("open"), false, "recolhido"); assert.ok(texto(d.todos().find((e) => e.localName === "summary")!).startsWith("Para quem é técnico")); }
  assert.ok(links(raiz).some((a) => a.getAttribute("href") === "https://github.com/lipe0312/ciclo/blob/main/docs/adr/0015-chaves-api-byok.md"));
  assert.ok(links(raiz).every((a) => !/^javascript:/i.test(a.getAttribute("href") ?? "")));
  // sem login: o redirecionamento por 401 não leva a #entrar
  nav.loc.hash = "#seguranca"; M.paraEntrar(); assert.equal(nav.loc.hash, "#seguranca");
  nav.loc.hash = "#seguranca/chave"; M.paraEntrar(); assert.equal(nav.loc.hash, "#seguranca/chave");
});

test("#seguranca mostra a versão no ar com link para o commit", async () => {
  const raiz = await montar(M.Seguranca, { route: { screen: "seguranca", parts: [], query: {} } });
  const a = links(raiz).find((l) => l.getAttribute("href") === `https://github.com/lipe0312/ciclo/commit/${SHA}`);
  assert.ok(a, "link do commit");
  assert.equal(texto(a), "a1b2c3d");
});

test("#177 #seguranca linka o relatório da auditoria (arquivo que existe), em aba nova e sem javascript:", async () => {
  assert.equal(AUDITORIA.caminho, "docs/auditoria-piloto.md");
  assert.ok(existsSync(join(RAIZ, AUDITORIA.caminho)), "o relatório existe no repositório");
  const raiz = await montar(M.Seguranca, { route: { screen: "seguranca", parts: [], query: {} } });
  const a = links(raiz).find((l) => l.getAttribute("href") === REPO_ARQUIVO(AUDITORIA.caminho));
  assert.ok(a, "link da auditoria");
  assert.equal(texto(a), AUDITORIA.nm);
  assert.equal(a.getAttribute("target"), "_blank"); assert.match(a.getAttribute("rel") ?? "", /noopener/);
  assert.ok(raiz.porClasse("link44").includes(a), "alvo de toque de 44 px");
});

test("Por que é seguro (#seguranca/chave): os 7 pontos, o bloco 'Prefere não trazer chave?' e os 3 caminhos", async () => {
  const raiz = await montar(M.Seguranca, { route: { screen: "seguranca", parts: ["chave"], query: {} } });
  const pontos = raiz.porClasse("seg-pontos")[0].todos().filter((e) => e.localName === "li");
  assert.equal(pontos.length, 7);
  const t = texto(raiz);
  for (const frase of ["nunca volta para a tela", "trancada assim que chega", "administrador não tem acesso", "provedor certo", "controla o gasto", "O código é público", "chave só para o Ciclo", "Prefere não trazer chave?", "Sua assinatura de IA", "O algoritmo do app"]) assert.ok(t.includes(frase), frase);
  assert.ok(t.includes("Quem controla o servidor e o cofre de segredos poderia, em tese"), "honestidade sobre o que não cobre");
  assert.ok(!/MCP|AES-256-GCM/.test(texto(raiz.todos().find((e) => e.localName === "ol")!)), "sem sigla no texto simples");
});

test("Mais > Sobre mostra 'Versão no ar' com o commit do /api/health, o ambiente e o código público", async () => {
  M.S.onboarding = "ok"; saude = { ok: true, version: SHA, ambiente: "staging" };
  const raiz = await montar(M.Mais);
  const t = texto(raiz);
  assert.ok(t.includes("Versão no ar: a1b2c3d"), t);
  assert.ok(t.includes("Ambiente: Testes (staging)"), t);
  assert.ok(t.includes("Código público: github.com/lipe0312/ciclo"), t);
  const a = links(raiz).find((l) => l.getAttribute("href") === `https://github.com/lipe0312/ciclo/commit/${SHA}`);
  assert.ok(a && a.getAttribute("target") === "_blank" && /noopener/.test(a.getAttribute("rel") ?? ""));
  assert.ok(links(raiz).some((l) => l.getAttribute("href") === "#seguranca"), "link para a página de segurança");
});

test("Sobre sem commit (versão de desenvolvimento) não inventa link; versão estranha não vira HTML nem link", async () => {
  saude = { ok: true, version: "dev", ambiente: null };
  let raiz = await montar(M.Mais);
  assert.ok(texto(raiz).includes("Versão no ar: dev"));
  assert.ok(!links(raiz).some((l) => (l.getAttribute("href") ?? "").includes("/commit/")));
  saude = { ok: true, version: "<img src=x onerror=alert(1)>", ambiente: null };
  raiz = await montar(M.Mais);
  assert.ok(!links(raiz).some((l) => (l.getAttribute("href") ?? "").includes("/commit/")));
  assert.ok(!raiz.todos().some((e) => e.localName === "img"), "o texto é escapado");
});

test("Sobre offline (#211): um único aviso com 'Tentar de novo' como link, sem repetir o erro do ambiente", async () => {
  M.S.onboarding = "ok";
  const f = (globalThis as any).fetch;
  (globalThis as any).fetch = async () => { throw new TypeError("offline"); };
  let raiz;
  try { raiz = await montar(M.Mais); } finally { (globalThis as any).fetch = f; }
  const t = texto(raiz);
  assert.ok(t.includes("Não deu para ler a versão no ar"), t);
  assert.ok(!t.includes("Não deu para ler o ambiente"), t);
  assert.ok(!raiz.todos().some((e) => e.localName === "button" && (e.getAttribute("class") ?? "").includes("ghost") && texto(e).includes("Tentar de novo")));
});
