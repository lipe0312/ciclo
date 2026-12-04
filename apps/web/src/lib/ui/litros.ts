// #198 Funções puras da água digitada (litros): parse estrito e visor.
/** "2,5" ou "2.5" → 2.5; qualquer outra forma (0xA, 1e1, vazio) ou fora de [min, max] → null.
 * #254 Em inteiros (sem erro de ponto flutuante): o limite vale sobre o digitado (10,0004 > 10 é inválido) e a 3ª casa arredonda para cima a partir de 5 (1,005 → 1,01). */
export function parseLitros(txt: string, min: number, max: number): number | null {
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(txt.trim());
  if (!m) return null;
  const frac = m[2] ?? "", cent = Number(m[1]) * 100 + Number(frac.padEnd(2, "0").slice(0, 2)), resto = /[1-9]/.test(frac.slice(2));
  if (cent < min * 100 || cent > max * 100 || (cent === max * 100 && resto)) return null; // min e max sobre o digitado
  return (cent + (frac[2] >= "5" ? 1 : 0)) / 100;
}
/** Até 2 casas, vírgula decimal, sem zeros sobrando (0,25 · 2,5 · 2). */
export const fmtLitros = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");

/** #254 O que fazer ao fechar o campo. `confirma` = ainda não há valor salvo (vazio ou só sugestão): Enter com o mesmo texto, ou blur depois de o dono digitar (`tocou`), grava no rascunho. Blur sem digitar nada nunca grava. */
export function decidirLitros(txt: string, ini: string, o: { min: number; max: number; confirma: boolean; enter: boolean; tocou?: boolean }):
  { acao: "nada" } | { acao: "invalido" } | { acao: "grava"; n: number } {
  if (txt.trim() === ini.trim() && !(o.confirma && (o.enter || o.tocou))) return { acao: "nada" };
  const n = parseLitros(txt, o.min, o.max);
  return n == null ? { acao: "invalido" } : { acao: "grava", n };
}
