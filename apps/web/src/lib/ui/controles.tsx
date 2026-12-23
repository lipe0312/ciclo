// #643 Chip, segmento e stepper, à parte do ícone (que abre com o app). Importe por ./index.tsx.
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { fmt } from "../util.ts";
import { useDesliza } from "./desliza.ts";

export const Chip = ({ on, onClick, children, label }: { on?: boolean; onClick?: () => void; children: ComponentChildren; label?: string }) =>
  <button type="button" class="chip" aria-pressed={on == null ? undefined : on} onClick={onClick} aria-label={label}>{children}</button>;

/** Segmento: opções [valor, rótulo]; compara por JSON para aceitar número/booleano.
 *  `desliza` (#516, passo 4): a marca da opção escolhida desliza até a nova (frente primeiro). Só em troca de vista (abas,
 *  período, métrica); resposta de formulário fica sem (é só estado). */
export function Seg<T>({ opts, value, onPick, label, cls = "", desliza = false }: { opts: [T, string][]; value: T | null; onPick: (v: T) => void; label?: string; cls?: string; desliza?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), chave = JSON.stringify(value) ?? "";
  useDesliza(ref, desliza, chave, desliza ? opts.map(([, l]) => l).join("|") : "");
  return <div class={`seg ${desliza ? "desliza " : ""}${cls}`} role="group" aria-label={label} ref={ref}>
    {desliza && <span class="seg-ind" aria-hidden="true" />}
    {opts.map(([v, l]) => <button type="button" key={String(v)} aria-pressed={JSON.stringify(v) === chave} onClick={() => onPick(v)}>{l}</button>)}
  </div>;
}

/** `value` null = ainda não respondido (#71): mostra "—" e o 1º toque começa de um valor do meio (quem chama decide).
 *  Versão com digitação do número (#198): `stepper-digitar.tsx` (fora do JS inicial, orçamento #64). */
export const Stepper = ({ value, step, unit = "", onStep }: { value: number | null; step: number; unit?: string; onStep: (d: number) => void }) =>
  <span class="stepper"><button type="button" aria-label="menos" onClick={() => onStep(-step)}>−</button>
    <span class="num">{value == null ? "—" : <>{fmt(value, step < 1 ? 1 : 0)}{unit}</>}</span>
    <button type="button" aria-label="mais" onClick={() => onStep(step)}>+</button></span>;
