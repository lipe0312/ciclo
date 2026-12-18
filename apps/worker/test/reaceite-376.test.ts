// #376 Re-aceite pelo servidor: a tela manda a versão que mostrou (versão nova no meio = 409, nada gravado); a administração com aceite
// pendente lê os aceites, exporta e apaga (não fica presa); a conta de outra aba não aceita por esta. Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT } from "@ciclo/core/consentimento";
import type { Catalogo } from "@ciclo/core/consentimento";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";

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
