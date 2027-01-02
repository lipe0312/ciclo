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

// ---- #772/#646 a hora que vale para uma escrita ----
// Uma regra só decide a ordem entre duas mudanças (#772), quem vence entre dois aparelhos (#630) e se a escrita é de antes de a pessoa
// apagar a categoria (#646): vale a hora em que a escrita foi FEITA, no relógio do servidor. O app descobre a diferença entre os dois
// relógios pelas respostas e carimba o item quando ele nasce; a demora da rede não entra na conta.
/** Cabeçalho da escrita: `<hora>.<espera>` em ms. `hora`: quando foi feita, no relógio do servidor. `espera`: há quanto tempo. */
export const FEITA_HEADER = "X-Ciclo-Feita";
/** Cabeçalho da resposta: a hora do servidor. */
export const AGORA_HEADER = "X-Ciclo-Agora";
/** Cabeçalho da resposta: categorias apagadas que a escrita trazia e que não foram gravadas. */
export const APAGADO_HEADER = "X-Ciclo-Apagado";
export interface Feita { hora?: number; espera?: number }
const inteiro = (n: number | undefined) => (n === undefined ? "" : String(Math.max(0, Math.floor(n))));
export const escreverFeita = (f: Feita) => `${inteiro(f.hora)}.${inteiro(f.espera)}`;
/** null = sem a informação (app antigo) ou valor estranho. */
export function lerFeita(v: string | null | undefined): Feita | null {
  const m = /^(\d{0,15})\.(\d{0,15})$/.exec(v ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  return { ...(m[1] ? { hora: Number(m[1]) } : {}), ...(m[2] ? { espera: Number(m[2]) } : {}) };
}
/** Quando a escrita foi feita, no relógio do servidor. Com o relógio do aparelho sempre errado do mesmo jeito, as duas contas dão a hora
 *  certa. Se ele mudou no meio, elas discordam e vale a mais antiga: na dúvida, a escrita nunca passa por mais nova do que é. */
export const horaDaEscrita = (f: Feita | null, agora: number): number => (f ? Math.min(agora, f.hora ?? agora, agora - (f.espera ?? 0)) : agora);
/** Entre dois instantes, o relógio do aparelho (`parede`) andou mais (1) ou menos (-1) que o contador que só anda para a frente
 *  (`decorrido`; ele para quando o celular dorme)? 1 = adiantaram o relógio ou o aparelho dormiu; -1 = atrasaram; 0 = andaram juntos. */
export const relogioPulou = (parede: number, decorrido: number): -1 | 0 | 1 => (Math.abs(parede - decorrido) <= 100 ? 0 : parede > decorrido ? 1 : -1);
/** Hora do servidor menos a do aparelho. A resposta chega sempre depois de o servidor dizer a hora: a amostra fica até `ida` ms (a duração
 *  do pedido) abaixo da diferença real, nunca acima. Vale o que já se sabia se couber nessa margem; fora dela, a amostra. */
export function acertarDesvio(atual: number | null, servidor: number, aparelho: number, ida: number): number {
  const amostra = Math.floor(servidor - aparelho);
  return atual !== null && atual >= amostra && atual <= amostra + ida ? atual : amostra;
}
