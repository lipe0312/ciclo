// Comida (#426, fiel ao preview d03): cabeçalho com o seletor ← dia → e o título seletor (#557) Dia | Semana | Alimentos. A aba Dia é o resumo (anel, calorias, por refeição)
// e a conversa do dia (cartões de refeição, composer, sugestões); no computador, conversa à esquerda e resumo + mini semana à direita. Semana: painel de
// 7 dias. Alimentos: a base (#43). Metas e calorias adaptativas (#28) moram na folha "Metas e métricas". A troca de dia é seca, como no preview (#529): sem
// deslize, sem entrada dos itens e sem o anel encher de novo. No computador (D-03 §2.1): cabeçalho fixo e a conversa num painel que rola por dentro.
import { useEffect, useRef, useState } from "preact/hooks";
import { today } from "../../lib/store/index.ts";
import { loadDiet, loadFood } from "../../lib/store/regras.ts";
import { Conversa } from "./registro.tsx";
import { PainelSemana } from "./painel.tsx";
import { BaseAlimentos, reabrirAjuste } from "./base.tsx";
import { isSheetOpen } from "../../lib/folha/index.tsx";
import { DIA_MIN, SeletorDia, useArrastarDia } from "./dia.tsx";
import { diaInicial } from "./dia-regras.ts";
import { FaixaResumo, MiniSemana, ResumoDia } from "./resumo.tsx";
import { abrirMetas } from "./folha-metas.tsx";
import { TituloSeletor } from "../../lib/ui/titulo-seletor.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { parse } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import "./comida.css";

type Aba = "dia" | "semana" | "alimentos";

/** A aba Dia: resumo e mini semana de um lado, conversa do outro; arrastar para os lados na conversa troca o dia. */
function AbaDia({ dia, setDia, ativa }: { dia: string; setDia: (d: string) => void; ativa: boolean }) {
  const resumo = useRef<HTMLElement>(null), area = useRef<HTMLDivElement>(null);
  useArrastarDia(area, dia, setDia);
  return <>
    <div class="cm-dia-grade" ref={area}>
      <div class="cm-lado"><ResumoDia dia={dia} refEl={resumo} /><MiniSemana /></div>
      <div class="cm-col-conv"><Conversa dia={dia} /></div>
    </div>
    <FaixaResumo dia={dia} alvo={resumo} ativa={ativa} />
  </>;
}

export default function Comida({ route }: { route?: Route }) {
  const parte = route?.parts[0];
  const [dia, setDia] = useState(() => diaInicial(parte, today, DIA_MIN));
  const [aba, setAba] = useState<Aba>("dia");
  const atual = useRef(dia);
  const mudar = (d: string) => {
    if (d === atual.current) return;
    atual.current = d; setDia(d);
    // a URL acompanha o dia sem criar entrada no histórico nem avisar o roteador (nada rola ao topo e o "Voltar" não aparece)
    history.replaceState(null, "", `${location.pathname}${location.search}#comida${d === today ? "" : `/${d}`}`);
  };
  useEffect(() => { loadFood().then(loadDiet).finally(() => { if (!isSheetOpen() && reabrirAjuste()) setAba("alimentos"); }); }, []);
  // #529 no computador o painel ocupa a janela até o pé: mede o que há acima da tela (lembrete, respiro da casca) para a página não rolar
  const tela = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tela.current; if (!el?.getBoundingClientRect) return;
    const medir = () => { const t = Math.round(el.getBoundingClientRect().top + scrollY); el.style.setProperty("--cm-topo", `${t}px`); };
    medir(); const ts = [300, 900, 2000].map((ms) => setTimeout(medir, ms));
    addEventListener("resize", medir); return () => { removeEventListener("resize", medir); ts.forEach(clearTimeout); };
  }, []);
  // link novo com a tela aberta (recap do Diário, menu): o roteador não vê a troca de dia que fazemos com replaceState, então lemos a URL aqui
  useEffect(() => {
    const f = () => { const r = parse(); if (r.screen !== "comida") return; setAba("dia"); mudar(diaInicial(r.parts[0], today, DIA_MIN)); };
    addEventListener("hashchange", f); return () => removeEventListener("hashchange", f);
  }, []);
  return <div class="cm-tela" ref={tela}>
    <header class="cm-cab">
      <SeletorDia dia={dia} setDia={mudar} />
      <TituloSeletor como="h1" cls="cm-abas" titulo="Comida" rotulo="Seções da Comida" atual={aba} onEscolher={(a) => setAba(a as Aba)}
        vistas={[{ id: "dia", rotulo: "Dia" }, { id: "semana", rotulo: "Semana" }, { id: "alimentos", rotulo: "Alimentos" }]} />
      <div class="row cm-metas-acoes">
        <BotaoIcone href="#evolucao/comida" rotulo="Evolução da comida"><Lucide nome="chart-column" tam={22} /></BotaoIcone>
        <BotaoIcone rotulo="Metas e métricas" aria-haspopup="dialog" onClick={(e) => abrirMetas(e.currentTarget)}><Lucide nome="sliders-horizontal" tam={22} /></BotaoIcone>
      </div>
    </header>
    {/* a aba Dia só se esconde (hidden): a conversa, a prévia e o texto enviado sobrevivem à troca de aba */}
    <div class="cm-corpo">
      <div class="cm-aba-dia" hidden={aba !== "dia"}><AbaDia dia={dia} setDia={mudar} ativa={aba === "dia"} /></div>
      {aba === "semana" && <PainelSemana />}
      {aba === "alimentos" && <BaseAlimentos />}
    </div>
  </div>;
}
