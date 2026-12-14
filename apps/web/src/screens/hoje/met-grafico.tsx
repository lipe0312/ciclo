// #404 Peças gráficas dos boxes de métrica da Hoje: anel, barra, tubo de água e as 7 barras do detalhe. São MÍNIMAS e locais: a #419
// (lib/grafico, Sólido arredondado) ainda não está na main. A interface abaixo (props só de apresentação, sem regra) é o ponto de troca:
// quando a #419 entrar, cada função daqui vira uma chamada de lib/grafico com as mesmas props e este arquivo some.
// O preenchimento anima por transform (barra e água) e por dashoffset (anel, como a faixa de anéis da #405); o CSS está em metricas.css.
export interface PecaProps { pct: number; rotulo: string; grande?: boolean }

/** Anel de progresso (0 a 100). `rotulo` descreve para o leitor de tela; o desenho é decorativo. O trilho é um arco que deixa um vão
 *  (≈ 6% do círculo) dos dois lados do preenchimento: cada um só precisa de 3:1 contra o box, nunca um contra o outro (Lume claro: 1,32:1). */
export function Anel({ pct, rotulo, grande }: PecaProps) {
  const inicio = pct + 7, fim = 93, comp = Math.max(0, fim - inicio), cheio = pct <= 0;
  return <svg class={`met-anel${grande ? " grande" : ""}`} viewBox="0 0 100 100" role="img" aria-label={rotulo} style={`--p:${pct};--t0:${cheio ? 0 : inicio};--tl:${cheio ? 100 : comp}`}>
    <circle class="met-anel-t" cx="50" cy="50" r="40" pathLength={100} />
    {pct > 0 && <circle class="met-anel-v" cx="50" cy="50" r="40" pathLength={100} />}
  </svg>;
}

/** Barra horizontal de progresso (0 a 100). */
export const Barra = ({ pct, rotulo }: PecaProps) =>
  <span class="met-barra" role="img" aria-label={rotulo}><span style={`--p:${pct}`} /></span>;

/** Tubo de água: o nível sobe por translate (0 a 100) e, no Alto, a ondinha da borda anda (só translate). */
export const Agua = ({ pct, rotulo, grande }: PecaProps) =>
  <span class={`met-agua${grande ? " grande" : ""}`} role="img" aria-label={rotulo}>
    <span class="met-nivel" style={`--p:${pct}`}>
      {pct > 0 && <svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 Q15 0 30 6 T60 6 T90 6 T120 6 V12 H0Z" /></svg>}
    </span>
  </span>;

export interface DiaBarra { rotulo: string; valor: string; pct: number; hoje: boolean; vazio: boolean }
/** As 7 barras do detalhe (do dia mais antigo a hoje). `metaPct` (0 a 100) desenha a linha tracejada da meta. */
export function BarrasSemana({ dias, metaPct, rotulo }: { dias: DiaBarra[]; metaPct: number | null; rotulo: string }) {
  return <div class="met-sem" role="img" aria-label={rotulo}>
    <div class="met-sem-area">
      {metaPct != null && <span class="met-sem-meta" style={`bottom:${metaPct}%`} />}
      {dias.map((d, i) => <span key={i} class="met-sem-col" style={`--i:${i};--h:${d.pct}`}>
        <span class="met-sem-v num">{d.vazio ? "—" : d.valor}</span>
        <span class={`met-sem-b${d.vazio ? " nada" : ""}${d.hoje ? " hoje" : ""}`} />
      </span>)}
    </div>
    <div class="met-sem-rot" aria-hidden="true">{dias.map((d, i) => <span key={i} class={d.hoje ? "hoje" : undefined}>{d.rotulo}</span>)}</div>
  </div>;
}
