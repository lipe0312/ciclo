// #519 Passo 7 do vídeo · Menu que nasce do botão: o menu curto (2 a 6 ações) abre colado no botão, para o lado com mais espaço e
// preso a 8 px das bordas, crescendo de 0,95 a partir do meio do botão (M4: `.entra-popover` com `--origem`); sai com `.sai-popover`
// (≈ 70%, M3), já inerte. Sem quique (M10). Padrão menu-button da WAI-ARIA: ao abrir (toque ou teclado), o foco vai ao 1º item; setas,
// Home e End andam; Esc fecha e devolve o foco ao botão; Tab fecha e segue para o próximo da página; tocar fora fecha. Itens de 44 px.
// Ações longas ou com texto continuam na folha (openSheet), que já cresce do elemento tocado (#402).
import type { ComponentChildren, VNode } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { DUR, passoMenu, posicaoMenu } from "@ciclo/core";
import { movimento } from "../dicas/nivel.ts";
import { Lucide } from "./lucide/index.tsx";
import "./menu.css";

/** `marcado` (#557): lista de escolha única (vistas de uma tela); o item vira menuitemradio com aria-checked e o foco abre nele. */
export interface ItemMenu { id: string; rotulo: string; icone?: ComponentChildren; marcado?: boolean; onEscolher: () => void }
export interface GatilhoMenu { "aria-haspopup": "menu"; "aria-expanded": boolean; onClick: (e: MouseEvent) => void }

/** O toque fora só fecha o menu: o clique que vem dele não chega ao que está embaixo (aba, botão). Se o dedo rolou e não houve
 *  clique, o ouvinte sai sozinho em 600 ms. */
function engoleClique() {
  let t = 0;
  const tira = () => { clearTimeout(t); document.removeEventListener("click", engole, true); };
  const engole = (e: Event) => { e.preventDefault(); e.stopPropagation(); tira(); };
  document.addEventListener("click", engole, true);
  t = window.setTimeout(tira, 600);
}

export function Menu({ rotulo, itens, gatilho, cls = "" }: { rotulo: string; itens: ItemMenu[]; gatilho: (p: GatilhoMenu) => VNode; cls?: string }) {
  const [fase, setFase] = useState<"fechado" | "aberto" | "saindo">("fechado");
  const caixa = useRef<HTMLDivElement>(null), menu = useRef<HTMLDivElement>(null), timer = useRef<number>();
  const faseAgora = useRef(fase); faseAgora.current = fase;
  const botao = () => caixa.current?.querySelector?.<HTMLElement>('[aria-haspopup="menu"]') ?? null;
  const itensEl = () => [...(menu.current?.querySelectorAll?.<HTMLElement>('.menu-item') ?? [])];

  const fechar = (devolverFoco: boolean) => {
    if (faseAgora.current !== "aberto") return;
    faseAgora.current = "saindo";
    const ms = movimento().reduzir ? 0 : DUR.sai;
    if (devolverFoco) botao()?.focus?.();
    if (!ms) { setFase("fechado"); return; }
    setFase("saindo"); clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFase("fechado"), ms);
  };
  const abrir = () => { clearTimeout(timer.current); setFase("aberto"); };

  // antes de pintar: mede o menu, prende na tela e põe a origem no meio do botão
  useLayoutEffect(() => {
    const m = menu.current, r = botao()?.getBoundingClientRect?.();
    if (fase !== "aberto" || !m?.style || !r || typeof innerWidth !== "number") return;
    const p = posicaoMenu({ x: r.left, y: r.top, w: r.width, h: r.height }, { w: innerWidth, h: innerHeight }, m.offsetWidth || 240); // 240 = largura mínima do CSS
    m.setAttribute("data-lado", p.lado); m.style.setProperty("--menu-x", `${p.x}px`); m.style.setProperty("--origem", p.origem);
  }, [fase]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (fase !== "aberto") return;
    (itensEl().find((e) => e.getAttribute("aria-checked") === "true") ?? itensEl()[0])?.focus?.();
    const fora = (e: Event) => { if (!caixa.current?.contains?.(e.target as Node)) { fechar(false); engoleClique(); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); fechar(true); } };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [fase]);

  const teclas = (e: KeyboardEvent) => {
    if (e.key === "Tab") { fechar(false); return; } // sem preventDefault: o foco segue para o próximo da página
    const lista = itensEl(), i = passoMenu(lista.indexOf(document.activeElement as HTMLElement), lista.length, e.key);
    if (i != null) { e.preventDefault(); lista[i]?.focus?.(); }
  };
  const saindo = fase === "saindo";

  return <div class={`menu-ancora ${cls}`} ref={caixa}>
    {gatilho({ "aria-haspopup": "menu", "aria-expanded": fase === "aberto", onClick: () => (faseAgora.current === "aberto" ? fechar(false) : abrir()) })}
    {fase !== "fechado" && <div ref={menu} class={`menu ${saindo ? "sai-popover" : "entra-popover"}`} role="menu" aria-label={rotulo}
      inert={saindo || undefined} aria-hidden={saindo || undefined} onKeyDown={saindo ? undefined : teclas}>
      {itens.map((it) => <button key={it.id} type="button" role={it.marcado == null ? "menuitem" : "menuitemradio"} aria-checked={it.marcado ?? undefined} class="menu-item" tabIndex={-1}
        onClick={saindo ? undefined : () => { if (faseAgora.current !== "aberto") return; fechar(true); it.onEscolher(); }}>{it.icone}{it.rotulo}{it.marcado && <Lucide nome="check" tam={20} cls="menu-ok" />}</button>)}
    </div>}
  </div>;
}
