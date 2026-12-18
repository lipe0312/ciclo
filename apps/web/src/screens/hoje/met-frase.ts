import { MEALS, MEAL_NM, META_SONO_H } from "@ciclo/core";
import type { MetricaId } from "@ciclo/core";

// #544 Frase-resumo do cartão que cresce do box (preview d01: "Café 28 g · almoço 42 g · lanche 26 g."). Fora do JS inicial: só o cartão (lazy) usa.
/** `null` = a refeição não tem esse dado (nunca vira 0: a frase omite a refeição desse número). */
export interface RefeicaoDia { nome: string; kcal: number | null; prot: number | null }
const n0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const n2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Kcal e proteína de hoje somadas por refeição, na ordem do dia (café a ceia). Sem nenhum número numa refeição, ela fica de fora;
 *  uma refeição com kcal e sem proteína leva `prot: null` (e some só da frase de proteína). */
export function refeicoesDoDia(rows: readonly { meal?: string | null; kcal: number | null; prot: number | null }[]): RefeicaoDia[] {
  const soma = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0)) : null; };
  return MEALS.map((m) => {
    const rs = rows.filter((r) => r.meal === m);
    return { nome: MEAL_NM[m], kcal: soma(rs.map((r) => r.kcal)), prot: soma(rs.map((r) => r.prot)) };
  }).filter((r) => r.kcal != null || r.prot != null);
}

/** UMA frase por caixa. Valores já formatados (`valor`, `media`); `dica` é a do core e vai sempre no texto (o ícone dela é decorativo).
 *  Sem registro hoje, diz isso (o cartão abre mesmo assim). Água fala do volume registrado (L), não de copos arredondados. */
export function fraseDoBox(i: { id: MetricaId; valor: string | null; dica: string; media: string | null; refeicoes: readonly RefeicaoDia[]; litros?: number }): string {
  const dica = i.dica ? `${i.dica}.` : "", media = i.media ? `Média da semana: ${i.media}.` : "";
  const junta = (...p: string[]) => p.filter(Boolean).join(" ");
  if (i.id === "prot" || i.id === "kcal") {
    if (i.valor == null) return "Nada registrado hoje.";
    const itens = i.id === "prot" ? i.refeicoes.filter((r) => r.prot != null).map((r) => `${minuscula(r.nome)} ${n0.format(r.prot!)} g`)
      : i.refeicoes.filter((r) => r.kcal != null).map((r) => `${minuscula(r.nome)} ${n0.format(r.kcal!)}`);
    const lista = itens.length ? `${itens.join(" · ")}${i.id === "kcal" ? " kcal" : ""}` : "";
    return junta(lista ? `${lista.charAt(0).toUpperCase()}${lista.slice(1)}.` : "", dica);
  }
  if (i.id === "agua") {
    if (i.valor == null) return junta("Nada registrado hoje.", media);
    return junta(`${n2.format(i.litros ?? 0)} L registrados hoje.`, media);
  }
  if (i.valor == null) return junta("Sem check-in hoje.", media);
  return junta(`Dormiu ${i.valor}, meta ${META_SONO_H}h.`, dica, media);
}
