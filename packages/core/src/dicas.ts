// #417 As 10 dicas de UI/UX (D-02 §13) e os princípios de motion M1–M13 (docs/design/principios-ui.md) como números e regras puras.
// As peças de apps/web/src/lib/dicas só leem daqui; os tokens de app.css (bloco #417) são conferidos contra estes valores no teste.
// Exceções globais: com "reduzir movimento" tudo vira troca seca (0 ms); no Econômico, no máximo 320 ms e sem quique.
import type { NivelGrafico } from "./graficos.ts";

/** Teto do Econômico (D-01 §3.4h; §13): nada passa de 320 ms. */
export const ECO_TETO_MS = 320;
/** Curvas sem mola (M9): entrar ease-out, sair ease-in, mover ease-in-out. */
export const CURVAS = { out: "cubic-bezier(.2,.8,.2,1)", in: "cubic-bezier(.4,0,1,1)", inOut: "cubic-bezier(.4,0,.2,1)" } as const;

/** Durações de base (ms). `sai` ≈ 70% de `entra` (M3). */
export const DUR = { entra: 250, sai: 170 } as const;

/** Dica 1 · Pulse to confirm: 1 → 1,06 → 1 em 500 ms com halo de 0 a 16 px; o selo do recorde vai a 1,08 com --mola-press. */
export const PULSO = { escala: 1.06, ms: 500, curva: "cubic-bezier(.3,1.4,.5,1)", halo: 16, seloEscala: 1.08 } as const;
/** Dica 3 · Crossfade de ícone: 200 ms de opacidade e blur de 3 px; escala 0,6 → 1 em 350 ms com --mola-press. */
export const CROSSFADE = { ms: 200, blur: 3, escalaDe: 0.6, escalaMs: 350 } as const;
/** Dica 5 · Máscara: clip-path inset() de 320 a 450 ms; nunca height animado. */
export const MASCARA = { min: 320, max: 450, ms: 380, curva: "cubic-bezier(.3,.9,.2,1)" } as const;
/** Dica 6 · Palco: fundo a 0,94 e brilho 0,72; barra a 50% e 0,96; desfoque de 6 px só no Alto. */
export const PALCO = { escala: 0.94, brilho: 0.72, barraOpacidade: 0.5, barraEscala: 0.96, desfoque: 6 } as const;
/** Dica 7 · Fitts: alvo ≥ 44 px; ação principal com 56 px de altura; 8 px entre alvos (L1). */
export const ALVO = { min: 44, pri: 56, folga: 8 } as const;
/** Dica 8 · Hick: quantas escolhas por vez. */
export const HICK = { seletorVizinhas: 4, busca: 6, sugestoesChat: 3, barra: 4, lateral: 6, acaoPrincipalPorCartao: 1 } as const;
/** Dica 9 · Doherty: primeiro retorno no quadro seguinte (< 100 ms) e resultado no DOM em < 400 ms. */
export const DOHERTY = { primeiroMs: 100, resultadoMs: 400 } as const;
/** M4 · Popover, menu e balão nascem a 0,95 (nunca de 0). */
export const POPOVER_DE = 0.95;
/** M1 · Cascata: 35 ms entre itens (30–40), no máximo 6 em cascata, 8 px de subida. Só na primeira entrada. */
export const CASCATA = { passo: 35, max: 6, sobe: 8 } as const;
/** M6 · Antecipação: recuo de 0,97 em 80 ms antes da ação de peso. */
export const ANTECIPA = { escala: 0.97, ms: 80 } as const;

export interface Movimento { nivel: NivelGrafico; reduzir: boolean }

/** Duração efetiva: 0 com reduzir movimento; no Econômico, no máximo 320 ms. */
export const duracao = (ms: number, m: Movimento): number => (m.reduzir ? 0 : m.nivel === "eco" ? Math.min(ms, ECO_TETO_MS) : ms);

/** M10 · O quique fica só nestes quatro casos; o resto (lista, menu, aba, toast, navegação, troca de página) trava sem passar do ponto. */
export const COM_QUIQUE = ["pulso", "recorde", "folha-solta", "anel"] as const;
export type Contexto = (typeof COM_QUIQUE)[number] | "lista" | "menu" | "aba" | "toast" | "navegacao" | "pagina" | "popover";
export const podeQuicar = (c: Contexto, m: Movimento): boolean => !m.reduzir && m.nivel !== "eco" && (COM_QUIQUE as readonly string[]).includes(c);
/** A curva de um contexto: a mola só onde pode quicar; o resto usa ease-out (entrar) ou ease-in (sair). */
export const curvaDe = (c: Contexto, m: Movimento, sai = false): string =>
  podeQuicar(c, m) ? (c === "folha-solta" ? "var(--mola-gel)" : c === "anel" ? "var(--mola-grafico)" : "var(--mola-press)") : sai ? CURVAS.in : CURVAS.out;

/** M1 · Atraso do item `i` na cascata: os 6 primeiros escalonam; do 7º em diante entram juntos com o 6º. */
export const atrasoCascata = (i: number, m?: Movimento): number => (m && (m.reduzir || m.nivel === "eco") ? 0 : Math.min(Math.max(0, i), CASCATA.max - 1) * CASCATA.passo);

/** Dica 4 · Elástico de borda: anda √|d| × 3 no sentido do dedo (mesma resistência da folha para cima, #402). */
export const elasticoBorda = (d: number): number => (d === 0 ? 0 : Math.sign(d) * Math.sqrt(Math.abs(d)) * 3);

type Aparelho = { ua: string; toque: number; reduzir: boolean };
const webkitDeToque = (a: Aparelho) => /iPhone|iPad|iPod/.test(a.ua) || (/Macintosh/.test(a.ua) && a.toque > 1)
  || (/AppleWebKit/.test(a.ua) && !/Chrome|Chromium|CriOS|Android|Edg|Firefox|FxiOS/.test(a.ua));
/** Dica 4 · Onde ligar o elástico da página: o WebKit de toque (iPhone, iPad, Safari) já tem o nativo e não duplica. Só com toque. */
export const precisaElastico = (a: Aparelho): boolean => !a.reduzir && a.toque > 0 && !webkitDeToque(a);
/** Dica 4 · Onde o nativo do WebKit de toque vale: ali a página libera o overscroll (html.elastico-nativo) em vez de suprimir. */
export const elasticoNativo = (a: Aparelho): boolean => !a.reduzir && a.toque > 0 && webkitDeToque(a);

/** Sobra da #401 · a lente da pílula estica na direção do movimento em proporção à velocidade (px/ms), com volume quase constante. */
export const LENTE_ESTICA_MAX = 0.3;
export function esticaLente(v: number): { sx: number; sy: number } {
  const sx = 1 + Math.min(LENTE_ESTICA_MAX, Math.abs(v) * 0.12);
  return { sx: Number(sx.toFixed(3)), sy: Number((1 / Math.sqrt(sx)).toFixed(3)) };
}

/** Dica 10 · na web nada vibra (decisão do dono para o descanso). O háptico, quando vier, é só no app nativo e desligado por padrão. */
export const VIBRA_NA_WEB = false;
