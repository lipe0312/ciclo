// Estado da semana planejada (#24). Servidor: /api/week (versões no D1). Demonstração: o mesmo core roda no navegador
// com dados fictícios e as versões ficam no localStorage. Hoje lê daqui o treino do dia e os dias que restam.
import * as C from "@ciclo/core";
import { S, adotarTreinoDeHoje, commit, monday, today } from "../../lib/store/index.ts";
import { SERVER, api, ehContaAdmin, HttpError } from "../../lib/api/index.ts";
import { avisarErro, toast } from "../../lib/aviso/index.tsx";
import { lsGet, lsSet } from "../../lib/util.ts";
import { aoTrocarDeConta, cacheConfiavel, podeGuardarCache } from "../../lib/store/dono.ts";
import { SEM_REDE, textoDoErro } from "../../lib/aviso/texto.ts";
// #82 a demonstração (planWeek, weekView… no navegador) só baixa no ?demo: fora do JS inicial do servidor
const carregarDemo = () => import("./demo.ts").then((m) => m.demo);

export interface Versao { version: number; source: string; createdAt: number }
export type Dia = C.WeekDay & { status: C.DayStatus };
export interface Semana extends Omit<C.WeekView, "days" | "estimulos" | "meta"> {
  meta?: C.MetaSemana; // #667 cache gravado antes da meta que cabe na rotina
  estimulos?: C.WeekView["estimulos"]; // cache gravado antes da faixa de volume por estímulo
  days: Dia[]; version: number; versions: Versao[];
  progression: { changes: C.VolumeChange[]; deload: { on: boolean; reason: string | null } };
}

const CACHE = `ciclo:v1:${SERVER ? "srv" : "demo"}:semana:${monday}`;
let semana: Semana | null = cacheConfiavel() ? lsGet<Semana | null>(CACHE, null) : null; // #739
aoTrocarDeConta(() => { semana = null; });
let vazio: string | null = null;
let falha: "offline" | "erro" | null = null;
let carregando: Promise<void> | null = null;
let pedidoSemana = 0;
/** #63 Texto do "sem semana" na interface (o servidor manda só o motivo). */
const VAZIO: Record<string, string> = {
  sem_perfil: "Complete o Perfil de treino: falta o básico (objetivo, dias e onde treina).",
};
export const getSemana = () => semana;
/** #667 A meta por músculo que TODA tela mostra (Hoje, Semana, Evolução, detalhes do treino): a que cabe na rotina. O alvo recomendado
 *  (`targets`) só orienta o gerador e as sugestões. Sem semana carregada: undefined (nenhuma meta, nunca um número que não cabe). */
export const metasDaSemana = (): Record<C.MuscleId, number> | undefined => semana?.meta?.series ?? semana?.targets;
export const getVazio = () => vazio;
export const getFalhaSemana = () => falha;
export const diaDe = (date: string) => semana?.days.find((d) => d.date === date) ?? null;

function set(s: Semana | null) {
  semana = s; if (s && podeGuardarCache(S.account?.id)) lsSet(CACHE, s);
  sincronizarHoje(); commit();
}

/** Carrega uma vez por abertura do app (Hoje e Semana chamam). */
export function garantirSemana(force = false): Promise<void> {
  if (carregando && !force) return carregando;
  const pedido = ++pedidoSemana;
  falha = null;
  vazio = null;
  carregando = (async () => {
    await Promise.resolve(); // o efeito da tela roda antes de a casca assinar o commit
    try {
      if (!SERVER) {
        const demo = await carregarDemo(); await demo.semear();
        if (pedido === pedidoSemana) set(demo.ver());
        return;
      }
      const r = await api<{ week: Semana | null; empty?: string }>("GET", `/api/week?date=${today}`);
      if (pedido !== pedidoSemana) return;
      vazio = r.week ? null : VAZIO[r.empty ?? ""] ?? VAZIO.sem_perfil;
      set(r.week);
    } catch (e) {
      if (pedido !== pedidoSemana || ehContaAdmin(e)) return; // #287 conta_admin vai para Pessoas
      falha = !SERVER || e instanceof HttpError ? "erro" : "offline";
      // #619 423 (conta em exclusão ou em revisão) tem tela própria e #633 401 vai para #entrar: sem toast por cima
      if (!/^(401|423)$/.test((e as any).status) && !semana && SERVER && !location.hash.startsWith("#semana")) {
        toast(falha === "offline" ? "Sem conexão. A semana aparece quando voltar o sinal." : "Não deu para carregar a semana.", "erro");
      }
      commit();
    }
  })();
  return carregando;
}

