// Estado do Diário (#27, #42): check-ins e checkouts de 35 dias, lembrete (recap do período, "mais tarde") e exames.
// Servidor: /api/diario + /api/diario/abrir + /api/diario/recap. Demonstração: dados fictícios guardados só neste navegador.
import { cacheConfiavel } from "../store/dono.ts";
import { C, S, commit, dates, today } from "../store/index.ts";
import type { FoodRow } from "../store/regras.ts";
import { acrescentarBebidas, alcoolNoDia, hidratarRespostaAlcool, loadFood, receberAlcool, responderAlcool } from "../store/regras.ts";
import { SERVER, api, send } from "../api/index.ts";
import { addDays, lsGet, lsSet, uid } from "../util.ts";

export interface CheckoutCardio { type?: string; minutes?: number; steps?: number; intensity?: C.Intensity }
export interface Checkout {
  date: string; trained: boolean | null; cardio: CheckoutCardio | null; waterMl: number | null; alcohol: boolean | null; alcoholReported?: boolean | null;
  smoke: boolean | null; smokeQty: number | null; caffeineLate: boolean | null; mood: number | null; sleptWell: boolean | null; note: string | null;
  /** #124 justificativa opcional do "Treinou? → Não" (≤ 280); a IA lê como dado na revisão */
  motivoFalta?: string | null; source?: string;
}
export interface Lembrete { lastOpen: string | null; snoozedOn: string | null; absenceDays: number; absence: { from: string; to: string } | null; recap?: C.RecapPeriodo | null; hoje?: string }
export interface Marcador { nome: string; valor: string | number; unidade?: string; referencia?: string; status: "dentro" | "fora" | "sem_referencia" }
export interface Exame { id: string; label: string; createdAt: number; expiresAt: number; analyzedAt: number | null; status: "pendente" | "analisado" | "expirado"; summary: { data?: string; marcadores: Marcador[]; mudancas: string[]; aviso: string } | null; hasText: boolean }
export type CheckinVals = { sleepH: number; energy: number; soreness: number; stress: number; food: number; weightKg?: number | null; note?: string | null };

export const yesterday = addDays(today, -1);
export const D = {
  loaded: false, failed: false,
  checkins: {} as Record<string, CheckinVals>, checkouts: {} as Record<string, Checkout>,
  reminder: { lastOpen: null, snoozedOn: null, absenceDays: 2, absence: null, recap: null } as Lembrete,
  exams: [] as Exame[],
  /** #199 "Treinou?" (presença ∪ sessão) e cardio total de cada dia, mesmo sem checkout: a mesma conta de Hoje e da Evolução */
  dias: {} as Record<string, { treinou: boolean | null; cardioMin: number | null }>,
  /** dia aberto nos cartões de check-in/checkout (o calendário troca) */
  sel: today,
};

/** #576 A linha criada só pelo +250 ml da Comida (origem "resumo", a água é o ÚNICO dado: "treinou", nota, humor etc. vazios): não conta como check-out feito para o lembrete. */
export const soAgua = (c: Checkout | undefined) => !!c && c.source === "resumo" && c.waterMl != null && c.trained == null && c.cardio == null && c.alcoholReported == null && c.smoke == null && c.caffeineLate == null && c.mood == null && c.sleptWell == null && !c.note && !c.motivoFalta;
export const emptyCheckout = (date: string): Checkout => ({ date, trained: null, cardio: null, waterMl: null, alcohol: null, smoke: null, smokeQty: null, caffeineLate: null, mood: null, sleptWell: null, note: null, motivoFalta: null });
/** check-in do dia: a semana do /api/state manda; o resto vem do Diário. */
export const checkinOf = (d: string): CheckinVals | undefined => S.week.checkins[d] ?? D.checkins[d];
/** Dia do diário (vira às 07:00). Servidor: o que o /abrir respondeu; demo: a "quinta" fictícia. */
export const hojeDiario = () => (SERVER ? D.reminder.hoje ?? C.diaDoDiario(Date.now()) : today);
/** Recap pendente (um por vez). */
export const recapPendente = (): C.RecapPeriodo | null => D.reminder.recap ?? (D.reminder.absence ? C.mergeRecap(D.reminder.absence, null) : null);

// ---------- "vai treinar hoje?" (resposta do dia, só neste aparelho) ----------
const TK = (d: string) => `ciclo:v1:treinar:${d}`;
export const respostaTreino = (d = hojeDiario()) => (cacheConfiavel() ? lsGet<string | null>(TK(d), null) : null); // #739
export function responderTreino(v: "sim" | "nao", d = hojeDiario()) { lsSet(TK(d), v); commit(); }

