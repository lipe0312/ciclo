// #378 Conta → Privacidade (Meus consentimentos) e Medição e cookies, renderizadas de verdade (Preact + DOM mínimo), com os itens
// desligados (como hoje) e ligados: versão, data e estado; só o que está em vigor; interruptor; retirar saúde explica, confirma e leva
// a exportar e apagar. Servidor falso, dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { CATALOGO, ITENS_CONSENT, consequenciaDeRevogar, hashDoItem, rotuloDaCaixa } from "@ciclo/core/consentimento";
import { fraseAceita, versaoDoTexto } from "@ciclo/core/frases-aceitas";
import { PUBLICADOS, textosDoTeste } from "./textos-medicao.ts";
import type { Catalogo, ItemConsent } from "@ciclo/core/consentimento";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const { loc } = instalarNavegador("#conta/privacidade");
const LIGADOS: ItemConsent[] = ["saude_dados", "medicao_detalhada", "transferencia_ia"];
const CAT = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: CATALOGO[i].vigente || LIGADOS.includes(i) }])) as Catalogo;
type Estados = Partial<Record<ItemConsent, "aceito" | "revogado">>;
let cat: Catalogo = CATALOGO, estados: Estados = {};
const posts: { p: string; body: any }[] = [];
let antigas: Partial<Record<ItemConsent, string>> = {};
let falha: "" | "rede" | "500" = "";
const resposta = () => ({ itens: ITENS_CONSENT.map((i) => {
  const e = estados[i] ?? "nunca";
  // como o servidor: a frase só sai com o hash do registro; versão antiga aqui = registro sem hash
  const v = antigas[i] ?? cat[i].versao, hash = antigas[i] ? null : hashDoItem(i, cat);
  return { fraseAceita: e === "aceito" ? fraseAceita(i, v, hash, cat) : null, versaoDoTexto: e === "aceito" ? versaoDoTexto(i, v, cat) : null, item: i, rotulo: cat[i].rotulo, doc: cat[i].doc, vigente: cat[i].vigente, revogavel: cat[i].revogavel, aoLigar: cat[i].aoLigar,
    ...(cat[i].revogavel ? { consequencia: consequenciaDeRevogar(i, cat) } : {}), versaoVigente: cat[i].versao, estado: e, caixa: rotuloDaCaixa(i, cat),
    versaoAceita: e === "nunca" ? null : antigas[i] ?? cat[i].versao, aceitoEm: e === "nunca" ? null : "2026-12-13T12:00:00.000Z", revogadoEm: e === "revogado" ? "2026-12-14T12:00:00.000Z" : null };
}) });
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  if (falha === "rede") throw new TypeError("Failed to fetch");
  if (falha === "500") return Response.json({ error: "falhou" }, { status: 500 });
  if (init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    posts.push({ p, body });
    for (const i of Object.keys(body.itens ?? {}) as ItemConsent[]) estados[i] = p.endsWith("/revogar") ? "revogado" : "aceito";
    return Response.json({ ok: true, ...resposta() });
  }
  return p === "/api/account/consents" ? Response.json(resposta()) : Response.json({});
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-378t-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { MeusConsentimentos } from "./src/screens/conta/consentimentos.tsx"; export { Medicao } from "./src/screens/conta/medicao.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"], plugins: [textosDoTeste],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); });
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); assert.ok(ok(), "a tela não chegou no estado esperado"); }
async function montar(nome: "MeusConsentimentos" | "Medicao", c: Catalogo, e: Estados, props: object = {}, velhas: typeof antigas = {}, publicado = true) {
  cat = c; estados = { ...e }; antigas = velhas; falha = ""; posts.length = 0; (globalThis as any).__textos = publicado ? PUBLICADOS : undefined;
  const r = document.createElement("div") as unknown as No; raizes.push(r); M.render(M.h(M[nome], props), r);
  await ate(() => nome === "Medicao" ? /O que medimos/.test(texto(r)) : /Aceito em/.test(texto(r)));
  for (let i = 0; i < 5; i++) await tick();
  return r;
}
const botoes = (r: No) => r.todos().filter((e) => e.localName === "button" || e.localName === "a");
const botao = (r: No, t: string) => botoes(r).find((b) => texto(b) === t);
const interruptor = (r: No) => r.todos().find((e) => e.getAttribute("role") === "switch");
const HOJE: Estados = { termos: "aceito", privacidade: "aceito", maior18: "aceito" };

