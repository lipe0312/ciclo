// Folha (bottom sheet). O conteúdo é uma função: re-renderiza junto com o estado.
// #402 Abre e fecha a partir do elemento tocado (View Transition, ./movimento.ts, baixa à parte depois do 1º desenho); sem suporte,
// no Econômico ou antes de o movimento baixar, sobe direto. Variante grande (do topo a 52 px). O fundo recua enquanto aberta (dica 6).
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { Icon } from "../ui/index.tsx";
import "./folha.css";
import { BotaoIcone } from "../ui/botao.tsx";
import { LimiteTela } from "../erro-app/limite.tsx";

type Content = () => VNode | null;
/** `de`: o elemento de onde a folha nasce (padrão: o último toque ou o foco). `grande`: do topo a 52 px até o fim da tela. */
export interface OpcoesFolha { de?: Element | null; grande?: boolean }
type Mov = typeof import("./movimento.ts");
let content: Content | null = null;
let lastFocus: Element | null = null;
let origem: Element | null = null;
let grande = false;
let rerender: () => void = () => {};
let aoFechar: (() => void) | undefined;
let mov: Mov | null = null;
let fechando = false;
let vez = 0; // #757 conteúdo novo na folha limpa o erro do anterior
// o conteúdo é chamado por um componente, não pela própria folha: o limite de erro só pega o que quebra abaixo dele
const Conteudo = ({ c }: { c: Content }) => c();
const sheetEl = () => document.querySelector<HTMLElement>(".sheet");

export function openSheet(c: Content, onClose?: () => void, o: OpcoesFolha = {}) {
  const abrindo = !content;
  const muda = () => { content = c; vez++; aoFechar = onClose; grande = !!o.grande; rerender(); };
  if (!abrindo) { muda(); return; }
  lastFocus = document.activeElement;
  origem = o.de ?? mov?.tocado() ?? lastFocus;
  if (mov) mov.abrir(origem, muda, sheetEl); else muda();
}
export function closeSheet() {
  if (!content || fechando) return; // 2º Esc ou toque no fundo durante o fechamento: nada de novo
  fechando = true;
  const fechar = aoFechar, de = origem, antes = lastFocus;
  // o foco volta ao elemento tocado (tornado focável se preciso); sem ele, a quem tinha o foco
  const muda = () => { fechando = false; content = null; aoFechar = undefined; rerender(); if (!mov?.focar(de)) (antes as HTMLElement | null)?.focus?.({ preventScroll: true }); fechar?.(); };
  if (mov) mov.fechar(de, muda, sheetEl); else muda();
}
export const isSheetOpen = () => !!content;

// #757 o toast com ação (o "Desfazer") fica fora da folha: o foco preso aceita esse botão, e só ele
const doToast = () => document.querySelector<HTMLElement>(".toast.show .toast-acao");
const preso = (el: HTMLElement, x: Node | null) => el.contains(x) || (!!x && x === doToast());

function focaveis(el: HTMLElement) {
  return [...el.querySelectorAll<HTMLElement>("a[href],button,input,select,textarea,summary,[tabindex]")].filter((item) =>
    item.tabIndex >= 0 && !item.matches(":disabled") && item.getClientRects().length && getComputedStyle(item).visibility === "visible");
}

export function Folha({ tick }: { tick: number }) {
  const ref = useRef<HTMLDivElement>(null);
  void tick;
  const open = !!content;
  useLayoutEffect(() => {
    const el = ref.current;
    document.documentElement.classList.toggle("folha-on", open);
    if (open && el && !preso(el, document.activeElement)) (focaveis(el)[0] ?? el).focus({ preventScroll: true });
  });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const el = ref.current;
      if (!content || !el) return;
      // Esc fecha só a folha (o "voltar" da tela vê o defaultPrevented e não sai junto).
      if (e.key === "Escape") { e.preventDefault(); closeSheet(); return; }
      if (e.key !== "Tab" || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
      const toast = doToast(), itens = focaveis(el), passo = e.shiftKey ? -1 : 1;
      if (toast) itens.push(toast);
      const i = itens.indexOf(document.activeElement as HTMLElement), j = i < 0 ? Math.min(passo, 0) : i + passo;
      // fora da lista ou na borda, dá a volta; com o toast (longe da folha no DOM) o navegador não chega sozinho
      if (toast || i < 0 || !itens[j]) { e.preventDefault(); (itens.at(j % itens.length) ?? el).focus(); }
    };
    const foco = (e: FocusEvent) => {
      const el = ref.current;
      if (content && el && !preso(el, e.target as Node)) (focaveis(el)[0] ?? el).focus();
    };
    addEventListener("keydown", tecla);
    document.addEventListener("focusin", foco);
    let solta: (() => void) | undefined, vivo = true;
    const t = setTimeout(() => { void import("./movimento.ts").then((m) => { if (!vivo || !ref.current) return; mov = m; solta = m.ligarArrasto(ref.current, () => closeSheet()); }); }, 300);
    return () => { vivo = false; clearTimeout(t); solta?.(); removeEventListener("keydown", tecla); document.removeEventListener("focusin", foco); };
  }, []);
  return <>
    <div class={`scrim ${open ? "open" : ""}`} onClick={closeSheet} />
    <div ref={ref} class={`sheet ${open ? "open" : ""} ${grande ? "grande" : ""}`} role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabIndex={-1}>
      {open && <span class="grabber alca" aria-hidden="true" />}
      {/* #757 limite próprio: o que quebra dentro da folha aparece nela, com o fechar, e a tela de baixo continua */}
      {content && <LimiteTela chave={String(vez)} folha={<SheetHead kicker="" title="Algo deu errado" />}><Conteudo c={content} /></LimiteTela>}</div>
  </>;
}
export const setSheetRerender = (f: () => void) => { rerender = f; };

/** Cabeçalho padrão de folha: kicker + título + fechar (× sempre visível, 44 px). Arrastar por ele também fecha. */
export const SheetHead = ({ kicker, title }: { kicker: string; title: string }) =>
  <div class="row between start sheet-cab"><div><p class="kicker">{kicker}</p><h2 id="sheetTitle" style="margin-top:4px">{title}</h2></div>
    <BotaoIcone rotulo="Fechar" icone="x" onClick={closeSheet} /></div>;
