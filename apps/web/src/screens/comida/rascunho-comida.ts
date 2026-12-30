// #739 O que a Comida tem e ainda não salvou, no rascunho preso à conta (lib/store/rascunhos.ts): o texto do composer, as prévias, o
// registro que ainda está no prazo do Desfazer e a folha "Salvar como refeição". Fechou no meio, volta; enviado, some.
import type { Meal } from "@ciclo/core";
import { queue } from "../../lib/api/index.ts";
import { S } from "../../lib/store/index.ts";
import { apagarRascunho, gravarRascunho, lerRascunho, rascunhosCom } from "../../lib/store/rascunhos.ts";

const TEXTO = "comida:texto", PEND = "comida:pend:", SALVAR = "comida:salvar";
const falasDe = (dia: string) => `comida:falas:${dia}`;

/** O texto volta só no dia em que foi escrito (nunca cai, calado, em outro). */
export const textoGuardado = (dia: string) => { const r = lerRascunho<{ texto: string; dia: string }>(TEXTO); return r?.dia === dia ? r.texto : ""; };
export const guardarTexto = (texto: string, dia: string) => (texto.trim() ? gravarRascunho(TEXTO, { texto, dia }) : apagarRascunho(TEXTO));

export type FalaGuardada = { id: string; [campo: string]: unknown };
/** "Não reconheci: registrar assim mesmo?": a conversa guarda o texto, e a tela remonta os botões. */
const semNome = new Map<string, { texto: string; nao: string }>();
export const marcarSemNome = (id: string, texto: string, nao: string) => { semNome.set(id, { texto, nao }); };
/** Da conversa, só o que a pessoa ainda pode registrar: as prévias e o "não reconheci" sem resposta. */
export function guardarFalas(dia: string, falas: readonly { k: string; id: string; usadas?: string[] }[]) {
  const l = falas.flatMap((f): FalaGuardada[] => {
    if (f.k === "previa") return [f];
    const s = semNome.get(f.id);
    return s && !f.usadas?.length ? [{ id: f.id, k: "nr", ...s }] : [];
  });
  if (l.length) gravarRascunho(falasDe(dia), l); else apagarRascunho(falasDe(dia));
}

// ---------- registro no prazo do Desfazer ----------
type Pendente = { dia: string; texto: string; meal: Meal | null; kcal: number | null; prot: number | null; em?: number };
/** Os desta página (no prazo ou enviando): não voltam como prévia aqui. */
const correndo = new Set<string>();
export const guardarPendente = (id: string, p: Pendente) => { correndo.add(id); gravarRascunho(PEND + id, { ...p, em: Date.now() }); };
export const soltarPendente = (id: string) => { correndo.delete(id); apagarRascunho(PEND + id); };

/** O envio afinal saiu? Está na fila (vai sozinho) ou já veio registrado do servidor. */
export const jaRegistrado = (dia: string, texto: string, desde: number) =>
  queue.some((q) => q.method === "POST" && q.path === "/api/food" && (q.body as Pendente & { date?: string; text?: string })?.date === dia && (q.body as { text?: string }).text === texto)
  || (S.food as { date: string; text: string; createdAt?: number }[]).some((f) => f.date === dia && f.text === texto && (f.createdAt ?? Infinity) >= desde - 60_000);

/** O que volta à conversa do dia. Registro que o app morreu sem saber se saiu volta como prévia: quem decide adicionar é a pessoa. */
export function falasGuardadas(dia: string): FalaGuardada[] {
  const l = lerRascunho<FalaGuardada[]>(falasDe(dia)) ?? [];
  const soltos = rascunhosCom(PEND).flatMap((chave) => {
    const id = chave.slice(PEND.length), p = lerRascunho<Pendente>(chave);
    if (correndo.has(id) || p?.dia !== dia) return [];
    apagarRascunho(chave);
    if (jaRegistrado(dia, p.texto, p.em ?? 0)) return [];
    return [{ id, k: "previa", texto: p.texto, desde: p.em ?? 0, ...(p.meal ? { meal: p.meal } : {}), ...(p.kcal != null && p.prot != null ? { kcal: p.kcal, prot: p.prot } : {}), adicionar: true }];
  });
  // com o prazo de quando o registro foi feito: reabrir não o renova
  if (soltos.length) gravarRascunho(falasDe(dia), [...l, ...soltos], Math.min(...soltos.map((s) => (s.desde as number) || Date.now())));
  return [...l, ...soltos];
}

// ---------- folha "Salvar como refeição" ----------
export type FolhaSalvar = { text: string; meal: Meal | null; name: string; /** os números do cartão */ v?: { kcal?: number; prot?: number } };
export const folhaSalvar = () => lerRascunho<FolhaSalvar>(SALVAR);
export const guardarFolhaSalvar = (f: FolhaSalvar) => gravarRascunho(SALVAR, f);
export const apagarFolhaSalvar = () => apagarRascunho(SALVAR);
