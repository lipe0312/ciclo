// Estado global do app (mutável, como no app.js do M0) + re-render por assinatura.
// Telas leem `S` direto e chamam `commit()` depois de mudar algo. Campos novos do /api/state são tolerados.
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { aoTrocarDeConta, cacheConfiavel, confirmarConta, podeGuardarCache } from "./dono.ts";
import { marcaAtual, sessaoAtual } from "./reter.ts";
import { aoVoltar } from "../ciclo-vida/index.ts";
import { SERVER, api, destaConta, parado, perfilDaConta, queue, recarga, rotaPublica, send, souContaAdmin, souContaEmRevisao } from "../api/index.ts";
import { planoSalvando } from "./plano-sessao.ts";
import { marcarVersao } from "../atualizar/index.ts";
import { addDays, clone, isoDate, lsGet, lsSet } from "../util.ts";

export { C };
export const realToday = isoDate();
export const today = SERVER ? realToday : addDays(C.mondayOf(realToday), 3); // demo: "quinta" fictícia
export const monday = C.mondayOf(today);
export const dates = C.weekDates(monday);

/** O perfil padrão e a validação vivem no core (o servidor usa a mesma regra). O padrão é só da demonstração. */
export const DEFAULT_PROFILE = C.DEFAULT_PROFILE;
/** #71 No servidor, resposta não dada é `null`/`""`/lista vazia (C.perfilVazio); nunca o padrão de outra pessoa. */
export type Profile = C.PerfilApp;
export interface Gym { id: string; name: string; equipment: string[]; busyHours: string[]; kind?: C.PlaceKind; address?: string | null; lat?: number | null; lng?: number | null }
/** Foto/vídeo da regulagem de um aparelho de um lugar (#26). `url` só existe depois de enviada (ou no demo, em memória). */
export interface GymMedia { id: string; kind: "foto" | "video"; equipmentId: string; gymId: string; note: string | null; url?: string }
export const DEFAULT_GYMS: Gym[] = [
  { id: "acad1", name: "Academia 1", kind: "academia", equipment: C.EQUIPMENT.map((e) => e.id).filter((e) => !["hack", "kettle", "scott", "roscamaq", "tricmaq", "pantsent"].includes(e)), busyHours: ["18-20"] },
  { id: "acad2", name: "Academia 2", kind: "academia", equipment: ["halteres", "banco", "polia", "puxador", "legpress", "extensora", "flexora", "barrafixa"], busyHours: [] },
  { id: "casa", name: "Casa", kind: "casa", equipment: ["halteres", "elastico", "barrafixa"], busyHours: [] },
];

const DEMO_PERSONALIZADO: C.ExercicioPersonalizado = { id: "cus_demo0000000a", nome: "Elevação Y no banco inclinado", musculo: "ombro", aparelho: "halteres",
  descricao: "De bruços no banco a 30°, braços estendidos. Sobe os halteres em Y até a linha da orelha, segura 1 s e desce devagar.", videoUrl: "https://www.youtube.com/watch?v=aaaaaaaaaaa", criadoPor: "ia" }; // vídeo fictício

