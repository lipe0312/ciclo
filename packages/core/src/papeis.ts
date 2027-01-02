// #234 Conta de administração separada da conta de treino do dono. O papel `owner` é SÓ administração: convites, pessoas,
// fases, reset de acesso, a marca espelho_autorizado e o log; nada de treino, MCP nem chave de API. A conta de treino do
// dono é uma conta comum (`user`). Se a conta de treino (ou um token dela) vazar, não leva o poder de administrar nem os
// e-mails dos convidados. Regras puras aqui; o Worker só confere (api.ts, index.ts, oauth.ts).

import { emailValido, faceIdRecente } from "./cadastro.ts";
import { INVITE_MS } from "./conta.ts";

export type Papel = "owner" | "user";

/** Convite da conta de administração: 1 hora (o comum vale 7 dias). Link vazado vence rápido. */
export const INVITE_ADMIN_MS = 60 * 60_000;

/** #311 "1 hora", "7 dias": a validade de cada tipo de convite para os textos, das mesmas constantes que o servidor usa para vencê-lo. */
export function validadeDoConvite(admin: boolean): string {
  const ms = admin ? INVITE_ADMIN_MS : INVITE_MS;
  const [n, um, varios] = ms % 86_400_000 === 0 ? [ms / 86_400_000, "dia", "dias"] : [ms / 3_600_000, "hora", "horas"];
  return `${n} ${n === 1 ? um : varios}`;
}

/** Como a sessão confirmou que é a pessoa por último (sessions.reauth_via). */
export type ReauthVia = "passkey" | "recuperacao" | "google";
/** Ação de administração: só a passkey (Face ID) dos últimos 5 min. Código de recuperação e login Google não contam. */
export const faceIdAdminOk = (via: ReauthVia | null | undefined, reauthAt: number | null | undefined, now: number) =>
  via === "passkey" && faceIdRecente(reauthAt, now);

/** Rotas da própria conta que a conta de administração usa (assinatura "MÉTODO /caminho" do roteador do Worker):
 *  ver a conta, versão, nome (perfilDoPapel), segurança (aparelhos, passkeys, códigos, Google), aceite, exportar e apagar.
 *  #376 + ler os aceites (o re-aceite da administração lê o que mudou; sem isso ela ficaria presa no aceite pendente).
 *  #397 + a aparência da conta (tema, modo, vidro, gráficos): não é dado de treino; gravar pede Face ID como toda escrita dela. */
export const ROTAS_ADMIN: readonly string[] = [
  "GET /api/version", "GET /api/account", "PATCH /api/account/perfil", "GET /api/account/export", "DELETE /api/account", "POST /api/account/consent", "GET /api/account/consents",
  "POST /api/account/logout-all", "GET /api/account/devices", "GET /api/account/eventos", "DELETE /api/account/google", "DELETE /api/account/sessions/:id",
  "POST /api/account/sessions/:id/ok", "DELETE /api/account/passkeys/:id", "POST /api/account/recovery-codes",
  "GET /api/preferencias", "PUT /api/preferencias",
  // #616 o pedido que apaga a própria conta
  "GET /api/titular/pedidos", "POST /api/titular/pedidos", "POST /api/titular/pedidos/:id/confirmar", "POST /api/titular/pedidos/:id/desfazer",
  "GET /api/titular/dados", // #619 quem recebe os dados dela
];

/** Rotas só da administração: a conta de treino recebe 403 em todas (e o Face ID recente é conferido em cada uma). */
export const ROTAS_SO_ADMIN: readonly string[] = [
  "GET /api/account/people", "POST /api/account/invites", "DELETE /api/account/invites/:id", "POST /api/account/invites/admin",
  "GET /api/account/fases", "POST /api/account/fases", "PATCH /api/account/fases/:id", "POST /api/account/people/:id/reset",
  "PUT /api/account/people/:id/espelho",
  // #288 troca do e-mail da administração: desafio de passkey só para esta ação e a troca com a passkey na hora
  "POST /api/account/email/opcoes", "POST /api/account/email",
  // #379 painel "Uso e conformidade": só números da turma (agregado do nível A e aceites), nunca dado de pessoa
  "GET /api/admin/uso",
  // #565 conta em revisão (idade de menor declarada): liberar ou manter, com Face ID
  "PUT /api/account/people/:id/revisao", "DELETE /api/account/people/:id/revisao",
  // #621 pedido que chegou pelo contato, em nome da pessoa: o que dá para fazer, abrir (com prova forte), desfazer e marcar respondido, com Face ID
  "POST /api/account/people/:id/pedido/conferir", "POST /api/account/people/:id/pedido", "POST /api/account/people/:id/pedido/desfazer",
  "POST /api/account/people/:id/pedido/respondido",
  // #311 só o percentual da cota, para a releitura automática da faixa de Pessoas
  "GET /api/account/cota",
];

const ADMIN = new Set([...ROTAS_ADMIN, ...ROTAS_SO_ADMIN]);
const SO_ADMIN = new Set(ROTAS_SO_ADMIN);

