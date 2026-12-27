// #62 Bundle antigo em cache no PWA. O sw.js muda a cada build (versão no nome do cache); o app procura atualização ao abrir e ao
// voltar para a frente, e recarrega UMA vez quando o service worker novo assume (skipWaiting + clients.claim no sw.js).
// Com treino em andamento ou texto sendo digitado não recarrega (a mesma regra do chunk que sumiu, tela-lenta/recarga.ts): quem escreve
// recebe o aviso com "Recarregar", e a recarga sozinha fica para a próxima volta ao app em que for seguro.
// Baixa à parte (main.tsx), fora do JS inicial.
import { editando } from "../tela-lenta/recarga.ts";

export function registrarSw(treinando: () => boolean, avisar: () => void) {
  const tinha = !!navigator.serviceWorker.controller;
  let nova = false, avisou = false, recarregou = false, arquivo = false;
  const atualizar = () => {
    if (!nova || recarregou || arquivo || treinando()) return;
    if (editando()) { if (!avisou) { avisou = true; avisar(); } return; }
    recarregou = true; location.reload();
  };
  // a volta da câmera ou da galeria também é "voltar ao app", e chega antes do arquivo: espera o próximo toque noutro lugar
  document.addEventListener("click", (e) => { arquivo = (e.target as { type?: string } | null)?.type === "file"; }, true);
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (tinha) { nova = true; atualizar(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) atualizar(); });
  navigator.serviceWorker.register("/sw.js").then((reg) => {
    reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
