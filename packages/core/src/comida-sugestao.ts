// #763 Erro de digitação (só sugere; quem troca é a pessoa) e de quem é o número do registro. Separado de comida-texto para
// ficar fora do pacote inicial do app (só as telas de comida e o dicionário de porções usam). Puro.
import { escapa } from "./comida-texto.ts";

// ---------- erro de digitação ----------
/** Distância de edição com troca de letras vizinhas (Damerau, alinhamento ótimo). */
export function distancia(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const custo = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + custo);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
/** O termo da base parecido com a palavra (mesma 1ª letra; 1 erro, 2 em palavra longa). null = nada parecido. */
export function parecido(palavra: string, termos: Iterable<string>): string | null {
  if (palavra.length < 4) return null;
  const max = palavra.length >= 8 ? 2 : 1;
  let melhor: string | null = null, md = max + 1;
  for (const t of termos) {
    if (t === palavra) return null;
    if (t[0] !== palavra[0] || Math.abs(t.length - palavra.length) > max) continue;
    const d = distancia(palavra, t);
    if (d < md) { md = d; melhor = t; }
  }
  return melhor;
}
/** Troca no texto da pessoa (com acento e caixa dela) a palavra `de`, achada sem acento, por `para`. */
export function trocarPalavra(texto: string, de: string, para: string): string {
  const orig = [...texto];
  const plano = orig.map((c) => (c.length > 1 ? " " : c.normalize("NFD")[0].toLowerCase())).join("");
  const m = new RegExp(`(?<![a-z0-9])${escapa(de)}(?![a-z0-9])`).exec(plano);
  return m ? orig.slice(0, m.index).join("") + para + orig.slice(m.index + de.length).join("") : texto;
}

// ---------- origem do número ----------
export type OrigemRegistro = "ajuste" | "informado" | "informado-kcal" | "informado-prot" | "informado-sem-kcal" | "informado-sem-prot" | "estimativa";
/**
 * De quem é o número do registro: "ajuste" = a pessoa mexeu à mão; "informado" = todos os itens vieram dela (escritos no
 * texto ou do alimento que ela cadastrou) e o total gravado é o deles; o resto é estimativa.
 */
export function origemDoRegistro(f: { manual?: boolean; kcal: number | null; via?: string | null; source?: string; text?: string }, itens: readonly { origem: string; kcal: number; estimado?: string }[]): OrigemRegistro {
  if (f.manual) return "ajuste";
  const soma = itens.reduce((s, i) => s + i.kcal, 0);
  if (!itens.length || !itens.every((i) => i.origem === "informado") || Math.abs(soma - (f.kcal ?? 0)) > Math.max(2, soma * 0.01)) return "estimativa";
  const falta = new Set(itens.map((i) => i.estimado));
  if (falta.has("kcal") && falta.has("prot")) return "estimativa";
  // #763 só o que a pessoa escreveu é dela
  return falta.has("prot") ? "informado-kcal" : falta.has("kcal") ? "informado-prot" : falta.has("sem-prot") ? "informado-sem-prot" : falta.has("sem-kcal") ? "informado-sem-kcal" : "informado";
}
