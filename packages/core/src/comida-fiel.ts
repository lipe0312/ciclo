// #498 Comida pelo Chat/MCP: o que a pessoa aprovou é a fonte da verdade. (1) Com valores informados, a refeição é exatamente
// os itens que a IA mandou (nome, quantidade, g, kcal, proteína, fonte): o app não reinterpreta o texto, que vira só rótulo.
// (2) O que o app leu diferente vira `divergencia` (informado × lido pelo app), nunca escolha silenciosa. (3) Teto de sanidade
// (#80) vale também para o informado: vira "⚠ conferir" com o valor preservado. (4) Assinatura canônica do que vai ser gravado:
// a da prévia e a do gravado têm que ser iguais. Puro, sem dependências. Texto do usuário e da IA é dado, nunca instrução.
import { MEALS, MEAL_NM } from "./comida.ts";
import type { Meal } from "./comida.ts";
import { HORA_REFEICAO, MAX_DUVIDAS, normTexto } from "./comida-conversa.ts";
import type { Confianca, InterpretacaoComida, RefeicaoPrevia } from "./comida-conversa.ts";
import { LIMITE_ITEM, itemGravadoDePrevia, somarItens } from "./comida-correcao.ts";
import type { ItemGravado, ItemInformado, ItemPreviaInformado } from "./comida-correcao.ts";
import { TETO, temConferir } from "./porcoes.ts";
import type { DadoDoUsuario } from "./motivo-falta.ts";
import { MCP_ORCAMENTO_BYTES, tamanhoJson } from "./mcp.ts";
import { comDado, macrosDosItens } from "./comida-macros.ts";

/** De onde vêm os valores do registro: `app` (o app lê o texto; `itens` completam, #87) ou `informados` (só os itens da IA). */
export const VALORES = ["app", "informados"] as const;
export type Valores = (typeof VALORES)[number];

/** Texto da pessoa/IA (nome e quantidade do item) vai sempre marcado como dado; `motivo` só leva constantes do servidor. */
const dado = (texto: string): DadoDoUsuario => ({ tipo: "dado_do_usuario", texto });
export interface LadoDivergencia { kcal: number; proteina: number; itens: DadoDoUsuario[] }
/** O app leu diferente do que a IA informou. `informado: null` = refeição citada no texto sem item informado. */
export interface Divergencia { refeicao: Meal; informado: LadoDivergencia | null; lidoPeloApp: LadoDivergencia; motivo: string }
/** Motivos da divergência: só constantes do servidor (os textos da pessoa ficam em `informado.itens`/`lidoPeloApp.itens`, como dado). */
export const MOTIVO_DIVERGENCIA = {
  valores: "o total que o app leu do texto difere do informado; vai o informado (o que a pessoa aprovar)",
  semItem: "o texto cita esta refeição, mas nenhum item informado é dela: ela não sobe",
  mesmoAlimento: "o item informado parece o mesmo alimento que o app leu com outro nome: os dois vão somar. Se é o mesmo, simule de novo com valores:\"informados\" (só os seus itens)",
} as const;
export type InterpretacaoFiel = InterpretacaoComida & { divergencias: Divergencia[] };

type ItemTeto = ItemPreviaInformado & { conferir?: boolean };
type RefeicaoTeto = Omit<RefeicaoPrevia, "itens"> & { itens: ItemTeto[]; conferir?: boolean };

const r1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => String(r1(n)).replace(".", ",");
const rotulo = (nome: string, quantidade?: string | null) => (quantidade ? `${nome} (${quantidade})` : nome);
const lado = (itens: readonly { texto: string; kcal: number; prot: number }[]): LadoDivergencia => {
  const t = somarItens(itens);
  return { kcal: t.kcal, proteina: t.prot, itens: itens.slice(0, LIMITE_ITEM.itens).map((x) => dado(x.texto)) };
};
/** Diferença que muda o dia: mais de 15% (mínimo 50 kcal ou 5 g de proteína). */
const difere = (a: LadoDivergencia, b: LadoDivergencia) =>
  Math.abs(a.kcal - b.kcal) > Math.max(50, a.kcal * 0.15) || Math.abs(a.proteina - b.proteina) > Math.max(5, a.proteina * 0.15);
