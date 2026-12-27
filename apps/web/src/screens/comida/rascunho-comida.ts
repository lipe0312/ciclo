// #739 O que a Comida tem e ainda não salvou, no rascunho preso à conta (lib/store/rascunhos.ts): o texto do composer, as prévias, o
// registro que ainda está no prazo do Desfazer e a folha "Salvar como refeição". Fechou no meio, volta; enviado, some.
import type { Meal } from "@ciclo/core";
import { SERVER } from "../../lib/api/index.ts";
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
type Pendente = { dia: string; texto: string; meal: Meal | null; kcal: number | null; prot: number | null };
/** Os que ainda têm o prazo correndo nesta página: não voltam como prévia. */
const correndo = new Set<string>();
export const guardarPendente = (id: string, p: Pendente) => { correndo.add(id); gravarRascunho(PEND + id, p); };
export const soltarPendente = (id: string) => { correndo.delete(id); apagarRascunho(PEND + id); };
// a página vai embora: o Desfazer manda o POST (lib/conversa), então o rascunho sai junto
if (SERVER && typeof addEventListener === "function") addEventListener("pagehide", () => { for (const id of [...correndo]) soltarPendente(id); });

/** O que volta à conversa do dia. Registro que o app morreu sem enviar volta como prévia: quem decide adicionar é a pessoa. */
export function falasGuardadas(dia: string): FalaGuardada[] {
  const l = lerRascunho<FalaGuardada[]>(falasDe(dia)) ?? [];
  const soltos = rascunhosCom(PEND).flatMap((chave) => {
    const id = chave.slice(PEND.length), p = lerRascunho<Pendente>(chave);
    if (correndo.has(id) || p?.dia !== dia) return [];
    apagarRascunho(chave);
    return [{ id, k: "previa", texto: p.texto, ...(p.meal ? { meal: p.meal } : {}), ...(p.kcal != null && p.prot != null ? { kcal: p.kcal, prot: p.prot } : {}), adicionar: true }];
  });
  if (soltos.length) gravarRascunho(falasDe(dia), [...l, ...soltos]);
  return [...l, ...soltos];
}

// ---------- folha "Salvar como refeição" ----------
export type FolhaSalvar = { text: string; meal: Meal | null; name: string };
export const folhaSalvar = () => lerRascunho<FolhaSalvar>(SALVAR);
export const guardarFolhaSalvar = (f: FolhaSalvar) => gravarRascunho(SALVAR, f);
export const apagarFolhaSalvar = () => apagarRascunho(SALVAR);
