// #652 Campo − valor +: uma tabela só de tipos. Mudar passo ou limite aqui muda em todas as telas que usam o tipo.
// O passo vale só para − e +: digitar aceita qualquer valor entre o mínimo e o máximo.
import { CARDIO_MAX_MINUTES } from "./cardio.ts";
import { CHECKOUT_LIMITS } from "./diario.ts";
import { IDADE_MINIMA } from "./perfil-base.ts";

export interface TipoCampo {
  /** como aparece ao lado do número */
  unidade: string;
  /** como o leitor de tela fala [singular, plural] */
  fala: [string, string];
  passo: number; min: number; max: number;
  /** casas decimais aceitas; `fixas` = sempre mostradas */
  casas: number; fixas?: number;
  /** 1º toque em − ou + quando ainda não há resposta */
  inicio: number;
  /** unidade colada no número ("2×") */
  junto?: boolean;
  /** valor em minutos do dia, lido e mostrado como HH:MM */
  horario?: boolean;
  /** ponto de milhar no número mostrado (no campo, sem) */
  milhar?: boolean;
}

export const TIPOS_CAMPO = {
  duracao: { unidade: "min", fala: ["minuto", "minutos"], passo: 15, min: 20, max: 180, casas: 0, inicio: 60 },
  cardio: { unidade: "min", fala: ["minuto", "minutos"], passo: 5, min: 1, max: CARDIO_MAX_MINUTES, casas: 0, inicio: 30 },
  pesoCorporal: { unidade: "kg", fala: ["quilo", "quilos"], passo: 0.5, min: 30, max: 250, casas: 1, fixas: 1, inicio: 70 },
  carga: { unidade: "kg", fala: ["quilo", "quilos"], passo: 2.5, min: 0, max: 600, casas: 2, inicio: 20 }, // o passo vem do exercício
  reps: { unidade: "reps", fala: ["repetição", "repetições"], passo: 1, min: 1, max: 30, casas: 0, inicio: 10 },
  series: { unidade: "séries", fala: ["série", "séries"], passo: 1, min: 1, max: 8, casas: 0, inicio: 3 },
  // #657 o que foi feito na série (modo treino e Corrigir): as faixas que o servidor aceita, não as do plano (`reps`, `series`)
  repsFeitas: { unidade: "", fala: ["repetição", "repetições"], passo: 1, min: 0, max: 100, casas: 0, inicio: 10 },
  segundos: { unidade: "s", fala: ["segundo", "segundos"], passo: 5, min: 1, max: 3600, casas: 0, inicio: 30 },
  altura: { unidade: "cm", fala: ["centímetro", "centímetros"], passo: 1, min: 120, max: 230, casas: 0, inicio: 170 },
  idade: { unidade: "", fala: ["ano", "anos"], passo: 1, min: IDADE_MINIMA, max: 90, casas: 0, inicio: 30 },
  // metas do objetivo: variação (pode ser negativa)
  metaBraco: { unidade: "cm", fala: ["centímetro", "centímetros"], passo: 0.5, min: -5, max: 10, casas: 1, fixas: 1, inicio: 0 },
  metaCintura: { unidade: "cm", fala: ["centímetro", "centímetros"], passo: 0.5, min: -20, max: 20, casas: 1, fixas: 1, inicio: 0 },
  metaPeso: { unidade: "kg", fala: ["quilo", "quilos"], passo: 0.5, min: -30, max: 30, casas: 1, fixas: 1, inicio: 0 },
  litros: { unidade: "L", fala: ["litro", "litros"], passo: 0.25, min: 0, max: CHECKOUT_LIMITS.waterMl / 1000, casas: 2, inicio: 0 },
  quantidade: { unidade: "", fala: ["unidade", "unidades"], passo: 1, min: 1, max: CHECKOUT_LIMITS.smokeQty, casas: 0, inicio: 1 },
  vezes: { unidade: "×", junto: true, fala: ["vez", "vezes"], passo: 1, min: 1, max: 30, casas: 0, inicio: 1 }, // multiplicador da bebida
  // metas da Comida (folha "Metas e métricas")
  comidaProteina: { unidade: "g/kg", fala: ["grama por quilo", "gramas por quilo"], passo: 0.1, min: 1, max: 3, casas: 1, fixas: 1, inicio: 1.6 },
  comidaKcal: { unidade: "kcal", fala: ["quilocaloria", "quilocalorias"], passo: 50, min: 1200, max: 6000, casas: 0, inicio: 2000, milhar: true },
  // #573 meta personalizada opcional de carboidrato e gordura (g/dia); os limites são os de comida-macros (META_CARB/META_GORD)
  comidaCarb: { unidade: "g", fala: ["grama", "gramas"], passo: 10, min: 20, max: 1000, casas: 0, inicio: 200, milhar: true },
  comidaGord: { unidade: "g", fala: ["grama", "gramas"], passo: 5, min: 10, max: 400, casas: 0, inicio: 60 },
  comidaAgua: { unidade: "L", fala: ["litro", "litros"], passo: 0.25, min: 0.5, max: 8, casas: 2, fixas: 2, inicio: 2 },
  horaCheia: { unidade: "h", junto: true, fala: ["hora", "horas"], passo: 1, min: 0, max: 23, casas: 0, inicio: 12 }, // janela de jejum
  horario: { unidade: "", fala: ["", ""], passo: 15, min: 0, max: 23 * 60 + 59, casas: 0, inicio: 18 * 60, horario: true },
} satisfies Record<string, TipoCampo>;
export type NomeCampo = keyof typeof TIPOS_CAMPO;

