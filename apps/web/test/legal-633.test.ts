// #633 Telas legais de verdade (Preact + DOM mínimo): rascunho não aparece; publicar (só trocando os dados) mostra o texto gerado;
// a versão aceita continua legível depois da troca. Servidor falso, dados fictícios.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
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

/** Publicar = o que o dono faz: publicadoEm nos textos e CONSENT_VERSAO nas datas deles. Nada de código da tela muda. */
function publicar(em = "2027-01-05") {
  const textos = M.TEXTOS_LEGAIS as { doc: string; versao: string; publicadoEm: string | null }[];
  const antes = textos.map((t) => t.publicadoEm), v = { ...M.CONSENT_VERSAO };
  textos.forEach((t) => { t.publicadoEm = em; });
  for (const d of ["termos", "privacidade"]) M.CONSENT_VERSAO[d] = textos.find((t) => t.doc === d)!.versao;
  desfazer.push(() => { textos.forEach((t, i) => { t.publicadoEm = antes[i]; }); Object.assign(M.CONSENT_VERSAO, v); });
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
const junta = (c: Inline[]): string => c.map((i) => i.v ?? junta(i.c ?? [])).join("");
const plano = (c: Inline[]) => junta(c).replace(/\s+/g, " ").trim();
const semVar = (c: Inline[]) => (JSON.stringify(c).includes('"var"') ? [] : [plano(c)]);
/** Todo texto de um documento gerado (sem os trechos com variável). */
const trechos = (d: any): string[] => d.blocos.flatMap((b: any) => (b.k === "p" || b.k === "q" ? semVar(b.c) : b.k === "h2" ? [b.t]
  : b.k === "tab" ? [...b.cab, ...b.linhas.flatMap((l: Inline[][]) => l.flatMap(semVar))] : b.li.flatMap(semVar)));
const doc = (id: string) => M.LEGAIS.find((d: any) => d.id === id);

// o texto em vigor hoje, byte a byte (o que as pessoas aceitaram): mudou uma letra = este teste falha
const HOJE = { termos: "2d6b8ef12d81eddcda4587a1a0178db7f66cff99b48952ce94cbcd1af3d4ea80", privacidade: "fd1881072667724bf39c7197b754aefd33ee5fcf1582ca88baf26fd15386ca1c" };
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

test("o texto em vigor hoje está arquivado byte a byte (cadastro e telas usam o mesmo)", async () => {
  assert.equal(sha(texto(await montar(M.h(M.Termos, {})))), HOJE.termos);
  assert.equal(sha(texto(await montar(M.h(M.Privacidade, { controlador: { nome: "Ana Teste", email: "contato@exemplo.com" } })))), HOJE.privacidade);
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
    assert.match(t, /Versão de 22 de dezembro de 2026/, id);
    assert.ok(t.includes("Em 5 linhas"), id);
    for (const l of doc(id).resumo) if (semVar(l).length) assert.ok(t.includes(plano(l)), `${id}: resumo sem ${plano(l)}`);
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

test("nada de rede externa: só o /auth/legal do próprio app", () => {
  assert.ok(pedidos.every((p) => p === "/auth/legal"), pedidos.join(" "));
});
