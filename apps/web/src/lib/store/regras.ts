// Ponte entre o estado e o core: o que o app pergunta ao core (plano do dia, sugestão de carga) e
// gravações compartilhadas entre telas (perfil, academia, dor, comida).
import { C, S, calc, commit, perfilSync, today } from "./index.ts";
import { SERVER, aoEntregar, api, filaGravada, flush, send } from "../api/index.ts";
import { DOW, TZ, addDays, dowIdx, lsGet, lsSet, uid } from "../util.ts";
import { getSemana, regenerar } from "../../screens/semana/estado.ts";

export const mName = (m: string) => (C.MUSCLES as Record<string, C.Muscle>)[m]?.nm ?? m;
export const EXB = C.EXERCISE_BY_ID;
export const gymById = (id?: string | null) => S.gyms.find((g) => g.id === id) ?? S.gyms[0];
export const defaultGymFor = (iso: string) => S.profile.dayGym?.[DOW[dowIdx(iso)]] ?? S.gyms[0]?.id;

export const FOCUS: [string, string, C.MuscleId[]][] = [["auto", "Automático", []], ["ombro", "Ombros", ["ombro"]], ["bracos", "Braços", ["biceps", "triceps"]], ["peito", "Peito", ["peito"]], ["costas", "Costas", ["costas"]], ["pernas", "Pernas", ["quad", "isquio", "gluteo"]]];

export function lastGroup(): C.Group | "full" | null {
  const past = S.week.sessions.filter((s: any) => s.date < today && !s.foraDoPlano).slice(-1)[0]; // #692 punho não decide o grupo do dia
  if (!past) return null;
  const g = past.groups ?? [];
  return g.length === 2 ? "full" : g[0] ?? null;
}
export function dayInput(ui = S.ui, extraPains: any[] = []): C.DayInput {
  const p = calc(), gym = gymById(ui.gymId);
  return {
    targets: C.weeklyTargets(p.level, p.priorities, false, C.fatorRampa(p, today)), done: S.week.done, freq: S.week.freq, priorities: p.priorities,
    daysLeft: ui.daysLeft, minutes: ui.minutes, lastGroup: lastGroup(), mode: ui.mode, focus: ui.focus.length ? ui.focus : null,
    equipment: gym ? gym.equipment : [], crowded: ui.crowded, prefs: p.prefs, pinned: { ...p.pinned, ...ui.swapsToday }, avoid: p.avoid,
    pains: [...S.pains, ...extraPains].map(C.dorDaLinha), // #443 com o exercício apontado
    ...C.entradaTreinoAtual(S.profile), // #74 "Meu treino atual": só prioriza o que a pessoa já faz
    formato: C.formatoDe(ui.format), // #125 superséries = preferir pares
  };
}
/** #636 O que a pessoa já fez no app (qualquer academia): na troca vem primeiro, junto do "Meu treino atual". */
export const jaFeitos = (): string[] => [...new Set([S.history, S.historyRecent, S.historyGym, S.past].flatMap((h) => Object.keys(h)))];
export function computePlan(force = false): C.DayPlan {
  if (S.session && !S.session.finishedAt) return S.session.plan;
  if (S.ui.locked && S.plan && !force) return S.plan;
  S.plan = C.planDay(dayInput()); S.ui.planFp = C.planFingerprint(S.profile);
  return S.plan;
}
export const activePlan = (): C.DayPlan => (S.session && !S.session.finishedAt ? S.session.plan : computePlan());

/** #248 A academia do treino: a da sessão em andamento; senão a escolhida na tela (null = sem academia). */
export const lugarAtual = (): string | null => (S.session && !S.session.finishedAt ? S.session.gymId : S.ui.gymId) ?? null;
/** #248 Nome do lugar nas telas. */
export const nomeLugar = (gymId: string | null | undefined) => gymId ? S.gyms.find((g) => g.id === gymId)?.name ?? "outra academia" : "Sem academia";
/** #248/#249 O histórico que vale na academia `gymId`: máquina e polia só enxergam as sessões dela (halter, barra e peso do corpo, todas).
 *  `sessoes` = as últimas (da mais recente para trás) para a regra do topo seguido; `ultima` = a mais recente.
 *  Sem a lista (demonstração) vale o que o aparelho tem: as sessões de `past` ou só o `history`. */
