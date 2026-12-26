// #199 Fonte única dos registros do dia. Cada quantidade mora numa tabela só (mapa: docs/arquitetura/fonte-unica-dia.md) e
// toda tela/consulta lê pela mesma função daqui: presença (attendance), cardio (cardio_log; passos em checkout.cardio_json),
// água (checkout.water_ml) e sono (checkin.sleep_h). O Worker busca uma vez por tabela e intervalo e passa as linhas.
// Puro, sem dependências.
import type { CardioEntry } from "./cardio.ts";
import type { CheckoutCardio } from "./diario.ts";
import type { Attendance } from "./semana.ts";
import { PRESENCA_DO_TREINO } from "./corrigir-treino.ts";

const finito = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const porData = <T extends { date: string }>(xs: T[]) => xs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

// ---------- presença: attendance é a dona; o "Treinou?" do Diário é derivado ----------
/** "Treinou?" do dia a partir da presença: fui → sim; não fui ou folga → não; sem registro → sem resposta. */
export function treinouDaPresenca(status: string | null | undefined): boolean | null {
  return status === "fui" ? true : status === "nao_fui" || status === "folga" ? false : null;
}

const doTreino = (source: string) => (PRESENCA_DO_TREINO as readonly string[]).includes(source);

/**
 * Resposta do "Treinou?" (checkout, resumo dos dias, recap) → status a gravar em attendance, "apagar" ou null = não mexe.
 * Folga já é "não treinou" e o treino gravado no app ('inicio'/'fim') vence o "não" e o "desfazer"; a mesma resposta não
 * troca a origem, salvo o "Treinei" explícito sobre a presença do próprio treino: passa a ser da pessoa, como no PUT do app (#701:
 * com séries parciais, vale o maior entre o planejado e o registrado). "completar" (relato do Chat) só preenche o dia sem presença. "checkout" (o formulário inteiro do dia):
 * sem resposta desfaz a presença marcada à mão. O Worker repete as guardas no próprio SQL (corrida entre a leitura e a escrita).
 */
export function presencaAoResponder(
  atual: { status: string; source: string } | null | undefined, treinou: boolean | null, modo: "checkout" | "substituir" | "completar" = "substituir",
): Attendance | "apagar" | null {
  if (treinou == null) return modo === "checkout" && atual && !(atual.status === "fui" && doTreino(atual.source)) ? "apagar" : null;
  if (atual) {
    if (modo !== "completar" && treinou && atual.status === "fui" && doTreino(atual.source)) return "fui"; // #701
    if (modo === "completar" || treinouDaPresenca(atual.status) === treinou) return null;
    if (!treinou && atual.status === "fui" && doTreino(atual.source)) return null;
  }
  return treinou ? "fui" : "nao_fui";
}

export interface PresencaLinha { status: Attendance; source: string; updatedAt: number }
/**
 * Regra da migration 0251 para as cópias antigas (checkout.trained × attendance), a mesma do SQL: havendo presença, ela vence
 * (o updated_at do checkout é o da linha inteira: mudar só a água o mexe). Sem presença, só o "sim" vira "fui": um "não"
 * antigo pode ser o "Treinei" desfeito (o dia ficava pendente), e a coluna legada continua lá.
 */
export function presencaUnificada(att: PresencaLinha | null, co: { trained: boolean | null; source: string; updatedAt: number } | null): PresencaLinha | null {
  if (att) return att;
  return co?.trained === true ? { status: "fui", source: co.source, updatedAt: co.updatedAt } : null;
}

/** "Treinou?" de cada dia com sessão ou presença: sessão ou "fui" = sim (a mesma conta de Hoje e da Evolução); não fui/folga = não. */
export function treinosPorDia(sessoes: Iterable<string>, presenca: readonly { date: string; status: string }[]): { date: string; treinou: boolean }[] {
  const sim = diasTreinados(sessoes, presenca), m = new Map<string, boolean>();
  for (const p of presenca) { const t = treinouDaPresenca(p.status); if (t != null) m.set(p.date, t); }
  for (const d of sim) m.set(d, true);
  return porData([...m].map(([date, treinou]) => ({ date, treinou })));
}

/** Dias treinados = sessões ∪ presença "fui" (Hoje, resumo de treino e Evolução contam igual). */
export function diasTreinados(sessoes: Iterable<string>, presenca: readonly { date: string; status: string }[]): Set<string> {
  return new Set([...sessoes, ...presenca.filter((p) => p.status === "fui").map((p) => p.date)]);
}

// ---------- cardio: cardio_log é o dono dos minutos; o checkout guarda só os passos ----------
/** Minutos de cardio por dia (soma de todas as linhas do dia: a do checkout "ck-<data>" e as do treino). */
export function cardioPorDia(rows: readonly { date: string; minutes: number }[]): { date: string; minutes: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) if (finito(r.minutes) && r.minutes > 0) m.set(r.date, (m.get(r.date) ?? 0) + r.minutes);
  return porData([...m].map(([date, minutes]) => ({ date, minutes })));
}

/** Total de minutos entre `de` e `ate` (inclusive), a partir de `cardioPorDia`. */
export function cardioMinutos(dias: readonly { date: string; minutes: number }[], de: string, ate: string): number {
  return dias.filter((d) => d.date >= de && d.date <= ate).reduce((s, d) => s + d.minutes, 0);
}

/** Passos guardados no checkout (cardio_json). Inválido ou ausente: null. */
export function passosDoCheckout(c: unknown): number | null {
  const s = c && typeof c === "object" ? (c as { steps?: unknown }).steps : null;
  return finito(s) && s >= 0 ? s : null;
}

/** O que o checkout grava em cardio_json: só os passos (o cardio com tipo e minutos mora em cardio_log). */
export function checkoutCardioJson(c: CheckoutCardio | null | undefined): string | null {
  const s = passosDoCheckout(c);
  return s == null ? null : JSON.stringify({ steps: s });
}

export interface CardioDoCheckout { type?: string; minutes?: number; intensity?: CardioEntry["intensity"]; steps?: number }
/** Cardio do checkout como o Diário mostra: tipo, minutos e intensidade da linha "ck-<data>" de cardio_log + passos do checkout. */
export function cardioDoCheckout(passos: number | null, entrada: Pick<CardioEntry, "type" | "minutes" | "intensity"> | null | undefined): CardioDoCheckout | null {
  if (!entrada && passos == null) return null;
  return { ...(entrada ? { type: entrada.type, minutes: entrada.minutes, intensity: entrada.intensity } : {}), ...(passos != null ? { steps: passos } : {}) };
}

// ---------- água (checkout.water_ml) e sono (checkin.sleep_h) ----------
/** Água por dia em litros: só dias com valor (0 conta), na faixa do checkout (0–10 L). */
export function aguaPorDia(rows: readonly { date: string; waterMl: number | null }[]): { date: string; litros: number }[] {
  return porData(rows.filter((r) => finito(r.waterMl) && r.waterMl >= 0 && r.waterMl <= 10_000).map((r) => ({ date: r.date, litros: r.waterMl! / 1000 })));
}

/** Sono por dia (horas do check-in): só dias com valor. */
export function sonoPorDia(rows: readonly { date: string; sleepH: number | null }[]): { date: string; horas: number }[] {
  return porData(rows.filter((r) => finito(r.sleepH) && r.sleepH >= 0 && r.sleepH <= 24).map((r) => ({ date: r.date, horas: r.sleepH! })));
}
