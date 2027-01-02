// #615 Direitos do titular (LGPD, art. 18): máquina de estados do pedido que apaga, prazos e mapa de categorias.
// Especificação: docs/18-direitos-do-titular.md §4 (estados), §5 (categorias) e §6.1 (prazos). Regra pura: o Worker só chama.
import { faceIdRecente, hojeCadastro } from "./cadastro.ts";
import { PREVIA_TIPOS } from "./comida-conversa.ts";
import { CAMPO_DO_PERFIL } from "./correcao.ts";
import { acaoDoPedido } from "./prompts.ts";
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
    // categoria que nunca rodou e passou do prazo: expira e a pessoa confirma de novo
    case "executando": return para === "executado" || para === "falhou" || (para === "expirado" && tipo === "eliminar_categoria");
    case "executado": return para === "comprovado" || para === "falhou";
    case "falhou": return para === "executado" || (para === "expirado" && tipo === "eliminar_categoria"); // #618 a rotina refaz
    default: return false; // expirado, cancelado e comprovado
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
/** #779 Guarda do registro de segurança da conta (eventos-conta.ts). Se mudar, mude também no registro das operações. */
export const GUARDA_EVENTOS_DIAS = 180;

export const confirmacaoExpirada = (expiraEm: number, now: number) => now >= expiraEm;
/** Decisão do dono (22/12): o pedido do canal nunca executa antes de 48 h, contadas da resposta à pessoa (`executarRespondido`), para
 *  ela ver o aviso e desfazer. Ao abrir, 48 h de agora é o mínimo. */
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

// ---- conta bloqueada (§4.3, #617) ----
export const CODIGO_CARENCIA = "conta_em_carencia";
/** Estados da eliminação de CONTA em que a conta fica bloqueada: do "Apagar" até ela sumir ou ser desfeita. */
export const ESTADOS_QUE_BLOQUEIAM = ["em_carencia", "executando", "executado", "falhou"] as const satisfies readonly EstadoPedido[];
/** O ÚNICO caminho de /api que a conta bloqueada usa: ver o aviso, exportar, ver e desfazer o pedido e sair de todos os aparelhos.
 *  Lista fechada: rota nova nasce barrada. Entrar, Face ID de novo e sair ficam em /auth. */
export const ROTAS_LIVRES_CARENCIA: readonly string[] = ["GET /api/account", "GET /api/account/export", "POST /api/account/logout-all",
  "GET /api/account/consents", "POST /api/account/consent/revogar", // ver e retirar o consentimento é direito; aceitar, não
  "GET /api/titular/pedidos", "POST /api/titular/pedidos/:id/desfazer"];
const LIVRES_RE = ROTAS_LIVRES_CARENCIA.map((r) => new RegExp(`^${r.replace(/:\w+/g, "[^/]+")}$`));
export const livreEmCarencia = (metodo: string, caminho: string) => LIVRES_RE.some((re) => re.test(`${metodo} ${caminho}`));
const CONTATO = "o contato que está em Privacidade";
/** Texto do 423 (app e MCP), verdadeiro em cada situação: só a data, sem nada da conta. `executarEm` null = ainda não há data: o
 *  pedido veio pelo contato e a pessoa não foi respondida. */
export function mensagemCarencia(executarEm: number | null, estado: EstadoPedido = "em_carencia", now = Date.now()) {
  if (estado === "falhou") return `A exclusão desta conta não terminou. Ela continua bloqueada: fale por ${CONTATO.replace("o contato", "meio do contato")}.`;
  if (estado !== "em_carencia") return "A exclusão desta conta já começou e não tem volta.";
  if (executarEm == null) return "Um pedido pelo contato marcou esta conta para ser apagada, ainda sem data. Até lá o uso fica pausado: abra o app para ver o aviso, exportar os dados, desfazer ou sair.";
  if (now >= executarEm) return "O prazo da carência acabou e a exclusão ainda não começou: dá para desfazer enquanto ela não começar. Até lá o uso fica pausado.";
  const dia = hojeCadastro(executarEm).slice(5).split("-").reverse().join("/");
  return `Conta marcada para ser apagada em ${dia}: até lá o uso fica pausado. Abra o app para ver o aviso, exportar os dados, desfazer ou sair.`;
}

// ---- passkey nova vinda do Google (§4.3) ----
/** Quanto a passkey criada numa sessão do Google espera para confirmar a eliminação da conta. */
export const PASSKEY_NOVA_MS = DIA_MS;
/** Até quando a credencial criada AGORA nesta sessão (passkey ou código de recuperação) não confirma a eliminação: 24 h se a
 *  prova foi o Google; se a prova foi uma credencial ainda travada, herda o prazo dela. null = confirma na hora. */
export function travaDaCredencialNova(s: { reauthVia?: ReauthVia | null; apagarApos?: number | null }, now: number): number | null {
  if (s.reauthVia === "google") return now + PASSKEY_NOVA_MS;
  return s.apagarApos != null && s.apagarApos > now ? s.apagarApos : null;
}