export function historicoNaAcademia(exId: string, gymId: string | null | undefined): { ultima: C.SetLog[] | null; sessoes: C.SessaoCarga[]; outra: { gymId: string | null; sets: C.SetLog[] } | null } {
  const porLocal = C.historicoPorLocal(exId, S.personalizados), lista = (porLocal ? S.historyGym : S.historyRecent)[exId];
  if (!lista) {
    // sem a lista por academia (demonstração, 1ª vez): `history` e `past` não dizem de que academia vieram. Nos aparelhos por academia
    // isso vale como UMA sessão de origem incerta (nunca confirma o topo sozinha); nos demais, as sessões de `past`.
    const u = S.history[exId]?.length ? S.history[exId] : null, mais = (S.past[exId] ?? []).filter((x) => x.length);
    return { ultima: u, sessoes: !porLocal && mais.length ? mais.map((sets) => ({ sets })) : u ? [{ sets: u }] : [], outra: null };
  }
  const e = C.escolherHistorico(exId, lista, gymId, S.personalizados);
  return { ultima: e.ultima?.sets.length ? e.ultima.sets : null, sessoes: e.sessoes, outra: e.outra ? { gymId: e.outra.gymId, sets: e.outra.sets } : null };
}
/** #248/#249 Terminou o treino: a sessão vira a "última vez" do aparelho na academia dela e entra na contagem do topo seguido
 *  (guarda as últimas SESSOES_PARA_SUBIR por academia nas máquinas; as últimas SESSOES_PARA_SUBIR nos demais). */
export function registrarHistorico(exId: string, gymId: string | null, startedAt: number, sets: C.SetLog[], dia?: string) {
  S.history[exId] = sets;
  const porLocal = C.historicoPorLocal(exId, S.personalizados), mapa = porLocal ? S.historyGym : S.historyRecent;
  const deload = getSemana()?.progression.deload.on === true; // a semana de hoje é de deload: a sessão zera a contagem
  const nova: C.SessaoLugar = { gymId, startedAt, sets, ...(dia ? { dia } : {}), ...(deload ? { deload } : {}) };
  // sem a lista (demo): só os demais aparelhos partem do `past`; máquina e polia não, porque `past` não diz a academia (o topo de A não conta na B)
  const antes = mapa[exId] ?? (porLocal ? [] : (S.past[exId] ?? []).filter((x) => x.length).map((s, i): C.SessaoLugar => ({ gymId: null, startedAt: startedAt - 1 - i, sets: s })));
  const todas = [nova, ...antes.filter((x) => x.startedAt !== startedAt)];
  const conta = new Map<string | null, number>(); // máquina: as últimas N de CADA academia; os demais: as últimas N
  mapa[exId] = todas.filter((x) => { const k = (conta.get(porLocal ? x.gymId : null) ?? 0) + 1; conta.set(porLocal ? x.gymId : null, k); return k <= C.SESSOES_PARA_SUBIR; });
  delete S.pastOutra[exId];
}

export function suggestFor(it: C.PlanItem): { kg: number | null; reps: number; note: string } {
  const ex = EXB[it.exerciseId], h = historicoNaAcademia(it.exerciseId, lugarAtual());
  // #249 só sobe a carga com o topo confirmado em SESSOES_PARA_SUBIR treinos seguidos; antes disso a nota diz quantos faltam
  if (h.ultima && (C.medidaDe(it.exerciseId) === "tempo" || C.sessaoPorTempo(h.ultima))) return { kg: null, reps: it.reps[0], note: "" }; // #249 por tempo (do catálogo ou com segundos): sem progressão de reps
  if (h.ultima && ex) { const t = C.nextTarget(h.sessoes, it.reps, ex.inc); if (t) return { kg: t.kg, reps: t.reps, note: t.reason }; }
  // #248 primeira vez no aparelho nesta academia: a carga de outra é só estimativa (confira na 1ª série)
  const o = h.ultima ? null : S.pastOutra[it.exerciseId] ?? h.outra;
  const est = o ? C.sugerirDeOutraAcademia(it.exerciseId, o.sets, it.reps[1]) : null;
  if (est) return { kg: est.kg, reps: it.reps[0], note: est.note };
  // #74 o "como faz" do Meu treino atual (kg × reps) também vale como carga lembrada
  const sl = C.startLoad(it.exerciseId, [...(S.profile.remembered ?? []), ...C.lembradasDoTreino(S.profile.treinoAtual)], it.reps[1]);
  return { kg: sl.kg, reps: it.reps[0], note: sl.note };
}

