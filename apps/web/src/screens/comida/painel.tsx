// Aba Semana (#426): cartões com a média de 7 dias de kcal e proteína contra a meta e a aderência, as colunas por dia, a distribuição por refeição, o que mais dá proteína e "O que entra na conta".
// #115 Os dias entram com as regras de Configurações de métricas; valor com refeição completada pela média vem com "≈".
import { MEAL_NM } from "@ciclo/core";

import { Barra } from "../../lib/ui/barra.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { abrirMetas } from "./folha-metas.tsx";
import { detalheBebida } from "./bebida.tsx";
import { foodPanel, oQueEntra } from "./medias.ts";
import { DOW_NM, dowIdx, fmt } from "../../lib/util.ts";
import { Painel } from "../../lib/ui/painel.tsx";
import { Botao } from "../../lib/ui/botao.tsx";

/** Sete colunas (uma por dia) com a marca da meta. O valor sempre vem escrito embaixo; a cor nunca é o único sinal. */
export function Colunas({ dias, meta, unit, bate }: { dias: { date: string; v: number; logged: boolean; est?: boolean }[]; meta: number; unit: string; bate: (v: number) => boolean }) {
  const max = Math.max(meta * 1.15, ...dias.map((d) => d.v)) || 1;
  return <div class="dias" role="group" aria-label={`Últimos 7 dias em ${unit}, meta ${fmt(meta)}`}>
    {dias.map((d) => <div key={d.date} class="dia-col" role="img" aria-label={`${DOW_NM[dowIdx(d.date)]}: ${d.logged ? `${d.est ? "cerca de " : ""}${fmt(d.v)} ${unit}${d.est ? ", com refeição estimada pela média" : ""}${bate(d.v) ? ", bateu a meta" : ""}` : "sem registro, fora da média"}`}>
      <div class="dia-bar">
        <i class={`${bate(d.v) ? "hit" : ""}${d.est ? " est" : ""}`} style={{ height: `${Math.min(100, (d.v / max) * 100)}%` }} />
        <span class="mk" style={{ bottom: `${(meta / max) * 100}%` }} />
      </div>
      <span class="num">{d.logged ? fmt(d.v) : "–"}</span>
      <span class="lbl">{d.est ? "≈" : ""}{DOW_NM[dowIdx(d.date)]}</span>
    </div>)}
  </div>;
}

const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n));

export function PainelSemana() {
  const { cur, prev, top, targets, semana, estimado } = foodPanel();
  const bebida = semana.bebida, detalhe = detalheBebida({ ...bebida, estimado });
  const resumoBebida = bebida.dias > 0 && <p class="small num">Bebida alcoólica em <b>{bebida.dias} {bebida.dias === 1 ? "dia" : "dias"}</b>{detalhe && <span class="sub"> · {detalhe}</span>}</p>;
  const semDados = cur.daysLogged === 0;
  const est = (d: { estimadas: unknown[] }) => d.estimadas.length > 0;
  const dk = cur.avgKcal != null && prev.avgKcal != null ? cur.avgKcal - prev.avgKcal : null;
  const dp = cur.avgProt != null && prev.avgProt != null ? cur.avgProt - prev.avgProt : null;
  const conta = <Painel kicker="O que entra na conta" cls="cm-sem-conta" acoes={<Botao v="texto" aria-haspopup="dialog" onClick={(e) => abrirMetas(e.currentTarget)}>Mudar em Metas e métricas</Botao>}>
    {!semDados && <p class="small num"><b>{cur.daysLogged} de 7 dias</b> na média{cur.diasEstimados > 0 && <> · <b>≈ {cur.diasEstimados} {cur.diasEstimados === 1 ? "dia tem" : "dias têm"}</b> refeição estimada pela média</>}.</p>}
    <p class="small sub">{oQueEntra()}</p>
    {!semDados && <p class="small num">Abaixo da meta: <b>{semana.abaixoProt} {semana.abaixoProt === 1 ? "dia" : "dias"}</b> na proteína · <b>{semana.abaixoKcal} {semana.abaixoKcal === 1 ? "dia" : "dias"}</b> nas calorias <span class="sub">(dos registrados)</span></p>}
    {resumoBebida}
  </Painel>;
  if (semDados) return <div class="grade-cartoes cm-sem">
    <Painel kicker="Últimos 7 dias"><p class="small sub">Nenhuma refeição nos últimos 7 dias. Registre o que comeu e a média aparece aqui.</p></Painel>{conta}
  </div>;
  return <div class="grade-cartoes cm-sem">
    <Painel kicker="Últimos 7 dias" cls="cm-sem-medias">
      <div class="grid g2" style="gap:var(--sp-3)">
        <div><p class="small sub">Calorias (média)</p><p class="big num">{fmt(cur.avgKcal!)}</p>
          <p class="small sub num">meta {fmt(targets.kcal)} · {cur.kcalPct}%{dk != null && <> · {sign(dk)} vs. semana anterior</>}</p></div>
        <div><p class="small sub">Proteína (média)</p><p class="big num">{fmt(cur.avgProt!)} g</p>
          <p class="small sub num">meta {fmt(targets.protein)} g · {cur.protPct}%{dp != null && <> · {sign(dp)} vs. semana anterior</>}</p></div>
      </div>
      <p class="small"><b class="num">{cur.adherence.hit} de {cur.adherence.of}</b> dias bateu a proteína <span class="sub">({cur.adherence.rate}%)</span></p>
    </Painel>
    {conta}
    <Painel kicker="Proteína por dia (g)">
      <Colunas dias={cur.days.map((d) => ({ date: d.date, v: d.prot, logged: d.conta, est: est(d) }))} meta={targets.protein} unit="g de proteína" bate={(v) => v >= targets.protein * 0.95} />
      <p class="tiny sub">A linha é a meta. Barra verde: bateu (proteína a partir de 95%). Barra listrada e “≈” no dia: inclui refeição estimada pela média.</p>
    </Painel>
    <Painel kicker="Calorias por dia">
      <Colunas dias={cur.days.map((d) => ({ date: d.date, v: d.kcal, logged: d.conta, est: est(d) }))} meta={targets.kcal} unit="kcal" bate={(v) => v >= targets.kcal * 0.9 && v <= targets.kcal * 1.1} />
      <p class="tiny sub">Barra verde: calorias dentro de ±10% da meta.</p>
    </Painel>
    <Painel kicker="Por refeição">
      {cur.byMeal.map((m) => <div key={m.meal} class="cm-sem-ref num"><span>{MEAL_NM[m.meal]}</span><Barra pct={Math.min(100, m.share)} rotulo={`${MEAL_NM[m.meal]}: ${m.share}% das calorias`} /><span>{m.share}%</span></div>)}
    </Painel>
    {top.length > 0 && <Painel kicker="O que mais te dá proteína" cls="cm-sem-top">
      {top.map((t) => <Linha key={t.label} titulo={t.label} valor={`${fmt(t.prot)} g · ${t.times}×`} />)}
    </Painel>}
  </div>;
}
