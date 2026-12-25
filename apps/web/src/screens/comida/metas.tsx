import { useRef } from "preact/hooks";
import { PACES, PACE_NM } from "@ciclo/core";
import type { NomeCampo, Pace } from "@ciclo/core";
import { proteinaDaMeta } from "@ciclo/core/comida-medias";
import { META_CARB, META_GORD } from "@ciclo/core";
import { Liga } from "../../lib/ui/liga.tsx";
import { metasDaPessoa } from "./macros.tsx";
import type { ComponentChildren } from "preact";
import { S, calc, commit } from "../../lib/store/index.ts";
import { DIET, profileChanged } from "../../lib/store/regras.ts";
import { Estado, toast } from "../../lib/aviso/index.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { cascata, pulsa, revela } from "../../lib/dicas/index.ts";
import { fmt, longDate } from "../../lib/util.ts";
import { CampoNumero } from "../../lib/ui/campo-numero.tsx";

const RITMO: Record<Pace, string> = { lento: "Cerca de 150 g por semana", moderado: "Cerca de 250 g por semana", rapido: "Cerca de 400 g por semana" };

const noLimite = () => toast("A meta já está no limite.", { tom: "info" });
/** Linha da folha: nome e apoio à esquerda, o campo único − valor + à direita (#652). */
export function Passo({ rotulo, detalhe, tipo, valor, muda, somar }: {
  rotulo: string; detalhe: ComponentChildren; tipo: NomeCampo; valor: number; muda: (v: number) => void; somar?: (de: number, dir: 1 | -1) => number;
}) {
  return <div class="cm-meta-linha">
    <div><p>{rotulo}</p><p class="small sub num">{detalhe}</p></div>
    <CampoNumero naHora tipo={tipo} rotulo={rotulo} valor={valor} somar={somar} onLimite={noLimite} onMuda={(v, botao) => { muda(v); if (botao) pulsa(botao); }} />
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

/** #573 Meta personalizada de carboidrato e gordura: opcional, desligada por padrão (a proteína segue a única meta padrão). 0 = desligada. */
export function MetasMacros() {
  const m = metasDaPessoa();
  const mudar = (campo: "carbMeta" | "gordMeta", valor: number) => {
    const diet = S.profile.diet as typeof S.profile.diet & { carbMeta?: number; gordMeta?: number };
    if ((diet[campo] ?? 0) === valor) return;
    diet[campo] = valor;
    profileChanged();
    commit();
  };
  const linhas = [
    { campo: "carbMeta", nome: "Carboidrato", tipo: "comidaCarb", v: m.carb, lim: META_CARB },
    { campo: "gordMeta", nome: "Gordura", tipo: "comidaGord", v: m.gord, lim: META_GORD },
  ] as const;
  return <section class="cm-meta-secao" aria-labelledby="cm-metas-mac-titulo">
    <h3 id="cm-metas-mac-titulo">Carboidrato e gordura</h3>
    <p class="small sub">Aparecem para você ver, sem meta. Se quiser, ligue uma meta sua para cada um. As calorias não mudam.</p>
    {linhas.map((l) => <div key={l.campo}>
      <div class="cm-meta-linha">
        <div><p>Meta de {l.nome.toLowerCase()}</p><p class="small sub">{l.v == null ? "Desligada" : `${fmt(l.v)} g por dia`}</p></div>
        <Liga ligado={l.v != null} rotulo={`Meta de ${l.nome.toLowerCase()}`} onMuda={(novo, el) => { mudar(l.campo, novo ? l.lim.inicio : 0); pulsa(el); }} />
      </div>
      {l.v != null && <Passo rotulo={l.nome} detalhe="Gramas por dia" tipo={l.tipo} valor={l.v} muda={(v) => mudar(l.campo, v)} />}
    </div>)}
  </section>;
}

export function Metas() {
  const c = calc(), d = c.diet, kg = c.weightKg || 70;
  const gkg = Math.round(d.protein / kg * 10) / 10;
  const mudar = <K extends "protein" | "kcal" | "pace" | "waterMl",>(campo: K, valor: typeof d[K]) => {
    if (d[campo] === valor) return;
    S.profile.diet[campo] = valor;
    profileChanged();
    commit();
  };
  return <section class="cm-meta-secao" aria-labelledby="cm-metas-titulo">
    <h3 id="cm-metas-titulo">Metas</h3>
    <Passo rotulo="Proteína" detalhe={`${fmt(d.protein)} g por dia · peso ${fmt(kg, 1)} kg`} tipo="comidaProteina" valor={gkg}
      muda={(v) => mudar("protein", proteinaDaMeta(v, kg))} />
    <Passo rotulo="Calorias" detalhe={`Faixa adaptativa de ${fmt(d.kcal - 100)} a ${fmt(d.kcal + 100)} kcal`} tipo="comidaKcal" valor={d.kcal}
      muda={(v) => mudar("kcal", v)} />
    <HistoricoCalorias />
    <div class="cm-meta-campo">
      <p>Ritmo de ganho</p>
      <Seg label="Ritmo de ganho" opts={PACES.map((p): [Pace, string] => [p, PACE_NM[p]])} value={d.pace} onPick={(p) => mudar("pace", p)} />
      {S.profile.goal?.statement && <p class="small sub">Objetivo · {S.profile.goal.statement}</p>}
      <p class="small sub">{RITMO[d.pace]}. Quanto mais rápido, maior o risco de ganhar cintura junto. O Ciclo avisa se isso acontecer.</p>
      {DIET.history[0]?.code === "cintura" && <Dica estado="atencao" texto>Alerta de cintura. Ela subiu mais de 1 cm em 4 semanas com o peso subindo rápido. A meta caiu 150 kcal.</Dica>}
    </div>
    <Passo rotulo="Água" detalhe="Por dia" tipo="comidaAgua" valor={d.waterMl / 1000} muda={(v) => mudar("waterMl", Math.round(v * 1000))} />
  </section>;
}
