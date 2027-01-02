// #757 O nome de um registro que não foi salvo, na língua da pessoa: o tipo, o dia e a hora. Nunca o conteúdo (comida, nota, região da
// dor, nome do exame, peso): a lista pode ser vista por quem está ao lado. O único nome próprio é o do exercício. Puro.
import type { Q } from "../api/index.ts";

type Registro = Pick<Q, "method" | "path" | "body" | "falha">;
export type NomeDoExercicio = (id: string) => string | undefined;

const dm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const corpo = (q: Registro) => (q.body ?? {}) as { exerciseId?: unknown; setNo?: unknown };
const texto = (v: unknown) => (typeof v === "string" ? v : "");
const decodificar = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };

/** A série (número e exercício) de um envio de série, desfeita ou não; null = o registro não é uma série. */
export function serieDe(q: Registro, exercicio: NomeDoExercicio): { n?: number; nome?: string } | null {
  const [, ex, n] = /^\/api\/sessions\/[^/]+\/sets(?:\/([^/]+)\/(\d+))?$/.exec(q.path) ?? [];
  if (!/\/sets(\/|$)/.test(q.path) || !q.path.startsWith("/api/sessions/")) return null;
  const id = ex ? decodificar(ex) : texto(corpo(q).exerciseId);
  const numero = Number(n ?? corpo(q).setNo);
  return { n: Number.isInteger(numero) && numero > 0 ? numero : undefined, nome: id ? exercicio(id) : undefined };
}
const serie = (s: { n?: number; nome?: string }) => `Série${s.n ? ` ${s.n}` : ""}${s.nome ? ` de ${s.nome}` : ""}`;

const DATADOS: [RegExp, string][] = [[/^\/api\/checkin\/(\d{4}-\d\d-\d\d)$/, "Check-in de"], [/^\/api\/checkout\/(\d{4}-\d\d-\d\d)$/, "Fechamento de"]];
const NOMES: [RegExp, string][] = [
  [/\/agua$/, "Água"], [/^\/api\/sessions$/, "Início do treino"], [/\/finish$/, "Fim do treino"], [/\/skip(\/|$)/, "Exercício não feito"],
  [/^\/api\/(sessions|day-plan|plan-edits)/, "Mudança no treino"], [/^\/api\/cardio/, "Cardio"], [/^\/api\/meal-templates/, "Refeição salva"],
  [/^\/api\/(food|porcao)/, "Comida"], [/^\/api\/diario/, "Diário"], [/^\/api\/pains/, "Dor marcada"], [/^\/api\/measurements/, "Medida ou peso"],
  [/^\/api\/exames/, "Exame"], [/^\/api\/(inbox|chat|claude|conversas)/, "Mensagem do Chat"], [/^\/api\/gyms/, "Academia"],
  [/^\/api\/(profile|account|preferencias|home)/, "Perfil e preferências"],
];
export function nomeDoRegistro(q: Registro, exercicio: NomeDoExercicio): string {
  const s = serieDe(q, exercicio);
  if (s) return q.method === "DELETE" ? `Desfazer: ${serie(s).replace("S", "s")}` : serie(s);
  for (const [re, nome] of DATADOS) { const m = re.exec(q.path); if (m) return `${nome} ${dm(m[1]!)}`; }
  return NOMES.find(([re]) => re.test(q.path))?.[1] ?? "Registro";
}

/** "hoje 14:32" ou "12/03 14:32"; sem a hora do envio, nada. */
export function quandoFoi(em: number | undefined, agora = Date.now()): string {
  if (!em) return "";
  const d = new Date(em), dois = (n: number) => String(n).padStart(2, "0");
  const hora = `${dois(d.getHours())}:${dois(d.getMinutes())}`;
  return d.toDateString() === new Date(agora).toDateString() ? `hoje ${hora}` : `${dois(d.getDate())}/${dois(d.getMonth() + 1)} ${hora}`;
}

/** A recusa que o servidor deu sem gravar (lib/api, conferirSerie) já diz o porquê. */
const SEM_GRAVAR = /^Uma série não entrou: (.+)$/;
/** O aviso específico da série recusada. `motivo` é a frase da recusa; só a que explica o porquê é repetida. */
export function textoSerieRecusada(s: { n?: number; nome?: string }, motivo = ""): string {
  const porque = SEM_GRAVAR.exec(motivo)?.[1];
  return porque ? `${serie(s)} não entrou: ${porque}` : `${serie(s)} não entrou: o servidor não aceitou. Confira no Treino e registre de novo.`;
}
export function motivoDaFalha(q: Registro, exercicio: NomeDoExercicio): string {
  if (!q.falha) return "O envio falhou várias vezes. Toque em Tentar de novo.";
  const s = serieDe(q, exercicio);
  return s && q.method === "POST" ? textoSerieRecusada(s, q.falha) : q.falha;
}
