// #377 Medição de uso no servidor: POST /api/uso. O teste lê as tabelas: o agregado conta PESSOAS distintas sem guardar id (a marca do
// dia some com o sal no fechamento); o detalhado só existe com o item `medicao_detalhada` em vigor E aceito, pseudonimizado, 90 dias, e
// some ao revogar, ao apagar a conta e ao trocar o salt. Canário de PII, 1 lote por minuto fora da cota da pessoa, peso real na cota
// global, nenhum cookie novo. Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT } from "@ciclo/core/consentimento";
import type { Catalogo } from "@ciclo/core/consentimento";
import { agregadoVisivel } from "@ciclo/core/uso";
import { ESCRITAS_TRAVA, diaUtc } from "@ciclo/core";
import { PUBLICADOS, aceitarTodos, call, executarPedidos, makeEnv as base, relogioParado } from "./fakes.ts";
import { pseudonimoDe, rodarUso, saltDe } from "../src/uso.ts";
import { usoGlobal } from "../src/limites.ts";

/** #378 Textos publicados: a trava da medição aberta (fechada = medicao-trava-378.test.ts). */
const makeEnv = (extra: Record<string, unknown> = {}) => base({ textosLegais: PUBLICADOS, ...extra });
/** O dono publicou o texto da medição: o item opcional vira vigente (só nestes testes; em produção está desligado). */
const LIGADO = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: i === "medicao_detalhada" || CATALOGO[i].vigente }])) as Catalogo;
const V = CATALOGO.medicao_detalhada.versao;
const LOTE = { eventos: [{ evento: "tela_vista", tela: "#treino/123", segundos: 30 }, { evento: "tela_vista", tela: "semana", segundos: 5 }, { evento: "acao", botao: "iniciar_treino" }] };
const TELAS12 = ["hoje", "treino", "chat", "academias", "perfil", "conta", "vida", "semana", "evolucao", "mais", "primeiros-passos", "entrar"];
/** 15 chaves distintas (o teto): 12 telas e 3 botões. */
const QUINZE = (seg?: number) => [...TELAS12.map((tela) => ({ evento: "tela_vista", tela, ...(seg ? { segundos: seg } : {}) })), { evento: "acao", botao: "abrir_chat" }, { evento: "acao", botao: "gerar_semana" }, { evento: "acao", botao: "trocar_dia" }];
const AMANHA = () => Date.now() + 86_400_000;
const as = (env: any, user: string, m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
const enviar = (env: any, user: string, body: unknown = LOTE) => as(env, user, "POST", "/api/uso", body);
const tab = (env: any, t: string) => env.DB.raw.prepare(`SELECT * FROM ${t}`).all() as any[];
const agregado = (env: any) => env.DB.raw.prepare("SELECT * FROM uso_agregado WHERE evento != 'pessoas_ativas' ORDER BY evento, chave").all() as any[];
const detalhado = (env: any) => env.DB.raw.prepare("SELECT * FROM uso_detalhado ORDER BY pseudonimo, tela").all() as any[];
const uidDe = async (env: any, user: string) => (await as(env, user, "GET", "/api/account")).data.account.id as string;
const novoMinuto = (env: any) => env.DB.raw.exec("DELETE FROM rate_limit WHERE bucket = 'uso'");
const aceitar = (env: any, user: string) => as(env, user, "POST", "/api/account/consent", { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: V } });
const revogar = (env: any, user: string) => as(env, user, "POST", "/api/account/consent/revogar", { itens: { medicao_detalhada: true } });