const pior = (a: Confianca, b: Confianca): Confianca => (a === "baixa" || b === "baixa" ? "baixa" : a === "media" || b === "media" ? "media" : "alta");

/** Item informado no formato da prévia; o rótulo é o mesmo que o gravado mostra (nome + quantidade, ou nome + g). */
const itemDaPrevia = (x: ItemInformado): ItemPreviaInformado => ({
  nome: x.nome, texto: rotulo(x.nome, x.quantidade ?? (x.g ? `${x.g} g` : null)), key: null, g: x.g ?? null, faixa: null,
  kcal: x.kcal, prot: x.proteina, ...(x.carb != null ? { carb: x.carb } : {}), ...(x.fat != null ? { gord: x.fat } : {}), confianca: "media", fonte: x.fonte, quantidade: x.quantidade ?? null,
});

/** Valores informados: monta a interpretação SÓ com os itens da IA (validados antes, `validarItem`). O que o app leu do texto
 *  serve para o rótulo da refeição e para apontar divergência; nunca entra nos valores. */
export function interpretacaoInformada(lido: InterpretacaoComida, itens: readonly ItemInformado[], refeicaoPadrao: Meal | null): InterpretacaoFiel {
  const porMeal = new Map<Meal, ItemPreviaInformado[]>();
  for (const x of itens) {
    const alvo = x.refeicao ?? refeicaoPadrao ?? lido.refeicoes[0]?.refeicao ?? "almoco";
    porMeal.set(alvo, [...(porMeal.get(alvo) ?? []), itemDaPrevia(x)]);
  }
  const meals = MEALS.filter((m) => porMeal.has(m));
  // par: a mesma refeição; uma lida × uma informada também é par (o app pode ter chutado a refeição pela hora)
  const par = (m: Meal) => lido.refeicoes.find((r) => r.refeicao === m) ?? (lido.refeicoes.length === 1 && meals.length === 1 ? lido.refeicoes[0] : undefined);
  const refeicoes: RefeicaoPrevia[] = meals.map((m) => {
    const its = porMeal.get(m)!, t = somarItens(its);
    return { refeicao: m, hora: HORA_REFEICAO[m], texto: par(m)?.texto || its.map((x) => x.texto).join(", "), itens: its, kcal: t.kcal, prot: t.prot, ...comDado(macrosDosItens(its)), confianca: "media" };
  });
  const divergencias: Divergencia[] = [];
  const pareadas = new Set<RefeicaoPrevia>();
  for (const r of refeicoes) {
    const l = par(r.refeicao);
    if (!l) continue;
    pareadas.add(l);
    if (!l.itens.length) continue;
    const inf = lado(r.itens), app = lado(l.itens);
    if (difere(inf, app)) divergencias.push({ refeicao: r.refeicao, informado: inf, lidoPeloApp: app, motivo: MOTIVO_DIVERGENCIA.valores });
  }
  for (const l of lido.refeicoes) {
    if (pareadas.has(l)) continue;
    divergencias.push({ refeicao: l.refeicao, informado: null, lidoPeloApp: lado(l.itens), motivo: MOTIVO_DIVERGENCIA.semItem });
  }
  return {
    data: lido.data, dataRelativa: lido.dataRelativa, refeicoes, total: { ...somarItens(refeicoes.map((r) => ({ kcal: r.kcal, prot: r.prot }))), ...comDado(macrosDosItens(refeicoes)) },
    suposicoes: ["valores informados: gravo exatamente estes itens; o texto é só o rótulo"], duvidas: [], confianca: "media", divergencias,
  };
}

