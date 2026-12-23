// #405 Faixa de dias em anéis (padrão Atividade): um anel por dia, o estado vai pela forma (regra: core/faixa-aneis).
// Usada em Hoje e Treino (a Semana reaproveita, #435). O anel enche com a mola dos gráficos só com stroke-dashoffset.
import * as C from "@ciclo/core";
import { S, today } from "../store/index.ts";
import { href } from "../roteador/index.ts";
import { getSemana, planoDoDia } from "../../screens/semana/estado.ts";
import type { Dia } from "../../screens/semana/estado.ts";
import { DOW_NM, dowIdx } from "../util.ts";

// #524 igual ao preview d01 (faixa "Anéis por dia"): anel de 40 px com traço 5, trilho escuro; feito em verde (--st-feito), pendente
// e falta tracejados em âmbar (--st-atencao), hoje no destaque. Embaixo só a letra; o dia, a data e a palavra vão no aria-label.
const R = 15, CIRC = 2 * Math.PI * R;
const INICIAL = ["S", "T", "Q", "Q", "S", "S", "D"];

/** Andamento do treino de hoje: séries feitas ÷ séries da sessão em andamento (a mesma conta do modo treino), 0 a 100. */
function andamentoDeHoje(d: Dia): number {
  const s = S.session;
  if (!s || s.date !== d.date) return 0;
  const lg = (s.logs ?? {}) as Record<string, unknown[] | undefined>;
  const p = C.sessionProgress(s.plan.items.map((it: C.PlanItem & { trocado?: boolean }) => ({ exerciseId: it.exerciseId, sets: lg[it.exerciseId]?.length ?? it.sets, trocado: it.trocado })), s.logs, s.skipped ?? {});
  return p.setsTotal ? Math.min(100, (p.setsDone / p.setsTotal) * 100) : 0;
}

/** Hoje é sempre um arco aberto (preview d01), mesmo a 0%: um pedaço mínimo mostra que o dia está em curso; o rótulo diz o % real. */
const ABERTO_MIN = 8;
export function Anel({ forma, tom, pct, cls = "" }: { forma: C.FormaAnel; tom: C.TomAnel; pct: number; cls?: string }) {
  const arco = forma === "aberto" ? Math.max(pct, ABERTO_MIN) : forma === "cheio" ? pct : 0, off = CIRC * (1 - arco / 100);
  return <svg class={`an an-${forma} an-${tom}${cls ? ` ${cls}` : ""}`} viewBox="0 0 40 40" aria-hidden="true" focusable="false" style={`--circ:${CIRC.toFixed(2)};--off:${off.toFixed(2)}`}>
    <circle class="an-trilho" cx="20" cy="20" r={R} />
    {arco > 0 && <circle class="an-arco" cx="20" cy="20" r={R} transform="rotate(-90 20 20)" />}
    {forma === "cheio" && <path class="an-check" d="M14 20.4l4 4 8-8.4" />}
    {forma === "traco" && <path class="an-traco" d="M15 20h10" />}
  </svg>;
}

/** Legenda única (preview d01), sempre visível: a forma de cada estado com a palavra. Decorativa: cada dia já tem o aria-label. */
const LEGENDA: [C.FormaAnel, C.TomAnel, number, string][] = [["cheio", "feito", 100, "feito"], ["aberto", "hoje", 62, "hoje"], ["traco", "neutro", 0, "descanso"], ["tracejado", "atencao", 0, "pendente"], ["vazio", "neutro", 0, "livre"]];
export const LegendaFaixa = () => <p class="fx-leg" aria-hidden="true">
  {LEGENDA.map(([forma, tom, pct, palavra]) => <span key={palavra}><Anel forma={forma} tom={tom} pct={pct} cls="an-mini" />{palavra}</span>)}
</p>;

export function FaixaAneis() {
  const s = getSemana();
  if (!s) return null;
  return <><nav class="fx vidro" aria-label="Dias da semana">
    {s.days.map((d) => {
      const ehHoje = d.date === today, a = C.formaDoDia(d.status, d.date, ehHoje ? andamentoDeHoje(d) : 0), i = dowIdx(d.date);
      return <a key={d.date} class={`fx-d fx-${a.forma}${ehHoje ? " fx-hoje" : ""}`} href={href("semana", ["dia", d.date])} aria-label={a.rotulo} aria-current={ehHoje ? "date" : undefined} title={`${DOW_NM[i]}, ${Number(d.date.slice(8))}`}>
        <Anel forma={a.forma} tom={a.tom} pct={a.pct} /><span class="fx-l" aria-hidden="true">{INICIAL[i]}</span></a>;
    })}
  </nav><LegendaFaixa /></>;
}
