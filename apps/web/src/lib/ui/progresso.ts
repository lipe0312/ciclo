// #517 Passo 6 do vídeo · o estado do botão que vira progresso: `de(feito, total)` enche pela fração real (sem total, fica null e quem
// chama usa `carregando`), `pronto()` mostra o check com "Pronto" por 1,2 s e o botão volta a ser botão. Uso: `<Botao progresso={p.valor}>`.
// Quando a tela segue adiante depois (abre a prévia, troca de passo), `await p.pronto(PROGRESSO.seguirMs)` antes de seguir: o ciclo
// fecha à vista (enche → Pronto) e só então o botão sai de cena.
import { useEffect, useRef, useState } from "preact/hooks";
import { PROGRESSO, fracaoHonesta } from "@ciclo/core";
import type { Progresso } from "./botao.tsx";

export function useProgresso() {
  const [valor, set] = useState<Progresso>(null);
  const t = useRef<ReturnType<typeof setTimeout>>(), fim = useRef<() => void>();
  /** Para o "Pronto" em curso; quem esperava por ele segue (nenhuma promessa fica pendurada). */
  const para = () => { clearTimeout(t.current); const f = fim.current; fim.current = undefined; f?.(); };
  useEffect(() => para, []);
  return {
    valor,
    de: (feito: number, total: number) => { para(); set(fracaoHonesta(feito, total)); },
    /** Mostra o "Pronto" por `ms` e volta a ser botão; a promessa resolve quando o "Pronto" sai. */
    pronto: (ms: number = PROGRESSO.prontoMs) => new Promise<void>((ok) => {
      para(); set("pronto"); fim.current = ok;
      t.current = setTimeout(() => { fim.current = undefined; set(null); ok(); }, ms);
    }),
    zera: () => { para(); set(null); },
  };
}