test("como hoje: só o que está em vigor, com versão, data, estado e o texto; nada para retirar sozinho nem interruptor", async () => {
  const r = await montar("MeusConsentimentos", CATALOGO, HOJE);
  const t = texto(r);
  for (const s of ["Meus consentimentos", "Termos do piloto", "Aceito em 13 de dez. de 2026 · versão 18/12/2026", "Política de privacidade", "Tenho 18 anos ou mais",
    "Para retirar este aceite, é preciso apagar a conta.", "Ler o texto aceito", "Textos", "Medição e cookies", "Seus dados"]) assert.ok(t.includes(s), `falta "${s}" em: ${t}`);
  assert.doesNotMatch(t, /Medição detalhada|dados de saúde para organizar|Transferência|relógio|Retirar aceite|Revogar o consentimento|Autorizações/);
  assert.equal(interruptor(r), undefined);
  assert.ok(botoes(r).some((b) => b.getAttribute("href") === "#termos") && botoes(r).some((b) => b.getAttribute("href") === "#conta/medicao"));
});

test("medição detalhada ligada no catálogo: interruptor desligado; ligar grava a versão mostrada e desligar revoga no servidor", async () => {
  const r = await montar("MeusConsentimentos", CAT, HOJE);
  assert.equal(interruptor(r)!.getAttribute("aria-checked"), "false");
  interruptor(r)!.click();
  await ate(() => interruptor(r)?.getAttribute("aria-checked") === "true");
  assert.deepEqual(posts[0], { p: "/api/account/consent", body: { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: CATALOGO.medicao_detalhada.versao } } });
  interruptor(r)!.click();
  await ate(() => interruptor(r)?.getAttribute("aria-checked") === "false");
  assert.deepEqual(posts[1], { p: "/api/account/consent/revogar", body: { itens: { medicao_detalhada: true }, controle: "privacidade" } });
  assert.match(texto(r), /Retirado em 14 de dez\. de 2026/);
});

test("retirar saúde: explica antes, oferece exportar e apagar, só grava com a confirmação e leva a Seus dados", async () => {
  loc.hash = "#conta/privacidade";
  const r = await montar("MeusConsentimentos", CAT, { ...HOJE, saude_dados: "aceito", transferencia_ia: "aceito" });
  const abrir = botoes(r).find((b) => b.getAttribute("aria-label") === `Retirar aceite: ${CATALOGO.saude_dados.rotulo}`)!;
  abrir.click();
  await ate(() => !!botao(r, "Retirar o consentimento"));
  const t = texto(r);
  assert.match(t, /Retirar é parar de usar o app/);
  assert.match(t, /baixar os seus dados, apagar a conta/);
  assert.equal(botao(r, "Exportar e apagar")!.getAttribute("href"), "#conta/dados");
  assert.equal(posts.length, 0, "nada gravado antes de confirmar");
  botao(r, "Retirar o consentimento")!.click();
  await ate(() => loc.hash === "#conta/dados");
  assert.deepEqual(posts, [{ p: "/api/account/consent/revogar", body: { itens: { saude_dados: true }, controle: "privacidade", confirmar: true } }]);
});

test("administração: sem interruptor e sem retirar (o servidor não deixa)", async () => {
  const r = await montar("MeusConsentimentos", CAT, { ...HOJE, saude_dados: "aceito" }, { dona: true });
  assert.equal(interruptor(r), undefined);
  assert.equal(botao(r, "Retirar aceite"), undefined);
});

test("Medição e cookies: o que se mede, o cookie e o que nunca se mede; a parte detalhada só com o item em vigor", async () => {
  const hoje = await montar("Medicao", CATALOGO, HOJE);
  const t = texto(hoje);
  for (const s of ["Cookies: só os necessários", "Sessão:", "10 minutos", "O que medimos", "se há IA conectada", "menos de 5 pessoas", "O que nunca medimos", "Comida, Corpo, Diário", "sem serviço de terceiros"])
    assert.ok(t.includes(s), `falta "${s}" em: ${t}`);
  assert.doesNotMatch(t, /detalhada/i);
  assert.equal(interruptor(hoje), undefined);
  const ligada = await montar("Medicao", CAT, HOJE);
  await ate(() => !!interruptor(ligada));
  assert.equal(interruptor(ligada)!.getAttribute("aria-checked"), "false", "nada vem marcado");
  assert.match(texto(ligada), /Medição detalhada \(opcional\).*90 dias/);
});

test("medição em rascunho: a tela diz que ainda não está ligada, sem interruptor", async () => {
  const r = await montar("Medicao", CAT, HOJE, {}, {}, false);
  assert.match(texto(r), /ainda não está ligada/);
  assert.equal(interruptor(r), undefined);
  const publicada = await montar("Medicao", CATALOGO, HOJE);
  assert.doesNotMatch(texto(publicada), /ainda não está ligada/);
});