// ---- executor e diário externo (§6.2, #618) ----
export type ModoExecutor = "ligado" | "desligado" | "restauracao";
/** `valor` = TITULAR_EXECUTOR. Apagar não tem volta: fora de dev e teste, sem a variável o executor nasce desligado. */
export function modoDoExecutor(valor: string | undefined, dev: boolean, temArquivos = true): ModoExecutor {
  // sem o binding de arquivos não há diário nem como apagar as fotos: o executor se recusa
  if (!temArquivos) return "desligado";
  if (valor === "1") return "ligado";
  if (valor === "restauracao") return "restauracao";
  return !valor && dev ? "ligado" : "desligado";
}
/** Quanto tempo um executor segura o pedido (dois crons nunca fazem o mesmo ao mesmo tempo). */
export const RESERVA_MS = 10 * 60_000;
/** Espera antes de tentar de novo: menos de 1 h para o cron seguinte pegar; o que falhou tenta uma vez por dia. */
export const NOVA_TENTATIVA_MS = 50 * 60_000;
export const NOVA_TENTATIVA_FALHA_MS = 23 * 3600_000;
/** De hora em hora nas 5 primeiras tentativas; da 5ª em diante, uma vez por dia. */
export const esperaDaTentativa = (tentativas: number) => (tentativas < TENTATIVAS_MAX ? NOVA_TENTATIVA_MS : NOVA_TENTATIVA_FALHA_MS);
/** Categoria confirmada que não rodou neste prazo expira: apagar depois levaria o que a pessoa registrou nesse meio tempo. */
export const PRAZO_CATEGORIA_MS = 2 * 3600_000;
/** Pedido vencido há mais que isto entra no alerta da administração. */
export const ATRASO_ALERTA_MS = 2 * 3600_000;
/** Categoria confirmada que venceu sem apagar segue na contagem da administração por este tempo. */
export const ALERTA_EXPIRADO_MS = 7 * 24 * 3600_000;
/** O modo `restauracao` ligado por mais que isto vira alerta. */
export const ALERTA_RESTAURACAO_MS = 24 * 3600_000;
/** N do Time Travel do D1 no plano grátis. Se o plano mudar, mude aqui e na Política. */
export const DIAS_TIME_TRAVEL = 7;
export const RETENCAO_DIARIO_MS = (DIAS_TIME_TRAVEL + 7) * DIA_MS;
export const PREFIXO_DIARIO = "titular-diario/";
/** Uma "linha" do diário é um objeto vazio do R2: tudo vai no nome, e nada identifica a pessoa. */
export interface EntradaDiario { id: string; dia: string; estado: "executando" | "cancelado"; tipo: TipoPedido; categoria: Categoria | null }
export const chaveDoDiario = (e: EntradaDiario) => `${PREFIXO_DIARIO}${e.dia}.${e.estado}.${e.tipo}.${e.categoria ?? "-"}.${e.id}`;
export function lerChaveDoDiario(chave: string): EntradaDiario | null {
  const m = /^titular-diario\/(\d{4}-\d{2}-\d{2})\.(executando|cancelado)\.(eliminar_conta|eliminar_categoria)\.([a-z_]+|-)\.([0-9a-f]+)$/.exec(chave);
  if (!m) return null;
  return { id: m[5]!, dia: m[1]!, estado: m[2] as EntradaDiario["estado"], tipo: m[3] as TipoPedido, categoria: m[4] === "-" ? null : (m[4] as Categoria) };
}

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
  "user", "profile", "profile_history", "sessions", "passkeys", "recovery_codes", "consent", "ui_pref", "conta_versao", "envio_unico", "categoria_corte", "invites", "admin_log", "conta_evento", "rate_limit",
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
  barreira: "diario", acompanhar: "diario", // #653 respostas de saúde dos Primeiros passos (consentimento): humor, sono, água
  autonomy: "conta", tone: "conta", reviewTime: "conta", tiers: "conta", meta: "conta", ia: "conta", iaGuia: "conta", iaPedidos: "conta",
};
export const camposSemDecisao = (campos: readonly string[]) => [...new Set(campos)].filter((c) => !Object.hasOwn(CAMPOS_DO_PERFIL, c));
export const chavesDoPerfil = (categoria: Categoria) => Object.keys(CAMPOS_DO_PERFIL).filter((k) => CAMPOS_DO_PERFIL[k] === categoria);
/** O perfil (ou uma cópia antiga dele) sem os campos da categoria; o resto fica. */
export function perfilSemCategoria<T extends object>(data: T, categoria: Categoria): Partial<T> {
  return Object.fromEntries(Object.entries(data).filter(([k]) => CAMPOS_DO_PERFIL[k] !== categoria)) as Partial<T>;
}

/** O que chega atrasado (fila de um aparelho, escrito em `desde`) sem as respostas apagadas com o Diário depois disso. `marcas`: a hora
 *  em que cada campo saiu (`profile.corrigido`). O resto da escrita vale; peso, altura e idade têm regra própria (conferirCampos). */
