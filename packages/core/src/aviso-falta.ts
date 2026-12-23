// #668 O aviso "Ontem era <treino>. Não deu?": qual dia sem resposta avisar, respeitando a dispensa guardada no aparelho.

/** `misses` = dias planejados sem resposta, em ordem; `dispensadaAte` = o dia cujo aviso a pessoa dispensou. Dispensar não grava presença
 *  nem falta: só cala o aviso daquele dia (os anteriores não pulam no lugar). Um dia novo sem registro volta a avisar. */
export function faltaParaAvisar(misses: readonly string[], dispensadaAte: string | null | undefined): string | null {
  const dia = misses.at(-1);
  return dia && !(dispensadaAte && dia <= dispensadaAte) ? dia : null;
}
