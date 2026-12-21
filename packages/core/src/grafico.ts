// #419 Gráficos "Sólido arredondado" (D-02 §3.1): a conta de cada desenho fica aqui para ter teste; o front (lib/grafico) só pinta.
// TS puro, sem dependência. Valores copiados de myko-design-preview/d02-treino-graficos (d02-graficos.js, d02.css, contraste-d02.js).
import type { NivelGrafico } from "./graficos.ts";

// ---------- subida com mola (D-02 §3.1 item 4) ----------
/** Duração da subida no Alto (--t-gx do preview). */
export const ALTO_SUBIDA_MS = 620;
/** Econômico: 320 ms, curva curta, sem quique e sem escalonar. */
export const ECO_SUBIDA_MS = 320;
/** Escalonamento entre barras e entre cartões (25 a 40 ms). */
export const PASSO_ESCALONA_MS = 25;
export const PASSO_CARTAO_MS = 40;
/** No Alto, o último gráfico termina até aqui (atraso + duração). */
export const ALTO_TETO_MS = 900;

export interface Subida { atrasoMs: number; duracaoMs: number; mola: boolean }
/** Cada peça do gráfico sobe numa etapa: a barra/coluna, o ponto da linha, o traço da linha, o anel e os rótulos/área (fade). */
export type EtapaSubida = "barra" | "ponto" | "traco" | "anel" | "rotulo";
const ALTO_DUR: Record<EtapaSubida, number> = { barra: ALTO_SUBIDA_MS, ponto: 372, traco: ALTO_SUBIDA_MS + 80, anel: ALTO_SUBIDA_MS, rotulo: 300 };
/** Atraso e duração da peça `indice` do cartão `cartao`. Alto: atraso + duração <= 900 ms em toda etapa. Econômico: 320 ms no total,
 *  sem escalonar e sem quique. Reduzir movimento = parado (0 ms). */
export function subida(a: { nivel: NivelGrafico; reduzir: boolean; indice: number; cartao: number; etapa?: EtapaSubida }): Subida {
  if (a.reduzir) return { atrasoMs: 0, duracaoMs: 0, mola: false };
  if (a.nivel === "eco") return { atrasoMs: 0, duracaoMs: ECO_SUBIDA_MS, mola: false };
  const etapa = a.etapa ?? "barra", dur = ALTO_DUR[etapa];
  const base = Math.max(0, a.indice) * PASSO_ESCALONA_MS + Math.max(0, a.cartao) * PASSO_CARTAO_MS;
  const atraso = etapa === "traco" ? 0 : etapa === "anel" ? 80 : etapa === "rotulo" ? base + 200 : base;
  return { atrasoMs: Math.min(atraso, ALTO_TETO_MS - dur), duracaoMs: dur, mola: true };
}

// ---------- geometria ----------
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Coluna com canto só na ponta do dado e base reta. O raio nunca passa da metade da largura nem da altura. */
export function caminhoColuna(x: number, y: number, w: number, h: number, r: number): string {
  const q = Math.min(r, w / 2, h);
  return `M${r1(x)} ${r1(y + h)}V${r1(y + q)}Q${r1(x)} ${r1(y)} ${r1(x + q)} ${r1(y)}H${r1(x + w - q)}Q${r1(x + w)} ${r1(y)} ${r1(x + w)} ${r1(y + q)}V${r1(y + h)}Z`;
}

/** x do ponto `i` de `n` (centro da área útil quando há um só). */
export const xDoIndice = (i: number, n: number, l: number, r: number, w: number): number =>
  n > 1 ? l + (i * (w - l - r)) / (n - 1) : l + (w - l - r) / 2;

export interface MoldeLinha { w: number; h: number; l: number; r: number; t: number; b: number; min: number; max: number }
export interface PontoLinha { i: number; v: number; x: number; y: number }
/** Linha de uma série com buracos: pontos, caminho (cada trecho contínuo começa com "M") e área até a base. */
export function caminhoLinha(values: readonly (number | null)[], m: MoldeLinha): { pontos: PontoLinha[]; d: string; area: string } {
  const n = values.length, base = m.h - m.b, span = m.max - m.min;
  const x = (i: number) => xDoIndice(i, n, m.l, m.r, m.w);
  const y = (v: number) => (span === 0 ? (m.t + base) / 2 : m.t + ((m.max - v) / span) * (base - m.t));
  const pontos: PontoLinha[] = [];
  let d = "", anterior = -2;
  values.forEach((v, i) => {
    if (v == null) return;
    const p = { i, v, x: r1(x(i)), y: r1(y(v)) };
    d += `${anterior === i - 1 ? "L" : "M"}${p.x} ${p.y}`;
    anterior = i;
    pontos.push(p);
  });
  // área só por trecho contínuo: período sem registro não vira subida inventada
  const trechos: PontoLinha[][] = [];
  for (const p of pontos) { const t = trechos[trechos.length - 1]; if (t && t[t.length - 1].i === p.i - 1) t.push(p); else trechos.push([p]); }
  const area = trechos.filter((t) => t.length >= 2)
    .map((t) => `${t.map((p, k) => `${k ? "L" : "M"}${p.x} ${p.y}`).join("")}L${t[t.length - 1].x} ${r1(base)}L${t[0].x} ${r1(base)}Z`).join("");
  return { pontos, d, area };
}

