// #166/#231 Filtro de dado pessoal em TODO texto livre que o Worker grava (do usuário ou da IA). Regras no core
// (@ciclo/core/pii); aqui só a leitura da conta da sessão (por user_id) e o 422 de falha fechada. Nada vai para log.
import { ONDE_NOME_PII, cortarPii, filtrarPii, filtrarPiiIa, suspeitaPii } from "@ciclo/core/pii";
import type { ContaPii, OpcoesSuspeita, ResultadoPii } from "@ciclo/core/pii";
import type { Env } from "./env.ts";
import { HttpError } from "./http.ts";

/** #231 Identificadores da própria conta (saem de todo texto livre). Só a conta da sessão; nunca vai para log. */
export async function contaPii(env: Env, uid: string): Promise<ContaPii> {
  const r = await env.DB.prepare("SELECT name, sobrenome, email, nascimento FROM user WHERE id = ?1").bind(uid)
    .first<{ name: string | null; sobrenome: string | null; email: string | null; nascimento: string | null }>();
  return { nome: r?.name ?? null, sobrenome: r?.sobrenome ?? null, email: r?.email ?? null, nascimento: r?.nascimento ?? null };
}
// #346 cobre os formatos da suspeita: tratamento (Dr., Sra., senhora, paciente), sobrenome ao lado de um nome já removido
// e, no laudo, rótulo de nome com valor minúsculo. #355 o mesmo texto da prévia do app (Dona, prof., rótulo "Nome:")
export const MSG_SUSPEITO = `Parece haver o nome de uma pessoa (${ONDE_NOME_PII}). Tire o nome e tente de novo.`;
/** #231 falha fechada: sobrou cara de nome depois do filtro → 422 e nada é gravado (quem chama valida ANTES de escrever). */
export function exigirSemSuspeita(texto: string, opcoes?: OpcoesSuspeita) {
  if (suspeitaPii(texto, opcoes)) throw new HttpError(422, MSG_SUSPEITO, "dado_pessoal");
}
/** #166 texto livre: filtra o dado pessoal (#231: + os da conta), recusa o suspeito e corta no limite do campo. */
export function textoLivre(t: string | null, max: number, conta: ContaPii): ResultadoPii | null {
  if (t == null) return null;
  const r = filtrarPii(t, { conta });
  exigirSemSuspeita(r.texto);
  return { ...r, texto: cortarPii(r.texto, max) };
}
/** Filtro de texto livre com a conta já lida: `texto` limpa uma string (null passa) e `json` limpa toda string de um
 *  objeto (resumo da IA, itens). Lança 422 dado_pessoal no suspeito; quem chama limpa TUDO antes de montar o batch. */
export interface Limpador {
  texto<T extends string | null | undefined>(t: T, max?: number): T;
  json<T>(v: T): T;
  /** Texto da IA (resposta, mensagem): filtra igual e, em vez do 422 (a pessoa não tem o que editar), #346 troca o que
   *  sobrar com cara de nome (a mesma regra da suspeita) por "[nome removido]". */
  ia<T extends string | null | undefined>(t: T, max?: number): T;
}
export function limpadorDe(conta: ContaPii): Limpador {
  const texto = <T extends string | null | undefined>(t: T, max = 64_000): T => (typeof t === "string" ? textoLivre(t, max, conta)!.texto as T : t);
  const json = <T>(v: T, prof = 0): T => {
    if (typeof v === "string") return texto(v) as T;
    if (prof > 8 || v == null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map((x) => json(x, prof + 1)) as T;
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, json(x, prof + 1)])) as T;
  };
  const ia = <T extends string | null | undefined>(t: T, max = 64_000): T => (typeof t === "string" ? cortarPii(filtrarPiiIa(t, { conta }).texto, max) as T : t);
  return { texto, json: (v) => json(v), ia };
}
export const limpador = async (env: Env, uid: string) => limpadorDe(await contaPii(env, uid));
