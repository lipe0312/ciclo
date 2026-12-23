// #625 Autorização na hora de usar um recurso que manda dado a um terceiro. A regra é do servidor (GET /api/terceiros, que também
// diz qual recurso será usado); aqui só a consulta, o aceite e o "Agora não" lembrado. Sempre pergunta de novo (revogar vale na
// chamada seguinte) e, sem resposta do servidor, não envia nada.
import type { AvisoEnvio, PedidoTela, SituacaoEnvio } from "@ciclo/core/envio-terceiros";
import { SERVER, api, perfilDaConta } from "../api/index.ts";

type Situacoes = Record<PedidoTela, SituacaoEnvio>;
let emVoo: Promise<Situacoes> | null = null; // duas peças da mesma tela perguntam juntas: um pedido só
/** null = sem servidor, sem sinal ou erro: quem chama trata como não autorizado. */
export async function consultarEnvio(pedido: PedidoTela): Promise<SituacaoEnvio | null> {
  if (!SERVER) return null;
  try {
    emVoo ??= api<Situacoes>("GET", "/api/terceiros").finally(() => { emVoo = null; });
    return (await emVoo)?.[pedido] ?? null;
  } catch { return null; }
}

// "Agora não" fica no aparelho, por conta, item e versão: texto novo pergunta de novo.
const CHAVE = "ciclo:v1:agora-nao";
const marca = (a: AvisoEnvio) => `${perfilDaConta.atual() ?? ""}:${a.item}@${a.versao}`;
const lidas = (): string[] => { try { const v = JSON.parse(localStorage.getItem(CHAVE) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const gravar = (v: string[]) => { try { localStorage.setItem(CHAVE, JSON.stringify(v.slice(-40))); } catch { /* sem armazenamento: pergunta de novo */ } };
export const recusou = (a: AvisoEnvio): boolean => lidas().includes(marca(a));

const ouvintes = new Set<() => void>();
export const aoMudarEnvios = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
const avisar = () => ouvintes.forEach((f) => f());
/** Manda todas as peças da tela conferirem de novo. */
export const reconferir = avisar;
export const lembrarRecusa = (a: AvisoEnvio) => { if (!recusou(a)) gravar([...lidas(), marca(a)]); avisar(); };
/** Grava o aceite do item, com a versão que a tela mostrou (mudou no meio = 409, nada gravado). */
export async function aceitarEnvio(a: AvisoEnvio): Promise<void> {
  await api("POST", "/api/account/consent", { itens: { [a.item]: true }, controle: "na_hora", versoes: { [a.item]: a.versao } });
  gravar(lidas().filter((m) => m !== marca(a)));
  emVoo = null;
  avisar();
}
