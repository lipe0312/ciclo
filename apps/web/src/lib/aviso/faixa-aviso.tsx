// #608 Faixa: o aviso único da Hoje (chave da IA, lembrete do Diário, convite do checkup). Cartão sólido, ícone Lucide solto (sem caixinha),
// UMA linha de texto (que pode ser o próprio link), ação em texto e o × que dispensa. Nenhum aviso usa .pri (o da Hoje é o treino).
// Movimento (faixa-aviso.css): entra por mola (transform/opacity), sai mais curto e recolhe a altura (num fantasma, depois de gravar a dispensa); reduzir movimento vira só fade.
// Não confundir com `Faixa` de lib/faixa (a faixa de vidro do topo: sem rede, perfil mudou): aqui a fachada exporta como FaixaAviso.
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { Icon } from "../ui/index.tsx";
import { Botao, BotaoIcone } from "../ui/botao.tsx";
import { hrefSeguro } from "../ui/href.ts";
import "./faixa-aviso.css";

/** Quanto o fantasma da saída dura: o recolher (--t-sai, até 300 ms) ou, com reduzir movimento, o fade. */
export const SAIDA_MS = 300, SAIDA_REDUZIDA_MS = 150;

export interface AcaoFaixa { rotulo: string; href?: string; onClick?: () => void }
export interface PropsFaixa {
  /** id do <Icon> (Lucide): chat, warn, cal, book, dumb, target… */ icone: string;
  /** a linha de texto; com `href` o texto inteiro é o link (alvo ≥ 44 px) */ texto: ComponentChildren; href?: string;
  /** ações em texto, à direita (ou logo abaixo no 390 px): as 2 primeiras em destaque, as demais em texto secundário (nunca botões empilhados) */ acoes?: AcaoFaixa[];
  /** o ×: `rotulo` é o nome acessível; `fn` grava a dispensa NA HORA do toque (o pai some com a faixa em seguida) */ dispensar?: { rotulo: string; fn: () => void };
  /** `atencao` (consumo da chave perto do teto) pinta o ícone com o tom de atenção; o texto diz o mesmo */ tom?: "info" | "atencao"; cls?: string;
}

const reduz = () => { try { return !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

/** A dispensa é gravada no toque; a saída é animada num fantasma (cópia do nó, inerte) no mesmo lugar, que recolhe e some sozinho.
 *  Assim a faixa pode desmontar na hora (rota mudou, o pai re-renderizou) sem perder a dispensa nem cortar a animação. */
function sairComFantasma(el: HTMLElement | null) {
  const pai = el?.parentNode, copia = el?.cloneNode?.(true) as HTMLElement | undefined;
  if (!el || !pai || !copia) return;
  copia.setAttribute("class", `${copia.getAttribute("class") ?? ""} fav-fantasma`);
  copia.setAttribute("aria-hidden", "true");
  pai.insertBefore(copia, el);
  void copia.offsetHeight; // o recolher parte do estado inicial já desenhado
  copia.setAttribute("class", `${copia.getAttribute("class")} sai`);
  setTimeout(() => copia.remove(), reduz() ? SAIDA_REDUZIDA_MS : SAIDA_MS);
}

/** O × das faixas e do aviso de registro (#668): anima a saída uma vez só e grava a dispensa. `raiz` vai no `.fav-w`. */
export function useDispensa(fn?: () => void) {
  const raiz = useRef<HTMLDivElement>(null), feito = useRef(false);
  const fechar = () => {
    if (feito.current || !fn) return;
    feito.current = true;
    sairComFantasma(raiz.current);
    fn();
  };
  return [raiz, fechar] as const;
}

export function Faixa({ icone, texto, href, acoes, dispensar, tom = "info", cls }: PropsFaixa) {
  const [raiz, fechar] = useDispensa(dispensar?.fn);
  return <div class="fav-w" ref={raiz}>
    <div class="fav-c"><div class={`fav fav-${tom}${acoes?.length ? " fav-ac" : ""}${cls ? ` ${cls}` : ""}`} role="status">
      <div class="fav-m">
        <Icon id={icone} cls="fav-i" />
        {href ? <a class="fav-t fav-l" href={hrefSeguro(href)}>{texto}</a> : <span class="fav-t">{texto}</span>}
      </div>
      {acoes?.length ? <div class="fav-a">{acoes.map((a, i) => <Botao key={a.rotulo} v="texto" cls={i >= 2 ? "fav-sec" : undefined} href={a.href} onClick={a.onClick}>{a.rotulo}</Botao>)}</div> : null}
      {dispensar && <BotaoIcone icone="x" cls="fav-x" rotulo={dispensar.rotulo} onClick={fechar} />}
    </div></div>
  </div>;
}