export const S = {
  // #71 servidor: começa vazio (offline no 1º acesso não mostra o padrão do dono); demo: os dados fictícios de sempre
  profile: (SERVER ? C.perfilVazio() : clone(DEFAULT_PROFILE)) as Profile, gyms: clone(DEFAULT_GYMS),
  week: { done: {} as Record<string, number>, freq: {} as Record<string, number>, attendance: {} as Record<string, string>, checkins: {} as Record<string, any>, sessions: [] as any[],
    /** cardio da semana (resumo: C.cardioWeekSummary) */ cardio: [] as C.CardioEntry[] },
  pains: [] as any[], inbox: [] as any[], food: [] as any[], media: {} as Record<string, any>, gymMedia: [] as GymMedia[], history: {} as Record<string, C.SetLog[]>,
  /** #248 a última sessão de cada academia, só nos exercícios por academia (máquina e polia); o app escolhe pela academia do treino */
  historyGym: {} as Record<string, C.SessaoLugar[]>,
  /** #249 as últimas sessões dos exercícios que NÃO são por academia (halter, barra, peso do corpo): a regra do topo seguido conta nelas */
  historyRecent: {} as Record<string, C.SessaoLugar[]>,
  /** #248 sem histórico na academia do treino: a última sessão de outra academia, só para estimar a carga */
  pastOutra: {} as Record<string, { gymId: string | null; sets: C.SetLog[] }>,
  /** últimas sessões de cada exercício (mais recente primeiro): médias, "última vez" e melhor marca do modo treino */
  past: {} as Record<string, C.SetLog[][]>, measures: [] as any[], edits: [] as any[],
  /** #107 exercícios personalizados da conta (id cus_ → exercício). Demo: um fictício para ver a tela. */
  personalizados: (SERVER ? {} : { [DEMO_PERSONALIZADO.id]: DEMO_PERSONALIZADO }) as Record<string, C.ExercicioPersonalizado>,
  features: { ai: false, media: false } as Record<string, boolean>,
  /** campos de outras frentes (contas multiusuário); opcionais */
  account: null as any, onboarding: null as any,
  plan: null as C.DayPlan | null, session: null as any,
  ui: {
    daysLeft: 1, minutes: 60, gymId: null as string | null, focus: [] as C.MuscleId[], crowded: false, mode: "normal" as C.Mode, format: "tradicional",
    swapsToday: {} as Record<string, string>, locked: false, planSource: undefined as string | undefined, minutesSet: false,
    /** #121 assinatura do último treino de hoje que veio da fonte única (a semana): mudou lá → o aparelho troca */
    treinoVisto: null as string | null,
    /** #122 aviso na sessão quando o treino do dia mudou no meio dela (o que entrou, saiu ou ficou como "trocado") */
    avisoSessao: null as string | null,
    ckDate: today, perfilSec: null as string | null, cat: "todos", gymTab: "acad1", bodyView: "frente", promptCat: "Hoje",
    tierOverride: null as string | null, planFp: null as string | null, inboxDraft: "", foodDraft: "", editDraft: null as any, fb: null as any,
  },
};
export type State = typeof S;
perfilDaConta.atual = () => S.account?.id ?? null;

// ---------- re-render ----------
const subs = new Set<() => void>();
/** #71 Perfil para calcular (metas, volume, cardio): o não respondido vira valor técnico. Nunca para mostrar como resposta. */
export const calc = () => C.perfilCalculo(S.profile);
export function commit() { saveLocal(); subs.forEach((f) => f()); }
export function useStore() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return S;
}

// ---------- persistência local ----------
const LS = "ciclo:v1";
const key = () => LS + (SERVER ? ":srv" : ":demo") + ":" + today;
/** #522 A sessão aberta não mora na chave diária: começada antes da meia-noite, ela (com a mini-barra e o descanso) sobrevive à troca de
 *  data até terminar ou fechar sozinha (2 h). Uma por aparelho, como a chave diária. */
const keySessao = () => LS + (SERVER ? ":srv" : ":demo") + ":sessao";
const sessaoViva = (s: any) => !!s && !s.finishedAt && C.resolveSession(s, Date.now()).status !== "fechado_auto";
/** O que do `S.ui` pode ir para a chave diária do aparelho (ela NÃO é por conta): lista explícita, campo novo fica de fora até alguém incluí-lo aqui.
 *  Rascunho com dado de saúde não mora aqui: o que volta depois de recarregar vai para ./rascunhos.ts, preso à conta e com prazo (#739: check-in,
 *  checkout, recap e Comida; #757: nota de dor e mensagem do Chat). Exceção: a resposta de dor articular do fim do treino (`fb.joint`) volta
 *  com a sessão do dia e sai dos dias anteriores na abertura seguinte. O do Chat (`inboxDraft`) não entra aqui: a tela dele o guarda lá. */
