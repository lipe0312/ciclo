// #431 Regras do registro rápido da folha de métrica (puras, testadas em test/hoje-registro-431.test.ts).
// Água: soma 250 ml ao checkout do dia SEM mexer nas outras respostas; num dia sem checkout, a resposta de álcool que já existe
// (bebida na Comida, relato do Chat) segue junto e nunca vira "sem resposta" por causa da água; o servidor aceita até 10 L.
// Sono: troca só as horas do check-in que veio do Diário (a nota mora lá; a semana do /api/state não traz a nota).
import type { CheckinVals, Checkout } from "../../lib/diario/estado.ts";

export const AGUA_PASSO_ML = 250, AGUA_MAX_ML = 10000;

/** O checkout para gravar com +250 ml, ou null se passaria de 10 L. `co`: o checkout do dia relido do Diário; `vazio`: o checkout em branco. */
export function aguaNoCheckout(co: Checkout | undefined, vazio: Checkout, alcool: { resposta: boolean | null | undefined; dia: boolean | null | undefined }): Checkout | null {
  const ml = (co?.waterMl ?? 0) + AGUA_PASSO_ML;
  if (ml > AGUA_MAX_ML) return null;
  if (co) return { ...co, waterMl: ml };
  const resp = alcool.resposta !== undefined ? alcool.resposta : alcool.dia === false ? false : null;
  return { ...vazio, waterMl: ml, alcohol: resp, alcoholReported: resp };
}

/** Cabe mais um copo hoje? */
export const cabeAgua = (co: Checkout | undefined) => (co?.waterMl ?? 0) + AGUA_PASSO_ML <= AGUA_MAX_ML;

/** O check-in com as novas horas de sono, ou null se o check-in do Diário (com a nota) não está em mãos: aí não grava (não apaga a nota). */
export function sonoNoCheckin(doDiario: CheckinVals | undefined, horas: number): CheckinVals | null {
  if (!doDiario || !Number.isInteger(horas) || horas < 5 || horas > 9) return null;
  return { ...doDiario, sleepH: horas };
}
