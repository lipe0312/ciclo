// #404/#431 Medidores da Hoje: o tubo de água e as 7 barras do detalhe de uma métrica. Vieram de screens/hoje/met-grafico.tsx sem mudar
// o desenho. O nível sobe por translate e as barras crescem por scaleY (a mola e o atraso vêm de quem usa); CSS em ./medidor.css.
import "./medidor.css";

/** Tubo de água: o nível sobe por translate (0 a 100) e, no Alto, a ondinha da borda anda (só translate). */
export const Agua = ({ pct, rotulo, grande }: { pct: number; rotulo: string; grande?: boolean }) =>
  <span class={`met-agua${grande ? " grande" : ""}`} role="img" aria-label={rotulo}>
    <span class="met-nivel" style={`--p:${pct}`}>
      {pct > 0 && <svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 Q15 0 30 6 T60 6 T90 6 T120 6 V12 H0Z" /></svg>}
    </span>
  </span>;

export interface DiaBarra { rotulo: string; valor: string; pct: number; hoje: boolean; vazio: boolean }
/** As 7 barras (do dia mais antigo a hoje). `metaPct` (0 a 100) desenha a linha tracejada da meta. */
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
