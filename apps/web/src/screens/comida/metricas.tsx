import { useState } from "preact/hooks";
import { MEALS, MEAL_NM } from "@ciclo/core";
import { DIA_VAZIO, DIA_VAZIO_NM } from "@ciclo/core/comida-medias";
import type { AjusteMetricas, DiaVazio, MostrarResumo } from "@ciclo/core/comida-medias";
import { oQueEntra, preferenciasResumo, regras, salvarMedias } from "./medias.ts";
import { Seg } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { pulsa } from "../../lib/dicas/index.ts";
import { useGravacaoComida } from "./gravar-preferencia.tsx";

const OPCOES_RESUMO: [keyof MostrarResumo, string, string][] = [
  ["kcal", "Calorias", "Linha com a meta do dia"],
  ["porRef", "Por refeição", "Proteína e calorias de cada refeição"],
  ["agua", "Água", "Vem do Diário"],
];

export function Metricas() {
  const r = regras(), mostrar = preferenciasResumo();
  const [secao, setSecao] = useState<"resumo" | "medias">("resumo");
  const { gravar, aviso, salvando } = useGravacaoComida();
  const salvar = (patch: AjusteMetricas) => {
    if (salvando) return;
    setSecao(patch.mostrar ? "resumo" : "medias");
    void gravar(() => salvarMedias(patch));
  };
  return <>
    <section class="cm-meta-secao" aria-labelledby="cm-resumo-titulo">
      <h3 id="cm-resumo-titulo">Mostrar no resumo do dia</h3>
      <div class="cm-meta-linha">
        <div><p>Proteína</p><p class="small sub">Sempre visível. É a meta principal.</p></div>
        <button type="button" class="cm-meta-switch" role="switch" aria-checked="true" aria-label="Proteína" disabled><span /></button>
      </div>
      {OPCOES_RESUMO.map(([chave, rotulo, detalhe]) => <div class="cm-meta-linha" key={chave}>
        <div><p>{rotulo}</p><p class="small sub">{detalhe}</p></div>
        <button type="button" class="cm-meta-switch" role="switch" aria-checked={mostrar[chave]} aria-label={rotulo} aria-disabled={salvando}
          onClick={(e) => { if (!salvando) { salvar({ mostrar: { [chave]: !mostrar[chave] } }); pulsa(e.currentTarget); } }}><span /></button>
      </div>)}
      {secao === "resumo" && aviso}
    </section>
    <section class="cm-meta-secao" aria-labelledby="cm-medias-titulo">
      <h3 id="cm-medias-titulo">O que entra na média</h3>
      <p class="small sub">Num dia com registro, completar as refeições que faltaram com a média delas?</p>
      <div class="chips cm-meta-chips" role="group" aria-label="Completar com a média">
        {MEALS.map((m) => <button type="button" class="chip" key={m} aria-pressed={r.completar[m]} aria-disabled={salvando}
          onClick={(e) => { if (!salvando) { salvar({ completar: { [m]: !r.completar[m] } }); pulsa(e.currentTarget); } }}>
          {r.completar[m] && <Lucide nome="circle-check" tam={14} />}{MEAL_NM[m]}</button>)}
      </div>
      <div class="cm-meta-campo">
        <p class="small sub">Dia sem nenhum registro</p>
        <Seg label="Dia sem nenhum registro" opts={DIA_VAZIO.map((x): [DiaVazio, string] => [x, DIA_VAZIO_NM[x]])} value={r.diaVazio}
          onPick={(x) => { if (x !== r.diaVazio) salvar({ diaVazio: x }); }} />
      </div>
      <p class="small sub">{oQueEntra()} Vale para calorias e proteína no painel da semana.</p>
      {secao === "medias" && aviso}
    </section>
  </>;
}