test("nível A: pessoas distintas e eventos por dia, evento e chave; a marca do dia não é o id, o sal do dia não vai para o banco e as marcas somem ao fechar", async () => {
  const env = makeEnv();
  for (const u of ["ana", "bia", "caio", "davi", "eva"]) { const r = await enviar(env, u); assert.equal(r.status, 202, r.text); assert.equal(r.data.detalhado, false); }
  novoMinuto(env); await enviar(env, "ana"); // a mesma pessoa de novo: +eventos, não +pessoas
  assert.deepEqual(agregado(env), [], "antes de fechar o dia, não há número nenhum");
  const ids = await Promise.all(["ana", "bia", "caio", "davi", "eva"].map((u) => uidDe(env, u)));
  const marcas = tab(env, "uso_marca_dia");
  assert.equal(new Set(marcas.map((m) => m.marca)).size, 5);
  const tabelas = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'uso%'").all().map((t: any) => t.name);
  assert.ok(!tabelas.includes("uso_sal_dia"), "o sal do dia não é guardado");
  assert.deepEqual(tab(env, "uso_config"), [], "nada além das marcas antes de fechar");
  for (const s of ids) assert.ok(!JSON.stringify(marcas).includes(s), "a marca não é o id");
  await rodarUso(env, AMANHA());
  assert.deepEqual(agregado(env).map((l) => [l.evento, l.chave, l.pessoas, l.eventos]),
    [["acao", "iniciar_treino", 5, 6], ["tela_vista", "semana", 5, 6], ["tela_vista", "treino", 5, 6]]);
  assert.deepEqual(tab(env, "uso_marca_dia"), [], "fechado o dia, as marcas somem");
  const cols = env.DB.raw.prepare("SELECT name FROM pragma_table_info('uso_agregado')").all().map((c: any) => c.name);
  assert.deepEqual(cols.sort(), ["chave", "dia", "evento", "eventos", "pessoas"]);
  const tudo = JSON.stringify(tab(env, "uso_agregado"));
  for (const s of [...ids, "@", "dev.localhost"]) assert.ok(!tudo.includes(s), `agregado guardou ${s}`);
  assert.deepEqual(detalhado(env), [], "opt-in desligado: nada no detalhado");
});

test("piso de 5 pessoas na ESCRITA: grupo menor não é gravado; os pequenos viram 'outros' do evento só se juntos somam 5 pessoas", async () => {
  const env = makeEnv();
  for (let i = 0; i < 20; i++) { novoMinuto(env); await enviar(env, "ana", { eventos: [{ evento: "acao", botao: "abrir_chat" }] }); }
  for (const u of ["u1", "u2", "u3", "u4", "u5"]) await enviar(env, u, { eventos: [{ evento: "tela_vista", tela: "treino" }] });
  // 4 telas raras, uma pessoa cada (+ a do treino): juntas somam 5 pessoas em "outros" da tela vista
  for (const [u, tela] of [["r1", "vida"], ["r2", "conta"], ["r3", "mais"], ["r4", "perfil"], ["u1", "semana"]]) { novoMinuto(env); await enviar(env, u, { eventos: [{ evento: "tela_vista", tela }] }); }
  await rodarUso(env, AMANHA());
  assert.deepEqual(agregado(env).map((l) => [l.evento, l.chave, l.pessoas, l.eventos]), [["tela_vista", "outros", 5, 5], ["tela_vista", "treino", 5, 5]],
    "abrir_chat (1 pessoa, 20 eventos) nem é gravado; os raros só como 'outros'");
  assert.deepEqual(agregadoVisivel(agregado(env)).length, 2);
});

test("lote atrasado para um dia já fechado é descartado (não reabre a contagem de pessoas)", async () => {
  const env = makeEnv();
  await rodarUso(env, AMANHA()); // fecha hoje (o relógio da requisição ficou para trás, como um lote que chega depois da virada)
  const r = await enviar(env, "ana");
  assert.equal(r.status, 202);
  assert.deepEqual(tab(env, "uso_marca_dia"), [], "o dia já fechou: nada entra");
});

test("telas de saúde (comida, corpo) não são medidas: aceitas e descartadas, nem marca nem detalhe", async () => {
  const env = makeEnv({ catalogoConsent: LIGADO });
  assert.equal((await aceitar(env, "ana")).status, 200);
  const r = await enviar(env, "ana", { eventos: [{ evento: "tela_vista", tela: "#comida/2026-12-10", segundos: 30 }, { evento: "tela_vista", tela: "corpo" }, { evento: "primeiros_passos", passo: "dores" }] });
  assert.equal(r.status, 202); assert.equal(r.data.gravado, false);
  assert.deepEqual([tab(env, "uso_marca_dia"), detalhado(env)], [[], []]);
});

