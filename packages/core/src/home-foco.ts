// #607 Anel "Foco da semana" da Hoje (séries dos músculos prioritários ÷ meta semanal deles) e a média das semanas anteriores
// (a semana nova, sem registro, mostra o que a pessoa costuma fazer em vez de zero). Puro: o app só desenha.
import { mondayOf } from "./checkin.ts";
import type { HomeRaw, HomeSeries } from "./home.ts";

const DAY = 864e5;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);
const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
type PorMusculo = Readonly<Record<string, number>>;

export interface FocoSemana {
  /** 0 a 100; null na "semana passada" (a meta daquela semana não existe: só a contagem) */ pct: number | null; feitas: number; meta: number | null;
  /** `semana`: a semana em andamento · `passada`: segunda-feira sem nenhuma série, mostra a semana anterior (rotulada) */
  fonte: "semana" | "passada"; escopo: "prioritarios" | "todos";
  /** texto do centro do anel, sob o número */ legenda: string;
  /** comparação curta com a semana passada: `delta` (séries a mais ou a menos até o mesmo dia da semana) ou null quando o dado por dia não existe
   *  (aí o texto só diz quanto foi a semana passada, sem projeção). null sem histórico, ou quando o anel já é a semana passada */
  comparacao: { delta: number | null; texto: string } | null;
  /** nome acessível do anel */ rotulo: string;
}
/** A semana passada: séries por músculo no total e até o mesmo dia da semana (`ateHoje` null = dado antigo, sem o corte por dia). */
export interface SemanaPassada { total: PorMusculo | null; ateHoje: PorMusculo | null }
export interface FocoEntrada { hoje: string; feitas: PorMusculo | null | undefined; metas: PorMusculo | null | undefined; prioridades: readonly string[]; anterior: SemanaPassada | null | undefined }

const serie = (n: number) => (n === 1 ? "série" : "séries");
const positivo = (v: unknown): number => (finite(v) && v > 0 ? v : 0);

/** "Foco da semana": séries feitas nos músculos prioritários (todos, se a pessoa não escolheu nenhum com meta) ÷ meta semanal deles.
 *  Cada músculo conta até a meta dele (passar do alvo não cobre outro). Segunda-feira sem NENHUMA série na semana (em qualquer músculo)
 *  mostra a semana passada: só a contagem, sem % (a meta daquela semana não está disponível). A comparação conta as séries reais da
 *  semana passada até o mesmo dia da semana; sem esse corte, só diz quanto foi a semana passada. Sem meta nenhuma: null. */
export function focoDaSemana(i: FocoEntrada): FocoSemana | null {
  const metas = Object.entries(i.metas ?? {}).filter(([, a]) => finite(a) && a > 0);
  if (!metas.length) return null;
  const pri = metas.filter(([m]) => i.prioridades.includes(m)), escopo = pri.length ? "prioritarios" : "todos", alvo = pri.length ? pri : metas;
  const meta = alvo.reduce((s, [, a]) => s + a, 0);
  const soma = (f: PorMusculo | null | undefined) => alvo.reduce((s, [m, a]) => s + Math.min(a, positivo(f?.[m])), 0);
  const cru = (f: PorMusculo | null | undefined) => alvo.reduce((s, [m]) => s + positivo(f?.[m]), 0); // sem o teto da meta: contagem real
  const feitas = soma(i.feitas), dia = Math.max(0, Math.min(6, diffDays(mondayOf(i.hoje), i.hoje)));
  const alvoTxt = escopo === "prioritarios" ? "músculos prioritários" : "todos os músculos";
  const totalPassada = cru(i.anterior?.total), algumaSerie = Object.values(i.feitas ?? {}).some((v) => positivo(v) > 0);
  if (dia === 0 && !algumaSerie && totalPassada > 0) {
    return { pct: null, feitas: totalPassada, meta: null, fonte: "passada", escopo, legenda: "séries na semana passada", comparacao: null,
      rotulo: `Semana passada: ${totalPassada} ${serie(totalPassada)} dos ${alvoTxt}. Nenhuma série nesta semana ainda.` };
  }
  const pct = clamp100((feitas / meta) * 100);
  let comparacao: FocoSemana["comparacao"] = null;
  if (totalPassada > 0) {
    if (i.anterior?.ateHoje) {
      const delta = cru(i.feitas) - cru(i.anterior.ateHoje), n = Math.abs(delta);
      comparacao = { delta, texto: delta === 0 ? "No ritmo da semana passada" : `${delta > 0 ? "+" : "−"}${n} ${serie(n)} vs semana passada` };
    } else comparacao = { delta: null, texto: `Semana passada: ${totalPassada} ${serie(totalPassada)}` };
  }
  return { pct, feitas, meta, fonte: "semana", escopo, legenda: "foco da semana", comparacao,
    rotulo: `Foco da semana: ${feitas} de ${meta} séries dos ${alvoTxt} (${pct}%)${comparacao ? `. ${comparacao.texto}` : ""}` };
}

