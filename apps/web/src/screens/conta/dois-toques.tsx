// #432 Perigo em 2 toques (regra em ./dois-toques.ts). Um só hook: o BotaoPerigo e a troca de e-mail usam o mesmo.
// Armado: o rótulo muda, o motivo aparece e desarma sozinho em 3 s. Enter segurado (auto-repeat) nunca confirma.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { JANELA_MS, consequencia, tocar } from "./dois-toques.ts";
import type { Pedido } from "./dois-toques.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import "../../lib/ui/botao-motion.css"; // #543 o CSS do segurar não vai mais no pacote inicial

export function useDoisToques() {
  const [armado, setArmado] = useState(false);
  const pedido = useRef<Pedido | null>(null);
  const t = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(t.current), []);
  const desarmar = () => { clearTimeout(t.current); pedido.current = null; setArmado(false); };
  /** Registra um toque; true = é o 2º dentro da janela (pode agir). */
  const toque = () => {
    const r = tocar(pedido.current, Date.now());
    pedido.current = r.pedido; setArmado(!!r.pedido); clearTimeout(t.current);
    if (r.pedido) t.current = setTimeout(desarmar, JANELA_MS);
    return r.confirmou;
  };
  /** Tecla segurada repete o clique: o repeat é descartado. */
  const semRepeticao = (e: KeyboardEvent) => { if (e.repeat) e.preventDefault(); };
  return { armado, toque, desarmar, semRepeticao };
}

/** #517 Segurar confirma a intenção e chama o mesmo `onConfirmar` dos 2 toques (Face ID e conferência do servidor seguem iguais).
 *  Enquanto segura, a consequência (o `aviso` sem o "Toque de novo…") aparece embaixo do botão. `semSegurar`: só os 2 toques. */
export function BotaoPerigo({ rotulo, armado, aviso, onConfirmar, disabled, cls = "", nome, direto, semSegurar }:
  { rotulo: ComponentChildren; armado: string; aviso?: string; onConfirmar: () => void; disabled?: boolean; cls?: string; nome?: string; direto?: boolean; semSegurar?: boolean }) {
  const d = useDoisToques(), segura = !direto && !semSegurar;
  return <span class="dois-toques" aria-live="polite">
    {d.armado && aviso && <p class="small" role="alert">{aviso}</p>}
    <Botao v="perigo" cls={`${d.armado ? "armado" : ""} ${cls}`.trim() || undefined} disabled={disabled} aria-label={nome && !d.armado ? nome : undefined}
      onKeyDown={d.semRepeticao} segurar={segura ? () => { d.desarmar(); onConfirmar(); } : undefined} segurarChave={d.armado} // #517 segurar 0,8 s confirma; o toque segue nos 2 toques
      onClick={() => { if (direto || d.toque()) onConfirmar(); }}>{d.armado ? armado : rotulo}</Botao>
    {segura && !d.armado && aviso && <p class="small dt-ao-segurar" aria-hidden="true">{consequencia(aviso)}</p>}
  </span>;
}