let profileTimer: ReturnType<typeof setTimeout> | undefined;
let profileSeq = 0;
export function salvarPerfil(conta = S.account?.id ?? null) {
  // #185 A configuração e o progresso da Sua IA têm PATCHs próprios. O PUT mantém os valores do servidor.
  const { ia, iaGuia, ...data } = S.profile;
  // #630 `de`: de onde esta escrita parte; a próxima parte do que ela mandou (a ordem das chaves importa)
  return send("PUT", "/api/profile", { de: perfilSync.de, data: (perfilSync.de = data) }, conta);
}
/** Mudou o perfil: o treino já gerado NÃO se refaz sozinho; congela e fica "desatualizado" até o usuário regenerar. */
export function profileChanged(sync = true) {
  if (S.plan && !(S.session && !S.session.finishedAt)) {
    const act = C.planFreezeAction(S.ui.planFp, S.profile, { frozen: S.ui.locked, frozenByProfile: S.ui.planSource === "perfil" });
    if (act === "freeze") { S.ui.locked = true; S.ui.planSource = "perfil"; }
    else if (act === "unfreeze") { S.ui.locked = false; S.ui.planSource = undefined; }
  }
  if (sync) {
    clearTimeout(profileTimer); perfilSync.pendente = true;
    const n = ++profileSeq, conta = S.account?.id ?? null;
    // só libera o sync depois que o PUT terminou e se nenhuma edição nova entrou nesse meio-tempo
    profileTimer = setTimeout(() => { profileTimer = undefined; void salvarPerfil(conta).catch(() => {}).finally(() => { if (n === profileSeq) perfilSync.pendente = false; }); }, 600);
  }
}
/** #622 Envia já a edição que está no debounce (antes de uma correção, para ela não sair depois com o valor errado). */
export async function enviarPerfilPendente() {
  if (profileTimer === undefined) return;
  clearTimeout(profileTimer); profileTimer = undefined;
  const n = profileSeq;
  await salvarPerfil().catch(() => {});
  if (n === profileSeq) perfilSync.pendente = false;
}
/** Garante a base de comparação ANTES de qualquer mudança no perfil (demo, 1º acesso direto ao Perfil, recarregar). */
export function ensureBaseline() { if (!S.plan || !S.ui.planFp) { if (!(S.session && !S.session.finishedAt)) computePlan(); } }
/** Treino guardado foi gerado com um perfil diferente do de hoje (e não há treino em andamento). */
export const planIsStale = () => !!S.plan && S.ui.locked && !(S.session && !S.session.finishedAt) && C.isFingerprintStale(S.ui.planFp, S.profile);
/** "Regenerar" (perfil mudou): #121 refaz pela semana, a fonte única, e o treino de hoje passa a ser o novo dela
 *  (antes recalculava só no aparelho e o Começar ficava diferente do Hoje/Semana). */
export async function regeneratePlan() {
  const ok = await regenerar(false);
  if (ok) S.ui.planFp = C.planFingerprint(S.profile); // a semana nova foi feita com o perfil de hoje
  return ok;
}
let gymTimer: ReturnType<typeof setTimeout> | undefined;
export function gymChanged(g: { id: string; name: string; equipment: string[]; busyHours: string[] }) {
  S.ui.locked = false; clearTimeout(gymTimer);
  gymTimer = setTimeout(() => send("PUT", `/api/gyms/${encodeURIComponent(g.id)}`, { name: g.name, equipment: g.equipment, busyHours: g.busyHours }), 600);
}

export function addPain(p: { region: string; intensity: number; kind?: string; context?: string }) {
  const exercicios = C.exerciciosApontados(S.pains.find((x) => x.region === p.region) ?? {}, p); // #443 somam
  const row = { id: uid(), created_at: Date.now(), ...p, exercicios };
  S.pains = S.pains.filter((x) => x.region !== p.region).concat(row);
  send<{ id: string }>("POST", "/api/pains", { region: p.region, intensity: p.intensity, kind: p.kind, context: p.context }).then((r) => { if (r?.id) row.id = r.id; }).catch(() => {});
  S.ui.locked = false;
}

// ---------- comida (#28) ----------
// A estimativa local é a do core (a mesma do servidor); o Claude confere com a TACO depois (fonte "claude").
export const estimateFood = C.estimateFood;
export interface FoodRow { id: string; date: string; text: string; kcal: number | null; prot: number | null; meal: C.Meal | null; source: "local" | "claude"; confidence: string | null; /** #81 entrou pela IA conectada */ via?: "mcp" | null; createdAt?: number; /** número ajustado à mão */ manual?: boolean; bebida?: boolean; ml?: number | null; teor?: number | null; estimado?: boolean; bebidaDiario?: boolean;
  /** #573 carboidrato e gordura (g): só leitura a mais; null/ausente = sem o dado ("—"). O kcal nunca sai deles. */ carb?: number | null; gord?: number | null }
