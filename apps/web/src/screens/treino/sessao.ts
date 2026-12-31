// Sessão de treino: começar, séries (concluir, editar, desfazer), descanso (vibra/apita/notifica e agenda o push),
// posição na timeline, médias, wake lock e fechamento automático (2 h). O estado vive em S.session e é salvo a cada commit().
import { C, S, commit, restoreSession, saveLocal, today } from "../../lib/store/index.ts";
import { computePlan, historicoNaAcademia, suggestFor } from "../../lib/store/regras.ts";
import type { PlanoSessao } from "@ciclo/core/sessao-dia";
import { SERVER, api, send } from "../../lib/api/index.ts";
import { syncPush } from "../../lib/notificacao/index.ts";
import { toast } from "../../lib/ui/index.tsx";
import { href, replace } from "../../lib/roteador/index.ts";
import { clone, uid } from "../../lib/util.ts";

// #743 Tela acesa: um pedido por vez, só com treino ativo e o app na frente. A recusa (economia de energia) não deixa nada preso:
// o próximo retorno ou a próxima série pede de novo.
let wakeLock: any = null, pedindo: Promise<void> | null = null, telaPedidaPara = "";
const querTela = () => !!(S.session && !S.session.finishedAt) && !document.hidden;
export function keepAwake(): Promise<void> {
  if (pedindo) return pedindo;
  if (wakeLock || !querTela() || !("wakeLock" in navigator)) return Promise.resolve();
  pedindo = (async () => {
    try {
      const l = await (navigator as any).wakeLock.request("screen");
      if (!querTela()) return await l.release(); // o treino acabou (ou o app saiu) enquanto o pedido estava no ar
      wakeLock = l;
      l.addEventListener("release", () => { if (wakeLock === l) wakeLock = null; });
    } catch { /* recusado */ }
  })().finally(() => { pedindo = null; });
  return pedindo;
}
function soltarTela() {
  const l = wakeLock; wakeLock = null;
  try { void l?.release()?.catch?.(() => {}); } catch { /* já solto */ }
}

