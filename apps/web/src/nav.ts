// Destinos de navegação. Celular: pílula de vidro com 4 destinos (BARRA) + Mais (#399); o Chat e o resto ficam em Mais.
// Computador: a barra lateral lista PRINCIPAL (com o Chat) e MAIS.
export interface Dest { id: string; nm: string; icon: string }
export const PRINCIPAL: Dest[] = [
  { id: "hoje", nm: "Hoje", icon: "home" }, { id: "treino", nm: "Treino", icon: "dumb" }, { id: "diario", nm: "Diário", icon: "book" },
  { id: "comida", nm: "Comida", icon: "food" }, { id: "chat", nm: "Chat", icon: "chat" },
];
export const MAIS: Dest[] = [
  { id: "evolucao", nm: "Evolução", icon: "spark" }, { id: "corpo", nm: "Corpo", icon: "body" }, { id: "academias", nm: "Academias", icon: "gym" }, { id: "perfil", nm: "Perfil", icon: "user" },
  { id: "conta", nm: "Conta", icon: "key" }, { id: "vida", nm: "Vida", icon: "grid" },
];
/** Os 4 destinos da pílula: tudo de PRINCIPAL menos o Chat. */
export const BARRA: Dest[] = PRINCIPAL.filter((d) => d.id !== "chat");
/** O quinto item da pílula; abre a tela Mais. */
export const ITEM_MAIS: Dest = { id: "mais", nm: "Mais", icon: "more" };
export const PILULA: Dest[] = [...BARRA, ITEM_MAIS];
/** O que a tela Mais lista no celular: o Chat (saiu da barra) e os destinos de MAIS. */
export const MAIS_CELULAR: Dest[] = [PRINCIPAL.find((d) => d.id === "chat")!, ...MAIS];

/** Posição (0 a 4) do item marcado na pílula para a tela atual; -1 quando nenhum item vale (ex.: Primeiros passos). */
export function indicePilula(screen: string): number {
  const s = screen === "claude" ? "chat" : screen === "semana" ? "treino" : screen; // #77 Semana é aba do Treino; "claude" é apelido de Chat
  const i = BARRA.findIndex((d) => d.id === s);
  if (i >= 0) return i;
  return s === ITEM_MAIS.id || s === "chat" || MAIS.some((d) => d.id === s) ? BARRA.length : -1;
}

/** #399 Com os Primeiros passos pendentes a pílula some (tela cheia); o botão Mais no topo mantém o acesso a Mais e Conta. */
export const acessoMaisNoTopo = (screen: string, adm: boolean): boolean => !adm && screen === "primeiros-passos";
