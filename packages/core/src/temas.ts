// Temas do app (D-01 #381, decisao-identidade.md §3.1, §3.4g, §4.1): 5 temas fechados × escuro/claro, os papéis
// de cor, as cores de dica (feito, atenção, falta), a razão de contraste WCAG e as linhas medidas.
// Valores copiados de myko-design-preview/d01-identidade/js/temas.js e contraste.js, sem alteração.
// TS puro, sem dependência. Só dados e conta: CSS, data-tema e preferência por conta são outras issues.

export type TemaId = "reishi" | "trufa" | "lume" | "enoki" | "musgo";
export type Aparencia = "escuro" | "claro";

export interface CoresTema {
  bg: string; sup: string; sup2: string; txt: string; sub: string; borda: string;
  acc: string; accBg: string; accTxt: string;
  ok: string; warn: string; bad: string; info: string;
  /** Reflexo do vidro e da onda (4 paradas). */
  croma: [string, string, string, string];
}
export interface Tema { id: TemaId; nome: string; escuro: CoresTema; claro: CoresTema }

export const TEMA_IDS = ["reishi", "trufa", "lume", "enoki", "musgo"] as const;
export const TEMA_PADRAO: TemaId = "reishi";

const EST_E = { ok: "#5FD38D", warn: "#F5C451", bad: "#FF7A70", info: "#7CC4FF" };
const EST_C = { ok: "#17783F", warn: "#8A5600", bad: "#BE3328", info: "#1E5FBF" };

export const TEMAS: readonly Tema[] = [
  {
    id: "reishi", nome: "Reishi",
    escuro: {
      bg: "#111113", sup: "#1A1B1E", sup2: "#242529", txt: "#F4F4F6", sub: "#A8AAB1", borda: "#2E3035",
      acc: "#E4E6EB", accBg: "#E4E6EB", accTxt: "#111113", ...EST_E,
      croma: ["#5C5F68", "#D7DAE1", "#3E4047", "#B9BDC7"],
    },
    claro: {
      bg: "#F1F1F3", sup: "#FFFFFF", sup2: "#E6E7EA", txt: "#111113", sub: "#54565E", borda: "#D5D6DB",
      acc: "#2B2D33", accBg: "#1C1D21", accTxt: "#F4F4F6", ...EST_C,
      croma: ["#D9DBE0", "#B8BCC6", "#ECECEF", "#C7CBD3"],
    },
  },
  {
    id: "trufa", nome: "Trufa",
    escuro: {
      bg: "#0A0B0D", sup: "#15171B", sup2: "#1E2126", txt: "#F2F4F7", sub: "#A3A9B3", borda: "#2A2E35",
      acc: "#8AB4FF", accBg: "#8AB4FF", accTxt: "#0A0B0D", ...EST_E, info: "#6FE3E1",
      croma: ["#E9EDF6", "#B9CCFF", "#F1D7E6", "#CDEFEA"],
    },
    claro: {
      bg: "#F3F4F6", sup: "#FFFFFF", sup2: "#E9EBEF", txt: "#0E1014", sub: "#525965", borda: "#D6DAE0",
      acc: "#2C5BC9", accBg: "#2C5BC9", accTxt: "#FFFFFF", ...EST_C, info: "#0F6E73",
      croma: ["#C9D3EA", "#9DB6F5", "#E7C3D7", "#B6E2DB"],
    },
  },
  {
    id: "lume", nome: "Lume",
    escuro: {
      bg: "#0E1220", sup: "#171C2E", sup2: "#20263B", txt: "#F1F2F8", sub: "#A6ABC3", borda: "#2C3249",
      acc: "#8E8CFF", accBg: "#8E8CFF", accTxt: "#0E1220", ...EST_E, info: "#6FD0FF",
      croma: ["#2A3A8F", "#7B78FF", "#3FB7E0", "#B9B7FF"],
    },
    claro: {
      bg: "#F2F3F9", sup: "#FFFFFF", sup2: "#E7E9F3", txt: "#0F1324", sub: "#525874", borda: "#D5D8E6",
      acc: "#4F4BD6", accBg: "#4F4BD6", accTxt: "#FFFFFF", ...EST_C, info: "#0E6A8F",
      croma: ["#A9B3E8", "#8E8CFF", "#7FCBE6", "#D6D5FF"],
    },
  },
  {
    id: "enoki", nome: "Enoki",
    escuro: {
      bg: "#121110", sup: "#1D1B19", sup2: "#272422", txt: "#F5F1EA", sub: "#C4BCB0", borda: "#37322D",
      acc: "#F5E6C8", accBg: "#F5E6C8", accTxt: "#1A1612", ...EST_E,
      croma: ["#F5E6C8", "#E4D2F0", "#CBE8E3", "#F7D9CF"],
    },
    claro: {
      bg: "#F7F4EE", sup: "#FFFFFF", sup2: "#EEE8DE", txt: "#1A1714", sub: "#5D564C", borda: "#DFD7CA",
      acc: "#6E5B36", accBg: "#3A3127", accTxt: "#F5E6C8", ...EST_C, warn: "#A14800",
      croma: ["#EAD7AF", "#D9C3EC", "#BFE3DC", "#F2CFC2"],
    },
  },
  {
    id: "musgo", nome: "Musgo",
    escuro: {
      bg: "#0D100C", sup: "#161A14", sup2: "#1F241C", txt: "#EEF2E9", sub: "#A9B2A0", borda: "#2C3328",
      acc: "#A9D48C", accBg: "#A9D48C", accTxt: "#0D100C", ...EST_E, ok: "#6FDDB8",
      croma: ["#CFE8BF", "#9FD3B0", "#E8E2C0", "#BFDCD2"],
    },
    claro: {
      bg: "#F5F7F2", sup: "#FFFFFF", sup2: "#E9EDE4", txt: "#12160F", sub: "#545C4D", borda: "#D7DDD0",
      acc: "#3B6A2A", accBg: "#3B6A2A", accTxt: "#FFFFFF", ...EST_C, ok: "#0F6E5C",
      croma: ["#CFE3BF", "#A9D3B8", "#EFE7C6", "#C3DED3"],
    },
  },
];