/** A rota (assinatura do roteador) vale para este papel? Papel desconhecido falha fechado. */
export function rotaPermitida(papel: Papel, assinatura: string): boolean {
  if (papel === "owner") return ADMIN.has(assinatura);
  if (papel === "user") return !SO_ADMIN.has(assinatura);
  return false;
}

/** MCP (token manual ou OAuth) e a mídia pelo token: só conta de treino. */
export const podeUsarMcp = (papel: Papel) => papel === "user";

/** Mensagem do 403 (sem dado de conta). */
export const motivoRotaRecusada = (papel: Papel) => papel === "owner"
  ? "a conta de administração não usa treino, Chat, MCP nem chaves de API: entre com a sua conta de treino"
  : "só a conta de administração";

/** #287 O que o cliente MCP/conector mostra quando a conta de administração tenta conectar (texto fixo, sem dado de conta). */
export const MSG_IA_CONTA_ADMIN = "Esta conta só administra convites e pessoas: conecte o Ciclo com a sua conta de treino.";

/** Conta → Perfil (PATCH /api/account/perfil): a conta de administração guarda só nome e sobrenome (o controlador em #privacidade);
 *  sexo, nascimento, altura e peso ficam na conta de treino. null = pode; texto = motivo do 400. */
export function perfilDoPapel(papel: Papel, b: Record<string, unknown>): string | null {
  if (papel !== "owner") return null;
  return Object.keys(b).some((k) => k !== "nome" && k !== "sobrenome") ? "a conta de administração guarda só nome e sobrenome" : null;
}

/** O espelho é só da conta de treino do dono do app (decisão de 22/12): a que guarda o e-mail do primeiro acesso (`OWNER_EMAIL`), que
 *  fica com ela quando a administração vira conta separada. Sem o e-mail configurado, nenhuma é marcada. */
export function podeMarcarEspelho(email: string | null | undefined, emailDoDono: string | null | undefined): boolean {
  const e = email?.trim().toLowerCase(), dono = emailDoDono?.trim().toLowerCase();
  return !!e && !!dono && e === dono;
}

/** PUT /api/account/people/:id/espelho { autorizado: boolean }: só booleano de verdade. */
export function validarEspelhoAutorizado(b: unknown): { ok: true; valor: boolean } | { ok: false; erro: string } {
  const v = b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>).autorizado : undefined;
  return typeof v === "boolean" ? { ok: true, valor: v } : { ok: false, erro: "autorizado deve ser true ou false" };
}

/** Ações gravadas no log de administração (admin_log.acao). Nunca e-mail nem dado de saúde: só a ação, o id do alvo e a data. */
export const ACOES_ADMIN = [
  "conta_admin_criada", "convite_criado", "convite_admin_criado", "convite_revogado", "acesso_resetado",
  "fase_criada", "fase_editada", "espelho_ligado", "espelho_desligado",
  "login", "email_trocado", "passkey_adicionada", "passkey_removida", // #288
  "revisao_aberta", "revisao_liberada", "revisao_mantida", "revisao_apagada", // #565
  "canal_exclusao", "canal_bloqueio", "canal_renovacao", "canal_cancelado", "canal_desfeito", "canal_encerrado", "canal_respondido", // #621 (o tipo da prova vai em admin_log.prova)
] as const;
export type AcaoAdmin = typeof ACOES_ADMIN[number];

const ROTULOS: Record<AcaoAdmin, string> = {
  conta_admin_criada: "Conta de administração criada",
  convite_criado: "Convite criado",
  convite_admin_criado: "Convite da conta de administração criado",
  convite_revogado: "Convite revogado",
  acesso_resetado: "Acesso resetado",
  fase_criada: "Fase criada",
  fase_editada: "Fase editada",
  espelho_ligado: "Espelho autorizado",
  espelho_desligado: "Espelho desautorizado",
  login: "Entrada com passkey",
  email_trocado: "E-mail da administração trocado",
  passkey_adicionada: "Passkey adicionada",
  passkey_removida: "Passkey removida",
  revisao_aberta: "Conta entrou em revisão",
  revisao_liberada: "Conta em revisão liberada",
  revisao_mantida: "Conta mantida em revisão",
  revisao_apagada: "Conta em revisão apagada",
  canal_exclusao: "Exclusão pedida pelo contato",
  canal_bloqueio: "Bloqueio pedido pelo contato",
  canal_renovacao: "Bloqueio renovado pelo contato",
  canal_cancelado: "Pedido desfeito pelo contato",
  canal_desfeito: "A pessoa desfez o pedido do contato",
  canal_encerrado: "Pedido do contato desfeito",
  canal_respondido: "Resposta enviada ao e-mail do cadastro",
};
export const rotuloAcaoAdmin = (a: AcaoAdmin) => ROTULOS[a] ?? "Ação de administração";

// ---- #288 a conta de administração é a mais protegida do app (ADR-0019) ----

/** Troca do e-mail da administração: no máximo uma a cada 7 dias. */
export const TROCA_EMAIL_MS = 7 * 86_400_000;
/** Sessão da administração: vence 12 h depois do login, mesmo em uso. */
export const ADMIN_SESSAO_MAX_MS = 12 * 3_600_000;
/** Sessão da administração: vence depois de 30 min sem uso. */
export const ADMIN_SESSAO_OCIOSA_MS = 30 * 60_000;
/** Passkeys exigidas antes de convidar: o aparelho principal e o reserva (perder um não tranca a administração). */
export const PASSKEYS_MIN_ADMIN = 2;

