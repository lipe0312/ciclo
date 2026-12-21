// #249 A carga sugerida para o MCP (ciclo_estado, ciclo_historico, revisão): a MESMA função do app (core: nextTarget), sobre as
// últimas sessões terminadas do exercício no local certo (core: escolherHistorico) e na MESMA faixa de reps que a tela usa (a do
// item do plano; sem plano daquele exercício, a do catálogo). Só exercícios do catálogo (o `cus_` não tem faixa nem passo).
import { EXERCISE_BY_ID, escolherHistorico, historicoPorLocal, maisRecente, medidaDe, mondayOf, nextTarget, treinoDoDia } from "@ciclo/core";
import type { SessaoLugar } from "@ciclo/core";
import type { Env } from "./env.ts";
import { parse } from "./db.ts";

/** `academia`: o local a que a carga vale (id; null = sem academia). Em halter, barra e peso do corpo é sempre null (vale em qualquer lugar);
 *  `porAcademia: true` (máquina e polia) = vale só nessa academia. */
export interface CargaSugerida { kg: number; reps: number; sobe: boolean; motivo: string; academia: string | null; porAcademia: boolean; faixa: [number, number] }
export type Faixas = Record<string, [number, number]>;

/** Faixas de reps do treino do dia (o que a tela usa em `suggestFor`: `item.reps`), por exercício. */
export const faixasDoPlano = (plano: { items?: { exerciseId: string; reps: [number, number] }[] } | null | undefined): Faixas =>
  Object.fromEntries((plano?.items ?? []).filter((i) => Array.isArray(i.reps) && i.reps.length === 2).map((i) => [i.exerciseId, [i.reps[0], i.reps[1]] as [number, number]]));

/** Faixas do treino de `d` SÓ LENDO (nunca gera nem grava; as ferramentas MCP de leitura usam isto), na mesma ordem do `lerTreinoDoDia`:
 *  a última versão guardada da semana (`week_plan`); sem semana guardada, o `day_plan` salvo da data; sem nenhum, {} (vale o catálogo). */
export async function faixasDoDia(env: Env, uid: string, d: string): Promise<Faixas> {
  const w = await env.DB.prepare("SELECT plan_json FROM week_plan WHERE user_id = ?1 AND week_start = ?2 ORDER BY version DESC LIMIT 1").bind(uid, mondayOf(d)).first<{ plan_json: string }>();
  const st = parse<{ plan?: { days?: unknown[] } } | null>(w?.plan_json, null);
  if (Array.isArray(st?.plan?.days)) return faixasDoPlano(treinoDoDia(st!.plan as Parameters<typeof treinoDoDia>[0], d));
  const r = await env.DB.prepare("SELECT plan FROM day_plan WHERE user_id = ?1 AND date = ?2").bind(uid, d).first<{ plan: string }>();
  return faixasDoPlano(parse<{ items?: { exerciseId: string; reps: [number, number] }[] } | null>(r?.plan, null));
}

/** `gymId` undefined = a academia da sessão mais recente (null = sem academia); só vale nos aparelhos por academia.
 *  Sem histórico aqui (aparelho novo na academia), por tempo ou sem catálogo → null. */
export function cargaSugerida(exerciseId: string, sessoes: readonly SessaoLugar[], gymId?: string | null, faixas: Faixas = {}): CargaSugerida | null {
  const ex = EXERCISE_BY_ID[exerciseId];
  if (!ex || !sessoes.length || medidaDe(exerciseId) === "tempo") return null; // por tempo: sem progressão de reps
  const porAcademia = historicoPorLocal(exerciseId);
  const lugar = gymId === undefined ? [...sessoes].sort(maisRecente)[0].gymId : gymId;
  const e = escolherHistorico(exerciseId, sessoes, lugar);
  const faixa = faixas[exerciseId] ?? ex.r;
  const t = e.ultima ? nextTarget(e.sessoes, faixa, ex.inc) : null;
  if (!t || !e.ultima) return null;
  const atual = Math.max(...e.ultima.sets.map((s) => s.kg));
  return { kg: t.kg, reps: t.reps, sobe: t.kg > atual, motivo: t.reason, academia: porAcademia ? lugar : null, porAcademia, faixa };
}
/** Uma carga por local em que o exercício foi feito (máquina e polia: uma por academia, até 3; os demais: uma só, academia null). */
export function cargasPorLocal(exerciseId: string, sessoes: readonly SessaoLugar[], faixas: Faixas = {}): CargaSugerida[] {
  if (!historicoPorLocal(exerciseId)) { const c = cargaSugerida(exerciseId, sessoes, undefined, faixas); return c ? [c] : []; }
  const lugares = [...new Set([...sessoes].sort(maisRecente).map((s) => s.gymId))].slice(0, 3);
  return lugares.flatMap((g) => { const c = cargaSugerida(exerciseId, sessoes, g, faixas); return c ? [c] : []; });
}
/** Uma linha curta para o resumo do Claude. */
export const linhaCarga = (c: CargaSugerida) => `${c.sobe ? "subir para" : "manter"} ${c.kg} kg × ${c.reps} · ${c.motivo}`;