// ---------- demonstração ----------
const LK = "ciclo:v2:demo:diario"; // v2 (#42): o demo já abre com o recap do fim de semana pendente
function saveDemo() { if (!SERVER) lsSet(LK, { checkins: D.checkins, checkouts: D.checkouts, reminder: D.reminder, exams: D.exams }); }
function seedDemo() {
  const co = (date: string, o: Partial<Checkout>): Checkout => ({ ...emptyCheckout(date), source: "app", ...o });
  D.checkouts = {
    [dates[0]]: co(dates[0], { trained: true, waterMl: 2500, alcohol: false, smoke: false, caffeineLate: false, mood: 4, cardio: { type: "Running_Treadmill", minutes: 25 } }),
    [dates[1]]: co(dates[1], { trained: true, waterMl: 2000, alcohol: true, smoke: false, caffeineLate: true, mood: 3 }),
    [addDays(dates[0], -2)]: co(addDays(dates[0], -2), { trained: false, alcohol: true, waterMl: 1500, mood: 3, note: "Churrasco de domingo (fictício)", source: "claude" }),
  };
  for (let i = 3; i < 20; i += 2) { const d = addDays(dates[0], -i); D.checkins[d] = { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0 }; if (i % 4 === 1) D.checkouts[d] = co(d, { trained: i % 3 === 0, alcohol: i % 5 === 0, waterMl: 2000, mood: 4 }); }
  // recap do fds pendente (sexta a domingo antes da semana fictícia) para mostrar o fluxo
  D.reminder = { ...D.reminder, absence: { from: addDays(dates[0], -3), to: addDays(dates[0], -1) }, recap: { kind: "fds", from: addDays(dates[0], -3), to: addDays(dates[0], -1) } };
  D.exams = [{ id: "ex-demo", label: "Exame de sangue (fictício)", createdAt: Date.now() - 3 * 864e5, expiresAt: Date.now() + 4 * 864e5, analyzedAt: Date.now() - 2 * 864e5, status: "analisado", hasText: false,
    summary: { data: addDays(today, -10), marcadores: [
      { nome: "Vitamina D", valor: 22, unidade: "ng/mL", referencia: "30–100", status: "fora" },
      { nome: "Ferritina", valor: 140, unidade: "ng/mL", referencia: "30–400", status: "dentro" },
      { nome: "Glicemia de jejum", valor: 88, unidade: "mg/dL", referencia: "70–99", status: "dentro" },
      { nome: "TSH", valor: 2.1, unidade: "mUI/L", referencia: "0,4–4,0", status: "dentro" }],
      mudancas: ["Vitamina D abaixo da referência do laudo: vale conversar com o médico. O treino segue como está."], aviso: C.EXAM_AVISO } }];
}

let demoCarregando: Promise<void> | undefined;
async function carregarDemoDiario() {
  const v = lsGet<any>(LK, null);
  if (v) Object.assign(D, { checkins: v.checkins ?? {}, checkouts: v.checkouts ?? {}, reminder: { ...D.reminder, ...(v.reminder ?? {}) }, exams: v.exams ?? [] });
  else { seedDemo(); saveDemo(); }
  await loadFood();
  // Mantém o diário fictício de quem abriu a demo antes do campo booleano.
  for (const c of Object.values(D.checkouts)) {
    if (typeof c.alcohol === "number") {
      const legado = c.alcohol;
      c.alcohol = legado > 0;
      // Mesma regra da migration 0197 do Worker (core): sem duplicar a bebida do recap antigo.
      S.food = C.migrarBebidaLegada(S.food as FoodRow[], c.date, legado, base => ({ ...base, meal: null, source: "local" as const, confidence: null }));
    }
    responderAlcool(c.date, c.alcoholReported === undefined ? c.alcohol : c.alcoholReported);
  }
  saveDemo(); D.loaded = true; commit();
}

