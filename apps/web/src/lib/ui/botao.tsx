// #504 Botão e botão de ícone: a peça única de toque do app (tirada do preview d01). Tela nenhuma cria botão próprio: importa daqui.
//   <Botao v="pri" grande cheio onClick={…}>Começar treino</Botao>      <Botao href="#comida" v="texto">Ver tudo</Botao>
//   <BotaoIcone icone="x" rotulo="Fechar" onClick={…} />                  (sempre redondo, 44 px; aria-label = rotulo)
// #517 (docs/design/decisao-motion-video-feedback.md):
//   <Botao v="perigo" segurar={apagar} onClick={armar}>Apagar</Botao>   segurar 800 ms confirma; o toque segue o onClick (a alternativa)
//   <Botao progresso={p}>Escolher PDF</Botao>                             p: fração real 0–1, "pronto" (check + Pronto) ou null (parado)
import type { ComponentChildren, JSX, Ref } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./index.tsx";
import { toast } from "../aviso/toast.tsx";
import type { Segurador } from "./segurar.ts";
import "./ui.css";

import { classeBotao, type BaseBotao } from "./classes.ts";
import { hrefSeguro } from "./href.ts";
export { classeBotao, type BaseBotao, type VarBotao } from "./classes.ts";

/** Progresso do botão: fração real (0 a 1), "pronto" ou null. Nunca um número inventado (fracaoHonesta no core). */
export type Progresso = number | "pronto" | null;

type Comum = BaseBotao & {
  children?: ComponentChildren;
  /** para devolver o foco (a folha volta para quem a abriu) */
  refEl?: Ref<HTMLElement>;
  /** grava em andamento: aria-busy, não toca de novo e mostra o pulso */
  carregando?: boolean;
  /** desabilitado com motivo: fica apagado e, ao tocar, explica por que (o toque nunca morre calado) */
  motivo?: string | false | null;
  /** #517 segurar para confirmar: enche enquanto segura e confirma no fim; soltou antes, volta tudo. O clique comum (toque curto,
   *  teclado, leitor de tela) segue para o onClick, que tem de ser a alternativa (ex.: os 2 toques do perigo). Desliga com reduzir movimento. */
  segurar?: () => void;
  /** Mudou o valor: o segurar em curso é cancelado (ex.: a janela dos 2 toques expirou e o botão desarmou). */
  segurarChave?: unknown;
  /** #517 botão que vira progresso: enche pela fração real e volta a ser botão com "Pronto", sem mudar de tamanho. */
  progresso?: Progresso;
};
type PropsBotao = Comum & (
  | ({ href: string } & Omit<JSX.AllHTMLAttributes<HTMLAnchorElement>, "href" | "class" | "className">)
  | ({ href?: undefined } & Omit<JSX.AllHTMLAttributes<HTMLButtonElement>, "class" | "className">)
); // a classe extra vai em `cls` (class/className não existem aqui: nada some em silêncio)

/** #543 O gesto de segurar (segurar.ts) e o CSS do segurar/progresso (botao-motion.css) baixam à parte, só quando um botão pede (fora do JS inicial).
 *  Antes de chegarem, o botão já tem a classe e o markup certos e o toque comum segue o onClick (que é a alternativa de qualquer jeito). */
type Motion = typeof import("./botao-motion.ts");
let motion: Motion | null = null, baixando: Promise<unknown> | null = null;
function useMotion(quer: boolean): Motion | null {
  const [, re] = useState(0);
  useEffect(() => {
    if (!quer || motion) return;
    baixando ??= import("./botao-motion.ts").then((m) => { motion = m; }, () => { baixando = null; }); // sem sinal: segue como toque comum
    void baixando.then(() => { if (motion) re((x) => x + 1); });
  }, [quer]);
  return quer ? motion : null;
}

/** O preenchimento e o "Pronto" do botão que vira progresso. Para o <label> de arquivo (que usa `classeBotao`), ponha a classe
 *  `com-enche` no label e o rótulo dentro de <span class="botao-rot">. */
