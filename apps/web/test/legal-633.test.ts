// #633 Telas legais de verdade (Preact + DOM mínimo): rascunho não aparece; publicar (só trocando os dados) mostra o texto gerado;
// a versão aceita continua legível depois da troca. Servidor falso, dados fictícios.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#termos");
(document as any).getElementById = () => null; // a rolagem até a seção é do navegador
const pedidos: string[] = [];
(globalThis as any).fetch = async (p: string) => { pedidos.push(String(p)); return Response.json({ controlador: { nome: "Ana Teste", email: "contato@exemplo.com" }, versoes: {} }); };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-633-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { default as Legal, Termos, Privacidade } from "./src/screens/legal/index.tsx"; export { h, render } from "preact";
      export { TEXTOS_LEGAIS } from "@ciclo/core/consentimento"; export { CONSENT_VERSAO } from "@ciclo/core";
      export { TEXTOS_ASSINADOS } from "@ciclo/core/assinaturas";
      export { LEGAIS } from "../../docs/legal/gerado/textos.gerado.ts"; export { ARQUIVADOS } from "../../docs/legal/gerado/arquivo.gerado.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
let desfazer: (() => void)[] = [];
afterEach(() => { for (const f of desfazer.reverse()) f(); desfazer = []; });
after(() => { for (const r of raizes) M.render(null, r); });

/** Publicar = o que o dono faz: a situação no texto, publicadoEm no core e CONSENT_VERSAO nas datas. Nada de código da tela muda. */
function publicar(em = "2027-01-05") {
  const textos = M.TEXTOS_LEGAIS as { doc: string; versao: string; publicadoEm: string | null; situacao: string }[];
  const gerados = M.LEGAIS as { situacao: string }[];
  const antes = textos.map((t) => ({ ...t })), situacoes = gerados.map((g) => g.situacao), v = { ...M.CONSENT_VERSAO };
  textos.forEach((t) => { t.publicadoEm = em; t.situacao = "Publicado"; });
  gerados.forEach((g) => { g.situacao = "Publicado"; });
  for (const d of ["termos", "privacidade"]) M.CONSENT_VERSAO[d] = textos.find((t) => t.doc === d)!.versao;
  desfazer.push(() => { textos.forEach((t, i) => Object.assign(t, antes[i])); gerados.forEach((g, i) => { g.situacao = situacoes[i]; }); Object.assign(M.CONSENT_VERSAO, v); });
}
// o efeito do Preact sem requestAnimationFrame roda em ~35 ms e o texto de docs/legal baixa à parte
const espera = () => new Promise((ok) => setTimeout(ok, 150));
async function montar(el: unknown): Promise<No> {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(el, r); await espera();
  return r;
}
const tela = (screen: string, parts: string[] = [], query: Record<string, string> = {}) => montar(M.h(M.Legal, { route: { screen, parts, query } }));
const links = (r: No) => r.todos().filter((e) => e.localName === "a").map((e) => e.getAttribute("href")!);
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
type Inline = { k: string; v?: string; c?: Inline[] };
/** O texto de um trecho com as variáveis já preenchidas: nada fica de fora da conferência. */
const VAR: Record<string, string> = { CONTROLADOR: "Ana Teste", CONTATO: "contato@exemplo.com" };
const junta = (c: Inline[]): string => c.map((i) => (i.k === "var" ? VAR[i.v!] : i.v ?? junta(i.c ?? []))).join("");
const plano = (c: Inline[]) => junta(c).replace(/\s+/g, " ").trim();
/** Todo texto de um documento gerado (sem os trechos com variável). */
const trechos = (d: any): string[] => d.blocos.flatMap((b: any) => (b.k === "p" || b.k === "q" ? [plano(b.c)] : b.k === "h2" ? [b.t]
  : b.k === "tab" ? [...b.cab, ...b.linhas.flatMap((l: Inline[][]) => l.map(plano))] : b.li.map(plano)));
const doc = (id: string) => M.LEGAIS.find((d: any) => d.id === id);

const SO_RASCUNHO = /Myko Health|Em 5 linhas|piloto gratuito|PAR-Q|pseudonimizada/;

