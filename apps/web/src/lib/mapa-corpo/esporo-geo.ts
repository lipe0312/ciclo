// #423 Figura Esporo (D-02 rodada 4, "como veio"): as 26 porções de músculo e as 16 articulações do mapa de dor, frente e costas,
// e o teste de toque preciso (decisao-componentes.md §4.1 passo 3). Só dados e conta, sem DOM: o desenho está em ./esporo.tsx.
// Coordenadas da metade esquerda da imagem (x 0..120, centro 60); a outra metade é o espelho. Os ids são os de `pain.region` (#416).
import { REGION_BY_ID } from "@ciclo/core";

export type VistaFig = "frente" | "costas";
/** A escala de hoje (1 a 3), sempre escrita junto da cor. */
export const NIVEL_DOR: Record<number, string> = { 1: "leve", 2: "média", 3: "forte" };
type Pt = [number, number];

/** [vista, base do id no core, polígono] (pontos copiados do preview d02-corpo.js, sem alteração). */
const P: [VistaFig, string, Pt[]][] = [
  ["frente", "deltoide-anterior", [[41, 44], [35, 46], [31, 53], [33, 60], [38, 58], [42, 51]]],
  ["frente", "deltoide-lateral", [[34, 46], [28, 50], [25, 58], [28, 63], [32, 59], [31, 52]]],
  ["frente", "peito-superior", [[43, 45], [58, 43], [58, 53], [50, 55], [43, 55]]],
  ["frente", "peito-inferior", [[43, 57], [50, 57], [58, 55], [58, 66], [51, 70], [44, 66]]],
  ["frente", "biceps", [[28, 65], [33, 62], [37, 64], [36, 79], [31, 82], [28, 77]]],
  ["frente", "antebraco", [[28, 84], [35, 83], [35, 94], [32, 106], [28, 106], [27, 94]]],
  ["frente", "abdomen", [[52, 72], [58.5, 71], [58.5, 104], [54, 104], [52, 88]]],
  ["frente", "obliquo", [[43, 69], [50, 72], [51, 90], [52, 102], [46, 98], [42, 82]]],
  ["frente", "quadriceps", [[45, 115], [53, 116], [53.5, 136], [52, 160], [47, 160], [44, 136]]],
  ["frente", "pescoco", [[53, 35], [58.5, 36], [58.5, 42.5], [51, 42.5]]],
  ["frente", "serratil", [[38, 60], [42, 58], [43, 67], [41, 69], [38, 65]]],
  ["frente", "flexor-quadril", [[47, 104], [56, 106], [57, 113], [48, 111]]],
  ["frente", "adutores", [[55, 116], [59, 116], [58, 132], [55.5, 142], [54.5, 128]]],
  ["frente", "lateral-coxa", [[40.5, 116], [43, 115], [43, 138], [45, 156], [42, 154], [39.5, 136]]],
  ["frente", "canela", [[47, 166], [55, 166], [54, 186], [52, 204], [48, 204], [46, 186]]],
  ["costas", "trapezio", [[50, 36], [58.5, 34], [58.5, 68], [56.5, 66], [55, 50], [44, 47], [42, 44]]],
  ["costas", "romboides", [[50, 50.5], [53.5, 51], [54.5, 62], [50.5, 60]]],
  ["costas", "manguito", [[43, 50], [48.5, 50], [49, 58], [45, 60], [42, 56]]],
  ["costas", "deltoide-posterior", [[41, 46], [35, 47], [31, 54], [33, 60], [38, 58], [42, 52]]],
  ["costas", "deltoide-lateral", [[34, 46], [28, 50], [25, 58], [28, 63], [32, 59], [31, 52]]],
  ["costas", "triceps", [[28, 65], [33, 62], [37, 64], [36, 79], [31, 82], [28, 77]]],
  ["costas", "antebraco", [[28, 84], [35, 83], [35, 94], [32, 106], [28, 106], [27, 94]]],
  ["costas", "dorsal", [[42, 63], [50, 63], [57, 72], [57, 84], [49, 92], [44, 80], [41, 69]]],
  ["costas", "gluteo-medio", [[43, 96], [50, 94], [50, 105], [44, 106]]],
  ["costas", "lombar", [[51, 90], [58.5, 87], [58.5, 104], [52, 104]]],
  ["costas", "gluteo", [[45, 107], [58.5, 107], [58.5, 126], [50, 128], [44, 120]]],
  ["costas", "posterior", [[45, 130], [57, 130], [56, 150], [54, 162], [47, 162], [44, 148]]],
  ["costas", "panturrilha", [[45, 167], [56, 167], [56, 182], [53, 202], [49, 202], [45, 182]]],
];
/** Articulações: [vista, id (sem lado = central), x, y, tem lado]. */
const J: [VistaFig, string, number, number, boolean][] = [
  ["frente", "ombro", 37, 47, true], ["frente", "cotovelo", 31, 82, true], ["frente", "punho", 29, 107, true],
  ["frente", "quadril", 47, 108, true], ["frente", "joelho", 51, 163, true], ["frente", "tornozelo", 50, 204, true],
  ["costas", "cervical", 60, 33, false], ["costas", "escapula", 48, 54, true], ["costas", "lombar", 60, 97, false],
];
/** Raio do círculo de dentro (o que se vê) e do halo de toque da articulação, em unidades da figura. */
export const JUNTA_DENTRO = 4.5;
export const JUNTA_HALO = 11;
/** Quanto a porção encolhe para o desenho (o espaço entre os esporos). O toque usa o mesmo contorno. */
const ENCOLHE = 0.84;
/** Teste de toque: centro do dedo + 8 pontos num anel de 12 px (§4.1 passo 3); até 4 vizinhas no seletor (Hick). */
export const ANEL_PX = 12;
export const ANEL_PONTOS = 8;
export const SELETOR_MAX = 4;

