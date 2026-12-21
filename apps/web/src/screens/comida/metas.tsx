import { useId, useRef } from "preact/hooks";
import { PACES, PACE_NM } from "@ciclo/core";
import type { Pace } from "@ciclo/core";
import { passoMetaComida } from "@ciclo/core/comida-medias";
import type { ComponentChildren } from "preact";
import { S, calc, commit } from "../../lib/store/index.ts";
import { DIET, profileChanged } from "../../lib/store/regras.ts";
import { Estado, toast } from "../../lib/aviso/index.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { cascata, pulsa, revela } from "../../lib/dicas/index.ts";
import { fmt, longDate } from "../../lib/util.ts";
import { BotaoIcone } from "../../lib/ui/botao.tsx";

const RITMO: Record<Pace, string> = { lento: "Cerca de 150 g por semana", moderado: "Cerca de 250 g por semana", rapido: "Cerca de 400 g por semana" };

export function Passo({ rotulo, detalhe, valor, unidade, ajustar }: {
  rotulo: string; detalhe: ComponentChildren; valor: string; unidade: string; ajustar: (direcao: -1 | 1) => boolean;
}) {
  const id = useId();
  return <div class="cm-meta-linha">
    <div><p id={id}>{rotulo}</p><p class="small sub num">{detalhe}</p></div>
    <div class="cm-meta-passo" role="group" aria-labelledby={id}>
      <BotaoIcone rotulo={`Diminuir ${rotulo.toLowerCase()}`} onClick={(e) => { if (ajustar(-1)) pulsa(e.currentTarget); }}><Lucide nome="minus" /></BotaoIcone>
      <output class="num">{valor}{unidade && <span class="sub"> {unidade}</span>}</output>
      <BotaoIcone rotulo={`Aumentar ${rotulo.toLowerCase()}`} onClick={(e) => { if (ajustar(1)) pulsa(e.currentTarget); }}><Lucide nome="plus" /></BotaoIcone>
    </div>
  </div>;
}

function HistoricoCalorias() {
  const lista = useRef<HTMLOListElement>(null);
  const recente = DIET.history[0];
  const motivo = DIET.note || "A meta se ajusta pela tendência do peso, no máximo 150 kcal por semana.";
  return <details class="cm-meta-historico" onToggle={(e) => {
    if (e.currentTarget.open && !cascata(lista.current, "comida-historico")) revela(lista.current);
  }}>
    <summary><Lucide nome="info" /><span>Por que mudou?</span><Lucide nome="chevron-down" /></summary>
    {recente ? <ol ref={lista}>{DIET.history.map((h, i) => <li key={`${h.date}-${i}`}>
      <p class="small"><b>{h.adjust === 0 ? "Meta mantida" : `${fmt(h.before)} → ${fmt(h.after)} kcal`}</b> <span class="sub">· {longDate(h.date)}</span></p>
      <p class="small sub">{h.reason}</p>
    </li>)}</ol> : <Estado tipo="vazio" titulo="Nenhuma revisão ainda">
      {motivo} Registre refeições e anote o peso 2 a 3 vezes por semana no check-in.
    </Estado>}
  </details>;
}

export function Metas() {
  const c = calc(), d = c.diet, kg = c.weightKg || 70;
  const gkg = Math.round(d.protein / kg * 10) / 10;
  const mudar = <K extends "protein" | "kcal" | "pace" | "waterMl",>(campo: K, valor: typeof d[K]) => {
    if (d[campo] === valor) { if (campo !== "pace") toast("A meta já está no limite.", { tom: "info" }); return false; }
    S.profile.diet[campo] = valor;
    profileChanged();
    commit();
    return true;
  };
  return <section class="cm-meta-secao" aria-labelledby="cm-metas-titulo">
    <h3 id="cm-metas-titulo">Metas</h3>
    <Passo rotulo="Proteína" detalhe={`${fmt(d.protein)} g por dia · peso ${fmt(kg, 1)} kg`} valor={fmt(gkg, 1)} unidade="g/kg"
      ajustar={(dir) => mudar("protein", passoMetaComida("proteina", gkg, dir, kg))} />
    <Passo rotulo="Calorias" detalhe={`Faixa adaptativa de ${fmt(d.kcal - 100)} a ${fmt(d.kcal + 100)} kcal`} valor={fmt(d.kcal)} unidade="kcal"
      ajustar={(dir) => mudar("kcal", passoMetaComida("kcal", d.kcal, dir))} />
    <HistoricoCalorias />
    <div class="cm-meta-campo">
      <p>Ritmo de ganho</p>
      <Seg label="Ritmo de ganho" opts={PACES.map((p): [Pace, string] => [p, PACE_NM[p]])} value={d.pace} onPick={(p) => mudar("pace", p)} />
      {S.profile.goal?.statement && <p class="small sub">Objetivo · {S.profile.goal.statement}</p>}
      <p class="small sub">{RITMO[d.pace]}. Quanto mais rápido, maior o risco de ganhar cintura junto. O Ciclo avisa se isso acontecer.</p>
      {DIET.history[0]?.code === "cintura" && <Dica estado="atencao" texto>Alerta de cintura. Ela subiu mais de 1 cm em 4 semanas com o peso subindo rápido. A meta caiu 150 kcal.</Dica>}
    </div>
    <Passo rotulo="Água" detalhe="Por dia" valor={fmt(d.waterMl / 1000, 2)} unidade="L"
      ajustar={(dir) => mudar("waterMl", passoMetaComida("agua", d.waterMl, dir))} />
  </section>;
}