test("rascunho: #termos e #privacidade mostram o texto em vigor, sem prévia nem link para o rascunho", async () => {
  const termos = await tela("termos"), priv = await tela("privacidade");
  assert.ok(texto(termos).includes("Uso pessoal. O Ciclo é um app de treino"));
  assert.ok(texto(priv).includes("Ana Teste · contato: contato@exemplo.com"));
  for (const r of [termos, priv]) {
    assert.doesNotMatch(texto(r), SO_RASCUNHO);
    assert.deepEqual(links(r).filter((l) => /saude|medicao|[?&]v=/.test(l)), [], "nenhum link para texto que não está em vigor");
  }
});

// o texto em vigor hoje, byte a byte (o que as pessoas aceitaram): mudou uma letra = este teste falha (assinaturas.ts)
test("o texto em vigor hoje está arquivado byte a byte, e o cadastro mostra o controlador configurado", async () => {
  assert.equal(sha(texto(await montar(M.h(M.Termos, {})))), M.TEXTOS_ASSINADOS["termos@2026-11-14"]);
  assert.equal(sha(texto(await montar(M.h(M.Privacidade, {})))), M.TEXTOS_ASSINADOS["privacidade@2026-11-14"]);
});

test("rascunho: #termos/saude e #termos/medicao existem, dizem que ainda não estão em vigor e não mostram o rascunho, nem pedindo a versão", async () => {
  for (const [parte, frase] of [["saude", /ainda não está em vigor.*Não é aconselhamento médico/], ["medicao", /ainda não está em vigor.*o app não mede o uso/]] as const) {
    const r = await tela("termos", [parte]);
    assert.match(texto(r), frase);
    assert.doesNotMatch(texto(r), SO_RASCUNHO);
    const v = await tela("termos", [parte], { v: doc(parte).versao });
    assert.match(texto(v), /O texto desta versão não está no app/);
    assert.doesNotMatch(texto(v), SO_RASCUNHO);
  }
  for (const [screen, id] of [["termos", "termos"], ["privacidade", "privacidade"]] as const) {
    const r = await tela(screen, [], { v: doc(id).versao });
    assert.match(texto(r), /O texto desta versão não está no app/);
    assert.doesNotMatch(texto(r), SO_RASCUNHO);
  }
});

test("publicado: as quatro telas mostram versão, o resumo de 5 linhas e o texto inteiro, sem mexer em código", async () => {
  publicar();
  for (const [screen, parts, id] of [["termos", [], "termos"], ["privacidade", [], "privacidade"], ["termos", ["saude"], "saude"], ["termos", ["medicao"], "medicao"]] as const) {
    const r = await tela(screen, [...parts]), t = texto(r);
    const dia = Number(M.TEXTOS_LEGAIS.find((x: any) => x.doc === id)!.versao.slice(8));
    assert.ok(t.includes(`Versão de ${dia} de dezembro de 2026`), `${id}: ${t.slice(0, 200)}`);
    assert.ok(t.includes("Em 5 linhas"), id);
    for (const l of doc(id).resumo) assert.ok(t.includes(plano(l)), `${id}: resumo sem ${plano(l)}`);
    for (const x of trechos(doc(id))) assert.ok(t.includes(x), `${id}: falta "${x}"`);
    assert.ok(!t.includes("{{") && !t.includes("**"), `${id}: marcador cru na tela`);
    for (const h of ["#termos", "#privacidade", "#termos/saude", "#termos/medicao"]) assert.ok(links(r).includes(h), `${id}: sem a aba ${h}`);
  }
  const priv = await tela("privacidade");
  assert.ok(texto(priv).includes("é Ana Teste, pessoa física"), "controlador preenchido");
  assert.ok(links(priv).includes("mailto:contato@exemplo.com"), "contato preenchido");
  assert.ok(priv.todos().some((e) => e.localName === "table"), "a tabela vira tabela");
  assert.ok(!texto(priv).includes("Uso pessoal."));
});

