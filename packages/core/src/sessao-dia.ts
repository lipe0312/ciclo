// #122 O treino em andamento segue o treino do dia (fonte única da #121), sem perder o que foi feito.
// - Começar copia o treino do dia; a sessão guarda a assinatura dele (`plan.doDia`).
// - O treino do dia mudou (IA, regerar, outro aparelho) com a sessão aberta → aplica na MESMA sessão: item novo entra,
//   trocado sem séries sai, trocado com séries fica com as séries feitas (marcado "trocado") e não se repete.
// - Recarregar, outro aparelho ou mudança da IA nunca abre sessão nova: retomam a aberta. Nova sessão só de propósito.
// - Terminada não volta a contar (cronômetro parado, sem descanso).
// Fora do index de propósito (subpath `@ciclo/core/sessao-dia`): o app baixa só quando há sessão no dia (orçamento de JS, #64).
import { item, resumirDia } from "./plan-day.ts";
import type { DayPlan, PlanItem } from "./plan-day.ts";
import { EXERCISE_BY_ID } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import { tipoPersonalizado } from "./exercicio-personalizado.ts";
import type { ExercicioPersonalizado } from "./exercicio-personalizado.ts";
import { assinaturaTreino } from "./treino-do-dia.ts";
import { MAX_SESSION_MS } from "./session.ts";
import { ajustarSeries } from "./treino-folhas.ts";


/** Item da sessão: `trocado` = saiu do treino do dia depois de ter séries feitas (fica só com elas). */
export type ItemSessao = PlanItem & { trocado?: boolean };
/** Plano da sessão: o do dia + a assinatura do treino do dia de onde veio (`doDia`). `doRegistro` (#706): montado do que foi registrado.
 *  `versao` (#638): muda a cada edição do plano (aparelho ou servidor); decide quem vence entre a cópia local e a do servidor. */
export type PlanoSessao = Omit<DayPlan, "items"> & { items: ItemSessao[]; doDia?: string; doRegistro?: boolean; versao?: string };
type LogSessao = { done: boolean } & Record<string, unknown>;
export interface SessaoViva {
  plan: PlanoSessao; logs: Record<string, LogSessao[]>; skipped: Record<string, unknown>; cur?: number;
}
export interface Ajuste<S extends SessaoViva = SessaoViva> {
  sessao: S; entrou: string[]; saiu: string[]; trocados: string[]; aviso: string;
}

const feitas = (l?: LogSessao[]) => (l ?? []).filter((x) => x.done).length;

/** Aplica o treino do dia novo na sessão aberta. `null` = nada a fazer: sem treino do dia, ou ele é o mesmo de onde a sessão
 *  veio (`plan.doDia`) ou o último que o aparelho já adotou (`visto`, #121). Idempotente: aplicar de novo não duplica nada. */
export function seguirTreinoDoDia<S extends SessaoViva>(s: S, doDia: DayPlan | null | undefined, o: { nome?: (id: string) => string; visto?: string | null } = {}): Ajuste<S> | null {
  if (!doDia?.items.length) return null;
  const ass = assinaturaTreino(doDia), nome = o.nome ?? ((id: string) => id);
  if (s.plan.doDia === ass || o.visto === ass) return null;
  const novos = new Map<string, PlanItem>();
  for (const it of doDia.items) if (!novos.has(it.exerciseId)) novos.set(it.exerciseId, it);
  const antes = new Map(s.plan.items.map((it) => [it.exerciseId, it]));
  const logs: Record<string, LogSessao[]> = {}, skipped: Record<string, unknown> = {};
  const entrou: string[] = [], saiu: string[] = [], trocados: string[] = [];
  const items: ItemSessao[] = [];
  for (const it of novos.values()) {
    const velho = antes.get(it.exerciseId), l = s.logs[it.exerciseId], f = feitas(l);
    if (!velho || velho.trocado) entrou.push(it.exerciseId);
    const sets = Math.max(it.sets, f);
    items.push({ ...it, sets });
    if (l) logs[it.exerciseId] = l.length > sets ? l.slice(0, Math.max(sets, lastDone(l) + 1)) : l.map((x) => ({ ...x }));
    if (s.skipped[it.exerciseId] != null) skipped[it.exerciseId] = s.skipped[it.exerciseId];
  }
  // o que saiu: com séries feitas fica (só com elas, marcado "trocado", na posição em que estava); sem séries sai
  s.plan.items.forEach((it, i) => {
    if (novos.has(it.exerciseId)) return;
    const l = s.logs[it.exerciseId], f = feitas(l);
    if (!f) { if (!it.trocado) saiu.push(it.exerciseId); return; }
    if (!it.trocado) trocados.push(it.exerciseId);
    const fica = ateAUltimaFeita(l!);
    items.splice(Math.min(i, items.length), 0, { ...it, sets: fica.length, trocado: true });
    logs[it.exerciseId] = fica;
  });
  const plan: PlanoSessao = { ...s.plan, ...doDia, items, doDia: ass };
  plan.setsTotal = items.reduce((a, x) => a + x.sets, 0);
  const curId = s.plan.items[s.cur ?? 0]?.exerciseId;
  const cur = Math.max(0, items.findIndex((x) => x.exerciseId === curId));
  const sessao = { ...s, plan, logs, skipped, cur } as S;
  return { sessao, entrou, saiu, trocados, aviso: avisoAjuste({ entrou, saiu, trocados }, nome) };
}
const lastDone = (l: LogSessao[]) => { for (let k = l.length - 1; k >= 0; k--) if (l[k].done) return k; return -1; };
/** #636 O que fica de um exercício trocado: até a última série feita, sem compactar. O servidor guarda `set_no` pela posição. */
const ateAUltimaFeita = (l: LogSessao[]) => l.slice(0, lastDone(l) + 1).map((x) => ({ ...x }));

