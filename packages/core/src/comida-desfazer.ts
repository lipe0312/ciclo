// #730 O que o desfazer do último envio do Chat deixa de fora. Puro, sem dependências.
import { LIMITE_ITEM, lerItensGravados } from "./comida-correcao.ts";

/**
 * Linha que o app editou ou o Chat corrigiu depois do envio: sai do lote, mas continua marcando qual foi o último envio
 * (o desfazer não passa a oferecer o anterior). Só letras e "_": é um valor de `food_log.lote`, sem migration.
 */
export const LOTE_FORA = "fora_";
export const loteDoRegistro = (lote: string) => (lote.startsWith(LOTE_FORA) ? lote.slice(LOTE_FORA.length) : lote);
/**
 * Linha do Chat que foi mexida e ainda está no lote (editada no app antes da #367, sem migration): o texto ou os valores já
 * não são os que o envio gravou. O PUT do app marca a origem "local"; e o total deixa de bater com os itens gravados.
 */
export function mexidaForaDoChat(r: { via: string | null; source: string; kcal: number | null; protein: number | null; items: string | null }): boolean {
  if (r.via !== "mcp") return false;
  if (r.source !== "claude") return true;
  const itens = lerItensGravados(r.items);
  if (!itens?.length || itens.length >= LIMITE_ITEM.itens) return false; // lista cortada no teto não serve de foto
  const soma = (k: "kcal" | "prot") => itens.reduce((s, i) => s + i[k], 0);
  return Math.abs((r.kcal ?? 0) - soma("kcal")) > 1.5 || Math.abs((r.protein ?? 0) - soma("prot")) > 1.5;
}