test("publicado: o aceite do cadastro mostra o texto novo e os links abrem em outra aba (o cadastro não se perde)", async () => {
  publicar();
  const r = await montar(M.h(M.Termos, {}));
  for (const x of trechos(doc("termos"))) assert.ok(texto(r).includes(x), `falta "${x}"`);
  const internos = r.todos().filter((e) => e.localName === "a" && e.getAttribute("href")!.startsWith("#"));
  assert.ok(internos.length && internos.every((a) => a.getAttribute("target") === "_blank"));
});

test("publicado: a versão antiga aceita continua legível e avisa que não é a em vigor", async () => {
  publicar();
  const r = await tela("termos", [], { v: "2026-11-14" });
  assert.ok(texto(r).includes("Uso pessoal. O Ciclo é um app de treino"));
  assert.match(texto(r), /Esta não é a versão em vigor/);
  assert.ok(links(r).includes("#termos"));
  const s = await tela("termos", [], { secao: "saude" });
  assert.ok(texto(s).includes(trechos(doc("saude"))[1]), "o link antigo da saúde abre o Aviso publicado");
});

test("rascunho novo depois de publicar: segue o publicado, do arquivo, e o rascunho não aparece", async () => {
  publicar();
  const textos = M.TEXTOS_LEGAIS as { doc: string; versao: string; publicadoEm: string | null }[];
  const antes = textos.map((t) => ({ ...t }));
  // v2 publicada vira cópia arquivada (com um parágrafo só dela); o v3 é o que fica em docs/legal, sem publicar
  const copias = M.LEGAIS.map((d: any) => ({ ...d, blocos: [{ k: "p", c: [{ k: "t", v: `Cópia publicada de ${d.id}.` }] }] }));
  M.ARQUIVADOS.push(...copias);
  const assinados = M.TEXTOS_ASSINADOS as Record<string, string>, chaves = copias.map((d: any) => `${d.id}@${d.versao}`);
  copias.forEach((d: any, i: number) => { assinados[chaves[i]] = d.hash; });
  desfazer.push(() => { for (const k of chaves) delete assinados[k]; });
  textos.forEach((t) => { t.versao = "2027-03-01"; t.publicadoEm = null; });
  desfazer.push(() => { M.ARQUIVADOS.length = 0; textos.forEach((t, i) => Object.assign(t, antes[i])); });
  for (const [screen, parts, id] of [["termos", [], "termos"], ["privacidade", [], "privacidade"], ["termos", ["saude"], "saude"], ["termos", ["medicao"], "medicao"]] as const) {
    assert.ok(texto(await tela(screen, [...parts])).includes(`Cópia publicada de ${id}.`), id);
    assert.match(texto(await tela(screen, [...parts], { v: "2027-03-01" })), /O texto desta versão não está no app/, id);
  }
});

test("Markdown vira elemento: nada de HTML cru e link fora do permitido vira texto", async () => {
  publicar();
  const t = doc("saude"), antes = t.blocos;
  t.blocos = [{ k: "p", c: [{ k: "t", v: "<img src=x onerror=alert(1)>" }, { k: "a", v: "clique", href: "javascript:alert(1)" }] }];
  desfazer.push(() => { t.blocos = antes; });
  const r = await tela("termos", ["saude"]);
  assert.ok(texto(r).includes("<img src=x onerror=alert(1)>clique"));
  assert.ok(!r.todos().some((e) => e.localName === "img"));
  assert.ok(!links(r).some((l) => l.startsWith("javascript:")));
});

test("rascunho posto no arquivo por engano não aparece, nem como vigente nem pedindo a versão", async () => {
  M.ARQUIVADOS.push(...M.LEGAIS);
  desfazer.push(() => { M.ARQUIVADOS.length = 0; });
  for (const parte of ["saude", "medicao"]) {
    for (const q of [{}, { v: doc(parte).versao }]) assert.doesNotMatch(texto(await tela("termos", [parte], q)), SO_RASCUNHO, parte);
  }
});