const UI_PERSISTE = ["daysLeft", "minutes", "gymId", "focus", "crowded", "mode", "format", "swapsToday", "locked", "planSource", "minutesSet", "treinoVisto",
  "ckDate", "cat", "gymTab", "bodyView", "promptCat", "tierOverride", "planFp", "editDraft", "fb"] as const;
export function uiPersistivel(ui: Record<string, any>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of UI_PERSISTE) if (ui[k] !== undefined) out[k] = ui[k];
  return out;
}
export function saveLocal() {
  if (!podeGuardarCache(S.account?.id)) return; // #739 conta por confirmar: o que está guardado pode ser de outra pessoa
  const keep: Record<string, unknown> = { ui: uiPersistivel(S.ui), session: S.session, plan: S.ui.locked ? S.plan : null, past: S.past, pastOutra: S.pastOutra };
  if (!SERVER) Object.assign(keep, { profile: S.profile, gyms: S.gyms, week: S.week, pains: S.pains, inbox: S.inbox, food: S.food, media: S.media, measures: S.measures, edits: S.edits, history: S.history, historyRecent: S.historyRecent, historyGym: S.historyGym });
  lsSet(key(), keep);
  lsSet(keySessao(), sessaoViva(S.session) ? S.session : null);
}
/** #522 Virou o dia com o treino aberto: a chave nova não tem a sessão; ela vem da chave própria (se ainda vale). */
function adotarSessaoViva() {
  const s = lsGet<any>(keySessao(), null);
  if (sessaoViva(s) && (!S.session || S.session.id === s.id || S.session.finishedAt)) S.session = s;
}
// #739 a resposta de dor articular só vale no dia: os anteriores a perdem na abertura do app (o envio por fazer está na fila, não aqui)
if (SERVER) try {
  for (let i = localStorage.length; i--;) {
    const k = localStorage.key(i)!;
    if (!/^ciclo:v1:srv:\d{4}-\d\d-\d\d$/.test(k) || k === key()) continue;
    const v = lsGet<any>(k, null);
    const fbs = [v?.ui?.fb, v?.session?.feedback].filter((f) => f && "joint" in f);
    for (const f of fbs) delete f.joint;
    if (fbs.length) lsSet(k, v);
  }
} catch { /* sem storage */ }
// #739 entrou outra conta neste aparelho: o que veio do cache da anterior sai da memória
const UI_INICIAL = JSON.stringify(S.ui);
// Só na página que ainda não tinha conta: depois disso, o que está na memória é da própria conta (sessão, feedback, série recusada).
aoTrocarDeConta((paginaNova) => { if (paginaNova) { Object.assign(S, { session: null, plan: null, past: {}, pastOutra: {} }); Object.assign(S.ui, JSON.parse(UI_INICIAL)); } });
export function loadLocal() {
  if (!cacheConfiavel()) return false;
  const v = lsGet<Record<string, any> | null>(key(), null);
  if (!v) { adotarSessaoViva(); return false; }
  for (const k of Object.keys(v)) if (v[k] != null) (S as any)[k] = k === "ui" ? { ...S.ui, ...v.ui } : k === "profile" ? { ...clone(DEFAULT_PROFILE), ...v.profile } : v[k];
  S.week.cardio ??= []; // cópias salvas antes do cardio não têm o campo
  const { weightKg, heightCm, age } = S.profile;
  perfilSync.de = { weightKg, heightCm, age }; // #630 sem sinal, a escrita parte do que o aparelho mostra
  adotarSessaoViva();
  return true;
}

// #71 rascunho dos Primeiros passos: só as telas sob demanda usam, por isso fica fora do JS inicial
export { mesclarRascunho, rascunhoPP } from "./rascunho.ts";

