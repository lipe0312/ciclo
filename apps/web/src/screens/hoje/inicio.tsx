// #73 Hoje como home: cartão de boas-vindas que some sozinho, caminho de evolução (vidro, #431). O Objetivo e as lacunas foram
// para #treino/resumo (#431). O "Hoje é descanso" virou o cartão do topo e os atalhos saíram (cada destino
// mora na pílula ou em Mais). As regras ficam no core (home-inicio.ts); aqui só desenha.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { Icon } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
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

/** Caminho de evolução (#431: grade que quebra em linhas, sem rolagem escondida), marcos feitos com data, o próximo destacado e cada pendente leva à tela certa. */
export function Caminho({ marcos }: { marcos: C.Marco[] }) {
  const prox = marcos.find((m) => m.proximo), feitos = marcos.filter((m) => m.feito).length;
  return <Cartao vidro cls="hm-caminho">
    <div class="row between wrapx" style="gap:8px"><h2>O caminho até aqui</h2><span class="small sub num">{feitos} de {marcos.length}</span></div>
    <ol class="hm-marcos" aria-label="Marcos da sua evolução">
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
