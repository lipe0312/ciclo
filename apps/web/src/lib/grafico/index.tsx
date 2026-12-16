import { Sparkline } from "./sparkline.tsx";
// Gráficos em SVG/CSS (DESIGN.md): barra = feito + hoje (hachurado) + marca da meta; valor sempre escrito.
export function BarraVolume({ label, done, today = 0, target, max, prio }: { label: string; done: number; today?: number; target: number; max: number; prio?: boolean }) {
  const pct = (v: number) => Math.min(100, (v / max) * 100);
  return <div class="vol num"><span>{label}{prio && <span style="color:var(--acc)"> ●</span>}</span>
    <div class="bar" role="img" aria-label={`${label}: ${done} feitas, ${today} hoje, meta ${target}`}>
      <i class="d" style={{ width: `${pct(done)}%` }} /><i class="t" style={{ left: `${pct(done)}%`, width: `${pct(today)}%` }} /><span class="mk" style={{ left: `${pct(target)}%` }} />
    </div><span class="sub">{done}{today ? `+${today}` : ""}/{target}</span></div>;
}
export const BarraSimples = ({ pct, color }: { pct: number; color?: string }) =>
  <div class="bar"><i class="d" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} /></div>;

/** Linha pequena (Hoje, Corpo): a Sparkline do Sólido arredondado, sem eixos nem balão. Os gráficos completos (Linha, Colunas, BarrasDuasVezes, Anel)
 *  moram em ./solido.tsx e só baixam nas telas lazy. */
export const Linha = ({ values, label, unit }: { values: number[]; label: string; unit?: string }) => <Sparkline values={values} label={label} unit={unit} />;

/** #431 Medidores da Hoje (tubo de água e as 7 barras do detalhe): ./medidor.tsx. */
export { Agua, BarrasSemana, type DiaBarra } from "./medidor.tsx";