let audioCtx: AudioContext | null = null;
export function unlockAudio() { if (!navigator.userActivation?.hasBeenActive) return; /* sem nenhum toque na página o navegador recusa o som e avisa no console */ try { audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)(); void audioCtx!.resume?.()?.catch?.(() => {}); } catch { /* ok */ } }
/** Apita e diz se apitou: sem som (ligação, alarme, página sem toque) o aviso não pode contar como dado. */
async function beep(vale: () => boolean): Promise<boolean> {
  try {
    unlockAudio(); const a = audioCtx; if (!a) return false;
    const mudo = () => !!a.state && a.state !== "running";
    // #743 espera só 1 s: agendar com o som suspenso faria o apito sair muito depois, do nada
    if (mudo()) await Promise.race([a.resume?.()?.catch?.(() => {}), new Promise((ok) => setTimeout(ok, 1000))]);
    if (mudo() || !vale()) return false;
    const t0 = a.currentTime;
    [0, 0.25, 0.5].forEach((d) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(0.25, t0 + d); g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.2); o.start(t0 + d); o.stop(t0 + d + 0.21); });
    return true;
  } catch { return false; }
}
const AVISADO = "ciclo.descanso.avisado";
/** Os últimos fins de descanso já avisados (uma aba que ficou congelada pode voltar vários descansos atrás). */
const avisados = (): string[] => { try { const l = JSON.parse(localStorage.getItem(AVISADO) ?? "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };
const guardarAvisados = (l: string[]) => { try { localStorage.setItem(AVISADO, JSON.stringify(l.slice(-40))); } catch { /* sem armazenamento: avisa */ } };
const sozinha = async <T>(f: () => T): Promise<T> => { try { return navigator.locks ? await navigator.locks.request("ciclo-descanso", f) : f(); } catch { return f(); } };
/** #743 Só uma aba (e uma vez, mesmo recarregando) avisa cada fim de descanso. */
const reivindicar = (chave: string) => sozinha(() => { const l = avisados(); if (l.includes(chave)) return false; guardarAvisados([...l, chave]); return true; });
const devolver = (chave: string) => sozinha(() => guardarAvisados(avisados().filter((x) => x !== chave)));
/** Os avisos de descanso que estão na bandeja do sistema (do push do servidor ou do próprio app: mesma tag). */
async function avisosNoSistema(): Promise<Notification[]> {
  try { return (await (await navigator.serviceWorker?.getRegistration?.())?.getNotifications?.({ tag: "rest" })) ?? []; } catch { return []; }
}
/** Descanso novo: o aviso do anterior sai da bandeja. */
const limparAvisos = () => { void avisosNoSistema().then((ns) => ns.forEach((n) => n.close())); };
/** Fim do descanso no aparelho, por um canal só (na web nada vibra: D-02 §13 dica 10, #417): apita com o app na frente; escondido e com
 *  permissão, notifica pelo service worker (mesma tag do push, não duplica); se o push já avisou, a volta não apita. Nada saiu (som
 *  suspenso, sem notificação): o aviso segue pendente e o relógio tenta de novo. */
export async function fireRest() {
  const s = S.session, r = s?.rest; if (!r) return;
  const oculta = document.hidden, until = r.until, chave = C.chaveDoAviso(s.id, until);
  const vale = () => S.session?.id === s.id && S.session.rest?.until === until && S.session.rest.pausa == null; // +15, pular ou pausar no meio
  if (!(await reivindicar(chave))) { if (!oculta && vale()) cancelRestPush(); return; }
  const ja = (await avisosNoSistema()).filter((n) => C.avisoEhDoDescanso(n.data?.em ?? (n as Notification & { timestamp?: number }).timestamp, until));
  if (!vale()) return;
  const podeNotificar = typeof Notification !== "undefined" && Notification.permission === "granted";
  const canal = C.avisoDoDescanso({ oculta, podeNotificar, jaNoSistema: ja.length > 0 });
  if (canal === "nada") { if (!oculta) { ja.forEach((n) => n.close()); cancelRestPush(); } return; }
  const notificar = async () => {
    try {
      const reg = await navigator.serviceWorker?.getRegistration?.();
      if (!reg || !vale()) return false;
      await reg.showNotification("Descanso acabou", { body: "Próxima série!", tag: "rest", data: { em: Date.now() } });
      return true;
    } catch { return false; }
  };
  let notificou = canal === "sistema" && (await notificar());
  const apitou = !notificou && (await beep(vale));
  if (!notificou && !apitou && !oculta && podeNotificar) notificou = await notificar();
  if (!vale()) return;
  // o push do servidor só é dispensado depois que o aviso saiu (escondido e só com apito, ele continua de reserva)
  if (notificou || (apitou && !oculta)) cancelRestPush();
  else if (!apitou) { await devolver(chave); if (vale()) { S.session.rest.fired = false; saveLocal(); } }
}

/** Rótulos em pt-BR (com acento) dos resultados do exercício e dos motivos de "não fiz". */
export const OUTCOME_TXT: Record<string, string> = { feito: "feito", parcial: "parcial", nao_fiz: "não fiz", nao_registrado: "não registrado" };
export const REASON_TXT: Record<string, string> = { ocupado: "aparelho ocupado", dor: "dor", sem_tempo: "sem tempo", nao_quis: "não quis", outro: "outro" };
export const running = () => !!(S.session && !S.session.finishedAt);
/** `modo` (#106): "tempo" grava `seg` (segundos); ausente = reps. */
type Log = { kg: string | number; reps: string | number; done: boolean; modo?: C.ModoSerie; seg?: string; segOk?: string;
  /** #420 a pessoa mexeu na carga / nas reps desta série (senão o valor é o fantasma do último treino) */ mk?: boolean; mr?: boolean };

// ---------- começar ----------
// #122 Começar = cópia do treino do dia (com a assinatura de onde veio). Já há sessão aberta (aqui ou em outro aparelho)?
// Retoma a mesma. Uma 2ª sessão no dia só nasce depois de terminar a 1ª ("Treinar de novo").
export async function startSession() {
  unlockAudio(); // ainda no toque (iOS só libera o som no gesto)
  // #522 só uma sessão em segundo plano: com uma aberta, o Começar pergunta se retoma ou encerra (folha baixada à parte)
  if (running()) { const id = S.session.id; void import("./uma-sessao.tsx").then((m) => m.perguntarUmaSessao(() => void retomar(id), () => void startSession())).catch(() => retomar(id)); return; }
  // regra no core, baixada em segundo plano no loadServer (sem sinal e sem cache: começa uma nova, como antes)
  const m = await import("@ciclo/core/sessao-dia").catch(() => null);
  const a = m?.acaoComecar({ local: S.session?.date === today ? S.session : null, sessoes: S.week.sessions, date: today, now: Date.now() }) ?? { tipo: "nova" };
  if (a.tipo === "retomar") return retomar(a.id);
  const plan: PlanoSessao = clone(computePlan()); plan.doDia = S.ui.treinoVisto ?? undefined; // de onde veio (sem: seguir.ts usa o próprio plano)
  S.session = { id: uid(), date: today, startedAt: Date.now(), finishedAt: null, plan, logs: {}, skipped: {}, rest: null, gymId: S.ui.gymId, format: S.ui.format, cur: 0 };
  S.ui.avisoSessao = null; // #123 começar NÃO marca o dia como feito: só o Terminar
  S.week.sessions.push({ id: S.session.id, date: today, name: plan.name, groups: plan.groups, started_at: S.session.startedAt });
  unlockAudio(); keepAwake();
  void syncPush(); // se o aviso já foi permitido, garante a assinatura; o pedido de permissão é um botão na própria tela (gesto do usuário)
  toast("Começou · conta ao terminar");
  replace(href("treino", ["ativo"])); commit(); // #420 abre na lista de cartões; o exercício abre do próprio cartão
  void loadRefs();
  const r = await send("POST", "/api/sessions", { id: S.session.id, date: today, gymId: S.ui.gymId, plan, startedAt: S.session.startedAt }).catch(() => null);
  if (r?.retomada) { S.session = null; await retomar(r.id); } // outro aparelho começou antes: segue a aberta
}
async function retomar(id: string) {
  if (S.session?.id !== id) await restoreSession(id);
  if (!running()) return toast("Sem internet", "erro");
  replace(href("treino", ["ativo", String(curIdx())])); commit(); void loadRefs();
}

// ---------- médias e referências ----------
/** #420 O S.past também vai ao localStorage, sem conta nem academia. Só vale para o fantasma o que ESTE uso do app recebeu do servidor
 *  para a conta e a academia da sessão (exercício → "conta|academia"); sem resposta, o fantasma de máquina nem aparece. */
const refsOk = new Map<string, string>();
const refsChave = (gymId: string | null | undefined) => `${S.account?.id ?? ""}|${gymId ?? ""}`;
/** Últimas sessões de cada exercício do plano (servidor) ou o que a demonstração tem. */
export async function loadRefs() {
  const s = S.session; if (!s || !SERVER) return;
  const ids = [...new Set<string>(s.plan.items.map((i: C.PlanItem) => i.exerciseId))].filter((x) => /^[A-Za-z0-9_.-]{1,80}$/.test(x)).slice(0, 20);
  if (!ids.length) return;
  try {
    // #248 pela academia do treino: máquina e polia só trazem as sessões dela; sem nenhuma lá, `outra` traz a de outra academia
    const lugar = s.gymId ? `&gymId=${encodeURIComponent(s.gymId)}` : "&semAcademia=1";
    const r = await api<{ history: Record<string, C.SetLog[][]>; outra?: Record<string, { gymId: string | null; sets: C.SetLog[] }> }>("GET", `/api/history/last?ids=${ids.join(",")}&n=5&before=${s.startedAt}${lugar}`);
    Object.assign(S.past, r.history);
    for (const id of ids) refsOk.set(id, refsChave(s.gymId)); // #420 só agora S.past vale para o fantasma: veio do recorte desta conta e academia
    for (const id of ids) { if (r.outra?.[id]) S.pastOutra[id] = r.outra[id]; else delete S.pastOutra[id]; }
    commit();
  } catch { /* offline: usa o que está salvo no aparelho */ }
}
export const pastOf = (exId: string): C.SetLog[][] => { // #248 da academia do treino
  if (S.past[exId]) return S.past[exId];
  const u = historicoNaAcademia(exId, S.session?.gymId ?? null).ultima;
  return u ? [u] : [];
};
/** #248 Só a carga de outra academia (primeira vez no aparelho aqui): a sessão de lá, para estimar e avisar. */
export const outraAcademiaDe = (exId: string): { gymId: string | null; sets: C.SetLog[] } | null =>
  pastOf(exId).length ? null : S.pastOutra[exId] ?? historicoNaAcademia(exId, S.session?.gymId ?? null).outra;
/** #422 O recorde antes de hoje (maior e1RM que vale), no recorte do fantasma (máquina e polia só desta academia) e do que o servidor
 *  mandou para a sessão. null = sem série que valha: a 1ª vez só cria a base. */
export function recordeAntes(exId: string): number | null {
  const gymId = S.session?.gymId ?? null, lista = (C.historicoPorLocal(exId, S.personalizados) ? S.historyGym : S.historyRecent)[exId];
  const fresco = !SERVER || refsOk.get(exId) === refsChave(gymId); // S.past só vale se veio do recorte desta conta e academia
  return C.recordeDoTreino(lista, fresco ? S.past[exId] ?? [] : [], { exerciseId: exId, gymId, personalizados: S.personalizados });
}
/** #422 As outras séries de hoje já feitas neste exercício (a k fica de fora): sobem a base do selo. */
export const feitasMenos = (exId: string, k: number): C.SerieRecorde[] =>
  ((S.session?.logs[exId] ?? []) as Log[]).flatMap((l, i) => (i !== k && l.done && l.modo !== "tempo" ? [{ kg: num(l.kg), reps: parseInt(String(l.reps), 10) }] : []));

/** #420 O histórico que vale para o fantasma, no contrato do core (`escolherHistorico`): a lista por academia (máquina e polia só da
 *  MESMA academia; o resto, qualquer uma) ou, sem ela, o `S.past` que o servidor respondeu para esta conta e academia. Sem nenhum dos
 *  dois: nada (a carga de outra academia só avisa). No modo local (sem servidor) vale o que o aparelho tem. */
function historicoDoFantasma(exId: string): C.HistoricoEscolhido<readonly C.SerieDoUltimo[]> {
  const gymId = S.session?.gymId ?? null, lista = (C.historicoPorLocal(exId, S.personalizados) ? S.historyGym : S.historyRecent)[exId];
  if (lista) return C.escolherHistorico(exId, lista, gymId, S.personalizados);
  const fresco = !SERVER || refsOk.get(exId) === refsChave(gymId);
  const sets = (fresco ? (S.past[exId] ?? []).find((x) => x.length) : null) ?? (!SERVER ? historicoNaAcademia(exId, gymId).ultima : null);
  return sets?.length ? { origem: "aqui", sessoes: [], ultima: { gymId, startedAt: 0, sets }, outra: null } : { origem: "nenhuma", sessoes: [], ultima: null, outra: null };
}
/** #420 O último treino que vale aqui: as séries, o dia (YYYY-MM-DD, quando a fonte o tem) e a academia, da MESMA fonte do fantasma. */
export function ultimoTreino(exId: string): { sets: C.SerieDoUltimo[] | null; dia?: string; gymId: string | null } {
  const u = historicoDoFantasma(exId).ultima;
  return { sets: u?.sets.length ? [...u.sets] : null, dia: u?.dia, gymId: u ? u.gymId : S.session?.gymId ?? null };
}
/** #420 O que a pessoa mexeu em cada série hoje (entrada do `fantasmaSerie` do core). */
const mexidasDe = (logs: Log[]): C.SerieMexida[] => logs.map((l) => ({ kg: l.mk && Number.isFinite(num(l.kg)) ? num(l.kg) : null, reps: l.mr && Number.isFinite(parseInt(String(l.reps), 10)) ? parseInt(String(l.reps), 10) : null }));
/** #420 Exercício por tempo (ou com o seletor Tempo | Reps): fica nas linhas de hoje, com o campo que a pessoa digita; sem fantasma. */
export const usaLinhas = (exId: string): boolean => C.temSeletorMedida(exId) || modoDe(exId) === "tempo" || (S.session?.logs[exId] ?? []).some((l: Log) => l.modo === "tempo");
/** #420 Valor que os campos da série k mostram: feita ou mexida = sólido (o que está no log); senão o fantasma da série k do último
 *  treino (carga nova segue nas não mexidas); sem histórico, o que o log tem (a sugestão), também sólido. */
export function valoresSerie(it: C.PlanItem, k: number): { kg: number; reps: number; kgFantasma: boolean; repsFantasma: boolean } {
  const logs = ensureLogs(it), l = logs[k];
  const f = l.done || usaLinhas(it.exerciseId) ? null : C.fantasmaDoHistorico(historicoDoFantasma(it.exerciseId), k, mexidasDe(logs));
  const kg = f && f.kgFantasma ? f.kg : num(l.kg), reps = f && f.repsFantasma ? f.reps : parseInt(String(l.reps), 10);
  return { kg: Number.isFinite(kg) ? kg : 0, reps: Number.isFinite(reps) ? reps : 0, kgFantasma: !!f?.kgFantasma, repsFantasma: !!f?.repsFantasma };
}
/** #420 Mexeu (−, +, arrastar ou digitou): o valor vira sólido; numa série já feita, grava a correção; a carga nova segue nas
 *  séries seguintes que ninguém mexeu (a regra do fantasma já faz isso na tela; sem histórico, copia aqui). */
export function mexerSerie(i: number, k: number, campo: "kg" | "reps", valor: number) {
  const it: C.PlanItem = S.session.plan.items[i], logs = ensureLogs(it), l = logs[k];
  const v = campo === "kg" ? Math.max(0, Math.min(600, Math.round(valor * 100) / 100)) : Math.max(0, Math.min(100, Math.round(valor))); // as faixas que o servidor aceita (kg ≤ 600, reps ≤ 100)
  if (campo === "kg") {
    if (!historicoDoFantasma(it.exerciseId).ultima) for (let j = k + 1; j < logs.length; j++) if (!logs[j].done && !logs[j].mk) logs[j].kg = String(v);
    l.kg = String(v); l.mk = true;
  } else { l.reps = String(v); l.mr = true; }
  editedSet(i, k);
}

const num = (v: string | number) => parseFloat(String(v).replace(",", "."));
export const doneSets = (exId: string): C.SetLog[] => {
  const feitas = (S.session?.logs[exId] ?? []).map((l: Log, k: number) => ({ l, k })).filter((x: { l: Log }) => x.l.done);
  const lacuna = feitas.some((x: { k: number }, i: number) => x.k !== i); // #420 série desfeita no meio: guarda o número real para o fantasma da próxima vez
  return feitas.map(({ l, k }: { l: Log; k: number }) => ({ ...(l.modo === "tempo"
    ? { kg: 0, reps: 0, segundos: C.lerSegundos(l.seg ?? "") }
    : { kg: Number.isFinite(num(l.kg)) ? num(l.kg) : 0, reps: parseInt(String(l.reps), 10) || 0 }), ...(lacuna ? { n: k + 1 } : {}) }));
};
export const currentSets = (): Record<string, C.SetLog[]> => {
  const out: Record<string, C.SetLog[]> = {};
  for (const it of S.session?.plan.items ?? []) { const d = doneSets(it.exerciseId); if (d.length) out[it.exerciseId] = d; }
  return out;
};
export const pastAll = (): Record<string, C.SetLog[][]> => Object.fromEntries((S.session?.plan.items ?? []).map((i: C.PlanItem) => [i.exerciseId, pastOf(i.exerciseId)]));
/** Resumo de fim de treino (duração, séries, volume, PRs, médias vs última vez), calculado pelo core. */
export const buildSummary = (endMs: number) => C.sessionSummary(endMs - S.session.startedAt, currentSets(), pastAll());

// ---------- séries ----------
/** #106 Tempo | Reps do exercício nesta sessão (começa no medidaPadrao do catálogo). */
export const modoDe = (exId: string): C.ModoSerie => S.session?.medida?.[exId] ?? C.medidaPadraoDe(exId);
const segInicial = (exId: string) => String(C.tempoSugerido(exId, pastOf(exId)));
export const novoLog = (it: C.PlanItem, base?: Log): Log => {
  const modo = modoDe(it.exerciseId), sg = suggestFor(it);
  const l: Log = { kg: base?.kg ?? sg.kg ?? "", reps: base?.reps ?? sg.reps, done: false };
  return modo === "tempo" ? { ...l, kg: "", modo, seg: base?.seg ?? segInicial(it.exerciseId) } : l;
};
export function ensureLogs(it: C.PlanItem): Log[] {
  const s = S.session; if (!s) return [];
  const l: Log[] = (s.logs[it.exerciseId] ??= []);
  while (l.length < it.sets) l.push(novoLog(it, l[l.length - 1])); // #765 o plano pede mais séries que a lista: as que faltam nascem pendentes
  return l;
}
/** Seletor Tempo | Reps (só exercícios de medida "ambos"): muda as séries ainda não feitas; as feitas ficam como foram. */
export function setModo(i: number, modo: C.ModoSerie) {
  const s = S.session, it: C.PlanItem = s.plan.items[i];
  if (!C.modosAceitos(it.exerciseId).includes(modo)) return;
  (s.medida ??= {})[it.exerciseId] = modo;
  for (const l of ensureLogs(it)) if (!l.done) { if (modo === "tempo") { l.modo = "tempo"; l.seg ??= segInicial(it.exerciseId); } else delete l.modo; }
  commit();
}
export const progress = () => C.sessionProgress(S.session.plan.items.map((it: C.PlanItem & { trocado?: boolean }) => ({ exerciseId: it.exerciseId, sets: ensureLogs(it).length, trocado: it.trocado })), S.session.logs, S.session.skipped);
export const curIdx = () => { const n = S.session?.plan.items.length ?? 0; return Math.min(Math.max(S.session?.cur ?? 0, 0), Math.max(0, n - 1)); };
export function setCur(i: number) { if (S.session && S.session.cur !== i) { S.session.cur = i; commit(); } }
export const goEx = (i: number) => { setCur(i); replace(href("treino", ["ativo", String(i)])); };

const payload = (it: C.PlanItem, k: number, l: Log) => l.modo === "tempo"
  ? { exerciseId: it.exerciseId, muscle: it.muscle, setNo: k + 1, kg: null, segundos: C.lerSegundos(l.seg ?? ""), rir: null }
  : { exerciseId: it.exerciseId, muscle: it.muscle, setNo: k + 1, kg: Number.isFinite(num(l.kg)) ? num(l.kg) : null, reps: parseInt(String(l.reps), 10), rir: null };
const syncSet = (it: C.PlanItem, k: number, l: Log) => send("POST", `/api/sessions/${S.session.id}/sets`, payload(it, k, l)).catch(() => {});

/** ✓: conclui a série (agenda o descanso); numa série já concluída, desfaz. */
export function toggleSet(i: number, k: number) {
  const s = S.session, it: C.PlanItem = s.plan.items[i], l = ensureLogs(it)[k];
  if (l.done) {
    l.done = false;
    send("DELETE", `/api/sessions/${s.id}/sets/${encodeURIComponent(it.exerciseId)}/${k + 1}`).catch(() => {});
    toast(`Série ${k + 1} desfeita`);
    return commit();
  }
  if (l.modo !== "tempo") { const v = valoresSerie(it, k); if (v.kgFantasma) l.kg = String(v.kg); if (v.repsFantasma) l.reps = String(v.reps); } // #420 "Feito" registra o que está na tela (o fantasma, se não mexeu)
  if (l.modo === "tempo") { if (C.lerSegundos(l.seg ?? "") == null) return toast("Tempo em segundos, de 1 a 3600"); }
  else if (!Number.isFinite(parseInt(String(l.reps), 10))) return toast("Preencha as repetições");
  if (l.modo === "tempo") l.seg = l.segOk = String(C.lerSegundos(l.seg ?? ""));
  l.done = true;
  startRest(restFor(s.plan, i), it.exerciseId, k);
  unlockAudio(); void keepAwake(); // o sistema pode ter soltado a tela (economia de energia)
  void syncSet(it, k, l);
  commit(); // #420 o cartão fica aberto: o botão principal vira "Próximo exercício" (nada anda sozinho)
}
/** Alterou kg/reps: se a série já está concluída, o servidor recebe a correção. */
export function editedSet(i: number, k: number) {
  const it: C.PlanItem = S.session.plan.items[i], l = ensureLogs(it)[k];
  if (l.modo === "tempo") {
    const sg = C.lerSegundos(l.seg ?? "");
    if (sg == null) { toast("Tempo em segundos, de 1 a 3600"); if (l.done && l.segOk != null) l.seg = l.segOk; return commit(); } // série pendente mantém o valor inválido no campo: o ✓ recusa
    l.seg = l.segOk = String(sg); // "1:30" colado vira 90
  }
  if (l.done) void syncSet(it, k, l);
  commit();
}
export function addSet(i: number) {
  const it: C.PlanItem = S.session.plan.items[i], logs = ensureLogs(it), lst = logs[logs.length - 1];
  if (logs.length >= 12) return toast("Até 12 séries");
  const base = lst ? { ...lst, reps: lst.reps ?? it.reps[0] } : undefined;
  if (base && !usaLinhas(it.exerciseId)) { // #420 a nova série nasce com a carga que a série de agora mostra (fantasma ou mexida), não com a do log
    const cur = logs.findIndex((l) => !l.done), ref = valoresSerie(it, cur < 0 ? logs.length - 1 : cur), ult = valoresSerie(it, logs.length - 1);
    base.kg = String(ref.kg); base.reps = String(ult.reps);
  }
  logs.push(novoLog(it, base)); it.sets = logs.length; commit();
}
export const nextSetOf = (i: number) => C.nextSetIndex(S.session.logs[S.session.plan.items[i].exerciseId] ?? undefined);

export function restFor(plan: C.DayPlan, idx: number) {
  const it = plan.items[idx], f = S.session?.format ?? S.ui.format;
  if (f === "circuito") return idx === plan.items.length - 1 ? 120 : 30;
  if (f === "superserie" && idx % 2 === 0 && idx + 1 < plan.items.length) return 15;
  return it.rest;
}

// ---------- descanso ----------
// O servidor guarda "acaba em N s" e o cron de 1 min manda o push se a tela estiver bloqueada; sem rede, o aviso fica só no aparelho.
// Fila única: PUT e DELETE saem na ordem em que a pessoa tocou (com rede lenta o DELETE de uma pausa não passa na frente do PUT da retomada).
let filaPush: Promise<unknown> = Promise.resolve();
const naFila = (f: () => Promise<unknown>) => { filaPush = filaPush.then(f, f).catch(() => {}); };
function scheduleRestPush(sec: number) { if (SERVER && S.session) { const id = S.session.id; naFila(() => api("PUT", `/api/sessions/${id}/rest`, { seconds: Math.min(900, Math.max(1, sec)) })); } }
export function cancelRestPush() { if (SERVER && S.session) { const id = S.session.id; naFila(() => api("DELETE", `/api/sessions/${id}/rest`)); } }
export function startRest(sec: number, ex?: string, serie?: number) { limparAvisos(); S.session.rest = { until: Date.now() + sec * 1000, fired: false, total: sec * 1000, ex, serie }; scheduleRestPush(sec); }
export function adjustRest(deltaMs: number) {
  const s = S.session; if (!s?.rest) return;
  const r = C.adjustRest(s.rest, deltaMs, Date.now());
  if (r) limparAvisos();
  // zerar com −15 não pula o fim: fica vencido e segue o mesmo caminho (o anel sai, "Descanso acabou", foco no "Feito")
  s.rest = r ?? { ...s.rest, until: Date.now(), fired: true, pausa: undefined }; commit();
  if (r && r.pausa == null) scheduleRestPush(Math.ceil((r.until - Date.now()) / 1000)); else if (!r) cancelRestPush();
}
/** #421 Tocar no anel: pausa (o servidor não avisa) e continua de onde parou. */
export function pausarRest() {
  const r = S.session?.rest; if (!r) return;
  if (r.pausa != null) { limparAvisos(); S.session.rest = C.resumeRest(r, Date.now()); scheduleRestPush(Math.ceil(r.pausa / 1000)); }
  else { S.session.rest = C.pauseRest(r, Date.now()); if (S.session.rest.pausa != null) cancelRestPush(); }
  commit();
}
/** #421 Toque em "Descanso acabou": sai do descanso sem mexer no aviso do servidor (já disparou). */
export function fimRest() { if (!S.session?.rest) return; S.session.rest = null; commit(); }
export function skipRest() { if (!S.session?.rest) return; S.session.rest = null; commit(); cancelRestPush(); }

// ---------- fechar ----------
export function autoClose() {
  const s = S.session; if (!s || s.finishedAt) return;
  s.finishedAt = s.startedAt + C.MAX_SESSION_MS; s.closedBy = "auto"; s.rest = null;
  s.summary = buildSummary(s.finishedAt);
  toast("Treino fechado sozinho (2 h) com o que foi registrado."); commit();
}

// ---------- #123 cancelar o treino começado ----------
/** Descarta a sessão (séries, cronômetro e push de descanso) e o dia volta a pendente. O servidor apaga tudo dela. */
export async function cancelarTreino() {
  const s = S.session; if (!s || s.finishedAt) return;
  const r = C.cancelarSessaoLocal(s, S.week);
  S.session = r.sessao; S.week = r.week; S.ui.avisoSessao = null;
  soltarTela();
  replace("#treino"); commit(); toast("Treino cancelado · o dia voltou a pendente");
  if (SERVER) {
    await send("DELETE", `/api/sessions/${encodeURIComponent(s.id)}`).catch(() => {});
    void import("../semana/estado.ts").then((m) => m.garantirSemana(true)).catch(() => {});
  }
}

// #522 De onde a pessoa veio antes do modo treino: minimizar volta para lá, com o treino seguindo em segundo plano (padrão: o Treino).
let fora = "#treino";
const ROTA_OK = /^#[\w/-]*$/; // só rota simples do app (nada de query nem texto solto) vira destino do minimizar
const guardaFora = () => { const h = location.hash; if (!/^#treino\/ativo/.test(h)) fora = h && h !== "#" && ROTA_OK.test(h) ? h : "#treino"; };
addEventListener("hashchange", guardaFora); addEventListener("rota", guardaFora); guardaFora();
export const rotaFora = () => fora;

// relógio global: dispara o fim do descanso e o fechamento automático mesmo fora da tela de Treino
const tickers = new Set<() => void>();
export const onTick = (f: () => void) => { tickers.add(f); return () => { tickers.delete(f); }; };
function bater() {
  const s = S.session; if (!s || s.finishedAt) { if (wakeLock) soltarTela(); return; } // terminado por qualquer caminho: a tela volta a apagar
  if (C.resolveSession(s, Date.now()).status === "fechado_auto") { autoClose(); return; }
  if (s.id !== telaPedidaPara) { telaPedidaPara = s.id; void keepAwake(); } // começou, retomou ou o app recarregou com o treino aberto
  if (s.rest && s.rest.pausa == null && !s.rest.fired && s.rest.until <= Date.now()) { s.rest.fired = true; void fireRest(); commit(); }
  if (!document.hidden) tickers.forEach((f) => f()); // #743 app fora da tela não redesenha
}
setInterval(bater, 1000);
// #743 voltou (desbloqueou, trocou de app): o tempo real aparece já, sem esperar o relógio que o sistema segurou
document.addEventListener("visibilitychange", () => { if (document.hidden) return; bater(); void keepAwake(); });
