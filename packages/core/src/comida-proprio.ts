// #763 Alimento próprio: a pessoa cadastra nome, calorias e proteína da porção do rótulo (carboidrato, gordura e peso
// opcionais) e ele passa a ser reconhecido. Mora na base pessoal (food_item) sem coluna nova: chave "meu-…", valores por
// 100 g e, na unidade, o que o rótulo não disse. Puro, sem dependências.
import { dePorUnidade } from "./alimentos.ts";
import type { Alimento, Unidade } from "./alimentos.ts";
import { nomeReservado } from "./comida-texto.ts";

export const LIMITE_PROPRIO = { nome: 60, kcal: 5000, prot: 400, carb: 1000, gord: 500, g: 1000 } as const;
export interface DadosProprio { nome: string; kcal: number; prot: number; carb: number | null; gord: number | null; /** gramas da porção; null = o peso não foi dito */ g: number | null }
const RESERVADO = new Set(["com", "mais", "sem", "que", "kcal", "cal", "calorias", "proteina", "proteinas", "gramas", "hoje", "ontem", "uma", "dos", "das"]);
const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export type CampoProprio = keyof DadosProprio;
export type ProprioValidado = { ok: true; dados: DadosProprio } | { ok: false; /** o erro do primeiro campo */ erro: string; campo: CampoProprio; erros: Partial<Record<CampoProprio, string>> };
/** Todos os campos errados de uma vez, na ordem da folha (a tela marca cada um e foca o primeiro). */
export function validarProprio(x: unknown): ProprioValidado {
  const o = (x ?? {}) as Record<string, unknown>, erros: Partial<Record<CampoProprio, string>> = {};
  const nome = typeof o.nome === "string" ? o.nome.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
  if (nome.length < 3 || nome.length > LIMITE_PROPRIO.nome || !/[a-z]{2}/.test(sem(nome)) || RESERVADO.has(sem(nome))) erros.nome = `Nome: de 3 a ${LIMITE_PROPRIO.nome} letras.`;
  else if (nomeReservado(nome)) erros.nome = "Nome de refeição ou de hora não serve: use o nome do alimento.";
  const vazio = (v: unknown) => v === undefined || v === null || v === "";
  const faixa = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);
  const kcal = faixa(o.kcal, 0, LIMITE_PROPRIO.kcal), prot = faixa(o.prot, 0, LIMITE_PROPRIO.prot);
  if (kcal === null) erros.kcal = `Calorias da porção: de 0 a ${LIMITE_PROPRIO.kcal}.`;
  if (prot === null) erros.prot = `Proteína da porção: de 0 a ${LIMITE_PROPRIO.prot} g.`;
  const carb = vazio(o.carb) ? null : faixa(o.carb, 0, LIMITE_PROPRIO.carb), gord = vazio(o.gord) ? null : faixa(o.gord, 0, LIMITE_PROPRIO.gord);
  if (!vazio(o.carb) && carb === null) erros.carb = `Carboidrato: de 0 a ${LIMITE_PROPRIO.carb} g.`;
  if (!vazio(o.gord) && gord === null) erros.gord = `Gordura: de 0 a ${LIMITE_PROPRIO.gord} g.`;
  const g = vazio(o.g) ? null : faixa(o.g, 1, LIMITE_PROPRIO.g);
  if (!vazio(o.g) && g === null) erros.g = `Peso da porção: de 1 a ${LIMITE_PROPRIO.g} g.`;
  if (g !== null && kcal !== null && prot !== null && (kcal > g * 9 || Math.max(prot, carb ?? 0, gord ?? 0) > g)) erros.g = `Valores altos demais para uma porção de ${g} g: confira o peso.`;
  const campo = (["nome", "kcal", "prot", "carb", "gord", "g"] as const).find((c) => erros[c]);
  if (campo) return { ok: false, erro: erros[campo]!, campo, erros };
  return { ok: true, dados: { nome, kcal: kcal!, prot: prot!, carb, gord, g } };
}

/** Sem o peso, a porção vale 100 g (ou o bastante para os valores caberem por 100 g); a tela nunca mostra esse número. */
export function alimentoProprio(key: string, d: DadosProprio): Alimento {
  const g = d.g ?? Math.min(LIMITE_PROPRIO.g, Math.max(100, Math.ceil(Math.max(d.kcal / 9, d.prot, d.carb ?? 0, d.gord ?? 0))));
  const unidade: Unidade = { nome: "porção", g, pl: "porções", ...(d.g === null ? { semPeso: true } : {}), ...(d.carb === null ? { semCarb: true } : {}), ...(d.gord === null ? { semGord: true } : {}) };
  const m = dePorUnidade(g, { kcal: d.kcal, prot: d.prot, carb: d.carb ?? 0, gord: d.gord ?? 0 });
  return { key, nome: d.nome, curto: d.nome, termos: [sem(d.nome)], ...m, unidades: [unidade], fonte: "usuario" };
}
/** Os valores da porção, como a pessoa digitou (para a folha de edição). */
export function dadosDoProprio(a: Alimento): DadosProprio {
  const u = a.unidades[0], f = u.g / 100, r = (n: number) => Math.round(n * f * 10) / 10;
  return { nome: a.nome, kcal: Math.round(a.kcal * f), prot: r(a.prot), carb: u.semCarb ? null : r(a.carb), gord: u.semGord ? null : r(a.gord), g: u.semPeso ? null : u.g };
}