export function semApagadosDepois(patch: unknown, marcas: Readonly<Record<string, unknown>>, desde: number): unknown {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return patch;
  const saem = chavesDoPerfil("diario").filter((k) => typeof marcas[k] === "number" && marcas[k] >= desde);
  return Object.fromEntries(Object.entries(patch).filter(([k]) => !saem.includes(k)));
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

/** Chave dentro de um JSON (`coluna`) de uma linha que fica. `antes`: a condição da linha (`?corte`/`?teto`, como em
 *  ANTERIOR_AO_PEDIDO); vale também para a sobra, porque a hora em que ela foi respondida não muda depois. */
export interface ChaveApagada { tabela: string; coluna: string; chave: string; antes: string }
export const CHAVES_DA_CATEGORIA: Partial<Record<Categoria, readonly ChaveApagada[]>> = {
  // "Dor articular?" do fim do treino: respondida ao terminar
  dores: [{ tabela: "session", coluna: "feedback", chave: "joint", antes: "(COALESCE(finished_at, started_at) <= ?corte OR COALESCE(finished_at, started_at) > ?teto)" }],
};
/** A linha tem a chave? (coluna nula ou JSON estragado = não) */
export const temChaveSql = (c: ChaveApagada) => `CASE WHEN json_valid(${c.coluna}) THEN json_type(${c.coluna}, '$.${c.chave}') IS NOT NULL ELSE 0 END`;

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
export const COPIAS_DA_CATEGORIA: Partial<Record<Categoria, readonly CopiaDerivada[]>> = /* @__PURE__ */ (() => {
  const PREVIAS_COMIDA = PREVIA_TIPOS.filter((t) => t.startsWith("comida_"));
  // #622/#781 a prévia do perfil guarda o que a pessoa pediu para mudar, com campos destas categorias (CAMPOS_DO_PERFIL): sai com cada uma
  const PREVIA_PERFIL = "treino_corrigir";
  return {
    treinos: copias("treinos", { proposta: "ciclo_salvar_treino_do_dia", previas: PREVIA_TIPOS.filter((t) => !PREVIAS_COMIDA.includes(t)), fontes: ["treino"] }),
    comida: copias("comida", { proposta: "ciclo_comida_registrar", previas: [...PREVIAS_COMIDA, PREVIA_PERFIL] }),
    dores: copias("dores", { previas: [PREVIA_PERFIL], fontes: ["dor"] }),
    exames: copias("exames"),
    diario: copias("diario", { previas: [PREVIA_PERFIL], fontes: ["checkin", "checkout"] }),
    academias: copias("academias", { previas: [PREVIA_PERFIL] }),
    medidas: copias("medidas", { previas: [PREVIA_PERFIL] }),
  };
})(); // chamada marcada como pura: o app web não usa as cópias e não carrega o que elas importam

// ---- data de corte (§5) ----
/** Condição "não é do que veio depois" de cada tabela que uma categoria toca (`?corte` = ms da confirmação; `?teto` = até onde
 *  uma linha conta como nova; `?1` = a conta). Nova = datada depois da confirmação e até o teto: essa fica. A verificação usa
 *  `condicaoDeSobra`. null = a tabela não tem data: só o 1º lote apaga. Tabela nova sem linha aqui quebra o teste. */
const ate = (coluna: string) => `(${coluna} <= ?corte OR ${coluna} > ?teto)`;
/** Nada mais novo pendurado: apagar o pai levaria o filho junto (chave estrangeira em cascata). */
const semNovos = (filho: string, liga: string) => `NOT EXISTS (SELECT 1 FROM ${filho} f WHERE f.user_id = ?1 AND ${liga} AND f.created_at > ?corte AND f.created_at <= ?teto)`;
const CRIADO = ate("created_at"), ATUALIZADO = ate("updated_at");
export const ANTERIOR_AO_PEDIDO: Readonly<Record<string, string | null>> = {
  session: `${ate("started_at")} AND ${semNovos("set_log", "f.session_id = session.id")} AND ${semNovos("exercise_skip", "f.session_id = session.id")}`,
  set_log: CRIADO, exercise_skip: CRIADO, week_plan: CRIADO, day_plan: CRIADO, plan_edit: CRIADO, cardio_log: CRIADO,
  day_override: ATUALIZADO, attendance: ATUALIZADO, exercicio_personalizado: ATUALIZADO,
  rest_timer: "NOT EXISTS (SELECT 1 FROM session f WHERE f.user_id = ?1 AND f.id = rest_timer.session_id AND f.started_at > ?corte AND f.started_at <= ?teto)",
  food_log: ate("COALESCE(corrigido_at, created_at)"), food_item: ATUALIZADO, meal_template: CRIADO, food_nao_comi: CRIADO,
  porcao_pessoal: ATUALIZADO, porcao_cache: CRIADO, porcao_sombra: CRIADO, diet_target_history: CRIADO,
  pain: CRIADO, health_exam: CRIADO, measurement: ATUALIZADO, checkin: ATUALIZADO, checkout: ATUALIZADO, reminder_state: ATUALIZADO,
  media: CRIADO,
  conversa: `${ATUALIZADO} AND ${semNovos("conversa_msg", "f.conversa_id = conversa.id")}`,
  conversa_msg: CRIADO, chat_proposta: ate("criado_em"), rotina_chat: ate("atualizado_em"), claude_memory: ATUALIZADO,
  claude_heartbeat: ate("at"), inbox: CRIADO, mcp_previa: CRIADO,
  // a busca é um índice derivado, só com o dia: sai o que é até o dia da confirmação
  busca: "(COALESCE(date, '') <= strftime('%Y-%m-%d', (?corte - 10800000) / 1000, 'unixepoch') OR COALESCE(date, '') > strftime('%Y-%m-%d', (?teto - 10800000) / 1000, 'unixepoch'))",
  gym: CRIADO,
  gym_weekday: "NOT EXISTS (SELECT 1 FROM gym f WHERE f.user_id = ?1 AND f.id = gym_weekday.gym_id AND f.created_at > ?corte AND f.created_at <= ?teto)",
  profile: ATUALIZADO, profile_history: CRIADO,
  user: null,
};

/** Teto das retomadas: tudo o que é datado depois da confirmação fica (ano 9999, o limite do SQLite). */
export const SEM_TETO = Date.UTC(9999, 0);
/** No 1º lote o teto é a hora do banco dentro do lote mais esta folga: fica só o que outro aparelho salvou enquanto ele rodava; data mais à
 *  frente é relógio errado e não faz a linha escapar. */
export const FOLGA_DO_LOTE_MS = 1000;

/** Só estas linhas, quando o corte as pula, são novas com certeza: a data delas nunca muda numa edição (ou não têm texto da pessoa,
 *  como o sinal de vida e o descanso). Nas outras tabelas a linha pulada pode guardar conteúdo de antes do pedido. */
const DATA_DE_CRIACAO: Readonly<Record<string, string | null>> = {
  set_log: CRIADO, week_plan: CRIADO, plan_edit: CRIADO, cardio_log: CRIADO, meal_template: CRIADO, food_nao_comi: CRIADO,
  porcao_sombra: CRIADO, diet_target_history: CRIADO, pain: CRIADO, health_exam: CRIADO, media: CRIADO, conversa_msg: CRIADO,
  inbox: CRIADO, mcp_previa: CRIADO, gym: CRIADO, food_log: CRIADO, exercicio_personalizado: CRIADO,
  claude_memory: CRIADO, conversa: CRIADO, chat_proposta: ate("criado_em"), session: ate("started_at"),
  claude_heartbeat: ANTERIOR_AO_PEDIDO.claude_heartbeat!, rest_timer: ANTERIOR_AO_PEDIDO.rest_timer!, gym_weekday: ANTERIOR_AO_PEDIDO.gym_weekday!,
};
/** O que a verificação conta como sobra (§5): não é o que o DELETE alcança, é tudo o que pode ter conteúdo de antes. null = conta
 *  toda linha que ficou (tabela sem data de criação: na dúvida, o pedido não vira `comprovado`). */
export const condicaoDeSobra = (tabela: string): string | null => DATA_DE_CRIACAO[tabela] ?? null;

/** O que não dá para ligar com certeza: a tela diz antes de confirmar. */
const AVISO_IA = 'Conversas com a IA e a memória da IA podem citar isto: para tirar, apague também "Conversas e memória da IA".';
export const AVISOS_DA_CATEGORIA: Record<Categoria, readonly string[]> = {
  treinos: [AVISO_IA],
  comida: [AVISO_IA],
  dores: [AVISO_IA, "Treinos salvos e a semana podem citar a dor como motivo de troca: para tirar, apague Treinos.",
    "A dor muscular marcada no check-in e as notas ficam no Diário: para tirar, apague o Diário."],
  exames: [AVISO_IA],
  medidas: [AVISO_IA, "Peso ou medida escritos em notas ficam no Diário: para tirar, apague o Diário.",
    'Os escritos em pedidos e conversas com a IA saem em "Conversas e memória da IA".'],
  diario: [AVISO_IA],
  midia: [],
  conversas_ia: ["O provedor de IA que você conectou guarda o que já recebeu, pelas regras dele."],
  academias: [],
};
/** O que a pessoa pode achar que sai com a categoria, mas fica, e onde tirar (a tela diz antes de confirmar). */
export const FICA_NO_CADASTRO: Partial<Record<Categoria, string>> = {
  medidas: "A idade não sai aqui: ela confirma os 18 anos e ajusta o treino. Para tirar, apague o nascimento em Conta › Nome e dados, salve e escolha “Apagar também as cópias”. Se ele estiver vazio lá, porque você só disse a idade nos Primeiros passos, preencha, salve e depois apague.",
};

// ---- #619 telas do titular ----
/** O que a pessoa lê de cada categoria (§3.1): vem do registro das operações (docs/legal/registro-das-operacoes.md). */
export interface FichaCategoria { nome: string; efeito: string; finalidade: string; base: string; operador: string; prazo: string }
const SAUDE = "Seu consentimento para dado de saúde (LGPD, art. 11, I)";
const CONTRATO = "Contrato dos Termos (art. 7º, V)";
const CF = "Cloudflare, fora do Brasil";
// Quem mais vê, conforme o que cada caminho envia: a IA da pessoa (chave ou conector) lê tudo isto; a IA do app (chave do controlador)
// recebe o pedido de treino com o histórico, as dores e as metas calculadas do peso, e nunca os check-ins e fechamentos do Diário nem os exames.
// Do Diário, só as duas respostas dos Primeiros passos (#653).
const COM_SUA_IA = `${CF}; o provedor da sua IA, se você usa uma`;
const COM_IA = `${COM_SUA_IA}, e o da IA do app, quando ligada`;
const ENQUANTO = "Enquanto a conta existir";
/** #757 Nas categorias que tiram o rascunho do Chat (RASCUNHOS, abaixo). */
const CHAT_SAI = " A mensagem do Chat ainda não enviada neste aparelho também sai.";
export const FICHA_DA_CATEGORIA: Record<Categoria, FichaCategoria> = {
  treinos: { nome: "Treinos", finalidade: "Montar, ajustar e acompanhar o seu treino", base: SAUDE, operador: COM_IA, prazo: ENQUANTO,
    efeito: "Apaga o histórico, a semana, os planos, o cardio, os exercícios que você criou e as preferências de treino. Cargas e gráficos voltam do zero." + CHAT_SAI },
  comida: { nome: "Comida", finalidade: "Acompanhar a sua alimentação", base: SAUDE, operador: `${CF}; trechos vão ao provedor de IA só se a IA for usada`, prazo: ENQUANTO,
    efeito: "Apaga as refeições, os alimentos e modelos salvos, as porções, o histórico de metas e a dieta do perfil." + CHAT_SAI },
  dores: { nome: "Dores e condições de saúde", finalidade: "Ajustar o treino às suas dores e condições", base: SAUDE, operador: COM_IA, prazo: ENQUANTO,
    efeito: "Apaga as dores registradas, a resposta de dor articular do fim do treino e as condições do perfil (gestação, pós-parto, mobilidade). O app deixa de ajustar o treino por elas." + CHAT_SAI },
  exames: { nome: "Exames", finalidade: "Resumo informativo do laudo, que não é diagnóstico", base: SAUDE, operador: COM_SUA_IA,
    prazo: "O resumo, enquanto a conta existir; o texto do laudo, até a análise ou 7 dias",
    efeito: `Apaga os exames e os resumos deles.${CHAT_SAI} Os treinos, a comida e o resto ficam.` },
  medidas: { nome: "Peso e medidas", finalidade: "Acompanhar o corpo e calcular treino e comida", base: SAUDE, operador: COM_IA, prazo: ENQUANTO,
    efeito: "Apaga as medidas, o peso, a altura e o tipo de corpo, também no perfil e no check-in. Cálculos que usam o peso ficam sem ele." + CHAT_SAI },
  diario: { nome: "Diário", finalidade: "Ajustar o treino e a revisão da semana", base: SAUDE, prazo: ENQUANTO,
    operador: `${COM_SUA_IA}; o que atrapalha o treino e o que você quer cuidar também vão ao da IA do app, quando ligada`,
    efeito: "Apaga os check-ins e os fechamentos do dia (sono, humor, água, notas), o lembrete e as respostas dos Primeiros passos sobre o que atrapalha o treino e o que você quer cuidar." + CHAT_SAI },
  midia: { nome: "Fotos e vídeos", finalidade: "Mostrar o exercício do seu jeito", base: SAUDE, operador: "Cloudflare (arquivos e banco), fora do Brasil", prazo: ENQUANTO,
    efeito: "Apaga as fotos e os vídeos que você enviou." },
  conversas_ia: { nome: "Conversas e memória da IA", finalidade: "Chat do app e a sua IA", base: "Seu consentimento (LGPD, art. 7º, I, e art. 11, I)",
    operador: COM_IA, prazo: ENQUANTO,
    efeito: "Apaga as conversas, os pedidos, a memória da IA e a busca no histórico. As chaves de IA continuam: para tirar, desconecte em Sua IA." + CHAT_SAI },
  academias: { nome: "Academias e locais", finalidade: "Sugerir treino com os aparelhos que você tem", base: "Execução do contrato dos Termos (art. 7º, V)",
    operador: `${COM_IA}; OpenStreetMap só na busca e no mapa`, prazo: ENQUANTO,
    efeito: "Apaga os lugares, endereços, aparelhos e os dias de cada um." + CHAT_SAI },
};
/** O que só sai com a conta (cadastro, acesso, aceites e preferências), cada dado com a sua base legal (registro das operações). */
export const FICHA_SO_DA_CONTA: Omit<FichaCategoria, "efeito" | "base"> & { dados: readonly { nome: string; base: string }[] } = {
  nome: "Cadastro e acesso", finalidade: "Manter a conta, entrar com segurança, provar os aceites, guardar as preferências e as chaves de IA, mandar os lembretes e manter o espelho",
  dados: [
    { nome: "Nome, e-mail, sexo, nascimento e idade", base: CONTRATO },
    { nome: "Objetivo, nível, prioridades, dias e tempo de treino", base: SAUDE },
    { nome: "Preferências da tela e quais IAs você usa", base: CONTRATO },
    { nome: "Passkeys, códigos, sessões, aparelhos, acessos da sua IA e entrada com o Google", base: "Contrato dos Termos (art. 7º, V) e legítimo interesse na segurança (art. 7º, IX)" },
    { nome: `Registro de segurança: entradas e tentativas, passkeys, Google, códigos novos, saídas, exportação, conectores de IA, reset de acesso e pedidos de exclusão ou bloqueio (sai em ${GUARDA_EVENTOS_DIAS} dias)`, base: "Legítimo interesse na segurança (art. 7º, IX)" },
    { nome: "Aceites dos textos", base: "Obrigação de provar o aceite (art. 8º, § 2º)" },
    { nome: "Convite, último acesso, registro da administração e limites contra abuso", base: "Legítimo interesse (art. 7º, IX)" },
    { nome: "Marca de revisão de idade, se houver", base: "Regra de 18 anos dos Termos e proteção de menores (art. 7º, V e IX)" },
    { nome: "Chaves de IA e o uso delas", base: "Seu consentimento (art. 7º, I, e art. 11, I)" },
    { nome: "Endereço que entrega os lembretes no aparelho", base: "Seu consentimento (art. 7º, I)" },
    { nome: "Espelho da conta no ambiente de teste, se ligado", base: SAUDE },
    { nome: "Códigos que evitam gravar duas vezes o que o aparelho reenvia (saem em 30 dias)", base: `A do registro enviado; por cautela, ${SAUDE.charAt(0).toLowerCase()}${SAUDE.slice(1)}` },
  ],
  operador: `${CF}; o serviço de notificação do aparelho entrega os lembretes; o espelho é uma cópia sem nome nem e-mail no ambiente de teste`,
  prazo: "Enquanto a conta existir: só sai ao apagar a conta. Sessões, códigos e limites vencem antes",
};

const BRASILIA = 3 * 3600e3; // America/Sao_Paulo, sem horário de verão
const dm = (ms: number) => hojeCadastro(ms).slice(5).split("-").reverse().join("/");
export const diaHora = (ms: number) => `${dm(ms)} às ${new Date(ms - BRASILIA).toISOString().slice(11, 16)}`;
/** O código de 32 letras e números em blocos de 4 (a consulta aceita com espaços). */
export const codigoEmBlocos = (codigo: string) => codigo.match(/.{1,4}/g)?.join(" ") ?? codigo;

export interface PedidoNaTela {
  tipo: TipoPedido; categoria: Categoria | null; estado: EstadoPedido; criadoEm: number;
  confirmadoEm: number | null; executarEm: number | null; encerradoEm: number | null;
}
export interface TextoPedido { rotulo: string; texto: string; tom: "ok" | "info" | "warn" | "bad" }
export const tituloDoPedido = (p: Pick<PedidoNaTela, "tipo" | "categoria">) =>
  p.tipo === "eliminar_conta" || !p.categoria ? "Apagar a conta" : `Apagar ${FICHA_DA_CATEGORIA[p.categoria].nome}`;

/** O estado do pedido em português comum. Só `comprovado` diz que foi apagado. */
export function textoDoPedido(p: PedidoNaTela, now: number): TextoPedido {
  const conta = p.tipo === "eliminar_conta";
  switch (p.estado) {
    case "aguardando_confirmacao": return { rotulo: "Falta confirmar", tom: "info", texto: "Nada foi apagado. O pedido vale por 10 minutos." };
    case "expirado": return p.confirmadoEm != null
      ? { rotulo: "Não foi feito", tom: "warn", texto: "Não foi feito e nada foi apagado. Peça de novo." }
      : { rotulo: "Não confirmado", tom: "info", texto: "Faltou confirmar a tempo. Nada foi apagado." };
    case "em_carencia": return { rotulo: "Aguardando o prazo", tom: "warn", texto: p.executarEm != null && now < p.executarEm
      ? `A conta será apagada em ${diaHora(p.executarEm)}. Até lá dá para desfazer.`
      : "O prazo acabou e a exclusão ainda não começou: dá para desfazer enquanto não começar." };
    case "cancelado": return { rotulo: "Desfeito", tom: "ok", texto: "Você desfez o pedido. Nada foi apagado." };
    case "executando": return { rotulo: "Apagando", tom: "warn", texto: conta
      ? "A exclusão já começou e não tem volta. Ainda não terminou." : "Ainda não terminou: o app está apagando. Confira de novo daqui a pouco." };
    case "executado": return { rotulo: "Conferindo", tom: "warn", texto: "Ainda falta conferir que não sobrou nada. Confira de novo daqui a pouco." };
    case "comprovado": return { rotulo: "Apagado e conferido", tom: "ok", texto: `Conferimos: não sobrou nada ${conta ? "da conta" : "desta categoria"} no app. A cópia de segurança some em até ${DIAS_TIME_TRAVEL} dias.` };
    case "falhou": return { rotulo: "Não terminou", tom: "bad", texto: conta
      ? "A exclusão não terminou: parte dos dados pode já ter sido apagada. O app tenta de novo; se continuar assim, fale pelo contato."
      : "Não terminou: parte desses dados pode já ter sido apagada. O app tenta de novo, e você pode pedir outra vez." };
  }
}

/** A faixa de dentro do app na conta que vai ser apagada. */
export function textoDaFaixa(executarEm: number, estado: EstadoPedido, now: number) {
  if (estado === "falhou") return "A exclusão desta conta não terminou.";
  if (estado !== "em_carencia") return "A exclusão desta conta já começou.";
  return now < executarEm ? `Sua conta será apagada em ${diaHora(executarEm)}.` : "O prazo acabou e a exclusão ainda não começou.";
}

// Escritas que o app põe na fila sem internet, por categoria: o que sairia da fila depois de apagar não pode recriar nada.
const ESCRITAS_DA_CATEGORIA: Record<Categoria, readonly string[]> = {
  treinos: ["sessions", "cardio", "day-plan", "plan-edits", "plan-day", "week", "attendance", "exercicios-personalizados"],
  comida: ["food", "food-items", "food-metricas", "food-nao-comi", "meal-templates", "porcao-pessoal", "diet"],
  dores: ["pains"], exames: ["exames"], medidas: ["measurements"], diario: ["checkin", "checkout", "diario"], midia: ["media"],
  conversas_ia: ["inbox", "claude", "chat", "conversas"], academias: ["gyms"],
};
/** Campos de escritas do Diário (check-in, fechamento, resumo do período) que gravam em tabela de OUTRA categoria. */
const CAMPOS_NO_DIARIO: Partial<Record<Categoria, readonly string[]>> = {
  treinos: ["cardio", "trained"], comida: ["refeicoes", "bebidas", "bebidasAdicionar", "alcool"], medidas: ["weightKg"],
};
const DO_DIARIO = ["checkin", "checkout", "diario"];
const sem = (o: Record<string, unknown>, campos: readonly string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !campos.includes(k)));
/** Um dia do Diário sem os campos da categoria. Doses (`alcohol` em número, `alcool` por tipo) viram linha na Comida: fica só a resposta
 *  sim ou não, que é do Diário. */
