// #43/#763 Do texto aos alimentos da base: o que a API e o corrigir usam. Separado de alimentos.ts para o app só baixar
// o leitor de texto quando a tela precisa dele. Puro, sem dependências; o texto da pessoa é dado.
import { ALIMENTOS_COMUNS, ALIMENTO_BY_KEY, baseAlimentos, ehProprio, escRe, rotulo } from "./alimentos.ts";
import type { Alimento } from "./alimentos.ts";
import { aplicarValores, lerTexto, nomeInformado, nomeReservado, protegerNomes } from "./comida-texto.ts";
import type { Leitura, Trecho } from "./comida-texto.ts";
import { foodParts } from "./comida-local.ts";
import { macrosDosItens } from "./comida-macros.ts";

const semAcento = (s: string) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const norm = (s: string) => semAcento(s).replace(/-/g, " ");
const r1 = (n: number) => Math.round(n * 10) / 10;
const termRe = new Map<string, RegExp>();
const MAX_CACHE = 300;
const re = (t: string) => {
  const hit = termRe.get(t);
  if (hit) return hit;
  if (termRe.size >= MAX_CACHE) termRe.clear(); // teto: termos pessoais não crescem o cache sem fim
  const r = new RegExp(`(?:^|[^a-z])${escRe(t)}(?:s|es)?(?=[^a-z]|$)`);
  termRe.set(t, r);
  return r;
};

export interface ParteReconhecida {
  key: string | null; nome: string; qtd: number; unidade: string; g: number; /** "3 ovos", "2 colheres de arroz", "200 g de frango" */ texto: string;
  kcal: number; prot: number; carb: number; gord: number; fonte: "pessoal" | "comum" | "estimativa";
  /** #763 sem o dado (nunca um zero falso) */ semCarb?: boolean; semGord?: boolean; /** quantidade acima do limite: pede conferência */ acima?: boolean;
}
const NUM_WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, meio: 0.5, meia: 0.5 };
const MAX_QTD_VISIVEL = 12, MAX_UN = 999, MAX_G = 2000;

/** Termos de um item: os da base comum (pela chave) mais o nome curto. A pessoa edita valores, não os termos. */
const termosDe = (a: Alimento) => ALIMENTO_BY_KEY[a.key]?.termos ?? (ehProprio(a.key) ? a.termos : [norm(a.curto)]);
// só na primeira leitura: alimentos.ts reexporta este módulo, e a lista dele ainda não existe na carga
let CONHECIDOS: string[] | null = null;
const conhecidosDaBase = () => (CONHECIDOS ??= ALIMENTOS_COMUNS.flatMap((a) => a.termos));

/**
 * Marca os nomes próprios no texto (sem acento) para a quantidade e a separação de itens não partirem o nome. Nome de
 * refeição ou de hora gravado antes de ser reservado fica de fora. `conhecidos` = outros nomes comuns (pratos).
 */
export function prepararTexto(texto: string, pessoalDado: readonly Alimento[], conhecidos: readonly string[] = []): { texto: string; pessoal: readonly Alimento[]; volta: (s: string) => string; /** marca → tamanho do nome que a pessoa deu */ tamanhos: Map<string, number> } {
  const pessoal = pessoalDado.filter((a) => !ehProprio(a.key) || !nomeReservado(a.nome));
  const meus = pessoal.filter((a) => ehProprio(a.key));
  const r = protegerNomes(texto, meus.map((a) => ({ chave: a.key, nome: a.nome })), conhecidos.length ? [...conhecidosDaBase(), ...conhecidos] : conhecidosDaBase());
  const tamanhos = new Map(meus.map((a) => [r.marcas.get(a.key) ?? a.key, norm(a.nome).length] as const));
  return { texto: r.texto, volta: r.volta, tamanhos, pessoal: pessoal.map((a) => (ehProprio(a.key) ? { ...a, termos: [r.marcas.get(a.key) ?? a.key] } : a)) };
}

/**
 * Alimento próprio × ingrediente no mesmo trecho. O primeiro nome é o do prato ("coxinha de frango" é a coxinha; "pizza
 * de coxinha" é a pizza); lado a lado, vence o nome mais comprido, pelo tamanho do que a pessoa cadastrou.
 */
export function meuVence(trecho: string, marca: string, tamanho: number, termo: string): boolean {
  const meu = trecho.search(re(marca)), outro = trecho.search(re(termo));
  if (meu < 0 || outro < 0 || meu < outro) return true;
  if (/\b(de|do|da|sabor)\s*$/.test(trecho.slice(0, meu + 1))) return false;
  return tamanho > termo.length;
}

