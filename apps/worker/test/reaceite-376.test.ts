// #376 Re-aceite pelo servidor: a tela manda a versão que mostrou (versão nova no meio = 409, nada gravado); a administração com aceite
// pendente lê os aceites, exporta e apaga (não fica presa); a conta de outra aba não aceita por esta. Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT } from "@ciclo/core/consentimento";
import type { Catalogo } from "@ciclo/core/consentimento";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";
/** #376 o resumo do que mudou na caixa dos Termos (2026-12-18), igual ao do catálogo */
const MUDOU_TERMOS = ["Termos e Privacidade agora têm caixas separadas. O consentimento de uso dos dados de saúde continua na caixa dos Termos, como na caixa única de antes.", "Passamos a guardar o texto exato da caixa que você marcar, como registro do seu aceite."];

const as = (env: any, cookie: string, m: string, p: string, body?: unknown, headers?: Record<string, string>) => call(env, m, p, { user: cookie, body, headers });
const NOVOS = ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"];
const PUBLICADO: Catalogo = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: NOVOS.includes(i) || CATALOGO[i].vigente }])) as Catalogo;
const linhas = (env: any) => env.DB.raw.prepare("SELECT COUNT(*) n FROM consent").get().n as number;

test("re-aceite com a versão exibida: igual à vigente grava; diferente = 409 versao_mudou e nada gravado; formato ruim = 400", async () => {
  const env = envConta(); const d = await dono(env); const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  env.catalogoConsent = PUBLICADO;
  const est = (await as(env, ana.cookie, "GET", "/api/account/consents")).data;
  const versao = (i: string) => est.itens.find((x: any) => x.item === i).versaoVigente;
  const antes = linhas(env);
  const velho = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { saude_dados: true }, versoes: { saude_dados: "2020-01-01" }, controle: "reaceite" });
  assert.equal(velho.status, 409); assert.equal(velho.data.code, "versao_mudou"); assert.deepEqual(velho.data.mudaram, ["saude_dados"]);
  for (const versoes of [{}, { saude_dados: 1 }, "x", null]) {
    const r = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { saude_dados: true }, versoes, controle: "reaceite" });
    assert.equal(r.status, 400, JSON.stringify(versoes)); assert.equal(r.data.code, "aceite");
  }
  assert.equal(linhas(env), antes, "nenhuma recusa gravou");
  const pend = est.pendentes as string[];
  const ok = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: Object.fromEntries(pend.map((i) => [i, true])), versoes: Object.fromEntries(pend.map((i) => [i, versao(i)])), controle: "reaceite" });
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.deepEqual(ok.data.pendentes, []);
  assert.equal(linhas(env), antes + pend.length);
});

test("re-aceite com X-Ciclo-Conta de outra conta (outra aba trocou o login): 409 conta_mudou, nada gravado", async () => {
  const env = envConta(); const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  env.catalogoConsent = PUBLICADO;
  const idBia = (await as(env, bia.cookie, "GET", "/api/account")).data.account.id;
  const antes = linhas(env);
  const r = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { saude_dados: true }, versoes: { saude_dados: PUBLICADO.saude_dados.versao } }, { "X-Ciclo-Conta": idBia });
  assert.equal(r.status, 409); assert.equal(r.data.code, "conta_mudou");
  assert.equal(linhas(env), antes);
});

test("administração com aceite pendente: lê os aceites, aceita, exporta e não fica presa; o resto continua bloqueado", async () => {
  const env = envConta(); const d = await dono(env);
  env.catalogoConsent = PUBLICADO;
  const est = await as(env, d.cookie, "GET", "/api/account/consents");
  assert.equal(est.status, 200, JSON.stringify(est.data)); assert.equal(est.data.aceitePendente, true);
  assert.equal((await as(env, d.cookie, "GET", "/api/account/people")).data.code, "aceite", "o resto da administração segue bloqueado");
  assert.equal((await as(env, d.cookie, "GET", "/api/account/export")).status, 200, "#376 a administração pendente exporta (rota livre e da conta dela)");
  const pend = est.data.pendentes as string[];
  const ok = await as(env, d.cookie, "POST", "/api/account/consent", { itens: Object.fromEntries(pend.map((i) => [i, true])), versoes: Object.fromEntries(pend.map((i) => [i, PUBLICADO[i as keyof Catalogo].versao])), controle: "reaceite" });
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.deepEqual(ok.data.pendentes, []);
  assert.equal((await as(env, d.cookie, "GET", "/api/account/people")).status, 200, "aceitou: a administração volta");
});

test("isolamento: os aceites lidos e gravados são só da conta da sessão", async () => {
  const env = envConta(); const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  env.catalogoConsent = PUBLICADO;
  await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { saude_dados: true }, versoes: { saude_dados: PUBLICADO.saude_dados.versao } });
  const deAna = (await as(env, ana.cookie, "GET", "/api/account/consents")).data, deBia = (await as(env, bia.cookie, "GET", "/api/account/consents")).data;
  assert.ok(!deAna.pendentes.includes("saude_dados"));
  assert.ok(deBia.pendentes.includes("saude_dados"), "o aceite de Ana não vale para Bia");
});

