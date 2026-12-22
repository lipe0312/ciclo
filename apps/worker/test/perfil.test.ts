// Perfil: salvar pelo MCP (parcial, validado, só da conta do token) e flag "treino desatualizado".
import { test } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT, EXERCISE_BY_ID } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";

const D = "2026-11-05", ALL = EQUIPMENT.map((e) => e.id);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function token(env: any, user: string) { return (await call(env, "POST", "/api/account/tokens", { user, body: { label: "t" } })).data.token as string; }
const profileOf = (env: any, user: string) => JSON.parse(env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = (SELECT id FROM user WHERE email = ?1)").get(`${user}@dev.localhost`).data);
const historyN = (env: any, user: string) => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM profile_history WHERE user_id = (SELECT id FROM user WHERE email = ?1)").get(`${user}@dev.localhost`).n;

test("ciclo_salvar_perfil: salva parcial, valida, mescla e marca 'preenchido pelo Claude'", async () => {
  const env = makeEnv();
  const t = await token(env, "ana");
  const r = await mcp(env, t, "ciclo_salvar_perfil", { perfil: { subPriorities: ["ombro_lat", "biceps", "triceps_longa"], minutes: 45, weekStart: "dom", goal: { id: "forca", statement: "Ficar mais forte" } }, concluirPrimeirosPassos: true });
  assert.ok(!r.data.result.isError, r.text);
  const out = JSON.parse(r.data.result.content[0].text);
  assert.equal(out.salvo, true); assert.equal(out.contexto.versao, 1); assert.match(out.contexto.texto, /Ombro lateral › Bíceps › Tríceps · cabeça longa/); assert.equal(out.contexto.prioridades, undefined);
  const p = profileOf(env, "ana");
  assert.equal(p.minutes, 45); assert.equal(p.weekStart, "dom"); assert.deepEqual(p.priorities, ["ombro", "biceps", "triceps"]);
  assert.deepEqual(p.meta, { filledBy: "claude", confirmed: false });
  assert.equal(p.goal.horizonWeeks, 12, "o resto do objetivo fica");
  assert.equal((await call(env, "GET", "/api/account", { user: "ana" })).data.onboarding, "concluido");
  // segunda chamada parcial mescla e versiona
  const r2 = await mcp(env, t, "ciclo_salvar_perfil", { perfil: { daysTarget: 3, prefs: { biceps: "cabo" } } });
  assert.equal(JSON.parse(r2.data.result.content[0].text).contexto.versao, 2);
  const p2 = profileOf(env, "ana");
  assert.equal(p2.minutes, 45); assert.equal(p2.daysTarget, 3); assert.equal(p2.prefs.biceps, "cabo"); assert.equal(historyN(env, "ana"), 2);
  // aparece no estado do app
  assert.equal((await call(env, "GET", "/api/state?date=" + D, { user: "ana" })).data.profile.meta.filledBy, "claude");
});

test("ciclo_salvar_perfil: entrada inválida é recusada e nada é gravado", async () => {
  const env = makeEnv();
  const t = await token(env, "ana");
  await mcp(env, t, "ciclo_salvar_perfil", { perfil: { minutes: 50 } });
  const before = JSON.stringify(profileOf(env, "ana")), n = historyN(env, "ana");
  const bad: Record<string, unknown>[] = [
    { subPriorities: ["ombro_lat", "biceps", "triceps_longa", "peito_sup", "dorsal", "quad"] }, { subPriorities: ["ombro_inventado"] }, { priorities: ["a", "b", "c", "d"] },
    { age: 91 }, { weekStart: "segunda" }, { minutes: "60" }, { avoid: ["Exercicio_Inventado"] }, { foo: 1 }, { prefs: { ombro: "foguete" } },
  ];
  for (const perfil of bad) {
    const r = await mcp(env, t, "ciclo_salvar_perfil", { perfil });
    assert.equal(r.status, 200); assert.equal(r.data.result.isError, true, JSON.stringify(perfil));
  }
  for (const args of [{}, { perfil: null }, { perfil: [] }, { perfil: "x" }]) assert.equal((await mcp(env, t, "ciclo_salvar_perfil", args)).data.result.isError, true, JSON.stringify(args));
  assert.equal(JSON.stringify(profileOf(env, "ana")), before); assert.equal(historyN(env, "ana"), n);
  // o mesmo vale para o app (PUT /api/profile)
  assert.equal((await call(env, "PUT", "/api/profile", { user: "ana", body: { data: { priorities: ["ombro", "biceps", "triceps", "peito", "costas", "quad"] } } })).status, 400);
  assert.equal((await call(env, "PUT", "/api/profile", { user: "ana", body: { data: { subPriorities: ["x"] } } })).status, 400);
  assert.equal(JSON.stringify(profileOf(env, "ana")), before);
});

test("ciclo_salvar_perfil: respeita o usuário do token (não lê nem grava na conta de outra pessoa)", async () => {
  const env = makeEnv();
  const tb = await token(env, "bia"), ta = await token(env, "ana");
  await mcp(env, tb, "ciclo_salvar_perfil", { perfil: { goal: { statement: "MARCA_B objetivo" }, avoid: ["Pullups"], daysTarget: 6, minutes: 90 } });
  const bBefore = JSON.stringify(profileOf(env, "bia")), bN = historyN(env, "bia");
  const bUid = env.DB.raw.prepare("SELECT id FROM user WHERE email = 'bia@dev.localhost'").get().id;
  // ana é conta nova: o patch dela NÃO pode herdar nada da bia (sem filtro por user_id, herdaria)
  // #81 o schema recusa campo desconhecido: mandar o user_id da B nem chega ao handler (e nada muda)
  const intruso = await mcp(env, ta, "ciclo_salvar_perfil", { perfil: { minutes: 45 }, userId: bUid, user_id: bUid });
  assert.equal(intruso.data.result.isError, true); assert.match(intruso.text, /user_id: campo desconhecido/);
  const r = await mcp(env, ta, "ciclo_salvar_perfil", { perfil: { minutes: 45 } });
  assert.ok(!r.data.result.isError, r.text);
  const a = profileOf(env, "ana");
  // #71: conta nova guarda só o que foi dito (nada de padrão por baixo, nem da outra conta)
  assert.deepEqual(a, { minutes: 45, meta: { filledBy: "claude", confirmed: false } }); assert.ok(!JSON.stringify(a).includes("MARCA_B"));
  assert.ok(!r.text.includes("MARCA_B") && !r.text.includes(bUid));
  assert.equal(JSON.stringify(profileOf(env, "bia")), bBefore, "perfil da B mudou"); assert.equal(historyN(env, "bia"), bN);
  assert.equal(historyN(env, "ana"), 1);
  // e a B continua dona do dela
  const rb = await mcp(env, tb, "ciclo_salvar_perfil", { perfil: { minutes: 75 } });
  assert.ok(!rb.data.result.isError);
  const b = profileOf(env, "bia"); assert.equal(b.minutes, 75); assert.deepEqual(b.avoid, ["Pullups"]); assert.equal(profileOf(env, "ana").minutes, 45);
});

test("treino desatualizado: mudar o perfil muda a impressão do treino salvo; o que não muda o treino não alarma", async () => {
  const env = makeEnv();
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  const full = (patch: Record<string, unknown> = {}) => ({ data: { ...profileOf(env, "ana"), ...patch } });
  await c("PUT", "/api/profile", { data: { priorities: ["ombro"], minutes: 60 } });
  await c("PUT", "/api/gyms/acad1", { name: "Academia", equipment: ALL });
  const plan = (await c("POST", "/api/plan-day", { date: D, daysLeft: 3 })).data.plan;
  await sleep(5);
  await c("PUT", `/api/day-plan/${D}`, { plan, gymId: "acad1", source: "claude" });
  const fp = async () => (await c("GET", `/api/state?date=${D}`)).data.dayPlan.profileFp as string;
  const { planFingerprint } = await import("@ciclo/core");
  const first = await fp();
  assert.equal(first, planFingerprint(profileOf(env, "ana")), "recém-gerado: impressão igual à do perfil atual");
  await sleep(5);
  await c("PUT", "/api/profile", full({ tone: "motivador", diet: { ...profileOf(env, "ana").diet, typical: "ovo" } }));
  assert.equal(planFingerprint(profileOf(env, "ana")), first, "tom e comida não desatualizam");
  assert.equal(await fp(), first);
  await sleep(5);
  await c("PUT", "/api/profile", full({ minutes: 45 }));
  assert.notEqual(planFingerprint(profileOf(env, "ana")), await fp(), "minutos mudaram: o treino salvo ficou para trás");
  // regenerar (#121: pela semana, a fonte única do treino do dia) alinha de novo
  await sleep(5);
  assert.equal((await c("POST", "/api/week/regenerate", { date: D, apply: true })).status, 200);
  assert.equal(planFingerprint(profileOf(env, "ana")), await fp());
  // outra conta não enxerga o treino nem a impressão
  assert.equal((await call(env, "GET", `/api/state?date=${D}`, { user: "bia" })).data.dayPlan, null);
});

test("treino desatualizado: a impressão vem só do perfil da própria conta (sem filtro por user_id, pegaria a da outra)", async () => {
  const env = makeEnv();
  const { planFingerprint } = await import("@ciclo/core");
  const a = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  const b = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "bia", body });
  await a("PUT", "/api/profile", { data: { priorities: ["ombro"], minutes: 60 } });
  await a("PUT", "/api/gyms/acad1", { name: "Academia", equipment: ALL });
  await sleep(5);
  await b("PUT", "/api/profile", { data: { priorities: ["peito"], minutes: 90, avoid: ["Pullups"] } });
  await sleep(5);
  const plan = (await a("POST", "/api/plan-day", { date: D, daysLeft: 3 })).data.plan;
  await a("PUT", `/api/day-plan/${D}`, { plan, gymId: "acad1", source: "claude" });
  const fp = (await a("GET", `/api/state?date=${D}`)).data.dayPlan.profileFp as string;
  assert.equal(fp, planFingerprint(profileOf(env, "ana")));
  assert.ok(!fp.includes("Pullups") && !fp.includes("peito"), "impressão da conta B vazou");
  // #79 a conta B (sem academia) tem o próprio treino de peso corporal: nunca o da A
  const db = (await b("GET", `/api/state?date=${D}`)).data.dayPlan;
  assert.ok(!db || (db.gym_id === null && db.profileFp !== fp), "o treino da conta A vazou para a B");
  if (db) {
    const idsB = (db.plan?.items ?? []).map((i: any) => i.exerciseId as string);
    assert.ok(idsB.every((id: string) => EXERCISE_BY_ID[id]?.eq.length === 0), `a conta B recebeu exercício com aparelho: ${idsB}`);
    assert.notDeepEqual(idsB, plan.items.map((i: any) => i.exerciseId), "a conta B recebeu os exercícios da A");
  }
});

