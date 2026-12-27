// #741 Autenticação interrompida (sair para copiar um código, página recarregada pelo sistema, sessão vencida): regras puras de para
// onde a pessoa volta depois de entrar e do pouco que o aparelho guarda do passo. Segredo (código, convite, token, desafio) nunca entra.
import { EQUIPMENT_BY_ID, MUSCLE_IDS } from "./catalog.ts";
import { normalizeCode, INVITE_LEN } from "./conta.ts";
import { PERIODOS_EVO } from "./evolucao.ts";
import { TELAS } from "./navegacao.ts";
import { sha256Hex } from "./sha256.ts";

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

const um = (lista: readonly string[]) => (v: string) => lista.includes(v);
const data = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v);
/** Parâmetros de lista fechada que podem sair deste aparelho ou abrir na conta de outra pessoa. O resto (`texto` do Chat, `q` da busca) é texto livre. */
const FECHADOS: Record<string, (v: string) => boolean> = {
  m: um(MUSCLE_IDS), eq: (v) => Object.hasOwn(EQUIPMENT_BY_ID, v), t: um(["forca", "cardio"]), p: um(PERIODOS_EVO), de: data, ate: data, j: um(["4", "12"]),
};
const ID = /^[\w-]{1,80}$/;
/** Telas cujo id nasce do que a pessoa digitou (o do lugar é o nome dele, `placeIdFor`): só a tela. Os outros ids são do catálogo, sorteados, data ou passo. */
const ID_DIGITADO = new Set(["academias"]);

/** #741 O destino sem nada que a pessoa escreveu: tela, ids e parâmetros de lista fechada. É o único que vai ao servidor, que fica guardado
 *  e que vale quando quem entra é outra conta. */
export function destinoSemTexto(volta: unknown): string {
  const [caminho, consulta = ""] = destinoInterno(volta).split("?");
  const partes = caminho.slice(1).split("/").filter(Boolean);
  if (ID_DIGITADO.has(partes[0]) || !partes.slice(1).every((p) => ID.test(p))) return `#${partes[0]}`;
  const q = [...new URLSearchParams(consulta)].filter(([k, v]) => Object.hasOwn(FECHADOS, k) && FECHADOS[k](v)).map(([k, v]) => `${k}=${v}`).join("&");
  return `#${partes.join("/")}${q ? `?${q}` : ""}`;
}

/** Depois deste tempo sem mexer, o passo guardado não vale mais. */
export const PASSO_VALIDADE_MS = 30 * 60_000;
const PASSOS = ["convite", "recuperar", "dono", "criada", "google"] as const;
/** convite/recuperar/dono: a tela aberta. criada: a conta já existe e os códigos de recuperação estavam na tela. google: foi ao Google entrar. */
export type PassoEntrar = typeof PASSOS[number];
const ETAPAS = ["inicio", "conta", "aceite"] as const;
/** `chave` diz de qual convite é o rascunho; `etapa` só vai até o aceite, que recomeça (caixa de consentimento nunca volta marcada). */
export interface CadastroGuardado { chave: string; etapa: typeof ETAPAS[number]; email: string; nome: string; sobrenome: string }
/** `volta` só no passo google: o destino, se o retorno vier sem ele (o pedido no servidor vale 10 min). */
export interface PassoGuardado { passo: PassoEntrar; em: number; cad?: CadastroGuardado; volta?: string }

/** De qual convite é o rascunho: SHA-256 do código, com prefixo próprio (não é o hash que o servidor guarda e não serve para entrar).
 *  O código tem 80 bits aleatórios: não dá para achá-lo por tentativa a partir do resumo, e dois convites não coincidem. */
export const chaveDoConvite = (codigo: string) => sha256Hex(`rascunho-do-cadastro:${normalizeCode(codigo, INVITE_LEN) ?? codigo}`);

/** Campo por campo, de propósito: o que não está nesta lista não chega ao aparelho. */
const soPermitido = (c: CadastroGuardado): CadastroGuardado => ({ chave: c.chave, etapa: c.etapa, email: c.email, nome: c.nome, sobrenome: c.sobrenome });

export const montarPasso = (passo: PassoEntrar, agora: number, o: { cad?: CadastroGuardado; volta?: string } = {}): string =>
  JSON.stringify({ passo, em: agora, ...(o.cad ? { cad: soPermitido(o.cad) } : {}), ...(passo === "google" ? { volta: destinoSemTexto(o.volta) } : {}) });

/** Lê o que estava guardado; vencido, do futuro ou fora do formato = null. */
export function lerPasso(bruto: string | null, agora: number): PassoGuardado | null {
  let o: Partial<PassoGuardado> | null;
  try { o = JSON.parse(bruto ?? "null"); } catch { return null; }
  if (!o || !PASSOS.includes(o.passo!) || typeof o.em !== "number" || !(agora >= o.em && agora - o.em < PASSO_VALIDADE_MS)) return null;
  const c = o.cad;
  const ok = !!c && ETAPAS.includes(c.etapa) && [c.chave, c.email, c.nome, c.sobrenome].every((v) => typeof v === "string" && v.length <= 300);
  return { passo: o.passo!, em: o.em, ...(ok ? { cad: soPermitido(c) } : {}), ...(o.passo === "google" ? { volta: destinoSemTexto(o.volta) } : {}) };
}