function diaSem(o: Record<string, unknown>, categoria: Categoria, campos: readonly string[]): Record<string, unknown> {
  const novo = sem(o, campos);
  if (categoria !== "comida") return novo;
  if (typeof o.alcohol === "number") novo.alcohol = o.alcohol > 0;
  else if (o.alcohol == null && o.alcool && typeof o.alcool === "object") novo.alcohol = Object.values(o.alcool).some((n) => Number(n) > 0);
  return novo;
}
/** Não sobrou resposta nenhuma, só de que dia seria? */
const soData = (v: unknown, k = ""): boolean => v == null || ["date", "from", "to"].includes(k) ||
  (typeof v === "object" && Object.entries(v).every(([k2, x]) => soData(x, Array.isArray(v) ? "" : k2)));

/** A fila sem o que recriaria a categoria apagada: o item sai, ou perde só o campo dela (o servidor mantém o salvo no campo que não
 *  veio). Não muda a lista recebida. */
export function filaSemCategoria<T extends { method: string; path: string; body?: unknown }>(itens: readonly T[], categoria: Categoria): T[] {
  return itens.flatMap((q): T[] => {
    const [, , recurso = ""] = q.path.split("?")[0]!.split("/");
    if (ESCRITAS_DA_CATEGORIA[categoria].includes(recurso)) return [];
    const body = q.body as Record<string, unknown> | undefined;
    if (!body) return [q];
    if (recurso === "profile" && body.data && typeof body.data === "object") {
      const data = perfilSemCategoria(body.data as Record<string, unknown>, categoria);
      if (q.method === "PATCH" && !Object.keys(data).length) return [];
      return [{ ...q, body: { ...body, data } }];
    }
    const campos = DO_DIARIO.includes(recurso) ? CAMPOS_NO_DIARIO[categoria] : undefined;
    if (campos) {
      const novo = diaSem(body, categoria, campos);
      if (Array.isArray(novo.dias)) novo.dias = (novo.dias as Record<string, unknown>[]).map((d) => (d && typeof d === "object" ? diaSem(d, categoria, campos) : d));
      return soData(novo) && !soData(body) ? [] : [{ ...q, body: novo }];
    }
    // o pedido à caixa é da categoria da ação dele, como no apagar (ACOES_DA_CAIXA)
    if (recurso === "inbox" && typeof body.text === "string" && ACOES_DA_CAIXA[categoria]?.includes(acaoDoPedido(body.text, body.promptId))) return [];
    if (categoria !== "dores") return [q];
    if (q.path.endsWith("/skip") && body.reason === "dor") return [{ ...q, body: { ...body, reason: "outro" } }];
    const fim = body.feedback as Record<string, unknown> | null | undefined;
    if (q.path.endsWith("/finish") && fim && typeof fim === "object" && Object.hasOwn(fim, "joint")) return [{ ...q, body: { ...body, feedback: sem(fim, ["joint"]) } }];
    return [q];
  });
}

