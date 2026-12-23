// #633 Meus consentimentos e Medição: o texto que a pessoa aceitou, com os textos carregando, com a carga falhando e sem a versão no
// app; o link nunca troca a versão calada. Os textos aqui são um estado de mentira (o download é o do legal/textos). Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { CATALOGO, ITENS_CONSENT, rotuloDaCaixa, versaoDoTextoAtual } from "@ciclo/core/consentimento";
import type { Catalogo, ItemConsent } from "@ciclo/core/consentimento";
import { PUBLICADOS, textosDoTeste } from "./textos-medicao.ts";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#conta/privacidade");
const CAT = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: CATALOGO[i].vigente || i === "saude_dados" || i === "medicao_detalhada" }])) as Catalogo;
let aceitos: Partial<Record<ItemConsent, string>> = {};
const item = (i: ItemConsent) => {
  const v = aceitos[i];
  return { item: i, rotulo: CAT[i].rotulo, doc: CAT[i].doc, vigente: CAT[i].vigente, revogavel: CAT[i].revogavel, versaoVigente: CAT[i].versao, caixa: rotuloDaCaixa(i, CAT),
    fraseAceita: null, versaoDoTexto: v ?? (CAT[i].doc ? versaoDoTextoAtual(i, CAT) : null),
    estado: v ? "aceito" : "nunca", versaoAceita: v ?? null, aceitoEm: v ? "2026-12-13T12:00:00.000Z" : null, revogadoEm: null };
};
const posts: string[] = [];
let controlador: { nome: string | null; email: string | null } = { nome: null, email: null };
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  if (init?.method === "POST") posts.push(p);
  return Response.json(p === "/api/account/consents" ? { itens: ITENS_CONSENT.map(item) } : p === "/auth/legal" ? { controlador } : { ok: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-633c-"));
  const out = join(dir, "m.mjs");
  const textosFalsos = { name: "textos-falsos", setup(b: any) {
    b.onResolve({ filter: /legal\/textos\.ts$/ }, () => ({ path: "legal", namespace: "textos-falsos" }));
    b.onLoad({ filter: /.*/, namespace: "textos-falsos" }, () => ({ loader: "js", contents: `export const useTextos = () => globalThis.__legal;` }));
  } };
  await build({
    stdin: { contents: `export { MeusConsentimentos } from "./src/screens/conta/consentimentos.tsx"; export { TEXTOS_LEGAIS } from "@ciclo/core/consentimento"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"], plugins: [textosDoTeste, textosFalsos],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); });
let tentou = 0;
type Carga = "carregando" | "falhou" | "vazio";
async function montar(carga: Carga, itens: typeof aceitos) {
  aceitos = itens; tentou = 0; (globalThis as any).__textos = PUBLICADOS;
  (globalThis as any).__legal = { textos: carga === "vazio" ? { gerados: [], arquivados: [] } : null, falhou: carga === "falhou", tentar: () => { tentou++; } };
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(M.MeusConsentimentos, {}), r);
  for (let i = 0; i < 100 && !/Aceito em|Ainda não aceito/.test(texto(r)); i++) await new Promise((ok) => setTimeout(ok, 5));
  await new Promise((ok) => setTimeout(ok, 80));
  return r;
}
const links = (r: No) => r.todos().filter((e) => e.localName === "a").map((e) => [texto(e), e.getAttribute("href")]);
const tem = (r: No, rotulo: string, href: string) => links(r).some(([t, h]) => t === rotulo && h === href);
const HOJE = { termos: CAT.termos.versao, privacidade: CAT.privacidade.versao, maior18: CAT.maior18.versao };
const SAUDE = { saude_dados: "2026-12-10" };

test("carregando: diz que está carregando, o link leva à versão aceita e nada é dado como ausente", async () => {
  const r = await montar("carregando", { ...HOJE, ...SAUDE });
  assert.match(texto(r), /Carregando o texto aceito/);
  assert.doesNotMatch(texto(r), /não está no app/);
  assert.ok(tem(r, "Ler o texto aceito", "#privacidade?secao=dados&v=2026-12-10"), JSON.stringify(links(r)));
  assert.ok(tem(r, "Ler o texto aceito", "#privacidade?v=2026-11-14"), "o de 14/11 está no pacote: não depende da carga");
});

test("falhou: diz, oferece Tentar de novo e não troca o link pela versão em vigor", async () => {
  const r = await montar("falhou", SAUDE);
  assert.match(texto(r), /Não deu para carregar o texto aceito/);
  assert.doesNotMatch(texto(r), /não está no app/);
  assert.ok(tem(r, "Ler o texto aceito", "#privacidade?secao=dados&v=2026-12-10"));
  const b = r.todos().find((e) => e.localName === "button" && texto(e) === "Tentar de novo")!;
  b.click(); assert.equal(tentou, 1);
});

test("ausente: só com os textos carregados diz que não está no app e rotula o link como o atual", async () => {
  const r = await montar("vazio", SAUDE);
  assert.match(texto(r), /não está no app/);
  assert.ok(tem(r, "Ler o texto atual", "#privacidade?secao=dados"));
});

test("item ainda não aceito explica a que texto a caixa remete", async () => {
  const r = await montar("vazio", { maior18: CAT.maior18.versao });
  const linha = r.todos().filter((e) => e.className.split(/\s+/).includes("priv-item")).find((e) => texto(e).includes(CAT.termos.rotulo))!;
  assert.match(texto(linha), /A caixa remete ao texto de 14\/11\/2026\./);
  assert.doesNotMatch(texto(r).replace(texto(linha), ""), /A caixa remete ao texto de 10\/12/, "mesma versão da caixa: sem repetir");
});

test("medição detalhada: quem aceitou a versão anterior lê a aceita, e a atual à parte", async () => {
  const r = await montar("carregando", { medicao_detalhada: "2026-10-01" });
  assert.ok(tem(r, "Ler o texto aceito", "#termos/medicao?v=2026-10-01"), JSON.stringify(links(r)));
  assert.ok(tem(r, "Ler o texto da medição", "#termos/medicao"));
  const sem = await montar("carregando", {});
  assert.ok(tem(sem, "Ler o texto da medição", "#termos/medicao"));
});

test("ligar a medição publicada só com quem responde pelos dados (nome e contato)", async () => {
  const textos = M.TEXTOS_LEGAIS as { publicadoEm: string | null }[];
  textos.forEach((t) => { t.publicadoEm = "2027-01-05"; });
  try {
    const r = await montar("carregando", {});
    const liga = () => r.todos().find((e) => e.getAttribute("role") === "switch")!;
    posts.length = 0; liga().click(); await new Promise((ok) => setTimeout(ok, 80));
    assert.deepEqual(posts, [], "sem controlador nada é gravado");
    assert.match(texto(r), /Não deu para carregar quem responde pelos seus dados/);
    controlador = { nome: "Ana Teste", email: "contato@exemplo.com" };
    liga().click(); await new Promise((ok) => setTimeout(ok, 80));
    assert.deepEqual(posts, ["/api/account/consent"]);
  } finally { textos.forEach((t) => { t.publicadoEm = null; }); }
});
