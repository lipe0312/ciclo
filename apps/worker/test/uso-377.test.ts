// #377 Medição de uso no servidor: POST /api/uso. O teste lê as tabelas: o agregado não guarda id nenhum; o detalhado só existe com o
// item `medicao_detalhada` em vigor E aceito, pseudonimizado, 90 dias, e some ao revogar e ao apagar a conta. Canário de PII,
// limite de 1 lote por minuto fora da cota da pessoa, nenhum cookie novo, cota grátis perto do fim = descarta. Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT } from "@ciclo/core/consentimento";
import type { Catalogo } from "@ciclo/core/consentimento";
import { ESCRITAS_TRAVA, diaUtc } from "@ciclo/core";
import { call, makeEnv } from "./fakes.ts";
import { pseudonimoDe, rodarUso, saltDe } from "../src/uso.ts";

/** O dono publicou o texto da medição: o item opcional vira vigente (só nestes testes; em produção está desligado). */
const LIGADO = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: i === "medicao_detalhada" || CATALOGO[i].vigente }])) as Catalogo;
const V = CATALOGO.medicao_detalhada.versao;
const LOTE = { eventos: [{ evento: "tela_vista", tela: "#treino/123", segundos: 30 }, { evento: "tela_vista", tela: "comida", segundos: 5 }, { evento: "acao", botao: "iniciar_treino" }] };
const as = (env: any, user: string, m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
const enviar = (env: any, user: string, body: unknown = LOTE) => as(env, user, "POST", "/api/uso", body);
const agregado = (env: any) => env.DB.raw.prepare("SELECT * FROM uso_agregado ORDER BY evento, chave").all() as any[];
const detalhado = (env: any) => env.DB.raw.prepare("SELECT * FROM uso_detalhado ORDER BY pseudonimo, tela").all() as any[];
const uidDe = async (env: any, user: string) => (await as(env, user, "GET", "/api/account")).data.account.id as string;
const novoMinuto = (env: any) => env.DB.raw.exec("DELETE FROM rate_limit WHERE bucket = 'uso'");
const aceitar = (env: any, user: string) => as(env, user, "POST", "/api/account/consent", { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: V } });
const revogar = (env: any, user: string) => as(env, user, "POST", "/api/account/consent/revogar", { itens: { medicao_detalhada: true } });

test("nível A: contagem agregada por dia, evento e chave; nenhuma coluna nem valor com id, e-mail ou pseudônimo", async () => {
  const env = makeEnv();
  for (const u of ["ana", "bia", "caio"]) { const r = await enviar(env, u); assert.equal(r.status, 202, r.text); assert.equal(r.data.detalhado, false); }
  const linhas = agregado(env);
  assert.deepEqual(linhas.map((l) => [l.evento, l.chave, l.contagem]), [["acao", "iniciar_treino", 3], ["tela_vista", "comida", 3], ["tela_vista", "treino", 3]]);
  assert.deepEqual(Object.keys(linhas[0]).sort(), ["chave", "contagem", "dia", "evento"], "nenhuma coluna de conta");
  const cols = env.DB.raw.prepare("SELECT name FROM pragma_table_info('uso_agregado')").all().map((c: any) => c.name);
  assert.deepEqual(cols.sort(), ["chave", "contagem", "dia", "evento"]);
  const ids = await Promise.all(["ana", "bia", "caio"].map((u) => uidDe(env, u)));
  const tudo = JSON.stringify(linhas);
  for (const s of [...ids, "@", "dev.localhost"]) assert.ok(!tudo.includes(s), `agregado guardou ${s}`);
  assert.deepEqual(detalhado(env), [], "opt-in desligado: nada no detalhado");
});

