// #73 Hoje como home: cartão de boas-vindas que some sozinho, caminho de evolução (vidro, #431) e o Objetivo compacto (#431: os
// gráficos de cada meta moram em #corpo e na Evolução). O "Hoje é descanso" virou o cartão do topo e os atalhos saíram (cada destino
// mora na pílula ou em Mais). As regras ficam no core (home-inicio.ts); aqui só desenha.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { S } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { fmt } from "../../lib/util.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { dispensarBoasVindas } from "./estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const semMovimento = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Sai com fade e colapso de altura (≤ 250 ms; sem movimento quando o sistema pede) e só então avisa. */
function Saida({ children, sair }: { children: (fechar: () => void) => ComponentChildren; sair: () => void }) {
  const [fora, set] = useState(false);
  const fechar = () => { if (fora) return; set(true); setTimeout(sair, semMovimento() ? 0 : 240); };
  return <div class={`hm-sai${fora ? " fora" : ""}`}><div>{children(fechar)}</div></div>;
}

/** #71/#73 Checkup feito: a semana já existe. Some no 1º treino, em 3 dias ou no ✕ (regra: cartaoBoasVindas). */
export const BoasVindas = () => <Saida sair={dispensarBoasVindas}>{(fechar) =>
  <Cartao cls="hm-vazia hm-bv"><div class="row between start" style="gap:8px">
    <div style="min-width:0"><p class="kicker">Perfil de treino respondido</p><h2 style="margin-top:4px">Sua semana está pronta</h2></div>
    <Botao v="texto" cls="hm-x" aria-label="Dispensar o cartão de boas-vindas" onClick={fechar}><Icon id="x" /></Botao></div>
    <p class="small sub" style="margin-top:6px">Os gráficos da sua evolução aparecem aqui depois do 1º treino.</p>
    <Botao cheio cls="hm-aviso-acao" href="#treino">Ver o treino de hoje<Icon id="arrow" /></Botao></Cartao>}</Saida>;

/** Caminho de evolução: linha do tempo horizontal, marcos feitos com data, o próximo destacado e cada pendente leva à tela certa. */
export function Caminho({ marcos }: { marcos: C.Marco[] }) {
  const trilho = useRef<HTMLOListElement>(null);
  const prox = marcos.find((m) => m.proximo), feitos = marcos.filter((m) => m.feito).length;
  useEffect(() => { // deixa o próximo marco à vista sem rolar a página
    const ol = trilho.current, li = ol?.querySelector<HTMLElement>(".prox");
    if (ol && li) ol.scrollLeft = Math.max(0, li.offsetLeft - ol.clientWidth / 2 + li.clientWidth / 2);
  }, [prox?.id]);
  return <Cartao vidro cls="hm-caminho">
    <div class="row between wrapx" style="gap:8px"><h2>O caminho até aqui</h2><span class="small sub num">{feitos} de {marcos.length}</span></div>
    <ol class="hm-marcos" ref={trilho} tabIndex={0} aria-label="Marcos da sua evolução">
      {marcos.map((m) => {
        const corpo = <><span class="hm-ponto" aria-hidden="true"><Lucide nome={m.feito ? "circle-check" : "circle-dashed"} tam={24} /></span>
          <span class="hm-marco-t">{m.texto}</span>
          <span class="tiny sub num">{m.feito ? ddmm(m.data!) : m.progresso ?? (m.proximo ? "próximo" : "a fazer")}</span>
          {!m.feito && !m.proximo && <span class="tiny hm-marco-cta">{m.cta}</span>}</>;
        return <li key={m.id} class={`${m.feito ? "feito" : ""}${m.proximo ? " prox" : ""}`}>
          {m.feito ? <div class="hm-marco"><span class="sr">Feito: </span>{corpo}</div>
            : m.proximo ? <div class="hm-marco"><span class="sr">Próximo marco: </span>{corpo}</div>
            : <a class="hm-marco" href={m.href}>{corpo}</a>}</li>;
      })}
    </ol>
    {prox ? <Botao cheio cls="hm-aviso-acao" href={prox.href}>{prox.cta}<Icon id="arrow" /></Botao>
      : <p class="small sub" style="margin-top:10px">Todos os marcos feitos. Agora é manter o ritmo.</p>}
  </Cartao>;
}

/** Objetivo compacto (#431): a frase, a semana do prazo e cada meta numa linha com o ritmo (ícone + palavra). */
export function Objetivo({ view }: { view: C.HomeView }) {
  const g = S.profile.goal, h = g.horizonWeeks, sem = view.metas[0]?.inicio != null ? view.metas[0].semana : 1;
  return <Cartao cls="hm-obj"><div class="row start"><Icon id="target" style="color:var(--acc);margin-top:3px" /><div style="flex:1;min-width:0">
    <p class="kicker">Objetivo · semana {Math.min(sem, h)} de {h}</p><p class="hm-objetivo">{g.statement}</p>
    <ul class="hm-metas">{view.metas.map((m) => <li key={m.id} class="hm-meta"><span class="small">{m.nome} <b class="num">{valorMeta(m)}</b></span>
      <Dica as="span" estado={m.ritmo === "atras" ? "atencao" : m.ritmo === "sem_dados" ? "info" : "feito"}>{C.RITMO_TXT[m.ritmo]}</Dica></li>)}</ul>
    <Botao v="texto" cls="hm-obj-acao" href="#perfil/objetivo">Alterar objetivo<Icon id="arrow" /></Botao>
  </div></div></Cartao>;
}
const sinal = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n), d)}`;
function valorMeta(m: C.MetaCard) {
  if (m.id === "freq") return m.atual == null ? "—" : `${m.atual}% de ${m.alvo}%`;
  if (m.atual == null || m.feito == null) return "sem dados";
  if (m.alvo === 0) return `${sinal(m.feito)} ${m.unidade} · manter`;
  return `${sinal(m.feito)} de ${sinal(m.alvo)} ${m.unidade}`;
}
