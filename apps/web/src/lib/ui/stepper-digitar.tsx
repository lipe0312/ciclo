// #198 Stepper com número digitável: tocar no número abre edição por teclado (vírgula ok) dentro de [min, max];
// Enter/blur confirma, Esc cancela. Fica fora de `index.tsx` para não pesar no JS inicial (orçamento #64).
import { useRef, useState } from "preact/hooks";
import { fmt } from "../util.ts";

export function StepperDigitar({ value, step, unit = "", onStep, digitar, sugerido }: { value: number | null; step: number; unit?: string; onStep: (d: number) => void;
  digitar: { label: string; min: number; max: number; onSet: (v: number) => void }; sugerido?: boolean }) {
  const [txt, setTxt] = useState<string | null>(null); // null = só mostra
  const [erro, setErro] = useState(false);
  const esc = useRef(false); // Esc desmonta o campo: o blur que vem junto não pode confirmar
  const mostra = value == null ? "—" : `${fmt(value, step < 1 ? 1 : 0)}${unit}`;
  const fim = () => (setTxt(null), setErro(false));
  function ok() {
    const n = Number(txt?.trim().replace(",", "."));
    if (!txt?.trim() || !(n >= digitar.min && n <= digitar.max)) return setErro(true);
    digitar.onSet(Math.round(n * 1000) / 1000); fim();
  }
  return <span class="stepper"><button type="button" aria-label="menos" onClick={() => onStep(-step)}>−</button>
    {txt == null
      ? <button type="button" class={`num stepper-val${sugerido ? " sug" : ""}`} aria-label={`${digitar.label}: ${mostra}`} onClick={() => (esc.current = false, setTxt(value == null ? "" : String(value).replace(".", ",")))}>{mostra}</button>
      : <input class="num stepper-in" type="text" inputMode="decimal" autoFocus aria-label={digitar.label} aria-invalid={erro || undefined} value={txt}
        onInput={(e) => (setTxt(e.currentTarget.value), setErro(false))} onBlur={() => (esc.current || erro || !txt.trim() ? fim() : ok())}
        onKeyDown={(e) => { if (e.key === "Enter") (e.preventDefault(), ok()); else if (e.key === "Escape") (esc.current = true, fim()); }} />}
    <button type="button" aria-label="mais" onClick={() => onStep(step)}>+</button></span>;
}