// ---------- servidor ----------
/** #93 perfil editado no aparelho e ainda não enviado (debounce do PUT): o sync não pode trocar S.profile por baixo da tela. */
/** #630 `de`: peso, altura e idade de onde a próxima escrita parte (o servidor só grava se o salvo ainda for isto). */
// #739 Página aberta sem sinal depois de um login: sem a resposta do servidor a fila fica parada; quando o app ou a rede voltam,
// pergunta a conta. Só passa a ouvir depois de um pedido que falhou retido.
let esperaVolta: (() => void) | undefined;
function perguntarNaVolta() {
  esperaVolta ??= aoVoltar(() => {
    if (cacheConfiavel() || rotaPublica() || souContaAdmin() || souContaEmRevisao()) return;
    void (S.account?.id ? soltarSePassou() : loadServer().then(commit)).catch(() => {});
  });
}
/** A aba logada que só passou por #entrar/#convite (marca 1) pergunta a conta ao voltar: sendo a mesma, a retenção sai sem recarregar. */
async function soltarSePassou() {
  const marca = marcaAtual(), sessao = sessaoAtual(), conta = S.account?.id;
  if (marca !== 1 || !conta || rotaPublica() || souContaAdmin()) return;
  const r = await api<{ account?: { id?: string } }>("GET", "/api/account");
  if (sessaoAtual() !== sessao || r?.account?.id !== conta) return;
  confirmarConta(conta, false, marca); commit();
}
if (typeof addEventListener === "function") addEventListener("hashchange", () => { void soltarSePassou().catch(perguntarNaVolta); });

/** #630 `abertos`: o que o servidor recusou e espera a escolha da pessoa. #646 `lido`: quando o servidor leu o perfil que está na tela. */
export const perfilSync: { pendente: boolean; revisaoIa: number; revisoesGuia: Partial<Record<C.GuiaId, number>>; de?: Record<string, unknown>; abertos?: C.Conflito[]; lido?: number } = { pendente: false, revisaoIa: 0, revisoesGuia: {} };

