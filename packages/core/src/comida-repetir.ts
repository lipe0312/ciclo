// #575 Repetir o que se come sempre. Puro (sem IA): olha os registros por refeição e responde "igual a ontem", "a combinação mais
// frequente dos últimos 14 dias (a partir de 3 repetições)" e "já repetiu 3 vezes: salvar como refeição?". Fica fora do índice do core
// (o JS inicial está no teto): a tela Comida importa `@ciclo/core/comida-repetir`. O texto da pessoa é dado: aqui só se compara e se soma.
import { normTexto } from "./comida-conversa.ts";
import { TEXTO_NAO_LEMBRO } from "./comida.ts";
import type { Meal } from "./comida.ts";

/** Uma linha do registro de comida (só o que a regra lê). Bebidas ficam de fora, quem chama as filtra. */
export interface RegistroRefeicao { date: string; meal: Meal | null; text: string; kcal: number | null; prot: number | null }
/** Uma combinação: o que foi comido numa refeição de um dia, com o total. */
export interface Combinacao { meal: Meal; texto: string; kcal: number; prot: number }
export interface Frequente extends Combinacao { vezes: number }

/** Janela da combinação frequente: os 14 dias do app (hoje e os 13 antes; é o que a tela carrega) e mínimo de repetições para virar sugestão. */
export const JANELA_REPETIR = 13;
export const MIN_REPETICOES = 3;

const addDias = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const SEPARADOR = /[,;]|\be\b|\+/;
/** Identidade da combinação: o CONJUNTO de itens, sem acento nem caixa e em qualquer ordem. "arroz" + "feijão" em duas linhas, "arroz, feijão" e "Feijão e arroz" dão a mesma chave. */
export const chaveCombinacao = (textos: readonly string[]) => [...new Set(textos.flatMap((t) => t.split(SEPARADOR)).map(normTexto).filter(Boolean))].sort().join("|");

/** Dois textos de refeição são a mesma combinação (mesmo conjunto de itens). */
export const mesmaCombinacao = (a: string, b: string) => chaveCombinacao([a]) === chaveCombinacao([b]);

/** O texto da API tem no máximo 2000 caracteres: a refeição juntada de várias linhas é cortada nele. */
export const TEXTO_MAX = 2000;
const juntar = (textos: readonly string[]) => textos.join(", ").slice(0, TEXTO_MAX);

/** Agrupa por dia e refeição (na ordem dos registros), já com texto e totais. */
function porDiaERefeicao(regs: readonly RegistroRefeicao[], de: string, ate: string, meal?: Meal) {
  const grupos = new Map<string, { date: string; meal: Meal; textos: string[]; kcal: number; prot: number }>();
  for (const x of regs) {
    const texto = (x.text ?? "").trim();
    if (!x.meal || !texto || texto === TEXTO_NAO_LEMBRO || x.date < de || x.date > ate || (meal && x.meal !== meal)) continue;
    const k = `${x.date}|${x.meal}`, g = grupos.get(k) ?? { date: x.date, meal: x.meal, textos: [], kcal: 0, prot: 0 };
    g.textos.push(texto); g.kcal += x.kcal ?? 0; g.prot += x.prot ?? 0; grupos.set(k, g);
  }
  return [...grupos.values()];
}
const redondo = (n: number) => Math.round(n * 10) / 10;

/** "Igual a ontem · refeição": o que foi comido ontem naquela refeição (itens somados), ou null se ontem não teve. */
export function igualAOntem(regs: readonly RegistroRefeicao[], hoje: string, meal: Meal): Combinacao | null {
  const ontem = addDias(hoje, -1), g = porDiaERefeicao(regs, ontem, ontem, meal)[0];
  return g ? { meal, texto: juntar(g.textos), kcal: Math.round(g.kcal), prot: redondo(g.prot) } : null;
}

/** As combinações dos `dias` antes de hoje, com quantas vezes se repetiram (a escrita é a da ocorrência mais recente), da mais comum para a menos. */
export function combinacoesFrequentes(regs: readonly RegistroRefeicao[], hoje: string, { meal, dias = JANELA_REPETIR, minimo = 1 }: { meal?: Meal; dias?: number; minimo?: number } = {}): Frequente[] {
  const por = new Map<string, Frequente & { ultimo: string }>();
  for (const g of porDiaERefeicao(regs, addDias(hoje, -dias), addDias(hoje, -1), meal)) {
    const k = `${g.meal}|${chaveCombinacao(g.textos)}`, ex = por.get(k);
    if (!ex) por.set(k, { meal: g.meal, texto: juntar(g.textos), kcal: Math.round(g.kcal), prot: redondo(g.prot), vezes: 1, ultimo: g.date });
    else { ex.vezes++; if (g.date > ex.ultimo) Object.assign(ex, { ultimo: g.date, texto: juntar(g.textos), kcal: Math.round(g.kcal), prot: redondo(g.prot) }); }
  }
  return [...por.values()].filter((x) => x.vezes >= minimo).sort((a, b) => b.vezes - a.vezes || (a.ultimo < b.ultimo ? 1 : -1))
    .map(({ ultimo: _u, ...x }) => x);
}

/** A combinação mais frequente daquela refeição nos últimos 14 dias, só a partir de 3 repetições. Empate: a mais recente. */
export const maisFrequente = (regs: readonly RegistroRefeicao[], hoje: string, meal: Meal): Frequente | null =>
  combinacoesFrequentes(regs, hoje, { meal, minimo: MIN_REPETICOES })[0] ?? null;

/** Quantos dias (de hoje e dos 14 anteriores) tiveram EXATAMENTE a combinação de hoje naquela refeição. 0 se hoje ainda não tem a refeição. */
export function repeticoesIguais(regs: readonly RegistroRefeicao[], hoje: string, meal: Meal): number {
  const grupos = porDiaERefeicao(regs, addDias(hoje, -JANELA_REPETIR), hoje, meal), agora = grupos.find((g) => g.date === hoje);
  if (!agora) return 0;
  const k = chaveCombinacao(agora.textos);
  return grupos.filter((g) => chaveCombinacao(g.textos) === k).length;
}

/** "Salvar como refeição?": depois da 3ª repetição igual (contando hoje) e se ainda não há refeição salva com esse texto. */
export function sugerirSalvar(regs: readonly RegistroRefeicao[], hoje: string, meal: Meal, salvas: readonly string[]): { texto: string; vezes: number; kcal: number; prot: number } | null {
  const vezes = repeticoesIguais(regs, hoje, meal);
  if (vezes < MIN_REPETICOES) return null;
  const agora = porDiaERefeicao(regs, hoje, hoje, meal)[0];
  if (salvas.some((s) => mesmaCombinacao(s, juntar(agora.textos)))) return null;
  return { texto: juntar(agora.textos), vezes, kcal: Math.round(agora.kcal), prot: redondo(agora.prot) };
}