export const EncheBotao = ({ p }: { p: Progresso }) => { useMotion(true); return <>
  <span class={`botao-enche${typeof p === "number" ? " on" : ""}`} style={`--enche:${typeof p === "number" ? p : 0}`} aria-hidden="true" />
  {p === "pronto" && <span class="botao-estado"><Icon id="check" />Pronto</span>}
</>; };

export function Botao({ v, grande, cheio, cls, carregando, motivo, refEl, segurar, segurarChave, progresso, children, ...rest }: PropsBotao) {
  const b = rest as JSX.AllHTMLAttributes<HTMLElement>, link = b.href != null, T = (link ? "a" : "button") as unknown as "div";
  const travado = !!(motivo || carregando || b.disabled);
  const quer = useRef(segurar); quer.current = segurar;
  const pode = useRef(false); pode.current = !!segurar && !travado; // lido na hora de confirmar: travou no meio, não confirma
  const seg = useRef<Segurador | null>(null);
  const m = useMotion(!!segurar || progresso !== undefined);
  if (segurar && m && !seg.current) seg.current = m.criaSegurar(() => quer.current?.(), { pode: () => pode.current });
  useEffect(() => () => seg.current?.solta(), []);
  useEffect(() => { seg.current?.interrompe(); }, [travado, !!segurar, segurarChave]); // travou, desligou ou desarmou: o gesto em curso cai
  const s = segurar && !travado ? seg.current : null, prog = progresso !== undefined;
  const extra = `${segurar && !travado ? " segura" : ""}${prog ? ` com-enche${progresso === "pronto" ? " pronto" : ""}` : ""}`;
  const p = { ...b, type: link ? undefined : b.type ?? "button", href: hrefSeguro(b.href as string | undefined), ref: refEl, class: classeBotao({ v, grande, cheio, cls: `${cls ?? ""}${extra}`.trim() || undefined }),
    "aria-busy": carregando || undefined, "aria-disabled": motivo || (link && (carregando || b.disabled)) ? true : b["aria-disabled"], disabled: !motivo && (carregando || b.disabled),
    // link travado não navega: só explica o motivo (o <a> não tem disabled)
    onClick: travado ? (e: Event) => { e.preventDefault(); if (motivo) toast(motivo); }
      : s ? (e: Event) => { if (!s.clique(e)) (b.onClick as ((e: Event) => void) | undefined)?.(e); } : b.onClick,
    ...(s && { onPointerDown: (e: PointerEvent) => s.desce(e), onPointerMove: (e: PointerEvent) => s.move(e), onPointerUp: (e: PointerEvent) => s.sobe(e),
      onPointerCancel: () => s.cancela(), onPointerLeave: () => s.cancela(), onContextMenu: (e: Event) => e.preventDefault() }) };
  return <T {...(p as unknown as JSX.HTMLAttributes<HTMLDivElement>)}>{prog ? <><span class="botao-rot">{children}</span><EncheBotao p={progresso} /></> : children}</T>;
}

type PropsIcone = { rotulo: string; icone?: string; pri?: boolean; cls?: string; children?: ComponentChildren; refEl?: Ref<HTMLElement> } & (
  | ({ href: string } & Omit<JSX.AllHTMLAttributes<HTMLAnchorElement>, "href" | "aria-label" | "class" | "className">)
  | ({ href?: undefined } & Omit<JSX.AllHTMLAttributes<HTMLButtonElement>, "aria-label" | "class" | "className">)
);
/** Botão só de ícone: ×, ⋯, voltar, tema, enviar (`pri`). Sempre redondo e com 44 px de alvo; o rótulo vira o nome para o leitor de tela. */
export function BotaoIcone({ rotulo, icone, pri, cls, children, refEl, ...rest }: PropsIcone) {
  const b = rest as JSX.AllHTMLAttributes<HTMLElement>, link = b.href != null, T = (link ? "a" : "button") as unknown as "div";
  const p = { ...b, type: link ? undefined : b.type ?? "button", href: hrefSeguro(b.href as string | undefined), ref: refEl, class: `botao-icone${pri ? " pri" : ""}${cls ? ` ${cls}` : ""}`, "aria-label": rotulo };
  return <T {...(p as unknown as JSX.HTMLAttributes<HTMLDivElement>)}>{children ?? (icone && <Icon id={icone} />)}</T>;
}
