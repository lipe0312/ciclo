// #415 Proporção da proteína da refeição (D-03, ponto 3 = C, decisao-comida.md "A proporção da proteína (fórmula)"):
// % = round(P × 4 × 100 ÷ K), P = proteína em g, K = kcal da refeição (itens + bebidas, ou o ajuste manual). 4 kcal/g é o
// fator de Atwater. Teto de 100%; K = 0 → sem proporção (anel vazio). Funções puras; o anel e o rótulo são do front.

export const KCAL_POR_G_PROTEINA = 4;
export const ROTULO_SEM_KCAL = "Sem calorias para calcular a proporção";

export interface PropProt { /** 0 a 100; null quando não há calorias para calcular (anel vazio) */ pct: number | null; /** sempre escrito: "34% das kcal vêm da proteína" */ rotulo: string }

/** Parte das calorias da refeição que vem da proteína. Bebida sem proteína = 0%; K inválido ou 0 = `pct` null. */
export function propProt(t: { kcal: number | null | undefined; prot: number | null | undefined }): PropProt {
  const k = t.kcal;
  if (k == null || !Number.isFinite(k) || k <= 0) return { pct: null, rotulo: ROTULO_SEM_KCAL };
  const p = t.prot != null && Number.isFinite(t.prot) && t.prot > 0 ? t.prot : 0;
  const pct = Math.min(100, Math.round((p * KCAL_POR_G_PROTEINA * 100) / k));
  return { pct, rotulo: `${pct}% das kcal vêm da proteína` };
}

export interface TotaisRefeicao { kcal: number; prot: number }
const num = (n: number | null | undefined) => (n != null && Number.isFinite(n) ? n : 0);

/** Tira só o ruído de ponto flutuante (0,1 + 0,2): nunca arredonda a conta; a exibição arredonda (kcal inteiro, proteína 0,1). */
const limpa = (n: number) => Math.round(n * 1e6) / 1e6;
/** Soma os itens e as bebidas da refeição com os valores crus (a proporção sai deles, sem arredondar antes). O ajuste manual vence, campo a campo; null = sem ajuste. */
export function totaisRefeicao(itens: readonly { kcal?: number | null; prot?: number | null }[], ajuste?: { kcal?: number | null; prot?: number | null } | null): TotaisRefeicao {
  const kcal = limpa(itens.reduce((s, i) => s + num(i.kcal), 0)), prot = limpa(itens.reduce((s, i) => s + num(i.prot), 0));
  return { kcal: ajuste?.kcal != null ? ajuste.kcal : kcal, prot: ajuste?.prot != null ? ajuste.prot : prot };
}
