// #576 Água ao longo do dia e janela de jejum, ambos opcionais (desligados por padrão). Puro. Fica fora do índice do core: a tela Comida
// e o Worker importam `@ciclo/core/comida-jejum`.
//  - Água: o +250 ml grava no MESMO registro de água do check-out do Diário (fonte única, #199); aqui só a conta e o texto.
//  - Jejum: só uma janela de alimentação e uma leitura "aberta até 20h" / "em jejum há 14 h" pelos horários das refeições registradas.
//    Sem cronômetro próprio, sem notificação e sem juízo de saúde: é uma conta de horas.
import type { Meal } from "./comida.ts";

// ---------- água ----------
export const AGUA_PASSO_ML = 250, AGUA_MAX_ML = 10000;

/** O valor do check-out depois de +250 ml, ou null se passaria de 10 L (o servidor aceita até aí). */
export const somarAgua = (atualMl: number | null | undefined): number | null => {
  const ml = (atualMl ?? 0) + AGUA_PASSO_ML;
  return ml > AGUA_MAX_ML ? null : ml;
};
/** Desfazer: tira os 250 ml do valor de agora (sem ir abaixo de 0). Se antes não havia valor (sem resposta), volta a não haver. */
export const desfazerAgua = (atualMl: number | null | undefined, anteriorMl: number | null | undefined): number | null => {
  const ml = Math.max(0, (atualMl ?? 0) - AGUA_PASSO_ML);
  return ml === 0 && anteriorMl == null ? null : ml;
};
const litros = (ml: number) => String(Math.round(ml / 10) / 100).replace(".", ",");
/** "Água 1,25 / 2,5 L" */
export const textoAgua = (ml: number | null | undefined, metaMl: number) => `Água ${litros(ml ?? 0)} / ${litros(metaMl)} L`;

// ---------- jejum ----------
export interface Jejum { ativo: boolean; /** hora (0-23) em que a janela de alimentação abre */ abre: number; /** hora (0-23) em que fecha */ fecha: number }
export const JEJUM_PADRAO: Readonly<Jejum> = Object.freeze({ ativo: false, abre: 12, fecha: 20 });
const hora = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 23;

/** Valida um (pedaço de) ajuste do jejum; o que não veio fica como em `base`. */
export function lerJejum(v: unknown, base: Jejum = JEJUM_PADRAO): { ok: true; jejum: Jejum } | { ok: false; erro: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, erro: "jejum: objeto { ativo, abre, fecha }" };
  const o = v as Record<string, unknown>;
  const extra = Object.keys(o).find((k) => k !== "ativo" && k !== "abre" && k !== "fecha");
  if (extra) return { ok: false, erro: `jejum.${extra}: campo desconhecido` };
  if (o.ativo !== undefined && typeof o.ativo !== "boolean") return { ok: false, erro: "jejum.ativo: true ou false" };
  if (o.abre !== undefined && !hora(o.abre)) return { ok: false, erro: "jejum.abre: hora inteira de 0 a 23" };
  if (o.fecha !== undefined && !hora(o.fecha)) return { ok: false, erro: "jejum.fecha: hora inteira de 0 a 23" };
  const jejum: Jejum = { ativo: (o.ativo as boolean | undefined) ?? base.ativo, abre: (o.abre as number | undefined) ?? base.abre, fecha: (o.fecha as number | undefined) ?? base.fecha };
  if (jejum.abre === jejum.fecha) return { ok: false, erro: "jejum: a janela abre e fecha em horas diferentes" };
  return { ok: true, jejum };
}
/** O que o servidor guardou, sem confiar: ausente ou lixo → sem jejum (padrão desligado). */
export function jejumDe(v: unknown): Jejum | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const r = lerJejum(v);
  return r.ok ? r.jejum : undefined;
}

/** Hora típica de cada refeição, para quando o registro não traz a hora em que foi feito. */
const HORA_TIPICA: Record<Meal, number> = { cafe: 8, almoco: 12, lanche: 16, jantar: 20, ceia: 22 };
/** Minuto do dia (0-1439) da refeição: o de registro se houver, senão a hora típica da refeição. */
export const minutoDaRefeicao = (meal: Meal, registradaMin?: number | null): number => registradaMin ?? HORA_TIPICA[meal] * 60;

export type EstadoJejum = { tipo: "aberta"; ate: number } | { tipo: "jejum"; horas: number; minutos: number } | { tipo: "fechada"; abre: number };
export interface MomentoDoDia { /** AAAA-MM-DD */ data: string; /** minuto do dia, 0-1439 */ min: number }
const absoluto = (m: MomentoDoDia) => Math.floor(Date.parse(`${m.data}T00:00:00Z`) / 60000) + m.min;

/**
 * Onde está a janela agora. Dentro dela: "aberta até Xh". Fora: horas desde a última refeição já registrada (a de ontem à noite e a de
 * depois da meia-noite contam; a conta atravessa a virada do dia). Fora e sem nenhuma refeição: só diz quando a janela abre.
 * A janela pode atravessar a meia-noite (abre 20h, fecha 4h).
 */
export function estadoJejum({ janela, agora, refeicoes }: { janela: Pick<Jejum, "abre" | "fecha">; agora: MomentoDoDia; refeicoes: readonly MomentoDoDia[] }): EstadoJejum {
  const h = agora.min / 60, { abre, fecha } = janela;
  const dentro = abre < fecha ? h >= abre && h < fecha : h >= abre || h < fecha;
  if (dentro) return { tipo: "aberta", ate: fecha };
  const t = absoluto(agora), ult = refeicoes.map(absoluto).filter((x) => x <= t).sort((a, b) => b - a)[0];
  if (ult === undefined) return { tipo: "fechada", abre };
  const dif = t - ult;
  return { tipo: "jejum", horas: Math.floor(dif / 60), minutos: dif % 60 };
}
/** "Janela aberta até 20h" · "Em jejum há 14 h" · "Em jejum há 40 min" · "Janela abre às 12h" */
export const textoJejum = (e: EstadoJejum): string =>
  e.tipo === "aberta" ? `Janela aberta até ${e.ate}h` : e.tipo === "fechada" ? `Janela abre às ${e.abre}h` : e.horas >= 1 ? `Em jejum há ${e.horas} h` : `Em jejum há ${e.minutos} min`;
/** Os botões − e + da janela: 1 hora por toque, dando a volta no dia e pulando a hora da outra ponta (a janela não pode ter tamanho zero). */
export const passoHora = (valor: number, direcao: -1 | 1, outra: number): number => {
  const h = (valor + direcao + 24) % 24;
  return h === outra ? (h + direcao + 24) % 24 : h;
};
