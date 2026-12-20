// #404 Texto do box de métrica para o leitor de tela: valor, meta e estado, sempre juntos (a lib/grafico da #419 não muda isto).
/** "Proteína: média de 127 g/dia, meta 139 g. Faltam 12 g por dia. Abrir detalhe". Sem meta, a parte da meta some. */
export const rotuloDoBox = (nome: string, valor: string, unidade: string, meta: string | null, dica: string) =>
  `${nome}: média de ${valor} ${unidade}${meta ? `, ${meta}` : ""}. ${dica}. Abrir detalhe`;
/** #525 Rodapé do box (preview d01): a dica do core em minúscula, sem "kcal" no fim (a unidade está no valor) nem "da semana" depois de "média".
 *  O texto completo continua no aria-label (rotuloDoDia). */
export const rodapeCaixa = (texto: string) => {
  const t = texto.replace(/^Média da semana:.*/, "abaixo da média").replace(/^Faltam (.+) kcal$/, "Faltam $1").replace(/(média) da semana$/, "$1");
  return t.charAt(0).toLowerCase() + t.slice(1);
};
/** #431 Caixa do dia: "Proteína: 96 g hoje, de 140 g. Faltam 44 g. Abrir detalhe"; sem registro: "Sono: sem registro hoje. … Abrir detalhe". */
export const rotuloDoDia = (nome: string, valor: string | null, un: string, meta: string | null, dica: string) => valor == null
  ? `${nome}: sem registro hoje. Toque para registrar.` // #586 uma frase só (a dica "Sem registro hoje" repetia)
  : `${nome}: ${valor} ${un} hoje${meta ? `, ${meta}` : ""}. ${dica}. Abrir detalhe`;