/** "O treino do dia mudou: entrou A; saiu B; C ficou com as séries feitas (trocado)." */
export function avisoAjuste(a: { entrou: string[]; saiu: string[]; trocados: string[] }, nome: (id: string) => string = (id) => id): string {
  const l = (ids: string[]) => ids.map(nome).join(", ");
  const p: string[] = [];
  if (a.entrou.length) p.push(`entrou ${l(a.entrou)}`);
  if (a.saiu.length) p.push(`saiu ${l(a.saiu)}`);
  if (a.trocados.length) p.push(`${l(a.trocados)} ficou com as séries feitas (trocado)`);
  return p.length ? `O treino do dia mudou: ${p.join("; ")}.` : "O treino do dia mudou: séries e repetições atualizadas.";
}

/** #636 Trocar no meio do treino, sem perder o que foi feito (mesma regra do treino do dia que muda): sem série feita, o novo entra
 *  no lugar; com séries feitas, o antigo fica só com elas ("trocado") e o novo entra logo depois com o que falta. `idx` = onde o
 *  novo ficou; o exercício da vez (`cur`) segue o mesmo, ou passa a ser o novo se era o trocado. null = nada a trocar (exercício completo, novo já no treino ou item inexistente). */
export function trocarNaSessao<S extends SessaoViva>(s: S, idx: number, novo: PlanItem): { sessao: S; idx: number } | null {
  const velho = s.plan.items[idx];
  if (!velho || velho.trocado || s.plan.items.some((x) => x.exerciseId === novo.exerciseId)) return null;
  const l = s.logs[velho.exerciseId], f = feitas(l), falta = Math.max(velho.sets, l?.length ?? 0) - f;
  if (falta <= 0) return null;
  const logs = { ...s.logs }, skipped = { ...s.skipped }, items = [...s.plan.items];
  delete logs[velho.exerciseId]; delete logs[novo.exerciseId]; delete skipped[velho.exerciseId];
  const entra: ItemSessao = { ...novo, sets: falta, ...(velho.par ? { par: velho.par } : {}) };
  const pos = f ? idx + 1 : idx;
  if (f) {
    const fica = ateAUltimaFeita(l!);
    logs[velho.exerciseId] = fica;
    const { par: _par, ...resto } = velho;
    items.splice(idx, 1, { ...resto, sets: fica.length, trocado: true }, entra);
  } else items[idx] = entra;
  const plan: PlanoSessao = { ...s.plan, items, setsTotal: items.reduce((a, x) => a + x.sets, 0) };
  const cur = s.cur ?? 0;
  return { sessao: { ...s, plan, logs, skipped, cur: cur === idx ? pos : cur > idx && f ? cur + 1 : cur } as S, idx: pos };
}

// ---------- #765 acrescentar, reordenar e editar no meio do treino ----------
/** Acrescenta no fim; null = o exercício já está no treino (as séries são guardadas por exercício). */
export function acrescentarItem<T extends PlanItem>(items: readonly T[], novo: T): T[] | null {
  return items.some((x) => x.exerciseId === novo.exerciseId) ? null : [...items, novo];
}
/** Troca de lugar com o vizinho (-1 sobe, 1 desce); null = já está na ponta. */
export function moverItem<T>(items: readonly T[], idx: number, dir: 1 | -1): T[] | null {
  const j = idx + dir;
  if (idx < 0 || idx >= items.length || j < 0 || j >= items.length) return null;
  const r = [...items];
  [r[idx], r[j]] = [r[j], r[idx]];
  return r;
}
const comItens = <S extends SessaoViva>(s: S, items: ItemSessao[], o: Partial<SessaoViva> = {}): S =>
  ({ ...s, ...o, plan: { ...s.plan, items, setsTotal: items.reduce((a, x) => a + x.sets, 0) } });