test("B1/A2: cadastro grava o selo da caixa dos Termos; conta com a caixa antiga cai no re-aceite com o resumo e, ao aceitar, grava o selo", async () => {
  const { SELOS_CONSENT, TERMOS_CAIXA_VERSAO } = await import("@ciclo/core/consentimento");
  const { CONSENT_VERSAO } = await import("@ciclo/core");
  const env = envConta(); const d = await dono(env); const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const uid = (await as(env, ana.cookie, "GET", "/api/account")).data.account.id;
  const termos = () => env.DB.raw.prepare("SELECT versao, hash, controle FROM consent WHERE user_id = ?1 AND doc = 'termos' ORDER BY id DESC LIMIT 1").get(uid) as any;
  assert.deepEqual({ ...termos() }, { versao: TERMOS_CAIXA_VERSAO, hash: SELOS_CONSENT[`termos@${TERMOS_CAIXA_VERSAO}`], controle: "cadastro" }, "o cadastro grava a prova do texto da caixa");
  // conta de antes: o último aceite dos Termos é o da caixa antiga (só inserção)
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES (?1, 'termos', ?2, ?3)").run(uid, CONSENT_VERSAO.termos, Date.now());
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).data.code, "aceite");
  const est = (await as(env, ana.cookie, "GET", "/api/account/consents")).data;
  assert.deepEqual(est.pendentes, ["termos"]);
  assert.deepEqual(est.itens.find((i: any) => i.item === "termos").mudou, MUDOU_TERMOS);
  const ok = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { termos: true }, versoes: { termos: TERMOS_CAIXA_VERSAO }, controle: "reaceite" });
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.deepEqual(ok.data.pendentes, []);
  assert.deepEqual({ ...termos() }, { versao: TERMOS_CAIXA_VERSAO, hash: SELOS_CONSENT[`termos@${TERMOS_CAIXA_VERSAO}`], controle: "reaceite" });
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200);
});

test("A-a: corpo legado só com a versão vigente da caixa; a versão antiga dos Termos ou `aceite: true` = 400 e nada gravado (cai no re-aceite novo)", async () => {
  const { CONSENT_VERSAO } = await import("@ciclo/core");
  const env = envConta(); const d = await dono(env); const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const uid = (await as(env, ana.cookie, "GET", "/api/account")).data.account.id;
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES (?1, 'termos', ?2, ?3)").run(uid, CONSENT_VERSAO.termos, Date.now());
  const antes = linhas(env);
  for (const corpo of [{ ...CONSENT_VERSAO }, { aceite: true }, { aceite: { ...CONSENT_VERSAO } }]) {
    const r = await as(env, ana.cookie, "POST", "/api/account/consent", corpo);
    assert.equal(r.status, 400, JSON.stringify(corpo)); assert.equal(r.data.code, "aceite");
  }
  assert.equal(linhas(env), antes, "o selo novo não foi gravado para a caixa antiga");
  assert.deepEqual((await as(env, ana.cookie, "GET", "/api/account/consents")).data.pendentes, ["termos"]);
  // cadastro pelo app antigo (caixa antiga) também não cria conta
  const inv = (await (await import("./conta-helpers.ts")).convite(env, d.cookie)).data;
  const { cadastro, registrar } = await import("./conta-helpers.ts");
  const velho = await registrar(env, cadastro(inv, "App Antigo", { aceite: { ...CONSENT_VERSAO } }));
  assert.equal(velho.status, 400); assert.equal(velho.data.code, "aceite");
});

test("#376 versões obrigatórias: re-aceite sem `versoes` = 400; cadastro no formato novo sem versões = 400 e com versão velha = 409; a API devolve o texto da caixa", async () => {
  const { rotuloDaCaixa, TERMOS_CAIXA_VERSAO } = await import("@ciclo/core/consentimento");
  const { MAIOR18_VERSAO, CONSENT_VERSAO } = await import("@ciclo/core");
  const { cadastro, convite, registrar } = await import("./conta-helpers.ts");
  const env = envConta(); const d = await dono(env); const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const est = (await as(env, ana.cookie, "GET", "/api/account/consents")).data;
  assert.equal(est.itens.find((i: any) => i.item === "termos").caixa, rotuloDaCaixa("termos"), "o texto exato da caixa vigente");
  const sem = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { termos: true }, controle: "reaceite" });
  assert.equal(sem.status, 400); assert.equal(sem.data.code, "aceite");
  const itens = { termos: true, privacidade: true, maior18: true }, sem18 = { aceite: undefined };
  const base = (o: object) => ({ ...sem18, itens, ...o });
  const inv1 = (await convite(env, d.cookie)).data;
  const r1 = await registrar(env, cadastro(inv1, "Sem Versões", base({})));
  assert.equal(r1.status, 400, JSON.stringify(r1.data)); assert.equal(r1.data.code, "aceite");
  const r2 = await registrar(env, cadastro(inv1, "Versão Velha", base({ versoes: { termos: CONSENT_VERSAO.termos, privacidade: CONSENT_VERSAO.privacidade, maior18: MAIOR18_VERSAO } })));
  assert.equal(r2.status, 409, JSON.stringify(r2.data)); assert.equal(r2.data.code, "versao_mudou");
  const r3 = await registrar(env, cadastro(inv1, "Bia Fictícia", base({ versoes: { termos: TERMOS_CAIXA_VERSAO, privacidade: CONSENT_VERSAO.privacidade, maior18: MAIOR18_VERSAO } })));
  assert.equal(r3.status, 201, JSON.stringify(r3.data));
});
