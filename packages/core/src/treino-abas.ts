// #430 Abas do Treino sem desenho próprio (gerar, biblioteca, histórico e cardio): regras puras das telas.
// "Gerando seu treino" escreve as etapas reais do pedido (sem barra de progresso falsa): ler a semana, conferir o volume e cada
// opção escolhida na folha; o servidor faz tudo numa vez só, então as etapas do servidor ficam "agora" juntas até a resposta.

export type IdEtapa = "ler" | "volume" | "ocupados" | "estilo" | "leve" | "adiantar" | "escolher";
export interface EtapaGeracao { id: IdEtapa; texto: string }
export type EstadoEtapa = "feito" | "agora" | "espera";
/** "ler" = relendo a semana (o Cancelar ainda não gravou nada); "escolher" = o pedido saiu; "pronto" = voltou. */
export type FaseGeracao = "ler" | "escolher" | "pronto";

const NOMES_MAX = 3;
const listaNomes = (n: readonly string[]) => (n.length > NOMES_MAX ? `${n.slice(0, NOMES_MAX).join(", ")} e mais ${n.length - NOMES_MAX}` : n.join(", "));

/** As etapas do pedido, na ordem em que acontecem. `ocupados` e `adiantar` já vêm com o nome para a pessoa. */
export function etapasGeracao(o: { ocupados?: readonly string[] | null; estilo?: "livre" | "maquina" | null; leve?: boolean; adiantar?: string | null }): EtapaGeracao[] {
  const e: EtapaGeracao[] = [
    { id: "ler", texto: "Lendo sua semana e seu histórico" },
    { id: "volume", texto: "Conferindo o volume por músculo (2× na semana, sem dobrar)" },
  ];
  const oc = o.ocupados ?? [];
  if (oc.length) e.push({ id: "ocupados", texto: `Deixando de fora ${oc.length} ${oc.length === 1 ? "aparelho ocupado" : "aparelhos ocupados"}: ${listaNomes(oc)}` });
  if (o.estilo) e.push({ id: "estilo", texto: `Dando preferência a ${o.estilo === "livre" ? "peso livre" : "máquinas"}` });
  if (o.leve) e.push({ id: "leve", texto: "Deixando mais leve: sobrar 3 repetições em cada série" });
  if (o.adiantar) e.push({ id: "adiantar", texto: `Adiantando ${o.adiantar.toLowerCase()}` });
  e.push({ id: "escolher", texto: "Escolhendo os exercícios" });
  return e;
}

/** Estado de cada etapa na fase atual. Sem porcentagem: só feito, agora ou espera. */
export function estadoEtapas(etapas: readonly EtapaGeracao[], fase: FaseGeracao): (EtapaGeracao & { estado: EstadoEtapa })[] {
  return etapas.map((x, i) => ({ id: x.id, texto: x.texto,
    estado: fase === "pronto" ? "feito" : fase === "ler" ? (i === 0 ? "agora" : "espera") : i === 0 ? "feito" : "agora" }));
}

/** Minutos de cardio em cada dia (colunas da semana). Dia depois de hoje sem registro = null (não chegou), não zero. */
export function cardioMinutosPorDia(rows: readonly { date: string; minutes: number }[], dias: readonly string[], hoje: string): (number | null)[] {
  return dias.map((d) => {
    const doDia = rows.filter((r) => r.date === d);
    if (!doDia.length) return d > hoje ? null : 0;
    return doDia.reduce((s, r) => s + r.minutes, 0);
  });
}

/** Hick (D-02 §13, dica 8): a busca mostra no máximo 6; "Ver todos" abre o resto. Sem texto (só filtros), a lista inteira. */
export const BUSCA_MAX = 6;
export function resultadosBusca<T>(lista: readonly T[], q: string, todos: boolean): { itens: T[]; escondidos: number } {
  if (!q.trim() || todos || lista.length <= BUSCA_MAX) return { itens: [...lista], escondidos: 0 };
  return { itens: lista.slice(0, BUSCA_MAX), escondidos: lista.length - BUSCA_MAX };
}
