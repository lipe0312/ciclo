// #423 Figura Esporo do mapa de dor (frente e/ou costas). Sem toque: só pinta as marcadas (resumo, Evolução #424). Com `onEscolha`:
// o toque passa pelo teste preciso (centro + anel de 12 px, ./esporo-geo.ts) e cada porção/articulação também é botão de teclado.
// A cor nunca é o único sinal: o nome e o nível vêm escritos na lista e no rótulo de acessibilidade.
import { ANEL_PX, FORMAS, NIVEL_DOR, anel, escolherAlvo, type Escolha, type VistaFig } from "./esporo-geo.ts";
import { REGION_BY_ID } from "@ciclo/core";
import "./esporo.css";

export type { Escolha, VistaFig } from "./esporo-geo.ts";

interface Props {
  vistas: VistaFig[];
  /** região → intensidade 1..3 */
  dor: Record<string, number>;
  sel?: string | null;
  /** Toque/teclado: a escolha e a altura do toque dentro do desenho (px), para o seletor aparecer ali. */
  onEscolha?: (e: Escolha, y: number) => void;
  rotulo: string;
  cls?: string;
  /** #528 o que a intensidade 1..3 quer dizer para o leitor de tela quando não é dor (ex.: volume da semana). Sem isso, "dor leve/média/forte". */
  nivel?: (d: number) => string;
  /** Escreve "Frente" e "Costas" embaixo de cada figura. */
  legenda?: boolean;
}

const nomeAria = (id: string, d?: number, nivel?: (d: number) => string) => `${REGION_BY_ID[id]?.nm ?? id}${d ? `: ${nivel ? nivel(d) : `dor ${NIVEL_DOR[d]}`}` : ""}`;

function Figura({ v, dx, p }: { v: VistaFig; dx: number; p: Props }) {
  const toque = !!p.onEscolha;
  const tecla = (id: string) => (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget as SVGGraphicsElement, svg = el.ownerSVGElement;
    p.onEscolha!({ tipo: "um", id }, svg ? el.getBoundingClientRect().bottom - svg.getBoundingClientRect().top : 0);
  };
  const alvo = (id: string, d?: number) => (toque ? { role: "button" as const, tabIndex: 0, "aria-label": nomeAria(id, d, p.nivel), "aria-pressed": p.sel === id, onKeyDown: tecla(id) } : {});
  return <g transform={dx ? `translate(${dx} 0)` : undefined} data-vista={v}>
    <circle class="cp-cab" cx="60" cy="22" r="12" />
    <circle class="cp-ext" cx="29" cy="113" r="4" /><circle class="cp-ext" cx="91" cy="113" r="4" />
    <ellipse class="cp-ext" cx="50" cy="210" rx="5" ry="3.5" /><ellipse class="cp-ext" cx="70" cy="210" rx="5" ry="3.5" />
    {FORMAS[v].map((f) => {
      const d = p.dor[f.id], cls = `${d ? ` cp-dor cp-d${d}` : ""}${p.sel === f.id ? " cp-sel" : ""}`;
      return f.tipo === "porcao"
        ? <g key={f.id} class={`cp${cls}`} data-k={f.id} {...alvo(f.id, d)}><path class="cp-f" d={f.d} /></g>
        : <g key={f.id} class={`cp-j${cls}`} data-k={f.id} {...alvo(f.id, d)}>
          <circle class="cp-jt" cx={f.c[0]} cy={f.c[1]} r={f.r} /><circle class="cp-jf" cx={f.c[0]} cy={f.c[1]} r={d ? 6 : f.rDentro} /></g>;
    })}
    {p.legenda && <text class="cp-lado" x="60" y="226" text-anchor="middle">{v === "frente" ? "Frente" : "Costas"}</text>}
  </g>;
}

export function CorpoEsporo(p: Props) {
  const dois = p.vistas.length === 2;
  // Um lado por vez quando tocável: o toque vira coordenada da figura e passa pelo teste preciso.
  const clique = (e: MouseEvent) => {
    const svg = e.currentTarget as SVGSVGElement, g = svg.querySelector<SVGGElement>("g[data-vista]");
    const m = g?.getScreenCTM?.(); if (!m || !p.onEscolha) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const r = escolherAlvo(anel(pt.x, pt.y, ANEL_PX / (m.a || 1)), FORMAS[p.vistas[0]]);
    p.onEscolha(r, e.clientY - svg.getBoundingClientRect().top);
  };
  return <svg class={`corpo est-esporo${p.cls ? " " + p.cls : ""}`} viewBox={`0 0 ${dois ? 250 : 120} 230`}
    role={p.onEscolha ? "group" : "img"} aria-label={p.rotulo} onClick={p.onEscolha ? clique : undefined}>
    {p.vistas.map((v, i) => <Figura key={v} v={v} dx={i * 130} p={p} />)}
  </svg>;
}
