// #419 Sparkline no Sólido: linha pequena, ponta redonda, só o último ponto marcado; sem eixos nem balão (o número vem escrito ao lado).
// No pacote inicial (Hoje e Corpo usam): fica pequeno e sem o CSS dos cartões de gráfico.
import { caminhoLinha } from "@ciclo/core/grafico";

export function Sparkline({ values, label, unit = "" }: { values: (number | null)[]; label: string; unit?: string }) {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length < 2) return null;
  const w = 240, h = 56, g = caminhoLinha(values, { w, h, l: 8, r: 8, t: 8, b: 8, min: Math.min(...nums), max: Math.max(...nums) });
  const ult = g.pontos[g.pontos.length - 1];
  return <svg class="spark" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label}: ${nums.join(", ")}${unit}`} preserveAspectRatio="none">
    <path d={g.d} fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
    <circle cx={ult.x} cy={ult.y} r="3.5" fill="var(--acc)" />
  </svg>;
}
