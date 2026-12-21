// #404/#431 Anel medidor (0 a 100) das caixas de métrica e do "% do dia" da Hoje. Veio de screens/hoje/met-grafico.tsx sem mudar o desenho.
// O trilho é um arco que deixa um vão (≈ 6% do círculo) dos dois lados do preenchimento: cada um só precisa de 3:1 contra o fundo,
// nunca um contra o outro (Lume claro: 1,32:1). `rotulo` descreve para o leitor de tela; o desenho é decorativo. CSS: ../grafico/medidor.css.
import "../grafico/medidor.css";

export interface PropsMedidor { pct: number; rotulo: string; grande?: boolean; cls?: string }

export function AnelMedidor({ pct, rotulo, grande, cls }: PropsMedidor) {
  const inicio = pct + 7, fim = 93, comp = Math.max(0, fim - inicio), cheio = pct <= 0;
  return <svg class={`met-anel${grande ? " grande" : ""}${cls ? ` ${cls}` : ""}`} viewBox="0 0 100 100" role="img" aria-label={rotulo} style={`--p:${pct};--t0:${cheio ? 0 : inicio};--tl:${cheio ? 100 : comp}`}>
    <circle class="met-anel-t" cx="50" cy="50" r="40" pathLength={100} />
    {pct > 0 && <circle class="met-anel-v" cx="50" cy="50" r="40" pathLength={100} />}
  </svg>;
}
