// #587 Estado de poucos dados da Evolução: no lugar do tracinho (ou de uma frase solta), o gráfico que VAI aparecer, desenhado
// como fantasma (pontilhado), com a meta já marcada, uma frase que convida e 1 ação. Linha fantasma (escolha do dono): uma curva
// pontilhada sobe até o alvo, com a meta tracejada e o 1º ponto respirando.
// Movimento: Alto sobe em até 620 ms e o 1º ponto respira 3×; Econômico, 320 ms e parado; reduzir movimento, tudo parado
// (evolucao.css, `.vz`). O desenho é enfeite (aria-hidden): quem lê a tela escuta o título e a frase, que dizem tudo.
import { Botao } from "../../lib/ui/botao.tsx";

const W = 326, H = 124, L = 10, R = 38, BASE = 112, META_Y = 26;
const CURVA = "M14 104 C 66 103 96 90 134 76 S 200 44 268 26";

function Desenho({ meta }: { meta: boolean }) {
  return <svg class="vz-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
    <line class="gr-grade" x1={L} x2={W - R + 4} y1={BASE} y2={BASE} />
    {meta && <><line class="gr-metal" x1={L} x2={W - R + 4} y1={META_Y} y2={META_Y} /><text class="gr-eixo" x={W - R + 8} y={META_Y + 4}>meta</text></>}
    <defs><clipPath id="vz-rev"><rect class="vz-rev" x="0" y="0" width={W} height={H} /></clipPath></defs>
    <path class="vz-curva" d={CURVA} clip-path="url(#vz-rev)" />
    <circle class="vz-alvo" cx="268" cy={META_Y} r="7" />
    <circle class="vz-pulso" cx="14" cy="104" r="5" />
    <circle class="vz-ponto" cx="14" cy="104" r="5" />
  </svg>;
}

/** O estado de poucos dados de um gráfico. `meta` = o texto da meta (ex.: "meta de 3 dias por semana"); sem ele, sem a linha da meta. */
export function VazioGrafico({ titulo, convite, meta, acao }: {
  titulo: string; convite: string; meta?: string; acao?: { label: string; href: string };
}) {
  return <div class="vz">
    <div class="vz-fig"><Desenho meta={!!meta} />
      {meta && <p class="gr-leg tiny"><span><i class="gr-lg meta" aria-hidden="true" />tracejado: {meta}</span></p>}</div>
    <div class="vz-lado"><div class="vz-txt"><p class="vz-t">{titulo}</p><p class="small sub vz-x" role="status">{convite}</p></div>
      {acao && <Botao href={acao.href}>{acao.label}</Botao>}</div>
  </div>;
}

/** A barra de um músculo sem séries na semana (lista de Por músculo): trilho pontilhado até a marca da meta, parado. Vai no lugar da BarraDuasVezes. */
export const FaixaFantasma = ({ semMeta }: { semMeta?: boolean }) => <span class={`gr-v-tri gr-v-um vz-faixa${semMeta ? " sem-meta" : ""}`} style="--meta:100%" aria-hidden="true" />;
