// #621 Pedido do titular que chega pelo contato (docs/18 §3.4 e §6.3): quem perdeu o acesso também tem direito, sem que um e-mail
// falso apague ou prenda a conta de alguém. Regra pura; o Worker só chama (titular-canal.ts e conta-carencia.ts). Defesas:
// prova forte (só e-mail não vale) e o e-mail do cadastro digitado (a conta certa), nunca menos de 48 h para a pessoa ver e
// desfazer, ela mesma desfaz, a data nunca encurta, e o que foi desfeito espera 30 dias para se repetir, com qualquer prova.
import { emailValido, faceIdRecente, hojeCadastro } from "./cadastro.ts";
import type { ReauthVia } from "./papeis.ts";
import { dataHoraRevisao } from "./revisao-conta.ts";
import { CARENCIA_MINIMA_CANAL_MS, DIAS_TIME_TRAVEL, ROTAS_LIVRES_CARENCIA, executarEm, soDia } from "./titular.ts";

const DIA_MS = 86_400_000;

/** O que conta como prova forte. O tipo é a única coisa guardada: nunca documento, número ou texto. */
export const PROVAS_CANAL = ["segundo_canal", "procuracao", "representante_legal"] as const;
export type ProvaCanal = (typeof PROVAS_CANAL)[number];
export const ROTULO_PROVA: Record<ProvaCanal, string> = {
  segundo_canal: "E-mail do cadastro e outro contato",
  procuracao: "Representante com procuração",
  representante_legal: "Representante legal: curatela, herdeiro ou inventariante",
};

/** Apagar por categoria não entra: ela apaga na hora, sem carência e sem volta. */
export const TIPOS_CANAL = ["eliminar_conta", "bloquear_conta", "renovar_bloqueio"] as const;
export type TipoCanal = (typeof TIPOS_CANAL)[number];
/** O que o pedido faz com a conta. A espera e o "respondi" são de cada um: um não prende nem dispensa o outro. */
export type AssuntoCanal = "exclusao" | "bloqueio";
export const assuntoDoTipo = (t: TipoCanal): AssuntoCanal => (t === "eliminar_conta" ? "exclusao" : "bloqueio");

/** Bloqueio a pedido: até 30 dias, renovável uma vez; depois cai sozinho. */
export const BLOQUEIO_MS = 30 * DIA_MS;
/** Desfeito pela pessoa (ou pela rotina que terminou o desfazer dela), ou bloqueio que acabou pela data: o mesmo assunto espera isto
 *  para abrir de novo, com qualquer prova. O que a administração desfez não gera espera: um engano dela não prende o representante. */
export const ESPERA_CANAL_MS = 30 * DIA_MS;
/** Do recebimento até a conta sair: o prazo dado ao titular (docs/18 §3.4). */
export const PRAZO_TITULAR_MS = 15 * DIA_MS;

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

/** Quando a conta sai: 7 dias do recebimento, nunca menos de 48 h de agora. O e-mail tem só o dia: vale o fim dele. `naoAntes` =
 *  a data de uma exclusão que foi desfeita: abrir outra pelo contato não a adianta. */
export const executarPeloCanal = (recebidoEm: number, now: number, naoAntes: number | null = null) =>
  Math.max(executarEm(now, Math.min(recebidoEm + DIA_MS, now)), naoAntes ?? 0);
/** Os 15 dias contam do fim do dia em que o pedido chegou até sair a última cópia (Time Travel), com 1 h da rotina. Passou: a
 *  administração vê antes de confirmar e explica o atraso na resposta. */
export const passaDoPrazo = (recebidoEm: number, executa: number) =>
  executa + 3600e3 + DIAS_TIME_TRAVEL * DIA_MS - (recebidoEm + DIA_MS) > PRAZO_TITULAR_MS;
/** As 48 h contam da resposta à pessoa ("Já respondi"), não da abertura: sem ela não há data nem execução. A marcada não encurta. */
export const executarRespondido = (marcada: number, respondidoEm: number) => Math.max(marcada, respondidoEm + CARENCIA_MINIMA_CANAL_MS);

/** O dia em que o pedido chegou faz sentido? null = sim. `criadaEm` = quando a conta nasceu. */
export function recusaRecebido(recebidoEm: number, now: number, criadaEm = 0): string | null {
  if (recebidoEm > now) return "o dia em que o pedido chegou não pode ser no futuro";
  if (soDia(now) - recebidoEm > PRAZO_TITULAR_MS) return "o pedido tem mais de 15 dias: confirme com a pessoa se ele ainda vale, use o dia da nova resposta dela e, ao responder, explique o atraso do primeiro pedido";
  return recebidoEm < soDia(criadaEm) ? "o dia em que o pedido chegou é anterior à criação desta conta: confira a conta e a data" : null;
}