export function acrescentarNaSessao<S extends SessaoViva>(s: S, novo: PlanItem): { sessao: S; idx: number } | null {
  const items = acrescentarItem<ItemSessao>(s.plan.items, novo);
  return items ? { sessao: comItens(s, items), idx: items.length - 1 } : null;
}
/** As séries são do exercício, não da posição: reordenar não mexe nelas; o exercício da vez segue o mesmo. */
export function moverNaSessao<S extends SessaoViva>(s: S, idx: number, dir: 1 | -1): { sessao: S; idx: number } | null {
  const items = moverItem(s.plan.items, idx, dir);
  if (!items) return null;
  const vez = s.plan.items[s.cur ?? 0];
  return { sessao: comItens(s, items, { cur: Math.max(0, items.indexOf(vez)) }), idx: idx + dir };
}
/** Edição manual no meio do treino. `novo` = o item já editado; null = tirar do treino. O que foi feito fica: tirar ou trocar um
 *  exercício com séries o deixa só com elas ("trocado"). null = nada a fazer (item inexistente ou o novo já está no treino). */
export function editarNaSessao<S extends SessaoViva>(s: S, idx: number, novo: PlanItem | null,
  nova: (ultima?: LogSessao) => LogSessao): { sessao: S; idx: number } | null {
  const velho = s.plan.items[idx];
  if (!velho || velho.trocado) return null;
  const l = s.logs[velho.exerciseId], f = feitas(l), logs = { ...s.logs }, items = [...s.plan.items];
  if (!novo) {
    if (f) { logs[velho.exerciseId] = ateAUltimaFeita(l!); items[idx] = { ...velho, sets: logs[velho.exerciseId].length, trocado: true, par: undefined }; }
    else { delete logs[velho.exerciseId]; items.splice(idx, 1); }
    const cur = s.cur ?? 0;
    return { sessao: comItens(s, items, { logs, cur: Math.max(0, Math.min(!f && cur > idx ? cur - 1 : cur, items.length - 1)) }), idx };
  }
  if (novo.exerciseId !== velho.exerciseId) {
    if (items.some((x) => x.exerciseId === novo.exerciseId)) return null;
    if (f) {
      const r = trocarNaSessao(s, idx, novo); // com séries feitas: o antigo fica com elas; o novo entra com o que falta para o pedido
      if (!r) return null;
      const its = [...r.sessao.plan.items];
      its[r.idx] = { ...its[r.idx], sets: Math.max(1, novo.sets - f) };
      return { sessao: comItens(r.sessao, its), idx: r.idx };
    }
    delete logs[velho.exerciseId];
    items[idx] = novo;
    return { sessao: comItens(s, items, { logs }), idx };
  }
  if (l) logs[velho.exerciseId] = ajustarSeries(l, novo.sets, nova);
  items[idx] = { ...novo, sets: logs[velho.exerciseId]?.length ?? novo.sets };
  return { sessao: comItens(s, items, { logs }), idx };
}

/** #706 Sessão que nasceu sem plano (série pelo Chat num dia sem treino: `{}`): devolve um plano válido com um item por exercício
 *  registrado, na ordem de `series` (a de registro). Guardado de volta (`doRegistro`), o que entrar depois vai no fim. Sessão com
 *  plano de verdade volta como está. */
