// #115 Médias com refeições não registradas, do lado do app: regras da pessoa (Configurações de métricas), "não comi" e o
// painel da semana com as refeições completadas pela média. A conta é do core; fica fora do JS inicial (só a tela Comida usa).
import * as C from "@ciclo/core";
import * as M from "@ciclo/core/comida-medias";
import { S, calc, commit, today } from "../../lib/store/index.ts";
import { DEMO_PREF_COMIDA, DIET, NAOCOMI, diasAlcool, entries, foodRows, hourNow } from "../../lib/store/regras.ts";
import { SERVER, send } from "../../lib/api/index.ts";
import { addDays, lsSet } from "../../lib/util.ts";

/** As regras em vigor (o servidor manda o JSON; o core normaliza e cai no padrão). */
export const regras = (): M.RegrasMedias => M.regrasMediasDe(DIET.medias);
/** Opções do resumo do dia. A proteína fica sempre visível. */
export const preferenciasResumo = (): M.MostrarResumo => M.mostrarNoResumo(regras());
/** O que o core precisa para completar as refeições: regras, "não comi" e a média de cada refeição. */
export const ctxMedias = (): M.ContextoMedias => ({ regras: regras(), naoComi: NAOCOMI.list, medias: M.mediasPorRefeicao(entries(), today), agora: { date: today, hora: hourNow() } });
/** O dia com as regras: registrado + refeições completadas pela média, e o que ainda falta. */
export const diaMedias = (d: string) => M.diaComMedias(entries(), d, ctxMedias());
export const faltandoDoDia = (d: string) => M.refeicoesACompletar(entries(), d, ctxMedias());
/** #426 As 5 colunas do resumo do dia (valor, parte da meta do dia, ≈ e "não comi"). */
export const colunasDoDia = (d: string, metrica: "prot" | "kcal", metaDia: number) => M.colunasPorRefeicao(entries(), d, ctxMedias(), metrica, metaDia);

/** Painel: média dos últimos 7 dias contra a meta, e a semana anterior para a tendência. */
export function foodPanel() {
  const d = calc().diet, targets = { kcal: d.kcal, protein: d.protein }, ctx = ctxMedias();
  const cur = M.mediasSemana(entries(), today, targets, 7, ctx), prev = M.mediasSemana(entries(), addDays(today, -7), targets, 7, ctx);
  const week = foodRows().filter((f) => f.date >= cur.from && f.date <= today);
  // "abaixo da meta" conta os mesmos dias da média (com as refeições completadas)
  const alcool = diasAlcool();
  const dias = cur.days.filter((x) => x.conta), base = C.semanaComida(entries(), today, targets, alcool);
  const semana = { ...base, abaixoProt: dias.filter((x) => x.prot < targets.protein * 0.95).length, abaixoKcal: dias.filter((x) => x.kcal < targets.kcal * 0.9).length };
  return { cur, prev, estimado: alcool.some(d => d.date >= cur.from && d.date <= today && d.estimado), top: C.topProteinFoods(week as unknown as C.FoodEntry[]), targets, semana };
}

/** Marca/desmarca "não comi" (otimista; volta se o servidor recusar). */
export function naoComi(date: string, meal: C.Meal, on: boolean) {
  const antes = NAOCOMI.list;
  const outros = antes.filter((n) => !(n.date === date && n.meal === meal));
  NAOCOMI.list = on ? [...outros, { date, meal }] : outros;
  commit();
  if (!SERVER) return;
  const req = on ? send("PUT", "/api/food-nao-comi", { date, meal }) : send("DELETE", `/api/food-nao-comi/${date}/${meal}`);
  req.catch(() => { NAOCOMI.list = antes; commit(); });
}

// um envio de cada vez, na ordem dos toques; `aceito` é o último que o servidor guardou (ou que espera na fila offline)
let envio: Promise<unknown> = Promise.resolve(), naFila = 0, aceito: typeof DIET.medias;

/** Muda uma regra das médias (otimista; volta se o servidor recusar). */
export async function salvarMedias(patch: M.AjusteMetricas): Promise<"salvo" | "pendente" | "erro"> {
  const antes = DIET.medias, conta = S.account?.id;
  const proximo = M.lerRegrasMedias(patch, regras());
  if (!proximo.ok) return "erro";
  DIET.medias = proximo.regras;
  commit();
  if (!SERVER) { lsSet(DEMO_PREF_COMIDA.medias, DIET.medias); return "salvo"; }
  if (!naFila++) aceito = antes;
  const pedido = envio.then(() => (S.account?.id === conta ? send<{ regras: M.RegrasMedias }>("PUT", "/api/food-metricas", patch) : null));
  envio = pedido.catch(() => {});
  try {
    const r = await pedido;
    aceito = r?.regras ?? proximo.regras;
    if (r?.regras && S.account?.id === conta && DIET.medias === proximo.regras) { DIET.medias = r.regras; commit(); }
    return r ? "salvo" : "pendente";
  } catch {
    if (S.account?.id === conta && DIET.medias === proximo.regras) { DIET.medias = aceito; commit(); }
    return "erro";
  } finally { naFila--; }
}

/** "O que entra na conta": as regras em vigor, em uma frase. */
export function oQueEntra() {
  const r = regras(), comp = C.MEALS.filter((m) => r.completar[m]).map((m) => C.MEAL_NM[m].toLowerCase());
  const lista = comp.length > 1 ? `${comp.slice(0, -1).join(", ")} e ${comp[comp.length - 1]}` : comp[0];
  return `${r.diaVazio === "fora" ? "Dia sem nenhum registro fica fora da média." : "Dia sem nenhum registro conta como 0."} ${comp.length ? `Num dia com registro, ${lista} que faltaram entram com a média da refeição (≈).` : "Refeição que faltou não é completada: só o registrado entra."} “Não comi” conta 0.`;
}