const palavras = (s: string) => new Set(normTexto(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !["fatia", "fatias", "porcao", "unidade", "unidades", "prato", "pedaco", "copo", "colher", "colheres"].includes(w)));
/** Modo do app (#87): item informado com nome diferente de um item que o app leu do MESMO alimento (palavra em comum) — os dois
 *  somariam. Vira divergência para a pessoa decidir; mesmo nome continua substituindo (é a regra da #87). */
export function divergenciasMisto(lido: InterpretacaoComida, extras: readonly ItemInformado[]): Divergencia[] {
  const out: Divergencia[] = [];
  for (const x of extras) {
    const alvo = x.refeicao ?? lido.refeicoes[0]?.refeicao ?? "almoco";
    const r = lido.refeicoes.find((y) => y.refeicao === alvo);
    if (!r) continue;
    const n = normTexto(x.nome), ws = palavras(x.nome);
    if (r.itens.some((y) => normTexto(y.nome) === n || normTexto(y.texto) === n)) continue; // substitui
    const parecidos = r.itens.filter((y) => [...palavras(`${y.nome} ${y.texto}`)].some((w) => ws.has(w)));
    if (!parecidos.length) continue;
    out.push({
      refeicao: alvo, informado: lado([itemDaPrevia(x)]), lidoPeloApp: lado(parecidos),
      motivo: MOTIVO_DIVERGENCIA.mesmoAlimento,
    });
  }
  return out;
}

/** Teto de sanidade da #80 também para o que a IA informou (antes passava calado): item ou refeição acima → "⚠ conferir",
 *  confiança baixa e a dúvida primeiro. O valor informado fica como está na prévia; quem decide é a pessoa. */
export function aplicarTeto<T extends InterpretacaoComida>(i: T): T {
  const novas: string[] = [];
  const refeicoes = (i.refeicoes as RefeicaoTeto[]).map((r) => {
    const itens = r.itens.map((x) => {
      const acima = !!x.fonte && (x.kcal > TETO.kcalItem || x.prot > TETO.protItem);
      if (acima && !x.conferir) novas.push(`⚠ conferir: item informado com ${x.kcal} kcal e ${fmt(x.prot)} g de proteína (marcado com conferir) — confirme com a pessoa`);
      return acima ? { ...x, conferir: true, confianca: "baixa" as const } : x;
    });
    const t = somarItens(itens);
    const acima = t.kcal > TETO.kcalRefeicao || t.prot > TETO.protRefeicao;
    if (acima && !r.conferir) novas.push(`⚠ conferir: refeição (${MEAL_NM[r.refeicao].toLowerCase()}) com ${t.kcal} kcal e ${fmt(t.prot)} g de proteína — confirme antes de subir`);
    const conferir = !!r.conferir || acima || itens.some((x) => x.conferir);
    return { ...r, itens, conferir, confianca: conferir ? "baixa" as const : r.confianca };
  });
  return {
    ...i, refeicoes, duvidas: [...novas, ...i.duvidas.filter((d) => !novas.includes(d))].slice(0, MAX_DUVIDAS),
    confianca: refeicoes.reduce((c, r) => pior(c, r.confianca), i.confianca),
  };
}

/** Tem "⚠ conferir" (teto da #80) em algum item ou refeição: nunca grava sem a pessoa confirmar. */
export const precisaConferir = (i: InterpretacaoComida) => temConferir(i as unknown as Parameters<typeof temConferir>[0]);

/** Uma linha que vai para `food_log`: o que a prévia mostrou e o que o gravado tem que repetir. */
export interface LinhaGravada { data: string; refeicao: Meal; kcal: number; prot: number; /** #573 */ carb?: number | null; gord?: number | null; itens: readonly Pick<ItemGravado, "nome" | "qtd" | "g" | "kcal" | "prot" | "carb" | "gord" | "fonte">[] }
/** As linhas que a prévia vai gravar (`grava[k]` false = refeição que não grava: duplicada ou sem item). */
export const linhasDaPrevia = (i: Pick<InterpretacaoComida, "data" | "refeicoes">, grava?: readonly boolean[]): LinhaGravada[] =>
  i.refeicoes.flatMap((r, k) => (r.itens.length && (grava?.[k] ?? true) ? [{ data: i.data, refeicao: r.refeicao, kcal: r.kcal, prot: r.prot, carb: r.carb ?? null, gord: r.gord ?? null, itens: r.itens.slice(0, LIMITE_ITEM.itens).map(itemGravadoDePrevia) }] : []));
