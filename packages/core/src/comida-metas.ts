type Meta = "proteina" | "kcal" | "agua";
const PASSOS = { proteina: [1, 1, 3], kcal: [50, 1200, 6000], agua: [250, 500, 8000] } as const;
const limitar = (valor: number, min: number, max: number) => Math.max(min, Math.min(max, valor));

/** Proteína recebe g/kg e devolve g/dia. As demais metas mantêm a unidade armazenada. */
export function passoMetaComida(meta: Meta, valor: number, direcao: -1 | 1, kg = 70): number {
  const [passo, min, max] = PASSOS[meta];
  if (meta === "proteina") {
    const decimos = limitar(Math.round(valor * 10) + direcao * passo, min * 10, max * 10);
    return limitar(Math.round(kg * decimos / 10), 20, 500);
  }
  return limitar(valor + direcao * passo, min, max);
}
