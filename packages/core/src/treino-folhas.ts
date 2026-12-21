// #429 Regras puras das folhas e do cartão do modo treino (D-02 §6): qual série o chip pendente pode remover, os selos do item na lista
// e o alcance da troca (Hoje | Sempre). A tela só desenha o que sai daqui.

/** Índice da série que o chip pendente pode remover: só a última, só se ainda não foi feita e só se sobra ao menos uma. -1 = nenhuma. */
export function serieRemovivel(feitas: readonly boolean[]): number {
  const u = feitas.length - 1;
  return feitas.length > 1 && !feitas[u] ? u : -1;
}

export interface Selo { id: "par" | "revisao" | "personalizado" | "trocado"; estado: "info" | "falta"; texto: string }
/** Selos do item na lista do treino, como dica ícone + texto: A1/A2 (com o parceiro, se conhecido), "seu · em revisão" (edição à mão que o
 *  Chat ainda vai revisar), "personalizado" e "trocado". */
export function selosDoItem(it: { par?: string; manual?: boolean; personalizado?: boolean; trocado?: boolean }, parceiro?: string): Selo[] {
  const s: Selo[] = [];
  if (it.par) s.push({ id: "par", estado: "info", texto: parceiro ? `${it.par} · com ${parceiro}` : it.par });
  if (it.manual) s.push({ id: "revisao", estado: "falta", texto: "seu · em revisão" });
  if (it.personalizado) s.push({ id: "personalizado", estado: "info", texto: "personalizado" });
  if (it.trocado) s.push({ id: "trocado", estado: "info", texto: "trocado" });
  return s;
}

/** Trocar por outra parte do músculo não fixa "Sempre": a semana repõe a parte que saiu, então vale só hoje. */
export const escopoDaTroca = (escopo: "hoje" | "sempre", outraParte: boolean): "hoje" | "sempre" => (outraParte ? "hoje" : escopo);