export interface ValoresRefeicao { kcal?: number; prot?: number }
export interface Template { id: string; name: string; meal: C.Meal | null; text: string; kcal: number | null; prot: number | null }
export interface DietHist { date: string; before: number; after: number; adjust: number; tdee: number | null; trendKgWeek: number | null; code: string; reason: string }
/** Estado da tela Comida que não é do perfil: refeições salvas, histórico das metas e pesos (tendência). */
export const DIET = { templates: [] as Template[], history: [] as DietHist[], weights: [] as C.WeightPoint[], loaded: false, /** por que a meta não mudou (sem dados, revisão recente) */ note: "", /** #81 Comida → Ajustes: aprovação da comida dita na conversa */ aprovacao: "sempre" as C.ComidaAprovacao,
  /** #115 Configurações de métricas como vieram do servidor (a tela Comida normaliza com o core: screens/comida/medias.ts) */ medias: null as unknown };
export const DEMO_PREF_COMIDA = { medias: "ciclo:demo:comida-medias", aprovacao: "ciclo:demo:comida-aprovacao" };
export const cargaDiet = { falhou: false };
/** #115 "não comi" (dia e refeição): conta 0 de verdade e não é completado pela média. */
export const NAOCOMI = { list: [] as { date: string; meal: C.Meal }[] };

export const foodRows = (): FoodRow[] => S.food as FoodRow[];
/** #247 o dia como conta: estimativa do app trocada pelo registro real da mesma refeição fica fora (regra do core). */
export const foodDoDia = (d: string): FoodRow[] => C.registrosQueContam(foodRows().filter((f) => f.date === d));
export const foodTotals = (d: string) => foodDoDia(d).reduce((a, f) => ({ kcal: a.kcal + (f.kcal ?? 0), prot: a.prot + (f.prot ?? 0) }), { kcal: 0, prot: 0 });
export const entries = (): C.FoodEntry[] => foodRows();

const alcool = new Map<string, C.AlcoolDia>();
const respostasAlcool = new Map<string, boolean | null>();
const diasComComida = new Set<string>();
export const alcoolNoDia = (date: string) => alcool.get(date);
export const diasAlcool = () => [...alcool.values()];
export function somarBebidas(date: string, novas: readonly C.RegistroBebida[]) {
  const dia = alcoolNoDia(date);
  if (!novas.length) return dia;
  return C.alcoolPorDia([], dia ? [dia, ...novas] : novas)[0];
}
export function acrescentarBebidas(date: string, novas: readonly FoodRow[]) {
  const ids = new Set(foodRows().map(f => f.id));
  const registros = novas.filter(f => !ids.has(f.id));
  if (!registros.length) return;
  const dia = somarBebidas(date, registros.map(f => ({ ...f, ml: f.ml ?? null })));
  S.food.push(...registros);
  if (dia) alcool.set(date, dia);
}
export function receberAlcool(dias: C.AlcoolDia[], from: string, to: string) {
  for (const d of alcool.keys()) if (d >= from && d <= to) alcool.delete(d);
  for (const d of dias) alcool.set(d.date, d);
}
export function recalcularAlcool(date: string) {
  const bebidas = foodRows().filter(f => f.date === date && f.bebida).map(f => ({ ...f, ml: f.ml ?? null }));
  const informada = respostasAlcool.get(date);
  const resposta = informada === undefined ? (alcool.get(date)?.alcohol === false ? false : null) : informada;
  const [dia] = C.alcoolPorDia([{ date, alcohol: resposta }], bebidas);
  alcool.set(date, dia);
}
export function responderAlcool(date: string, resposta: boolean | null) {
  const anterior = respostasAlcool.get(date) ?? null;
  respostasAlcool.set(date, resposta);
  if (diasComComida.has(date) || !SERVER) return recalcularAlcool(date);
  const dia = alcool.get(date);
  const temBebida = !!dia && (dia.ml != null || dia.kcal != null || (dia.alcohol === true && anterior !== true));
  alcool.set(date, { date, ml: null, kcal: null, estimado: false, ...dia, alcohol: temBebida ? true : resposta });
}
/** A resposta de álcool já dada para o dia (undefined = nunca respondida neste aparelho). Só leitura (#431: a água não pode apagá-la). */
export const respostaAlcool = (date: string) => respostasAlcool.get(date);
export function hidratarRespostaAlcool(date: string, resposta: boolean | null) {
  respostasAlcool.set(date, resposta);
}
export interface FoodResponse { entries: FoodRow[]; naoComi?: { date: string; meal: C.Meal }[]; alcool?: C.AlcoolDia[] }
export function receberComida(r: FoodResponse, from: string, to: string) {
  S.food = foodRows().filter(f => f.date < from || f.date > to).concat(r.entries);
  NAOCOMI.list = [...NAOCOMI.list.filter(n => n.date < from || n.date > to), ...(r.naoComi ?? [])];
  for (let d = from; d <= to; d = addDays(d, 1)) diasComComida.add(d);
  if (r.alcool) receberAlcool(r.alcool, from, to);
}

