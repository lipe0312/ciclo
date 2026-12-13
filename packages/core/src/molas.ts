// #401 Molas do kit (bilalgursen/liquid-glass, MIT: SPRINGS, PULL, MORPH do engine.ts) como easing CSS linear() (D-01 §3.4f).
// O navegador interpola a curva: nenhum JS por quadro. `scripts/molas.mjs` grava o CSS em apps/web/src/lib/onda/molas.css.
// M10 (princípios, 13/12, refina §11): navegação e abas não passam do ponto, por isso a lente (slide) usa ζ 1; o quique fica na folha solta
// (gel), no cartão que abre (abre), nos anéis e barras (gráfico) e no apertar (press). M3: a saída (sai) dura ≤ 70% da entrada.
import type { NivelGrafico } from "./graficos.ts";
import { ondaPermitida } from "./graficos.ts";
import { elasticoBorda } from "./dicas.ts";

export interface Mola { omega: number; zeta: number; ms: number; nota: string }

export const MOLAS = {
  slide: { omega: 14, zeta: 1, ms: 620, nota: "a lente indo para a aba nova (SPRINGS.slide; ζ 1 pela M10: navegação sem quique)" },
  press: { omega: 16, zeta: 0.6, ms: 700, nota: "apertar e soltar: botão, chip e stepper a 0,94, box a 0,965 (SPRINGS.press, D-02 §2.9)" },
  gel: { omega: 13, zeta: 0.42, ms: 850, nota: "soltar depois de puxar: volta como gel (PULL.release)" },
  abre: { omega: 16, zeta: 0.58, ms: 800, nota: "folha e box crescendo do elemento tocado (MORPH.cross)" },
  grafico: { omega: 11, zeta: 0.7, ms: 800, nota: "anéis e barras enchendo, passa ~4,6% do ponto" },
  sai: { omega: 30, zeta: 1, ms: 300, nota: "fechar: rápido e sem quicar (MORPH.open)" },
} as const satisfies Record<string, Mola>;
export type NomeMola = keyof typeof MOLAS;

/** Econômico: curva curta sem quique no lugar de todas as molas (D-01 §3.4h), 160 a 320 ms. */
export const ECO_CURVA = "cubic-bezier(.2,.8,.2,1)";
export const ECO_MS: Record<NomeMola, number> = { slide: 200, press: 160, gel: 240, abre: 320, grafico: 320, sai: 200 };

/** Posição de uma mola amortecida (x0 = 0, alvo 1) em `n + 1` pontos ao longo de `ms`. O último ponto é 1 exato. */
export function pontosMola(omega: number, zeta: number, ms: number, n = 64): number[] {
  const dur = ms / 1000, pts: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * dur;
    let x: number;
    if (zeta >= 0.9995) x = 1 - (1 + omega * t) * Math.exp(-omega * t);
    else {
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      x = 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
    }
    pts.push(i === n ? 1 : i === 0 ? 0 : Number(x.toFixed(4)));
  }
  return pts;
}

export const linearCss = (pts: readonly number[]): string => `linear(${pts.map((p) => String(Number(p.toFixed(4)))).join(", ")})`;

/** O conteúdo de molas.css: as molas e as durações no :root e o bloco do Econômico. */
export function cssMolas(): string {
  let css = "/* Gerado por scripts/molas.mjs a partir de packages/core/src/molas.ts (#401). Não editar à mão. */\n:root{\n";
  for (const [k, m] of Object.entries(MOLAS)) css += `  /* ${m.nota} */\n  --mola-${k}:${linearCss(pontosMola(m.omega, m.zeta, m.ms))};\n  --t-${k}:${m.ms}ms;\n`;
  css += "}\n/* Econômico: curto e sem quique */\n:root[data-graf=\"eco\"]{";
  css += (Object.keys(MOLAS) as NomeMola[]).map((k) => `--mola-${k}:${ECO_CURVA};--t-${k}:${ECO_MS[k]}ms`).join(";");
  return css + "}\n";
}

/** A Onda (dois canvas WebGL2) roda só no Alto, sem reduzir movimento, sem reduzir transparência, sem Vidro sólido e com a aba
 *  visível (D-01 §3.4c). Fora disso o motor nem baixa e nenhum contexto WebGL é criado. */
export const ondaLigada = (a: { nivel: NivelGrafico; reduzirMovimento: boolean; reduzirTransparencia?: boolean; vidro: string; oculta: boolean }): boolean =>
  ondaPermitida(a.nivel, a.reduzirMovimento) && !a.reduzirTransparencia && a.vidro !== "solido" && !a.oculta;

/** PULL: o vidro apertado segue o dedo por um elástico de até 10 px. */
export const PUXAO_MAX = 10;
/** Quanto o elemento pode andar: os pequenos andam menos (velocidade e alcance pelo tamanho, D-02 §11). */
export const limiteDoPuxao = (lado: number): number => Math.min(PUXAO_MAX, 2 + 0.1 * lado);
/** Elástico assintótico: nunca chega ao limite, mantém o sinal do dedo. */
export const borracha = (d: number, lim: number): number => (d === 0 ? 0 : (1 - 1 / ((Math.abs(d) * 0.55) / lim + 1)) * lim * Math.sign(d));
/** Estica na direção do puxão e afina na outra (volume quase constante). */
export function esticaDoPuxao(dx: number, dy: number, w: number, h: number): { sx: number; sy: number } {
  const max = Math.max(w, h) <= 72 ? 0.2 : 0.12;
  const sx = 1 + Math.min(max, (0.5 * Math.abs(dx)) / Math.max(1, w)), sy = 1 + Math.min(max, (0.5 * Math.abs(dy)) / Math.max(1, h));
  return { sx: sx / Math.sqrt(sy), sy: sy / Math.sqrt(sx) };
}

/** #402 dica 4: arrastar a folha. Para baixo acompanha o dedo e fecha a partir de 110 px (ou num puxão rápido); para cima resiste: √dy × 3. */
export const FOLHA_FECHA_PX = 110;
export function arrastoFolha(dy: number, velocidade = 0): { y: number; fecha: boolean } {
  if (dy < 0) return { y: elasticoBorda(dy), fecha: false };
  return { y: dy, fecha: dy >= FOLHA_FECHA_PX || (dy > 40 && velocidade > 0.6) };
}
