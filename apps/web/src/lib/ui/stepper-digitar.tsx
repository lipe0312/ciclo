// #198 Stepper de litros com número digitável: tocar no número abre edição por teclado (vírgula ok) dentro de [min, max];
// Enter/blur confirma, Esc cancela; valor inválido fica aberto com mensagem. Fora de `index.tsx` (orçamento de JS #64).
import { useEffect, useRef, useState } from "preact/hooks";
import { decidirLitros, fmtLitros } from "./litros.ts";

export function StepperDigitar({ value, step, onStep, digitar, sugerido, semValor }: { value: number | null; step: number; onStep: (d: number) => void;
  digitar: { label: string; min: number; max: number; onSet: (v: number) => void; onInvalido?: (b: boolean) => void }; sugerido?: boolean; semValor?: boolean }) {
  const [txt, setTxt] = useState<string | null>(null); // null = só mostra
  const [erro, setErro] = useState(false);
  const ini = useRef(""), fechou = useRef(false), btn = useRef<HTMLButtonElement>(null), inp = useRef<HTMLInputElement>(null), volta = useRef(false);
  const mostra = value == null ? "—" : `${fmtLitros(value)} L`;
  useEffect(() => { if (txt == null && volta.current) { volta.current = false; btn.current?.focus(); } else if (txt != null) { inp.current?.focus(); inp.current?.select(); } }, [txt == null]);
  const invalido = (b: boolean) => (setErro(b), digitar.onInvalido?.(b));
  const fim = (foco: boolean) => (fechou.current = true, volta.current = foco, setTxt(null), invalido(false));
  function ok(foco: boolean, enter = false) {
    if (txt == null || fechou.current) return;
    const r = decidirLitros(txt, ini.current, { min: digitar.min, max: digitar.max, confirma: !!(sugerido || semValor), enter });
    if (r.acao === "nada") return fim(foco); // sem mudança: não vira registro (Enter sobre sugestão/vazio confirma)
    if (r.acao === "invalido") return invalido(true);
    digitar.onSet(r.n); fim(foco);
  }
  const faixa = `De ${fmtLitros(digitar.min)} a ${fmtLitros(digitar.max)} L`;
  return <span class="stepper-wrap"><span class="stepper"><button type="button" aria-label="menos" onClick={() => onStep(-step)}>−</button>
    {txt == null
      ? <button type="button" ref={btn} class={`num stepper-val${sugerido ? " sug" : ""}`} aria-label={`${digitar.label}: ${mostra}`}
        onClick={() => { fechou.current = false; ini.current = value == null ? "" : fmtLitros(value); setTxt(ini.current); }}>{mostra}</button>
      : <input class="num stepper-in" ref={inp} type="text" inputMode="decimal" autoFocus aria-label={digitar.label} aria-invalid={erro || undefined}
        aria-describedby={erro ? "stepperErro" : undefined} value={txt}
        onInput={(e) => (setTxt(e.currentTarget.value), erro && invalido(false))} onBlur={() => ok(false)}
        onKeyDown={(e) => { if (e.key === "Enter") (e.preventDefault(), ok(true, true)); else if (e.key === "Escape") fim(true); }} />}
    <button type="button" aria-label="mais" onClick={() => onStep(step)}>+</button></span>
    {erro && <span class="tiny stepper-erro" id="stepperErro" role="alert">{faixa}</span>}</span>;
}