// ---------- carga ----------
/** Ao abrir o app: marca a abertura (dias sem abrir) e carrega 35 dias. Erro de rede não quebra a tela. */
export async function bootDiario() {
  if (!SERVER) return demoCarregando ??= carregarDemoDiario();
  try { D.reminder = await api<Lembrete>("POST", "/api/diario/abrir", { today }); } catch { /* offline: segue com o que tiver */ }
  await loadDiario();
}
export async function loadDiario() {
  if (!SERVER) return;
  try {
    const from = C.diarioDesde(today); // #254 inclui os 7 dias antes do calendário (média da água)
    const r = await api<{ checkins: (CheckinVals & { date: string })[]; checkouts: Checkout[]; alcool: C.AlcoolDia[]; reminder: Lembrete; exams: Exame[];
      registrosDia?: { date: string; treinou: boolean | null; cardioMin: number | null }[] }>(
      "GET", `/api/diario?from=${from}&to=${today}`);
    D.checkins = Object.fromEntries(r.checkins.map(({ date, ...c }) => [date, c]));
    D.checkouts = Object.fromEntries(r.checkouts.map((c: Checkout) => [c.date, c]));
    D.dias = Object.fromEntries((r.registrosDia ?? []).map(({ date, ...x }) => [date, x]));
    receberAlcool(r.alcool ?? C.alcoolPorDia(r.checkouts, []), from, today);
    for (const c of r.checkouts) hidratarRespostaAlcool(c.date, c.alcoholReported === undefined ? c.alcohol : c.alcoholReported);
    D.reminder = { ...r.reminder, hoje: D.reminder.hoje }; D.exams = r.exams; D.loaded = true; D.failed = false;
  } catch { D.failed = true; }
  commit();
}

// ---------- escrita (otimista; sem rede, entra na fila do app) ----------
/** #740 Devolve o mesmo que `saveCheckout`: só "ok" é salvo de verdade; "fila" está neste aparelho, à espera do servidor. */
export function saveCheckin(date: string, v: CheckinVals): Promise<"ok" | "fila" | "erro"> {
  const antes = D.checkins[date], semana = S.week.checkins[date];
  D.checkins[date] = v;
  if (dates.includes(date)) S.week.checkins[date] = v;
  saveDemo(); commit();
  if (!SERVER) return Promise.resolve("ok");
  return send("PUT", `/api/checkin/${date}`, { sleepH: v.sleepH, energy: v.energy, soreness: v.soreness, stress: v.stress, food: v.food, weightKg: v.weightKg ?? null, note: v.note?.trim().slice(0, 500) || null }).then((r) => (r === null ? "fila" : "ok"), () => {
    if (D.checkins[date] === v) { // #740 recusado: volta o que o servidor tem; o que a pessoa marcou segue no rascunho da tela (#739, lib/store/rascunhos)
      if (antes) D.checkins[date] = antes; else delete D.checkins[date];
      if (semana) S.week.checkins[date] = semana; else delete S.week.checkins[date];
      commit();
    }
    return "erro" as const;
  });
}

/** Grava o checkout (local na hora, servidor em seguida). #517 devolve como o servidor respondeu: "ok" (PUT confirmado; no demo, sempre),
 *  "fila" (sem rede: sai quando voltar) ou "erro" (o servidor recusou; o aviso já saiu pelo toast de erro HTTP). */
export function saveCheckout(co: Checkout): Promise<"ok" | "fila" | "erro"> {
  const c = { ...co, motivoFalta: C.motivoAoSalvar(co.trained, co.motivoFalta) }; // #124 só no "não treinou"
  const alcohol = c.alcoholReported === undefined ? c.alcohol : c.alcoholReported;
  responderAlcool(c.date, alcohol);
  D.checkouts[c.date] = { ...c, alcohol: alcoolNoDia(c.date)?.alcohol ?? alcohol, alcoholReported: alcohol, source: "app" };
  D.dias[c.date] = { cardioMin: D.dias[c.date]?.cardioMin ?? null, treinou: c.trained }; // #199 o servidor confere (treino gravado vence)
  // o cardio do checkout entra no resumo da semana (mesmo id do servidor: ck-<data>)
  const e = C.checkoutCardioEntry(c.date, c.cardio);
  S.week.cardio = S.week.cardio.filter((x) => x.id !== `ck-${c.date}`).concat(e && dates.includes(c.date) ? [e] : []);
  saveDemo(); commit();
  const { date, alcoholReported: _relato, source: _s, ...body } = c;
  if (!SERVER) return Promise.resolve("ok");
  return send("PUT", `/api/checkout/${date}`, { ...body, alcohol }).then((r) => (r === null ? "fila" : "ok"), () => "erro" as const);
}

