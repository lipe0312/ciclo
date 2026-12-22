// #615 Direitos do titular (LGPD, art. 18): máquina de estados do pedido que apaga, prazos e mapa de categorias.
// Especificação: docs/18-direitos-do-titular.md §4 (estados), §5 (categorias) e §6.1 (prazos). Regra pura: o Worker só chama.
import { faceIdRecente } from "./cadastro.ts";
import { PREVIA_TIPOS } from "./comida-conversa.ts";
import { ACAO_REVISAR_TREINO } from "./treino-gerado.ts";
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
/** PROVISÓRIO (a confirmar pelo dono): o mínimo de carência depois da confirmação, para o pedido do canal não nascer vencido. */
export const CARENCIA_MINIMA_CANAL_MS = 2 * DIA_MS;
/** `recebidoEm`: pedido pelo canal do titular, a carência conta do recebimento do e-mail. */
export const executarEm = (confirmadoEm: number, recebidoEm?: number) =>
  Math.max((recebidoEm ?? confirmadoEm) + CARENCIA_MS, confirmadoEm + CARENCIA_MINIMA_CANAL_MS);
export const carenciaVenceu = (quando: number, now: number) => now >= quando;
/** Falha repetida do executor: 5 tentativas ou 24 h desde que o pedido devia rodar. */
export const execucaoFalhou = (tentativas: number, desde: number, now: number) =>
  tentativas >= TENTATIVAS_MAX || (tentativas > 0 && now - desde >= PRAZO_FALHA_MS);
export const registroVencido = (encerradoEm: number, now: number) => now - encerradoEm >= RETENCAO_PEDIDO_MS;
/** §4.4 "depois, só o dia": o instante vira o início do dia em America/Sao_Paulo (UTC−3). */
export const soDia = (ms: number) => Math.floor((ms - 3 * 3600e3) / DIA_MS) * DIA_MS + 3 * 3600e3;

// ---- confirmação ----
/** Confirmar o que apaga (§4.3): só a passkey dos últimos 60 s. Google e código de recuperação não bastam. */
export const podeConfirmarApagar = (s: { reauthVia?: ReauthVia | null; reauthAt?: number | null }, now: number) =>
  s.reauthVia === "passkey" && faceIdRecente(s.reauthAt, now, JANELA_APAGAR_MS);
export const palavraConfere = (v: unknown) => typeof v === "string" && v.trim().toLowerCase() === "apagar";

/** Desfazer a eliminação da conta (§4.2): passkey (Face ID) recente, ou sessão aberta por código de recuperação. */
export const podeDesfazer = (s: { loginVia?: ReauthVia | null; reauthVia?: ReauthVia | null; reauthAt?: number | null }, now: number) =>
  s.loginVia === "recuperacao" || faceIdAdminOk(s.reauthVia, s.reauthAt, now);

// ---- categorias (§5) ----
export const CATEGORIAS = ["treinos", "comida", "dores", "exames", "medidas", "diario", "midia", "conversas_ia", "academias"] as const;
export type Categoria = (typeof CATEGORIAS)[number];

/** Tabelas apagadas inteiras (as linhas da conta) em cada categoria. */
export const TABELAS_DA_CATEGORIA: Record<Categoria, readonly string[]> = {
  treinos: ["session", "set_log", "exercise_skip", "week_plan", "day_plan", "day_override", "plan_edit", "attendance", "cardio_log", "rest_timer", "exercicio_personalizado"],
  comida: ["food_log", "food_item", "meal_template", "food_nao_comi", "porcao_pessoal", "porcao_cache", "porcao_sombra", "diet_target_history"],
  dores: ["pain"],
  exames: ["health_exam"],
  medidas: ["measurement"],
  diario: ["checkin", "checkout", "reminder_state"],
  midia: ["media"],
  conversas_ia: ["conversa", "conversa_msg", "chat_proposta", "rotina_chat", "claude_memory", "claude_heartbeat", "inbox", "busca", "mcp_previa"],
  academias: ["gym", "gym_weekday"],
};
/** Só saem (inteiras) na eliminação da conta: sem elas a conta não entra. De `profile_history`, por categoria, saem só os campos. */
export const TABELAS_SO_DA_CONTA: readonly string[] = [
  "user", "profile", "profile_history", "sessions", "passkeys", "recovery_codes", "consent", "ui_pref", "conta_versao", "invites", "admin_log", "rate_limit",
  "auth_challenge", "mcp_token", "oauth_code", "oauth_code_usado", "push_subscription", "user_google", "chave_ia", "chave_ia_uso", "chave_ia_evento",
  "chave_ia_chamada", "espelho_uso", "espelho_token", "espelho_conta",
];