test("perfil antigo no banco: o app e o Claude continuam conseguindo salvar", async () => {
  const env = makeEnv();
  const t = await token(env, "ana");
  await call(env, "GET", "/api/account", { user: "ana" });
  const uid = env.DB.raw.prepare("SELECT id FROM user WHERE email = 'ana@dev.localhost'").get().id;
  const old = { level: 2, priorities: ["peito", "costas"], minutes: 70, chaveAntiga: 1, goal: { statement: "Antigo", legado: 1 }, tiers: { Hoje: "haiku", Velha: "x" } };
  env.DB.raw.prepare("INSERT INTO profile (user_id, data, updated_at) VALUES (?1, ?2, 1)").run(uid, JSON.stringify(old));
  const st = (await call(env, "GET", `/api/state?date=${D}`, { user: "ana" })).data.profile;
  assert.deepEqual(st.subPriorities, ["peito_medio", "dorsal"]); assert.equal(st.chaveAntiga, undefined);
  assert.equal((await call(env, "PUT", "/api/profile", { user: "ana", body: { data: st } })).status, 200);
  const r = await mcp(env, t, "ciclo_salvar_perfil", { perfil: { minutes: 45 } });
  assert.ok(!r.data.result.isError, r.text);
  assert.equal(profileOf(env, "ana").minutes, 45); assert.equal(profileOf(env, "ana").chaveAntiga, undefined);
});

