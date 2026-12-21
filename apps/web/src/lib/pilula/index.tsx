// #399 Pílula de navegação flutuante (celular): 4 destinos + Mais, vidro, lente que desliza com mola e se arrasta com o dedo.
// Mantém a classe "bottom" (o Chat e os roteiros e2e medem a barra inferior por ela). No computador a lateral assume (app.css).
// O arrasto da lente (arrasto.ts) baixa à parte depois do primeiro desenho: tocar nos links não depende dele.
import { useEffect, useRef } from "preact/hooks";
import { PILULA, acessoMaisNoTopo } from "../../nav.ts";
import { Icon } from "../ui/index.tsx";
import "./pilula.css";
import { BotaoIcone } from "../ui/botao.tsx";

export function Pilula({ indice }: { indice: number }) {
  const nav = useRef<HTMLElement>(null);
  const lente = useRef<HTMLSpanElement>(null);
  const indiceAtual = useRef(indice); indiceAtual.current = indice;

  useEffect(() => {
    let solta: (() => void) | undefined, vivo = true;
    const t = window.setTimeout(() => {
      void import("./arrasto.ts").then((m) => { if (vivo && nav.current && lente.current) solta = m.ligarArrasto(nav.current, lente.current, PILULA, () => indiceAtual.current); });
    }, 300);
    return () => { vivo = false; clearTimeout(t); solta?.(); };
  }, []);

  return <nav class="bottom pilula vidro" aria-label="Principal" ref={nav}>
    <span class="lente" ref={lente} aria-hidden="true" data-off={indice < 0 ? "" : undefined} style={{ "--i": Math.max(indice, 0) }} />
    {PILULA.map((d, i) => <a key={d.id} href={`#${d.id}`} aria-current={i === indice ? "page" : undefined}>
      <span class="ic-par"><Icon id={d.icon} cls="ic-out" proprio /><Icon id={d.icon} cls="ic-on" proprio /></span>
      <span class="pil-nm">{d.nm}</span>
    </a>)}
  </nav>;
}

/** Primeiros passos pendentes escondem a pílula (tela cheia): o acesso a Mais e Conta fica no topo. */
export const BotaoMais = ({ screen, adm }: { screen: string; adm: boolean }) => acessoMaisNoTopo(screen, adm) ? <BotaoIcone rotulo="Mais opções" icone="more" cls="only-mobile" href="#mais" /> : null;