export const podeConvidarComPasskeys = (n: number) => Number.isInteger(n) && n >= PASSKEYS_MIN_ADMIN;

/** Sessão da administração viva: menos de 12 h desde o login e menos de 30 min desde o último uso (sem uso = desde o login). */
export function sessaoAdminViva(s: { createdAt: number; lastSeenAt: number | null }, now: number): boolean {
  return now - s.createdAt <= ADMIN_SESSAO_MAX_MS && now - (s.lastSeenAt ?? s.createdAt) <= ADMIN_SESSAO_OCIOSA_MS;
}

/** A sessão da administração passou por uma passkey (login ou Face ID por passkey). Código de recuperação e Google não. */
export const sessaoAdminPorPasskey = (via: string | null | undefined, reauthVia: string | null | undefined) => via === "passkey" || reauthVia === "passkey";

/** Sessão da administração sem passkey (entrou com código de recuperação): só recadastrar a passkey (`/auth/register/options`,
 *  fora de /api) e sair (`/auth/logout`). Nada de ler a conta e os aparelhos nem sair de todos; a versão (só um contador) fica
 *  para o app não acusar erro. Depois, o Face ID por passkey libera o resto. */
export const ROTAS_ADMIN_SEM_PASSKEY: readonly string[] = ["GET /api/version"];
/** #616 (docs/18 §4.2) Quem perdeu a passkey e entrou por código de recuperação ainda vê e desfaz o próprio pedido de exclusão. */
export const ROTAS_ADMIN_POR_CODIGO: readonly string[] = ["GET /api/titular/pedidos", "POST /api/titular/pedidos/:id/desfazer"];

/** Pedidos que o app faz sozinho (a versão a cada 30 s com a aba visível; #311 a cota ao voltar à aba) não contam como uso:
 *  a sessão da administração vence com 30 min sem a pessoa mexer, mesmo com a aba aberta. */
const AUTOMATICOS = new Set(["/api/version", "/api/account/cota"]);
export const contaComoAtividade = (method: string, path: string) => !(method === "GET" && AUTOMATICOS.has(path));

/** Passkey adicionada numa sessão aberta por código de recuperação: por 24 h a administração não troca o e-mail, não apaga
 *  passkey nem gera códigos novos (um código vazado não vira tomada total antes de o dono ver o registro). */
export const TRAVA_RECUPERACAO_MS = 24 * 3_600_000;

/** Passkey nova na administração: Face ID por passkey recente, ou o código de recuperação recente na sessão que ele abriu
 *  (recadastrar depois de perder o aparelho). O Google nunca vale. */
export function podeAdicionarPasskeyAdmin(s: { loginVia: string | null | undefined; reauthVia: string | null | undefined; reauthAt: number | null | undefined }, now: number): boolean {
  if (!faceIdRecente(s.reauthAt, now)) return false;
  return s.reauthVia === "passkey" || (s.reauthVia === "recuperacao" && s.loginVia === "recuperacao");
}

/** Escritas da administração que não pedem Face ID: encerrar um aparelho (só tira acesso), aceitar os termos e pedir o desafio
 *  da troca de e-mail (a troca em si exige a passkey na hora). Todas as outras pedem (teste do Worker varre o roteador). */
export const ROTAS_ADMIN_ESCRITA_SEM_FACEID: readonly string[] = [
  "DELETE /api/account/sessions/:id", "POST /api/account/consent", "POST /api/account/email/opcoes",
];

/** Quanto falta (ms) para a próxima troca de e-mail; 0 = pode. Data no futuro conta como agora (não encurta o prazo). */
export function esperaTrocaEmail(ultima: number | null | undefined, now: number): number {
  if (ultima == null) return 0;
  return Math.max(0, Math.min(ultima, now) + TROCA_EMAIL_MS - now);
}

export type TrocaEmail = { ok: true; email: string } | { ok: false; erro: string; code: "email_invalido" | "email_confirmacao" | "email_igual" };
/** POST /api/account/email { email, confirmacao }: formato válido, digitado duas vezes igual e diferente do atual.
 *  As mensagens nunca repetem o e-mail (nem o domínio). Outra conta e convite pendente o Worker confere depois da passkey. */
export function validarTrocaEmail(b: unknown, atual: string | null | undefined): TrocaEmail {
  const o = b && typeof b === "object" && !Array.isArray(b) ? b as Record<string, unknown> : {};
  const email = emailValido(o.email);
  if (!email || email.endsWith(".invalid")) return { ok: false, erro: "digite um e-mail válido", code: "email_invalido" };
  if (emailValido(o.confirmacao) !== email) return { ok: false, erro: "os dois e-mails não são iguais", code: "email_confirmacao" };
  if (emailValido(atual) === email) return { ok: false, erro: "este já é o e-mail da administração", code: "email_igual" };
  return { ok: true, email };
}