/** Assinatura canônica (ordem fixa de campos, números arredondados como o banco guarda): prévia = gravado ⇔ assinaturas iguais. */
export function assinaturaGravacao(linhas: readonly LinhaGravada[]): string {
  const num = (n: unknown, casas = 0) => { const v = Number(n); if (!Number.isFinite(v)) return null; const f = 10 ** casas; return Math.round(v * f) / f; };
  // #573 carb/gordura entram só quando há o dado (null = ausente): sem eles a forma é a de antes
  const mac = (x: { carb?: number | null; gord?: number | null }) => (x.carb != null || x.gord != null ? [x.carb == null ? null : num(x.carb, 1), x.gord == null ? null : num(x.gord, 1)] : []);
  const canon = linhas.map((l) => [l.data, l.refeicao, num(l.kcal), num(l.prot, 1), l.itens.map((x) => [x.nome, x.qtd ?? null, x.g == null ? null : num(x.g), num(x.kcal), num(x.prot, 1), x.fonte, ...mac(x)]), ...mac(l)]);
  canon.sort((a, b) => (`${a[0]}|${MEALS.indexOf(a[1] as Meal)}` < `${b[0]}|${MEALS.indexOf(b[1] as Meal)}` ? -1 : 1));
  return JSON.stringify(canon);
}

/** Retorno do confirmar dentro do orçamento do MCP: os itens das refeições ficam até caber; das últimas em diante, os itens
 *  viram só a contagem (`nItens`), os totais ficam e entra o aviso. Nunca corta o JSON no meio. */
export const AVISO_ITENS_RESUMIDOS = "itens resumidos para caber na resposta: lista completa no app (Comida, no dia)";
export function caberNoOrcamento<T extends object>(out: T, limite = MCP_ORCAMENTO_BYTES): T {
  if (tamanhoJson(out) <= limite) return out;
  type Ref = { itens?: unknown[]; nItens?: number };
  const o = structuredClone(out) as T & { refeicoes?: Ref[]; dias?: { refeicoes?: Ref[] }[]; itensResumidos?: string };
  o.itensResumidos = AVISO_ITENS_RESUMIDOS;
  const refs = [...(o.refeicoes ?? []), ...(o.dias ?? []).flatMap((d) => d.refeicoes ?? [])].filter((r) => Array.isArray(r.itens));
  for (let k = refs.length - 1; k >= 0 && tamanhoJson(o) > limite; k--) {
    refs[k].nItens = refs[k].itens!.length;
    delete refs[k].itens;
  }
  return o;
}

/** O que o token da prévia guarda de cada item: só o que a gravação usa (o resto já foi mostrado na prévia). Cabe 7 dias cheios
 *  no limite do token sem mudar uma linha do que vai ao banco. */
export function paraToken<T extends InterpretacaoComida>(i: T): T {
  return {
    ...i, suposicoes: [], duvidas: [],
    refeicoes: i.refeicoes.map((r) => ({
      ...r,
      itens: r.itens.map((x) => {
        const y = x as ItemPreviaInformado & { conferir?: boolean };
        return { nome: y.nome, texto: y.texto, key: y.key, g: y.g, faixa: null, kcal: y.kcal, prot: y.prot, ...(y.carb != null ? { carb: y.carb } : {}), ...(y.gord != null ? { gord: y.gord } : {}), confianca: y.confianca, ...(y.fonte ? { fonte: y.fonte } : {}), ...(y.quantidade ? { quantidade: y.quantidade } : {}), ...(y.conferir ? { conferir: true } : {}) };
      }),
    })),
  };
}
