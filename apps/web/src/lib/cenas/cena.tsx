// #654 Peça base das cenas dos Primeiros passos: palco de altura fixa, linha do tempo em CSS e `onFim`.
// O CSS desenha o quadro final e as animações partem do começo: "final" (pular, reduzir movimento ou já vista) só desliga a animação.
// O palco é uma imagem com uma frase; o miolo fica fora do leitor de tela.
//
// Contrato para quem usa (#655):
// - a cena conta como vista quando termina ou é pulada (não ao montar), e vale enquanto o app está aberto;
// - `onFim` dispara uma única vez, quando ela termina ou é pulada; com "reduzir movimento", na hora (só na 1ª vez);
// - já vista: abre no quadro final e NÃO chama `onFim` (assim o "Voltar" nunca empurra a pessoa para a frente).
//   Pergunte `cenaVista(id)` antes de montar para saber se deve esperar o `onFim` ou só mostrar o botão de seguir.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { Botao } from "../ui/botao.tsx";
import { CENA_MS, RITMO_PECA } from "./dados.ts";
import "./cenas.css";

export type CenaId = "sua-ia" | "sua-semana" | "em-casa" | "seu-foco";
const vistas = new Set<CenaId>();
/** A cena já terminou ou foi pulada nesta visita? */
export const cenaVista = (id: CenaId) => vistas.has(id);
/** Os testes esquecem a visita entre um caso e outro. */
export const esquecerVisita = () => vistas.clear();

const reduzido = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const economico = () => document.documentElement.getAttribute("data-graf") === "eco";

/** Atraso da peça na linha do tempo (o CSS multiplica pelo ritmo do nível). */
export const em = (ms: number) => ({ "--d": `${ms}ms` });

export type PropsCena = { onFim?: () => void; /** recebe o texto alternativo ao entrar, para quem quiser anunciar */ onFrase?: (frase: string) => void;
  /** "Ver de novo" começou: quem espera o fim desarma o que tinha, e `onFim` volta a disparar quando a repetição terminar */ onRever?: () => void };

/** `nome` completa o botão para o leitor de tela: "Ver de novo a cena <nome>". */
export function Cena({ id, nome, frase, onFim, onFrase, onRever, children }: PropsCena & { id: CenaId; nome: string; frase: string; children: ComponentChildren }) {
  const [parada] = useState(reduzido);
  const [jaVista] = useState(() => vistas.has(id));
  const [fim, setFim] = useState(parada || jaVista);
  const [vez, setVez] = useState(0);
  const avisado = useRef(jaVista), aviso = useRef(onFim);
  aviso.current = onFim;
  useLayoutEffect(() => {
    if (!fim) {
      const t = setTimeout(() => setFim(true), economico() ? CENA_MS.eco : CENA_MS.alto);
      return () => clearTimeout(t);
    }
    vistas.add(id);
    if (!avisado.current) { avisado.current = true; aviso.current?.(); }
  }, [fim, vez]);
  useLayoutEffect(() => { onFrase?.(frase); }, [frase]);
  const pular = () => setFim(true);
  const rever = () => { setVez(vez + 1); setFim(false); if (onRever) { avisado.current = false; onRever(); } };
  const botao = fim ? "Ver de novo" : "Pular";
  return <figure class="cena" style={{ "--cn-peca": RITMO_PECA }} data-cena={id} data-estado={fim ? "final" : "tocando"}>
    <div class="cena-palco" role="img" aria-label={frase} onClick={pular}>
      <div class="cena-tela" key={vez} aria-hidden="true">{children}</div>
    </div>
    {!parada && <div class="cena-pe"><Botao v="texto" aria-label={`${botao} a cena ${nome}`} onClick={fim ? rever : pular}>{botao}</Botao></div>}
  </figure>;
}
