// #198 Funções puras da água digitada (litros): parse estrito e visor.
/** "2,5" ou "2.5" → 2.5; qualquer outra forma (0xA, 1e1, vazio) ou fora de [min, max] → null. */
export function parseLitros(txt: string, min: number, max: number): number | null {
  const t = txt.trim();
  if (!/^\d+([.,]\d+)?$/.test(t)) return null;
  const n = Math.round(Number(t.replace(",", ".")) * 1000) / 1000;
  return n >= min && n <= max ? n : null;
}
/** Até 2 casas, vírgula decimal, sem zeros sobrando (0,25 · 2,5 · 2). */
export const fmtLitros = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");