test("o texto diz só o que o app registra e tudo o que fica no aparelho", async () => {
  const t = texto(await montar("Medicao", CATALOGO, HOJE));
  assert.doesNotMatch(t, /passo do perfil|semana gerada|conectar a IA|nunca é guardado/i);
  for (const s of ["não entra no total do dia com o nome dele", "cópias de segurança", "Hoje", "Semana", "fila do que você fez sem sinal", "última conta usada", "abrir e enviar no Chat"])
    assert.ok(t.includes(s), `falta "${s}" em: ${t}`);
});

test("antes de ligar a detalhada: o que registra, o código da conta, os 90 dias e o link do texto", async () => {
  const r = await montar("MeusConsentimentos", CAT, HOJE);
  for (const s of ["quais telas você abriu", "código da sua conta", "90 dias"]) assert.ok(texto(r).includes(s), `falta "${s}"`);
  assert.ok(botoes(r).some((b) => b.getAttribute("href") === "#termos/medicao"));
});

test("quem aceitou a detalhada numa versão anterior retira e apaga sem aceitar a nova", async () => {
  const r = await montar("MeusConsentimentos", CAT, { ...HOJE, medicao_detalhada: "aceito" }, {}, { medicao_detalhada: "2026-01-01" });
  botao(r, "Retirar e apagar os detalhes")!.click();
  await ate(() => posts.length > 0);
  assert.deepEqual(posts, [{ p: "/api/account/consent/revogar", body: { itens: { medicao_detalhada: true }, controle: "privacidade" } }]);
});

test("a frase aceita aparece (com a de saúde na caixa dos Termos); versão antiga não finge ser o texto aceito", async () => {
  const hoje = await montar("MeusConsentimentos", CATALOGO, HOJE);
  const atual = texto(hoje);
  for (const i of ["termos", "privacidade", "maior18"] as const) assert.ok(atual.includes(`Você marcou: “${rotuloDaCaixa(i)}”`), atual);
  assert.match(atual, /consinto com o uso dos meus dados de saúde/);
  assert.match(atual, /A caixa remetia ao texto de 14\/11\/2026/);
  // #633 o link de cada aceite abre o texto daquela versão
  for (const h of ["#termos?v=2026-11-14", "#privacidade?v=2026-11-14"]) assert.ok(botoes(hoje).some((b) => b.getAttribute("href") === h && texto(b) === "Ler o texto aceito"), h);
  const r = await montar("MeusConsentimentos", CATALOGO, HOJE, {}, { privacidade: "2026-01-01", termos: "2026-01-02" });
  const t = texto(r);
  assert.match(t, /A versão 01\/01\/2026, que você aceitou, não está no app: o link abre a atual/);
  assert.match(t, /A frase que você marcou na versão 01\/01\/2026 não está disponível/);
  assert.match(t, /A frase que você marcou na versão 02\/01\/2026 não está disponível/);
  assert.doesNotMatch(t, /Você marcou: “Li e aceito (os|a)|Ler o texto aceito/);
  assert.match(t, /versão 02\/01\/2026/);
});

test("sem conexão é um estado próprio, com o próximo passo; HTTP 500 continua erro", async () => {
  for (const nome of ["MeusConsentimentos", "Medicao"] as const) {
    for (const [modo, classe, frase] of [["rede", "estado-offline", /Quando o sinal voltar, toque em Tentar de novo/], ["500", "estado-erro", /Não deu para/]] as const) {
      falha = modo; (globalThis as any).__textos = PUBLICADOS;
      const r = document.createElement("div") as unknown as No; raizes.push(r); M.render(M.h(M[nome], {}), r);
      await ate(() => r.porClasse(classe).length > 0);
      assert.match(texto(r), frase, `${nome} ${modo}`);
    }
  }
  falha = "";
});

test("o foco vai para a confirmação ao abrir e volta ao botão ao cancelar", async () => {
  const focados: No[] = [], antes = No.prototype.focus;
  No.prototype.focus = function (this: No) { focados.push(this); };
  try {
    const r = await montar("MeusConsentimentos", CAT, { ...HOJE, saude_dados: "aceito" });
    const abrir = () => botoes(r).find((b) => b.getAttribute("aria-label") === `Retirar aceite: ${CATALOGO.saude_dados.rotulo}`);
    abrir()!.click();
    await ate(() => focados.some((n) => n.className.includes("priv-confirma")));
    botao(r, "Cancelar")!.click();
    await ate(() => !!abrir() && focados.at(-1) === abrir());
  } finally { No.prototype.focus = antes; }
});

test("versão vigente sem o texto na tela do app: não diz que o link abre a versão aceita nem chama de antiga", async () => {
  const t = texto(await montar("MeusConsentimentos", CAT, { ...HOJE, saude_dados: "aceito" }));
  assert.match(t, /O texto da versão \d{2}\/\d{2}\/\d{4}, que você aceitou, ainda não está no app: o link abre o que o app mostra hoje/);
  assert.doesNotMatch(t, /o link abre a atual/);
});
