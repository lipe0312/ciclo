// #654 O que cada cena mostra, a partir das respostas (nada sai do aparelho), e a linha do tempo de cada uma.
// Resposta que falta ou vem torta cai num exemplo seguro: a cena nunca fica vazia nem quebra.
import * as C from "@ciclo/core";
import type { Dow, PriorityGroupId } from "@ciclo/core";

export { CENA_MS, LEITURA_MS, RITMO_ECO, RITMO_PECA, TEMPO } from "../ritmo-pp.ts"; // os tempos ficam num lugar só

const DIAS_PADRAO: Dow[] = ["seg", "qua", "sex"];
const MINUTOS_PADRAO = 45;

/** Semana: os dias marcados (na ordem da semana), a duração e as séries que cabem nela (a conta do planejador). */
export function dadosSemana(dias?: readonly string[], minutos?: number) {
  const marcados = C.DOWS.filter((d) => dias?.includes(d));
  const temMinutos = typeof minutos === "number" && minutos >= 20 && minutos <= 180;
  const min = temMinutos ? Math.round(minutos) : MINUTOS_PADRAO;
  const series = C.capDeSeries(min);
  /** blocos desenhados em cada dia: acompanham a duração sem virar um paredão (3 a 12); o número escrito não tem teto */
  const blocos = Math.min(12, Math.max(3, Math.round(series / 2)));
  return { exemplo: !marcados.length || !temMinutos, dias: marcados.length ? marcados : DIAS_PADRAO, minutos: min, series, blocos };
}

const SUPINO_BARRA = "Barbell_Bench_Press_-_Medium_Grip", SUPINO_HALTER = "Dumbbell_Bench_Press", FLEXAO = "Pushups";

/** Letras que a lista de aparelhos pode ocupar antes de virar "e mais N" (cabe em duas linhas em 320 px). */
const LETRAS_DA_LISTA = 40;

/** Lugar: casa ou academia e o supino que cabe ali. Só muda de exercício quando o com barra não cabe no que foi marcado
 *  (a mesma regra do planejador: todo aparelho do exercício precisa estar na lista). */
export function dadosLugar(lugares?: readonly string[], equipamentos?: readonly string[]) {
  const academia = !!lugares?.includes("academia");
  const casa = !academia || !!lugares?.includes("casa");
  const ids = [...new Set(equipamentos ?? [])].filter((id) => Object.hasOwn(C.EQUIPMENT_BY_ID, id));
  const cabe = (id: string) => C.EXERCISE_BY_ID[id].eq.every((e) => ids.includes(e));
  const antes = C.EXERCISE_BY_ID[SUPINO_BARRA];
  const depois = !casa || cabe(SUPINO_BARRA) ? antes : C.EXERCISE_BY_ID[cabe(SUPINO_HALTER) ? SUPINO_HALTER : FLEXAO];
  const nomes = ids.map((id) => C.EQUIPMENT_BY_ID[id].nm);
  let n = Math.min(3, nomes.length);
  while (n > 1 && nomes.slice(0, n).join(", ").length > LETRAS_DA_LISTA) n--;
  const exemplo = !academia && !lugares?.includes("casa");
  return { exemplo, casa, academia, antes: antes.nm, depois: depois.nm, mudou: depois !== antes, reps: depois.r, itens: nomes.slice(0, n), mais: nomes.length - n };
}

const FOCO_PADRAO: PriorityGroupId[] = ["peito", "costas", "pernas"];

/** Foco: os grupos escolhidos na ordem (ou os do objetivo, ou um exemplo), até o máximo do app. */
export function dadosFoco(grupos?: readonly string[], objetivo?: string) {
  let g = [...new Set(grupos ?? [])].filter((x): x is PriorityGroupId => (C.PRIORITY_GROUP_IDS as readonly string[]).includes(x));
  if (!g.length && (C.GOAL_IDS as readonly string[]).includes(objetivo ?? "")) g = C.groupsOfSubs(C.goalPreset(objetivo!));
  return { exemplo: !g.length, grupos: (g.length ? g : FOCO_PADRAO).slice(0, C.MAX_PRIORITIES) };
}

/** "a", "a e b", "a, b e c". */
export const juntar = (xs: readonly string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);