export async function loadServer() {
  void import("@ciclo/core/sessao-dia").catch(() => {}); // #122 fica no cache do aparelho para o Começar funcionar sem sinal
  const { revisaoIa, revisoesGuia } = perfilSync;
  const marca = marcaAtual(), sessao = sessaoAtual(); // #739 login com este pedido no ar: a resposta é velha
  // #765 edição do treino de hoje ainda na fila: a resposta traz o de antes dela (vista antes do GET: a fila sobe logo depois dele).
  // Recusada ou sem mais tentativas não conta: senão esconderia para sempre o que o Chat ou outro aparelho mudou.
  const diaNaFila = queue.some((q) => (q.path === `/api/day-plan/${today}` || q.path === "/api/plan-edits") && destaConta(q) && !q.falha && !parado(q));
  const st = await api("GET", `/api/state?date=${today}`).catch((e: unknown) => { if (!cacheConfiavel()) perguntarNaVolta(); throw e; });
  // Outra aba trocou o login: descarta timers, folhas e rascunhos em memória antes de adotar o perfil da nova conta.
  if (S.account?.id && S.account.id !== st.account?.id) { location.reload(); return; }
  if (sessaoAtual() !== sessao) { if (!S.account?.id && !rotaPublica()) recarga.app(); return; } // #739 de antes de uma sessão nova: descartada
  // #739 mesma conta de antes do login: volta o que era dela. Só em página que ainda não tem nada na tela (senão a cópia velha a cobriria)
  if (confirmarConta(st.account?.id, !S.account?.id, marca) === "liberada" && !S.session) loadLocal();
  marcarVersao(st.contaVersao); // #114 a versão da conta que estes dados refletem (lida no servidor antes deles)
  // #62/#71: conta nova = vazia. O perfil é o rascunho salvo sobre o vazio (+ o que veio do cadastro); nada do DEFAULT_PROFILE por baixo.
  // Respostas ainda na fila offline (PATCH dos Primeiros passos) entram por cima, para recarregar sem sinal não "desfazer" o passo.
  // Por cima de tudo, o rascunho do passo em andamento (gravado no aparelho a cada toque): recarregar no meio do passo não perde nada.
  const perfil = await import("../api/perfil.ts").then((m) => m.montar(st)); // #630 fila e rascunho por cima (e o `de`)
  // #93 edição no debounce vence o GET. #185 um ACK posterior ao início do GET prevalece só no campo salvo.
  if (!perfilSync.pendente) {
    perfilSync.lido = st.lidoEm;
    if (revisaoIa !== perfilSync.revisaoIa) perfil.ia = S.profile.ia;
    if (revisoesGuia !== perfilSync.revisoesGuia) {
      for (const guia of Object.keys(perfilSync.revisoesGuia) as C.GuiaId[]) {
        const atual = S.profile.iaGuia?.[guia];
        if (atual && revisoesGuia[guia] !== perfilSync.revisoesGuia[guia]) (perfil.iaGuia ??= {})[guia] = atual;
      }
    }
    S.profile = perfil;
  }
  S.gyms = st.gyms ?? [];
  S.features = st.features ?? S.features;
  S.account = st.account ?? null; S.onboarding = st.onboarding ?? null;
  const w = st.week ?? {};
  S.week = {
    done: w.done ?? {}, freq: w.freq ?? {},
    attendance: Object.fromEntries((w.attendance ?? []).map((a: any) => [a.date, a.status])),
    checkins: Object.fromEntries((w.checkins ?? []).map((c: any) => [c.date, { sleepH: c.sleep_h, energy: c.energy, soreness: c.soreness, stress: c.stress, food: c.food, weightKg: c.weight_kg }])),
    sessions: w.sessions ?? [], cardio: w.cardio ?? [],
  };
  S.pains = w.pains ?? []; S.inbox = w.inbox ?? [];
  S.history = st.history ?? {}; S.historyGym = st.historyGym ?? {}; S.historyRecent = st.historyRecent ?? {};
  S.media = Object.fromEntries((st.media ?? []).filter((m: any) => m.exercise_id && !m.gym_id).map((m: any) => [m.exercise_id, { kind: m.kind, note: m.note, url: `/api/media/${m.id}` }]));
  S.gymMedia = (st.media ?? []).filter((m: any) => m.gym_id && m.equipment_id).map((m: any) => ({ id: m.id, kind: m.kind, equipmentId: m.equipment_id, gymId: m.gym_id, note: m.note, url: `/api/media/${m.id}` }));
  S.measures = st.measures ?? [];
  S.personalizados = Object.fromEntries(((st.personalizados ?? []) as C.ExercicioPersonalizado[]).map((p) => [p.id, p]));
  // #121 o treino de hoje é o da semana (fonte única, o mesmo do Hoje e da Semana): mudou lá (IA, regerar, outro aparelho) → troca aqui
  // #122 recarregar/outro aparelho retomam a sessão aberta (a deste aparelho ou a do servidor); nunca abrem outra.
  // Antes de adotar o treino de hoje: com sessão aberta ele não troca o do aparelho, e sim entra na sessão (abaixo).
  const local = S.session && (S.session.date === today || sessaoViva(S.session)) ? S.session : null; // #522 a aberta de ontem segue
  const id = local && !local.finishedAt ? local.id : S.week.sessions.some((x: any) => x.date === today && !x.finished_at)
    ? (await import("@ciclo/core/sessao-dia")).sessaoAberta(S.week.sessions, today, Date.now())?.id : null;
  if (id) await restoreSession(id);
  if (st.dayPlan && !diaNaFila) adotarTreinoDeHoje(st.dayPlan.plan, st.dayPlan.profileFp ?? null);
  // já começado: a mudança do treino do dia (IA, regerar, outro aparelho) entra na MESMA sessão, sem perder séries
  if (st.dayPlan && !diaNaFila) await seguirTreinoDoDiaNaSessao(st.dayPlan.plan).catch(() => false);
}

/** #122 Com a sessão aberta, a mudança do treino do dia entra nela (screens/treino/seguir.ts, baixado só com sessão aberta). */
export async function seguirTreinoDoDiaNaSessao(plan: C.DayPlan | null | undefined): Promise<boolean> {
  return !!S.session && !S.session.finishedAt && !!plan && (await import("../../screens/treino/seguir.ts")).seguir(plan);
}

