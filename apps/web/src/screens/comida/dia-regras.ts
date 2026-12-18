// #426 Regras puras do dia da Comida: a data vinda do link, a janela de 30 dias e o gesto de arrastar. Sem DOM nem store (testável).

/** AAAA-MM-DD que existe no calendário (2026-02-30 não passa). */
export const ehDataISO = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(`${s}T12:00:00Z`).getTime(); // mês 13 dá Invalid Date: sem toISOString, que lançaria RangeError
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
};

/** Dia que a Comida aceita: data real, não mais antiga que `minimo` e nunca depois de `hoje`. */
export const diaValido = (d: string, hoje: string, minimo: string) => ehDataISO(d) && d >= minimo && d <= hoje;

/** Dia inicial da tela: a data do link (`#comida/2026-12-10`) se for válida; sem data ou inválida, hoje. */
export const diaInicial = (parte: string | undefined, hoje: string, minimo: string) => parte != null && diaValido(parte, hoje, minimo) ? parte : hoje;

/** Arrastar para a direita volta um dia (-1), para a esquerda avança (+1); curto ou mais vertical que lateral é rolagem (0). */
export function sentidoDoArrasto(dx: number, dy: number, minimo = 64): -1 | 0 | 1 {
  if (Math.abs(dx) < minimo || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
  return dx > 0 ? -1 : 1;
}

/**
 * #529 Chips "Não comi" do fim da conversa. A fileira de sugestões já oferece uma refeição ("Não jantei", "Esqueci o lanche"): ela não se repete aqui,
 * e as escolhas somadas ficam em `max` (3, Hick: decisao-comida §3). O que já foi marcado fica sempre, para desfazer. Se as sugestões não oferecem
 * nenhuma refeição (dia passado), sobra ao menos 1 chip, a mais recente. As outras aparecem uma a uma, conforme se marca (a sugestão avança sozinha).
 */
export function chipsNaoComi<M extends string>({ opcoes, marcado, jaOferecidas, escolhas, max = 3 }: {
  opcoes: readonly M[]; marcado: ReadonlySet<M>; jaOferecidas: readonly M[]; escolhas: number; max?: number;
}): M[] {
  const livres = opcoes.filter((m) => !marcado.has(m) && !jaOferecidas.includes(m));
  const vaga = Math.max(jaOferecidas.length ? 0 : 1, max - escolhas);
  const entram = new Set(vaga > 0 ? livres.slice(-vaga) : []);
  return opcoes.filter((m) => marcado.has(m) || entram.has(m));
}