test("#93 PUT do perfil sem treinoAtual (outra tela, sync, cache) não apaga o treino atual salvo", async () => {
  const env = makeEnv();
  const TA = { divisoes: [{ nome: "A", grupos: ["peito"], exercicios: [{ id: "Incline_Dumbbell_Press" }, { id: "Butterfly" }, { nome: "Peck fictício", grupo: "peito" }] }, { nome: "B", grupos: ["costas"], exercicios: [{ id: "Wide-Grip_Lat_Pulldown" }] }] };
  assert.equal((await call(env, "PUT", "/api/profile", { user: "ana", body: { data: { level: 1, treinoAtual: TA } } })).status, 200);
  assert.deepEqual(profileOf(env, "ana").treinoAtual, TA);
  assert.equal((await call(env, "PUT", "/api/profile", { user: "ana", body: { data: { level: 2, minutes: 45 } } })).status, 200);
  const p = profileOf(env, "ana");
  assert.equal(p.minutes, 45); assert.deepEqual(p.treinoAtual, TA, "o PUT sem o campo mantém o treino");
  assert.equal((await call(env, "PUT", "/api/profile", { user: "ana", body: { data: { level: 2, treinoAtual: { divisoes: [] } } } })).status, 200);
  assert.deepEqual(profileOf(env, "ana").treinoAtual, { divisoes: [] }, "mandar o campo vale (estou começando)");
  assert.deepEqual((await call(env, "GET", "/api/state?date=" + D, { user: "bia" })).data.profile?.treinoAtual, undefined, "outra conta não vê");
});