const tipo = (n: NomeCampo): TipoCampo => TIPOS_CAMPO[n];
const arredonda = (v: number, casas: number) => Math.round(v * 10 ** casas) / 10 ** casas;

export const limitarCampo = (n: NomeCampo, v: number) => Math.min(tipo(n).max, Math.max(tipo(n).min, v));

/** "7:30", "07h30", "730" ou "7" (hora cheia) → minutos do dia. */
function lerHorario(txt: string): number | null {
  const m = /^(\d{1,2})(?:[:h]?(\d{2}))?h?$/.exec(txt);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/** Texto digitado → número, ou null (formato estranho ou fora do limite). Vírgula ou ponto.
 *  #254 O limite vale sobre o digitado (10,0004 > 10 é inválido) e o arredondamento é em inteiros (1,005 → 1,01). */
export function lerCampo(n: NomeCampo, txt: string): number | null {
  const t = tipo(n), s = txt.trim();
  if (t.horario) return lerHorario(s);
  const m = /^([-+−])?(\d+)(?:[.,](\d+))?$/.exec(s);
  if (!m || (t.casas === 0 && m[3] !== undefined)) return null; // inteiro não aceita decimal: 50,5 não vira 51
  const sinal = m[1] === "-" || m[1] === "−" ? -1 : 1, frac = m[3] ?? "";
  const digitado = sinal * Number(`${m[2]}.${frac || 0}`), resto = /[1-9]/.test(frac.slice(t.casas));
  if (digitado < t.min || digitado > t.max || (resto && digitado === t.max)) return null;
  const base = Number(m[2] + frac.padEnd(t.casas, "0").slice(0, t.casas)) + ((frac[t.casas] ?? "0") >= "5" ? 1 : 0);
  return base === 0 ? 0 : (sinal * base) / 10 ** t.casas;
}

/** Toque em − ou +. Sem resposta: começa em `inicio` do tipo, ou anda um passo a partir de `base` (valor sugerido na tela).
 *  − nunca aumenta e + nunca diminui: um valor salvo fora do limite da tela fica onde está. */
export function somarPasso(n: NomeCampo, valor: number | null, dir: 1 | -1, o: { passo?: number; base?: number } = {}): number {
  const t = tipo(n), de = valor ?? o.base;
  if (de == null) return t.inicio;
  const r = limitarCampo(n, arredonda(de + dir * (o.passo || t.passo), t.casas));
  return dir > 0 ? Math.max(de, r) : Math.min(de, r);
}

/** Só o número, como a pessoa digita ("2,5", "72,0", "07:30"). */
export function formatarCampo(n: NomeCampo, v: number): string {
  const t = tipo(n);
  if (t.horario) return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
  let s = (arredonda(v, t.casas) || 0).toFixed(t.casas);
  for (let i = t.casas; i > (t.fixas ?? 0) && s.endsWith("0"); i--) s = s.slice(0, -1);
  return s.replace(/\.$/, "").replace(".", ",");
}

const mostrado = (n: NomeCampo, v: number) => (tipo(n).milhar ? formatarCampo(n, v).replace(/\B(?=(\d{3})+$)/g, ".") : formatarCampo(n, v));
const comUnidade = (t: TipoCampo, s: string) => `${s}${t.unidade ? `${t.junto ? "" : " "}${t.unidade}` : ""}`;

/** Número com a unidade; "—" quando não respondido. */
export const textoCampo = (n: NomeCampo, v: number | null): string => (v == null ? "—" : comUnidade(tipo(n), mostrado(n, v)));

/** O que o leitor de tela fala: valor e unidade por extenso. */
export function falaCampo(n: NomeCampo, v: number | null): string {
  const t = tipo(n);
  return v == null ? "sem resposta" : `${formatarCampo(n, v)} ${t.fala[v === 1 ? 0 : 1]}`.trim();
}

const rotuloDiz = (n: NomeCampo, rotulo: string) => !tipo(n).fala[1] || rotulo.toLowerCase().includes(tipo(n).fala[1]);
/** Nome do campo aberto: "Duração do treino em minutos"; "Minutos" fica "Minutos". */
export const rotuloComUnidade = (n: NomeCampo, rotulo: string) => (rotuloDiz(n, rotulo) ? rotulo : `${rotulo} em ${tipo(n).fala[1]}`);
/** Nome do número fechado: rótulo e valor, sem repetir a unidade que o rótulo já diz. */
export const rotuloFalado = (n: NomeCampo, rotulo: string, v: number | null) =>
  `${rotulo}: ${v != null && rotuloDiz(n, rotulo) ? formatarCampo(n, v) : falaCampo(n, v)}`;

/** Aviso do valor inválido: "De X a Y". */
export const faixaCampo = (n: NomeCampo) => {
  const t = tipo(n), curto = (s: string) => s.replace(/,0+(?= |$|[^\d])/, "");
  return `De ${curto(mostrado(n, t.min))} a ${curto(textoCampo(n, t.max))}`;
};

/** #254 O que fazer ao fechar o campo digitado. Texto igual ao de abertura não grava (abrir e sair não vira registro). */
export function decidirCampo(n: NomeCampo, txt: string, ini: string): { acao: "nada" } | { acao: "invalido" } | { acao: "grava"; n: number } {
  if (txt.trim() === ini.trim()) return { acao: "nada" };
  const v = lerCampo(n, txt);
  return v == null ? { acao: "invalido" } : { acao: "grava", n: v };
}
