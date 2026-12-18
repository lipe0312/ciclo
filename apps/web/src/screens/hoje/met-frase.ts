import { MEALS, MEAL_NM, META_SONO_H } from "@ciclo/core";
import type { MetricaId } from "@ciclo/core";

// #544 Frase-resumo do cartão que cresce do box (preview d01: "Café 28 g · almoço 42 g · lanche 26 g."). Fora do JS inicial: só o cartão (lazy) usa.
export interface RefeicaoDia { nome: string; kcal: number; prot: number }
const n0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Kcal e proteína de hoje somadas por refeição, na ordem do dia (café a ceia). Linha sem refeição ou sem número fica de fora. */
export function refeicoesDoDia(rows: readonly { meal?: string | null; kcal: number | null; prot: number | null }[]): RefeicaoDia[] {
  return MEALS.map((m) => {
    const rs = rows.filter((r) => r.meal === m && (r.kcal != null || r.prot != null));
    return { nome: MEAL_NM[m], kcal: rs.reduce((a, r) => a + (r.kcal ?? 0), 0), prot: rs.reduce((a, r) => a + (r.prot ?? 0), 0), n: rs.length };
  }).filter((r) => r.n > 0).map(({ nome, kcal, prot }) => ({ nome, kcal: Math.round(kcal), prot: Math.round(prot) }));
}

/** UMA frase por caixa. Valores já formatados (`valor`, `media`); `dica` é a do core. Sem registro hoje, diz isso (a folha abre mesmo assim). */
export function fraseDoBox(i: { id: MetricaId; valor: string | null; dica: string; media: string | null; refeicoes: readonly RefeicaoDia[]; litros?: number }): string {
  const dica = i.dica ? `${i.dica}.` : "", media = i.media ? `Média da semana: ${i.media}.` : "";
  const junta = (...p: string[]) => p.filter(Boolean).join(" ");
  if (i.id === "prot" || i.id === "kcal") {
    if (i.valor == null) return "Nada registrado hoje.";
    const lista = i.id === "prot" ? i.refeicoes.map((r) => `${minuscula(r.nome)} ${n0.format(r.prot)} g`).join(" · ")
      : `${i.refeicoes.map((r) => `${minuscula(r.nome)} ${n0.format(r.kcal)}`).join(" · ")} kcal`;
    return junta(i.refeicoes.length ? `${lista.charAt(0).toUpperCase()}${lista.slice(1)}.` : "", dica);
  }
  if (i.id === "agua") {
    if (i.valor == null) return junta("Nada registrado hoje.", media);
    const copos = Math.round((i.litros ?? 0) * 4);
    return junta(`${copos} ${copos === 1 ? "copo" : "copos"} de 250 ml hoje.`, media);
  }
  if (i.valor == null) return junta("Sem check-in hoje.", media);
  return junta(`Dormiu ${i.valor}, meta ${META_SONO_H}h.`, /^Faltam/.test(i.dica) ? dica : "", media); // "Ok" e "Meta batida" já estão no ícone da dica
}
