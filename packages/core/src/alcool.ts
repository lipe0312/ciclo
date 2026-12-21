/** Volume da bebida (ml) e percentual de álcool por volume. */
export interface MedidaBebida { ml: number; teor: number | null }
export interface AlcoolDia { date: string; alcohol: boolean | null; ml: number | null; kcal: number | null; estimado: boolean }
export type RegistroBebida = Pick<AlcoolDia, "date" | "ml" | "kcal"> & { estimado?: boolean };
export function kcalBebida(ml: number, teor: number): number;
export function kcalBebida(ml: number, teor: number | null): number | null;
export function kcalBebida(ml: number, teor: number | null): number | null {
  return teor == null ? null : Math.round(ml * teor / 100 * 0.789 * 7);
}
export const medidaDoseLegada = (doses: number): MedidaBebida => ({ ml: doses * 50, teor: 40 });

/** Comida é a fonte das quantidades. Um registro explícito confirma o dia, mesmo sem volume informado. */
export function alcoolPorDia(checkouts: readonly Pick<AlcoolDia, "date" | "alcohol">[], bebidas: readonly RegistroBebida[]): AlcoolDia[] {
  const dias = new Map<string, AlcoolDia>();
  const dia = (date: string): AlcoolDia => {
    let valor = dias.get(date);
    if (!valor) {
      valor = { date, alcohol: null, ml: null, kcal: null, estimado: false };
      dias.set(date, valor);
    }
    return valor;
  };
  for (const c of checkouts) dia(c.date).alcohol = c.alcohol;
  for (const b of bebidas) {
    const d = dia(b.date);
    d.alcohol = true;
    if (b.ml != null) d.ml = (d.ml ?? 0) + b.ml;
    if (b.kcal != null) d.kcal = (d.kcal ?? 0) + b.kcal;
    if (b.estimado) d.estimado = true;
  }
  return [...dias.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function resumoAlcool(dias: readonly AlcoolDia[]) {
  const soma = (campo: "ml" | "kcal") => {
    const valores = dias.flatMap(d => d[campo] == null ? [] : [d[campo]]);
    return valores.length ? valores.reduce((a, b) => a + b, 0) : null;
  };
  return { alcoolDias: dias.filter(d => d.alcohol).length, alcoolMl: soma("ml"), alcoolKcal: soma("kcal") };
}

/** PUT parcial da bebida: campo ausente preserva o salvo, null explícito apaga; ml null sem teor enviado apaga o teor também.
 * Não valida: quem chama passa o resultado por `medidaIn`. */
export function mesclarMedida(atual: { ml: number | null; teor: number | null }, envio: { ml?: unknown; teor?: unknown }) {
  const ml = envio.ml === undefined ? atual.ml : envio.ml;
  const teor = envio.teor === undefined ? (envio.ml === null ? null : atual.teor) : envio.teor;
  return { ml, teor };
}

/** Linha de bebida da Comida, no formato mínimo que a migração local precisa (demo sem servidor). */
export interface LinhaBebidaLocal {
  id: string; date: string; text: string; kcal: number | null; prot: number | null;
  bebida?: boolean; ml?: number | null; teor?: number | null; estimado?: boolean; bebidaDiario?: boolean;
}

/** Só a marcação: registros `bebida-*` do recap antigo do dia viram bebida estimada do diário. Sem dose, sem linha nova.
 * A demo local não distingue edição manual (o Worker usa `manual`), então não há ramo para isso aqui. */
export function marcarBebidaLegada<T extends LinhaBebidaLocal>(linhas: readonly T[], date: string): T[] {
  return linhas.map(l => (l.date === date && !l.bebida && l.id.startsWith("bebida-"))
    ? { ...l, bebida: true, estimado: true, bebidaDiario: true } : l);
}

/** Mesma regra da migration 0197 do Worker, para a demo local. Registros `bebida-*` do recap viram bebida estimada do diário
 * (a edição manual os preserva); as doses antigas do checkout dão ml/teor à primeira linha do diário (menor id) e, sem nenhuma
 * bebida no dia, viram uma única linha nova. Reexecutar não duplica nem soma de novo. */
export function migrarBebidaLegada<T extends LinhaBebidaLocal>(linhas: readonly T[], date: string, doses: number, nova: (base: LinhaBebidaLocal) => T): T[] {
  const dia = marcarBebidaLegada(linhas, date);
  if (!(doses > 0)) return dia;
  const { ml, teor } = medidaDoseLegada(doses), kcal = kcalBebida(ml, teor);
  const doDia = dia.filter(l => l.date === date && l.bebida);
  if (!doDia.length) {
    return [...dia, nova({ id: `bebida-legado-${date}`, date, text: "Bebida (estimativa do registro antigo)", kcal, prot: 0, bebida: true, ml, teor, estimado: true, bebidaDiario: true })];
  }
  const alvo = doDia.filter(l => l.bebidaDiario).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
  // Idempotência: depois da 1ª execução o alvo já tem ml, então reexecutar cai aqui e a dose não é somada de novo.
  if (!alvo || alvo.ml != null) return dia; // já tem quantidade: nunca conta a dose duas vezes
  return dia.map(l => (l === alvo ? { ...l, ml, teor, kcal } : l));
}
