// #378 Trava da medição no Worker (textos em rascunho: nada por pessoa é gravado nem contado) e, com os textos publicados e o item em
// vigor (só no teste), ligar, reler, desligar e reler a medição detalhada pelas rotas de verdade. Contas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT } from "@ciclo/core/consentimento";
import type { Catalogo } from "@ciclo/core/consentimento";
import { PUBLICADOS, call, makeEnv } from "./fakes.ts";
import { rodarUso } from "../src/uso.ts";

const LIGADO = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: i === "medicao_detalhada" || CATALOGO[i].vigente }])) as Catalogo;
const V = CATALOGO.medicao_detalhada.versao;
const LOTE = { eventos: [{ evento: "tela_vista", tela: "treino", segundos: 30 }, { evento: "acao", botao: "iniciar_treino" }] };
const as = (env: any, user: string, m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
const linhas = (env: any, t: string) => (env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as any).n as number;
const ativos = (env: any) => (env.DB.raw.prepare("SELECT COUNT(*) AS n FROM uso_agregado WHERE evento = 'pessoas_ativas'").get() as any).n as number;
const CINCO = ["ana", "bia", "caio", "davi", "eva"];
const entrar = async (env: any) => {
  for (const u of CINCO) await as(env, u, "GET", "/api/account");
  env.DB.raw.prepare("UPDATE user SET role = 'user', last_seen_at = ?").run(Date.now());
};

test("rascunho: POST /api/uso responde 202 sem gravar nada, nem o detalhado aceito; o lote ruim continua 400", async () => {
  const env = makeEnv({ catalogoConsent: LIGADO });
  await as(env, "ana", "POST", "/api/account/consent", { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: V } });
  const r = await as(env, "ana", "POST", "/api/uso", LOTE);
  assert.equal(r.status, 202, r.text);
  assert.deepEqual(r.data, { ok: true, gravado: false });
  assert.equal(linhas(env, "uso_marca_dia"), 0);
  assert.equal(linhas(env, "uso_detalhado"), 0);
  env.DB.raw.exec("DELETE FROM rate_limit WHERE bucket = 'uso'");
  assert.equal((await as(env, "ana", "POST", "/api/uso", { eventos: [{ evento: "texto_livre" }] })).status, 400);
});

test("rascunho: o cron não conta pessoas ativas; publicado, conta", async () => {
  const fechada = makeEnv();
  await entrar(fechada); await rodarUso(fechada);
  assert.equal(ativos(fechada), 0);
  const aberta = makeEnv({ textosLegais: PUBLICADOS });
  await entrar(aberta); await rodarUso(aberta);
  assert.equal(ativos(aberta), 1);
});

test("publicado e em vigor (só no teste): liga, relê, mede, desliga, relê e os detalhes somem", async () => {
  const env = makeEnv({ catalogoConsent: LIGADO, textosLegais: PUBLICADOS });
  const item = async () => (await as(env, "ana", "GET", "/api/account/consents")).data.itens.find((i: any) => i.item === "medicao_detalhada");
  assert.equal((await item()).estado, "nunca");
  assert.equal((await as(env, "ana", "POST", "/api/account/consent", { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: V } })).status, 200);
  assert.deepEqual([(await item()).estado, (await item()).versaoAceita], ["aceito", V]);
  const r = await as(env, "ana", "POST", "/api/uso", LOTE);
  assert.deepEqual(r.data, { ok: true, gravado: true, detalhado: true });
  assert.equal(linhas(env, "uso_detalhado"), 1);
  assert.equal((await as(env, "ana", "POST", "/api/account/consent/revogar", { itens: { medicao_detalhada: true } })).status, 200);
  assert.equal((await item()).estado, "revogado");
  assert.equal(linhas(env, "uso_detalhado"), 0);
});
