// #270 Quantidade da porção para o espelho sanitizado: o texto escrito ("2 fatias do João", "um pouco") nunca sai; sai só o
// NÚMERO e a UNIDADE de uma lista fechada (as medidas que o app já reconhece em porcoes.ts), no formato "<n> <unidade>".
// Sem número, sem unidade da lista ou fora da faixa → null. Regra pura (TS, sem dependências): é a mesma no script, na rota e no cron.

/** [termos sem acento (regex), singular, plural, máximo]. A ordem importa: o mais específico vem antes ("colher de chá" antes de "colher"). */
const UNIDADES: readonly [string, string, string, number][] = [
  ["unidades?|unds?|uns?", "unidade", "unidades", 100],
  ["gramas?|grs?|g", "g", "g", 5000],
  ["mililitros?|ml", "ml", "ml", 5000],
  ["colher(?:es)? de cha|colherzinhas?", "colher de chá", "colheres de chá", 100],
  ["colher(?:es)? de sopa|colher(?:es)?|colheradas?", "colher de sopa", "colheres de sopa", 100],
  ["conchas?", "concha", "conchas", 100],
  ["escumadeiras?", "escumadeira", "escumadeiras", 100],
  ["copos?", "copo", "copos", 100],
  ["xicaras?", "xícara", "xícaras", 100],
  ["pratos?|pratoes|pratao", "prato", "pratos", 100],
  ["punhados?", "punhado", "punhados", 100],
  ["pegador(?:es)?", "pegador", "pegadores", 100],
  ["tigelas?|cumbucas?", "tigela", "tigelas", 100],
  ["fatias?", "fatia", "fatias", 100],
  ["pedac(?:o|inho)s?", "pedaço", "pedaços", 100],
  ["files?", "filé", "filés", 100],
  ["bifes?", "bife", "bifes", 100],
  ["latas?|latinhas?", "lata", "latas", 100],
  ["potes?|potinhos?", "pote", "potes", 100],
  ["scoops?|dosador(?:es)?", "scoop", "scoops", 100],
  ["porcao|porcoes", "porção", "porções", 100],
];
/** Unidades que a quantidade do espelho pode ter (singular e plural, como o app escreve). */
export const QTD_UNIDADES: readonly string[] = [...new Set(UNIDADES.flatMap(([, s, p]) => [s, p]))];

const NUM_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, meio: 0.5, meia: 0.5 };
const NUM = `\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|${Object.keys(NUM_EXTENSO).join("|")}`;
// um único regex: o 1º par "número + unidade" colados (só espaço no meio) cujo número cabe na faixa da unidade
const RE = new RegExp(`(?<![\\d.,/a-z])(${NUM})\\s*(${UNIDADES.map(([t]) => `(${t})`).join("|")})(?![a-z])`, "g");
const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const fmt = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

function numero(t: string): number {
  if (t in NUM_EXTENSO) return NUM_EXTENSO[t];
  const f = /^(\d+)\/(\d+)$/.exec(t);
  return f ? Number(f[1]) / Number(f[2]) : Number(t.replace(",", "."));
}

/** "2 fatias de pizza do João" → "2 fatias"; "300 ml" → "300 ml"; "um pouco" → null. Nunca devolve parte do texto de entrada. */
export function quantidadeEspelho(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  for (const m of sem(texto.slice(0, 200)).matchAll(RE)) {
    const n = numero(m[1]);
    const i = m.slice(3).findIndex((g) => g !== undefined);
    const [, sing, plural, max] = UNIDADES[i];
    if (!Number.isFinite(n) || n <= 0 || n > max) continue;
    const r = Math.round(n * 10) / 10;
    if (r <= 0) continue;
    return `${fmt(r)} ${r >= 2 ? plural : sing}`;
  }
  return null;
}
