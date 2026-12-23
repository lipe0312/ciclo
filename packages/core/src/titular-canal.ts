// #621 Pedido do titular que chega pelo contato (docs/18 §3.4 e §6.3): quem perdeu o acesso também tem direito, sem que um e-mail
// falso apague ou prenda a conta de alguém. Regra pura; o Worker só chama (titular-canal.ts e conta-carencia.ts). Defesas:
// prova forte (só e-mail não vale), nunca menos de 48 h para a pessoa ver e desfazer, ela mesma desfaz com a passkey, e quem
// desfez não recebe outro pedido do contato por 30 dias (quem entra faz o pedido no app).
import { hojeCadastro } from "./cadastro.ts";
import { ROTAS_LIVRES_CARENCIA, executarEm } from "./titular.ts";

const DIA_MS = 86_400_000;

/** O que conta como prova forte. O tipo é a única coisa guardada: nunca documento, número ou texto. */
export const PROVAS_CANAL = ["segundo_canal", "procuracao"] as const;
export type ProvaCanal = (typeof PROVAS_CANAL)[number];
export const ROTULO_PROVA: Record<ProvaCanal, string> = {
  segundo_canal: "E-mail do cadastro e outro contato",
  procuracao: "Representante com procuração",
};

/** Apagar por categoria não entra: ela apaga na hora, sem carência e sem volta. */
export const TIPOS_CANAL = ["eliminar_conta", "bloquear_conta", "renovar_bloqueio"] as const;
export type TipoCanal = (typeof TIPOS_CANAL)[number];

/** Bloqueio a pedido: até 30 dias, renovável uma vez; depois cai sozinho. */
export const BLOQUEIO_MS = 30 * DIA_MS;
/** Depois que a pessoa desfaz (ou que um bloqueio acaba), o contato espera isto para abrir outro. */
export const ESPERA_CANAL_MS = 30 * DIA_MS;

export const CODIGO_BLOQUEIO = "conta_bloqueada";
/** Bloqueada a pedido: o mesmo da carência, mais liberar antes. Lista fechada: rota nova nasce barrada. */
export const ROTAS_LIVRES_BLOQUEIO: readonly string[] = [...ROTAS_LIVRES_CARENCIA, "POST /api/titular/bloqueio/liberar"];
const LIVRES_RE = ROTAS_LIVRES_BLOQUEIO.map((r) => new RegExp(`^${r.replace(/:\w+/g, "[^/]+")}$`));
export const livreEmBloqueio = (metodo: string, caminho: string) => LIVRES_RE.some((re) => re.test(`${metodo} ${caminho}`));

const diaMes = (ms: number) => hojeCadastro(ms).slice(5).split("-").reverse().join("/");
/** Texto do 423 (app e MCP). */
export const mensagemBloqueio = (ate: number) =>
  `Conta bloqueada a pedido até ${diaMes(ate)}: o uso fica pausado e nada é apagado. Abra o app para ver o aviso, exportar os dados, liberar antes ou sair.`;

/** Início (America/Sao_Paulo) de um dia AAAA-MM-DD que existe; null = não é uma data. */
function inicioDoDia(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T03:00:00Z`);
  return Number.isNaN(t) || hojeCadastro(t) !== v ? null : t;
}

/** Quando a conta sai: 7 dias do recebimento, nunca menos de 48 h de agora. O e-mail tem só o dia: vale o fim dele. */
export const executarPeloCanal = (recebidoEm: number, now: number) => executarEm(now, Math.min(recebidoEm + DIA_MS, now));

export interface PedidoCanal { tipo: TipoCanal; prova: ProvaCanal; recebidoEm: number }
type Lido<T> = { ok: true; valor: T } | { ok: false; erro: string };
const SEM_PROVA = "diga como a identidade foi conferida: só o e-mail não basta";
function ler(b: unknown, campos: readonly string[]): Record<string, unknown> | null {
  return b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).every((k) => campos.includes(k)) ? (b as Record<string, unknown>) : null;
}
const ehProva = (v: unknown): v is ProvaCanal => (PROVAS_CANAL as readonly unknown[]).includes(v);

/** POST /api/account/people/:id/pedido { tipo, prova, recebidoEm }. Qualquer outro campo é recusado: não há onde escrever sobre a
 *  pessoa nem anexar documento. */
export function validarPedidoCanal(b: unknown, now: number): Lido<PedidoCanal> {
  const o = ler(b, ["tipo", "prova", "recebidoEm"]);
  if (!o) return { ok: false, erro: "mande só o tipo do pedido, a prova e o dia em que ele chegou" };
  if (!(TIPOS_CANAL as readonly unknown[]).includes(o.tipo)) return { ok: false, erro: "pelo contato dá para apagar a conta, bloquear ou renovar o bloqueio" };
  if (!ehProva(o.prova)) return { ok: false, erro: SEM_PROVA };
  const recebidoEm = inicioDoDia(o.recebidoEm);
  if (recebidoEm == null) return { ok: false, erro: "informe o dia em que o pedido chegou" };
  if (recebidoEm > now) return { ok: false, erro: "o dia em que o pedido chegou não pode ser no futuro" };
  return { ok: true, valor: { tipo: o.tipo as TipoCanal, prova: o.prova, recebidoEm } };
}

/** POST /api/account/people/:id/pedido/desfazer { tipo, prova }: quem só entra com o Google não desfaz sozinho e pede pelo contato. */
export function validarDesfazerCanal(b: unknown): Lido<{ tipo: "eliminar_conta" | "bloquear_conta"; prova: ProvaCanal }> {
  const o = ler(b, ["tipo", "prova"]);
  if (!o || (o.tipo !== "eliminar_conta" && o.tipo !== "bloquear_conta")) return { ok: false, erro: "diga o que desfazer: a exclusão ou o bloqueio" };
  return ehProva(o.prova) ? { ok: true, valor: { tipo: o.tipo, prova: o.prova } } : { ok: false, erro: SEM_PROVA };
}

/** O alerta da administração (`pedidosAtrasados` e `pedidosAtrasadosDias`), sem dizer de quem. null = nada atrasado. */
export function textoPedidosAtrasados(n: number | null | undefined, dias: number | null | undefined): string | null {
  if (!n || n < 1) return null;
  const quanto = !dias || dias < 1 ? "há menos de 1 dia" : `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
  return n === 1 ? `1 pedido de exclusão atrasado ${quanto}.` : `${n} pedidos de exclusão atrasados, o mais antigo ${quanto}.`;
}