/** Alfa da onda (fundo e barra), medido junto com o contraste. */
export const ONDA_ALFA = { escuro: 0.14, claro: 0.2, barra: 0.04, borda: 0.22 } as const;
/** Alfa do vidro: 82% no escuro, 84% no claro. */
export const VIDRO_ALFA = { escuro: 0.82, claro: 0.84 } as const;

/** Categorias de mínimo (D-02 §7.2). As telas acrescentam os seus pares usando estas chaves. */
export const MINIMOS_CONTRASTE = { texto: 4.5, peca: 3, degrau: 2, neutra: 1.4 } as const;
export type CategoriaContraste = keyof typeof MINIMOS_CONTRASTE;

// ---- conta de cor ----
type Rgb = [number, number, number];
const hexRgb = (h: string): Rgb => {
  const n = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as Rgb;
};
const rgbHex = (rgb: Rgb): string => "#" + rgb.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
const lin = (c: number): number => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (rgb: Rgb): number => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);

/** Razão de contraste WCAG 2.x entre duas cores `#RRGGBB` (1 a 21). */
export function medirContraste(a: string, b: string): number {
  const A = lum(hexRgb(a)), B = lum(hexRgb(b));
  return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05);
}

/** Cor de cima com alfa sobre a de baixo (o vidro sobre o que passa atrás), em hex. */
export const sobre = (cima: string, alfa: number, baixo: string): string => {
  const c = hexRgb(cima), b = hexRgb(baixo);
  return rgbHex(c.map((v, i) => Math.round(v * alfa + b[i] * (1 - alfa))) as Rgb);
};
const mix = (a: string, b: string, t: number): string => sobre(b, t, a); // t = quanto de b

