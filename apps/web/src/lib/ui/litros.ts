// #198 Funções puras da água digitada (litros): parse estrito e visor.
/** "2,5" ou "2.5" → 2.5; qualquer outra forma (0xA, 1e1, vazio) ou fora de [min, max] → null. */
export function parseLitros(txt: string, min: number, max: number): number | null {
  const t = txt.trim();
  if (!/^\d+([.,]\d+)?$/.test(t)) return null;
  const n = Math.round(Number(t.replace(",", ".")) * 100) / 100; // #254 2 casas, como o visor; o limite vale depois de arredondar
  return n >= min && n <= max ? n : null;
}
/** Até 2 casas, vírgula decimal, sem zeros sobrando (0,25 · 2,5 · 2). */
export const fmtLitros = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");

/** #254 O que fazer ao fechar o campo: `confirma` = ainda não há valor salvo (vazio ou só sugestão), então Enter com o mesmo texto confirma e grava. Blur sem mudança nunca grava. */
export function decidirLitros(txt: string, ini: string, o: { min: number; max: number; confirma: boolean; enter: boolean }):
  { acao: "nada" } | { acao: "invalido" } | { acao: "grava"; n: number } {
  if (txt.trim() === ini.trim() && !(o.confirma && o.enter)) return { acao: "nada" };
  const n = parseLitros(txt, o.min, o.max);
  return n == null ? { acao: "invalido" } : { acao: "grava", n };
}