/** Categoria da tabela, "conta" (só com a conta) ou null (tabela nova sem classificação: o teste quebra). */
export function categoriaDaTabela(tabela: string): Categoria | "conta" | null {
  return CATEGORIAS.find((c) => TABELAS_DA_CATEGORIA[c].includes(tabela)) ?? (TABELAS_SO_DA_CONTA.includes(tabela) ? "conta" : null);
}
export const tabelasSemCategoria = (tabelas: readonly string[]) => tabelas.filter((t) => categoriaDaTabela(t) === null);

// ---- campos (§5) ----
/** Decisão de cada campo do perfil (`profile.data` e cada cópia em `profile_history.data`). Campo novo sem decisão quebra o teste. */
export const CAMPOS_DO_PERFIL: Readonly<Record<string, Categoria | "conta">> = {
  heightCm: "medidas", weightKg: "medidas", bodyType: "medidas", fatWhere: "medidas",
  diet: "comida",
  saude: "dores", mobility: "dores",
  remembered: "treinos", treinoAtual: "treinos", prefs: "treinos", pinned: "treinos", avoid: "treinos", divisaoEscolha: "treinos",
  dayGym: "academias", equipamentos: "academias",
  sex: "conta", age: "conta", level: "conta", goal: "conta", priorities: "conta", subPriorities: "conta", calibrate: "conta", daysUsual: "conta",
  daysTarget: "conta", minutes: "conta", weekStart: "conta", flexWeek: "conta", hour: "conta", dynamics: "conta", crowdedStrategy: "conta", places: "conta",
  autonomy: "conta", tone: "conta", reviewTime: "conta", tiers: "conta", meta: "conta", ia: "conta", iaGuia: "conta", iaPedidos: "conta",
};
export const camposSemDecisao = (campos: readonly string[]) => [...new Set(campos)].filter((c) => !Object.hasOwn(CAMPOS_DO_PERFIL, c));
export const chavesDoPerfil = (categoria: Categoria) => Object.keys(CAMPOS_DO_PERFIL).filter((k) => CAMPOS_DO_PERFIL[k] === categoria);
/** O perfil (ou uma cópia antiga dele) sem os campos da categoria; o resto fica. */
export function perfilSemCategoria<T extends object>(data: T, categoria: Categoria): Partial<T> {
  return Object.fromEntries(Object.entries(data).filter(([k]) => CAMPOS_DO_PERFIL[k] !== categoria)) as Partial<T>;
}

/** Colunas zeradas em linhas que ficam: `UPDATE <tabela> SET … WHERE <dono> = ?1 [AND (<onde>)]`. `dono` é user_id, salvo em `user`. */
export interface CampoApagado { tabela: string; vazio: Readonly<Record<string, string | number | null>>; onde?: string; dono?: "id" }
export const CAMPOS_DA_CATEGORIA: Partial<Record<Categoria, readonly CampoApagado[]>> = {
  medidas: [
    { tabela: "checkin", vazio: { weight_kg: null } },
    { tabela: "user", vazio: { peso_kg: null, altura_cm: null }, dono: "id" },
    // a tendência de peso e a frase que a explica
    { tabela: "diet_target_history", vazio: { trend_kg_week: null, tdee: null, reason: "" } },
  ],
  dores: [
    { tabela: "exercise_skip", vazio: { reason: "outro" }, onde: "reason = 'dor'" },
    { tabela: "day_plan", vazio: { input: null } }, // entrada antiga do gerador, com as dores
  ],
};

