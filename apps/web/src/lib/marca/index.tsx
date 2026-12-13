// Marca Myko Health (D-01 §3.5, B · Esporos): três discos que se sobrepõem (treino, comida, descanso).
// Abaixo de 24 px vira o glifo sólido: três discos separados, uma cor, sem transparência (senão embola).
// As cores vêm do tema (--c1..--c3, --acc-bg); SVG em grade de 100, decorativo (o nome ao lado é o rótulo).
let n = 0;
const D: [number, number][] = [[50, 34], [35.5, 59], [64.5, 59]];

export function Simbolo({ px = 28 }: { px?: number }) {
  if (px < 24) return <svg class="mk-sim mk-glifo" width={px} height={px} viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="29" r="19" /><circle cx="28.5" cy="67" r="17" /><circle cx="71.5" cy="67" r="17" /></svg>;
  const id = `mk${++n}`;
  return <svg class="mk-sim" width={px} height={px} viewBox="0 0 100 100" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75" /><stop offset=".45" stop-color="#fff" stop-opacity="0" /></linearGradient></defs>
    <g class="mk-mistura">{D.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="21" class={`mk-f${i + 1}`} />)}</g>
    {D.map(([x, y], i) => <ellipse key={i} cx={x - 5} cy={y - 9} rx="11" ry="6" fill={`url(#${id})`} />)}
    {D.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="20.4" fill="none" class="mk-rim" stroke-width="1.2" />)}
  </svg>;
}

/** Símbolo + "Myko Health" (nome final, decisão do dono de 12/12). */
export const Marca = ({ cls = "" }: { cls?: string }) =>
  <div class={`brand ${cls}`}><Simbolo px={28} /><span class="wm"><span>Myko</span> <span class="wm-h">Health</span></span></div>;
