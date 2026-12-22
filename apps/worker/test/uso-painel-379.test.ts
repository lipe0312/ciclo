// #379 GET /api/admin/uso: só a conta de administração, com Face ID recente (mesma checagem de Pessoas). Só números da turma:
// agregado do nível A (telas e botões) em semanas inteiras, sem funil dos Primeiros passos, sem o detalhado; grupo com menos de 5
// vira "< 5"; conformidade = foto do fim da última semana fechada (nada ao vivo); nenhuma resposta traz id, e-mail ou nome.
// Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO } from "@ciclo/core/consentimento";
import { diaDoUso, inicioDoDiaUso } from "@ciclo/core/uso";
import { semanasFechadas } from "@ciclo/core/uso-painel";
import { call } from "./fakes.ts";
import { DONO_EMAIL, contaPorConvite, dono, envConta } from "./conta-helpers.ts";

const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;
const agreg = (env: any, dia: string, evento: string, chave: string, pessoas: number, eventos = pessoas) =>
  env.DB.raw.prepare("INSERT INTO uso_agregado (dia, evento, chave, pessoas, eventos) VALUES (?, ?, ?, ?, ?)").run(dia, evento, chave, pessoas, eventos);

async function turma(env: any) {
  const d = await dono(env, "Dona Fictícia");
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const caio = await contaPorConvite(env, d.cookie, "Caio Fictício");
  return { d, bia, caio, ids: [await uidDe(env, d.cookie), await uidDe(env, bia.cookie), await uidDe(env, caio.cookie)] };
}

test("não-dono → 403; sem Face ID recente → 403 reauth; dias inválido → 400", async (t) => {
  const env = envConta();
  const { d, bia } = await turma(env);
  const r = await call(env, "GET", "/api/admin/uso", { user: bia.cookie });
  assert.equal(r.status, 403, r.text);
  assert.ok(!("telas" in (r.data ?? {})));
  assert.equal((await call(env, "GET", "/api/admin/uso?dias=15", { user: d.cookie })).status, 400);
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 6 * 60_000);
  const x = await call(env, "GET", "/api/admin/uso", { user: d.cookie });
  assert.equal(x.status, 403); assert.equal(x.data.code, "reauth");
});

test("dono: telas e ações da última semana inteira, sem funil; grupo pequeno = \"< 5\"; o detalhado nem é lido; nenhum id", async () => {
  const env = envConta();
  const { d, ids } = await turma(env);
  const [s] = semanasFechadas(diaDoUso(Date.now()), 7);
  const dia = s!.de;
  agreg(env, dia, "tela_vista", "treino", 7, 12); agreg(env, dia, "tela_vista", "semana", 5);
  agreg(env, dia, "tela_vista", "vida", 3); // não deveria existir (a escrita corta): a leitura corta de novo
  agreg(env, dia, "acao", "iniciar_treino", 9); agreg(env, dia, "acao", "trocar_dia", 2); agreg(env, dia, "primeiros_passos", "objetivo", 9);
  agreg(env, dia, "ia_conectada", "sim", 6); agreg(env, dia, "pessoas_ativas", "total", 8);
  env.DB.raw.prepare("INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos) VALUES (?, ?, 'perfil', 3, 40)").run("a".repeat(64), dia);
  const r = await call(env, "GET", "/api/admin/uso?dias=7", { user: d.cookie });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.data.uso.telas.map((t: any) => [t.chave, t.pessoasDia]), [["treino", 7], ["semana", 5]]);
  assert.deepEqual(r.data.uso.acoes.map((t: any) => [t.chave, t.pessoasDia]), [["iniciar_treino", 9]], "botão é nível A; o pequeno some");
  assert.deepEqual(r.data.uso.ia, { sim: "—", nao: "—", pct: null }); // #585 nenhum dia com os dois lados: nada de Com/Sem IA
  assert.equal(r.data.uso.ativos[0].mediaDia, 8);
  for (const fora of ["trocar_dia", "objetivo", "perfil", "vida"]) assert.ok(!r.text.includes(fora), fora);
  // conformidade: a dona é a administração; 2 contas de treino (criadas agora, depois da foto): nada exato, nem o 0
  const termos = r.data.conformidade.documentos.find((x: any) => x.item === "termos");
  assert.equal(termos.versao, CATALOGO.termos.versao);
  assert.deepEqual([termos.aceitos, termos.pendentes], ["< 5", "< 5"], "menos de 5 contas: o par inteiro é \"< 5\", inclusive o 0");
  assert.equal(r.data.conformidade.foto, s!.ate);
  assert.equal(r.data.conformidade.pedidosTitular.disponivel, false);
  for (const s2 of [...ids, DONO_EMAIL, "Bia", "Caio", "@exemplo.com"]) assert.ok(!r.text.includes(s2), `vazou ${s2}`);
  assert.ok(!/"(id|userId|user_id|uid|email|nome)"\s*:/.test(r.text), "nenhuma chave de pessoa");
});

test("período sem dado: vazio, com conformidade mesmo assim", async () => {
  const env = envConta();
  const { d } = await turma(env);
  const r = await call(env, "GET", "/api/admin/uso?dias=30", { user: d.cookie });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.uso.vazio, true); assert.equal(r.data.uso.periodo.semanas, 4);
  assert.ok(r.data.conformidade.documentos.length > 0);
});

test("conformidade é foto do fim da última semana fechada: conta e aceite depois do corte não mudam o número; 6 contas (5/1) não revelam o pendente", async () => {
  const env = envConta();
  const { d } = await turma(env);
  const [s] = semanasFechadas(diaDoUso(Date.now()), 7);
  const antes = inicioDoDiaUso(s!.ate) + 86_400_000 - 1;
  env.DB.raw.prepare("DELETE FROM user WHERE role = 'user'").run();
  const v = CATALOGO.termos.versao;
  for (let i = 0; i < 6; i++) {
    env.DB.raw.prepare("INSERT INTO user (id, email, created_at) VALUES (?, ?, ?)").run(`u-fict-${i}`, `f${i}@exemplo.invalid`, antes - 1000);
    if (i < 5) env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) VALUES (?, 'termos', ?, ?, 'aceito', 'cadastro')").run(`u-fict-${i}`, v, antes - 500);
  }
  const ler = async () => (await call(env, "GET", "/api/admin/uso", { user: d.cookie })).data.conformidade.documentos.find((x: any) => x.item === "termos");
  const t1 = await ler();
  assert.deepEqual([t1.aceitos, t1.pendentes], ["—", "< 5"], "6 contas, 5 aceitaram: nem 5 nem 1 saem");
  // depois do corte a 6ª aceita (ao vivo daria 6 de 6, e a diferença revelaria quem): a foto não muda
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) VALUES ('u-fict-5', 'termos', ?, ?, 'aceito', 'cadastro')").run(v, antes + 10_000);
  assert.deepEqual(await ler(), t1, "duas leituras na mesma semana são iguais");
  // uma conta nova depois do corte também não entra no total
  env.DB.raw.prepare("INSERT INTO user (id, email, created_at) VALUES ('u-fict-6', 'f6@exemplo.invalid', ?)").run(antes + 30_000);
  assert.deepEqual(await ler(), t1);
});