test("rejeição: evento fora da lista, propriedade a mais e canário de PII (CPF, e-mail) → 400 sem ecoar o valor e nada gravado", async () => {
  const env = makeEnv();
  for (const [body, code] of [
    [{ eventos: [{ evento: "compra", valor: 10 }] }, "uso_invalido"],
    [{ eventos: [{ evento: "tela_vista", tela: "treino", pesoKg: 80 }] }, "uso_invalido"],
    [{ eventos: [{ evento: "acao", botao: "botao_inventado" }] }, "uso_invalido"],
    [{ eventos: [] }, "uso_invalido"],
    [{ eventos: [{ evento: "tela_vista", tela: "#treino/529.982.247-25" }] }, "uso_pii"],
    [{ eventos: [{ evento: "acao", botao: "ana.ficticia@exemplo.com" }] }, "uso_pii"],
  ] as const) {
    novoMinuto(env);
    const r = await enviar(env, "ana", body);
    assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.data.code, code);
    assert.ok(!/529\.982|exemplo\.com/.test(r.text), "erro não ecoa o dado");
  }
  novoMinuto(env);
  assert.equal((await call(env, "POST", "/api/uso", { user: "ana", raw: new TextEncoder().encode("x"), ct: "text/plain" })).status, 415);
  assert.deepEqual([agregado(env), detalhado(env)], [[], []]);
});

test("custo: 1 lote por minuto por conta (429 com Retry-After), fora da cota diária de escritas da pessoa; não sobe a versão da conta; sem cookie novo", async () => {
  const env = makeEnv();
  const v0 = (await as(env, "ana", "GET", "/api/version")).data.version;
  const r = await enviar(env, "ana");
  assert.equal(r.status, 202); assert.equal(r.headers.get("set-cookie"), null, "nenhum cookie novo");
  const r2 = await enviar(env, "ana");
  assert.equal(r2.status, 429); assert.ok(Number(r2.headers.get("retry-after")) >= 1);
  assert.equal((await enviar(env, "bia")).status, 202, "o limite é por conta");
  const dia = env.DB.raw.prepare("SELECT COUNT(*) AS n FROM rate_limit WHERE bucket = 'dia'").get().n;
  assert.equal(dia, 0, "a medição não gasta a cota diária de escritas da pessoa");
  assert.equal((await as(env, "ana", "GET", "/api/version")).data.version, v0, "nada para o app recarregar");
  assert.equal(agregado(env).find((l) => l.chave === "treino").contagem, 2);
});

test("cota grátis perto do fim: o lote é aceito e descartado (a medição nunca disputa com o app)", async () => {
  const env = makeEnv();
  env.DB.raw.prepare("INSERT INTO uso_dia (dia, escritas) VALUES (?, ?)").run(diaUtc(Date.now()), ESCRITAS_TRAVA);
  const r = await enviar(env, "ana");
  assert.equal(r.status, 202); assert.equal(r.data.gravado, false);
  assert.deepEqual(agregado(env), []);
});

test("nível B hoje (item desligado): nem com aceite gravado à força o servidor grava detalhe", async () => {
  const env = makeEnv();
  const uid = await uidDe(env, "ana");
  assert.equal((await aceitar(env, "ana")).status, 400, "o item não está em vigor: o aceite é recusado");
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) VALUES (?, 'medicao_detalhada', ?, 1, 'aceito', 'privacidade')").run(uid, V);
  assert.equal((await enviar(env, "ana")).data.detalhado, false);
  assert.deepEqual(detalhado(env), []);
});

