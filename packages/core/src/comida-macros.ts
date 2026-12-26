// #573 Carboidrato e gordura visíveis e grátis (registro com 4 macros). Regra do dono: as calorias NÃO mudam. O kcal de cada
// item, refeição e dia continua vindo da fonte (TACO, rótulo/Open Food Facts, base pessoal, valor informado); nada aqui recalcula
// kcal por 4·P + 4·C + 9·G. Carboidrato e gordura são só leitura a mais e, se a pessoa quiser, uma meta personalizada opcional
// (desligada por padrão); a proteína continua a única meta padrão. Sem o valor = null ("—" na tela), nunca zero falso. Puro.
import { MEALS, registrosQueContam } from "./comida.ts";
import type { LinhaComida, Meal } from "./comida.ts";

/** carb e gordura (g) de um registro ou item; ausente/null = sem o dado. */
export interface MacrosOpc { carb?: number | null; gord?: number | null }
/** Soma de carb e gordura. `parcial` = algum registro de comida ficou sem o valor: a soma é só do que tem (o dia está incompleto). */
export interface SomaMacros { carb: number | null; gord: number | null; parcial: boolean }

const r1 = (n: number) => Math.round(n * 10) / 10;
const tem = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Os 4 macros de uma porção a partir do valor por 100 g (TACO, rótulo do Open Food Facts, base pessoal). O kcal é o da fonte. */
export function macrosDaPorcao(por100: { kcal: number; prot: number; carb: number; gord: number }, g: number) {
  const f = g / 100;
  return { kcal: Math.round(por100.kcal * f), prot: r1(por100.prot * f), carb: r1(por100.carb * f), gord: r1(por100.gord * f) };
}

/** carb/gordura de um registro a partir dos itens: só quando TODOS os itens têm o valor (senão null). */
export function macrosDosItens(itens: readonly MacrosOpc[]): { carb: number | null; gord: number | null } {
  const soma = (k: "carb" | "gord") => (itens.length && itens.every((i) => tem(i[k])) ? r1(itens.reduce((s, i) => s + (i[k] as number), 0)) : null);
  return { carb: soma("carb"), gord: soma("gord") };
}

/** Só as chaves com o dado (o formato antigo das respostas não ganha `carb: null`). */
export const comDado = (m: MacrosOpc): MacrosOpc => ({ ...(m.carb != null ? { carb: m.carb } : {}), ...(m.gord != null ? { gord: m.gord } : {}) });

/** Soma de registros (dia, refeição): o que tem o valor soma; sem nenhum = null. Bebida fica fora do "incompleto" (álcool não tem o dado). */
export function somarMacros(linhas: readonly (MacrosOpc & { bebida?: boolean })[]): SomaMacros {
  const soma = (k: "carb" | "gord") => { const xs = linhas.filter((l) => tem(l[k])); return xs.length ? r1(xs.reduce((s, l) => s + (l[k] as number), 0)) : null; };
  const carb = soma("carb"), gord = soma("gord");
  const falta = linhas.some((l) => !l.bebida && (!tem(l.carb) || !tem(l.gord)));
  return { carb, gord, parcial: falta && (carb != null || gord != null) };
}

/** O dia como conta (#247: estimativa trocada pelo real e substituída ficam fora), em carb e gordura. */
export function macrosDoDia<T extends LinhaComida & MacrosOpc>(rows: readonly T[], date: string): SomaMacros {
  return somarMacros(registrosQueContam(rows.filter((r) => r.date === date)));
}
/** Por refeição do dia: só as refeições com registro aparecem. */
export function macrosPorRefeicao<T extends LinhaComida & MacrosOpc>(rows: readonly T[], date: string): Partial<Record<Meal | "sem", SomaMacros>> {
  const dia = registrosQueContam(rows.filter((r) => r.date === date));
  const out: Partial<Record<Meal | "sem", SomaMacros>> = {};
  for (const m of [...MEALS, "sem"] as const) {
    const xs = dia.filter((r) => (r.meal ?? "sem") === m);
    if (xs.length) out[m] = somarMacros(xs);
  }
  return out;
}

/** Teto de carboidrato e gordura de UMA refeição (g), o mesmo CHECK de `food_log` (0573_573_carb_gordura.sql). */
export const TETO_MACROS_REFEICAO = { carb: 2500, gord: 1000 } as const;
const milhar = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
/** Refeição acima do teto: a mensagem que explica o conserto (recusa na prévia, antes do banco); dentro = null. */
export function foraDoTetoMacros(m: MacrosOpc, nome = "A refeição"): string | null {
  for (const [k, rot] of [["carb", "carboidrato"], ["gord", "gordura"]] as const) {
    const v = m[k], teto = TETO_MACROS_REFEICAO[k];
    if (tem(v) && v > teto) return `${nome} soma ${milhar(v)} g de ${rot}, acima do teto de ${milhar(teto)} g por refeição: confira os itens (valor por porção, não por pacote) ou divida em refeições`;
  }
  return null;
}

// ---------- meta personalizada (opcional, desligada por padrão) ----------
/** Limites da meta personalizada em g/dia. No perfil: `diet.carbMeta`/`diet.gordMeta`, 0 = desligada. */
export const META_CARB = { min: 20, max: 1000, inicio: 200 } as const, META_GORD = { min: 10, max: 400, inicio: 60 } as const;
const meta = (v: unknown, lim: { min: number; max: number }) => (tem(v) && v >= lim.min && v <= lim.max ? Math.round(v) : null);
/** As metas personalizadas em vigor (null = sem meta: só aparece o valor). */
export function metasMacros(diet: { carbMeta?: unknown; gordMeta?: unknown } | null | undefined): { carb: number | null; gord: number | null } {
  return { carb: meta(diet?.carbMeta, META_CARB), gord: meta(diet?.gordMeta, META_GORD) };
}
/** Aparecem por padrão; a preferência "Mostrar no resumo do dia → Carboidrato e gordura" esconde. */
export const macrosVisiveis = (mostrar: { macros?: boolean } | null | undefined) => mostrar?.macros !== false;
/** Parte da meta personalizada (teto 100); sem meta ou sem valor = null. */
export const progressoMacro = (valor: number | null, metaG: number | null) => (valor == null || !metaG ? null : Math.min(100, Math.round((valor / metaG) * 100)));
