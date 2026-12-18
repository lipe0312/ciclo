// #519 Passo 7 do vídeo · Menu que nasce do botão: o menu curto (2 a 6 ações) abre colado no botão, para o lado com mais espaço,
// crescendo de 0,95 a partir do meio do botão (M4: `.entra-popover` com `--origem`) e sai com `.sai-popover` (≈ 70%, M3). Sem quique
// (M10). Fecha no toque fora, no Esc e ao escolher; pelo teclado, setas/Home/End andam e o foco volta ao botão. Itens de 44 px.
// Ações longas ou com texto continuam na folha (openSheet), que já cresce do elemento tocado (#402).
import type { ComponentChildren, VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { DUR, passoMenu, posicaoMenu } from "@ciclo/core";
import { movimento } from "../dicas/index.ts";
import "./menu.css";

export interface ItemMenu { id: string; rotulo: string; icone?: ComponentChildren; onEscolher: () => void }
export interface GatilhoMenu { "aria-haspopup": "menu"; "aria-expanded": boolean; onClick: (e: MouseEvent) => void }
type Pos = ReturnType<typeof posicaoMenu>;

export function Menu({ rotulo, itens, gatilho, cls = "" }: { rotulo: string; itens: ItemMenu[]; gatilho: (p: GatilhoMenu) => VNode; cls?: string }) {
  const [fase, setFase] = useState<"fechado" | "aberto" | "saindo">("fechado");
  const [pos, setPos] = useState<Pos>({ lado: "cima", alinha: "inicio", origem: "22px bottom" });
  const caixa = useRef<HTMLDivElement>(null), menu = useRef<HTMLDivElement>(null), peloTeclado = useRef(false), timer = useRef<number>();
  const botao = () => caixa.current?.querySelector?.<HTMLElement>('[aria-haspopup="menu"]') ?? null;
  const itensEl = () => [...(menu.current?.querySelectorAll?.<HTMLElement>('[role="menuitem"]') ?? [])];

  const fechar = (devolverFoco: boolean) => {
    if (fase !== "aberto") return;
    const ms = movimento().reduzir ? 0 : DUR.sai;
    if (devolverFoco) botao()?.focus?.();
    if (!ms) { setFase("fechado"); return; }
    setFase("saindo"); clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFase("fechado"), ms);
  };
  const abrir = (e: MouseEvent) => {
    const b = botao(), r = b?.getBoundingClientRect?.();
    if (r && typeof innerWidth === "number") setPos(posicaoMenu({ x: r.left, y: r.top, w: r.width, h: r.height }, { w: innerWidth, h: innerHeight }));
    peloTeclado.current = e.detail === 0; // Enter/Espaço no botão: o foco entra no 1º item; no toque, o foco fica onde está
    clearTimeout(timer.current); setFase("aberto");
  };

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (fase !== "aberto") return;
    if (peloTeclado.current) itensEl()[0]?.focus?.();
    const fora = (e: Event) => { if (!caixa.current?.contains?.(e.target as Node)) fechar(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); fechar(true); } };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [fase]);

  const teclas = (e: KeyboardEvent) => {
    if (e.key === "Tab") { fechar(false); return; }
    const lista = itensEl(), i = passoMenu(lista.indexOf(document.activeElement as HTMLElement), lista.length, e.key);
    if (i != null) { e.preventDefault(); lista[i]?.focus?.(); }
  };

  return <div class={`menu-ancora ${cls}`} ref={caixa}>
    {gatilho({ "aria-haspopup": "menu", "aria-expanded": fase === "aberto", onClick: (e) => (fase === "aberto" ? fechar(false) : abrir(e)) })}
    {fase !== "fechado" && <div ref={menu} class={`menu ${fase === "saindo" ? "sai-popover" : "entra-popover"}`} role="menu" aria-label={rotulo}
      data-lado={pos.lado} data-alinha={pos.alinha} style={{ "--origem": pos.origem }} onKeyDown={teclas}>
      {itens.map((it) => <button key={it.id} type="button" role="menuitem" class="menu-item" tabIndex={-1}
        onClick={() => { fechar(peloTeclado.current); it.onEscolher(); }}>{it.icone}{it.rotulo}</button>)}
    </div>}
  </div>;
}