/** `n` marcas igualmente espaçadas, das pontas do intervalo (quem chama arredonda min e max). */
export function ticksDe(min: number, max: number, n: number): number[] {
  if (max <= min || n < 2) return [min];
  return Array.from({ length: n }, (_, i) => r1(min + ((max - min) * i) / (n - 1)));
}

const PASSOS = [1, 2, 2.5, 3, 4, 5, 6, 8, 10];
/** Eixo y com 2 a 4 marcas de números redondos. `zero` (colunas) parte de 0; sem ele (linha) parte do inteiro abaixo do menor valor.
 *  `passoMin` evita marcas de 0,3 em 0,3 quando a série mal varia. `inteiro` (contagem de séries, dias) nunca usa o passo de 2,5 (marcas 0 · 2,5 · 5). */
export function eixoNice(min: number, max: number, o: { zero?: boolean; passoMin?: number; inteiro?: boolean } = {}): { lo: number; hi: number; ticks: number[] } {
  const passoMin = o.passoMin ?? 1;
  const lo0 = o.zero ? 0 : Math.floor(min), topo = Math.max(max, lo0);
  const span = topo - lo0 || 1, raw = span / 2, pot = 10 ** Math.floor(Math.log10(raw));
  const passo = Math.max(passoMin, ((o.inteiro ? PASSOS.filter((m) => m !== 2.5) : PASSOS).find((m) => m * pot >= raw - 1e-9) ?? 10) * pot);
  const k = Math.max(2, Math.ceil((topo - lo0) / passo - 1e-9));
  const ticks = Array.from({ length: k + 1 }, (_, i) => r1(lo0 + i * passo));
  return { lo: lo0, hi: ticks[ticks.length - 1], ticks };
}

/** Rótulos do eixo: com muitas barras, só alguns (a última sempre aparece). */
export function rotuloVisivel(i: number, n: number): boolean {
  const k = n <= 6 ? 1 : n <= 12 ? 2 : Math.ceil(n / 7);
  return (n - 1 - i) % k === 0;
}

export const textoTabelaVazia = (v: number | null | undefined): string | null => (v == null ? "sem registro" : null) as string;

// ---------- toque, régua e teclado ----------
export interface MoldeToque { n: number; l: number; r: number; w: number; faixa: boolean }
/** Índice do ponto (linha) ou da coluna (faixa) sob o x do toque, em unidades do viewBox. Preso ao primeiro e ao último. */
export function indiceDoToque(x: number, m: MoldeToque): number {
  if (m.n <= 1) return 0;
  const util = m.w - m.l - m.r;
  const i = m.faixa ? Math.floor((x - m.l) / (util / m.n)) : Math.round((x - m.l) / (util / (m.n - 1)));
  return Math.max(0, Math.min(m.n - 1, i));
}

/** Setas, Home e End. Sem foco prévio parte do último. Outra tecla = null (não é do gráfico). */
export function moveIndice(atual: number | null, n: number, tecla: string): number | null {
  const i = atual ?? n - 1;
  if (tecla === "Home") return 0;
  if (tecla === "End") return n - 1;
  if (tecla === "ArrowRight") return Math.min(n - 1, i + 1);
  if (tecla === "ArrowLeft") return Math.max(0, i - 1);
  return null;
}

/** Balão centrado no ponto, preso às bordas do gráfico e a 10 px acima dele (nunca acima de -8). */
export function posicaoBalao(a: { x: number; y: number; largura: number; balaoL: number; balaoA: number }): { x: number; y: number } {
  return { x: Math.max(0, Math.min(a.largura - a.balaoL, a.x - a.balaoL / 2)), y: Math.max(-8, a.y - a.balaoA - 10) };
}

// ---------- cores (só os tokens do tema; ver apps/web/src/lib/grafico/grafico.css) ----------
const rgb = (h: string): number[] => { const x = h.replace("#", ""); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
/** Mistura em sRGB; `t` é quanto de `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const A = rgb(a), B = rgb(b);
  return "#" + A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, "0")).join("").toUpperCase();
}
/** 2ª vez = o destaque puxado para o cartão (escala ordinal): quanto de cartão entra na mistura. */
export const G2_MISTURA = { escuro: 0.5, claro: 0.45 } as const;
/** Trilho do anel = o secundário puxado para o cartão (peça de interface: >= 3:1 no cartão nos 5 temas x 2 modos). */
export const G_TRILHO_MISTURA = 0.35;