/** Até quando este assunto espera. `desfeitoEm` = quando a pessoa desfez pela última vez, ou o bloqueio acabou; null = não espera. */
export const esperaAte = (desfeitoEm: number | null, now: number) => (desfeitoEm != null && desfeitoEm + ESPERA_CANAL_MS > now ? desfeitoEm + ESPERA_CANAL_MS : null);
export const mensagemEspera = (a: AssuntoCanal, ate: number) => (a === "exclusao"
  ? `A pessoa desfez uma exclusão desta conta: outra pelo contato só a partir de ${dataHoraRevisao(ate)}. Sem acesso? Use Resetar acesso: a pessoa entra e pede no app.`
  : `Esta conta já teve um bloqueio, que acabou: outro só a partir de ${dataHoraRevisao(ate)}. Sem acesso? Use Resetar acesso.`);

/** Entrar de novo com o Google, há pouco, desfaz o que chegou pelo CONTATO, também em conta com passkey (quem a perdeu ficaria
 *  barrado). Vale a hora em que a sessão nasceu da volta do Google: ele nem sempre diz quando a pessoa se autenticou (`auth_time`).
 *  Nunca o que a própria pessoa confirmou no app: esse segue com a passkey ou o código. */
export const googleDesfaz = (s: { loginVia?: ReauthVia | null; sessaoEm?: number | null }, origem: "app" | "canal", now: number) =>
  origem === "canal" && s.loginVia === "google" && faceIdRecente(s.sessaoEm, now);

export interface PedidoCanal { tipo: TipoCanal; prova: ProvaCanal; email: string; recebidoEm: number | null }
type Lido<T> = { ok: true; valor: T } | { ok: false; erro: string };
const SEM_EMAIL = "digite o e-mail do cadastro da pessoa";
const SEM_PROVA = "diga como a identidade foi conferida: só o e-mail não basta";
function ler(b: unknown, campos: readonly string[]): Record<string, unknown> | null {
  return b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).every((k) => campos.includes(k)) ? (b as Record<string, unknown>) : null;
}
const ehProva = (v: unknown): v is ProvaCanal => (PROVAS_CANAL as readonly unknown[]).includes(v);

/** AAAA-MM-DD do recebimento, já conferido. */
export function lerRecebido(v: unknown, now: number, criadaEm = 0): Lido<number> {
  const recebidoEm = inicioDoDia(v), erro = recebidoEm == null ? "informe o dia em que o pedido chegou" : recusaRecebido(recebidoEm, now, criadaEm);
  return erro ? { ok: false, erro } : { ok: true, valor: recebidoEm! };
}

/** POST /api/account/people/:id/pedido { tipo, prova, email, recebidoEm }. `email` só confere a conta escolhida (não é prova nem
 *  é guardado). `recebidoEm` só na exclusão, que conta o prazo dele. Outro campo é recusado: não há onde escrever sobre a pessoa. */
export function validarPedidoCanal(b: unknown, now: number): Lido<PedidoCanal> {
  const o = ler(b, ["tipo", "prova", "email", "recebidoEm"]);
  if (!o) return { ok: false, erro: "mande só o tipo do pedido, a prova, o e-mail do cadastro e o dia em que ele chegou" };
  if (!(TIPOS_CANAL as readonly unknown[]).includes(o.tipo)) return { ok: false, erro: "pelo contato dá para apagar a conta, bloquear ou renovar o bloqueio" };
  if (!ehProva(o.prova)) return { ok: false, erro: SEM_PROVA };
  const tipo = o.tipo as TipoCanal, email = emailValido(o.email);
  if (!email) return { ok: false, erro: SEM_EMAIL };
  if (tipo !== "eliminar_conta") return o.recebidoEm === undefined ? { ok: true, valor: { tipo, prova: o.prova, email, recebidoEm: null } } : { ok: false, erro: "no bloqueio o dia em que o pedido chegou não é guardado: não mande" };
  const dia = lerRecebido(o.recebidoEm, now);
  return dia.ok ? { ok: true, valor: { tipo, prova: o.prova, email, recebidoEm: dia.valor } } : dia;
}

