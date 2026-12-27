// #740 Envio único (ADR-0026): a regra da fila do app e da chave de deduplicação do servidor. Pura: serve ao PWA e a uma casca nativa.

/** Cabeçalho com a chave da ação. Nasce no aparelho com o registro e é a mesma em todo reenvio dele. */
export const ENVIO_HEADER = "X-Ciclo-Envio";
/** Quanto o servidor lembra uma chave. Item que esperou mais do que isso só sai com a pessoa confirmando (o servidor já não o reconheceria). */
export const ENVIO_VALIDADE_MS = 30 * 86_400_000;
/** Falhas do servidor seguidas até o item parar de tentar sozinho (ele fica na fila: volta com a rede, com o app ou no toque). */
export const ENVIO_TENTATIVAS = 8;
export const ENVIO_TETO_MS = 5 * 60_000;

/** Rotas que criam ou somam: sem a chave, o reenvio duplicaria. As outras que a fila manda gravam por id, dia ou estado (já idempotentes). */
export const ROTAS_COM_CHAVE: readonly string[] = [
  "POST /api/food", "POST /api/checkout/:date/agua", "POST /api/cardio", "POST /api/pains", "POST /api/inbox", "POST /api/meal-templates",
  "POST /api/plan-edits", "POST /api/claude/memoria", "POST /api/media",
];

export const chaveEnvioValida = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9-]{16,64}$/.test(v);

/** SHA-256 em hexadecimal de um texto ou dos bytes de um arquivo. */
export async function resumoSha256(dado: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", typeof dado === "string" ? new TextEncoder().encode(dado) : dado);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** SHA-256 da chave + rota + corpo: reconhece "mesma chave, outro conteúdo" sem guardar o conteúdo. */
export const impressaoDoEnvio = (chave: string, rota: string, corpo: string) => resumoSha256(`${chave}\n${rota}\n${corpo}`);

/** feito = sai da fila; tentar = falha passageira, com recuo; esperar = nada foi gravado e depende da conta (entrar, aceitar, liberar);
 *  recusado = o servidor não vai aceitar: a pessoa precisa saber. */
export type DestinoEnvio = "feito" | "tentar" | "esperar" | "recusado";
const ESPERA_CONTA = ["conta_mudou", "aceite", "reauth"];
export function destinoDoEnvio(method: string, status: number, code?: string, path = ""): DestinoEnvio {
  if (status < 400) return "feito";
  if (status >= 500 || status === 408 || status === 425 || status === 429) return "tentar";
  if (status === 401 || status === 423 || ESPERA_CONTA.includes(code ?? "")) return "esperar";
  // proposta do Chat já resolvida: o servidor guarda o estado dela e a conversa o mostra; reenviar não acrescenta nada
  if (status === 409 && /^\/api\/chat\/propostas\/[^/]+\/aprovar$/.test(path)) return "feito";
  return method === "DELETE" && status === 404 ? "feito" : "recusado";
}

/** Espera antes da próxima tentativa: dobra a cada falha, até o teto. `sorteio` (0–1) espalha os aparelhos. */
export const recuoDoEnvio = (falhas: number, sorteio = Math.random()) =>
  Math.round(Math.min(2000 * 2 ** (Math.max(1, falhas) - 1), ENVIO_TETO_MS) * (0.5 + sorteio / 2));

/** Retry-After (segundos ou data HTTP) em ms; 0 = o servidor não pediu espera. */
export function retryAfterMs(v: string | null | undefined, agora = Date.now()): number {
  if (!v) return 0;
  const ms = /^\d+$/.test(v.trim()) ? Number(v) * 1000 : /^[A-Z][a-z]{2}, /.test(v) ? Date.parse(v) - agora : 0;
  return ms > 0 ? ms : 0;
}

export interface EscritaNaFila { method: string; path: string; body?: unknown; conta?: string | null }
const partes = (p: string) => p.split("?")[0]!.split("/").slice(2);
/** Quem mexe no mesmo registro com outro nome. */
const MESMO: Record<string, string> = { diario: "checkout", "plan-edits": "day-plan", account: "profile" };
/** Criações soltas (cada uma com a sua chave): a ordem entre elas não importa. */
const SOLTAS = ["food", "cardio", "inbox", "meal-templates", "claude"];
const exercicio = (i: EscritaNaFila, p: string[]) => p[2] === "sets" || p[2] === "skip" ? p[3] ?? (i.body as { exerciseId?: string } | null)?.exerciseId : undefined;

/** `item` só pode sair depois de `antes` (mais velho na fila)? Na dúvida, sim: a ordem se mantém. */
export function dependeDe(item: EscritaNaFila, antes: EscritaNaFila): boolean {
  if (item.conta && antes.conta && item.conta !== antes.conta) return false;
  const a = partes(item.path), b = partes(antes.path), ra = MESMO[a[0]!] ?? a[0]!, rb = MESMO[b[0]!] ?? b[0]!;
  if (ra !== rb) return false;
  if (ra === "sessions") {
    const x = exercicio(item, a), y = exercicio(antes, b);
    return !(x && y && x !== y);
  }
  if (a[0] !== b[0]) return true;
  if (SOLTAS.includes(ra) && item.method === "POST" && antes.method === "POST" && a.length === b.length) return false;
  return !(a[1] && b[1] && a[1] !== b[1] && a[0] !== "diario");
}

/** Prazo de um pedido (ms): rede morta não segura a fila nem a tela. */
export const prazoDoPedido = (path: string, arquivo: boolean) =>
  arquivo ? 300_000 : /^\/api\/(chat|inbox|week|dev|account\/chaves)\b/.test(path) ? 90_000 : 25_000;
