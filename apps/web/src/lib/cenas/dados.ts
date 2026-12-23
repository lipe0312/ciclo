// #654 O que cada cena mostra, a partir das respostas (nada sai do aparelho), e a linha do tempo de cada uma.
// Resposta que falta ou vem torta cai num exemplo seguro: a cena nunca fica vazia nem quebra.
import * as C from "@ciclo/core";
import type { Dow, PriorityGroupId } from "@ciclo/core";

/** Duração total da cena (ms) por nível gráfico: o Econômico usa a versão curta. */
export const CENA_MS = { alto: 2400, eco: 1300 } as const;
/** O quanto os atrasos encolhem no Econômico (o mesmo número do CSS, em --cn-ritmo). */
export const RITMO_ECO = 0.55;

/** Quando cada peça entra (ms, nível Alto). Cada entrada dura --t-press (700 ms), então nada começa depois de 1700. */
export const TEMPO = {
  ia: { eu: 150, digitando: 600, resposta: 1150, troca: 1500, ajustado: 1700 },
  semana: { dias: 150, porDia: 50, blocos: 500, porBloco: 30, porColuna: 100, resumo: 1600 },
  casa: { lugar: 200, equipamento: 600, porItem: 120, troca: 1200, adaptado: 1650 },
  foco: { primeiro: 300, porGrupo: 260, legenda: 1650 },
} as const;

const DIAS_PADRAO: Dow[] = ["seg", "qua", "sex"];
const MINUTOS_PADRAO = 45;
/** Mesma conta do planejador: cerca de 3 min por série (MIN_PER_SET em plan-day.ts). */
const MIN_POR_SERIE = 3;

/** Semana: os dias marcados (na ordem da semana), a duração e o teto de séries que cabe nela. */
export function dadosSemana(dias?: readonly string[], minutos?: number) {
  const marcados = C.DOWS.filter((d) => dias?.includes(d));
  const ds: Dow[] = marcados.length ? marcados : DIAS_PADRAO;
  const min = typeof minutos === "number" && minutos >= 20 && minutos <= 180 ? Math.round(minutos) : MINUTOS_PADRAO;
  const series = Math.min(30, Math.floor(min / MIN_POR_SERIE));
  /** blocos desenhados em cada dia: acompanham a duração sem virar um paredão (3 a 12) */
  const blocos = Math.min(12, Math.max(3, Math.round(series / 2)));
  return { dias: ds, minutos: min, series, blocos };
}

const SUPINO_BARRA = "Barbell_Bench_Press_-_Medium_Grip", SUPINO_HALTER = "Dumbbell_Bench_Press", FLEXAO = "Pushups";

/** Lugar: casa ou academia e o exercício de peito que cabe ali (nomes e faixas do catálogo). */
export function dadosLugar(lugares?: readonly string[], equipamentos?: readonly string[]) {
  const casa = !lugares?.includes("academia") || lugares.includes("casa");
  const academia = !!lugares?.includes("academia");
  const ids = [...new Set(equipamentos ?? [])].filter((id) => Object.hasOwn(C.EQUIPMENT_BY_ID, id));
  const halter = C.EXERCISE_BY_ID[SUPINO_HALTER];
  const antes = C.EXERCISE_BY_ID[casa ? SUPINO_BARRA : FLEXAO];
  const depois = !casa ? C.EXERCISE_BY_ID[SUPINO_BARRA] : halter.eq.every((e) => ids.includes(e)) ? halter : C.EXERCISE_BY_ID[FLEXAO];
  const nomes = ids.map((id) => C.EQUIPMENT_BY_ID[id].nm);
  return { casa, academia, antes: antes.nm, depois: depois.nm, reps: depois.r, itens: nomes.slice(0, 3), mais: Math.max(0, nomes.length - 3) };
}

const FOCO_PADRAO: PriorityGroupId[] = ["peito", "costas", "pernas"];

/** Foco: os grupos escolhidos na ordem (ou os do objetivo, ou um exemplo), até o máximo do app. */
export function dadosFoco(grupos?: readonly string[], objetivo?: string): PriorityGroupId[] {
  let g = [...new Set(grupos ?? [])].filter((x): x is PriorityGroupId => (C.PRIORITY_GROUP_IDS as readonly string[]).includes(x));
  if (!g.length && (C.GOAL_IDS as readonly string[]).includes(objetivo ?? "")) g = C.groupsOfSubs(C.goalPreset(objetivo!));
  return (g.length ? g : FOCO_PADRAO).slice(0, C.MAX_PRIORITIES);
}

/** "a", "a e b", "a, b e c". */
export const juntar = (xs: readonly string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);
