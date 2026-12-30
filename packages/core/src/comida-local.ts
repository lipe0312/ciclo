// #28 Estimativa local por alimento (porções caseiras, ~TACO): o texto vira alimentos com kcal e proteína. Puro.
import { aplicarValores, lerTexto, nomeInformado } from "./comida-texto.ts";
import type { FoodEntry } from "./comida.ts";

const norm = (s: string) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** [padrão (texto sem acento), rótulo, kcal e proteína por unidade, gramas (ou ml) de uma unidade] */
const FOOD_TABLE: [RegExp, string, number, number, number][] = [
  [/\bovos?\b/, "Ovo", 70, 6, 50], [/\bpa(o|es)\b/, "Pão", 140, 4.5, 50], [/\barroz\b/, "Arroz", 200, 4, 150], [/\bfeij/, "Feijão", 140, 9, 100],
  [/\bfrango\b/, "Frango", 250, 45, 150], [/\b(carne|bife|patinho)\b/, "Carne", 300, 40, 150], [/\bwhey\b/, "Whey", 120, 24, 30],
  [/\bbananas?\b/, "Banana", 90, 1, 100], [/\bleite\b/, "Leite", 120, 6, 200], [/\biogurte\b/, "Iogurte", 100, 8, 170], [/\bqueijo\b/, "Queijo", 100, 7, 30],
  [/\bmacarr/, "Macarrão", 300, 10, 200], [/\bbatata\b/, "Batata", 150, 3, 150], [/\baveia\b/, "Aveia", 110, 4, 30],
  [/\b(peixe|tilapia|atum)\b/, "Peixe", 180, 30, 150], [/\b(salada|alface|tomate)\b/, "Salada", 25, 1, 80],
];
const NUMBER_WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, meio: 0.5, meia: 0.5 };
const MAX_GRAMAS = 2000;

export interface FoodPart { label: string; kcal: number; prot: number }
const num = (s: string) => Number(s.replace(",", "."));

/** O que a estimativa local reconheceu no texto, alimento por alimento (o resto é ignorado: o Claude confere depois). */
export function foodParts(text: string): FoodPart[] {
  const out: FoodPart[] = [];
  for (const { parte: part, v } of lerTexto(norm(text)).trechos) { // #763 "250 kcal", "8 g de proteína": o número é o da pessoa
    const row = FOOD_TABLE.find(([re]) => re.test(part));
    if (!row) { if (v.temValor) out.push({ label: nomeInformado(part), kcal: v.kcal ?? 0, prot: v.prot ?? 0 }); continue; }
    const [, label, kcal, prot, unitG] = row;
    let units = 1;
    const g = part.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grs|gramas?|ml)\b/);
    const d = part.match(/(\d+(?:[.,]\d+)?)/);
    const w = part.match(/\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|meio|meia)\b/);
    if (g) units = num(g[1]) / unitG;
    else if (d) units = num(d[1]);
    else if (w) units = NUMBER_WORDS[w[1]];
    units = Math.max(0, Math.min(units, MAX_GRAMAS / unitG)); // #763 sem corte calado em 12 unidades: só o teto de gramas
    const q = aplicarValores({ kcal: (kcal * 100) / unitG, prot: (prot * 100) / unitG }, v, units * unitG, !!(g || d || w));
    out.push({ label, kcal: q.kcal, prot: q.prot });
  }
  return out;
}
export function estimateFood(text: string): { kcal: number; prot: number } {
  const p = foodParts(text);
  return { kcal: Math.round(p.reduce((s, x) => s + x.kcal, 0)), prot: Math.round(p.reduce((s, x) => s + x.prot, 0) * 10) / 10 };
}

/** "O que mais te dá proteína": soma por alimento reconhecido (reescalado ao total do registro quando o Claude corrigiu). */
export function topProteinFoods(entries: readonly FoodEntry[], limit = 5): { label: string; prot: number; times: number }[] {
  const acc = new Map<string, { prot: number; times: number }>();
  for (const e of entries) {
    const parts = foodParts(e.text ?? "");
    const sum = parts.reduce((s, p) => s + p.prot, 0);
    const k = e.prot != null && sum > 0 ? e.prot / sum : 1;
    for (const p of parts) { const a = acc.get(p.label) ?? { prot: 0, times: 0 }; a.prot += p.prot * k; a.times++; acc.set(p.label, a); }
  }
  return [...acc].map(([label, a]) => ({ label, prot: Math.round(a.prot * 10) / 10, times: a.times })).sort((a, b) => b.prot - a.prot).slice(0, limit);
}
