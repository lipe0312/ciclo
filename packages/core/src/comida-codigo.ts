// #572 Código de barras na Comida: o dígito verificador (EAN-13, EAN-8, UPC-A), o produto do Open Food Facts normalizado em
// porções (1 unidade, porção do rótulo, 100 g/ml) com kcal e proteína de cada, e o critério do selo. Carboidrato e gordura
// seguem adiados (decisão do dono): aqui só kcal e proteína. Puro, sem rede: o Worker busca e chama `normalizarProdutoOff`.

export type FormatoCodigo = "ean13" | "ean8" | "upca";
export type ValidacaoCodigo = { ok: true; codigo: string; formato: FormatoCodigo } | { ok: false; erro: string };
export interface PorcaoProduto { id: "unidade" | "rotulo" | "100"; rotulo: string; g: number; kcal: number | null; prot: number | null }
export interface ProdutoCodigo {
  codigo: string; nome: string; marca: string | null; unidade: "g" | "ml";
  por100: { kcal: number | null; prot: number | null };
  porcoes: PorcaoProduto[];
  /** Selo só com critério: kcal (direta, não convertida de kJ) e proteína presentes E tabela nutricional completa no OFF. */
  conferido: boolean; selo: string;
}

export const SELO_CONFERIDO = "Conferido no Open Food Facts";
export const SELO_CONFIRA = "Confira o rótulo";
export const MSG_NAO_ACHEI = "Não achei esse código. Mande a foto da tabela para a sua IA ou digite os valores.";
export const MSG_CODIGO_INVALIDO = "Esse número não é um código de barras válido. Confira os dígitos embaixo das barras.";
/** Campos pedidos ao OFF: só o que a normalização usa (resposta pequena, cabe no cache). */
export const CAMPOS_OFF = "code,product_name,product_name_pt,brands,quantity,product_quantity,product_quantity_unit,serving_size,serving_quantity,nutriments,states_tags";
/** Buscas por código fora do cache, por conta e por dia (o cache e o "não achado" não contam): acima disso, 429. */
export const COTA_CODIGO_DIA = 60;
export const MSG_SEM_COTA_CODIGO = "Muitas buscas por código hoje. Digite os valores do rótulo ou tente de novo amanhã.";
/** Teto da resposta do OFF lida pelo Worker (com `fields`, um produto tem poucos KB). */
export const MAX_BYTES_OFF = 256 * 1024;
/** Só o código sai na URL. */
export const URL_OFF_CODIGO = (codigo: string) => `https://world.openfoodfacts.org/api/v2/product/${codigo}.json?fields=${CAMPOS_OFF}`;
/** Até onde "1 unidade" é a porção que já vem marcada; acima (pote de whey, litro de leite) começa pela porção do rótulo. */
const UNIDADE_INICIAL_MAX = 600;

