// #199 Fonte única dos registros do dia, no Worker real (D1 em memória): a migration 0251 move as cópias antigas para a
// tabela dona (presença → attendance, cardio → cardio_log) sem apagar registro e com a regra do core para as divergências;
// depois, Diário, Hoje, Evolução e MCP mostram o mesmo número para o mesmo dia, e a outra conta nunca entra na conta.
// Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARDIO_BY_ID, checkoutCardioEntry, presencaUnificada } from "@ciclo/core";
import { call, fakeD1, makeEnv, mcp } from "./fakes.ts";

const MIG = "0251_199_fonte_unica_dia.sql";
const D = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14"];

test("migration: presença e cardio antigos (duplicados e divergentes) vão para a tabela dona, por conta, sem apagar nem zerar nada", () => {
  const DB = fakeD1(MIG), db = DB.raw;
  for (const u of ["ana", "bia"]) db.prepare("INSERT INTO user (id, email, created_at) VALUES (?, ?, 1)").run(u, `${u}@example.invalid`);
  const co = db.prepare("INSERT INTO checkout (user_id, date, trained, cardio_json, water_ml, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const att = db.prepare("INSERT INTO attendance (user_id, date, status, reason, source, updated_at) VALUES (?, ?, ?, ?, ?, ?)");
  const ca = db.prepare("INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, created_at) VALUES (?, ?, ?, ?, ?, ?, 1)");
  // presença: [checkout.trained, updated_at] × [attendance status, source, updated_at]
  const casos: [string, number | null, number, [string, string, number] | null][] = [
    [D[0], 1, 5, null], // só no checkout, "sim": vira presença
    [D[1], 1, 9, ["folga", "app", 1]], // checkout mais novo (só a água mudou): a folga fica
    [D[2], 0, 9, ["fui", "fim", 1]], // treino gravado fica
    [D[3], 0, 9, ["fui", "app", 1]], // presença manual fica, mesmo com o checkout mais novo
    [D[4], 0, 5, null], // "não" sem presença: era o "Treinei" desfeito, não vira falta
    [D[5], null, 5, ["fui", "app", 1]], // checkout sem resposta
  ];
  const cardio: Record<string, string | null> = {
    [D[0]]: JSON.stringify({ type: "Rope_Jumping", minutes: 30, steps: 5000 }), // sem a linha ck: copia
    [D[1]]: JSON.stringify({ type: "Trail_Running_Walking", minutes: 40, intensity: "zona2" }), // diverge da ck: a ck vence
    [D[2]]: JSON.stringify({ steps: 8000 }),
    [D[3]]: JSON.stringify({ type: "x'; DROP TABLE cardio_log;--", minutes: 10 }), // tipo fora do catálogo: não copia
    [D[4]]: JSON.stringify({ type: "Rope_Jumping", minutes: 0 }), [D[5]]: null,
  };
  for (const [d, trained, up, a] of casos) {
    co.run("ana", d, trained, cardio[d], 2000, "app", up);
    if (a) att.run("ana", d, a[0], "motivo fictício", a[1], a[2]);
  }
  ca.run("ana", `ck-${D[1]}`, D[1], "Trail_Running_Walking", 35, "moderado");
  ca.run("ana", "treino-1", D[0], "Running_Treadmill", 25, "zona2");
  // a Bia tem o mesmo dia com outra resposta: nada dela pode virar presença ou cardio da Ana (e vice-versa)
  co.run("bia", D[3], 1, JSON.stringify({ type: "Rope_Jumping", minutes: 12 }), 7700, "resumo", 2);
  const antes = db.prepare("SELECT user_id, date, trained, cardio_json, water_ml, updated_at FROM checkout ORDER BY user_id, date").all().map((r) => ({ ...r }));
  db.exec(readFileSync(new URL(`../migrations/${MIG}`, import.meta.url), "utf8"));

  const presenca = db.prepare("SELECT status, reason, source, updated_at FROM attendance WHERE user_id = ? AND date = ?");
  for (const [d, trained, up, a] of casos) {
    const esperado = presencaUnificada(a && { status: a[0] as "fui", source: a[1], updatedAt: a[2] }, { trained: trained == null ? null : trained === 1, source: "app", updatedAt: up });
    const r = presenca.get("ana", d) as { status: string; reason: string | null; source: string; updated_at: number } | undefined;
    assert.deepEqual(r && { status: r.status, source: r.source, updatedAt: r.updated_at }, esperado ?? undefined, `ana ${d}`);
    if (a) assert.equal(r!.reason, "motivo fictício", "a presença existente fica inteira");
  }
  assert.deepEqual({ ...presenca.get("bia", D[3]) }, { status: "fui", reason: null, source: "resumo", updated_at: 2 });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM attendance WHERE user_id = 'bia'").get()!.n, 1);
  // as colunas legadas ficam como estavam (reversível; o deploy anterior continua lendo)
  assert.deepEqual(db.prepare("SELECT user_id, date, trained, cardio_json, water_ml, updated_at FROM checkout ORDER BY user_id, date").all().map((r) => ({ ...r })), antes);

  const linhas = db.prepare("SELECT user_id, id, date, type, minutes, intensity FROM cardio_log ORDER BY user_id, date, id").all().map((r) => ({ ...r }));
  assert.deepEqual(linhas, [
    { user_id: "ana", id: `ck-${D[0]}`, date: D[0], type: "Rope_Jumping", minutes: 30, intensity: "moderado" },
    { user_id: "ana", id: "treino-1", date: D[0], type: "Running_Treadmill", minutes: 25, intensity: "zona2" },
    { user_id: "ana", id: `ck-${D[1]}`, date: D[1], type: "Trail_Running_Walking", minutes: 35, intensity: "moderado" },
    { user_id: "bia", id: `ck-${D[3]}`, date: D[3], type: "Rope_Jumping", minutes: 12, intensity: "moderado" },
  ]);
  // a regra de cópia do cardio é a do core (checkoutCardioEntry): o que ela recusa a migration também recusa
  for (const d of [D[3], D[4]]) assert.equal(checkoutCardioEntry(d, JSON.parse(cardio[d]!)), null);
  const lista = /\$\.type' IN \(([^)]*)\)/.exec(readFileSync(new URL(`../migrations/${MIG}`, import.meta.url), "utf8"))![1];
  const tipos = [...lista.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(tipos.length >= 20 && tipos.every((t) => CARDIO_BY_ID[t]), `tipos da migration fora do catálogo: ${tipos.filter((t) => !CARDIO_BY_ID[t])}`);
  // UNIQUE: um cardio do checkout e uma presença por conta e dia
  assert.throws(() => ca.run("ana", `ck-${D[0]}-2`, D[0], "Rope_Jumping", 5, "moderado"), /UNIQUE/);
  assert.throws(() => att.run("ana", D[0], "fui", null, "app", 1), /UNIQUE|PRIMARY/);
  ca.run("ana", "treino-2", D[0], "Running_Treadmill", 10, "zona2"); // o do treino pode ser mais de um no dia
  db.close();
});

// ---------- o mesmo número em todo lugar ----------
const HOJE = "2026-11-12"; // quinta
const conta = async (env: ReturnType<typeof makeEnv>, user: string) => {
  const ok = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const token = (await ok("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await mcp(env, token, name, args);
    assert.ok(!r.data.result.isError, r.text);
    return JSON.parse(r.data.result.content[0].text);
  };
  return { ok, tool };
};

test("Diário, Hoje, Evolução e MCP: mesma presença, cardio, água, sono e comida no dia; a outra conta não entra (falha sem user_id)", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${HOJE}T15:00:00Z`));
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  await a.ok("PUT", `/api/checkout/${HOJE}`, { trained: true, cardio: { type: "Rope_Jumping", minutes: 20, steps: 7000 }, waterMl: 2500 });
  await a.ok("POST", "/api/cardio", { date: HOJE, type: "Running_Treadmill", minutes: 25, intensity: "zona2" });
  await a.ok("PUT", `/api/checkin/${HOJE}`, { sleepH: 8, energy: 2, soreness: 0, stress: 1, food: 0 });
  await a.ok("POST", "/api/food", { date: HOJE, text: "almoço fictício", kcal: 600, protein: 40, meal: "almoco" });
  // a Bia, no mesmo dia, com outra ordem de grandeza e outra resposta
  await b.ok("PUT", `/api/checkout/${HOJE}`, { trained: false, cardio: { type: "Rope_Jumping", minutes: 33 }, waterMl: 7700 });
  await b.ok("POST", "/api/cardio", { date: HOJE, type: "Running_Treadmill", minutes: 77, intensity: "zona2" });
  await b.ok("PUT", `/api/checkin/${HOJE}`, { sleepH: 5, energy: 1, soreness: 2, stress: 3, food: -1 });
  await b.ok("POST", "/api/food", { date: HOJE, text: "festa fictícia", kcal: 4321, protein: 10, meal: "almoco" });

  const ler = async () => {
    const resp = await a.ok("GET", `/api/diario?from=${HOJE}&to=${HOJE}`), dia = resp.checkouts[0], reg = resp.registrosDia.find((x: any) => x.date === HOJE);
    const home = (await a.ok("GET", `/api/home?date=${HOJE}`)).home;
    const evo = (await a.ok("GET", "/api/evolucao?de=2026-11&ate=2026-11")).evolucao;
    const estado = await a.tool("ciclo_estado", { date: HOJE });
    const diario = (await a.tool("ciclo_diario", { from: HOJE, to: HOJE })).checkouts[0];
    return { dia, reg, home, evo, estado, diario };
  };
  let { dia, reg, home, evo, estado, diario } = await ler();
  // presença: o Treinou? do Diário é a presença que Hoje, Evolução e MCP contam
  assert.equal(dia.trained, true);
  assert.equal(diario.trained, true);
  assert.deepEqual(evo.presenca, [{ date: HOJE, status: "fui" }]);
  assert.deepEqual(estado.presenca.map((p: any) => [p.date, p.status]), [[HOJE, "fui"]]);
  assert.equal(home.treino.semana.atual.dias, 1);
  // cardio do dia = total de cardio_log (o do checkout + o do treino): 45 no Diário, no recap, em Hoje, na Evolução e no MCP
  assert.equal(dia.cardioMinDia, 45); assert.equal(diario.cardioMinDia, 45); assert.equal(reg.cardioMin, 45);
  assert.equal(dia.cardio.type, "Rope_Jumping"); assert.equal(dia.cardio.steps, 7000); // o formulário do checkout (a linha ck-)
  assert.deepEqual(evo.cardio, [{ date: HOJE, minutes: 45 }]);
  assert.equal(home.treino.semana.atual.cardioMin, 45);
  assert.equal(home.series.cardio.at(-1), 45);
  assert.equal(estado.saude.cardioMin, 45);
  // água e sono
  assert.equal(dia.waterMl, 2500); assert.equal(diario.waterMl, 2500);
  assert.deepEqual(evo.agua, [{ date: HOJE, litros: 2.5 }]);
  assert.equal(home.medias.find((m: any) => m.id === "agua").media, 2.5);
  assert.match(estado.saude.texto, /água 2500 ml\/dia/);
  assert.deepEqual(evo.sono, [{ date: HOJE, horas: 8 }]);
  assert.equal(home.medias.find((m: any) => m.id === "sono").media, 8);
  assert.equal(estado.saude.sonoMedio, 8);
  // comida: o total do dia
  assert.equal(home.comida.hoje.kcal, 600);
  assert.equal(evo.refeicoes.filter((x: any) => x.date === HOJE).reduce((s: number, x: any) => s + x.kcal, 0), 600);

  // apagar o cardio do checkout da lista de cardio: some do Diário e de todos os totais de uma vez
  await a.ok("DELETE", `/api/cardio/ck-${HOJE}`);
  ({ dia, home, evo, estado } = await ler());
  assert.deepEqual(dia.cardio, { steps: 7000 });
  assert.equal(dia.cardioMinDia, 25);
  assert.deepEqual(evo.cardio, [{ date: HOJE, minutes: 25 }]);
  assert.equal(home.treino.semana.atual.cardioMin, 25);
  assert.equal(estado.saude.cardioMin, 25);

  // "Treinei"/"Não treinei" da Semana e o Treinou? do Diário são a mesma resposta
  await a.ok("PUT", `/api/checkout/${HOJE}`, { trained: false, waterMl: 2500 });
  ({ dia, evo, estado } = await ler());
  assert.equal(dia.trained, false);
  assert.deepEqual(evo.presenca, [{ date: HOJE, status: "nao_fui" }]);
  assert.deepEqual(estado.faltas.faltas.map((f: any) => f.date), [HOJE]);

  // a resposta da Ana parte da presença DELA: a folga da Bia num dia vazio da Ana não muda nada
  const QUA = "2026-11-11";
  await b.ok("PUT", `/api/attendance/${QUA}`, { status: "folga" });
  await a.ok("PUT", `/api/checkout/${QUA}`, { trained: false });
  await a.ok("POST", "/api/diario/resumo", { dias: [{ date: "2026-11-10", trained: true }] });
  const semana = (await a.ok("GET", "/api/evolucao?de=2026-11&ate=2026-11")).evolucao.presenca.map((p: any) => [p.date, p.status]).sort();
  assert.deepEqual(semana, [["2026-11-10", "fui"], [QUA, "nao_fui"], [HOJE, "nao_fui"]]);

  // a Bia vê só os dela
  const bd = (await b.ok("GET", `/api/diario?from=${HOJE}&to=${HOJE}`)).checkouts[0];
  assert.equal(bd.trained, false);
  assert.equal(bd.cardio.minutes, 33);
  assert.equal((await b.tool("ciclo_estado", { date: HOJE })).saude.cardioMin, 110);
});

test("presença: treino gravado vence o 'não' e o desfazer (também na corrida), com aviso; sem checkout e com sessão aparece no Diário", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${HOJE}T15:00:00Z`));
  const env = makeEnv(), a = await conta(env, "ana"), db = (env as any).DB.raw;
  const uid = db.prepare("SELECT id FROM user WHERE email LIKE 'ana%'").get().id as string;
  const pres = (d: string) => ({ ...db.prepare("SELECT status, source FROM attendance WHERE user_id = ? AND date = ?").get(uid, d) });
  const reg = async (d: string) => (await a.ok("GET", `/api/diario?from=${d}&to=${d}`)).registrosDia.find((x: any) => x.date === d) ?? null;
  const [SEG, TER, QUA] = ["2026-11-09", "2026-11-10", "2026-11-11"];
  // treino terminado no app: o "não" do Diário e o checkout sem resposta não mexem, e a resposta avisa
  db.prepare("INSERT INTO attendance (user_id, date, status, source, updated_at) VALUES (?, ?, 'fui', 'fim', 1)").run(uid, SEG);
  const r1 = await a.ok("PUT", `/api/checkout/${SEG}`, { trained: false, motivoFalta: "fictício" });
  assert.deepEqual([r1.presencaMantida, typeof r1.aviso], [[SEG], "string"]);
  const r2 = await a.ok("PUT", `/api/checkout/${SEG}`, { trained: null });
  assert.deepEqual(r2.presencaMantida, [SEG]);
  assert.deepEqual(pres(SEG), { status: "fui", source: "fim" });
  // corrida: a leitura viu o dia vazio, o app terminou o treino antes do lote; o SQL não troca fui/fim por "não"
  const { responderTreinou, conferirPresenca } = await import("../src/registros-dia.ts");
  const velho = responderTreinou(env as any, uid, TER, undefined, false, "claude", 2);
  db.prepare("INSERT INTO attendance (user_id, date, status, source, updated_at) VALUES (?, ?, 'fui', 'fim', 1)").run(uid, TER);
  await (env as any).DB.batch(velho.st);
  assert.deepEqual(pres(TER), { status: "fui", source: "fim" });
  assert.deepEqual(await conferirPresenca(env as any, uid, [velho.quer]), [TER]);
  // presença manual: o checkout sem resposta desfaz; sem aviso
  await a.ok("PUT", `/api/attendance/${QUA}`, { status: "fui" });
  assert.equal((await reg(QUA)).treinou, true, "fui sem checkout aparece no Diário");
  const r3 = await a.ok("PUT", `/api/checkout/${QUA}`, { trained: null, waterMl: 2000 });
  assert.equal(r3.presencaMantida, undefined);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM attendance WHERE user_id = ? AND date = ?").get(uid, QUA).n, 0);
  // sessão registrada num dia marcado "não fui": o Diário diz "treinou", como Hoje e Evolução
  await a.ok("PUT", `/api/attendance/${HOJE}`, { status: "nao_fui" });
  await a.ok("POST", "/api/sessions", { id: "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c99", date: HOJE, plan: { name: "t", items: [] } });
  await a.ok("PUT", `/api/checkout/${HOJE}`, { waterMl: 1500 });
  const d = await a.ok("GET", `/api/diario?from=${HOJE}&to=${HOJE}`);
  assert.equal(d.checkouts[0].trained, true);
  assert.equal((await a.ok("GET", `/api/home?date=${HOJE}`)).home.treino.semana.atual.dias >= 1, true);
  assert.deepEqual((await a.tool("ciclo_estado", { date: HOJE })).faltas.faltas.map((f: any) => f.date), [], "dia com sessão não é falta");
});