/** Um trecho já lido → os alimentos dele (no máximo um, ou os da estimativa antiga). */
export function reconhecerTrecho({ parte: cru, v }: Trecho, base: readonly Alimento[], mine: ReadonlySet<string>, tamanhos: ReadonlyMap<string, number>, limpa = cru): ParteReconhecida[] {
  const part = limpa.trim();
  if (!part && !v.temValor) return [];
  let comum: Alimento | null = null, lc = 0, termo = "", meu: Alimento | null = null, lm = 0;
  for (const a of base) {
    for (const t of termosDe(a)) {
      if (!re(t).test(part)) continue;
      const n = ehProprio(a.key) ? (tamanhos.get(t) ?? t.length) : t.length;
      if (ehProprio(a.key)) { if (n > lm) { meu = a; lm = n; } } else if (n > lc) { comum = a; lc = n; termo = t; }
    }
  }
  const best = meu && (!comum || meuVence(cru, meu.termos[0], lm, termo)) ? meu : comum;
  if (!best) {
    if (!v.temValor) return foodParts(part).map((p) => ({ key: null, nome: p.label, qtd: 1, unidade: "porção", g: 0, texto: p.label.toLowerCase(), kcal: p.kcal, prot: p.prot, carb: 0, gord: 0, fonte: "estimativa" as const }));
    const nome = nomeInformado(part);
    return [{ key: null, nome, qtd: 1, unidade: "porção", g: 0, texto: nome.toLowerCase(), kcal: v.kcal ?? 0, prot: v.prot ?? 0, carb: 0, gord: 0, fonte: "estimativa" }];
  }
  const gm = part.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grs|gramas?|ml)\b/);
  const d = part.match(/(\d+(?:[.,]\d+)?)/), w = part.match(/\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|meio|meia)\b/);
  let qtd: number, unidade: string, g: number, texto: string, acima: boolean;
  if (gm && !best.unidades[0].semPeso) {
    const bruto = Number(gm[1].replace(",", "."));
    g = Math.min(MAX_G, bruto); acima = bruto > MAX_G; qtd = g; unidade = "g"; texto = `${String(g).replace(".", ",")} g de ${best.curto}`;
  } else {
    qtd = gm ? 1 : d ? Number(d[1].replace(",", ".")) : w ? NUM_WORDS[w[1]] : 1;
    qtd = Math.max(0, Math.min(MAX_UN, qtd));
    const u = best.unidades.find((x) => re(norm(x.nome)).test(part) || (x.pl && re(norm(x.pl)).test(part))) ?? best.unidades[0];
    unidade = u.nome; g = qtd * u.g; acima = qtd > MAX_QTD_VISIVEL || g > MAX_G; g = Math.min(MAX_G, g); texto = rotulo(best, u, qtd);
  }
  const u0 = best.unidades[0], proprio = ehProprio(best.key);
  const n = aplicarValores(best, v, g, !!(gm || d || w));
  return [{ key: best.key, nome: best.nome, qtd, unidade, g: n.g, texto, kcal: n.kcal, prot: n.prot, carb: (best.carb * n.g) / 100, gord: (best.gord * n.g) / 100,
    fonte: mine.has(best.key) ? "pessoal" : "comum", ...(v.temValor || (proprio && u0.semCarb) ? { semCarb: true } : {}), ...(v.temValor || (proprio && u0.semGord) ? { semGord: true } : {}), ...(acima && !v.temValor ? { acima: true } : {}) }];
}

/** O texto lido: os trechos, o que precisa conferir e a base em vigor. */
export function lerComBase(text: string, pessoalDado: readonly Alimento[]) {
  // o hífen só sai depois da leitura: "250-300 kcal" é faixa e "-300 kcal" é negativo
  const p = prepararTexto(semAcento(text).slice(0, 2000), pessoalDado);
  const l: Leitura = lerTexto(p.texto);
  return { trechos: l.trechos.map((t) => ({ ...t, parte: t.parte.replace(/-/g, " ") })), avisos: l.avisos.map(p.volta), invalidos: l.invalidos.map(p.volta), base: baseAlimentos(p.pessoal), mine: new Set(p.pessoal.map((a) => a.key)), tamanhos: p.tamanhos, volta: p.volta };
}

/** Cada trecho do texto vira no máximo um alimento: base pessoal, depois a comum, depois a estimativa antiga (sem chave). */
export function reconhecerAlimentos(text: string, pessoal: readonly Alimento[]): ParteReconhecida[] {
  const l = lerComBase(text, pessoal);
  return l.trechos.flatMap((t) => reconhecerTrecho(t, l.base, l.mine, l.tamanhos));
}

/** #573 carb/gord: só leitura a mais (o kcal é o da base, nunca recalculado); parte da estimativa antiga não tem o dado → null. */
export function estimarComBase(text: string, pessoal: readonly Alimento[]): { kcal: number; prot: number; carb: number | null; gord: number | null; partes: ParteReconhecida[]; /** #763 a pessoa escreveu as kcal ("0 kcal" é zero, não "sem dado") */ informado: boolean; avisos: string[]; invalidos: string[] } {
  const l = lerComBase(text, pessoal);
  const partes = l.trechos.flatMap((t) => reconhecerTrecho(t, l.base, l.mine, l.tamanhos));
  const m = macrosDosItens(partes.map((p) => (p.fonte === "estimativa" ? {} : { carb: p.semCarb ? null : p.carb, gord: p.semGord ? null : p.gord })));
  return { kcal: Math.round(partes.reduce((s, p) => s + p.kcal, 0)), prot: r1(partes.reduce((s, p) => s + p.prot, 0)), carb: m.carb, gord: m.gord, partes,
    informado: l.trechos.some((t) => t.v.kcal !== undefined && !t.v.meio), avisos: l.avisos, invalidos: l.invalidos };
}
