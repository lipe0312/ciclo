// #28/#763 Registrar, editar e salvar comida a partir do texto. Fora de regras.ts para o leitor de texto do core não ir no
// pacote inicial do app; regras.ts reexporta. Nada aqui roda na carga do módulo.
import { C, S, commit, today } from "./index.ts";
import { SERVER, aoEntregar, filaGravada, send } from "../api/index.ts";
import { uid } from "../util.ts";
import { DIET, FOODBASE, foodRows, hourNow, receberDiaComida, recarregarDiaComida } from "./regras.ts";
import type { FoodRow, Template, ValoresRefeicao } from "./regras.ts";

export const estimarTexto = (text: string) => C.estimarComBase(text, FOODBASE.itens);
/** #763 "0 kcal" escrito é zero; nada reconhecido é "sem dado" (igual ao servidor). */
export const kcalDe = (e: { kcal: number; informado: boolean }) => (e.informado ? e.kcal : e.kcal || null);
/** Igual ao servidor: cada alimento reconhecido entra (ou soma um uso) na base pessoal. */
function lembrarLocal(partes: C.ParteReconhecida[]) {
  for (const k of new Set(partes.flatMap((p) => (p.key ? [p.key] : [])))) {
    const it = FOODBASE.itens.find((x) => x.key === k);
    if (it) it.usos++; else if (C.ALIMENTO_BY_KEY[k] && FOODBASE.itens.length < C.MAX_ITENS_PESSOAIS) FOODBASE.itens.push({ ...C.ALIMENTO_BY_KEY[k], usos: 1 });
  }
  FOODBASE.itens.sort((a, b) => b.usos - a.usos);
}
/** #739 O registro ainda indo: a edição feita nesse meio-tempo espera o id do servidor. */
const envios = new WeakMap<FoodRow, Promise<unknown>>();
/** #739 o registro falhou ou ficou na fila: a linha só tem o id do aparelho, e um PUT com ele se perderia. */
const semId = new WeakSet<FoodRow>();
export const semIdDoServidor = (row: FoodRow) => semId.has(row);
/** O corpo do registro que foi para a fila → a linha: quando a fila entregar, o id definitivo chega a ela. */
const naFila = new WeakMap<object, FoodRow>();
// registrado no primeiro envio: este módulo não faz nada na carga (senão entraria no pacote inicial)
let ouvindo = false;
function ouvirEntregas() {
  if (ouvindo) return;
  ouvindo = true;
  aoEntregar((body, resposta) => {
    const row = naFila.get(body as object), id = (resposta as { id?: string } | null)?.id;
    if (row && id) { row.id = id; semId.delete(row); commit(); }
  });
}
/** `meal` omitido = pela palavra do texto ou pela hora. Outras telas (caixa do Claude) chamam só com o texto. */
export function addFood(text: string, meal?: C.Meal | null, over?: { kcal: number | null; prot: number | null }, date = today, /** #739 chegou ou entrou na fila */ aoEnviar?: () => void) {
  if (meal === undefined) meal = C.guessMeal(text, hourNow());
  const e = estimarTexto(text), kcal = over ? over.kcal : kcalDe(e), prot = over ? over.prot : e.prot || null;
  lembrarLocal(e.partes);
  // #573 carb/gordura da mesma estimativa (com kcal/proteína dados, a estimativa do texto pode não ser o prato: fica sem o dado, como no servidor)
  const row: FoodRow = { id: uid(), date, text, kcal, prot, meal, source: "local", confidence: null, carb: over ? null : e.carb, gord: over ? null : e.gord };
  S.food.push(row);
  const corpo = { date, text, meal, ...(over ? { kcal: over.kcal, protein: over.prot } : {}) };
  ouvirEntregas();
  naFila.set(corpo, row);
  envios.set(row, send<{ id: string; carb?: number | null; gord?: number | null }>("POST", "/api/food", corpo).then((r) => {
    if (r?.id) { row.id = r.id; if (r.carb !== undefined) row.carb = r.carb; if (r.gord !== undefined) row.gord = r.gord; } else if (SERVER) semId.add(row);
    commit();
    if (r || filaGravada()) aoEnviar?.(); // #739 fila só na memória (armazenamento cheio): o rascunho fica
  }).catch(() => { semId.add(row); }));
  return row;
}
/**
 * Edição otimista; resolve true se o servidor aceitou (ou ficou na fila offline). #264 recusa (409: a estimativa já foi trocada
 * pelo registro real em outro aparelho) desfaz a edição local e recarrega o dia.
 */
export function editFood(id: string, patch: { text?: string; meal?: C.Meal | null; kcal?: number | null; prot?: number | null }): Promise<boolean> {
  const row = foodRows().find((f) => f.id === id); if (!row) return Promise.resolve(false);
  const antes = { ...row }, body: Record<string, unknown> = {};
  if (patch.text !== undefined && patch.text !== row.text) {
    row.text = patch.text; const e = estimarTexto(patch.text); row.kcal = kcalDe(e); row.prot = e.prot || null; row.carb = e.carb; row.gord = e.gord; row.source = "local"; row.confidence = null; body.text = patch.text;
  }
  if (patch.meal !== undefined) { row.meal = patch.meal; body.meal = patch.meal; }
  if ((patch.kcal !== undefined && patch.kcal !== row.kcal) || (patch.prot !== undefined && patch.prot !== row.prot)) {
    if (patch.kcal != null) { row.kcal = patch.kcal; body.kcal = patch.kcal; }
    if (patch.prot != null) { row.prot = patch.prot; body.protein = patch.prot; }
    row.source = "local"; row.confidence = null; row.manual = true;
  }
  if (!Object.keys(body).length) return Promise.resolve(true);
  const desfazer = () => { Object.assign(row, antes, { id: row.id }); commit(); }; // o id pode ter chegado depois de `antes`
  const enviar = () => send<{ dia?: FoodRow[] }>("PUT", `/api/food/${encodeURIComponent(row.id)}`, body)
    .then((r) => { receberDiaComida(row.date, r?.dia); return true; })
    .catch(async () => { desfazer(); await recarregarDiaComida(row.date); return false; });
  const indo = envios.get(row);
  return indo ? indo.then(() => { if (!semId.has(row)) return enviar(); desfazer(); return false; }) : enviar();
}
/** `v` = o que o cartão mostrava (com a correção da pessoa). O que faltar sai da mesma estimativa da tela; prato desconhecido fica sem número. */
export function saveTemplate(name: string, text: string, meal: C.Meal | null, v: ValoresRefeicao = {}) {
  const e = estimarTexto(text), t: Template = { id: uid(), name, meal, text, kcal: v.kcal ?? kcalDe(e), prot: v.prot ?? (e.prot || null) };
  DIET.templates.push(t);
  send<{ id: string }>("POST", "/api/meal-templates", { name, text, meal, ...(t.kcal != null ? { kcal: t.kcal } : {}), ...(t.prot != null ? { protein: t.prot } : {}) }).then((r) => { if (r?.id) t.id = r.id; commit(); }).catch(() => { DIET.templates = DIET.templates.filter((x) => x !== t); commit(); });
}