// ---- #646 o corte: a escrita feita antes de a pessoa apagar a categoria não traz o dado de volta, venha do aparelho que vier ----
/** Quando cada categoria foi apagada pela última vez (relógio do servidor). */
export type Cortes = Partial<Record<Categoria, number>>;
/** As categorias apagadas depois (ou no mesmo instante) de uma escrita feita em `hora` (horaDaEscrita, envio-unico.ts). */
export const categoriasAntes = (cortes: Cortes, hora: number): Categoria[] => CATEGORIAS.filter((c) => cortes[c] !== undefined && cortes[c] >= hora);
/** A escrita pode gravar numa categoria? O perfil tem conferência própria (perfilSemApagadas). Apagar nunca traz nada de volta. */
export const tocaCategoria = (method: string, path: string) => {
  const recurso = path.split("?")[0]!.split("/")[2] ?? "";
  return method !== "DELETE" && Object.values(ESCRITAS_DA_CATEGORIA).some((r) => r.includes(recurso));
};
/** Para comparar: campo nulo ou lista vazia é como não ter o campo; zero dose é "não bebi"; sem dor articular é não ter a resposta. */
const semVazios = (v: unknown) => JSON.stringify(v, (k, x) =>
  x === null || (Array.isArray(x) && !x.length) || (k === "joint" && x === false) ? undefined : k === "alcohol" && x === 0 ? false : x);
