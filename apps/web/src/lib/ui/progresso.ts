// #517 Passo 6 do vídeo · o estado do botão que vira progresso: `de(feito, total)` enche pela fração real (sem total, fica null e quem
// chama usa `carregando`), `pronto()` mostra o check com "Pronto" por 1,2 s e o botão volta a ser botão. Uso: `<Botao progresso={p.valor}>`.
import { useEffect, useRef, useState } from "preact/hooks";
import { PROGRESSO, fracaoHonesta } from "@ciclo/core";
import type { Progresso } from "./botao.tsx";

export function useProgresso() {
  const [valor, set] = useState<Progresso>(null);
  const t = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(t.current), []);
  return {
    valor,
    de: (feito: number, total: number) => { clearTimeout(t.current); set(fracaoHonesta(feito, total)); },
    pronto: () => { clearTimeout(t.current); set("pronto"); t.current = setTimeout(() => set(null), PROGRESSO.prontoMs); },
    zera: () => { clearTimeout(t.current); set(null); },
  };
}
