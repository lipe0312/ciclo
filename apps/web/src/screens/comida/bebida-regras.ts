import { kcalBebida } from "@ciclo/core";
import type { MedidaBebida } from "@ciclo/core";

export const PRESETS = {
  cerveja: { nome: "Cerveja", ml: 350, teor: 5 },
  vinho: { nome: "Vinho", ml: 150, teor: 12 },
  destilado: { nome: "Destilado", ml: 50, teor: 40 },
  outra: { nome: "Outra", ml: null, teor: null },
};
export type Preset = keyof typeof PRESETS;

export function sugerirBebida(texto: string): Preset | null {
  const normal = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const tipo = normal.match(/\b(cervejas?|vinhos?|vodkas?|gins?|whisk(?:y|ies)|uisques?|cachacas?|destilados?|drinks?)\b/)?.[0];
  if (!tipo) return null;
  if (tipo.startsWith("cerveja")) return "cerveja";
  if (tipo.startsWith("vinho")) return "vinho";
  return tipo.startsWith("drink") ? "outra" : "destilado";
}

export function medidaBebida(volume: string, teor: string, vezes: number): MedidaBebida | null {
  const ml = Math.round(Number(volume.replace(",", ".")) * vezes * 100) / 100;
  const abv = teor.trim() ? Number(teor.replace(",", ".")) : null;
  if (!(ml >= .01 && ml <= 10000)) return null;
  if (abv != null && (!(abv >= .01 && abv <= 100) || (kcalBebida(ml, abv) ?? 0) > 20000)) return null;
  return { ml, teor: abv };
}
