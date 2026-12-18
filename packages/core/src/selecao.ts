// #516/#519 Motion de seleção (passos do vídeo, docs/design/decisao-motion-video-selecao.md). Regras puras; as peças de
// apps/web/src/lib/ui só aplicam: a aba do Seg que desliza (passo 4), a bolinha do Liga que estica (passo 1) e o menu que nasce
// do botão (passo 7). Aba e menu são navegação/escolha: nunca passam do ponto (M10). Reduzir movimento: troca seca.
import { ECO_CURVA, ECO_MS, MOLAS } from "./molas.ts";
import type { Movimento } from "./dicas.ts";

/** Uma opção na linha do seletor: onde começa e a largura (px, relativos ao seletor). */
export interface Faixa { x: number; w: number }
/** Um quadro da aba: deslocamento (px) a partir da opção nova e a escala horizontal (origem na borda esquerda). */
export interface QuadroAba { x: number; sx: number }

/** Passo 4 · a frente corre `adianta` vezes mais rápido que o resto (as duas bordas seguem a mola slide, ζ 1). */
export const ABA = { adianta: 1.8, quadros: 20 } as const;

/** Mola criticamente amortecida (ζ 1) no instante `s` (segundos), normalizada para terminar em 1 no fim da duração. */
const slide = (s: number): number => {
  const { omega, ms } = MOLAS.slide, x = (t: number) => 1 - (1 + omega * t) * Math.exp(-omega * t);
  return Math.min(1, x(Math.min(s, ms / 1000)) / x(ms / 1000));
};
const r2 = (n: number) => Math.round(n * 100) / 100, r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Quadros da aba indo de `de` para `para`: a borda do lado do destino (a frente) sai primeiro e a outra corre atrás. */
export function quadrosAba(de: Faixa, para: Faixa, n: number = ABA.quadros): QuadroAba[] {
  const dur = MOLAS.slide.ms / 1000, direita = para.x + para.w / 2 >= de.x + de.w / 2, out: QuadroAba[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * dur, tras = slide(t), frente = slide(t * ABA.adianta);
    const kl = direita ? tras : frente, kr = direita ? frente : tras;
    const l = de.x + (para.x - de.x) * kl, r = de.x + de.w + (para.x + para.w - de.x - de.w) * kr;
    out.push(i === n ? { x: 0, sx: 1 } : { x: r2(l - para.x), sx: Math.max(0.01, r4((r - l) / para.w)) });
  }
  return out;
}

/** O que a aba anima agora: Alto = quadros da mola em `linear`; Econômico = só deslizar, curto e sem frente adiantada;
 *  reduzir movimento ou a mesma opção = nada (troca seca). */
export function planoAba(de: Faixa, para: Faixa, m: Movimento): { quadros: QuadroAba[]; ms: number; curva: string } | null {
  if (m.reduzir || (Math.abs(de.x - para.x) < 0.5 && Math.abs(de.w - para.w) < 0.5)) return null;
  if (m.nivel === "eco") return { quadros: [{ x: r2(de.x - para.x), sx: r4(de.w / para.w) }, { x: 0, sx: 1 }], ms: ECO_MS.slide, curva: ECO_CURVA };
  return { quadros: quadrosAba(de, para), ms: MOLAS.slide.ms, curva: "linear" };
}

/** Passo 1 · Liga: no meio do caminho (`meio` da duração) a bolinha estica na direção do movimento e afina na outra; chega redonda. */
export const LIGA = { estica: 1.3, afina: 0.9, meio: 0.4 } as const;

/** Passo 7 · distância mínima do menu às bordas da tela (px). */
export const MENU_MARGEM = 8;
/** Passo 7 · O menu abre para o lado com mais espaço (cima/baixo); na horizontal, alinha com o lado do botão que dá mais espaço e é
 *  preso a 8 px das bordas da tela. `x` é o deslocamento da borda esquerda do menu em relação à do botão; a origem do crescimento
 *  fica no meio do botão, em coordenadas do menu. */
export function posicaoMenu(botao: { x: number; y: number; w: number; h: number }, tela: { w: number; h: number }, largura: number):
  { lado: "cima" | "baixo"; x: number; origem: string } {
  const lado = botao.y + botao.h / 2 > tela.h / 2 ? "cima" : "baixo", centro = botao.x + botao.w / 2;
  const desejada = centro > tela.w / 2 ? botao.x + botao.w - largura : botao.x;
  const esq = Math.max(MENU_MARGEM, Math.min(desejada, tela.w - MENU_MARGEM - largura));
  return { lado, x: r2(esq - botao.x) + 0, origem: `${r2(centro - esq)}px ${lado === "cima" ? "bottom" : "top"}` };
}

/** Teclado no menu (padrão ARIA de menu): setas andam em volta, Home/End vão às pontas. Outra tecla: null. */
export function passoMenu(atual: number, total: number, tecla: string): number | null {
  if (total <= 0) return null;
  if (tecla === "ArrowDown") return atual < 0 ? 0 : (atual + 1) % total;
  if (tecla === "ArrowUp") return atual < 0 ? total - 1 : (atual - 1 + total) % total;
  if (tecla === "Home") return 0;
  if (tecla === "End") return total - 1;
  return null;
}