/** Dígito verificador GS1 (mod 10, pesos 3 e 1 a partir da direita, sem o próprio dígito). */
function digitoGs1(corpo: string): number {
  let s = 0;
  for (let i = 0; i < corpo.length; i++) s += Number(corpo[corpo.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (s % 10)) % 10;
}

/** Aceita espaços e hífens; 13 = EAN-13, 8 = EAN-8, 12 = UPC-A (vira EAN-13 com 0 na frente: a chave do OFF e do cache). */
export function validarCodigo(entrada: string): ValidacaoCodigo {
  const d = String(entrada ?? "").replace(/[\s-]/g, "");
  const ruim = { ok: false as const, erro: MSG_CODIGO_INVALIDO };
  if (!/^\d+$/.test(d) || ![8, 12, 13].includes(d.length) || /^0+$/.test(d)) return ruim;
  if (digitoGs1(d.slice(0, -1)) !== Number(d[d.length - 1])) return ruim;
  if (d.length === 12) return { ok: true, codigo: `0${d}`, formato: "upca" };
  return { ok: true, codigo: d, formato: d.length === 8 ? "ean8" : "ean13" };
}

/** Palavras que dizem "isto é um código de produto" (o número sozinho também vale). */
const CONTEXTO_CODIGO = /c[oó]digo|barras|\b(?:ean|upc|gtin)\b/i;
/** Um código válido no texto, só com contexto de produto: o número sozinho ("7894900027013") ou junto de código/barras/EAN/UPC/GTIN
 *  ("código 7894900027013"). Número no meio de frase, com + na frente (telefone com DDI) ou mais de um número = null: nada vai ao OFF. */
export function codigoDoTexto(texto: string): string | null {
  const t = String(texto ?? "").trim();
  const achados = t.match(/(?<![\d+])\+?\d{8,14}(?!\d)/g);
  if (!achados || achados.length !== 1 || achados[0].startsWith("+")) return null;
  if (t !== achados[0] && !CONTEXTO_CODIGO.test(t)) return null;
  const v = validarCodigo(achados[0]);
  return v.ok ? v.codigo : null;
}

const limpar = (s: unknown, max: number) =>
  typeof s === "string" ? s.replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f\u007f«»<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
const numero = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const plaus = (n: number | null, max: number) => (n != null && n >= 0 && n <= max ? n : null);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Resposta crua do OFF (API v2) → produto com porções, ou null (não achado, sem nome, JSON estranho). */
export function normalizarProdutoOff(json: unknown, codigo: string): ProdutoCodigo | null {
  if (!json || typeof json !== "object") return null;
  const j = json as { status?: unknown; product?: unknown };
  if (j.status === 0 || !j.product || typeof j.product !== "object") return null;
  const p = j.product as Record<string, unknown>;
  const nome = limpar(p.product_name_pt, 60) || limpar(p.product_name, 60);
  if (!nome) return null;
  const marca = limpar(String(p.brands ?? "").split(",")[0], 40) || null;
  const qtdTexto = typeof p.quantity === "string" ? p.quantity.toLowerCase() : "";
  const unidadeQtd = typeof p.product_quantity_unit === "string" ? p.product_quantity_unit.toLowerCase() : "";
  const unidade: "g" | "ml" = unidadeQtd === "ml" || (!unidadeQtd && /\d\s*(ml|l)\b/.test(qtdTexto)) ? "ml" : "g";

  const n = (p.nutriments && typeof p.nutriments === "object" ? p.nutriments : {}) as Record<string, unknown>;
  const kcalDireta = plaus(numero(n["energy-kcal_100g"]), 900);
  const kj = numero(n.energy_100g);
  const kcal100 = kcalDireta ?? (kj != null ? plaus(Math.round(kj / 4.184), 900) : null);
  const prot100 = plaus(numero(n.proteins_100g), 100);

  const porcao = (id: PorcaoProduto["id"], rotulo: string, g: number): PorcaoProduto => ({
    id, rotulo, g,
    kcal: kcal100 == null ? null : Math.round((kcal100 * g) / 100),
    prot: prot100 == null ? null : Math.round((prot100 * g) / 10) / 10,
  });
  const porcoes: PorcaoProduto[] = [];
  const qtd = plaus(numero(p.product_quantity), 5000);
  const multipack = /\d\s*[x×]\s*\d/.test(qtdTexto);
  if (qtd && qtd >= 1 && !multipack) porcoes.push(porcao("unidade", `1 unidade (${r1(qtd)} ${unidade})`, r1(qtd)));
  const serv = plaus(numero(p.serving_quantity), 2000);
  if (serv && serv >= 1 && !porcoes.some((x) => x.g === r1(serv))) porcoes.push(porcao("rotulo", `Porção do rótulo (${r1(serv)} ${unidade})`, r1(serv)));
  if (!porcoes.some((x) => x.g === 100)) porcoes.push(porcao("100", `100 ${unidade}`, 100));

  const estados = Array.isArray(p.states_tags) ? p.states_tags : [];
  const conferido = kcalDireta != null && prot100 != null && estados.includes("en:nutrition-facts-completed");
  return { codigo, nome, marca, unidade, por100: { kcal: kcal100, prot: prot100 }, porcoes: porcoes.slice(0, 3), conferido, selo: conferido ? SELO_CONFERIDO : SELO_CONFIRA };
}

/** A porção que já vem marcada no cartão: a unidade se for de uma vez (lata, pote pequeno); senão a do rótulo; senão 100. */
export function porcaoInicial(p: ProdutoCodigo): PorcaoProduto | undefined {
  const un = p.porcoes.find((x) => x.id === "unidade");
  if (un && un.g <= UNIDADE_INICIAL_MAX) return un;
  return p.porcoes.find((x) => x.id === "rotulo") ?? p.porcoes.find((x) => x.id === "100") ?? un;
}

/** O texto que vira o registro: "Coca-Cola Original (1 unidade, 600 ml)" ou "Iogurte (100 g)". */
export function textoDoProduto(p: ProdutoCodigo, porcao: PorcaoProduto): string {
  const q = porcao.id === "unidade" ? `1 unidade, ${porcao.g} ${p.unidade}` : `${porcao.g} ${p.unidade}`;
  return `${p.nome} (${q})`;
}