const lab = (rgb: Rgb): [number, number, number] => {
  const [r, g, b] = rgb.map(lin) as Rgb;
  let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  let y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
/** ΔE 76 (Lab) entre duas cores hex. */
export function distanciaCor(a: string, b: string): number {
  const A = lab(hexRgb(a)), B = lab(hexRgb(b));
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
}

/** Luminosidade L do OKLab (0 a 1), a mesma de OKLCH. */
export function luminosidadeOklab(hex: string): number {
  const [r, g, b] = hexRgb(hex).map((c) => lin(c)) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

/**
 * Degraus de uma escala ordinal (ex.: barra empilhada, 1ª e 2ª vez): lightness monótona e ΔL ≥ 0,06 entre vizinhos
 * (mesma regra do `validateOrdinal` da skill dataviz). Menos de 2 cores: nada a separar.
 */
export function degrausSeparados(cores: readonly string[], minimoDL = 0.06): boolean {
  const L = cores.map(luminosidadeOklab);
  if (L.length < 2) return true;
  const dif = L.slice(1).map((l, i) => l - L[i]);
  const monotona = dif.every((d) => d > 0) || dif.every((d) => d < 0);
  return monotona && dif.every((d) => Math.abs(d) >= minimoDL);
}

// ---- dica (ícone + texto): feito, atenção, falta ----
export type EstadoDica = "feito" | "atencao" | "falta";
export interface DicaCores {
  feito: string; feitoFundo: string; atencao: string; atencaoFundo: string; falta: string; faltaFundo: string;
}

/**
 * Cores da dica derivadas do tema: o estado base puxa um pouco do destaque e do secundário e sobe para o texto
 * até passar 4,6:1 sobre o cartão, o fundo, o cartão 2 e o próprio tom (14% no escuro, 10% no claro).
 */
export function dicaCores(v: CoresTema, modo: Aparencia): DicaCores {
  const base: Record<EstadoDica, string> = {
    feito: mix(mix(v.ok, v.acc, 0.3), v.sub, 0.2),
    atencao: mix(mix(v.warn, v.acc, 0.15), v.sub, 0.15),
    falta: mix(v.acc, v.sub, 0.4),
  };
  const tinta = modo === "escuro" ? 0.14 : 0.1;
  const out = {} as Record<string, string>;
  for (const k of ["feito", "atencao", "falta"] as const) {
    let c = base[k];
    for (let i = 0; i < 12; i++) {
      const fundo = sobre(c, tinta, v.sup);
      if (Math.min(medirContraste(c, v.sup), medirContraste(c, v.bg), medirContraste(c, fundo), medirContraste(c, v.sup2)) >= 4.6) break;
      c = mix(c, v.txt, 0.12);
    }
    out[k] = c;
    out[k + "Fundo"] = sobre(c, tinta, v.sup);
  }
  return out as unknown as DicaCores;
}

// ---- tabela medida (D-01 §4.1): 38 a 39 linhas por tema e aparência ----
export interface LinhaContraste { nome: string; frente: string; fundo: string; minimo: number; razao: number; ok: boolean }

/** Tom do vidro: no escuro, o fundo do tema segura o texto quando passa algo claro por trás; no claro, o cartão. */
export const tomVidro = (v: CoresTema, modo: Aparencia): string => (modo === "escuro" ? v.bg : v.sup);

const pior = (frente: string, fundos: string[]): string =>
  fundos.reduce((a, b) => (medirContraste(frente, a) < medirContraste(frente, b) ? a : b));

export function linhasContraste(t: Tema, modo: Aparencia): LinhaContraste[] {
  const v = t[modo], alfa = VIDRO_ALFA[modo], T = MINIMOS_CONTRASTE.texto, P = MINIMOS_CONTRASTE.peca;
  const tom = tomVidro(v, modo);
  const vidroAcc = sobre(tom, alfa, v.accBg), vidroBg = sobre(tom, alfa, v.bg);
  const vidroBranco = sobre(tom, alfa, "#FFFFFF"), vidroPreto = sobre(tom, alfa, "#000000");
  const onda = v.croma.map((c) => sobre(c, ONDA_ALFA[modo], v.bg));
  const rotuloBarra = sobre(v.txt, 0.4, v.sub);
  const ondaBarra = [...v.croma.map((c) => sobre(c, ONDA_ALFA.barra, vidroBranco)), ...v.croma.map((c) => sobre(c, ONDA_ALFA.barra, vidroPreto))];
  const d = dicaCores(v, modo);
  const linhas: [string, string, string, number][] = [
    ["Texto sobre fundo", v.txt, v.bg, T],
    ["Texto secundário sobre fundo", v.sub, v.bg, T],
    ["Texto secundário sobre cartão", v.sub, v.sup, T],
    ["Texto secundário sobre cartão 2", v.sub, v.sup2, T],
    ["Destaque como texto sobre fundo", v.acc, v.bg, T],
    ["Destaque como texto sobre cartão", v.acc, v.sup, T],
    ["Texto sobre o destaque (botão)", v.accTxt, v.accBg, T],
    ["Botão de destaque contra o fundo", v.accBg, v.bg, P],
    ["ok (texto) sobre cartão", v.ok, v.sup, T],
    ["atenção (texto) sobre cartão", v.warn, v.sup, T],
    ["ruim (texto) sobre cartão", v.bad, v.sup, T],
    ["info (texto) sobre cartão", v.info, v.sup, T],
    ["Texto no vidro sobre o fundo", v.txt, vidroBg, T],
    ["Texto no vidro sobre o botão de destaque", v.txt, vidroAcc, T],
    ["Secundário no vidro sobre o destaque", v.sub, vidroAcc, T],
    ...(modo === "claro" ? ([
      ["Secundário no cartão de vidro (claro)", v.sub, pior(v.sub, v.croma.map((c) => sobre("#FFFFFF", 0.8, sobre(c, 0.45, v.bg)))), T],
      ["Texto no botão com brilho (claro)", v.accTxt, sobre("#FFFFFF", 0.12, v.accBg), T],
    ] as [string, string, string, number][]) : []),
    ["Título sobre a onda do fundo", v.txt, pior(v.txt, onda), T],
    ["Secundário sobre a onda do fundo", v.sub, pior(v.sub, onda), T],
    ["Rótulo da barra (sub 60% + txt 40%) sobre a onda", rotuloBarra, pior(rotuloBarra, ondaBarra), T],
    ["Faixa: feito (preenchido) contra o cartão", v.ok, v.sup, P],
    ["Faixa: check sobre o feito", v.sup, v.ok, P],
    ["Faixa: hoje (preenchido) contra o cartão", v.accBg, v.sup, P],
    ["Faixa: pendente (contorno) contra o cartão", v.warn, v.sup, P],
    ["Faixa: descanso (traço) contra o cartão", v.sub, v.sup, P],
    ["Faixa: letra do dia na pílula de vidro", v.sub, sobre(tom, alfa, v.sup), T],
    ["Texto no vidro sobre branco", v.txt, vidroBranco, T],
    ["Secundário no vidro sobre branco", v.sub, vidroBranco, T],
    ["Texto no vidro sobre preto", v.txt, vidroPreto, T],
    ["Secundário no vidro sobre preto", v.sub, vidroPreto, T],
    ...(["feito", "atencao", "falta"] as const).flatMap((k): [string, string, string, number][] => [
      [`Dica "${k}" sobre o cartão`, d[k], v.sup, T],
      [`Dica "${k}" sobre o próprio tom`, d[k], d[`${k}Fundo`], T],
      [`Dica "${k}" sobre o cartão 2`, d[k], v.sup2, T],
    ]),
  ];
  return linhas.map(([nome, frente, fundo, minimo]) => {
    const razao = medirContraste(frente, fundo);
    return { nome, frente, fundo, minimo, razao, ok: razao >= minimo };
  });
}

/** #418 Pares novos da lateral de vidro do computador: nome do item (secundário), item atual (texto sobre o realce de 12% do destaque,
 *  contorno e ícone no destaque) e a mesma lateral em Vidro sólido (superfície do cartão). */
export function linhasLateral(t: Tema, modo: Aparencia): LinhaContraste[] {
  const v = t[modo], T = MINIMOS_CONTRASTE.texto, P = MINIMOS_CONTRASTE.peca;
  const vidro = sobre(tomVidro(v, modo), VIDRO_ALFA[modo], v.bg), realce = sobre(v.acc, 0.12, vidro), realceSolido = sobre(v.acc, 0.12, v.sup);
  const linhas: [string, string, string, number][] = [
    ["Lateral: nome do item no vidro", v.sub, vidro, T],
    ["Lateral: item atual, texto sobre o realce", v.txt, realce, T],
    ["Lateral: item atual, contorno contra o vidro", v.acc, vidro, P],
    ["Lateral: item atual, ícone sobre o realce", v.acc, realce, P],
    ["Lateral (Vidro sólido): nome do item", v.sub, v.sup, T],
    ["Lateral (Vidro sólido): texto do item atual", v.txt, realceSolido, T],
    ["Lateral (Vidro sólido): contorno do item atual", v.acc, v.sup, P],
    ["Lateral (Vidro sólido): ícone do item atual sobre o realce", v.acc, realceSolido, P],
  ];
  return linhas.map(([nome, frente, fundo, minimo]) => {
    const razao = medirContraste(frente, fundo);
    return { nome, frente, fundo, minimo, razao, ok: razao >= minimo };
  });
}

/** #404 Boxes de métrica da Hoje (vidro de 20 px: gradiente de --sup-2 a 92% e --sup a 80%; no claro, branco a 95% e 78%) sobre o fundo e,
 *  no claro, sobre a lavagem do croma. Texto, destaque (barra, anel), nível da água, dicas e, com `ctrl` (o --borda-ctrl do app.css), o trilho. */
export function linhasBoxMetrica(t: Tema, modo: Aparencia, ctrl?: string): LinhaContraste[] {
  const v = t[modo], T = MINIMOS_CONTRASTE.texto, P = MINIMOS_CONTRASTE.peca, d = dicaCores(v, modo);
  const bases = modo === "escuro" ? [v.bg, v.sup] : [v.bg, ...v.croma.map((c) => sobre(c, 0.45, v.bg))];
  const topos: [string, number][] = modo === "escuro" ? [[v.sup2, 0.92], [v.sup, 0.8]] : [["#FFFFFF", 0.95], ["#FFFFFF", 0.78]];
  const vidros = bases.flatMap((b) => topos.map(([c, a]) => sobre(c, a, b)));
  const solido = v.sup;
  const tubo = v.sup2, nivel = sobre(v.info, modo === "claro" ? 0.85 : 0.7, tubo); // --nivel-agua: info a 70% (claro 85%)
  const linhas: [string, string, string, number][] = [];
  for (const [rot, fundos] of [["no vidro", vidros], ["Vidro sólido", [solido]]] as const) {
    linhas.push([`Box (${rot}): número e rótulo`, v.txt, pior(v.txt, [...fundos]), T], [`Box (${rot}): secundário`, v.sub, pior(v.sub, [...fundos]), T],
      [`Box (${rot}): barra e anel (destaque)`, v.acc, pior(v.acc, [...fundos]), P], [`Box (${rot}): ícone do rótulo`, v.acc, pior(v.acc, [...fundos]), P]);
    for (const k of ["feito", "atencao", "falta"] as const) linhas.push([`Box (${rot}): dica "${k}"`, d[k], pior(d[k], [...fundos]), T]);
    if (ctrl) linhas.push([`Box: trilho (${rot})`, ctrl, pior(ctrl, [...fundos]), P]);
  }
  linhas.push(["Box: nível da água contra o tubo", nivel, tubo, P]);
  // o detalhe (folha) tem a luz do --c2 a 14% atrás do número: o texto precisa passar sobre o pior croma
  const luz = v.croma.flatMap((c) => vidros.map((f) => sobre(c, 0.14, f)));
  linhas.push(["Detalhe: número e rótulo sobre a luz de 14%", v.txt, pior(v.txt, luz), T], ["Detalhe: secundário sobre a luz de 14%", v.sub, pior(v.sub, luz), T]);
  return linhas.map(([nome, frente, fundo, minimo]) => {
    const razao = medirContraste(frente, fundo);
    return { nome, frente, fundo, minimo, razao, ok: razao >= minimo };
  });
}

/** Alfa do `--acc-suave` do app (chip em destaque e faixa de gravação), por aparência (app.css). */
export const ACC_SUAVE_ALFA = { escuro: 0.16, claro: 0.12 } as const;

/**
 * #406 Pares de cor da conversa (Chat e Comida), medidos à parte da tabela da D-01 (que guarda as 380 linhas de fixture):
 * minha bolha, bolha do Chat, carimbo, chips, composer de vidro e a faixa de gravação.
 */
/** Opacidade mínima dos pontos do "digitando…" (parado, em movimento e com reduzir movimento): o CSS não pode ficar abaixo (teste lê o CSS). */
export const OPACIDADE_MIN_PONTOS = 0.7;
export function paresConversa(t: Tema, modo: Aparencia): LinhaContraste[] {
  const v = t[modo], T = MINIMOS_CONTRASTE.texto, P = MINIMOS_CONTRASTE.peca;
  const suaveBg = sobre(v.accBg, ACC_SUAVE_ALFA[modo], v.bg), suaveSup = sobre(v.accBg, ACC_SUAVE_ALFA[modo], v.sup);
  const vidro = sobre(tomVidro(v, modo), VIDRO_ALFA[modo], v.bg);
  const suaveVidro = sobre(v.accBg, ACC_SUAVE_ALFA[modo], vidro);
  const linhas: [string, string, string, number][] = [
    ["Minha bolha: texto sobre o fundo do destaque", v.accTxt, v.accBg, T],
    ["Bolha do Chat: texto sobre o cartão", v.txt, v.sup, T],
    ["Bolha do Chat: texto sobre o cartão 2", v.txt, v.sup2, T],
    ["Carimbo e horário (--sub) sobre o cartão", v.sub, v.sup, T],
    ["Carimbo e horário (--sub) sobre o fundo", v.sub, v.bg, T],
    ["Carimbo da minha bolha sobre o destaque", v.accTxt, v.accBg, T],
    ["Separador de dia (--sub) sobre o fundo", v.sub, v.bg, T],
    ["Texto do chip em destaque sobre o suave (fundo)", v.txt, suaveBg, T],
    ["Texto do chip em destaque sobre o suave (cartão)", v.txt, suaveSup, T],
    ["Borda do chip em destaque contra o fundo", v.acc, v.bg, P],
    ["Chip neutro: texto sobre o cartão", v.txt, v.sup, T],
    ["Composer: texto digitado sobre o vidro", v.txt, vidro, T],
    ["Composer: placeholder (--sub) sobre o vidro", v.sub, vidro, T],
    ["Composer: enviar (texto sobre o destaque)", v.accTxt, v.accBg, T],
    ["Composer: enviar contra o vidro (peça)", v.accBg, vidro, P],
    ["Faixa de gravação: texto sobre o suave do vidro", v.txt, suaveVidro, T],
    ["Faixa de gravação: ondas contra o suave do vidro", v.acc, suaveVidro, P],
    ["Cartão de ação: botão principal (texto sobre o destaque)", v.accTxt, v.accBg, T],
    ["Digitando: pontos (--sub) contra o cartão", v.sub, v.sup, P],
    ["Digitando: pontos na opacidade mínima contra o cartão", sobre(v.sub, OPACIDADE_MIN_PONTOS, v.sup), v.sup, P],
  ];
  return linhas.map(([nome, frente, fundo, minimo]) => {
    const razao = medirContraste(frente, fundo);
    return { nome, frente, fundo, minimo, razao, ok: razao >= minimo };
  });
}

/**
 * #425 Pares de cor da Comida (conversa do dia): anel da proporção da proteína (arco, trilho, número e rótulo), cartão da
 * refeição (texto, itens e dica) e minha bolha. O trilho do anel é `--sup-2`/`--sup-3`: o arco é medido contra o `--sup-2`
 * (o par mais próximo do arco em tom) e contra o cartão.
 */
export function paresComida(t: Tema, modo: Aparencia): LinhaContraste[] {
  const v = t[modo], T = MINIMOS_CONTRASTE.texto, P = MINIMOS_CONTRASTE.peca, atencao = dicaCores(v, modo).atencao; // o --st-atencao que o CSS usa
  const linhas: [string, string, string, number][] = [
    ["Anel da proporção: arco contra o trilho", v.acc, v.sup2, P],
    ["Anel da proporção: arco contra o cartão", v.acc, v.sup, P],
    ["Anel da proporção: número no centro sobre o centro (cartão)", v.txt, v.sup, T],
    ["Rótulo \"34% das kcal vêm da proteína\" sobre o cartão", v.txt, v.sup, T],
    ["Cartão da refeição: itens (--sub) sobre o cartão", v.sub, v.sup, T],
    ["Cartão da refeição: título sobre o cartão", v.txt, v.sup, T],
    ["Cartão em prévia: contorno (--st-atencao, cor cheia) contra o fundo", atencao, v.bg, P],
    ["Cartão em prévia: contorno (--st-atencao, cor cheia) contra o cartão", atencao, v.sup, P],
    ["Editor: texto da linha de item sobre o cartão 2", v.txt, v.sup2, T],
    ["Editor: item em atenção (contorno) contra o cartão 2", atencao, v.sup2, P],
  ];
  return linhas.map(([nome, frente, fundo, minimo]) => {
    const razao = medirContraste(frente, fundo);
    return { nome, frente, fundo, minimo, razao, ok: razao >= minimo };
  });
}

/** #421 Descanso no palco (anel de 170 px sobre --sup-2 → --sup): arco e trilho (`ctrl` = --borda-ctrl) como peça (≥ 3:1), tempo e rótulo como texto. */
export function paresDescanso(t: Tema, modo: Aparencia, ctrl: string): LinhaContraste[] {
  const v = t[modo], T = MINIMOS_CONTRASTE.texto, P = MINIMOS_CONTRASTE.peca;
  const linhas: [string, string, string, number][] = [
    ["Descanso: arco contra o palco (claro)", v.acc, v.sup2, P], ["Descanso: arco contra o palco (escuro)", v.acc, v.sup, P],
    ["Descanso: trilho contra o palco (topo)", ctrl, v.sup2, P], ["Descanso: trilho contra o palco (base)", ctrl, v.sup, P],
    ["Descanso: tempo sobre o palco", v.txt, v.sup2, T], ["Descanso: rótulo (--sub) sobre o palco", v.sub, v.sup2, T],
    ["Descanso: arco em pausa (--txt) contra o palco", v.txt, v.sup2, P],
  ];
  return linhas.map(([nome, frente, fundo, minimo]) => {
    const razao = medirContraste(frente, fundo);
    return { nome, frente, fundo, minimo, razao, ok: razao >= minimo };
  });
}

/** ΔE do destaque a cada estado (< 20 = parecidos demais para quem não lê o rótulo). */
export function distanciasDestaque(v: CoresTema): Record<"ok" | "warn" | "bad" | "info", number> {
  const d = (k: "ok" | "warn" | "bad" | "info") => Math.round(distanciaCor(v.acc, v[k]));
  return { ok: d("ok"), warn: d("warn"), bad: d("bad"), info: d("info") };
}
