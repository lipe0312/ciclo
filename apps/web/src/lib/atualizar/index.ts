// #114 O app percebe sozinho quando algo mudou na conta (o Claude pelo MCP, a caixa, outro aparelho) e atualiza a tela sem fechar o app.
// Confere GET /api/version ao voltar para a aba (visibilitychange/focus/online) e a cada 30 s SÓ com a aba visível.
// Mudou → recarrega os dados no lugar (commit re-renderiza o Preact: nada pisca e a rolagem fica), com o aviso "Atualizado".
import { SERVER, api, onEscrita, rotaPublica } from "../api/index.ts";
import { toast } from "../ui/index.tsx";
import { DEBOUNCE_ESCRITA_MS, INTERVALO_MS, criarAgenda, criarAtualizador } from "./regras.ts";

let ocupado = () => false;
let recarregar: () => Promise<void> = async () => {};
const A = criarAtualizador({
  buscarVersao: async () => { if (rotaPublica()) return null; try { const r = await api<{ version: number }>("GET", "/api/version"); return typeof r?.version === "number" ? r.version : null; } catch { return null; } },
  recarregar: () => recarregar(),
  ocupado: () => ocupado(),
  agora: () => Date.now(),
  avisar: toast,
  esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
});
/** O /api/state traz a versão junto: a que veio com os dados é a que a tela já mostra. */
export const marcarVersao = A.marcar;

/** Liga a conferência (só no servidor; a demo não tem conta). `fazer` recarrega tudo que a tela mostra; `treinando` adia durante o treino. */
export function iniciarAtualizacao(fazer: () => Promise<void>, treinando: () => boolean) {
  if (!SERVER) return;
  recarregar = fazer; ocupado = treinando;
  const ag = criarAgenda({ conferir: () => A.tentar(), oculta: () => document.hidden, agora: () => Date.now(), setIntervalo: (f, ms) => setInterval(f, ms), limparIntervalo: (t) => clearInterval(t as ReturnType<typeof setInterval>) });
  document.addEventListener("visibilitychange", ag.aoVisibilidade);
  addEventListener("focus", ag.aoFocus);
  addEventListener("online", ag.aoOnline);
  addEventListener("hashchange", ag.aoFocus); // #619 trocar de tela também confere: conta parada em outro aparelho (423) cai no aviso
  // escrita deste aparelho (salvar, caixa de pedidos, resposta do chat): confere logo, sem esperar o ciclo; uma conferência por rajada
  let deb: ReturnType<typeof setTimeout> | undefined;
  onEscrita(() => { A.escreveu(); ag.escreveu(); clearTimeout(deb); deb = setTimeout(() => { ag.aoEscrita(); }, DEBOUNCE_ESCRITA_MS); });
  ag.ligar();
}
