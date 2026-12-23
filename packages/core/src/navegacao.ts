// #64 Navegação: toda tela tem uma saída previsível. O destino do "voltar" é o nível de cima na árvore
// de telas (pilha própria), nunca history.back cego. O botão, o Esc e o gesto da borda usam esta mesma regra.
export interface Destino { screen: string; parts: string[]; nm: string }

/** Barra inferior (no máximo 5) e o resto, que fica em "Mais". */
export const TELAS_ABA = ["hoje", "treino", "diario", "comida", "chat"] as const;
export const TELAS_MAIS = ["corpo", "academias", "perfil", "conta", "vida"] as const;
/** Todas as telas do app (rota #tela/...). "claude" é apelido antigo de "chat". */
export const TELAS: readonly string[] = [...TELAS_ABA, ...TELAS_MAIS, "semana", "evolucao", "mais", "primeiros-passos", "entrar"];

const NOME: Record<string, string> = {
  hoje: "Hoje", treino: "Treino", diario: "Diário", comida: "Comida", chat: "Chat", corpo: "Corpo", academias: "Academias",
  perfil: "Perfil", conta: "Conta", vida: "Vida", semana: "Semana", evolucao: "Evolução", mais: "Mais",
};
const para = (screen: string, parts: string[] = [], nm = NOME[screen] ?? "Voltar"): Destino => ({ screen, parts, nm });
const HOJE = () => para("hoje");
/** #77 Nome da tela para o rótulo do "voltar" ("claude" é apelido de Chat). */
export const nomeDaTela = (screen: string) => NOME[screen === "claude" ? "chat" : screen] ?? "Voltar";

/** Para onde o "voltar" leva a partir de uma rota. A Home não tem voltar (null). */
export function voltarDe(screen: string, parts: readonly string[]): Destino | null {
  const s = screen === "claude" ? "chat" : screen;
  const [a, b] = parts;
  if (s === "hoje") return parts.length ? HOJE() : null;
  if (s === "mais" && a) return para("mais"); // #175 Mais → Instalar o app volta para o Mais
  if (s === "primeiros-passos" || s === "entrar" || s === "mais") return HOJE();
  if (!TELAS.includes(s)) return HOJE();
  if (s === "semana" && !a) return para("treino"); // #77 Semana é aba do Treino
  if (s === "evolucao") return a === "musculo" && b ? para("evolucao", ["musculo"]) : para("treino"); // #424 Evolução é do Treino; o detalhe do músculo volta para a lista
  if (!a) return (TELAS_MAIS as readonly string[]).includes(s) ? para("mais") : HOJE();
  if (s === "treino" && a === "exercicio") return para("treino", ["exercicios"], "Exercícios");
  if (s === "academias" && a !== "novo" && b) return para("academias", [a], "Lugar");
  if (a === "dados" && b) return para(s, parts.slice(0, -1), "Dados"); // #619 Seus dados (só a Conta): sobe um nível (lista, categoria a apagar)
  return para(s);
}

/** #71 Conta com Primeiros passos pendente: tudo cai nos Primeiros passos, menos Conta e o menu ⋯ (Mais), que mostra só o que abre. */
export const ABERTAS_NO_CHECKUP = ["conta", "mais"] as const;
export function telaComCheckupPendente(pedida: string, pendente: boolean): string {
  return pendente && !(ABERTAS_NO_CHECKUP as readonly string[]).includes(pedida) ? "primeiros-passos" : pedida;
}

/** A sequência de destinos tocando "voltar" até a Home (vazia se já está nela). Para em 8 passos (sem ciclo). */
export function caminhoAteHoje(screen: string, parts: readonly string[]): Destino[] {
  const out: Destino[] = [];
  let cur = voltarDe(screen, parts);
  while (cur && out.length < 8) { out.push(cur); cur = voltarDe(cur.screen, cur.parts); }
  return out;
}

/** #523 Direção da troca de rota (tela + partes, não só a tela), pela profundidade na árvore (caminhoAteHoje): mais fundo = "ida",
 *  mais raso = "volta"; mesma profundidade (abas) ou sem rota anterior = "lateral". `passoNoHistorico` (índice novo − anterior na pilha
 *  do app): negativo = a pessoa voltou pelo histórico (popstate, botão do navegador) = sempre "volta"; zero = a entrada foi trocada
 *  no lugar (filtro, busca) = "lateral". */
export type DirecaoTroca = "ida" | "volta" | "lateral";
export function direcaoDaTroca(deScreen: string | null, deParts: readonly string[] | null, paraScreen: string, paraParts: readonly string[], passoNoHistorico?: number): DirecaoTroca {
  if (deScreen === null) return "lateral";
  if (passoNoHistorico !== undefined && passoNoHistorico < 0) return "volta";
  if (passoNoHistorico === 0) return "lateral";
  const nivel = (s: string, p: readonly string[]) => (!p.length && ((TELAS_ABA as readonly string[]).includes(s === "claude" ? "chat" : s)) ? 0 : caminhoAteHoje(s, p).length); // abas e Hoje: raiz (0)
  const a = nivel(deScreen, deParts ?? []), b = nivel(paraScreen, paraParts);
  return b > a ? "ida" : b < a ? "volta" : "lateral";
}