/** POST /api/account/people/:id/pedido/desfazer { tipo, prova, email }: para quem não consegue entrar e desfazer sozinho. */
export function validarDesfazerCanal(b: unknown): Lido<{ tipo: "eliminar_conta" | "bloquear_conta"; prova: ProvaCanal; email: string }> {
  const o = ler(b, ["tipo", "prova", "email"]);
  if (!o || (o.tipo !== "eliminar_conta" && o.tipo !== "bloquear_conta")) return { ok: false, erro: "diga o que desfazer: a exclusão ou o bloqueio" };
  if (!ehProva(o.prova)) return { ok: false, erro: SEM_PROVA };
  const email = emailValido(o.email);
  return email ? { ok: true, valor: { tipo: o.tipo, prova: o.prova, email } } : { ok: false, erro: SEM_EMAIL };
}

/** POST /api/account/people/:id/pedido/conferir { email }: só depois de conferir a conta a administração vê o que há nela. */
export function validarConferir(b: unknown): Lido<string> {
  const email = emailValido(ler(b, ["email"])?.email);
  return email ? { ok: true, valor: email } : { ok: false, erro: SEM_EMAIL };
}

/** POST /api/account/people/:id/pedido/respondido { assunto }: a administração respondeu ao e-mail do cadastro. */
export function validarRespondido(b: unknown): Lido<AssuntoCanal> {
  const a = ler(b, ["assunto"])?.assunto;
  return a === "exclusao" || a === "bloqueio" ? { ok: true, valor: a } : { ok: false, erro: "diga o que foi respondido: a exclusão ou o bloqueio" };
}

/** `ate`: no bloqueio, quando ele acaba; na exclusão, a data antes da qual a conta não sai (a certa nasce com o "Já respondi"). */
export interface ParaResponder { assunto: AssuntoCanal; prova: ProvaCanal; ate: number; codigo?: string; recebidoEm?: number }
/** O texto pronto para o e-mail do CADASTRO: vai para a pessoa mesmo quando outra pediu por ela (é assim que ela fica sabendo).
 *  `site` = a origem do app. Só data, código e como desfazer: nada sobre a pessoa nem o documento conferido. */
export function respostaDoPedido(r: ParaResponder, site: string): string {
  const apaga = r.assunto === "exclusao", dia = (ms: number) => hojeCadastro(ms).split("-").reverse().join("/");
  const quem = r.prova === "segundo_canal" ? "" : ` Quem pediu foi ${r.prova === "procuracao" ? "um representante com procuração" : "um representante legal"}.`;
  return [
    "Olá!",
    `Recebemos${r.recebidoEm ? `, em ${dia(r.recebidoEm)},` : ""} um pedido para ${apaga ? "apagar" : "bloquear"} a sua conta no Myko Health.${quem}`,
    apaga ? `A conta e todos os dados serão apagados, sem volta, 48 horas ou mais depois desta resposta, e nunca antes de ${dataHoraRevisao(r.ate)} (horário de Brasília). A data certa aparece ao entrar. Até lá o uso fica pausado, e dá para entrar, baixar os dados e desfazer.`
      : `A conta fica bloqueada até ${dataHoraRevisao(r.ate)} (horário de Brasília) e volta sozinha. Nada é apagado, e dá para entrar, baixar os dados e liberar antes.`,
    ...(apaga && r.recebidoEm && passaDoPrazo(r.recebidoEm, r.ate) ? ["Passamos do prazo de 15 dias para concluir este pedido. O motivo foi: [explique o atraso]."] : []),
    ...(r.codigo ? [`Código do pedido: ${r.codigo}\nCom ele você acompanha o andamento sem entrar: ${site}/#pedido`] : []),
    `Não foi você, ou mudou de ideia? Entre em ${site} e toque em "${apaga ? "Desfazer a exclusão" : "Liberar minha conta"}". Vale o Face ID (passkey) ou um código de recuperação. Se a conta tem o Google, também dá para entrar de novo com ele e ${apaga ? "desfazer" : "liberar"} em até 5 minutos.`,
    "Se não conseguir entrar, responda a este e-mail.",
  ].join("\n\n");
}

/** O alerta da administração (`pedidosAtrasados` e `pedidosAtrasadosDias`), sem dizer de quem. null = nada atrasado. */
export function textoPedidosAtrasados(n: number | null | undefined, dias: number | null | undefined): string | null {
  if (!n || n < 1) return null;
  const quanto = !dias || dias < 1 ? "há menos de 1 dia" : `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
  return n === 1 ? `1 pedido de exclusão atrasado ${quanto}.` : `${n} pedidos de exclusão atrasados, o mais antigo ${quanto}.`;
}
