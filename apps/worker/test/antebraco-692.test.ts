// #692 (ADR-0024) Antebraço é músculo próprio, sem volume planejado. A mesma conta com e sem punho/caminhada, pelo app e pelo MCP:
// o bíceps do resto da semana e da semana seguinte não muda, e a série fica gravada como `antebraco`. Worker real, dados fictícios.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT, sanitizarEspelho } from "@ciclo/core";
import { evolucao, janelaEvolucao } from "@ciclo/core/evolucao";
import { call, makeEnv, mcp } from "./fakes.ts";

const SEG = "2026-11-16", TER = "2026-11-17", QUA = "2026-11-18", QUI = "2026-11-19", SEG2 = "2026-11-23";
const PUNHO = "Palms-Up_Barbell_Wrist_Curl_Over_A_Bench", CAMINHADA = "Farmers_Walk", SUPINO = "Barbell_Bench_Press_-_Medium_Grip";
const PERFIL = {
  level: 2, priorities: ["biceps"], subPriorities: ["antebraco"], minutes: 60, daysTarget: 4, daysUsual: ["seg", "ter", "qui", "sex"], prefs: {}, pinned: {}, avoid: [],
  goal: { id: "massa_geral", statement: "objetivo fictício" }, meta: { confirmed: true },
};
type Serie = [string, number, Record<string, unknown>];
const SID = (n: number) => `0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c${String(n).padStart(2, "0")}`;