export function planoDaSessao(plan: unknown, series: readonly { exerciseId: string; setNo: number; muscle: string }[],
  personalizados: Readonly<Record<string, ExercicioPersonalizado>> = {}): unknown {
  const p = (plan ?? {}) as Partial<PlanoSessao>, tem = Array.isArray(p.items);
  if (tem && !p.doRegistro) return plan;
  const feitas = new Map<string, { sets: number; muscle: MuscleId }>();
  for (const s of series) feitas.set(s.exerciseId, { sets: Math.max(s.setNo, feitas.get(s.exerciseId)?.sets ?? 0), muscle: s.muscle as MuscleId });
  const items: ItemSessao[] = (tem ? p.items! : []).map((i) => ({ ...i, sets: Math.max(i.sets, feitas.get(i.exerciseId)?.sets ?? 0) }));
  for (const [id, { sets, muscle }] of feitas) {
    if (items.some((i) => i.exerciseId === id)) continue;
    const ex = EXERCISE_BY_ID[id], meu = personalizados[id];
    items.push(ex ? item(ex, sets, []) : { exerciseId: id, nm: meu?.nome ?? "Exercício seu", muscle: meu?.musculo ?? muscle,
      kind: meu ? tipoPersonalizado(meu.aparelho) : "livre", sets, reps: [8, 12], rest: 90, alts: [], personalizado: true });
  }
  const vazio: PlanoSessao = { name: "Treino registrado", mode: "normal", groups: [], items: [], prehab: [], why: [], dropped: [], missing: [],
    cap: 0, setsTotal: 0, estMinutes: 0, weekClosePct: 0, suggestCompensatory: false, perMuscle: {} };
  return resumirDia({ ...vazio, ...(tem ? p : {}), items, doRegistro: true });
}

/** Sessão do dia, como o servidor lista (semana). */
export interface SessaoDoDia { id: string; date: string; started_at?: number; finished_at?: number | null }

/** A sessão aberta de um dia (não terminada e dentro das 2 h), a mais recente. Recarregar/outro aparelho retomam esta. */
export function sessaoAberta(sessoes: readonly SessaoDoDia[], date: string, now: number): SessaoDoDia | null {
  let r: SessaoDoDia | null = null;
  for (const s of sessoes) if (s.date === date && !s.finished_at && now - (s.started_at ?? 0) < MAX_SESSION_MS && (s.started_at ?? 0) >= (r?.started_at ?? 0)) r = s;
  return r;
}

/** O que o "Começar"/"Treinar de novo" faz: retoma a aberta (local ou de outro aparelho) ou abre uma nova.
 *  Nova só quando não há aberta: um 2º treino no dia é sempre de propósito (depois de terminar o 1º). */
export function acaoComecar(e: { local?: { id: string; finishedAt?: number | null } | null; sessoes: readonly SessaoDoDia[]; date: string; now: number }):
  { tipo: "retomar"; id: string } | { tipo: "nova" } {
  if (e.local && !e.local.finishedAt) return { tipo: "retomar", id: e.local.id };
  const ab = sessaoAberta(e.sessoes, e.date, e.now);
  return ab && ab.id !== e.local?.id ? { tipo: "retomar", id: ab.id } : { tipo: "nova" };
}

/** Local × servidor ao recarregar. Terminada (em qualquer lado) fica terminada: cronômetro parado e sem descanso.
 *  `reenviarFim` = o aparelho terminou e o servidor ainda não sabe (fim ficou na fila): manda de novo. */
export function terminadaVence<L extends { finishedAt?: number | null; closedBy?: string | null; rest?: unknown }>(
  local: L | null, srv: { finishedAt?: number | null; closedBy?: string | null },
): { sessao: L | null; terminada: boolean; reenviarFim: boolean } {
  if (local?.finishedAt) return { sessao: { ...local, rest: null }, terminada: true, reenviarFim: !srv.finishedAt };
  if (srv.finishedAt) return { sessao: local ? { ...local, finishedAt: srv.finishedAt, closedBy: srv.closedBy ?? "auto", rest: null } : null, terminada: true, reenviarFim: false };
  return { sessao: local, terminada: false, reenviarFim: false };
}

// ---------- #638 Versão do plano da sessão: quem vence entre o aparelho e o servidor ----------
// Cada edição do plano ganha uma versão nova e guarda a anterior (`base`); o servidor só grava sobre a `base` (ou a mesma versão, no
// reenvio da fila), então uma cópia velha nunca sobrescreve a troca feita em outro aparelho. No aparelho, `planVisto` é a última
// versão que o servidor confirmou ter; versão local diferente dela = edição ainda não salva.

/** O que o aparelho sabe da versão do plano: a última que o servidor tem (`planVisto`) e a edição que ele recusou (`planRecusado`). */
export interface VersaoDoPlano { planVisto?: string | null; planRecusado?: string | null }
// Neutros: a edição recusada pode ser a troca ou o treino do dia que mudou no meio do treino.
export const AVISO_PLANO_RECUSADO = "A mudança no treino não foi salva no servidor: vale o treino salvo lá.";
export const AVISO_PLANO_OUTRO_APARELHO = "O treino mudou em outro aparelho: vale o de lá.";

