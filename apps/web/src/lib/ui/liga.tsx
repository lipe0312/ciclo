// #516 Passo 1 do vídeo · Liga: o liga/desliga do app (role="switch"). A bolinha corre com a mola slide e, no caminho, estica na
// direção do movimento e afina na outra; chega redonda (LIGA no core, conferido contra liga.css no teste). Só depois do primeiro
// toque anima (abrir a tela não estica nada). Econômico: só corre, curto. Reduzir movimento: troca seca. Alvo de 44 px.
import { useState } from "preact/hooks";
import "./liga.css";

export function Liga({ ligado, rotulo, onMuda, desabilitado = false, ocupado = false, cls = "" }: {
  ligado: boolean; rotulo: string; onMuda?: (novo: boolean, el: HTMLButtonElement) => void; desabilitado?: boolean; ocupado?: boolean; cls?: string;
}) {
  const [mexeu, setMexeu] = useState(false);
  return <button type="button" role="switch" class={`liga ${cls}`} aria-checked={ligado} aria-label={rotulo} disabled={desabilitado}
    aria-disabled={ocupado || undefined} data-mexeu={mexeu ? "" : undefined}
    onClick={(e) => { if (ocupado || desabilitado) return; setMexeu(true); onMuda?.(!ligado, e.currentTarget); }}><span class="liga-bola" /></button>;
}
