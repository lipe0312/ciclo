// #70 Cenário `semi`: conta em uso. Perfil de treino respondido, 1 academia com aparelhos, 2 semanas de treinos feitos,
// check-ins, 1 dor leve e comida de 3 dias. Tudo entra pela API (a mesma validação do app), então o formato é sempre o de verdade.
import { DEFAULT_PROFILE } from "@ciclo/core";
import { criarConta, diaSemana, lit, somarDias } from "./lib.mjs";

export const slug = "cenario-semi";
export const descricao = "Conta em uso: Perfil respondido, 1 academia, 2 semanas de treinos, check-ins (sono), água, 1 dor leve e comida de 3 dias.";
export const tem = ["conta de 'Bia Teste'", "Perfil de treino respondido (braços e ombros)", "1 academia com aparelhos", "treinos de 2 semanas (seg/ter/qui/sex)", "check-ins com sono", "água no checkout de 8 noites", "dor leve no ombro esquerdo", "comida de 3 dias"];

const DIAS_TREINO = new Set(["seg", "ter", "qui", "sex"]);
const COMIDA = [["cafe", "2 ovos mexidos e 1 pão francês"], ["almoco", "arroz, feijão e 150 g de frango grelhado"]];

// Fica abaixo do limite de 120 escritas por minuto da API (o runner ainda espera e repete se um 429 vier).
export async function criarSemi(ctx, opts = {}) {
  const uid = await criarConta(ctx, { slug: opts.slug ?? slug, nome: "Bia", sobrenome: "Teste", sexo: "feminino", onboarding: "concluido", criadaHa: 20, ...opts.conta });
  const perfil = JSON.parse(JSON.stringify(DEFAULT_PROFILE));
  Object.assign(perfil, { sex: "f", age: 30, heightCm: 165, weightKg: 62, level: 1, places: ["academia"], daysUsual: ["seg", "ter", "qui", "sex"], daysTarget: 4, minutes: 60,
    dayGym: Object.fromEntries(["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map((d) => [d, "acad1"])) });
  perfil.goal = { ...perfil.goal, statement: "Braços e ombros maiores mantendo a cintura (fictício)" };
  perfil.meta = { filledBy: "app", confirmed: true, checkup: "feito" };
  await ctx.api("PUT", "/api/profile", { data: perfil });
  await ctx.api("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", kind: "academia", equipment: ["halteres", "banco", "polia", "puxador", "barra", "legpress", "extensora", "flexora", "barrafixa"], busyHours: ["18-20"] });
  await ctx.api("GET", `/api/week?date=${ctx.hoje}`);

  // 2 semanas de treinos feitos (nunca hoje: o dia de hoje fica para você treinar)
  for (let n = 14; n >= 1; n--) {
    const d = somarDias(ctx.hoje, -n);
    if (!DIAS_TREINO.has(diaSemana(d))) continue;
    const { plan, gymId } = await ctx.api("POST", "/api/plan-day", { date: d, daysLeft: 3, gymId: "acad1" });
    if (!plan?.items?.length) continue;
    const { id } = await ctx.api("POST", "/api/sessions", { date: d, gymId, plan }, { status: 201 });
    for (const it of plan.items.slice(0, 3)) for (let s = 1; s <= 2; s++) await ctx.api("POST", `/api/sessions/${id}/sets`, { exerciseId: it.exerciseId, setNo: s, kg: 8 + s, reps: 10, rir: 2 });
    await ctx.api("POST", `/api/sessions/${id}/finish`, { feedback: { feel: "bom" } });
    await ctx.api("PUT", `/api/checkin/${d}`, { sleepH: 6 + (n % 3), energy: 2, soreness: 1, stress: 2, food: 0, weightKg: 62 });
  }
  // #73 água no checkout da noite (8 das últimas 10 noites) e o sono de hoje: as médias da Home têm o que mostrar
  for (const n of [10, 9, 8, 6, 5, 3, 2, 1]) await ctx.api("PUT", `/api/checkout/${somarDias(ctx.hoje, -n)}`, { trained: DIAS_TREINO.has(diaSemana(somarDias(ctx.hoje, -n))), waterMl: 1500 + (n % 4) * 250 });
  await ctx.api("PUT", `/api/checkin/${ctx.hoje}`, { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0 });
  await ctx.api("POST", "/api/pains", { region: "ombro_e", intensity: 1, context: "incômodo leve (fictício)" }, { status: 201 });
  // #77 "1ª semana gerada" = MIN(week_start): a semana do 1º treino fictício (o seed só gera a atual, hoje, depois dos treinos)
  const ini = somarDias(ctx.hoje, -14), seg = somarDias(ini, -((["seg", "ter", "qua", "qui", "sex", "sab", "dom"].indexOf(diaSemana(ini)))));
  await ctx.sql(`UPDATE week_plan SET created_at = ${Date.parse(seg + "T12:00:00Z")} WHERE user_id = ${lit(uid)}`);
  for (let n = 2; n >= 0; n--) for (const [meal, text] of COMIDA) await ctx.api("POST", "/api/food", { date: somarDias(ctx.hoje, -n), text, meal }, { status: 201 });
  // #286 o semeio gasta quase todo o balde `write` (120/min por usuário, janela do relógio): zera só esse balde para o roteiro/uso começar com a cota por minuto cheia; o diário (`dia`) e os demais ficam (#291)
  await ctx.sql(`DELETE FROM rate_limit WHERE user_id = ${lit(uid)} AND bucket = 'write'`);
  return uid;
}

export async function seed(ctx) { await criarSemi(ctx); }