/** Edição local do plano (troca, treino do dia que mudou): nova versão; `base` = a de antes, que vai no PUT. */
export function editarPlanoLocal<S extends SessaoViva & VersaoDoPlano>(s: S, versao: string): { sessao: S; base: string | null } {
  return { sessao: { ...s, plan: { ...s.plan, versao }, planRecusado: null }, base: s.plan.versao ?? null };
}
/** O servidor gravou `enviado` (feito sobre `base`): passa a ser a versão que ele tem. Confirmação de uma versão já passada não volta o visto. */
export function planoSalvo<S extends VersaoDoPlano & { plan: { versao?: string } }>(s: S, enviado: string, base: string | null): S {
  return (s.planVisto ?? null) === base || s.plan.versao === enviado ? { ...s, planVisto: enviado } : s;
}
/** O servidor recusou `enviado`: marca, se ainda é a versão da tela (o próximo `planoQueVence` volta ao servidor com aviso). */
export function planoRecusado<S extends VersaoDoPlano & { plan: { versao?: string } }>(s: S, enviado: string): S {
  return s.plan.versao === enviado ? { ...s, planRecusado: enviado } : s;
}

/** Local × servidor ao recarregar ou sincronizar a sessão aberta. `salvando` = há PUT do plano desta sessão em voo ou na fila;
 *  `comSeries` = exercícios com série no servidor (o Chat pode ter registrado um que o plano local não tem).
 *  Série registrada nunca some da tela: vença quem vencer, o exercício com série (no servidor ou feita no aparelho) que falta no
 *  plano vencedor entra no fim.
 *  - sem cópia local com itens → servidor;
 *  - mesma versão → em dia: fica a local (a montada do registro vem do servidor, que soma o que o Chat registrou, #706);
 *  - sem edição local e versão diferente → mudou no servidor (outro aparelho, Chat): servidor;
 *  - edição local não salva: recusada ou perdida (não está mais salvando) → servidor com aviso; o servidor mudou desde a base dela
 *    → servidor com aviso (o PUT dela será recusado); senão ainda está sendo salva → fica a local.
 *  Follow-up (#638, risco 4): um GET que saiu antes do `salvou` e chega depois traz a versão antiga do servidor; com `planVisto` já
 *  na nova, a regra lê "mudou no servidor" e mostra o plano antigo até o próximo sync. Falta descartar a resposta velha no app. */
export function planoQueVence(local: (VersaoDoPlano & { plan?: Partial<PlanoSessao> | null; logs?: Record<string, LogSessao[]> }) | null, servidor: unknown,
  o: { salvando: boolean; comSeries?: readonly string[] }): { plan: unknown; planVisto: string | null; origem: "local" | "servidor"; aviso: string | null } {
  const srv = (servidor ?? {}) as Partial<PlanoSessao>, sv = srv.versao ?? null;
  const lp = local?.plan;
  if (!lp || !Array.isArray(lp.items)) return { plan: servidor, planVisto: sv, origem: "servidor" as const, aviso: null };
  const com = new Set(o.comSeries ?? []);
  for (const [id, l] of Object.entries(local!.logs ?? {})) if (feitas(l)) com.add(id);
  const vence = (aviso: string | null = null) => ({ plan: Array.isArray(srv.items) ? comRegistrados(srv as PlanoSessao, lp as PlanoSessao, com) : servidor,
    planVisto: sv, origem: "servidor" as const, aviso });
  const lv = lp.versao ?? null, visto = local!.planVisto ?? null;
  const fica = (planVisto: string | null) => ({ plan: comRegistrados(lp as PlanoSessao, srv, com), planVisto, origem: "local" as const, aviso: null });
  if (lv === sv) return lp.doRegistro ? vence() : fica(sv);
  if (lv === visto) return vence();
  if (sv !== visto) return vence(AVISO_PLANO_OUTRO_APARELHO);
  if (local!.planRecusado === lv || !o.salvando) return vence(AVISO_PLANO_RECUSADO);
  return fica(visto);
}
/** O que está em `outro` com série (`com`) e falta em `p` entra no fim de `p` (o trocado sem série não volta). */
function comRegistrados(p: PlanoSessao, outro: Partial<PlanoSessao>, com: ReadonlySet<string>): PlanoSessao {
  const tem = new Set(p.items.map((i) => i.exerciseId));
  const extra = (Array.isArray(outro.items) ? outro.items : []).filter((i) => com.has(i.exerciseId) && !tem.has(i.exerciseId));
  if (!extra.length) return p;
  const items = [...p.items, ...extra];
  return { ...p, items, setsTotal: items.reduce((a, x) => a + x.sets, 0) };
}
