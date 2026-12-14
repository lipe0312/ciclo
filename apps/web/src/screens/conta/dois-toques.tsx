// #432 Botão de perigo em 2 toques (regra em ./dois-toques.ts). Armado: troca o rótulo, mostra o motivo e desarma sozinho em 3 s.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { JANELA_MS, tocar } from "./dois-toques.ts";
import type { Pedido } from "./dois-toques.ts";

export function BotaoPerigo({ rotulo, armado, aviso, onConfirmar, disabled, cls = "" }:
  { rotulo: ComponentChildren; armado: string; aviso?: string; onConfirmar: () => void; disabled?: boolean; cls?: string }) {
  const [on, setOn] = useState(false);
  const pedido = useRef<Pedido | null>(null);
  const t = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(t.current), []);
  const clicar = () => {
    const r = tocar(pedido.current, Date.now());
    pedido.current = r.pedido; setOn(!!r.pedido); clearTimeout(t.current);
    if (r.pedido) t.current = setTimeout(() => { pedido.current = null; setOn(false); }, JANELA_MS);
    if (r.confirmou) onConfirmar();
  };
  return <>
    {on && aviso && <p class="small" role="alert">{aviso}</p>}
    <button type="button" class={`btn danger ${on ? "armado" : ""} ${cls}`.trim()} disabled={disabled} onClick={clicar}>{on ? armado : rotulo}</button>
  </>;
}
