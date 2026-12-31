// #779 Registro de segurança da conta: quem entrou, quando e por onde; passkeys, Google, códigos, sessões, exportação, conectores de IA,
// reset de acesso e pedidos de exclusão ou bloqueio. No app, a pessoa vê só o dela (Conta › Segurança). Aqui: listas fechadas, limites contra força bruta e o texto. O Worker só grava e lê.
// Nunca e-mail, IP, token, user-agent, nome de conector ou texto da pessoa: só tipo, meio, resultado, categoria do aparelho e hora.
import { hojeCadastro } from "./cadastro.ts";
import { aparelhoDe } from "./conta.ts";
import { GUARDA_EVENTOS_DIAS, diaHora } from "./titular.ts";

export const TIPOS_EVENTO = ["entrada", "passkey_criada", "passkey_removida", "sessao_encerrada", "sessoes_encerradas", "exportacao", "conector_ligado", "conector_desligado",
  "google_ligado", "google_desligado", "codigos_novos", "exclusao_pedida", "bloqueio_pedido", "email_trocado", "acesso_resetado"] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];
export const MEIOS_ENTRADA = ["passkey", "google", "codigo"] as const;
export type MeioEntrada = (typeof MEIOS_ENTRADA)[number];
export const APARELHOS_EVENTO = ["iPhone", "iPad", "Android", "Mac", "Windows", "Linux", "Outro"] as const;
export type AparelhoEvento = (typeof APARELHOS_EVENTO)[number];

/** `vezes` passa de 1 quando iguais se somam num dia (tentativas sem sucesso, ou eventos além do teto); `em` = o primeiro da soma.
 *  `por`: feito pela administração (nunca diz quem). */
export interface EventoConta { tipo: TipoEvento; meio: MeioEntrada | null; resultado: "ok" | "falha"; aparelho: AparelhoEvento | null; por: "administracao" | null; vezes: number; em: number }

// ---- limites (força bruta não enche a tabela nem gasta a cota de escrita) ----
/** Entradas sem sucesso contadas por conta, meio e dia. Dali em diante nada mais se grava até o dia virar. */
export const TETO_FALHAS_CONTA = 20;
/** Falhas sem conta conhecida contadas por dia, no app inteiro. */
export const TETO_FALHAS_SEM_CONTA = 500;
/** Uma linha por evento, até este tanto do mesmo tipo e meio por conta em 24 h. Dali em diante somam numa linha do dia, por aparelho. */
export const TETO_EVENTOS_IGUAIS = 50;
/** Até onde essa soma conta. No teto, nenhuma escrita (o Exportar é GET e não passa pela cota de escrita). */
export const TETO_SOMA_IGUAIS = 200;
export const JANELA_EVENTOS_MS = 86_400_000;
/** Quantos a tela mostra: o arquivo do Exportar traz todos. Cabe o último de cada tipo (e de cada aparelho, nas entradas), para um monte
 *  de eventos iguais não empurrar a entrada para fora da lista. */
export const EVENTOS_NA_TELA = 40;

/** Evento até este instante já passou da guarda. */
export const eventosVencemEm = (now: number) => now - GUARDA_EVENTOS_DIAS * 86_400_000;
/** O dia (São Paulo) em que as falhas se juntam. */
export const diaDoEvento = (now: number) => hojeCadastro(now);
export function aparelhoDoEvento(ua: string | null | undefined): AparelhoEvento {
  const so = aparelhoDe(ua).split(" · ")[0]!;
  return (APARELHOS_EVENTO as readonly string[]).includes(so) ? so as AparelhoEvento : "Outro";
}

const COM: Record<MeioEntrada, string> = { passkey: "com passkey", google: "com o Google", codigo: "com código de recuperação" };
const ENTROU: Record<MeioEntrada, string> = { passkey: "Entrada com Face ID ou passkey", google: "Entrada com o Google", codigo: "Entrada com código de recuperação" };
const TITULO: Record<Exclude<TipoEvento, "entrada">, string> = {
  passkey_criada: "Passkey criada", passkey_removida: "Passkey apagada",
  sessao_encerrada: "Saída de um aparelho", sessoes_encerradas: "Saída de todos os aparelhos",
  exportacao: "Cópia dos dados exportada",
  conector_ligado: "Conector de IA ligado", conector_desligado: "Conector de IA desligado",
  google_ligado: "Google conectado", google_desligado: "Google desconectado",
  codigos_novos: "Códigos de recuperação novos",
  exclusao_pedida: "Exclusão da conta pedida", bloqueio_pedido: "Bloqueio da conta pedido",
  email_trocado: "E-mail da conta trocado", acesso_resetado: "Acesso resetado pela administração",
};
/** No reset saem todos de uma vez, numa linha só. */
const TITULO_RESET: Partial<Record<TipoEvento, string>> = { passkey_removida: "Passkeys antigas apagadas", conector_desligado: "Conectores de IA desligados" };
const PELO_CONTATO: readonly TipoEvento[] = ["exclusao_pedida", "bloqueio_pedido"];
/** Nestes o aparelho é o que entrou ou saiu; nos outros, de onde a pessoa fez a ação. */
const DO_APARELHO: readonly TipoEvento[] = ["entrada", "sessao_encerrada"];
const ALERTA: readonly TipoEvento[] = ["acesso_resetado", "exclusao_pedida", "bloqueio_pedido"];

/** O evento em português comum. `alerta` = vale olhar: entrada que não deu certo, reset, exclusão ou bloqueio. */
export function textoDoEvento(e: EventoConta): { titulo: string; sub: string; alerta: boolean } {
  const quando = diaHora(e.em);
  if (e.resultado === "falha") {
    const n = e.vezes >= TETO_FALHAS_CONTA ? `${TETO_FALHAS_CONTA} ou mais` : String(e.vezes), fim = `${e.meio ? ` · ${COM[e.meio]}` : ""} · pode ter sido você`;
    return e.vezes > 1
      ? { titulo: `${n} tentativas de entrada sem sucesso`, sub: `no mesmo dia, a partir de ${quando}${fim}`, alerta: true }
      : { titulo: "Tentativa de entrada sem sucesso", sub: quando + fim, alerta: true };
  }
  const titulo = e.tipo === "entrada" ? ENTROU[e.meio ?? "passkey"] : (e.por && TITULO_RESET[e.tipo]) || TITULO[e.tipo];
  const partes = [e.vezes > 1 ? `${e.vezes}${e.vezes >= TETO_SOMA_IGUAIS ? " ou mais" : ""} vezes no mesmo dia, a partir de ${quando}` : quando];
  if (e.por && e.tipo !== "acesso_resetado") partes.push(PELO_CONTATO.includes(e.tipo) ? "pelo contato, com a administração" : "no reset feito pela administração");
  if (e.aparelho) {
    const outro = e.aparelho === "Outro";
    partes.push(DO_APARELHO.includes(e.tipo) ? (outro ? "outro aparelho" : e.aparelho) : outro ? "feito em outro aparelho" : `feito no ${e.aparelho}`);
  }
  return { titulo, sub: partes.join(" · "), alerta: ALERTA.includes(e.tipo) };
}
