// #739 Porta única de "o app vai sair" e "o app voltou". No navegador, os eventos da página; uma casca nativa (iOS, Android) troca a
// origem com usarOrigem e liga os eventos do sistema, sem mexer em quem escuta. Sem dependência.

/** O que a origem avisa. */
export interface Sinais { saiu(): void; voltou(): void }
/** Liga os eventos do sistema aos sinais e devolve como desligar. */
export type Origem = (sinais: Sinais) => () => void;

export const origemDoNavegador: Origem = ({ saiu, voltou }) => {
  if (typeof addEventListener !== "function" || typeof document === "undefined") return () => {};
  const visibilidade = () => (document.hidden ? saiu() : voltou());
  const visivel = () => { if (!document.hidden) voltou(); };
  const daJanela: [string, () => void][] = [["pagehide", saiu], ["pageshow", visivel], ["focus", visivel], ["online", visivel]];
  document.addEventListener("visibilitychange", visibilidade);
  for (const [e, f] of daJanela) addEventListener(e, f);
  return () => {
    document.removeEventListener("visibilitychange", visibilidade);
    for (const [e, f] of daJanela) removeEventListener(e, f);
  };
};

/** Os sinais de volta chegam quase juntos (visível, pageshow, focus, online): dentro desta janela viram um aviso só. */
export const AGRUPA_MS = 1000;
const saidas = new Set<() => void>(), voltas = new Set<() => void>();
let origem = origemDoNavegador, desligar: (() => void) | null = null;
let fora = false, ultimaVolta = 0;
const chamar = (s: Set<() => void>) => { for (const f of [...s]) { try { f(); } catch (e) { globalThis.reportError?.(e); } } }; // um ouvinte que quebra não derruba os outros
const sinais: Sinais = {
  saiu() { if (fora) return; fora = true; ultimaVolta = 0; chamar(saidas); }, // uma vez por saída (oculto e pagehide vêm os dois)
  voltou() { fora = false; const agora = Date.now(); if (Math.abs(agora - ultimaVolta) < AGRUPA_MS) return; ultimaVolta = agora; chamar(voltas); },
};
const ligar = () => { desligar ??= origem(sinais); };
function ouvir(s: Set<() => void>, f: () => void) { ligar(); s.add(f); return () => { s.delete(f); }; }

/** Chama `f` quando o app sai da frente ou fecha. Grave o pendente de forma síncrona. Devolve como desligar. */
export const aoSair = (f: () => void) => ouvir(saidas, f);
/** Chama `f` quando o app volta (ou a rede volta). Devolve como desligar. */
export const aoVoltar = (f: () => void) => ouvir(voltas, f);
/** Troca a origem dos sinais (casca nativa, teste). Quem já escuta segue escutando. */
export function usarOrigem(nova: Origem) {
  desligar?.(); desligar = null; origem = nova; fora = false; ultimaVolta = 0;
  if (saidas.size || voltas.size) ligar();
}