export type Forma =
  | { id: string; tipo: "porcao"; poly: Pt[]; d: string }
  | { id: string; tipo: "junta"; c: Pt; r: number; rDentro: number };

const centro = (pts: Pt[]): Pt => pts.reduce<Pt>((a, [x, y]) => [a[0] + x / pts.length, a[1] + y / pts.length], [0, 0]);
const encolhe = (pts: Pt[], k: number): Pt[] => { const c = centro(pts); return pts.map(([x, y]) => [c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k]); };
const espelha = (pts: Pt[]): Pt[] => pts.map(([x, y]): Pt => [120 - x, y]).reverse();
const r1 = (v: number) => Math.round(v * 10) / 10;
/** Catmull-Rom fechado → Bézier: a forma arredondada do esporo passa pelos mesmos vértices do polígono de toque. */
function suave(pts: Pt[]): string {
  const n = pts.length, p = (i: number) => pts[(i + n) % n];
  let d = `M${r1(p(0)[0])} ${r1(p(0)[1])}`;
  for (let i = 0; i < n; i++) {
    const a = p(i - 1), b = p(i), c = p(i + 1), e = p(i + 2);
    d += `C${r1(b[0] + (c[0] - a[0]) / 6)} ${r1(b[1] + (c[1] - a[1]) / 6)} ${r1(c[0] - (e[0] - b[0]) / 6)} ${r1(c[1] - (e[1] - b[1]) / 6)} ${r1(c[0])} ${r1(c[1])}`;
  }
  return d + "Z";
}