test("apagar a conta remove as marcas dela em TODO dia ainda não fechado (cron parado há dias) e deixa as das outras", async (t) => {
  const env = makeEnv();
  // três dias seguidos sem o cron rodar: a Ana e a Bia mandam um lote por dia
  for (const iso of ["2026-12-10T15:00:00Z", "2026-12-11T15:00:00Z", "2026-12-12T15:00:00Z"]) {
    t.mock.method(Date, "now", () => Date.parse(iso));
    for (const u of ["ana", "bia"]) { novoMinuto(env); assert.equal((await enviar(env, u)).status, 202); }
    t.mock.restoreAll();
  }
  t.mock.method(Date, "now", () => Date.parse("2026-12-12T16:00:00Z"));
  const porDia = () => env.DB.raw.prepare("SELECT dia, COUNT(DISTINCT marca) AS n FROM uso_marca_dia GROUP BY dia ORDER BY dia").all().map((r: any) => [r.dia, r.n]);
  assert.deepEqual(porDia(), [["2026-12-10", 2], ["2026-12-11", 2], ["2026-12-12", 2]]);
  assert.equal((await as(env, "ana", "DELETE", "/api/account", { confirm: "APAGAR" })).status, 200);
  await executarPedidos(env); // #616 quem apaga é o executor (#618), depois da carência
  assert.deepEqual(porDia(), [["2026-12-10", 1], ["2026-12-11", 1], ["2026-12-12", 1]], "só as marcas da Bia ficam, nos três dias");
});

