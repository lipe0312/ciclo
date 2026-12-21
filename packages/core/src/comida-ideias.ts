// #577 Ideias de refeição para bater a proteína com o que a pessoa JÁ come. Puro, sem IA e sem catálogo de receitas: só combina refeições salvas e
// as que ela repete (até 2 por ideia) e mantém as que cobrem a proteína que falta. Não é plano alimentar nem prescrição: é a lista do que ela já faz.
// Fica fora do índice do core: a tela Comida e o Worker (contexto `refeicao` do MCP) importam `@ciclo/core/comida-ideias`.
import { mesmaCombinacao } from "./comida-repetir.ts";

/** Uma refeição que a pessoa já faz: salva por ela ou repetida várias vezes. kcal e prot são do total da refeição. */
export interface OpcaoDeRefeicao { origem: "salva" | "frequente"; nome: string; /** o que vai para o registro */ texto: string; kcal: number; prot: number; vezes: number }
export interface Ideia { /** o nome da refeição, ou "A + B" na combinação */ nome: string; itens: string[]; /** o texto que vai para a prévia do registro */ texto: string; kcal: number; prot: number; combinada: boolean }

/** Quantas ideias a tela mostra. */
export const MAX_IDEIAS = 3;
/** Uma refeição só vira "frequente" a partir de 2 repetições; abaixo disso é acaso. */
const MIN_VEZES = 2;
/** Folga sobre as calorias que faltam antes de a ideia passar para o fim da fila. */
const FOLGA_KCAL = 1.2;

const limpa = (o: OpcaoDeRefeicao) => o.nome.trim() && o.texto.trim() && Number.isFinite(o.prot) && o.prot > 0 && Number.isFinite(o.kcal) && o.kcal >= 0 && (o.origem === "salva" || o.vezes >= MIN_VEZES);

/** Até 3 ideias que cobrem `faltaProt` (g), das mais enxutas para as mais folgadas: sozinha antes de combinada, dentro das calorias antes de fora, menos proteína de sobra antes. */
export function ideiasDeProteina({ faltaProt, faltaKcal, opcoes }: { faltaProt: number; faltaKcal: number | null; opcoes: readonly OpcaoDeRefeicao[] }): Ideia[] {
  if (!(faltaProt > 0)) return [];
  const unicas: OpcaoDeRefeicao[] = [];
  for (const o of [...opcoes].filter(limpa).sort((a, b) => (a.origem === b.origem ? b.vezes - a.vezes : a.origem === "salva" ? -1 : 1))) {
    if (!unicas.some((u) => mesmaCombinacao(u.texto, o.texto))) unicas.push(o); // a salva vem antes: vence a frequente igual
  }
  const lista: Ideia[] = [];
  for (const o of unicas) if (o.prot >= faltaProt) lista.push({ nome: o.nome.trim(), itens: [o.nome.trim()], texto: o.texto.trim(), kcal: o.kcal, prot: o.prot, combinada: false });
  if (lista.length < MAX_IDEIAS) {
    const sozinhas = new Set(unicas.filter((o) => o.prot >= faltaProt));
    const resto = unicas.filter((o) => !sozinhas.has(o));
    for (let i = 0; i < resto.length; i++) for (let j = i + 1; j < resto.length; j++) {
      const a = resto[i], b = resto[j];
      if (a.prot + b.prot >= faltaProt) lista.push({ nome: `${a.nome.trim()} + ${b.nome.trim()}`, itens: [a.nome.trim(), b.nome.trim()], texto: `${a.texto.trim()}, ${b.texto.trim()}`, kcal: a.kcal + b.kcal, prot: Math.round((a.prot + b.prot) * 10) / 10, combinada: true });
    }
  }
  const cabe = (x: Ideia) => faltaKcal == null || faltaKcal <= 0 || x.kcal <= faltaKcal * FOLGA_KCAL;
  return lista.map((x, i) => ({ x, i })).sort((p, q) =>
    Number(p.x.combinada) - Number(q.x.combinada) || Number(!cabe(p.x)) - Number(!cabe(q.x)) || (p.x.prot - faltaProt) - (q.x.prot - faltaProt) || p.i - q.i)
    .slice(0, MAX_IDEIAS).map((p) => p.x);
}
