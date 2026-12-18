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
 * #529 As escolhas do fim da conversa (sugestões + chips "Não comi") somam no máximo `max` (3, Hick: decisao-comida §3), contando o chip mantido
 * para desfazer. Ordem de prioridade: o que já foi marcado (desfazer) > "Não comi" da refeição (a sugestão "Não X" ou o chip, no lugar do "Esqueci X")
 * > as demais sugestões, na ordem do core > chips de outras refeições sem registro (a mais recente primeiro). Sem repetir: a refeição da sugestão
 * "Não X" não vira chip. As outras aparecem uma a uma, conforme se marca (a sugestão avança sozinha).
 */
export function escolhasDoFim<M extends string, S extends { acao: string; meal?: M }>({ sug, opcoes, marcado, max = 3 }: {
  sug: readonly S[]; opcoes: readonly M[]; marcado: ReadonlySet<M>; max?: number;
}): { sugs: S[]; chips: M[] } {
  type It = { k: "chip"; m: M } | { k: "sug"; s: S };
  const naoSug = sug.filter((x) => x.acao === "nao_comi" && x.meal);
  const jaNao = new Set(naoSug.map((x) => x.meal as M));
  const livres = opcoes.filter((m) => !marcado.has(m) && !jaNao.has(m));
  const fila: It[] = [
    ...opcoes.filter((m) => marcado.has(m)).map((m): It => ({ k: "chip", m })),
    ...naoSug.map((s): It => ({ k: "sug", s })),
  ];
  // "Esqueci X" cede a vaga ao "Não comi" de X (o chip), mas não o impede
  for (const s of sug) {
    if (s.acao === "nao_comi") continue;
    if (s.acao === "esqueci" && s.meal && livres.includes(s.meal)) fila.push({ k: "chip", m: s.meal });
    fila.push({ k: "sug", s });
  }
  for (const m of [...livres].reverse()) fila.push({ k: "chip", m });
  const vistos = new Set<M>(), ficam: It[] = [];
  for (const it of fila) {
    if (ficam.length >= max) break;
    if (it.k === "chip") { if (vistos.has(it.m)) continue; vistos.add(it.m); }
    ficam.push(it);
  }
  const chips = new Set(ficam.flatMap((x) => (x.k === "chip" ? [x.m] : [])));
  const sugs = new Set(ficam.flatMap((x) => (x.k === "sug" ? [x.s] : [])));
  return { sugs: sug.filter((x) => sugs.has(x)), chips: opcoes.filter((m) => chips.has(m)) };
}