/** Séries da semana passada por músculo (todos os músculos): o total e o que já tinha até o mesmo dia da semana de `hoje`. Sem série: null. */
export function semanaPassadaDe(raw: Pick<HomeRaw, "sets">, hoje: string): { total: Record<string, number>; ateHoje: Record<string, number> } | null {
  const seg = mondayOf(hoje), ini = addDays(seg, -7), dia = diffDays(seg, hoje), corte = addDays(ini, dia);
  const total: Record<string, number> = {}, ateHoje: Record<string, number> = {};
  for (const r of raw.sets) {
    if (!finite(r.n) || r.n <= 0 || r.date < ini || r.date >= seg) continue;
    total[r.muscle] = (total[r.muscle] ?? 0) + r.n;
    if (r.date <= corte) ateHoje[r.muscle] = (ateHoje[r.muscle] ?? 0) + r.n;
  }
  return Object.keys(total).length ? { total, ateHoje } : null;
}

export interface MediaSeries { media: number; /** quantas semanas com registro entraram na conta */ semanas: number }
const mediaDe = (totais: readonly number[]): MediaSeries | null => {
  const ok = totais.filter((t) => finite(t) && t > 0);
  return ok.length ? { media: Math.round(ok.reduce((a, b) => a + b, 0) / ok.length), semanas: ok.length } : null;
};

/** Média de séries por semana nas `n` semanas ANTES da atual (padrão 4). Semana sem registro não entra (não puxa a média para 0).
 *  Sem nenhuma semana com registro: null. */
export function mediaSemanasAnteriores(raw: Pick<HomeRaw, "sets">, hoje: string, n = 4): MediaSeries | null {
  const seg = mondayOf(hoje), totais = Array.from({ length: Math.max(0, Math.floor(n)) }, () => 0);
  for (const r of raw.sets) {
    if (!finite(r.n) || r.n <= 0) continue;
    const d = diffDays(r.date, seg); // > 0: a data é antes da segunda desta semana
    const sem = Math.ceil(d / 7) - 1; // 0 = a semana que acabou de fechar
    if (d > 0 && sem < totais.length) totais[sem] += r.n;
  }
  return mediaDe(totais);
}

type SerieVolume = Pick<HomeSeries, "volume"> & { volumeExtra?: { volume: HomeSeries["volume"] } };
const colunas = (s: SerieVolume): [string, number[]][] => [...Object.entries(s.volume), ...Object.entries(s.volumeExtra?.volume ?? {})].filter((e): e is [string, number[]] => Array.isArray(e[1]));

/** Total de séries de cada semana ANTES da atual, da mais antiga à mais nova (a última da série da Home é a semana atual). */
export function totaisAnteriores(s: SerieVolume): number[] {
  const cols = colunas(s), n = Math.max(0, ...cols.map(([, v]) => v.length)) - 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => cols.reduce((t, [, v]) => t + (finite(v[i]) ? v[i] : 0), 0));
}
/** Séries por músculo na semana passada (a de antes da atual); null sem nenhuma. */
export function volumeAnterior(s: SerieVolume): Record<string, number> | null {
  const cols = colunas(s), out: Record<string, number> = {};
  for (const [m, v] of cols) { const x = v[v.length - 2]; if (finite(x) && x > 0) out[m] = x; }
  return Object.keys(out).length ? out : null;
}
/** Média das semanas anteriores a partir dos totais da série da Home (o app não tem as séries cruas). */
export const mediaDeTotais = mediaDe;
