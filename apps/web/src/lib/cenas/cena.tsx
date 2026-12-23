// #654 Peça base das cenas dos Primeiros passos: palco de altura fixa, linha do tempo em CSS e `onFim` uma única vez.
// O CSS desenha o quadro final e as animações partem do começo: "final" (pular, reduzir movimento ou já vista) só desliga a animação.
// Toca uma vez por visita (enquanto o app está aberto); o palco é uma imagem com uma frase, o miolo fica fora do leitor de tela.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { Botao } from "../ui/botao.tsx";
import { CENA_MS } from "./dados.ts";
import "./cenas.css";

const vistas = new Set<string>();
/** Os testes esquecem a visita entre um caso e outro. */
export const esquecerVisita = () => vistas.clear();

const reduzido = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const economico = () => document.documentElement.getAttribute("data-graf") === "eco";

/** Atraso da peça na linha do tempo (o CSS multiplica pelo ritmo do nível). */
export const em = (ms: number) => ({ "--d": `${ms}ms` });

export type PropsCena = { onFim?: () => void };

export function Cena({ id, frase, onFim, children }: PropsCena & { id: string; frase: string; children: ComponentChildren }) {
  const [parada] = useState(reduzido);
  const [fim, setFim] = useState(() => parada || vistas.has(id));
  const [vez, setVez] = useState(0);
  const avisado = useRef(false), aviso = useRef(onFim);
  aviso.current = onFim;
  useLayoutEffect(() => {
    vistas.add(id);
    if (!fim) {
      const t = setTimeout(() => setFim(true), economico() ? CENA_MS.eco : CENA_MS.alto);
      return () => clearTimeout(t);
    }
    if (!avisado.current) { avisado.current = true; aviso.current?.(); }
  }, [fim, vez]);
  const pular = () => setFim(true);
  return <figure class="cena" data-cena={id} data-estado={fim ? "final" : "tocando"}>
    <div class="cena-palco" role="img" aria-label={frase} onClick={pular}>
      <div class="cena-tela" key={vez} aria-hidden="true">{children}</div>
    </div>
    <div class="cena-pe">{!parada && <Botao v="texto" onClick={fim ? () => { setVez(vez + 1); setFim(false); } : pular}>{fim ? "Ver de novo" : "Pular"}</Botao>}</div>
  </figure>;
}
