// #615 Direitos do titular (LGPD, art. 18): máquina de estados do pedido que apaga, prazos e mapa de categorias.
// Especificação: docs/18-direitos-do-titular.md §4 (estados), §5 (categorias) e §6.1 (prazos). Regra pura: o Worker só chama.
import { faceIdAdminOk, type ReauthVia } from "./papeis.ts";

export const TIPOS_PEDIDO = ["eliminar_conta", "eliminar_categoria"] as const;
export type TipoPedido = (typeof TIPOS_PEDIDO)[number];
export const ESTADOS_PEDIDO = ["aguardando_confirmacao", "expirado", "em_carencia", "cancelado", "executando", "executado", "comprovado", "falhou"] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];
/** Ainda não terminou: é o que conta como "um pedido ativo por pessoa". */
export const ESTADOS_ATIVOS = ["aguardando_confirmacao", "em_carencia", "executando", "executado", "falhou"] as const satisfies readonly EstadoPedido[];

/** Conta tem carência; categoria não (o ponto sem volta é o "Apagar"). */
export const estadoAoConfirmar = (tipo: TipoPedido): EstadoPedido => (tipo === "eliminar_conta" ? "em_carencia" : "executando");

/** Tabela 4.2. O que não está aqui é recusado. */
export function podeTransitar(de: EstadoPedido, para: EstadoPedido, tipo: TipoPedido): boolean {
  switch (de) {
    case "aguardando_confirmacao": return para === "expirado" || para === estadoAoConfirmar(tipo);
    case "em_carencia": return tipo === "eliminar_conta" && (para === "cancelado" || para === "executando");
    case "executando": return para === "executado" || para === "falhou";
    case "executado": return para === "comprovado" || para === "falhou";
    default: return false; // expirado, cancelado, comprovado e falhou (o dono refaz pelo runbook)
  }
}

// ---- prazos (§6.1) ----
const DIA_MS = 86_400_000;
export const PRAZO_CONFIRMAR_MS = 10 * 60_000;
export const CARENCIA_MS = 7 * DIA_MS;
export const PRAZO_FALHA_MS = DIA_MS;
export const TENTATIVAS_MAX = 5;
/** Face ID para apagar (`janelaMs` do faceIdRecente). */
export const JANELA_APAGAR_MS = 60_000;
export const RETENCAO_PEDIDO_MS = 90 * DIA_MS;

export const confirmacaoExpirada = (expiraEm: number, now: number) => now >= expiraEm;
/** `recebidoEm`: pedido pelo canal do titular, a carência conta do recebimento do e-mail. */
export const executarEm = (confirmadoEm: number, recebidoEm?: number) => (recebidoEm ?? confirmadoEm) + CARENCIA_MS;
export const carenciaVenceu = (quando: number, now: number) => now >= quando;
/** Falha repetida do executor: 5 tentativas ou 24 h desde que o pedido devia rodar. */
export const execucaoFalhou = (tentativas: number, desde: number, now: number) =>
  tentativas >= TENTATIVAS_MAX || (tentativas > 0 && now - desde >= PRAZO_FALHA_MS);
export const registroVencido = (encerradoEm: number, now: number) => now - encerradoEm >= RETENCAO_PEDIDO_MS;
/** §4.4 "depois, só o dia": o instante vira o início do dia em America/Sao_Paulo (UTC−3). */
export const soDia = (ms: number) => Math.floor((ms - 3 * 3600e3) / DIA_MS) * DIA_MS + 3 * 3600e3;

// ---- confirmação ----
export const palavraConfere = (v: unknown) => typeof v === "string" && v.trim().toLowerCase() === "apagar";

/** Desfazer a eliminação da conta (§4.2): passkey (Face ID) recente, ou sessão aberta por código de recuperação. */
export const podeDesfazer = (s: { loginVia?: ReauthVia | null; reauthVia?: ReauthVia | null; reauthAt?: number | null }, now: number) =>
  s.loginVia === "recuperacao" || faceIdAdminOk(s.reauthVia, s.reauthAt, now);

// ---- categorias (§5) ----
export const CATEGORIAS = ["treinos", "comida", "dores", "exames", "medidas", "diario", "midia", "conversas_ia", "academias"] as const;
export type Categoria = (typeof CATEGORIAS)[number];

/** Tabelas de cada categoria. `medidas` leva ainda peso e altura de `user` e `profile` (campos, zerados pelo executor). */
export const TABELAS_DA_CATEGORIA: Record<Categoria, readonly string[]> = {
  treinos: ["session", "set_log", "exercise_skip", "week_plan", "day_plan", "day_override", "plan_edit", "attendance", "cardio_log", "rest_timer", "exercicio_personalizado"],
  comida: ["food_log", "food_item", "meal_template", "food_nao_comi", "porcao_pessoal", "porcao_cache", "porcao_sombra", "diet_target_history"],
  dores: ["pain"],
  exames: ["health_exam"],
  medidas: ["measurement", "profile_history"],
  diario: ["checkin", "checkout", "reminder_state"],
  midia: ["media"],
  conversas_ia: ["conversa", "conversa_msg", "chat_proposta", "rotina_chat", "claude_memory", "claude_heartbeat", "inbox", "busca", "mcp_previa"],
  academias: ["gym", "gym_weekday"],
};
/** Só saem na eliminação da conta: sem elas a conta não entra. */
export const TABELAS_SO_DA_CONTA: readonly string[] = [
  "user", "profile", "sessions", "passkeys", "recovery_codes", "consent", "ui_pref", "conta_versao", "invites", "admin_log", "rate_limit", "auth_challenge",
  "mcp_token", "oauth_code", "oauth_code_usado", "push_subscription", "user_google", "chave_ia", "chave_ia_uso", "chave_ia_evento", "chave_ia_chamada",
  "espelho_uso", "espelho_token", "espelho_conta",
];

/** Categoria da tabela, "conta" (só com a conta) ou null (tabela nova sem classificação: o teste quebra). */
export function categoriaDaTabela(tabela: string): Categoria | "conta" | null {
  return CATEGORIAS.find((c) => TABELAS_DA_CATEGORIA[c].includes(tabela)) ?? (TABELAS_SO_DA_CONTA.includes(tabela) ? "conta" : null);
}
export const tabelasSemCategoria = (tabelas: readonly string[]) => tabelas.filter((t) => categoriaDaTabela(t) === null);
