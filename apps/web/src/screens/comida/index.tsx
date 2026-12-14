// Comida (#426, fiel ao preview d03): cabeçalho com o seletor ← dia →, abas Dia | Semana | Alimentos. A aba Dia é o resumo (anel, calorias, por refeição)
// e a conversa do dia (cartões de refeição, composer, sugestões); no computador, conversa à esquerda e resumo + mini semana à direita. Semana: painel de
// 7 dias. Alimentos: a base (#43). Metas e calorias adaptativas (#28) moram na folha "Metas e métricas". A troca de dia desliza no sentido do dia.
import { useEffect, useRef, useState } from "preact/hooks";
import { today } from "../../lib/store/index.ts";
import { loadDiet, loadFood } from "../../lib/store/regras.ts";
import { Conversa } from "./registro.tsx";
import { PainelSemana } from "./painel.tsx";
import { BaseAlimentos } from "./base.tsx";
import { DIA_MIN, SeletorDia, useArrastarDia } from "./dia.tsx";
import { diaInicial } from "./dia-regras.ts";
import { FaixaResumo, MiniSemana, ResumoDia } from "./resumo.tsx";
import { abrirMetas } from "./folha-metas.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import type { Route } from "../../lib/roteador/index.ts";
import "./comida.css";

type Aba = "dia" | "semana" | "alimentos";
type Sentido = "esq" | "dir";

/** A aba Dia: resumo e mini semana de um lado, conversa do outro; arrastar para os lados na conversa troca o dia. */
function AbaDia({ dia, setDia, desliza }: { dia: string; setDia: (d: string) => void; desliza?: Sentido }) {
  const resumo = useRef<HTMLElement>(null), area = useRef<HTMLDivElement>(null);
  useArrastarDia(area, dia, setDia);
  return <>
    <div class="cm-dia-grade" ref={area}>
      <div class="cm-lado"><ResumoDia key={dia} dia={dia} refEl={resumo} desliza={desliza} /><MiniSemana /></div>
      <div class="cm-col-conv"><Conversa dia={dia} desliza={desliza} /></div>
    </div>
    <FaixaResumo dia={dia} alvo={resumo} />
    <div class="cm-fim-tela" aria-hidden="true" />
  </>;
}

export default function Comida({ route }: { route?: Route }) {
  const parte = route?.parts[0];
  const [dia, setDia] = useState(() => diaInicial(parte, today, DIA_MIN));
  const [aba, setAba] = useState<Aba>("dia");
  const [desliza, setDesliza] = useState<Sentido>();
  const atual = useRef(dia);
  const mudar = (d: string) => {
    if (d === atual.current) return;
    setDesliza(d < atual.current ? "esq" : "dir"); // ontem entra pela esquerda, amanhã pela direita
    atual.current = d; setDia(d);
  };
  useEffect(() => { loadFood().then(loadDiet); }, []);
  useEffect(() => { if (parte == null) return; setAba("dia"); mudar(diaInicial(parte, today, DIA_MIN)); }, [parte]); // link novo (recap do Diário) com a tela aberta
  useEffect(() => { if (!desliza) return; const t = setTimeout(() => setDesliza(undefined), 400); return () => clearTimeout(t); }, [desliza, dia]);
  return <>
    <header class="cm-cab">
      <SeletorDia dia={dia} setDia={mudar} />
      <h1>Comida</h1>
      <div class="row cm-metas-acoes">
        <BotaoIcone href="#evolucao/comida" rotulo="Evolução da comida"><Lucide nome="chart-column" tam={22} /></BotaoIcone>
        <BotaoIcone rotulo="Metas e métricas" aria-haspopup="dialog" onClick={(e) => abrirMetas(e.currentTarget)}><Lucide nome="sliders-horizontal" tam={22} /></BotaoIcone>
      </div>
    </header>
    <Seg<Aba> opts={[["dia", "Dia"], ["semana", "Semana"], ["alimentos", "Alimentos"]]} value={aba} onPick={setAba} label="Seções da Comida" cls="cm-abas" />
    {aba === "dia" ? <AbaDia dia={dia} setDia={mudar} desliza={desliza} /> : aba === "semana" ? <PainelSemana /> : <BaseAlimentos />}
  </>;
}