/** A escrita sem o que é das categorias; `item` null = não sobra nada. `tiradas`: as que tinham mesmo algum dado nela. O campo sai
 *  também quando veio vazio: gravado, o vazio apagaria o que foi registrado depois. */
export function escritaSemApagadas<T extends { method: string; path: string; body?: unknown }>(item: T, categorias: readonly Categoria[]): { item: T | null; tiradas: Categoria[] } {
  if (item.method === "DELETE") return { item, tiradas: [] };
  const tiradas: Categoria[] = [];
  let fica = item;
  for (const c of categorias) {
    const [resto] = filaSemCategoria([fica], c);
    if (!resto) return { item: null, tiradas: [...tiradas, c] };
    if (semVazios(resto.body) !== semVazios(fica.body)) tiradas.push(c);
    fica = resto;
  }
  return { item: fica, tiradas };
}
/** O perfil de uma escrita sem os campos das categorias. `inteiro` (PUT): campo que falta seria apagado, então fica o salvo de agora.
 *  Peso e altura não entram: são escrita condicional (conferirCampos, #630). */
export function perfilSemApagadas(data: Record<string, unknown>, salvo: Record<string, unknown> | null | undefined, categorias: readonly Categoria[], inteiro: boolean): { data: Record<string, unknown>; tiradas: Categoria[] } {
  const out = { ...data }, tiradas = new Set<Categoria>(), condicionais: readonly string[] = Object.values(CAMPO_DO_PERFIL);
  for (const c of categorias) for (const k of chavesDoPerfil(c)) {
    if (condicionais.includes(k)) continue;
    if (Object.hasOwn(out, k) && out[k] != null && semVazios(out[k]) !== semVazios(salvo?.[k])) tiradas.add(c);
    delete out[k];
    if (inteiro && salvo?.[k] !== undefined) out[k] = salvo[k];
  }
  return { data: out, tiradas: [...tiradas] };
}