test("#185 recarregar e editar a duração preserva IA, pedidos, guias e saúde, inclusive no PUT de uma tela antiga", async () => {
  const env = makeEnv();
  const salvar = async (user: string, method: string, data: unknown) => {
    const r = await call(env, method, "/api/profile", { user, body: { data } });
    assert.equal(r.status, 200);
  };
  const ler = async (user: string) => (await call(env, "GET", "/api/state?date=" + D, { user })).data.profile;
  const salvo = {
    ia: { usa: [{ provedor: "claude", acesso: ["assinatura"] }, { provedor: "gemini", acesso: ["gratis"] }], principal: "claude" },
    iaPedidos: { comida: { esforco: "baixo" } }, saude: ["red_s"],
    iaGuia: { claude_conector: { passos: [0, 1] } },
  };
  await salvar("ana", "PATCH", salvo);
  const { montarPerfilApp } = await import("@ciclo/core");
  await salvar("ana", "PUT", { ...montarPerfilApp(await ler("ana")), minutes: 45 });
  const conferir = async (minutes: number) => {
    const perfil = await ler("ana");
    assert.deepEqual({ ia: perfil.ia, iaPedidos: perfil.iaPedidos, iaGuia: perfil.iaGuia, saude: perfil.saude }, salvo);
    assert.equal(perfil.minutes, minutes);
  };
  await conferir(45);
  await salvar("ana", "PUT", { minutes: 50 });
  await conferir(50);
  await salvar("bia", "PUT", { minutes: 30 });
  assert.deepEqual(await ler("bia"), { minutes: 30 });
  assert.equal((await call(env, "PATCH", "/api/profile", { user: "ana", body: { data: { iaGuia: { claude_conector: { passos: [4] } } } } })).status, 400);
  await conferir(50);
  await salvar("ana", "PATCH", { iaGuia: { gemini_chave_gratis: { passos: [0] } } });
  assert.deepEqual((await ler("ana")).iaGuia, { ...salvo.iaGuia, gemini_chave_gratis: { passos: [0] } });
  await salvar("ana", "PUT", { ia: { usa: [], testarGratis: false }, iaPedidos: {}, iaGuia: {}, saude: [] });
  assert.deepEqual(await ler("ana"), { ia: { usa: [], principal: null, testarGratis: false }, iaPedidos: {}, iaGuia: {}, saude: [] });
});

