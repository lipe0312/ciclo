import { MEALS, MEAL_NM } from "@ciclo/core";
import { DIA_VAZIO, DIA_VAZIO_NM } from "@ciclo/core/comida-medias";
import { JEJUM_PADRAO, passoHora } from "@ciclo/core/comida-jejum";
import type { AjusteMetricas, DiaVazio, MostrarResumo } from "@ciclo/core/comida-medias";
import { oQueEntra, preferenciasResumo, regras, salvarMedias } from "./medias.ts";
import { Seg } from "../../lib/ui/index.tsx";
import { Liga } from "../../lib/ui/liga.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { pulsa } from "../../lib/dicas/index.ts";
import { toast } from "../../lib/aviso/index.tsx";
import { useGravacaoComida } from "./gravar-preferencia.tsx";
import { Passo } from "./metas.tsx";

const OPCOES_RESUMO: [keyof MostrarResumo, string, string][] = [
  ["kcal", "Calorias", "Linha com a meta do dia"],
  ["porRef", "Por refeição", "Proteína e calorias de cada refeição"],
  ["agua", "Água", "Soma 250 ml por toque, no mesmo registro de água do Diário"],
  ["macros", "Carboidrato e gordura", "Só para ver, também no cartão da refeição. A meta é opcional, logo acima"],
];

export function Metricas() {
  const r = regras(), mostrar = preferenciasResumo(), j = r.jejum ?? JEJUM_PADRAO;
  const { gravar, salvando } = useGravacaoComida(true);
  const salvar = (patch: AjusteMetricas) => void gravar(() => salvarMedias(patch));
  // #652 lida na hora do toque: a outra ponta pode ter acabado de mudar, antes de a tela redesenhar
  const jejum = () => regras().jejum ?? JEJUM_PADRAO;
  const hora = (ponta: "abre" | "fecha", v: number) => {
    const antes = jejum(), novo = { ...antes, [ponta]: v };
    if (!antes.ativo) return;
    if (novo.abre === novo.fecha) toast("A janela abre e fecha em horas diferentes.", "erro"); else salvar({ jejum: novo });
  };
  return <>
    <section class="cm-meta-secao" aria-labelledby="cm-resumo-titulo">
      <h3 id="cm-resumo-titulo">Mostrar no resumo do dia</h3>
      <div class="cm-meta-linha">
        <div><p>Proteína</p><p class="small sub">Sempre visível. É a meta principal.</p></div>
        <Liga ligado rotulo="Proteína" desabilitado />
      </div>
      {OPCOES_RESUMO.map(([chave, rotulo, detalhe]) => <div class="cm-meta-linha" key={chave}>
        <div><p>{rotulo}</p><p class="small sub">{detalhe}</p></div>
        <Liga ligado={mostrar[chave]} rotulo={rotulo} ocupado={salvando} onMuda={(novo, el) => { salvar({ mostrar: { [chave]: novo } }); pulsa(el); }} />
      </div>)}
    </section>
    <section class="cm-meta-secao" aria-labelledby="cm-jejum-titulo">
      <h3 id="cm-jejum-titulo">Janela de alimentação</h3>
      <div class="cm-meta-linha">
        <div><p>Jejum</p><p class="small sub">Mostra no resumo se a janela está aberta ou há quantas horas foi a última refeição registrada. É só a conta dos horários.</p></div>
        <Liga ligado={j.ativo} rotulo="Jejum" ocupado={salvando} onMuda={(novo, el) => { salvar({ jejum: { ...jejum(), ativo: novo } }); pulsa(el); }} />
      </div>
      {j.ativo && <>
        <Passo rotulo="Abertura" detalhe="Hora em que a janela abre" tipo="horaCheia" valor={j.abre} somar={(de, dir) => passoHora(de, dir, jejum().fecha)}
          muda={(v) => hora("abre", v)} />
        <Passo rotulo="Fechamento" detalhe="Hora em que a janela fecha" tipo="horaCheia" valor={j.fecha} somar={(de, dir) => passoHora(de, dir, jejum().abre)}
          muda={(v) => hora("fecha", v)} />
      </>}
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
    </section>
  </>;
}
