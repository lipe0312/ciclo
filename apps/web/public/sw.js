// Service worker: app abre sem sinal na academia. /assets/* (nomes com hash do Vite) e /img/* = cache primeiro;
// navegação = rede primeiro com o index.html em cache como reserva. /api e /mcp nunca são cacheados.
// #62 (e #66: a versão nova também limpa caches que guardaram HTML no lugar de um chunk): a versão muda a cada build (vite.config.ts troca o marcador pelo hash do bundle): o sw.js novo instala, assume e o app recarrega.
const V = "ciclo-__BUILD__";
const SHELL = ["/", "/index.html", "/icon.svg", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/favicon-32.png", "/favicon-16.png", "/manifest.webmanifest", "/fonts/inter-latin.woff2", "/fonts/jakarta-latin.woff2"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/auth/") || u.pathname.startsWith("/oauth/") || u.pathname === "/autorizar" || u.pathname === "/mcp") return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((x) => x.put("/index.html", c)); return r; }).catch(() => caches.match("/index.html")));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    // #66: chunk que sumiu num deploy volta como index.html (200, fallback de SPA). Guardar isso quebraria o import()
    // do pdf.js para sempre (MIME text/html). Em /assets/* só entra no cache o que não é HTML.
    const html = (r.headers.get("Content-Type") || "").includes("text/html");
    if (r.ok && !(html && u.pathname.startsWith("/assets/")) && (u.pathname.startsWith("/img/") || u.pathname.startsWith("/assets/") || SHELL.includes(u.pathname))) { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); }
    return r;
  })));
});
// Web Push do fim do descanso (#25): o servidor manda um push SEM carga; o texto é fixo (nada de dado pessoal no push).
// iOS exige mostrar uma notificação a cada push; a mesma tag "rest" substitui a que o app mostra sozinho (sem duplicar).
// #216 no staging o mesmo push vazio também avisa que a cópia semanal do espelho falhou 2 vezes: o SW pergunta ao servidor
// qual dos dois textos fixos mostrar (até 1,5 s; sem resposta, é o do descanso). O aviso é da conta e vale uma vez (o servidor o consome). Nenhum dado vem no push nem na resposta.
// Só o Worker de staging (ciclo-staging.*) pergunta: na produção o descanso sai na hora, sem ida ao servidor.
const AVISOS = { espelho: ["Espelho do staging parado", "A cópia semanal falhou 2 vezes. O espelho manual continua.", "espelho", "/#conta/dados"] };
const qualAviso = () => !/^ciclo-staging\./.test(location.hostname) ? Promise.resolve(null) : Promise.race([
  fetch("/api/push/aviso", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.tipo === "espelho" ? AVISOS.espelho : null)).catch(() => null),
  new Promise((ok) => setTimeout(() => ok(null), 1500)),
]);
// #743 com o app na frente ele mesmo já avisou: o push que chega atrasado sai em silêncio. `em` diz ao app de qual descanso é.
const descanso = () => self.clients.matchAll({ type: "window" }).then((cs) => cs.some((c) => c.visibilityState === "visible"), () => false)
  .then((naFrente) => self.registration.showNotification("Descanso acabou", { body: "Próxima série!", tag: "rest", renotify: !naFrente, silent: naFrente, icon: "/icon.svg", data: { url: "/#treino/ativo", em: Date.now() } }));
self.addEventListener("push", (e) => e.waitUntil(qualAviso().then((a) => a
  ? self.registration.showNotification(a[0], { body: a[1], tag: a[2], icon: "/icon.svg", data: { url: a[3] } })
  : descanso())));
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow((e.notification.data && e.notification.data.url) || "/#treino")))); });