async function conta(t: TestContext) {
  let agora = Date.parse(`${SEG}T08:00:00Z`);
  t.mock.method(Date, "now", () => agora);
  const env = makeEnv();
  const c = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user: "ana", body }); assert.ok(r.status < 300, `${m} ${p}: ${r.text}`); return r.data; };
  await c("PUT", "/api/profile", { data: PERFIL });
  await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: EQUIPMENT.map((e) => e.id) });
  const token = (await c("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const hora = (data: string, h = "15") => { agora = Date.parse(`${data}T${h}:00:00Z`); };
  const abrir = async (data: string, n: number, series: Serie[], grupo = "sup") => {
    hora(data);
    await c("POST", "/api/sessions", { id: SID(n), date: data, plan: { name: "Treino", groups: [grupo], items: [] }, startedAt: agora });
    // o app de versão antiga manda "biceps": quem decide o músculo é o catálogo do servidor
    for (const [exerciseId, k, serie] of series) for (let setNo = 1; setNo <= k; setNo++) await c("POST", `/api/sessions/${SID(n)}/sets`, { exerciseId, setNo, muscle: "biceps", ...serie });
  };
  const fechar = (n: number, minutos = 0) => { agora += minutos * 60e3; return c("POST", `/api/sessions/${SID(n)}/finish`, { feedback: {} }); };
  const tool = async (nome: string, args: Record<string, unknown>) => {
    const r = await mcp(env, token, nome, args);
    assert.ok(!r.data.result?.isError, r.text);
    return JSON.parse(r.data.result.content[0].text);
  };
  const gravadas = () => env.DB.raw.prepare("SELECT exercise_id, muscle, COUNT(*) AS n FROM set_log GROUP BY exercise_id, muscle ORDER BY exercise_id").all().map((r: any) => [r.exercise_id, r.muscle, r.n]);
  const semana = async (d: string) => (await c("GET", `/api/week?date=${d}`)).week;
  return { env, c, hora, abrir, fechar, tool, gravadas, semana };
}
const treinos = (w: any, depois: string) => w.days.filter((d: any) => d.date > depois).map((d: any) => [d.date, d.kind, d.plan?.items.map((i: any) => [i.exerciseId, i.sets])]);
const biceps = (w: any, depois: string) => w.days.filter((d: any) => d.date > depois).reduce((a: number, d: any) => a + (d.plan?.perMuscle?.biceps ?? 0), 0);
const supino = (n = 4): Serie => [SUPINO, n, { kg: 40, reps: 8 }];
const punho = (n: number): Serie => [PUNHO, n, { kg: 10, reps: 15 }];

/** Segunda e terça treinadas; `via` = por onde entram 8 séries de punho e 3 caminhadas a mais. */
async function historia(t: TestContext, via: "nada" | "app" | "mcp") {
  const k = await conta(t);
  await k.semana(SEG);
  await k.abrir(SEG, 1, [supino(), ...(via === "app" ? [punho(8)] : [])]); await k.fechar(1);
  if (via === "mcp") await k.tool("ciclo_treino_registrar", { date: SEG, exercicioId: PUNHO, series: Array.from({ length: 8 }, () => ({ kg: 10, reps: 15 })) });
  await k.abrir(TER, 2, [supino(), ...(via === "app" ? [[CAMINHADA, 3, { segundos: 30 }] as Serie] : [])]); await k.fechar(2);
  if (via === "mcp") await k.tool("ciclo_treino_registrar", { date: TER, exercicioId: CAMINHADA, series: Array.from({ length: 3 }, () => ({ segundos: 30 })) });
  k.hora(QUA);
  const week = await k.semana(QUA), hoje = await k.c("POST", "/api/plan-day", { date: QUA, daysLeft: 2 });
  const estado = await k.tool("ciclo_estado", { date: QUA }), revisao = await k.tool("ciclo_contexto", { pedido: "revisao", date: QUA });
  const home = (await k.c("GET", `/api/home?date=${QUA}`)).home.series;
  k.hora(SEG2);
  return { ...k, week, hoje, estado, revisao, home, seguinte: await k.semana(SEG2) };
}

for (const via of ["app", "mcp"] as const) test(`punho e caminhada pelo ${via}: bíceps igual no resto da semana e na semana seguinte; série gravada como antebraço`, async (t) => {
  const sem = await historia(t, "nada"), com = await historia(t, via);
  assert.deepEqual(com.gravadas(), [[SUPINO, "peito", 8], [CAMINHADA, "antebraco", 3], [PUNHO, "antebraco", 8]].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  assert.ok(biceps(sem.week, QUA) > 0, "ainda há bíceps a fazer na semana");
  assert.deepEqual(treinos(com.week, QUA), treinos(sem.week, QUA));
  assert.deepEqual(com.week.meta, sem.week.meta, "meta da semana");
  assert.deepEqual(com.hoje.plan.items, sem.hoje.plan.items, "treino gerado hoje");
  assert.equal(com.hoje.input.done.biceps, undefined);
  assert.equal(com.hoje.input.done.antebraco, 11);
  assert.deepEqual(treinos(com.seguinte, ""), treinos(sem.seguinte, ""), "semana seguinte");
  assert.deepEqual(com.seguinte.targets, sem.seguinte.targets, "alvos da semana seguinte");
  // quem treinou vê; quem não treinou nem lê a palavra no volume
  assert.ok(com.estado.semana?.volume?.antebraco ?? com.estado.volume?.antebraco, "ciclo_estado mostra o antebraço");
  assert.ok(!("antebraco" in (sem.estado.semana?.volume ?? sem.estado.volume)), "sem série, sem linha");
  assert.equal(com.revisao.volume.antebraco, "feito 11 · sem alvo · 2×");
  assert.equal(sem.revisao.volume.antebraco, undefined);
  assert.deepEqual(com.home.freq2, sem.home.freq2, "o 2× da tela Hoje é só dos músculos do plano");
});

test("folga só com punho: dia feito, a semana guardada não é refeita e a de depois não muda", async (t) => {
  const roda = async (comPunho: boolean) => {
    const k = await conta(t);
    const w0 = await k.semana(SEG);
    assert.equal(w0.days.find((d: any) => d.date === QUA).kind, "folga");
    await k.abrir(SEG, 1, [supino()]); await k.fechar(1);
    await k.abrir(TER, 2, [["Leg_Press", 4, { kg: 100, reps: 10 }]], "inf"); await k.fechar(2);
    k.hora(QUA); await k.semana(QUA);
    if (comPunho) { await k.abrir(QUA, 3, [punho(6)]); await k.fechar(3); }
    const versoes = () => k.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM week_plan").get().n;
    k.hora(QUI, "08");
    const antes = versoes(), w = await k.semana(QUI), hoje = await k.c("POST", "/api/plan-day", { date: QUI, daysLeft: 2 });
    const depois = versoes(), estado = await k.c("GET", `/api/state?date=${QUI}`);
    k.hora(SEG2);
    return { w, hoje, novas: depois - antes, estado, seg2: await k.semana(SEG2) };
  };
  const sem = await roda(false), com = await roda(true), dia = com.w.days.find((d: any) => d.date === QUA);
  assert.deepEqual([dia.kind, dia.status], ["folga", "extra"], "aparece como feito");
  assert.deepEqual(treinos(com.w, QUA), treinos(sem.w, QUA));
  assert.equal(com.novas, sem.novas, "nenhuma versão a mais da semana por causa do punho");
  assert.equal(com.hoje.input.lastGroup, sem.hoje.input.lastGroup, "a sessão de punho não decide o grupo do dia seguinte");
  assert.equal(sem.hoje.input.lastGroup, "inf");
  assert.deepEqual(com.estado.week.sessions.map((s: any) => [s.date, s.foraDoPlano ?? false]), [[SEG, false], [TER, false], [QUA, true]], "o app recebe quais sessões pular");
  assert.deepEqual(com.hoje.plan.items, sem.hoje.plan.items);
  assert.deepEqual(treinos(com.seg2, ""), treinos(sem.seg2, ""), "semana seguinte");
});

test("só punho: com a sessão aberta o dia segue em andamento com as séries na Hoje; ao terminar, dia feito", async (t) => {
  const k = await conta(t);
  await k.semana(SEG);
  await k.abrir(SEG, 1, [punho(3)]);
  const w = await k.semana(SEG);
  assert.equal(w.days.find((d: any) => d.date === SEG).status, "hoje", "aberta: em andamento, como qualquer treino (#123)");
  const home = (await k.c("GET", `/api/home?date=${SEG}`)).home.series;
  assert.equal((home.volume.antebraco ?? home.volumeExtra.volume.antebraco).reduce((a: number, b: number) => a + b, 0), 3);
  await k.fechar(1, 20);
  assert.equal((await k.semana(SEG)).days.find((d: any) => d.date === SEG).status, "feito");
  assert.equal((await k.c("GET", "/api/sessions")).sessions[0].sets, 3);
});

test("histórico, evolução de carga e revisão pelo MCP mostram o punho; o espelho não perde as séries", async (t) => {
  const k = await conta(t);
  await k.abrir(SEG, 1, [[PUNHO, 3, { kg: 10, reps: 12 }]]); await k.fechar(1, 20);
  await k.abrir(SEG2, 2, [[PUNHO, 3, { kg: 12, reps: 12 }]]); await k.fechar(2, 20);
  const rev = await k.tool("ciclo_contexto", { pedido: "revisao", date: SEG2 });
  assert.match(String(rev.cargas), new RegExp(`${PUNHO}.*\\+20%`));
  assert.ok(String(rev.proximasCargas).includes(PUNHO), JSON.stringify(rev.proximasCargas));
  const raw = (await k.c("GET", "/api/evolucao?de=2026-11&ate=2026-11")).evolucao, j = janelaEvolucao("semana", SEG2, raw.primeiro);
  assert.ok(j.ok);
  const linha = evolucao(j.j, [raw], { hoje: SEG2, prioridades: ["biceps"], diasMeta: 4, objetivo: { bracoCm: 0, cinturaCm: 0, pesoKg: 0 }, metaProteina: 0, metaKcal: 0 }).musculos.linhas.find((l) => l.muscle === "antebraco");
  assert.equal(linha?.total, 3);
  assert.equal(linha?.e1rm[0]?.exerciseId, PUNHO, "curva da carga");
  const espelho = sanitizarEspelho((await call(k.env, "GET", "/api/account/export", { user: "ana" })).data);
  assert.ok(espelho.ok);
  assert.deepEqual(espelho.espelho.set_log.map((s: any) => s.muscle), Array(6).fill("antebraco"));
});

test("nenhuma escolha aceita antebraço como foco, prioridade ou adiantar; o que já estava salvo segue valendo", async (t) => {
  const k = await conta(t);
  assert.deepEqual((await k.c("GET", `/api/state?date=${SEG}`)).profile.subPriorities, ["antebraco"]);
  assert.equal((await call(k.env, "PATCH", "/api/profile", { user: "ana", body: { priorities: ["antebraco"] } })).status >= 400, true);
  assert.deepEqual((await k.c("POST", "/api/plan-day", { date: SEG, daysLeft: 3, focus: ["antebraco"] })).input.focus ?? [], []);
  const lista = (await k.tool("ciclo_catalogo", { muscle: "antebraco", limite: 60 })).itens as { id: string }[];
  assert.equal(lista.length, 4);
  assert.ok(!(await k.tool("ciclo_catalogo", { muscle: "biceps", limite: 60 })).itens.some((e: { id: string }) => lista.some((x) => x.id === e.id)), "saíram do bíceps");
});

// ---------- dia de treino só com punho, com a semana já salva ----------
type Conta = Awaited<ReturnType<typeof conta>>;
/** Conta com a semana salva na segunda; `passos` acontece nesse dia, relendo a semana quando quiser; devolve a semana vista na segunda e na terça. */
async function segunda(t: TestContext, passos: (k: Conta, plano: Serie[]) => Promise<unknown>) {
  const k = await conta(t);
  k.hora(SEG);
  const w0 = await k.semana(SEG), plano = w0.days[0].plan.items.map((i: any): Serie => [i.exerciseId, i.sets, { kg: 20, reps: 10 }]);
  assert.equal(w0.days[0].kind, "treino");
  await passos(k, plano);
  const hoje = await k.semana(SEG);
  k.hora(TER, "08");
  return { w0, hoje, amanha: await k.semana(TER) };
}
const falta = (k: Conta) => k.c("POST", `/api/week/day/${SEG}`, { action: "falta", today: SEG, resposta: "nao_fui" });
const itens = (w: any) => w.days[0].plan?.items.map((i: any) => [i.exerciseId, i.sets]);

test("só punho num dia planejado, semana salva: o resto é o de quem faltou; com o treino completo, nada se move", async (t) => {
  const faltou = await segunda(t, falta);
  const punhoSo = await segunda(t, async (k) => { await k.abrir(SEG, 1, [punho(4)]); await k.fechar(1, 12); });
  const completo = await segunda(t, async (k, plano) => { await k.abrir(SEG, 1, plano); await k.fechar(1, 60); });
  const misto = await segunda(t, async (k, plano) => { await k.abrir(SEG, 1, [...plano, punho(4)]); await k.fechar(1, 70); });
  assert.ok(biceps(faltou.hoje, SEG) > biceps(completo.hoje, SEG), "controle: faltar devolve bíceps ao resto da semana");
  for (const q of ["hoje", "amanha"] as const) {
    assert.deepEqual(treinos(punhoSo[q], SEG), treinos(faltou[q], SEG), q);
    assert.deepEqual(treinos(completo[q], SEG), treinos(completo.w0, SEG), q);
    assert.deepEqual(treinos(misto[q], SEG), treinos(completo[q], SEG), q);
  }
  assert.equal(punhoSo.hoje.days[0].status, "feito", "o dia conta como treinado");
  assert.equal(misto.hoje.version, completo.hoje.version, "punho junto do treino não cria versão");
});

test("só punho registrado pelo Chat: hoje espera a sessão acabar; o de ontem já reorganiza", async (t) => {
  const registrar = (k: Conta) => k.tool("ciclo_treino_registrar", { date: SEG, exercicioId: PUNHO, series: [{ kg: 10, reps: 15 }] });
  const faltou = await segunda(t, falta);
  let nota = "";
  const noDia = await segunda(t, async (k) => { nota = JSON.stringify(await registrar(k)); });
  assert.deepEqual(treinos(noDia.hoje, SEG), treinos(noDia.w0, SEG));
  assert.deepEqual(treinos(noDia.amanha, SEG), treinos(faltou.amanha, SEG));
  assert.match(nota, /não tira série de outro músculo.*volta para o resto da semana/);
  const k = await conta(t);
  k.hora(SEG); await k.semana(SEG);
  k.hora(TER, "08"); await registrar(k);
  assert.deepEqual(treinos(await k.semana(TER), SEG), treinos(faltou.amanha, SEG), "sessão aberta agora para um dia que já passou não segura a semana");
});

test("punho antes do treino, com a sessão aberta: a semana não é remontada e o treino de hoje não troca", async (t) => {
  const r = await segunda(t, async (k, plano) => {
    const w0 = await k.semana(SEG);
    await k.abrir(SEG, 1, [punho(4)]);
    const w = await k.semana(SEG);
    assert.equal(w.version, w0.version, "nenhuma versão nova");
    assert.deepEqual(itens(w), itens(w0));
    assert.deepEqual(treinos(w, SEG), treinos(w0, SEG));
    for (const [exerciseId, n, serie] of plano) for (let setNo = 1; setNo <= n; setNo++) await k.c("POST", `/api/sessions/${SID(1)}/sets`, { exerciseId, setNo, ...serie });
    await k.fechar(1, 60);
  });
  assert.equal(r.amanha.version, r.w0.version);
  assert.deepEqual(treinos(r.amanha, SEG), treinos(r.w0, SEG));
});

test("punho terminado e depois o treino completo no mesmo dia: o bíceps do resto volta ao de quem treinou, e o treino de hoje não troca", async (t) => {
  const completo = await segunda(t, async (k, plano) => { await k.abrir(SEG, 1, plano); await k.fechar(1, 60); });
  const dois = await segunda(t, async (k, plano) => {
    await k.abrir(SEG, 1, [punho(4)]); await k.fechar(1, 12);
    const so = await k.semana(SEG);
    assert.ok(biceps(so, SEG) > biceps(completo.hoje, SEG));
    await k.abrir(SEG, 2, plano); await k.fechar(2, 60);
  });
  assert.equal(biceps(dois.hoje, SEG), biceps(completo.hoje, SEG));
  assert.deepEqual(itens(dois.hoje), itens(dois.w0));
  assert.deepEqual(treinos(dois.amanha, SEG), treinos(dois.hoje, SEG), "estável no dia seguinte");
});

test("desfazer o punho devolve a semana de antes", async (t) => {
  const r = await segunda(t, async (k) => {
    const w0 = await k.semana(SEG);
    await k.abrir(SEG, 1, [punho(4)]); await k.fechar(1, 12);
    assert.ok(biceps(await k.semana(SEG), SEG) > biceps(w0, SEG), "controle: o punho tinha reorganizado");
    const p = await k.tool("ciclo_treino_corrigir", { date: SEG, descartarSessao: SID(1) });
    await k.tool("ciclo_treino_corrigir", { confirmar: p.token });
    assert.deepEqual(k.gravadas(), []);
  });
  assert.deepEqual(treinos(r.hoje, SEG), treinos(r.w0, SEG));
  assert.equal(r.hoje.days[0].status, "hoje");
});

test("folga com punho já na versão guardada: o bíceps feito depois, no mesmo dia, ainda reorganiza a semana", async (t) => {
  const k = await conta(t);
  k.hora(SEG); await k.semana(SEG);
  await k.abrir(QUA, 1, [punho(3)]); // sem terminar: não há presença, só as séries dizem o que houve
  await k.c("POST", "/api/week/regenerate", { date: QUA, apply: true });
  const antes = await k.semana(QUA);
  await k.c("POST", `/api/sessions/${SID(1)}/sets`, { exerciseId: "Incline_Dumbbell_Curl", setNo: 1, kg: 10, reps: 10 });
  const depois = await k.semana(QUA);
  assert.equal(depois.version, antes.version + 1);
  assert.equal(k.env.DB.raw.prepare("SELECT source FROM week_plan ORDER BY version DESC LIMIT 1").get().source, "extra");
});

test("duração média: três treinos de 60 min com três sessões só de punho nos mesmos dias seguem dando 60", async (t) => {
  const k = await conta(t);
  const dias = ["2026-11-09", "2026-11-10", "2026-11-12"];
  for (const [i, d] of dias.entries()) {
    await k.abrir(d, i * 2 + 1, [supino()]); await k.fechar(i * 2 + 1, 60);
    await k.abrir(d, i * 2 + 2, [punho(3)]); await k.fechar(i * 2 + 2, 12);
  }
  k.hora(SEG); await k.semana(SEG);
  const g = await k.c("POST", `/api/week/day/${QUI}`, { action: "outro", today: SEG, opts: {} });
  assert.match(JSON.stringify(g.etapas), /60 min em média/);
});

test("foco e adiantar com antebraço: o Worker recusa, e o Chat nem oferece", async (t) => {
  const k = await conta(t);
  k.hora(SEG); await k.semana(SEG);
  const acao = (body: unknown) => call(k.env, "POST", `/api/week/day/${QUI}`, { user: "ana", body });
  const foco = (m: string) => acao({ action: "gerar", today: SEG, opts: { focus: [m] } }), adiantar = (m: string) => acao({ action: "outro", today: SEG, opts: { adiantar: m } });
  const f = await foco("antebraco"), a = await adiantar("antebraco");
  assert.deepEqual([f.status, a.status], [400, 400]);
  assert.match(a.text, /adiantar: músculo inválido/);
  assert.deepEqual([(await foco("biceps")).status, (await adiantar("biceps")).status], [200, 200], "controle");
  const token = (await k.c("POST", "/api/account/tokens", { label: "lista" })).token as string;
  const tools = (await call(k.env, "POST", "/mcp", { bearer: token, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } })).data.result.tools as { name: string; inputSchema: { properties: any } }[];
  const props = (n: string) => tools.find((x) => x.name === n)!.inputSchema.properties;
  for (const e of [props("ciclo_planejar_dia").focus.items.enum, props("ciclo_semana_gerar").foco.items.enum]) assert.ok(e.includes("biceps") && !e.includes("antebraco"), String(e));
  assert.ok(props("ciclo_catalogo").muscle.enum.includes("antebraco"), "a busca do catálogo acha os exercícios");
  const dia = (m: string) => mcp(k.env, token, "ciclo_planejar_dia", { date: QUI, daysLeft: 2, minutes: 45, focus: [m] });
  assert.match((await dia("antebraco")).text, /focus\[0\]: deve ser/);
  assert.ok(!(await dia("biceps")).data.result.isError, "controle");
});