// ---------- base de alimentos pessoal (#43) ----------
export type ItemBase = C.Alimento & { usos: number };
/** A base pessoal (mais usados primeiro). Vence a base comum nos próximos registros. */
export const FOODBASE = { itens: [] as ItemBase[] };
const fromItem = (i: any): ItemBase | null => {
  const b = C.ALIMENTO_BY_KEY[i?.key] ?? C.proprioGravado(i ?? {}); if (!b) return null; // #763 alimento próprio
  return { ...b, nome: i.nome, kcal: i.kcal, prot: i.prot, carb: i.carb, gord: i.gord, unidades: i.unidades, fonte: i.fonte, usos: i.usos ?? 0 };
};
const sortBase = () => FOODBASE.itens.sort((a, b) => b.usos - a.usos);
/** Igual ao servidor: cada alimento reconhecido entra (ou soma um uso) na base pessoal. */
function lembrarLocal(partes: C.ParteReconhecida[]) {
  for (const k of new Set(partes.flatMap((p) => (p.key ? [p.key] : [])))) {
    const it = FOODBASE.itens.find((x) => x.key === k);
    if (it) it.usos++; else if (C.ALIMENTO_BY_KEY[k] && FOODBASE.itens.length < C.MAX_ITENS_PESSOAIS) FOODBASE.itens.push({ ...C.ALIMENTO_BY_KEY[k], usos: 1 });
  }
  sortBase();
}
/** Ajuste da pessoa (por 100 g e unidades): vale para os próximos registros, os antigos ficam. */
export function salvarAlimento(key: string, nome: string, m: C.Macros, unidades: C.Unidade[]) {
  const b = C.ALIMENTO_BY_KEY[key]; if (!b) return;
  const cur = FOODBASE.itens.find((x) => x.key === key);
  const it: ItemBase = { ...b, nome: nome || b.nome, kcal: m.kcal, prot: m.prot, carb: m.carb, gord: m.gord, unidades, fonte: "usuario", usos: cur?.usos ?? 0 };
  FOODBASE.itens = [...FOODBASE.itens.filter((x) => x.key !== key), it]; sortBase();
  send("PUT", `/api/food-items/${encodeURIComponent(key)}`, { nome: it.nome, kcal: m.kcal, prot: m.prot, carb: m.carb, gord: m.gord, unidades }).catch(() => {});
}
/** Volta para a base comum (TACO). */
export function voltarAlimento(key: string) {
  FOODBASE.itens = FOODBASE.itens.filter((x) => x.key !== key);
  send("DELETE", `/api/food-items/${encodeURIComponent(key)}`).catch(() => {});
}
export const estimarTexto = (text: string) => C.estimarComBase(text, FOODBASE.itens);
/** "Faltam X g / ~Y kcal" do dia e até 2 sugestões dos alimentos que a pessoa já come. */
export function faltaDoDia(d: string) {
  const t = foodTotals(d), diet = calc().diet;
  return C.faltaHoje({ kcal: diet.kcal, protein: diet.protein }, t, FOODBASE.itens);
}
export const hourNow = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date()));

export async function loadFood() {
  if (!SERVER) return seedDemoComida();
  try {
    await flush();
    const from = addDays(today, -13);
    const [r, b] = await Promise.all([api<FoodResponse>("GET", `/api/food?from=${from}&to=${today}`), api<{ itens: any[] }>("GET", "/api/food-items")]);
    receberComida(r, from, today);
    FOODBASE.itens = b.itens.flatMap((i) => { const x = fromItem(i); return x ? [x] : []; }); commit();
  } catch { /* offline: fica o que há */ }
}
let adaptTried = false;
export async function loadDiet() {
  if (!SERVER) return demoDiet();
  cargaDiet.falhou = false; commit();
  try {
    const r = await api<{ templates: any[]; history: DietHist[]; weights: C.WeightPoint[]; aprovacao?: C.ComidaAprovacao; medias?: unknown }>("GET", `/api/diet?date=${today}`);
    DIET.templates = r.templates; DIET.history = r.history; DIET.weights = r.weights; DIET.loaded = true; DIET.aprovacao = r.aprovacao ?? "sempre"; DIET.medias = r.medias ?? null;
    if (!adaptTried) { // o servidor só revisa 1× a cada 7 dias; abrir a tela várias vezes não muda nada
      adaptTried = true;
      const a = await api<{ changed: boolean; kcal: number; code: string; reason: string }>("POST", "/api/diet/adapt", { date: today });
      DIET.note = a.code === "sem_dados" || a.code === "sem_perfil" ? a.reason : "";
      if (a.changed) { S.profile.diet.kcal = a.kcal; const h = await api<{ history: DietHist[] }>("GET", `/api/diet?date=${today}`); DIET.history = h.history; }
    }
  } catch { cargaDiet.falhou = true; }
  commit();
}

