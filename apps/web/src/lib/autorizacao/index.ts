// #625 Autorização na hora de usar um recurso que manda dado a um terceiro. A regra é do servidor (GET /api/terceiros); aqui só a
// consulta e o aceite. Sempre pergunta de novo (revogar vale na chamada seguinte) e, sem resposta do servidor, não envia nada.
import type { AvisoEnvio, RecursoEnvio, SituacaoEnvio } from "@ciclo/core/envio-terceiros";
import { SERVER, api } from "../api/index.ts";

type Situacoes = Record<RecursoEnvio, SituacaoEnvio>;
let emVoo: Promise<Situacoes> | null = null; // duas peças da mesma tela perguntam juntas: um pedido só
/** null = sem servidor, sem sinal ou erro: quem chama trata como não autorizado. */
export async function consultarEnvio(recurso: RecursoEnvio): Promise<SituacaoEnvio | null> {
  if (!SERVER) return null;
  try {
    emVoo ??= api<Situacoes>("GET", "/api/terceiros").finally(() => { emVoo = null; });
    return (await emVoo)?.[recurso] ?? null;
  } catch { return null; }
}

const ouvintes = new Set<() => void>();
export const aoMudarEnvios = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
/** Grava o aceite do item, com a versão que a tela mostrou (mudou no meio = 409, nada gravado). */
export async function aceitarEnvio(a: AvisoEnvio): Promise<void> {
  await api("POST", "/api/account/consent", { itens: { [a.item]: true }, controle: "privacidade", versoes: { [a.item]: a.versao } });
  emVoo = null;
  ouvintes.forEach((f) => f());
}
