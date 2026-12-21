// #607 Anel "Foco da semana" da Hoje (séries dos músculos prioritários ÷ meta semanal deles) e a média das semanas anteriores
// (a semana nova, sem registro, mostra o que a pessoa costuma fazer em vez de zero). Puro: o app só desenha.
import { mondayOf } from "./checkin.ts";
import type { HomeRaw, HomeSeries } from "./home.ts";

const DAY = 864e5;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);
const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
type PorMusculo = Readonly<Record<string, number>>;

export interface FocoSemana {
  /** 0 a 100 */ pct: number; feitas: number; meta: number;
  /** `semana`: a semana em andamento · `passada`: segunda-feira sem série, mostra a semana anterior (rotulada) */
  fonte: "semana" | "passada"; escopo: "prioritarios" | "todos";
  /** texto do centro do anel, sob o número */ legenda: string;
  /** comparação curta com o mesmo ponto da semana passada (null sem histórico, ou quando o anel já é a semana passada) */
  comparacao: { delta: number; texto: string } | null;
  /** nome acessível do anel */ rotulo: string;
}
export interface FocoEntrada { hoje: string; feitas: PorMusculo | null | undefined; metas: PorMusculo | null | undefined; prioridades: readonly string[]; anterior: PorMusculo | null | undefined }

const serie = (n: number) => (n === 1 ? "série" : "séries");

/** "Foco da semana": séries feitas nos músculos prioritários (todos, se a pessoa não escolheu nenhum com meta) ÷ meta semanal deles.
 *  Cada músculo conta até a meta dele (passar do alvo não cobre outro). Segunda sem série mostra a semana passada, rotulada.
 *  A comparação usa o mesmo ponto da semana passada (total × dias passados ÷ 7). Sem meta nenhuma: null (o anel não inventa). */
export function focoDaSemana(i: FocoEntrada): FocoSemana | null {
  const metas = Object.entries(i.metas ?? {}).filter(([, a]) => finite(a) && a > 0);
  if (!metas.length) return null;
  const pri = metas.filter(([m]) => i.prioridades.includes(m)), escopo = pri.length ? "prioritarios" : "todos", alvo = pri.length ? pri : metas;
  const meta = alvo.reduce((s, [, a]) => s + a, 0);
  const soma = (f: PorMusculo | null | undefined) => alvo.reduce((s, [m, a]) => s + Math.min(a, finite(f?.[m]) ? Math.max(0, f![m]) : 0), 0);
  const feitas = soma(i.feitas), ant = soma(i.anterior), dia = Math.max(0, Math.min(6, diffDays(mondayOf(i.hoje), i.hoje)));
  const alvoTxt = escopo === "prioritarios" ? "músculos prioritários" : "todos os músculos";
  if (feitas === 0 && dia === 0 && ant > 0) {
    const pct = clamp100((ant / meta) * 100);
    return { pct, feitas: ant, meta, fonte: "passada", escopo, legenda: "semana passada", comparacao: null,
      rotulo: `Semana passada: ${ant} de ${meta} séries dos ${alvoTxt} (${pct}%). Nenhuma série nesta semana ainda.` };
  }
  const pct = clamp100((feitas / meta) * 100);
  let comparacao: FocoSemana["comparacao"] = null;
  if (ant > 0) {
    const delta = feitas - Math.round((ant * (dia + 1)) / 7), n = Math.abs(delta);
    comparacao = { delta, texto: delta === 0 ? "No ritmo da semana passada" : `${delta > 0 ? "+" : "−"}${n} ${serie(n)} vs semana passada` };
  }
  return { pct, feitas, meta, fonte: "semana", escopo, legenda: "foco da semana", comparacao,
    rotulo: `Foco da semana: ${feitas} de ${meta} séries dos ${alvoTxt} (${pct}%)${comparacao ? `. ${comparacao.texto}` : ""}` };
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