/** #739 O registro ainda indo: a edição feita nesse meio-tempo espera o id do servidor. */
const envios = new WeakMap<FoodRow, Promise<unknown>>();
/** #739 o registro falhou ou ficou na fila: a linha só tem o id do aparelho, e um PUT com ele se perderia. */
const semId = new WeakSet<FoodRow>();
export const semIdDoServidor = (row: FoodRow) => semId.has(row);
/** O corpo do registro que foi para a fila → a linha: quando a fila entregar, o id definitivo chega a ela. */
const naFila = new WeakMap<object, FoodRow>();
aoEntregar((body, resposta) => {
  const row = naFila.get(body as object), id = (resposta as { id?: string } | null)?.id;
  if (row && id) { row.id = id; semId.delete(row); commit(); }
});
/** `meal` omitido = pela palavra do texto ou pela hora. Outras telas (caixa do Claude) chamam só com o texto. */
export function addFood(text: string, meal?: C.Meal | null, over?: { kcal: number | null; prot: number | null }, date = today, /** #739 chegou ou entrou na fila */ aoEnviar?: () => void) {
  if (meal === undefined) meal = C.guessMeal(text, hourNow());
  const e = estimarTexto(text), kcal = over ? over.kcal : e.kcal || null, prot = over ? over.prot : e.prot || null;
  lembrarLocal(e.partes);
  // #573 carb/gordura da mesma estimativa (com kcal/proteína dados, a estimativa do texto pode não ser o prato: fica sem o dado, como no servidor)
  const row: FoodRow = { id: uid(), date, text, kcal, prot, meal, source: "local", confidence: null, carb: over ? null : e.carb, gord: over ? null : e.gord };
  S.food.push(row);
  const corpo = { date, text, meal, ...(over ? { kcal: over.kcal, protein: over.prot } : {}) };
  naFila.set(corpo, row);
  envios.set(row, send<{ id: string; carb?: number | null; gord?: number | null }>("POST", "/api/food", corpo).then((r) => {
    if (r?.id) { row.id = r.id; if (r.carb !== undefined) row.carb = r.carb; if (r.gord !== undefined) row.gord = r.gord; } else if (SERVER) semId.add(row);
    commit();
    if (r || filaGravada()) aoEnviar?.(); // #739 fila só na memória (armazenamento cheio): o rascunho fica
  }).catch(() => { semId.add(row); }));
  return row;
}
/** Quantidades de bebida entram na Comida sem preencher uma refeição. */
export function adicionarBebida(date: string, text: string, medida: C.MedidaBebida) {
  const row: FoodRow = { id: uid(), date, text, ...medida, bebida: true, prot: 0,
    kcal: C.kcalBebida(medida.ml, medida.teor), meal: null, source: "local", confidence: null };
  const dia = alcoolNoDia(date);
  acrescentarBebidas(date, [row]);
  const proximo = alcoolNoDia(date);
  send<Partial<FoodRow>>("POST", "/api/food", { date, text, bebida: true, ...medida }).then(r => {
    if (r?.id) { Object.assign(row, r); commit(); }
  }).catch(() => {
    S.food = foodRows().filter(f => f !== row);
    if (diasComComida.has(date)) recalcularAlcool(date);
    else if (alcoolNoDia(date) === proximo) {
      if (dia) alcool.set(date, dia); else alcool.delete(date);
    }
    commit();
  });
}
export function editarBebida(row: FoodRow, text: string, medida?: C.MedidaBebida) {
  const antes = { ...row };
  Object.assign(row, { text, bebidaDiario: false, source: "local", confidence: null, ...(medida ? { ...medida, estimado: false,
    kcal: C.kcalBebida(medida.ml, medida.teor) } : {}) });
  recalcularAlcool(row.date);
  send<Partial<FoodRow>>("PUT", `/api/food/${encodeURIComponent(row.id)}`, { text, bebida: true, ...medida }).then(r => {
    if (r) { Object.assign(row, r); recalcularAlcool(row.date); commit(); }
  }).catch(async () => { Object.assign(row, antes); recalcularAlcool(row.date); commit(); await recarregarDiaComida(row.date); }); // #275 recusa: vale o que o servidor tem
}

/**
 * Edição otimista; resolve true se o servidor aceitou (ou ficou na fila offline). #264 recusa (409: a estimativa já foi trocada
 * pelo registro real em outro aparelho) desfaz a edição local e recarrega o dia.
 */
