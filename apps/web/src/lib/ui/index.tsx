// Componentes básicos: ícone, cartão, chip, segmento, stepper (e o reexport do toast).
import type { ComponentChildren, JSX } from "preact";
import { fmt } from "../util.ts";

export const Icon = ({ id, cls = "", style }: { id: string; cls?: string; style?: string | JSX.CSSProperties }) =>
  <svg class={`i ${cls}`} style={style} aria-hidden="true"><use href={`#i-${id}`} /></svg>;

export const Card = ({ children, cls = "", ...rest }: { children?: ComponentChildren; cls?: string } & JSX.HTMLAttributes<HTMLDivElement>) =>
  <div class={`card ${cls}`} {...rest}>{children}</div>;

export const Chip = ({ on, onClick, children, label }: { on?: boolean; onClick?: () => void; children: ComponentChildren; label?: string }) =>
  <button type="button" class="chip" aria-pressed={on == null ? undefined : on} onClick={onClick} aria-label={label}>{children}</button>;

/** Segmento: opções [valor, rótulo]; compara por JSON para aceitar número/booleano. */
export function Seg<T>({ opts, value, onPick, label, cls = "" }: { opts: [T, string][]; value: T | null; onPick: (v: T) => void; label?: string; cls?: string }) {
  return <div class={`seg ${cls}`} role="group" aria-label={label}>
    {opts.map(([v, l]) => <button type="button" key={String(v)} aria-pressed={JSON.stringify(v) === JSON.stringify(value)} onClick={() => onPick(v)}>{l}</button>)}
  </div>;
}

/** `value` null = ainda não respondido (#71): mostra "—" e o 1º toque começa de um valor do meio (quem chama decide).
 *  Versão com digitação do número (#198): `stepper-digitar.tsx` (fora do JS inicial, orçamento #64). */
export const Stepper = ({ value, step, unit = "", onStep }: { value: number | null; step: number; unit?: string; onStep: (d: number) => void }) =>
  <span class="stepper"><button type="button" aria-label="menos" onClick={() => onStep(-step)}>−</button>
    <span class="num">{value == null ? "—" : <>{fmt(value, step < 1 ? 1 : 0)}{unit}</>}</span>
    <button type="button" aria-label="mais" onClick={() => onStep(step)}>+</button></span>;

// toast: mora em lib/aviso (#452); este reexport mantém os imports antigos (`import { toast } from "…/ui/index.tsx"`) valendo
export { toast, Toast } from "../aviso/toast.tsx";
