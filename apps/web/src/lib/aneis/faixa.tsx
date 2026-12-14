// #405 Faixa de dias em anéis (padrão Atividade): um anel por dia, o estado vai pela forma (regra: core/faixa-aneis).
// Usada em Hoje e Treino (a Semana reaproveita, #435). O anel enche com a mola dos gráficos só com stroke-dashoffset.
import * as C from "@ciclo/core";
import { S, today } from "../store/index.ts";
import { href } from "../roteador/index.ts";
import { getSemana, planoDoDia } from "../../screens/semana/estado.ts";
import type { Dia } from "../../screens/semana/estado.ts";
import { DOW_NM, dowIdx } from "../util.ts";

const R = 13, CIRC = 2 * Math.PI * R;
const INICIAL = ["S", "T", "Q", "Q", "S", "S", "D"];

/** Andamento do treino de hoje: séries feitas ÷ séries da sessão em andamento (a mesma conta do modo treino), 0 a 100. */
function andamentoDeHoje(d: Dia): number {
  const s = S.session;
  if (!s || s.date !== d.date) return 0;
  const lg = (s.logs ?? {}) as Record<string, unknown[] | undefined>;
  const p = C.sessionProgress(s.plan.items.map((it: C.PlanItem) => ({ exerciseId: it.exerciseId, sets: lg[it.exerciseId]?.length ?? it.sets })), s.logs, s.skipped ?? {});
  return p.setsTotal ? Math.min(100, (p.setsDone / p.setsTotal) * 100) : 0;
}

export function Anel({ forma, pct }: { forma: C.FormaAnel; pct: number }) {
  const off = CIRC * (1 - pct / 100);
  return <svg class={`an an-${forma}`} viewBox="0 0 32 32" aria-hidden="true" focusable="false" style={`--circ:${CIRC.toFixed(2)};--off:${off.toFixed(2)}`}>
    <circle class="an-trilho" cx="16" cy="16" r={R} />
    {(forma === "cheio" || forma === "aberto") && <circle class="an-arco" cx="16" cy="16" r={R} transform="rotate(-90 16 16)" />}
    {forma === "cheio" && <path class="an-check" d="M10.5 16.5l3.8 3.8 7.2-7.6" />}
    {forma === "traco" && <path class="an-traco" d="M11 16h10" />}
  </svg>;
}

export function FaixaAneis() {
  const s = getSemana();
  if (!s) return null;
  return <nav class="fx vidro" aria-label="Dias da semana">
    {s.days.map((d) => {
      const ehHoje = d.date === today, a = C.formaDoDia(d.status, d.date, ehHoje ? andamentoDeHoje(d) : 0), i = dowIdx(d.date);
      return <a key={d.date} class={`fx-d fx-${a.forma}${ehHoje ? " fx-hoje" : ""}`} href={href("semana", ["dia", d.date])} aria-label={a.rotulo} aria-current={ehHoje ? "date" : undefined}>
        <span class="fx-l" title={DOW_NM[i]}>{INICIAL[i]} <b class="num">{Number(d.date.slice(8))}</b></span><Anel forma={a.forma} pct={a.pct} />{a.curta && <span class="fx-p" aria-hidden="true">{a.curta}</span>}</a>;
    })}
  </nav>;
}
