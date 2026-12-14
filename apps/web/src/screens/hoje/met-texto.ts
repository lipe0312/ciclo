// #404 Texto do box de métrica para o leitor de tela: valor, meta e estado, sempre juntos (a lib/grafico da #419 não muda isto).
/** "Proteína: média de 127 g/dia, meta 139 g. Faltam 12 g por dia. Abrir detalhe". Sem meta, a parte da meta some. */
export const rotuloDoBox = (nome: string, valor: string, unidade: string, meta: string | null, dica: string) =>
  `${nome}: média de ${valor} ${unidade}${meta ? `, ${meta}` : ""}. ${dica}. Abrir detalhe`;
