// #431 Regras do registro rápido da folha de métrica (puras, testadas em test/hoje-registro-431.test.ts).
// Água: soma 250 ml ao checkout do dia SEM mexer nas outras respostas; num dia sem checkout, a resposta de álcool que já existe
// (bebida na Comida, relato do Chat) segue junto e nunca vira "sem resposta" por causa da água; o servidor aceita até 10 L.
// (#544 o sono não se registra mais pela folha: o botão leva ao Diário, onde mora o check-in com a nota.)
import type { Checkout } from "../../lib/diario/estado.ts";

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
