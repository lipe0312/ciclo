// #763 O que o texto da comida diz além do alimento: valores informados ("250 kcal", "8 g de proteína"), "um pão e meio"
// e nomes de alimento próprio. Puro, sem dependências, no pacote inicial do app; o texto da pessoa é dado, nunca instrução.
const sem = (s: string) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// ---------- valores informados pela pessoa ----------
export interface Valores { kcal?: number; prot?: number }
const N = String.raw`(\d{1,3}(?:\.\d{3})+(?!\d)|\d+(?:[.,]\d+)?)`;
const KCAL = String.raw`(?<![\d.,a-z])(?:${N}\s*(?:kcals?|calorias?|cal)\b|(?:kcal|calorias?)\s*[:=]\s*${N})`;
const PROT = String.raw`(?<![\d.,a-z])(?:${N}\s*(?:(?:g|gr|grs|gramas?)\s*(?:de\s+)?|de\s+)(?:proteinas?|prot)\b(?!\s+(?:de|da|do)\b)|(?:proteinas?|prot)\s*[:=]\s*${N}(?:\s*(?:gramas?|grs?|g)\b)?)`;
const VAL = `(?:${KCAL}|${PROT})`;
const RE_KCAL = new RegExp(KCAL, "g"), RE_PROT = new RegExp(PROT, "g");
/** Separador logo antes de um valor ("coxinha, 250 kcal e 8 g de proteína"): o valor é do alimento que vem antes. */
const SEPARA = new RegExp(String.raw`(?:\s*[,;+·(]\s*|\s*\n\s*|\s+(?:e|com|mais)\s+)(?=${VAL}\s*(?:$|[,;\n+·.)]|(?:e|com|mais)\b|${VAL}))`, "g");
export const juntarValores = (texto: string) => texto.replace(SEPARA, " ");
const numero = (s: string | undefined, max: number) => {
  if (s === undefined) return undefined;
  const n = Number(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s.replace(",", "."));
  return Number.isFinite(n) && n <= max ? n : undefined;
};
/** Um trecho sem acento → o que sobra (o alimento) e os números que a pessoa escreveu. */
export function lerValores(parte: string): Valores & { resto: string; temValor: boolean } {
  let k: number | undefined, p: number | undefined;
  const resto = parte
    .replace(RE_PROT, (_m, a, b) => { p ??= numero(a ?? b, 1000); return " "; })
    .replace(RE_KCAL, (_m, a, b) => { k ??= numero(a ?? b, 20_000); return " "; });
  return { resto, temValor: k !== undefined || p !== undefined, ...(k !== undefined ? { kcal: k } : {}), ...(p !== undefined ? { prot: p } : {}) };
}
/**
 * Os números da pessoa sobre um alimento da base (por 100 g). Sem quantidade dita, o peso sai do valor informado ("frango
 * 300 kcal" não é 12 filés); o que ela não informou é estimado sobre esse peso.
 */
export function aplicarValores(per100: { kcal: number; prot: number }, v: Valores, g: number, temQtd: boolean): { g: number; kcal: number; prot: number } {
  const peso = temQtd ? g : Math.min(2000, v.kcal !== undefined && per100.kcal > 0 ? (v.kcal * 100) / per100.kcal : v.prot !== undefined && per100.prot > 0 ? (v.prot * 100) / per100.prot : g);
  return { g: peso, kcal: v.kcal ?? (per100.kcal * peso) / 100, prot: v.prot ?? (per100.prot * peso) / 100 };
}
const LIGA = "hoje|ontem|anteontem|eu|comi|tomei|bebi|almocei|jantei|lanchei|no|na|o|a|os|as|um|uma|de|do|da|com|e|mais|tambem|depois|so";
/** Refeição e ligação saem das pontas ("almoço: coxinha" → "Coxinha"; "bolo de café" fica inteiro). */
const NA_FRENTE = new RegExp(`^(?:(?:${LIGA}|\\d+|cafe da manha|almoco|jantar|janta|lanche|ceia|no cafe)\\b\\s*)+`);
const NO_FIM = new RegExp(`(?:\\s*\\b(?:(?:no|na) (?:cafe(?: da manha)?|almoco|jantar|janta|lanche|ceia)|${LIGA}))+$`);
/** Nome do que a base não conhece mas a pessoa deu os números ("coxinha 250 kcal" → "Coxinha"). */
export function nomeInformado(resto: string): string {
  const n = sem(resto).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().replace(NA_FRENTE, "").replace(NO_FIM, "").trim().slice(0, 60);
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : "Refeição";
}

// ---------- "um pão e meio" ----------
const POR_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const QTD = String.raw`(?<![\d.,])\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|\d+)`;
const PALAVRA = String.raw`(?!(?:e|com|mais|g|gr|grs|gramas?|ml|kcal|cal)\b)[a-z]+`;
const E_MEIO = new RegExp(String.raw`${QTD}\s+(${PALAVRA}(?: (?:de )?${PALAVRA}){0,2}?)\s+e\s+mei[oa]\b(?=\s*(?:$|[,;.!?+\n·)]|(?:e|com|mais|no|na|hoje|ontem|agora)\b)|\s+de\s+(?:manha|tarde|noite)\b)`, "g");
const MEDIDA_E_MEIO = new RegExp(String.raw`${QTD}\s+(copos?|xicaras?|colher(?:es)?|conchas?|pratos?|fatias?|potes?|latas?|scoops?|pedacos?|escumadeiras?|tigelas?)\s+e\s+mei[oa]\b(?=\s+de\b)`, "g");
/** "um pao e meio" → "1.5 pao". "um pao e meio copo de leite" fica como está (meio copo é outro item). */
export function eMeio(texto: string): string {
  const soma = (_m: string, n: string, f: string) => `${(POR_EXTENSO[n] ?? Number(n)) + 0.5} ${f}`;
  return texto.replace(MEDIDA_E_MEIO, soma).replace(E_MEIO, soma);
}

// ---------- nomes de alimento próprio ----------
export const escapa = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const letras = (n: number): string => (n < 26 ? "" : letras(Math.floor(n / 26) - 1)) + String.fromCharCode(97 + (n % 26));
/**
 * Troca cada nome de alimento próprio por uma marca só de letras antes de ler quantidades e separar itens: "barra de
 * proteína com coco" não se parte no "com", e o número de um nome ("7 belo") não vira quantidade. O nome mais longo vence.
 */
export function protegerNomes(texto: string, nomes: readonly { chave: string; nome: string }[]): { texto: string; marcas: Map<string, string> } {
  const marcas = new Map<string, string>();
  let out = texto;
  [...nomes].sort((a, b) => b.nome.length - a.nome.length).forEach((x, i) => {
    const palavras = sem(x.nome).split(/[\s-]+/).filter(Boolean).map((w) => `${escapa(w)}(?:s|es)?`);
    if (!palavras.length) return;
    const marca = `qzp${letras(i)}`;
    marcas.set(x.chave, marca);
    out = out.replace(new RegExp(`(?<![a-z0-9])${palavras.join("[\\s-]+")}(?![a-z0-9])`, "g"), ` ${marca} `);
  });
  return { texto: out, marcas };
}