test("versão desconhecida ou malformada não é trocada calada: diz que não está no app e leva à versão em vigor", async () => {
  for (const v of ["2026-11", "abc", "", "2001-01-01"]) {
    for (const [screen, rota] of [["privacidade", "#privacidade"], ["termos", "#termos"]] as const) {
      const r = await tela(screen, [], { v }), t = texto(r);
      assert.match(t, /O texto desta versão não está no app/, `${screen} ?v=${v}`);
      assert.doesNotMatch(t, /Uso pessoal\.|Dados coletados/, `${screen} ?v=${v}: mostrou a vigente`);
      assert.ok(r.todos().some((e) => e.localName === "a" && texto(e) === "Ver a versão em vigor" && e.getAttribute("href") === rota), `${screen} ?v=${v}: sem o caminho`);
    }
  }
});

test("o foco vai para o título ao abrir e ao trocar de texto", async () => {
  const focados: string[] = [], antes = No.prototype.focus;
  No.prototype.focus = function (this: No) { if (this.localName === "h1") focados.push(texto(this)); };
  try {
    const r = await tela("termos");
    assert.deepEqual(focados, ["Termos de uso"]);
    assert.equal(r.todos().find((e) => e.localName === "h1")!.getAttribute("tabIndex"), "-1");
    M.render(M.h(M.Legal, { route: { screen: "privacidade", parts: [], query: {} } }), r); await espera();
    assert.deepEqual(focados, ["Termos de uso", "Privacidade"]);
    M.render(M.h(M.Legal, { route: { screen: "privacidade", parts: [], query: { v: "2001-01-01" } } }), r); await espera();
    assert.equal(focados.length, 3, "outra versão do mesmo texto");
  } finally { No.prototype.focus = antes; }
});

test("os títulos não pulam nível, no texto de hoje e no publicado", async () => {
  const conferir = async (nome: string) => {
    for (const [screen, parts] of [["termos", []], ["privacidade", []], ["termos", ["saude"]], ["termos", ["medicao"]]] as const) {
      const niveis = (await tela(screen, [...parts])).todos().flatMap((e) => (/^h[1-6]$/.test(e.localName) ? [+e.localName[1]] : []));
      assert.equal(niveis[0], 1, `${nome} ${screen}`);
      niveis.forEach((n, i) => { if (i) assert.ok(n <= niveis[i - 1] + 1, `${nome} ${screen}/${parts.join("")}: h${niveis[i - 1]} seguido de h${n}`); });
    }
  };
  await conferir("hoje");
  publicar();
  await conferir("publicado");
});

test("celular e computador: abas em grade 2×2 no estreito e a célula da tabela não quebra a palavra no meio", () => {
  const css = readFileSync(join(WEB, "src/screens/legal/legal.css"), "utf8");
  assert.match(css, /@media \(max-width:559px\)\{[^@]*\.legal \.legal-abas\{display:grid;grid-template-columns:1fr 1fr/);
  assert.match(css, /\.legal-txt th,\.legal-txt td\{[^}]*overflow-wrap:break-word/);
});

test("nada de rede externa: nenhum elemento carrega de fora, o CSS não busca nada e o fetch é só o do app", async () => {
  publicar();
  for (const [screen, parts] of [["termos", []], ["privacidade", []], ["termos", ["saude"]], ["termos", ["medicao"]]] as const) {
    const r = await tela(screen, [...parts]);
    const carrega = r.todos().filter((e) => ["img", "script", "iframe", "source", "video", "audio", "link", "object", "embed", "image", "use"].includes(e.localName))
      .flatMap((e) => ["src", "srcset", "href", "xlink:href", "data", "poster"].map((a) => e.getAttribute(a)).filter((v): v is string => !!v && !v.startsWith("#")));
    assert.deepEqual(carrega, [], `${screen}/${parts.join("")}`);
    assert.ok(!r.todos().some((e) => /url\(/.test(`${e.getAttribute("style") ?? ""}${e.style.cssText}`)), "url() em estilo");
  }
  assert.doesNotMatch(readFileSync(join(WEB, "src/screens/legal/legal.css"), "utf8"), /url\(|@import/);
  assert.ok(pedidos.length && pedidos.every((p) => p === "/auth/legal"), pedidos.join(" "));
});