// ---- cópias (§5) ----
/** Linhas ligadas à categoria em tabelas de outra: `DELETE FROM <tabela> WHERE user_id = ?1 AND (<onde>)`, NA ORDEM da lista
 *  (a mensagem e a busca se ligam ao pedido da caixa, que sai por último). `onde` é constante do código. */
export interface CopiaDerivada { tabela: "busca" | "mcp_previa" | "inbox" | "conversa_msg" | "chat_proposta"; onde: string }
/** Ações da caixa (`inbox.action`) que são de uma categoria só. */
export const ACOES_DA_CAIXA: Partial<Record<Categoria, readonly string[]>> = {
  treinos: ["registrar_treino", "trocar_exercicio", "academia_cheia", "pouco_tempo", "foco_musculo", "compensatorio", "nao_gostei", "explicar", "trocar_academia", "novo_bloco", ACAO_REVISAR_TREINO],
  comida: ["registrar_comida"],
  dores: ["dor"],
  exames: ["analisar_exame"],
};
/** Misturam assuntos: só saem em "Conversas e memória da IA". */
export const ACOES_MISTURADAS: readonly string[] = ["revisao_semana", "livre"];

const em = (coluna: string, valores: readonly string[]) => `${coluna} IN (${valores.map((v) => `'${v}'`).join(", ")})`;
const PREVIAS_COMIDA = PREVIA_TIPOS.filter((t) => t.startsWith("comida_"));
function copias(categoria: Categoria, o: { proposta?: string; previas?: readonly string[]; fontes?: readonly string[] } = {}): CopiaDerivada[] {
  const acoes = ACOES_DA_CAIXA[categoria];
  const pedidos = acoes ? `SELECT id FROM inbox WHERE user_id = ?1 AND ${em("action", acoes)}` : "";
  return [
    ...(acoes ? [{ tabela: "conversa_msg", onde: `pedido_id IN (${pedidos})` } as const] : []),
    ...(o.proposta ? [{ tabela: "chat_proposta", onde: em("ferramenta", [o.proposta]) } as const] : []),
    ...(o.previas ? [{ tabela: "mcp_previa", onde: em("kind", o.previas) } as const] : []),
    ...(o.fontes ? [{ tabela: "busca", onde: em("fonte", o.fontes) } as const] : []),
    ...(acoes ? [{ tabela: "busca", onde: `fonte = 'pedido' AND ref IN (${pedidos})` } as const, { tabela: "inbox", onde: em("action", acoes) } as const] : []),
  ];
}
export const COPIAS_DA_CATEGORIA: Partial<Record<Categoria, readonly CopiaDerivada[]>> = {
  treinos: copias("treinos", { proposta: "ciclo_salvar_treino_do_dia", previas: PREVIA_TIPOS.filter((t) => !PREVIAS_COMIDA.includes(t)), fontes: ["treino"] }),
  comida: copias("comida", { proposta: "ciclo_comida_registrar", previas: PREVIAS_COMIDA }),
  dores: copias("dores", { fontes: ["dor"] }),
  exames: copias("exames"),
  diario: copias("diario", { fontes: ["checkin", "checkout"] }),
};

/** O que não dá para ligar com certeza: a tela diz antes de confirmar. */
const AVISO_IA = 'Conversas com a IA e a memória da IA podem citar isto: para tirar, apague também "Conversas e memória da IA".';
export const AVISOS_DA_CATEGORIA: Record<Categoria, readonly string[]> = {
  treinos: [AVISO_IA],
  comida: [AVISO_IA],
  dores: [AVISO_IA, "Treinos salvos e a semana podem citar a dor como motivo de troca: para tirar, apague Treinos.",
    "A dor muscular marcada no check-in e as notas ficam no Diário: para tirar, apague o Diário."],
  exames: [AVISO_IA],
  medidas: [AVISO_IA, "Peso ou medida escritos em notas e pedidos ficam: para tirar, apague o Diário."],
  diario: [AVISO_IA],
  midia: [],
  conversas_ia: ["O provedor de IA que você conectou guarda o que já recebeu, pelas regras dele."],
  academias: [],
};
