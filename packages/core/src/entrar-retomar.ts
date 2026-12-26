// #741 Autenticação interrompida (sair para copiar um código, página recarregada pelo sistema, sessão vencida): regras puras de para
// onde a pessoa volta depois de entrar e do pouco que o aparelho guarda do passo. Segredo (código, convite, token, desafio) nunca entra.
import { TELAS } from "./navegacao.ts";

const DESTINOS = new Set([...TELAS, "claude", "personalizar"].filter((t) => t !== "entrar"));
// #tela, /partes e ?consulta: só ASCII visível, sem aspas, < >, crase, barra invertida nem um segundo #
const ROTA = /^#([a-z-]+)(?:[/?][!$-;=?-[\]^_a-z{|}~]*)?$/;
const MAX_ROTA = 1024;

/** O `volta` de #entrar (e o do retorno do Google): só rota de uma tela do app. Endereço de fora, script, #entrar de novo e lixo → #hoje. */
export function destinoInterno(volta: unknown): string {
  if (typeof volta !== "string" || volta.length > MAX_ROTA) return "#hoje";
  const m = ROTA.exec(volta);
  return m && DESTINOS.has(m[1]) ? volta : "#hoje";
}

/** Depois deste tempo sem mexer, o passo guardado não vale mais. */
export const PASSO_VALIDADE_MS = 30 * 60_000;
const PASSOS = ["convite", "recuperar", "dono", "criada"] as const;
/** convite/recuperar/dono: a tela aberta. criada: a conta já existe e os códigos de recuperação estavam na tela. */
export type PassoEntrar = typeof PASSOS[number];
const ETAPAS = ["inicio", "conta", "aceite"] as const;
/** `chave` diz de qual convite é o rascunho; `etapa` só vai até o aceite, que recomeça (caixa de consentimento nunca volta marcada). */
export interface CadastroGuardado { chave: string; etapa: typeof ETAPAS[number]; email: string; nome: string; sobrenome: string }
export interface PassoGuardado { passo: PassoEntrar; em: number; cad?: CadastroGuardado }

/** De qual convite é o rascunho, com o que o servidor já mostra na prévia: nunca o código nem um resumo dele. */
export const chaveDoConvite = (p: { expiresAt: number; emailMascarado: string | null }) => `${p.expiresAt}|${p.emailMascarado ?? ""}`;

/** Campo por campo, de propósito: o que não está nesta lista não chega ao aparelho. */
const soPermitido = (c: CadastroGuardado): CadastroGuardado => ({ chave: c.chave, etapa: c.etapa, email: c.email, nome: c.nome, sobrenome: c.sobrenome });

export const montarPasso = (passo: PassoEntrar, agora: number, cad?: CadastroGuardado): string =>
  JSON.stringify({ passo, em: agora, ...(cad ? { cad: soPermitido(cad) } : {}) });

/** Lê o que estava guardado; vencido, do futuro ou fora do formato = null. */
export function lerPasso(bruto: string | null, agora: number): PassoGuardado | null {
  let o: Partial<PassoGuardado> | null;
  try { o = JSON.parse(bruto ?? "null"); } catch { return null; }
  if (!o || !PASSOS.includes(o.passo!) || typeof o.em !== "number" || !(agora >= o.em && agora - o.em < PASSO_VALIDADE_MS)) return null;
  const c = o.cad;
  const ok = !!c && ETAPAS.includes(c.etapa) && [c.chave, c.email, c.nome, c.sobrenome].every((v) => typeof v === "string" && v.length <= 300);
  return { passo: o.passo!, em: o.em, ...(ok ? { cad: soPermitido(c) } : {}) };
}