/** #430 Relê a semana SEM gravar nada (nem estado, nem cache, nem a versão do pedido): quem chama decide se adota com
 *  `adotarSemana`. O "Gerando" usa isto para o Cancelar descartar a leitura em curso. */
export async function lerSemana(): Promise<{ week: Semana | null } | { falha: "offline" | "erro" }> {
  try {
    if (!SERVER) { const demo = await carregarDemo(); await demo.semear(); return { week: demo.ver() }; }
    return { week: (await api<{ week: Semana | null }>("GET", `/api/week?date=${today}`)).week };
  } catch (e) { return { falha: !SERVER || e instanceof HttpError ? "erro" : "offline" }; }
}
/** Adota a semana lida por `lerSemana` (descarta um carregamento mais antigo ainda em voo). */
export function adotarSemana(s: Semana | null) { if (!s) return; pedidoSemana++; falha = null; vazio = null; set(s); }

async function rodar(f: () => Promise<{ week: Semana | null }>, ok: string) {
  try {
    const r = await f();
    if (r.week) { pedidoSemana++; falha = null; vazio = null; set(r.week); }
    toast(ok); return true;
  }
  catch (e) {
    const fallback = "Não deu para salvar a mudança na semana. Tente de novo.";
    avisarErro(e instanceof HttpError && e.status >= 500 ? fallback : textoDoErro(e, fallback));
    return false;
  }
}

/** Ação num dia: gerar (trocar geração), mover, trocar, folga, treino, extra, manter (sem compensatório) ou falta. */
export const acaoDia = (date: string, body: { action: string; opts?: C.DayOpts; to?: string; resposta?: string }, ok = "Semana reorganizada") =>
  rodar(() => (SERVER ? api("POST", `/api/week/day/${date}`, { ...body, today }) : carregarDemo().then((d) => d.acao(date, body))), ok);

/** #606 Dias com a geração em curso (modal "Gerando seu treino" aberto ou fechado com "Continuar usando o app"). As telas do dia o leem
 *  para mostrar "gerando" no lugar do botão; a semana nova só entra quando a geração termina de ser mostrada. */
const emGeracao = new Set<string>();
export const gerandoEm = (date: string) => emGeracao.has(date);

/** #108/#606 "Gerar treino" e "Gerar outro treino": abrem o modal com as 6 etapas reais. Todo o pedido vive no chunk do modal (./treino/gerando.tsx),
 *  que baixa na 1ª vez; aqui ficam só o que as telas leem na hora (`gerandoEm`) e a ponte para a semana. */
export const gerarTreino = (date: string): Promise<boolean> => comModal((m) => m.gerarTreinoDoDia(date));
export const gerarOutroTreino = (date: string, opts: C.DayOpts, depois?: () => void): Promise<boolean> => comModal((m) => m.gerarOutroTreino(date, opts, depois));
async function comModal(f: (m: typeof import("../treino/gerando.tsx")) => Promise<boolean>): Promise<boolean> {
  const m = await import("../treino/gerando.tsx").catch(() => null);
  if (!m) { avisarErro(SEM_REDE); return false; }
  return f(m);
}
/** Ponte usada pelo modal: a semana nova entra, e o dia sai (ou entra) de "gerando". */
export const pontes = {
  adotar: (week: unknown) => { if (week) { pedidoSemana++; falha = null; vazio = null; set(week as Semana); } },
  pendente: (date: string, on: boolean) => { if (on) emGeracao.add(date); else emGeracao.delete(date); commit(); },
  demo: carregarDemo,
};