export function editFood(id: string, patch: { text?: string; meal?: C.Meal | null; kcal?: number | null; prot?: number | null }): Promise<boolean> {
  const row = foodRows().find((f) => f.id === id); if (!row) return Promise.resolve(false);
  const antes = { ...row }, body: Record<string, unknown> = {};
  if (patch.text !== undefined && patch.text !== row.text) {
    row.text = patch.text; const e = estimarTexto(patch.text); row.kcal = e.kcal || null; row.prot = e.prot || null; row.carb = e.carb; row.gord = e.gord; row.source = "local"; row.confidence = null; body.text = patch.text;
  }
  if (patch.meal !== undefined) { row.meal = patch.meal; body.meal = patch.meal; }
  if ((patch.kcal !== undefined && patch.kcal !== row.kcal) || (patch.prot !== undefined && patch.prot !== row.prot)) {
    if (patch.kcal != null) { row.kcal = patch.kcal; body.kcal = patch.kcal; }
    if (patch.prot != null) { row.prot = patch.prot; body.protein = patch.prot; }
    row.source = "local"; row.confidence = null; row.manual = true;
  }
  if (!Object.keys(body).length) return Promise.resolve(true);
  const desfazer = () => { Object.assign(row, antes, { id: row.id }); commit(); }; // o id pode ter chegado depois de `antes`
  const enviar = () => send<{ dia?: FoodRow[] }>("PUT", `/api/food/${encodeURIComponent(row.id)}`, body)
    .then((r) => { receberDiaComida(row.date, r?.dia); return true; })
    .catch(async () => { desfazer(); await recarregarDiaComida(row.date); return false; });
  const indo = envios.get(row);
  return indo ? indo.then(() => { if (!semId.has(row)) return enviar(); desfazer(); return false; }) : enviar();
}
/** #264 o dia de comida como está no servidor (troca o que o app tinha desse dia). */
export async function recarregarDiaComida(date: string) {
  try { receberComida(await api<FoodResponse>("GET", `/api/food?from=${date}&to=${date}`), date, date); commit(); } catch { /* offline: fica o que há */ }
}
/**
 * #247 o servidor devolve o dia como conta depois de apagar/editar: a estimativa que voltou (o real da refeição saiu)
 * aparece sem recarregar. Só acrescenta e atualiza por id: registro ainda a caminho do servidor nunca some.
 */
export function receberDiaComida(date: string, dia: readonly FoodRow[] | undefined) {
  if (!dia) return;
  const por = new Map(foodRows().map((f) => [f.id, f]));
  for (const x of dia) { if (x.date !== date) continue; const f = por.get(x.id); if (f) Object.assign(f, x); else S.food.push(x); }
  commit();
}
export function deleteFood(id: string) {
  const row = foodRows().find(f => f.id === id);
  S.food = foodRows().filter((f) => f.id !== id);
  if (row?.bebida) recalcularAlcool(row.date);
  send<{ dia?: FoodRow[] }>("DELETE", `/api/food/${encodeURIComponent(id)}`).then((r) => { if (row) receberDiaComida(row.date, r?.dia); }).catch(() => {
    if (row?.bebida) { S.food.push(row); recalcularAlcool(row.date); commit(); }
  });
}
/** `v` = o que o cartão mostrava (com a correção da pessoa). O que faltar sai da mesma estimativa da tela; prato desconhecido fica sem número. */
export function saveTemplate(name: string, text: string, meal: C.Meal | null, v: ValoresRefeicao = {}) {
  const e = estimarTexto(text), t: Template = { id: uid(), name, meal, text, kcal: v.kcal ?? (e.kcal || null), prot: v.prot ?? (e.prot || null) };
  DIET.templates.push(t);
  send<{ id: string }>("POST", "/api/meal-templates", { name, text, meal, ...(t.kcal != null ? { kcal: t.kcal } : {}), ...(t.prot != null ? { protein: t.prot } : {}) }).then((r) => { if (r?.id) t.id = r.id; commit(); }).catch(() => { DIET.templates = DIET.templates.filter((x) => x !== t); commit(); });
}
export function deleteTemplate(id: string) {
  DIET.templates = DIET.templates.filter((t) => t.id !== id);
  send("DELETE", `/api/meal-templates/${encodeURIComponent(id)}`).catch(() => {});
}


