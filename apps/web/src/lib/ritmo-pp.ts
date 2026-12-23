// #655 O ritmo dos Primeiros passos num lugar só: é aqui que se ajusta. As molas do kit (lib/onda/molas.css) não mudam;
// a tela e as cenas multiplicam o tempo delas. "Reduzir movimento" não anima nada.

/** Duração de cada cena (ms) por nível gráfico; o Econômico usa a versão curta. */
export const CENA_MS = { alto: 3600, eco: 1950 } as const;
/** Quanto o quadro final fica para ser lido antes de a pergunta entrar; sem movimento, é a cena inteira parada. */
export const LEITURA_MS = { alto: 1400, eco: 1050, semMovimento: 3900 } as const;
/** Quanto os atrasos das cenas encolhem no Econômico (o mesmo número de --cn-ritmo, em cenas.css). */
export const RITMO_ECO = 0.55;
/** Sobre o tempo das molas do kit: entrada de cada peça das cenas, troca de pergunta, reação e linhas do resumo. */
export const RITMO_PECA = 1.4;

/** Quando cada peça das cenas entra (ms, nível Alto). Nada começa depois de 2600, para a última terminar antes do fim. */
export const TEMPO = {
  ia: { eu: 225, cartao: 600, digitando: 900, resposta: 1725, troca: 2250, ajustado: 2550 },
  semana: { dias: 225, porDia: 75, blocos: 525, porBloco: 45, porColuna: 150, resumo: 1800 },
  casa: { lugar: 300, equipamento: 900, troca: 1800, adaptado: 2475 },
  foco: { primeiro: 450, porGrupo: 390, legenda: 2475 },
} as const;