/** #108/#121 O treino de um dia é sempre o da semana (fonte única). Dia sem treino não tem plano (nada é gerado ao abrir). */
export const planoDoDia = (d: Dia): C.DayPlan | null => C.treinoDoDia({ days: [d] }, d.date);

/** #113 "Treinei"/"não treinei" vale em qualquer dia até hoje, mesmo fora dos dias cadastrados (a semana se reorganiza). */
export const marcavel = (d: Dia) => d.date <= today && d.status !== "feito" && d.status !== "extra";
export const podeNaoTreinei = (d: Dia) => marcavel(d) && (d.status === "hoje" || d.status === "pendente");
export const marcar = (d: Dia, fui: boolean) => acaoDia(d.date, { action: "falta", resposta: fui ? "fui" : "nao_fui" }, fui ? "Marcado: treinei" : "Marcado: não treinei · semana reorganizada")
  .then((ok) => { if (ok) { if (fui) S.week.attendance[d.date] = "fui"; else S.week.attendance[d.date] = "nao_fui"; } return ok; });
/** #123 Marcou "Treinei" sem querer: trocar para Não volta o dia a pendente (o check-in vira não). Série registrada segura o dia. */
export const podeDesmarcar = (d: Dia) => d.date <= today && (d.status === "feito" || d.status === "extra") && S.week.attendance[d.date] === "fui";
export async function desmarcar(d: Dia) {
  const ok = await acaoDia(d.date, { action: "falta", resposta: "nao_fui" }, "Marcado: não treinei · o dia voltou a pendente");
  if (!ok) return false;
  delete S.week.attendance[d.date];
  const st = diaDe(d.date)?.status;
  if (st === "feito" || st === "extra") toast("Há séries registradas nesse dia: corrija ou cancele pelo treino");
  return true;
}

/** #113 Empurrar treino: prévia (o que anda e para onde) e aplicar. Hoje vira folga; feito não se move. */
export interface Empurrao { moves: { de: string; para: string | null; nome: string }[]; diff: C.DayDiff[] }
export async function previaEmpurrar(): Promise<Empurrao | null> {
  try { return SERVER ? await api<Empurrao>("POST", "/api/week/empurrar", { today }) : (await carregarDemo()).empurrar(false); }
  catch { return null; }
}
export const empurrar = () =>
  rodar(() => (SERVER ? api("POST", "/api/week/empurrar", { today, apply: true }) : carregarDemo().then((d) => d.empurrar(true))), "Treinos empurrados · hoje é folga");

export async function previaRegenerar(reset: boolean): Promise<C.DayDiff[] | null> {
  try { return SERVER ? (await api<{ diff: C.DayDiff[] }>("POST", "/api/week/regenerate", { date: today, reset })).diff : (await carregarDemo()).regenerar(reset, false).diff; }
  catch { return null; }
}
/** Regenerar substitui o treino dos dias que ainda não passaram (#121: não há "voltar versão"; voltar atrás é pedir à IA). */
export const regenerar = (reset: boolean) =>
  rodar(() => (SERVER ? api("POST", "/api/week/regenerate", { date: today, reset, apply: true }) : carregarDemo().then((d) => d.regenerar(reset, true))), "Semana regenerada");

/** Hoje: dias que restam vêm da semana; o treino de hoje é SEMPRE o da semana (#121 fonte única: o que a IA salvou, o
 *  gerado ou o editado). Mudou lá → o Começar abre o novo; no meio do treino nada troca. Dia livre: nada é gerado ao abrir. */
export function sincronizarHoje() {
  const s = semana; if (!s) return;
  const d = s.days.find((x) => x.date === today); if (!d) return;
  S.ui.daysLeft = Math.max(1, s.days.filter((x) => x.date >= today && (x.status === "hoje" || x.status === "planejado")).length);
  if (!adotarTreinoDeHoje(d.status === "hoje" ? C.treinoDoDia(s, today) : null)) return;
  if (d.gymId && S.gyms.some((g) => g.id === d.gymId)) S.ui.gymId = d.gymId;
  if (d.opts.minutes) S.ui.minutes = d.opts.minutes;
  if (d.opts.format) S.ui.format = d.opts.format;
}

