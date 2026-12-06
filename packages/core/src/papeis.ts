// #234 Conta de administração separada da conta de treino do dono. O papel `owner` é SÓ administração: convites, pessoas,
// fases, reset de acesso, a marca espelho_autorizado e o log; nada de treino, MCP nem chave de API. A conta de treino do
// dono é uma conta comum (`user`). Se a conta de treino (ou um token dela) vazar, não leva o poder de administrar nem os
// e-mails dos convidados. Regras puras aqui; o Worker só confere (api.ts, index.ts, oauth.ts).

import { faceIdRecente } from "./cadastro.ts";

export type Papel = "owner" | "user";

/** Convite da conta de administração: 1 hora (o comum vale 7 dias). Link vazado vence rápido. */
export const INVITE_ADMIN_MS = 60 * 60_000;

/** Como a sessão confirmou que é a pessoa por último (sessions.reauth_via). */
export type ReauthVia = "passkey" | "recuperacao" | "google";
/** Ação de administração: só a passkey (Face ID) dos últimos 5 min. Código de recuperação e login Google não contam. */
export const faceIdAdminOk = (via: ReauthVia | null | undefined, reauthAt: number | null | undefined, now: number) =>
  via === "passkey" && faceIdRecente(reauthAt, now);

/** Rotas da própria conta que a conta de administração usa (assinatura "MÉTODO /caminho" do roteador do Worker):
 *  ver a conta, versão, nome (perfilDoPapel), segurança (aparelhos, passkeys, códigos, Google), aceite, exportar e apagar. */
export const ROTAS_ADMIN: readonly string[] = [
  "GET /api/version", "GET /api/account", "PATCH /api/account/perfil", "GET /api/account/export", "DELETE /api/account", "POST /api/account/consent",
  "POST /api/account/logout-all", "GET /api/account/devices", "DELETE /api/account/google", "DELETE /api/account/sessions/:id",
  "POST /api/account/sessions/:id/ok", "DELETE /api/account/passkeys/:id", "POST /api/account/recovery-codes",
];

/** Rotas só da administração: a conta de treino recebe 403 em todas (e o Face ID recente é conferido em cada uma). */
export const ROTAS_SO_ADMIN: readonly string[] = [
  "GET /api/account/people", "POST /api/account/invites", "DELETE /api/account/invites/:id", "POST /api/account/invites/admin",
  "GET /api/account/fases", "POST /api/account/fases", "PATCH /api/account/fases/:id", "POST /api/account/people/:id/reset",
  "PUT /api/account/people/:id/espelho",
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

/** Conta → Perfil (PATCH /api/account/perfil): a conta de administração guarda só nome e sobrenome (o controlador em #privacidade);
 *  sexo, nascimento, altura e peso ficam na conta de treino. null = pode; texto = motivo do 400. */
export function perfilDoPapel(papel: Papel, b: Record<string, unknown>): string | null {
  if (papel !== "owner") return null;
  return Object.keys(b).some((k) => k !== "nome" && k !== "sobrenome") ? "a conta de administração guarda só nome e sobrenome" : null;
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
};
export const rotuloAcaoAdmin = (a: AcaoAdmin) => ROTULOS[a] ?? "Ação de administração";
