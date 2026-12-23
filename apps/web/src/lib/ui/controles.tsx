// #643 Chip e segmento, à parte do ícone (que abre com o app). Importe por ./index.tsx.
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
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