test("nível B com opt-in: pseudônimo (HMAC, sem o id), só tela vista; revogar apaga só os detalhes da conta; sem aceite = nada", async () => {
  const env = makeEnv({ catalogoConsent: LIGADO });
  const [ana, bia] = [await uidDe(env, "ana"), await uidDe(env, "bia")];
  assert.equal((await enviar(env, "caio")).data.detalhado, false, "quem não aceitou não entra no detalhado");
  assert.equal((await aceitar(env, "ana")).status, 200); assert.equal((await aceitar(env, "bia")).status, 200);
  assert.equal((await enviar(env, "ana")).data.detalhado, true); assert.equal((await enviar(env, "bia")).data.detalhado, true);
  const pa = await pseudonimoDe(saltDe(env, false)!, ana), pb = await pseudonimoDe(saltDe(env, false)!, bia);
  const linhas = detalhado(env);
  assert.deepEqual(linhas.filter((l) => l.pseudonimo === pa).map((l) => [l.tela, l.contagem, l.segundos]), [["comida", 1, 5], ["treino", 1, 30]]);
  assert.equal(linhas.length, 4, "só tela vista: o botão não vai para o detalhado");
  assert.ok(!JSON.stringify(linhas).includes(ana) && !JSON.stringify(linhas).includes(bia), "o id puro nunca é gravado");
  assert.match(pa, /^[0-9a-f]{64}$/); assert.notEqual(pa, pb);
  // revogar: as linhas da Ana somem no mesmo lote; as da Bia ficam; o próximo lote da Ana não grava detalhe
  const r = await revogar(env, "ana");
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([...new Set(detalhado(env).map((l) => l.pseudonimo))], [pb]);
  novoMinuto(env);
  assert.equal((await enviar(env, "ana")).data.detalhado, false);
  assert.deepEqual([...new Set(detalhado(env).map((l) => l.pseudonimo))], [pb]);
  // apagar a conta leva o detalhado da Bia (DELETE pelo pseudônimo)
  assert.equal((await as(env, "bia", "DELETE", "/api/account", { confirm: "APAGAR" })).status, 200);
  assert.deepEqual(detalhado(env), []);
  assert.ok(agregado(env).length > 0, "o agregado não é de ninguém: fica");
});

test("salt: produção sem ANALYTICS_SALT (ou com valor de dev) = detalhado desligado (falha fechada); o agregado segue", async () => {
  assert.equal(saltDe({} as any, true), null);
  assert.equal(saltDe({ ANALYTICS_SALT: "dev-nao-usar-salt" } as any, true), null);
  assert.equal(saltDe({ ANALYTICS_SALT: "x".repeat(43) } as any, true), "x".repeat(43));
  assert.equal(saltDe({} as any, false), "ciclo-uso-dev", "local e teste usam um fixo");
  assert.notEqual(await pseudonimoDe("a".repeat(43), "u1"), await pseudonimoDe("b".repeat(43), "u1"), "salt diferente, pseudônimo diferente");
});

test("cron: detalhado com mais de 90 dias some; pessoas ativas do dia = só o número (contas de treino), sem id", async () => {
  const env = makeEnv();
  await uidDe(env, "ana"); await uidDe(env, "bia");
  const agora = Date.parse("2026-12-18T15:00:00Z");
  env.DB.raw.prepare("UPDATE user SET last_seen_at = ?").run(Date.parse("2026-12-18T12:00:00Z"));
  const p = "a".repeat(64);
  for (const dia of ["2026-09-19", "2026-09-20", "2026-12-18"]) env.DB.raw.prepare("INSERT INTO uso_detalhado VALUES (?, ?, 'treino', 1, 0)").run(p, dia);
  await rodarUso(env, agora);
  assert.deepEqual(detalhado(env).map((l) => l.dia), ["2026-09-20", "2026-12-18"], "90 dias: hoje e os 89 anteriores");
  const ativos = env.DB.raw.prepare("SELECT dia, chave, contagem FROM uso_agregado WHERE evento = 'pessoas_ativas' ORDER BY dia").all();
  assert.deepEqual(ativos.map((a: any) => [a.dia, a.chave, a.contagem]), [["2026-12-17", "total", 0], ["2026-12-18", "total", 2]]);
  // a contagem de um dia não cai quando a pessoa volta no dia seguinte (o último acesso anda)
  env.DB.raw.prepare("UPDATE user SET last_seen_at = ?").run(Date.parse("2026-12-19T12:00:00Z"));
  await rodarUso(env, Date.parse("2026-12-19T15:00:00Z"));
  assert.equal(env.DB.raw.prepare("SELECT contagem FROM uso_agregado WHERE evento = 'pessoas_ativas' AND dia = '2026-12-18'").get().contagem, 2);
});