// ---------- demonstração (?demo): 3 semanas fictícias, só no aparelho ----------
const DEMO_HIST = "ciclo:v1:demo:dietHist";
const DEMO_DAYS: [string, number, number][][] = [
  [["café: 3 ovos, 2 pães e 1 whey", 610, 51], ["almoço: arroz, feijão e frango", 590, 58], ["jantar: macarrão e carne", 600, 50]],
  [["café: iogurte, aveia e banana", 300, 14], ["almoço: arroz, feijão e peixe", 520, 43], ["lanche: 2 whey e pão", 440, 52], ["jantar: batata e frango", 400, 48]],
  [["café: 2 ovos e pão", 280, 17], ["almoço: arroz, feijão e carne", 640, 53], ["jantar: arroz e frango", 450, 49]],
];
function seedDemoComida() {
  if (!FOODBASE.itens.length) { // base pessoal fictícia: o que o "dono da demo" mais come
    FOODBASE.itens = ([["ovo", 18], ["pao", 14], ["whey", 12], ["frango", 11], ["arroz", 10], ["feijao", 9], ["carne", 6], ["banana", 4]] as const).map(([k, usos]) => ({ ...C.ALIMENTO_BY_KEY[k], usos }));
  }
  if (S.food.length) {
    // Demonstrações abertas antes da migração ainda têm os registros históricos no navegador.
    for (const d of new Set(foodRows().filter(f => f.id.startsWith("bebida-")).map(f => f.date))) {
      S.food = C.marcarBebidaLegada(foodRows(), d);
    }
    for (const d of new Set(foodRows().filter(f => f.bebida).map(f => f.date))) recalcularAlcool(d);
    return;
  }
  const rows: FoodRow[] = [];
  for (let i = 0; i < 21; i++) {
    const date = addDays(today, -20 + i), skip = i % 9 === 4 && i < 20; // alguns dias sem registro: tudo bem faltar
    if (skip) continue;
    for (const [text, kcal, prot] of DEMO_DAYS[i % 3]) {
      const m = /^(café|almoço|lanche|jantar)/.exec(text)?.[1];
      const mac = C.estimarComBase(text, FOODBASE.itens); // #573 carb/gordura fictícios da base (o kcal da demo é o de sempre)
      rows.push({ id: `demo-${i}-${rows.length}`, date, text, kcal: Math.round(kcal * 1.45) + (i % 4) * 25, prot, carb: mac.carb, gord: mac.gord, meal: m === "café" ? "cafe" : m === "almoço" ? "almoco" : m === "lanche" ? "lanche" : m === "jantar" ? "jantar" : null, source: i % 2 ? "claude" : "local", confidence: i % 2 ? "media" : null });
    }
  }
  // Uma quantidade medida e um registro histórico estimado (ambos fictícios).
  for (const [i, text, ml, teor, estimado] of [[15, "Cerveja", 700, 5, false], [19, "Vinho", 150, 12, true]] as const) {
    rows.push({ id: `bebida-demo-${i}`, date: addDays(today, -20 + i), text, kcal: C.kcalBebida(ml, teor), prot: 0,
      meal: null, source: "local", confidence: null, bebida: true, ml, teor, estimado, bebidaDiario: estimado });
  }
  S.food = rows;
  for (const row of rows) if (row.bebida) recalcularAlcool(row.date);
  // #115 demonstração: um café marcado "não comi" (conta 0) e um dia sem café (completado pela média)
  NAOCOMI.list = [{ date: addDays(today, -3), meal: "cafe" }];
  S.food = S.food.filter((f) => !(f.date === addDays(today, -1) && f.meal === "cafe") && !(f.date === addDays(today, -3) && f.meal === "cafe"));
  commit();
}
function demoDiet() {
  DIET.note = "";
  DIET.medias = lsGet(DEMO_PREF_COMIDA.medias, null);
  DIET.aprovacao = lsGet(DEMO_PREF_COMIDA.aprovacao, "sempre");
  DIET.weights = Array.from({ length: 21 }, (_, i) => ({ date: addDays(today, -20 + i), kg: Math.round((71.8 + i * 0.035 + (i % 3 === 0 ? 0.3 : -0.1)) * 10) / 10 }));
  if (!DIET.templates.length) DIET.templates = [{ id: "t1", name: "Marmita", meal: "almoco", text: "arroz, feijão e frango", kcal: 590, prot: 58 }, { id: "t2", name: "Café padrão", meal: "cafe", text: "3 ovos, 2 pães e 1 whey", kcal: 610, prot: 51 }];
  DIET.history = lsGet<DietHist[]>(DEMO_HIST, []);
  if (!DIET.history.length) {
    const r = C.adaptiveTarget({ weights: DIET.weights, intake: C.foodAverages(entries(), addDays(today, -1), { kcal: 1, protein: 1 }, 21).days.filter((d) => d.logged), currentKcal: calc().diet.kcal, pace: calc().diet.pace, end: addDays(today, -1) });
    if (r.code !== "sem_dados") {
      DIET.history = [{ date: today, before: calc().diet.kcal, after: r.kcal, adjust: r.adjust, tdee: r.tdee, trendKgWeek: r.trendKgWeek, code: r.code, reason: r.reason }];
      S.profile.diet.kcal = r.kcal; lsSet(DEMO_HIST, DIET.history);
    }
  }
  DIET.loaded = true; commit();
}