test("#185 PUT sem opcionais e PATCH de guias distintos preservam a gravação concorrente da conta", async () => {
  const env = makeEnv();
  const salvar = async (method: string, data: unknown) => {
    const r = await call(env, method, "/api/profile", { user: "ana", body: { data } });
    assert.equal(r.status, 200, r.text);
  };
  // Entrega o outro PATCH após a leitura da base e antes da gravação desta requisição.
  const batch = env.DB.batch.bind(env.DB);
  let concorrente: (() => Promise<void>) | undefined;
  env.DB.batch = async (stmts: { sql: string }[]) => {
    if (concorrente && stmts.some(s => s.sql.includes("INTO profile_history"))) {
      const enviar = concorrente;
      concorrente = undefined;
      await enviar();
    }
    return batch(stmts);
  };

  const original = {
    ia: { usa: [{ provedor: "claude", acesso: ["assinatura"] }], principal: "claude" },
    iaGuia: { claude_conector: { passos: [0] } },
    saude: ["red_s"],
  };
  concorrente = () => salvar("PATCH", original);
  await salvar("PUT", { minutes: 45 });
  assert.deepEqual(profileOf(env, "ana"), { ...original, minutes: 45 }, "PUT que leu conta ainda sem perfil");

  const gemini = { gemini_chave_gratis: { passos: [0, 1] } };
  const claude = { claude_conector: { passos: [0, 1, 2] } };
  concorrente = () => salvar("PATCH", { iaGuia: gemini });
  await salvar("PATCH", { iaGuia: claude });
  assert.deepEqual(profileOf(env, "ana"), { ...original, minutes: 45, iaGuia: { ...claude, ...gemini } });
  assert.equal(historyN(env, "ana"), 4, "uma versão para cada pedido confirmado");

  let disputas = 0;
  const disputar = async () => {
    await salvar("PATCH", { minutes: 60 + ++disputas });
    concorrente = disputar;
  };
  concorrente = disputar;
  const conflito = await call(env, "PATCH", "/api/profile", { user: "ana", body: { data: { saude: [] } } });
  assert.equal(conflito.status, 409, "disputa contínua devolve erro recuperável");
  assert.deepEqual(profileOf(env, "ana").saude, original.saude);
  assert.equal(historyN(env, "ana"), 4 + disputas, "o pedido recusado não gera versão");
});

test("#185 a sessão confere a conta esperada antes de gravar o perfil", async () => {
  const env = makeEnv();
  const conta = async (user: string) => (await call(env, "GET", "/api/account", { user })).data.account;
  const ana = await conta("ana"), bia = await conta("bia");
  assert.ok(ana.id && bia.id && ana.id !== bia.id);
  const headers = { "X-Ciclo-Conta": ana.id };
  for (const method of ["PUT", "PATCH"]) {
    const body = { data: { saude: ["red_s"] } };
    assert.equal((await call(env, method, "/api/profile", { user: "bia", body, headers })).status, 409);
    assert.equal((await call(env, method, "/api/profile", { user: "bia", body: { ...body, contaEsperada: ana.id } })).status, 409,
      "a própria entrada da fila também protege o replay por cliente antigo");
    assert.equal((await call(env, method, "/api/profile", { user: "ana", body, headers })).status, 200);
  }
  assert.equal(historyN(env, "bia"), 0);
  assert.equal(historyN(env, "ana"), 2);
});
