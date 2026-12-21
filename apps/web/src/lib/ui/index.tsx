// Componentes básicos: ícone, chip, segmento, stepper (e o reexport do toast). Botão, cartão, linha, painel e barra: ./botao.tsx, ./cartao.tsx, ./linha.tsx, ./painel.tsx, ./barra.tsx (#504).
import type { ComponentChildren, JSX } from "preact";
import { useRef } from "preact/hooks";
import { fmt } from "../util.ts";
import { useDesliza } from "./desliza.ts";
import { ALIAS, DO_SPRITE, LUCIDE } from "./lucide/index.tsx";

/** Ícone (#559): desenho Lucide (./lucide) inline, num ponto só; o id antigo do sprite vira nome Lucide por ALIAS. `proprio` (barra e
 *  lateral, D-02: ícones de navegação aprovados) e os ids de DO_SPRITE mantêm o desenho do Ciclo do sprite (index.html). Id sem
 *  equivalente cai no sprite. O CSS de `svg.i` (tamanho, traço, cor) vale igual nos dois. */
export const Icon = ({ id, cls = "", style, proprio = false }: { id: string; cls?: string; style?: string | JSX.CSSProperties; proprio?: boolean }) => {
  const nome = ALIAS[id] ?? id, d = !proprio && !DO_SPRITE.has(id) && Object.hasOwn(LUCIDE, nome) ? LUCIDE[nome] : null;
  return d
    ? <svg class={`i ${cls}`} style={style} viewBox="0 0 24 24" data-i={id} aria-hidden="true" focusable="false">{d}</svg>
    : <svg class={`i ${cls}`} style={style} data-i={id} aria-hidden="true"><use href={`#i-${id}`} /></svg>;
};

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

// toast: mora em lib/aviso (#452); este reexport mantém os imports antigos (`import { toast } from "…/ui/index.tsx"`) valendo
export { toast, Toast } from "../aviso/toast.tsx";
// #516 Liga (./liga.tsx) e #519 Menu (./menu.tsx): importe direto do arquivo, fora do JS inicial (como botao.tsx)
// #481 Escolha (./escolha.tsx) e TopoPassos (./topo-passos.tsx): importe direto do arquivo, fora do JS inicial
// #557 TituloSeletor (./titulo-seletor.tsx): importe direto do arquivo, fora do JS inicial (usa o Menu)