/** #121 Adota o treino de hoje da fonte única quando ele mudou desde o último adotado (nunca no meio do treino).
 *  Igual ao último = nada novo lá: fica o que a pessoa ajustou no aparelho. Devolve se trocou. */
export function adotarTreinoDeHoje(plan: C.DayPlan | null, fp?: string | null): boolean {
  if (!C.trocarTreinoLocal({ sessaoAberta: !!S.session && !S.session.finishedAt, doDia: plan, visto: S.ui.treinoVisto })) return false;
  S.plan = plan; S.ui.locked = true; S.ui.planSource = "semana"; S.ui.treinoVisto = C.assinaturaTreino(plan); S.ui.swapsToday = {};
  if (fp !== undefined) S.ui.planFp = fp;
  return true;
}

/** Sessão aberta no servidor → estado local. Sem cópia local (outro aparelho/dados limpos) monta tudo do servidor; com cópia, só completa
 *  o que faltar (o que está no aparelho e ainda não foi concluído vence; o descanso local também). */
export async function restoreSession(id: string) {
  let r: any = null;
  let sumiu = false;
  // #739 o começo dela ainda espera na fila desta conta: o servidor só não a conhece ainda. Visto antes e depois do GET: pode subir no meio
  const aCaminho = () => queue.some((q) => q.method === "POST" && q.path === "/api/sessions" && q.semDono === undefined && destaConta(q) && !q.falha && (q.body as { id?: string } | undefined)?.id === id);
  const antes = aCaminho();
  try { r = await api("GET", `/api/sessions/${encodeURIComponent(id)}`); } catch (e: any) { sumiu = e?.status === 404; /* offline: segue com a cópia local */ }
  const local = S.session && S.session.id === id ? S.session : null;
  // #123 cancelada em outro aparelho (ou pela IA): a cópia local some também (cronômetro e descanso param)
  if (sumiu && local && !local.finishedAt && !antes && !aCaminho()) { S.session = null; return; }
  if (!r) { if (!local) S.session = null; return; }
  // #122 terminada (aqui ou lá) fica terminada: cronômetro parado e sem descanso; o fim que ficou na fila vai de novo
  const sd = await import("@ciclo/core/sessao-dia");
  const t = sd.terminadaVence(local, r);
  if (t.terminada) {
    if (t.sessao) S.session = t.sessao;
    if (t.reenviarFim) void send("POST", `/api/sessions/${encodeURIComponent(id)}/finish`, { feedback: local?.feedback ?? {} }).catch(() => {}); // o servidor também apaga o descanso
    return;
  }
  const logs = C.mergeSessionSets(local?.logs ?? {}, r.sets ?? []);
  const skipped = { ...Object.fromEntries((r.skips ?? []).map((k: any) => [k.exerciseId, k.reason])), ...(local?.skipped ?? {}) };
  const rest = local?.rest ?? (r.rest && r.rest.until > Date.now() ? { until: r.rest.until, fired: false } : null);
  // #638 quem vence pela versão do plano (core): troca de outro aparelho aparece, a local ainda sendo salva fica, a recusada volta com aviso
  const v = sd.planoQueVence(local, r.plan, { salvando: planoSalvando(id), comSeries: (r.sets ?? []).map((x: any) => x.exerciseId) });
  const plan = v.plan as any;
  if (v.aviso) S.ui.avisoSessao = v.aviso;
  const cur = Math.max(0, Math.min(local?.cur ?? 0, (plan?.items?.length ?? 1) - 1));
  S.session = { ...(local ?? {}), id, date: r.date, startedAt: r.startedAt, finishedAt: null, plan, planVisto: v.planVisto, planRecusado: null, logs, skipped, rest, gymId: r.gymId ?? local?.gymId, format: local?.format ?? S.ui.format, cur };
}

