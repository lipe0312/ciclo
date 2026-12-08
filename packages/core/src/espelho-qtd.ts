// #270 Quantidade da porção para o espelho sanitizado: o texto escrito ("2 fatias do João", "um pouco") nunca sai; sai só o
// NÚMERO e a UNIDADE de uma lista fechada, no formato "<n> <unidade>". A lista é a que o app já reconhece: as medidas caseiras
// (porcoes.ts), as unidades dos alimentos e dos pratos do catálogo, mais g e ml. Sem número, sem unidade da lista, número
// negativo, preso a outro número (telefone, CPF) ou fora da faixa → null. Regra pura (TS, sem dependências): a mesma no script, na
// rota e no cron.
import { ALIMENTOS_COMUNS, escRe } from "./alimentos.ts";
import { MEDIDA_NM, MEDIDA_TERMOS_FONTE, PRATOS } from "./porcoes.ts";

interface Un { sing: string; plural: string; max: number }
const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const semParenteses = (s: string) => s.replace(/ \(.*\)$/, ""); // "pratão (prato fundo cheio)" → "pratão"

interface Tabela { termos: [string, Un][]; ordem: number[]; re: RegExp; unidades: string[] }
let _t: Tabela | null = null;
// montada na 1ª chamada (e não ao importar): o app não paga por isto no carregamento
function tabela(): Tabela {
  if (_t) return _t;
  // [termo (regex sem acento), unidade]. As medidas do app vêm primeiro; "colher" sozinha (o app só pega "colheres") entra à parte.
  const TERMOS: [string, Un][] = [];
  const nomes = new Set<string>();
  const add = (termo: string, sing: string, plural: string, max = 100) => { TERMOS.push([termo, { sing, plural, max }]); nomes.add(sing); nomes.add(plural); };
  add("gramas?|grs?|g", "g", "g", 5000);
  add("mililitros?|ml", "ml", "ml", 5000);
  add("unidades?|unds?|uns?", "unidade", "unidades"); // "2 un" (o app grava assim)
  add("colher(?:es)? de cha|colherzinhas?", "colher de chá", "colheres de chá");
  add("colher(?:es)? de sopa|colher(?:es)?|colheradas?", "colher de sopa", "colheres de sopa");
  for (const [termo, id] of MEDIDA_TERMOS_FONTE) { const nm = MEDIDA_NM[id]; if (nm) add(termo, semParenteses(nm[0]), semParenteses(nm[1])); }
  add("porcao|porcoes", "porção", "porções");
  // unidades dos alimentos e dos pratos do catálogo (ovo, pão, banana, metade, scoop…), com o plural do app
  const dosAlimentos = [...ALIMENTOS_COMUNS.flatMap((a) => a.unidades.map((u) => [u.nome, u.pl ?? `${u.nome}s`] as const)), ...PRATOS.map((p) => [p.porcao.nome, p.porcao.pl] as const)];
  for (const [nome, pl] of dosAlimentos) if (!nomes.has(nome)) add(`${escRe(sem(nome))}|${escRe(sem(pl))}`, nome, pl);
  // o termo mais longo vence ("pão de queijo" antes de "pão"); cada termo é um grupo, para saber qual casou
  const ordem = [...TERMOS.keys()].sort((a, b) => TERMOS[b][0].length - TERMOS[a][0].length);
  const re = new RegExp(
    // número que não começa no meio de outro (dígito, ponto, vírgula, barra, letra), não é negativo/intervalo (hífen, traço) e não vem logo
    // depois de outro número com espaço ou hífen (telefone "98765 4321", "9876-4321", CPF "123.456.789-09")
    `(?<![\\d.,/a-z+\\-\\u2010-\\u2015\\u2212])(?<!\\d\\s)(${NUM})\\s*(${ordem.map((i) => `(${TERMOS[i][0]})`).join("|")})(?![a-z])`, "g");
  return (_t = { termos: TERMOS, ordem, re, unidades: [...nomes] });
}
/** Unidades que a quantidade do espelho pode ter (singular e plural, como o app escreve). */
export const unidadesQtd = (): readonly string[] => tabela().unidades;

const NUM_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, meio: 0.5, meia: 0.5 };
// misto ("1 1/2"), fração, milhar pt-BR ("1.500"), decimal, por extenso
const NUM = `\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d{1,3}(?:\\.\\d{3})+|\\d+(?:[.,]\\d+)?|${Object.keys(NUM_EXTENSO).join("|")}`;

function numero(t: string): number {
  if (t in NUM_EXTENSO) return NUM_EXTENSO[t];
  const m = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(t);
  if (m) return m[3] === "0" ? NaN : Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]);
  if (/^\d{1,3}(?:\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return Number(t.replace(",", "."));
}
const fmt = (n: number) => String(n).replace(".", ",");

/** "2 fatias de pizza do João" → "2 fatias"; "300 ml" → "300 ml"; "1 1/2 fatias" → "1,5 fatia"; "um pouco" → null. Nunca devolve parte do texto de entrada. */
export function quantidadeEspelho(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const { termos, ordem, re } = tabela();
  for (const m of sem(texto.slice(0, 200)).matchAll(re)) {
    const n = numero(m[1]);
    const g = m.slice(3).findIndex((x) => x !== undefined);
    const { sing, plural, max } = termos[ordem[g]][1];
    if (!Number.isFinite(n) || n > max) continue;
    const r = Math.round(n * 100) / 100;
    if (r <= 0) continue;
    return `${fmt(r)} ${r >= 2 ? plural : sing}`;
  }
  return null;
}