/** "Mais tarde": some até o próximo dia do diário (amanhã 07:00). */
export function snooze() { const d = hojeDiario(); D.reminder = { ...D.reminder, snoozedOn: d }; saveDemo(); commit(); send("PUT", "/api/diario/lembrete", { snoozedOn: d }).catch(() => {}); }
/** "Pular este período". */
export function dismissAbsence() { D.reminder = { ...D.reminder, absence: null, recap: null }; saveDemo(); commit(); send("PUT", "/api/diario/lembrete", { dismissAbsence: true }).catch(() => {}); }

// ---------- recap do período (#42) ----------
export interface RecapDia { date: string; alcohol?: boolean | null; bebidasAdicionar?: (C.MedidaBebida & { id: string })[]; smoke?: boolean | null; smokeQty?: number | null; sleptWell?: boolean | null; trained?: boolean | null; cardio?: { type: string; minutes: number } | null }
export interface RecapRefeicao { date: string; meal: C.Meal; text?: string; naoLembro?: boolean }
export interface RecapBody { from: string; to: string; dias?: RecapDia[]; refeicoes?: RecapRefeicao[]; texto?: string | null }
/** Otimista (faixa some e calendário/Comida atualizam na hora); no servidor, recarrega a Comida depois. */
export async function saveRecap(b: RecapBody) {
  for (const d of b.dias ?? []) {
    const cur = D.checkouts[d.date] ?? { ...emptyCheckout(d.date), source: "resumo" };
    const alcohol = d.bebidasAdicionar?.length ? true : d.alcohol;
    if (alcohol != null) responderAlcool(d.date, alcohol);
    acrescentarBebidas(d.date, (d.bebidasAdicionar ?? []).map(m => ({ ...m, date: d.date, text: "Bebida", bebida: true, bebidaDiario: true,
      kcal: C.kcalBebida(m.ml, m.teor), prot: 0, meal: null, source: "local", confidence: null })));
    D.checkouts[d.date] = {
      ...cur, trained: d.trained ?? cur.trained, sleptWell: d.sleptWell ?? cur.sleptWell, smoke: d.smoke ?? cur.smoke, smokeQty: d.smoke == null ? cur.smokeQty : d.smoke ? d.smokeQty ?? 1 : null,
      alcohol: alcoolNoDia(d.date)?.alcohol ?? cur.alcohol, alcoholReported: alcohol ?? cur.alcoholReported,
      cardio: d.cardio ?? cur.cardio,
    };
    if (d.trained != null) D.dias[d.date] = { cardioMin: D.dias[d.date]?.cardioMin ?? null, treinou: d.trained };
    if (d.trained != null && dates.includes(d.date) && !S.week.attendance[d.date]) S.week.attendance[d.date] = d.trained ? "fui" : "nao_fui";
  }
  for (const r of b.refeicoes ?? []) {
    if (S.food.some((f: any) => f.date === r.date && f.meal === r.meal && !f.bebida)) continue; // #264 igual ao Worker: bebida não é a refeição
    const t = r.text?.trim() ?? "", est = t ? C.estimateFood(t) : { kcal: 0, prot: 0 };
    S.food = S.food.concat({ id: `recap-${uid()}`, date: r.date, text: t || "Não lembro (estimativa)", kcal: est.kcal || C.estimativaRefeicao(r.meal, S.food as any), prot: est.prot || null, meal: r.meal, source: "local", confidence: "estimativa" });
  }
  const txt = b.texto?.trim();
  if (txt) { const cur = D.checkouts[b.to] ?? { ...emptyCheckout(b.to), source: "resumo" }; D.checkouts[b.to] = { ...cur, note: !cur.note ? txt : cur.note.includes(txt) ? cur.note : `${cur.note} · ${txt}`.slice(0, 1000) }; }
  D.reminder = { ...D.reminder, absence: null, recap: null }; saveDemo(); commit();
  const salvo = await send("POST", "/api/diario/recap", { ...b, texto: txt || null });
  if (salvo) { await loadFood(); await loadDiario(); }
}

export async function addExam(label: string, text: string) {
  const now = Date.now();
  if (!SERVER) {
    D.exams = [{ id: uid(), label: label || "Exame", createdAt: now, expiresAt: C.examExpiresAt(now), analyzedAt: null, status: "pendente", summary: null, hasText: true }, ...D.exams];
    saveDemo(); commit(); return;
  }
  await api("POST", "/api/exames", { label, text });
  await loadDiario();
}
export async function removeExam(id: string) {
  await send("DELETE", `/api/exames/${encodeURIComponent(id)}`); // só sai da lista depois do OK: recusa (500) mantém o exame
  D.exams = D.exams.filter((e) => e.id !== id); saveDemo(); commit();
}