test("recap: cardio sem passos preserva os passos já registrados", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${HOJE}T15:00:00Z`));
  const env = makeEnv(), a = await conta(env, "ana"), QUA = "2026-11-11";
  await a.ok("PUT", `/api/checkout/${QUA}`, { cardio: { steps: 7000 }, waterMl: 2000 });
  await a.ok("POST", "/api/diario/recap", { from: QUA, to: QUA, dias: [{ date: QUA, cardio: { type: "Rope_Jumping", minutes: 15 } }] });
  const co = (await a.ok("GET", `/api/diario?from=${QUA}&to=${QUA}`)).checkouts[0];
  assert.deepEqual(co.cardio, { type: "Rope_Jumping", minutes: 15, intensity: "moderado", steps: 7000 });
  assert.equal(co.waterMl, 2000);
});

test("cardio de 12 meses com muitas linhas por dia: a Evolução não corta os dias mais recentes", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${HOJE}T15:00:00Z`));
  const env = makeEnv(), a = await conta(env, "ana"), db = (env as any).DB.raw;
  await a.ok("PUT", `/api/checkin/${HOJE}`, { sleepH: 7, energy: 2, soreness: 0, stress: 1, food: 0 });
  const uid = db.prepare("SELECT id FROM user WHERE email LIKE 'ana%'").get().id as string;
  const ins = db.prepare("INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, created_at) VALUES (?, ?, ?, 'Running_Treadmill', 10, 'zona2', 1)");
  for (let i = 0; i < 365; i++) {
    const d = new Date(Date.parse(`${HOJE}T12:00:00Z`) - i * 864e5).toISOString().slice(0, 10);
    for (let k = 0; k < 10; k++) ins.run(uid, `c-${i}-${k}`, d);
  }
  const evo = (await a.ok("GET", "/api/evolucao?de=2025-12&ate=2026-11")).evolucao;
  assert.deepEqual(evo.cardio.at(-1), { date: HOJE, minutes: 100 });
  assert.equal(evo.cardio.length, 347); // 2025-12-01 .. 2026-11-12
});