test("rejeição: evento fora da lista, botão de saúde, chaves demais, propriedade a mais e canário de PII → 400 sem ecoar e nada gravado", async () => {
  const env = makeEnv();
  for (const [body, code] of [
    [{ eventos: [{ evento: "compra", valor: 10 }] }, "uso_invalido"],
    [{ eventos: [{ evento: "tela_vista", tela: "treino", pesoKg: 80 }] }, "uso_invalido"],
    [{ eventos: [{ evento: "acao", botao: "registrar_dor" }] }, "uso_invalido"],
    [{ eventos: [{ evento: "acao", botao: "registrar_comida" }] }, "uso_invalido"],
    [{ eventos: [...QUINZE(), { evento: "acao", botao: "iniciar_treino" }] }, "uso_invalido"],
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
  assert.deepEqual([tab(env, "uso_marca_dia"), detalhado(env)], [[], []]);
});

test("custo: 1 lote por minuto por conta (429), fora da cota diária da pessoa, peso real na cota global; não sobe a versão; sem cookie novo", async (t) => {
  relogioParado(t);
  const env = makeEnv();
  const v0 = (await as(env, "ana", "GET", "/api/version")).data.version;
  const esc = () => env.DB.raw.prepare("SELECT COALESCE(SUM(escritas), 0) AS n FROM uso_dia WHERE dia = ?").get(diaUtc(Date.now())).n;
  const e0 = esc();
  const r = await enviar(env, "ana", { eventos: QUINZE() });
  assert.equal(r.status, 202); assert.equal(r.headers.get("set-cookie"), null, "nenhum cookie novo");
  assert.equal(esc() - e0, 5, "15 linhas de marca pesam 5 escritas (não 1)");
  const r2 = await enviar(env, "ana");
  assert.equal(r2.status, 429); assert.ok(Number(r2.headers.get("retry-after")) >= 1);
  assert.equal((await enviar(env, "bia")).status, 202, "o limite é por conta");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM rate_limit WHERE bucket = 'dia'").get().n, 0, "não gasta a cota diária de escritas da pessoa");
  assert.equal((await as(env, "ana", "GET", "/api/version")).data.version, v0, "nada para o app recarregar");
});

test("conta abusiva (lote cheio, com detalhado, sem respeitar o minuto): a cota global chega ao aviso antes de 100 mil linhas escritas", async () => {
  const env = makeEnv({ catalogoConsent: LIGADO });
  assert.equal((await aceitar(env, "ana")).status, 200);
  const lote = { eventos: QUINZE(1) };
  const mudancas = () => env.DB.raw.prepare("SELECT total_changes() AS n").get().n as number;
  let linhas = 0, n = 0;
  while ((await usoGlobal(env)).nivel === "ok") {
    const a = mudancas(); novoMinuto(env); const b = mudancas(); // a limpeza do limite é do teste: não conta
    assert.equal((await enviar(env, "ana", lote)).status, 202);
    linhas += mudancas() - b; n++;
    assert.ok(a <= b && n < 5000, "não chegou ao aviso");
  }
  // pior caso do D1: cada linha mudada também escreve até 2 índices
  assert.ok(linhas * 3 < 100_000, `aviso depois de ${linhas} linhas (×3 = ${linhas * 3})`);
  assert.equal((await (novoMinuto(env), enviar(env, "ana", lote))).data.gravado, false, "no aviso, a medição para de gravar");
});

test("cota grátis perto do fim: o lote é aceito e descartado (a medição nunca disputa com o app)", async () => {
  const env = makeEnv();
  env.DB.raw.prepare("INSERT INTO uso_dia (dia, escritas) VALUES (?, ?)").run(diaUtc(Date.now()), ESCRITAS_TRAVA);
  const r = await enviar(env, "ana");
  assert.equal(r.status, 202); assert.equal(r.data.gravado, false);
  assert.deepEqual(tab(env, "uso_marca_dia"), []);
});

test("nível B hoje (item desligado): nem com aceite gravado à força o servidor grava detalhe", async () => {
  const env = makeEnv();
  const uid = await uidDe(env, "ana");
  assert.equal((await aceitar(env, "ana")).status, 400, "o item não está em vigor: o aceite é recusado");
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) VALUES (?, 'medicao_detalhada', ?, 1, 'aceito', 'privacidade')").run(uid, V);
  assert.equal((await enviar(env, "ana")).data.detalhado, false);
  assert.deepEqual(detalhado(env), []);
});

test("nível B com opt-in: pseudônimo (HMAC, sem o id), só tela vista; revogar apaga só os detalhes da conta; apagar a conta também", async () => {
  const env = makeEnv({ catalogoConsent: LIGADO });
  const [ana, bia] = [await uidDe(env, "ana"), await uidDe(env, "bia")];
  assert.equal((await enviar(env, "caio")).data.detalhado, false, "quem não aceitou não entra no detalhado");
  assert.equal((await aceitar(env, "ana")).status, 200); assert.equal((await aceitar(env, "bia")).status, 200);
  assert.equal((await enviar(env, "ana")).data.detalhado, true); assert.equal((await enviar(env, "bia")).data.detalhado, true);
  const pa = await pseudonimoDe(saltDe(env, false)!, ana), pb = await pseudonimoDe(saltDe(env, false)!, bia);
  const linhas = detalhado(env);
  assert.deepEqual(linhas.filter((l) => l.pseudonimo === pa).map((l) => [l.tela, l.contagem, l.segundos]), [["semana", 1, 5], ["treino", 1, 30]]);
  assert.equal(linhas.length, 4, "só tela vista: o botão não vai para o detalhado");
  assert.ok(!JSON.stringify(linhas).includes(ana) && !JSON.stringify(linhas).includes(bia), "o id puro nunca é gravado");
  assert.match(pa, /^[0-9a-f]{64}$/); assert.notEqual(pa, pb);
  assert.equal((await revogar(env, "ana")).status, 200);
  assert.deepEqual([...new Set(detalhado(env).map((l) => l.pseudonimo))], [pb]);
  novoMinuto(env);
  assert.equal((await enviar(env, "ana")).data.detalhado, false);
  assert.deepEqual([...new Set(detalhado(env).map((l) => l.pseudonimo))], [pb]);
  assert.equal((await as(env, "bia", "DELETE", "/api/account", { confirm: "APAGAR" })).status, 200);
  await executarPedidos(env); // #616 quem apaga é o executor (#618), depois da carência
  assert.deepEqual(detalhado(env), []);
});

test("troca do ANALYTICS_SALT apaga todo o detalhado (no próximo lote ou no cron); o novo salt passa a valer", async () => {
  const env = makeEnv({ catalogoConsent: LIGADO });
  for (const u of ["ana", "bia"]) assert.equal((await aceitar(env, u)).status, 200);
  await enviar(env, "ana");
  assert.equal(detalhado(env).length, 2);
  env.ANALYTICS_SALT = "s".repeat(43); // trocou
  await enviar(env, "bia");
  const pb = await pseudonimoDe("s".repeat(43), await uidDe(env, "bia"));
  assert.deepEqual([...new Set(detalhado(env).map((l) => l.pseudonimo))], [pb], "o da Ana (salt velho) sumiu; o da Bia já é do salt novo");
  env.ANALYTICS_SALT = "t".repeat(43); // trocou de novo, sem lote: o cron apaga
  await rodarUso(env, Date.now());
  assert.deepEqual(detalhado(env), []);
  assert.deepEqual(tab(env, "uso_config").map((c) => c.chave).sort(), ["fechado_ate", "salt_detalhado"], "só a impressão do salt (nunca o salt) e o último dia fechado");
  assert.ok(!JSON.stringify(tab(env, "uso_config")).includes("tttt"));
});

test("salt: produção sem ANALYTICS_SALT (ou com valor de dev) = detalhado desligado (falha fechada); o agregado segue", async () => {
  assert.equal(saltDe({} as any, true), null);
  assert.equal(saltDe({ ANALYTICS_SALT: "dev-nao-usar-salt" } as any, true), null);
  assert.equal(saltDe({ ANALYTICS_SALT: "x".repeat(43) } as any, true), "x".repeat(43));
  assert.equal(saltDe({} as any, false), "ciclo-uso-dev", "local e teste usam um fixo");
  assert.notEqual(await pseudonimoDe("a".repeat(43), "u1"), await pseudonimoDe("b".repeat(43), "u1"), "salt diferente, pseudônimo diferente");
});

test("cron: detalhado com mais de 90 dias some; pessoas ativas do dia = só o número, e só com 5 pessoas ou mais", async () => {
  const env = makeEnv();
  for (const u of ["ana", "bia", "caio", "davi", "eva"]) await uidDe(env, u);
  aceitarTodos(env); // #633 só conta quem tem o aceite vigente, e a partir da publicação (2026-12-20)
  const agora = Date.parse("2026-12-22T15:00:00Z");
  const ativas = (iso: string) => env.DB.raw.prepare("UPDATE user SET last_seen_at = ?").run(Date.parse(iso));
  const p = "a".repeat(64);
  for (const dia of ["2026-09-23", "2026-09-24", "2026-12-22"]) env.DB.raw.prepare("INSERT INTO uso_detalhado VALUES (?, ?, 'treino', 1, 0)").run(p, dia);
  // 4 pessoas no dia: abaixo do piso, nada é gravado
  ativas("2026-12-22T12:00:00Z");
  env.DB.raw.prepare("UPDATE user SET last_seen_at = 1 WHERE id = (SELECT id FROM user ORDER BY id LIMIT 1)").run();
  await rodarUso(env, agora);
  assert.deepEqual(detalhado(env).map((l) => l.dia), ["2026-09-24", "2026-12-22"], "90 dias: hoje e os 89 anteriores");
  const ativos = () => env.DB.raw.prepare("SELECT dia, chave, pessoas FROM uso_agregado WHERE evento = 'pessoas_ativas' ORDER BY dia").all().map((a: any) => [a.dia, a.chave, a.pessoas]);
  assert.deepEqual(ativos(), [], "4 pessoas: menos de 5, não grava");
  ativas("2026-12-22T12:00:00Z");
  await rodarUso(env, agora);
  assert.deepEqual(ativos(), [["2026-12-22", "total", 5]]);
  ativas("2026-12-23T12:00:00Z");
  await rodarUso(env, Date.parse("2026-12-23T15:00:00Z"));
  assert.equal(ativos().find((a: any) => a[0] === "2026-12-22")[2], 5, "a contagem de um dia não cai quando a pessoa volta no dia seguinte");
});
