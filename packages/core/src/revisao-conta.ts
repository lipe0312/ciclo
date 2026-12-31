// #565 Conta em revisão: alguém declarou idade abaixo de IDADE_MINIMA nesta conta (Primeiros passos, Perfil, MCP ou outro caminho
// do servidor). Guarda-se SÓ um booleano (user.em_revisao): a idade informada não é gravada, registrada em log nem devolvida.
// Enquanto marcada, o servidor barra o uso; a administração libera ou mantém. Regras puras aqui; o Worker só aplica.
import { IDADE_MINIMA } from "./perfil.ts";
import { hojeCadastro, recusaNascimento } from "./cadastro.ts";

export const CODIGO_REVISAO = "conta_revisao";
/** Texto do 423 (app, MCP): sem idade nem dado da conta. */
export const MSG_REVISAO = "Conta em revisão: o uso está pausado. Abra o app para ver o motivo, exportar ou apagar os seus dados.";

/** O ÚNICO caminho de /api que uma conta em revisão usa: ver a conta (e o aviso), exportar, apagar (a rota antiga e o pedido do
 *  titular, só de ELIMINAÇÃO DA CONTA: a de categoria é recusada na rota), sair de todos os aparelhos e ver ou retirar os
 *  consentimentos (aceitar continua barrado). Lista fechada: rota nova nasce barrada. Entrar, Face ID de novo e sair ficam em /auth. */
export const ROTAS_LIVRES_REVISAO: readonly string[] = ["GET /api/account", "GET /api/account/export", "DELETE /api/account", "POST /api/account/logout-all",
  "GET /api/account/consents", "POST /api/account/consent/revogar", "GET /api/titular/pedidos", "POST /api/titular/pedidos",
  "POST /api/titular/pedidos/:id/confirmar", "POST /api/titular/pedidos/:id/desfazer"];
const LIVRES_RE = ROTAS_LIVRES_REVISAO.map((r) => new RegExp(`^${r.replace(/:\w+/g, "[^/]+")}$`));
export const livreEmRevisao = (metodo: string, caminho: string) => LIVRES_RE.some((re) => re.test(`${metodo} ${caminho}`));

/** Idade informada abaixo do mínimo. Aceita número ou só dígitos (a IA às vezes manda texto); zero, vazio e lixo não contam. */
export function idadeDeMenor(v: unknown): boolean {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,2}$/.test(v) ? Number(v) : NaN;
  return n > 0 && n < IDADE_MINIMA;
}

/** Nascimento (AAAA-MM-DD, data que existe, até `hoje`) de quem ainda não tem o mínimo. */
export function nascimentoDeMenor(v: unknown, hoje: string): boolean {
  if (recusaNascimento(v, hoje) !== "menor") return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Patch ou perfil inteiro que chega ao servidor declara menor de idade? `confirmado` = a pessoa respondeu "Sim" na tela: vale
 *  sempre. Sem ele, o mesmo valor que já está salvo não é declaração nova: o app reenvia o perfil inteiro, e conta antiga com
 *  idade de menor é marcada pela migration 0344 (#344), não aqui; quem chama também não grava esse valor. */
export function declaraMenorPerfil(patch: unknown, atual: unknown, confirmado = false): boolean {
  const p = obj(patch);
  return !!p && idadeDeMenor(p.age) && (confirmado || Number(p.age) !== Number(obj(atual)?.age));
}

/** Conta → Perfil (nascimento), com a mesma regra. */
export function declaraMenorConta(corpo: unknown, salvo: string | null | undefined, hoje: string, confirmado = false): boolean {
  const c = obj(corpo);
  return !!c && nascimentoDeMenor(c.nascimento, hoje) && (confirmado || c.nascimento !== salvo);
}

/** Prazo da administração para decidir, contado da abertura da revisão. Nada é apagado sozinho quando ele passa. */
export const PRAZO_REVISAO_DIAS = 7;
export const prazoRevisao = (desde: number) => desde + PRAZO_REVISAO_DIAS * 86_400_000;
/** DD/MM no dia de São Paulo. */
export const dataCurtaRevisao = (ms: number) => hojeCadastro(ms).slice(5).split("-").reverse().join("/");
/** DD/MM às HH:MM (São Paulo), com o minuto arredondado para cima: na hora mostrada já vale. */
export const dataHoraRevisao = (ms: number) => {
  const t = Math.ceil(ms / 60_000) * 60_000;
  return `${dataCurtaRevisao(t)} às ${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t)}`;
};

/** DELETE /api/account/people/:id/revisao { confirm: "APAGAR", semCopiaPendente: true }. A administração só apaga depois do prazo,
 *  contado da abertura mais recente (`desde`; sem registro, nunca), e confirmando que não há cópia dos dados pedida e não entregue.
 *  A própria pessoa apaga quando quiser. null = pode. */
export function recusaApagarRevisao(corpo: unknown, desde: number | null, agora: number): { status: 400 | 409; erro: string } | null {
  const b = obj(corpo);
  if (b?.confirm !== "APAGAR") return { status: 400, erro: 'confirme com {"confirm":"APAGAR"}' };
  if (!desde) return { status: 409, erro: "sem registro de abertura desta revisão: a administração não apaga esta conta" };
  const de = prazoRevisao(desde);
  if (agora < de) return { status: 409, erro: `a administração só pode apagar esta conta a partir de ${dataHoraRevisao(de)}` };
  return b.semCopiaPendente === true ? null : { status: 400, erro: "confirme que não há cópia dos dados pedida e não entregue" };
}

/** A faixa do topo de Pessoas; vale o prazo mais próximo. null = nenhuma conta em revisão. */
export function textoFaixaRevisao(pessoas: readonly { emRevisao: boolean; revisaoAte?: number | null }[]): string | null {
  const marcadas = pessoas.filter((p) => p.emRevisao);
  if (!marcadas.length) return null;
  const prazos = marcadas.flatMap((p) => (p.revisaoAte ? [p.revisaoAte] : []));
  const n = `${marcadas.length} ${marcadas.length === 1 ? "conta" : "contas"} em revisão`;
  return prazos.length ? `${n}, decidir até ${dataCurtaRevisao(Math.min(...prazos))}` : n;
}

export type DecisaoRevisao = "liberar" | "manter";
/** PUT /api/account/people/:id/revisao { decisao }. */
export function validarDecisaoRevisao(b: unknown): { ok: true; valor: DecisaoRevisao } | { ok: false; erro: string } {
  const d = obj(b)?.decisao;
  return d === "liberar" || d === "manter" ? { ok: true, valor: d } : { ok: false, erro: "decisao deve ser liberar ou manter" };
}
