// #62 Bundle antigo em cache no PWA. O sw.js muda a cada build (versão no nome do cache); o app procura atualização ao abrir e ao
// voltar para a frente, e recarrega UMA vez quando o service worker novo assume (skipWaiting + clients.claim no sw.js).
// Baixa à parte (main.tsx), fora do JS inicial.
export function registrarSw(treinando: () => boolean) {
  const tinha = !!navigator.serviceWorker.controller;
  let recarregou = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (tinha && !recarregou && !treinando()) { recarregou = true; location.reload(); } });
  navigator.serviceWorker.register("/sw.js").then((reg) => {
    reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
