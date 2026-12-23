// #58 staging e túnel avisam que os dados não são os de verdade (o servidor diz em /api/health). Baixa à parte: fora do JS inicial.
import { api, flush, queue } from "./api/index.ts";
import { showFaixa } from "./faixa/index.tsx";
import { S, commit, loadServer } from "./store/index.ts";

/** #621 O bloqueio a pedido acabou sozinho: a pessoa fica sabendo uma vez, no próximo acesso. */
export function avisarFimDoBloqueio() {
  const fim = S.account?.bloqueioFim;
  if (!fim) return;
  delete S.account.bloqueioFim;
  showFaixa({ id: "bloqueio-fim", tone: "info", text: `O bloqueio da conta, pedido pelo contato, acabou em ${new Date(fim).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}.` });
  api("POST", "/api/titular/bloqueio/liberar", {}).catch(() => {}); // sem rede: o aviso volta na próxima abertura
}

/** #619 Ao abrir (o app desenha depois do loadServer): manda o que ficou guardado no aparelho e, se algo saiu, relê a conta (senão os
 *  registros parecem perdidos até a próxima gravação). */
async function enviarGuardados() {
  const n = queue.length;
  if (!n) return;
  await flush();
  if (queue.length < n) { await loadServer(); commit(); }
}

export function avisarAmbiente() {
  void enviarGuardados().catch(() => {});
  avisarFimDoBloqueio();
  fetch("/api/health", { credentials: "same-origin" }).then((r) => r.json()).then((h: { ambiente?: string | null }) => {
    if (h.ambiente === "staging" || h.ambiente === "tunel") showFaixa({ id: "ambiente", tone: "warn", closable: false,
      text: h.ambiente === "staging" ? "AMBIENTE DE TESTES: dados de teste, não são os de verdade." : "AMBIENTE DE TESTES: túnel temporário com dados locais fictícios." });
    // #216 staging: de quando é a cópia semanal da conta de treino (só para a conta-espelho); atrasada (> 8 dias) vira alerta
    if (h.ambiente === "staging") api<{ espelho: true | null; texto?: string; atrasado?: boolean }>("GET", "/api/espelho/status").then((e) => {
      if (e.espelho && e.texto) showFaixa({ id: "espelho", tone: e.atrasado ? "bad" : "info", closable: !e.atrasado, text: e.texto });
    }).catch(() => {});
  }).catch(() => {});
}

// #619 a conta foi marcada para ser apagada em outra aba: esta para de gravar no aparelho e recarrega (vai para o login)
if (typeof addEventListener === "function") addEventListener("storage", (e) => {
  if (e.key !== "ciclo:v1:apagada" || !e.newValue) return;
  Storage.prototype.setItem = () => {};
  location.reload();
});