// dados fictícios da demonstração (seg Superior A, ter Inferior A; qua era treino e ficou sem resposta → aviso de falta)
export function seedDemo() {
  S.profile.daysUsual = ["seg", "ter", "qua", "qui", "sex"]; S.profile.daysTarget = 5;
  S.week.done = { peito: 6, costas: 7, ombro: 6, post: 2, biceps: 5, triceps: 4, quad: 6, isquio: 4, gluteo: 3, pant: 3, core: 2 };
  S.week.freq = Object.fromEntries(C.MUSCULOS_DO_PLANO.map((m) => [m, 1]));
  S.week.attendance = { [dates[0]]: "fui", [dates[1]]: "fui" };
  S.week.sessions = [{ date: dates[0], name: "Sup. A", groups: ["sup"] }, { date: dates[1], name: "Inf. A", groups: ["inf"] }];
  S.week.checkins = {
    [dates[0]]: { sleepH: 7, energy: 3, soreness: 0, stress: 2, food: 0, weightKg: 72.4 },
    [dates[1]]: { sleepH: 6, energy: 2, soreness: 1, stress: 2, food: 1, weightKg: 72.6 },
  };
  S.history = {
    Incline_Dumbbell_Curl: [{ kg: 12, reps: 12 }, { kg: 12, reps: 11 }, { kg: 12, reps: 10 }],
    Cable_Seated_Lateral_Raise: [{ kg: 5, reps: 16 }, { kg: 5, reps: 15 }, { kg: 5, reps: 14 }],
    Cable_Rope_Overhead_Triceps_Extension: [{ kg: 20, reps: 15 }, { kg: 20, reps: 15 }, { kg: 20, reps: 15 }],
    Incline_Dumbbell_Press: [{ kg: 24, reps: 10 }, { kg: 24, reps: 9 }],
    "Wide-Grip_Lat_Pulldown": [{ kg: 55, reps: 10 }, { kg: 55, reps: 9 }],
  };
  S.gymMedia = [
    { id: "dm1", kind: "video", equipmentId: "polia", gymId: "acad1", note: "Polia da esquerda, corda curta, pino 4" },
    { id: "dm2", kind: "foto", equipmentId: "legpress", gymId: "acad1", note: "Banco no furo 3 · pés no meio da plataforma" },
  ];
  S.week.cardio = [
    { id: "c1", date: dates[0], type: "Running_Treadmill", minutes: 25, intensity: "zona2", distanceKm: 3.4 },
    { id: "c2", date: dates[1], type: "Bicycling_Stationary", minutes: 20, intensity: "moderado", distanceKm: null },
  ];
  S.past = {
    Incline_Dumbbell_Curl: [[{ kg: 12, reps: 12 }, { kg: 12, reps: 11 }, { kg: 12, reps: 10 }], [{ kg: 10, reps: 12 }, { kg: 10, reps: 12 }, { kg: 10, reps: 11 }], [{ kg: 10, reps: 10 }, { kg: 10, reps: 10 }, { kg: 10, reps: 9 }]],
    Cable_Seated_Lateral_Raise: [[{ kg: 5, reps: 16 }, { kg: 5, reps: 15 }, { kg: 5, reps: 14 }], [{ kg: 5, reps: 14 }, { kg: 5, reps: 13 }, { kg: 5, reps: 12 }]],
    Incline_Dumbbell_Press: [[{ kg: 24, reps: 10 }, { kg: 24, reps: 9 }], [{ kg: 22, reps: 10 }, { kg: 22, reps: 10 }]],
  };
  S.measures = [{ date: addDays(monday, -28), braco: 33.0, cintura: 79.0 }, { date: addDays(monday, -14), braco: 33.3, cintura: 79.1 }, { date: dates[0], braco: 33.6, cintura: 79.2 }];
  S.inbox = [{ id: "d1", created_at: Date.now() - 864e5, text: "Leg press estava ocupado na terça, troquei pelo Smith.", action: "trocar_exercicio", tier: "haiku", status: "aplicado",
    response: "Anotado. Deixei o Smith como 1ª alternativa quando o leg press estiver cheio (terças 19h)." }];
}