// Na frente, a metade esquerda da imagem é o lado direito da pessoa; nas costas, o esquerdo.
const LADOS: Record<VistaFig, ["e" | "d", "e" | "d"]> = { frente: ["d", "e"], costas: ["e", "d"] };
const montar = (v: VistaFig): Forma[] => {
  const [la, lb] = LADOS[v];
  const porcoes = P.filter(([vv]) => vv === v).flatMap(([, base, pts]): Forma[] => {
    const a = encolhe(pts, ENCOLHE), b = encolhe(espelha(pts), ENCOLHE);
    return [{ id: `${base}-${la}`, tipo: "porcao", poly: a, d: suave(a) }, { id: `${base}-${lb}`, tipo: "porcao", poly: b, d: suave(b) }];
  });
  const juntas = J.filter(([vv]) => vv === v).flatMap(([, id, x, y, par]): Forma[] =>
    (par ? [[`${id}_${la}`, x], [`${id}_${lb}`, 120 - x]] as [string, number][] : [[id, x]] as [string, number][])
      .map(([k, xx]) => ({ id: k, tipo: "junta", c: [xx, y], r: JUNTA_HALO, rDentro: JUNTA_DENTRO })));
  return [...porcoes, ...juntas];
};
/** As formas de cada vista (porções primeiro, articulações por cima, como no desenho). Todo id existe em REGION_BY_ID. */
export const FORMAS: Record<VistaFig, Forma[]> = { frente: montar("frente"), costas: montar("costas") };
for (const f of [...FORMAS.frente, ...FORMAS.costas]) if (!REGION_BY_ID[f.id]) throw new Error(`região sem cadastro: ${f.id}`);

/** Vista em que a região aparece (a principal do core). */
export const vistaDe = (id: string): VistaFig => REGION_BY_ID[id]?.view ?? "frente";

// ---------- teste de toque (puro) ----------
function noPoligono([x, y]: Pt, poly: Pt[]): boolean {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const acerta = (f: Forma, p: Pt) => (f.tipo === "porcao" ? noPoligono(p, f.poly) : dist(p, f.c) <= f.r);

/** O centro e mais `n` pontos num anel de `raio` (em unidades da figura: 12 px ÷ escala do desenho). */
export function anel(x: number, y: number, raio: number, n = ANEL_PONTOS): Pt[] {
  return [[x, y], ...Array.from({ length: n }, (_, i): Pt => [x + raio * Math.cos((i * 2 * Math.PI) / n), y + raio * Math.sin((i * 2 * Math.PI) / n)])];
}

export type Escolha = { tipo: "um"; id: string } | { tipo: "seletor"; ids: string[] } | { tipo: "nada" };

/**
 * §4.1 passo 3. `pontos[0]` = centro do dedo; o resto, o anel.
 * - centro no círculo de dentro de uma articulação → ela; centro numa coisa só → ela;
 * - centro em duas ou mais (músculo e halo da articulação) → seletor (até 4);
 * - fora de tudo: uma vizinha no anel → ela; duas ou mais → seletor (as mais tocadas primeiro, até 4); nenhuma → nada.
 * O seletor é sempre um toque a mais, nunca dois.
 */
export function escolherAlvo(pontos: Pt[], formas: Forma[]): Escolha {
  const [c, ...resto] = pontos;
  if (!c) return { tipo: "nada" };
  const noCentro = formas.filter((f) => acerta(f, c));
  const juntaDentro = noCentro.find((f) => f.tipo === "junta" && dist(c, f.c) <= f.rDentro);
  if (juntaDentro) return { tipo: "um", id: juntaDentro.id };
  if (noCentro.length === 1) return { tipo: "um", id: noCentro[0].id };
  if (noCentro.length > 1) return { tipo: "seletor", ids: noCentro.map((f) => f.id).slice(0, SELETOR_MAX) };
  const conta = new Map<string, number>();
  for (const p of resto) for (const f of formas) if (acerta(f, p)) conta.set(f.id, (conta.get(f.id) ?? 0) + 1);
  const ord = [...conta].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (ord.length === 1) return { tipo: "um", id: ord[0] };
  if (ord.length > 1) return { tipo: "seletor", ids: ord.slice(0, SELETOR_MAX) };
  return { tipo: "nada" };
}
