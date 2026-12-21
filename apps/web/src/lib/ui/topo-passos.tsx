// #481 TopoPassos (D-06, peça nova): Voltar à esquerda, "Rótulo · N de M" com M segmentos no meio e Pular à direita.
// M muda com as respostas (caminho adaptativo): o segmento atual fica pela metade, os anteriores cheios. Serve a qualquer
// fluxo de passos (Perfil de treino, assistentes).
//   <TopoPassos n={2} total={9} onVoltar={…} pular={{ texto: "Pular", rotulo: "Pular por agora", onClick: … }} />
import { Botao, BotaoIcone } from "./botao.tsx";
import "./topo-passos.css";

export type PularPassos = { texto: string; rotulo?: string; onClick?: () => void; href?: string; disabled?: boolean };

export function TopoPassos({ n, total, rotulo = "Passo", onVoltar, voltarRotulo = "Voltar", voltarDesligado, pular }: {
  n: number; total: number; rotulo?: string; onVoltar?: () => void; voltarRotulo?: string; voltarDesligado?: boolean; pular?: PularPassos;
}) {
  const t = Math.max(1, total), i = Math.min(Math.max(1, n), t);
  return <header class="topo-passos">
    <BotaoIcone rotulo={voltarRotulo} icone="back" onClick={onVoltar} disabled={voltarDesligado || !onVoltar} />
    <div class="tp-prog">
      <p class="kicker tp-rot">{rotulo} · <span class="num">{i} de {t}</span></p>
      <div class="tp-segs" role="progressbar" aria-label={`${rotulo}: ${i} de ${t}`} aria-valuemin={1} aria-valuemax={t} aria-valuenow={i}>
        {Array.from({ length: t }, (_, k) => <i key={k} class={k < i - 1 ? "on" : k === i - 1 ? "agora" : undefined} />)}
      </div>
    </div>
    {pular ? <Botao v="texto" cls="tp-pular" href={pular.href} onClick={pular.onClick} disabled={pular.disabled} aria-label={pular.rotulo}>{pular.texto}</Botao> : <span />}
  </header>;
}