/** O aviso do que não foi gravado (até 200 caracteres: o app não mostra frase maior vinda do servidor). `tela`: a mudança é de agora, mas
 *  partiu de uma tela lida antes do apagar. */
export function textoApagadas(categorias: readonly Categoria[], tela = false): string {
  const nomes = categorias.map((c) => FICHA_DA_CATEGORIA[c].nome);
  const quais = nomes.length > 3 ? "estes dados" : nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0] ?? "estes dados";
  if (tela) return `Esta tela estava desatualizada. Confira ${quais}.`;
  return `Você apagou ${quais} depois deste registro, e essa parte não foi salva. Se ainda vale, registre de novo.`;
}

/** #739 Rascunhos de tela guardados no aparelho, pelo começo do id: a categoria do que há neles. */
const RASCUNHOS: Readonly<Record<string, readonly Categoria[]>> = {
  ck: ["diario"], co: ["diario"], cardio: ["treinos"], comida: ["comida"], beb: ["comida"], acad: ["academias"],
  recap: ["diario", "treinos", "comida", "medidas", "dores"], // texto livre sobre o período inteiro: não dá para separar
  // #757 a mensagem do Chat é texto livre sobre qualquer assunto: sai com tudo o que pode conter (midia é arquivo); a nota de dor, com Dores
  chat: ["conversas_ia", "diario", "treinos", "comida", "medidas", "dores", "exames", "academias"], dor: ["dores"],
};
const CAMPOS_NO_RASCUNHO: Partial<Record<Categoria, readonly string[]>> = { ...CAMPOS_NO_DIARIO, medidas: ["weightKg", "pesoTxt"] };
/** Os rascunhos sem o que recriaria a categoria apagada: o de check-in ou checkout perde só o campo dela; os outros saem. Começo
 *  desconhecido sai sempre: rascunho novo sem linha acima nunca traz de volta um dado apagado. */
export function rascunhosSemCategoria<T extends { v: unknown }>(itens: Readonly<Record<string, T>>, categoria: Categoria): Record<string, T> {
  return Object.fromEntries(Object.entries(itens).flatMap(([id, it]): [string, T][] => {
    const tipo = id.split(":")[0]!, de = Object.hasOwn(RASCUNHOS, tipo) ? RASCUNHOS[tipo]! : null;
    if (!de || de.includes(categoria)) return [];
    const campos = tipo === "ck" || tipo === "co" ? CAMPOS_NO_RASCUNHO[categoria] : undefined;
    if (!campos || !it.v || typeof it.v !== "object") return [[id, it]];
    const v = sem(it.v as Record<string, unknown>, campos);
    return Object.keys(v).length ? [[id, { ...it, v }]] : [];
  }));
}
