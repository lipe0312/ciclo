// #173 Navegador de app: o link do convite aberto dentro de um app (Instagram, Facebook, TikTok, LinkedIn, Line, Snapchat) ou
// num webview do Android ou do iOS (#204) não cria conta com segurança: o Google recusa (403 disallowed_useragent) e a passkey costuma falhar.
// A tela do convite usa isto para mostrar só o aviso "abra no Safari (iPhone) ou no Chrome (Android)". Navegadores de verdade
// (Safari, Chrome, Firefox, Samsung Internet, Edge) nunca são marcados. Regra pura: recebe o User-Agent, sem tocar no navegador.

export type AppNavegador = "instagram" | "facebook" | "tiktok" | "linkedin" | "line" | "snapchat" | "webview";
export type SistemaApp = "ios" | "android" | null;
export type NavegadorDeApp = { app: false } | { app: true; nome: AppNavegador; so: SistemaApp };

/** Nome do app para a tela ("Você abriu o link dentro do Instagram"). */
export const NOME_APP_NAVEGADOR: Record<AppNavegador, string> = {
  instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", linkedin: "LinkedIn", line: "Line", snapchat: "Snapchat", webview: "um app",
};

/** Marcas de cada app no User-Agent, na ordem em que são conferidas (a mais específica primeiro). */
const MARCAS: [AppNavegador, RegExp][] = [
  ["instagram", /\bInstagram\b/],
  ["facebook", /\bFBAN\/|\bFBAV\/|\bFB_IAB\//],
  ["tiktok", /\bmusical_ly|\bBytedanceWebview\/|\btrill_\d/],
  ["linkedin", /\[LinkedInApp\]|\bLinkedInApp\b/],
  ["line", /\bLine\/\d/],
  ["snapchat", /\bSnapchat\/\d/],
];
/** Webview do Android: o Chrome embutido num app marca `; wv)` no fim do bloco do aparelho. */
const WEBVIEW_ANDROID = /;\s*wv\)/;
/** #204 Webview do iOS: o app abre o link no WKWebView dele (Gmail, Outlook…), sem o `Safari/` que o Safari, o Safari View
 *  Controller e os navegadores do iPhone (CriOS, FxiOS, EdgiOS) trazem. O app instalado na Tela de Início também vem sem ele. */
const IOS = /\b(iPhone|iPad|iPod)\b/;
const SAFARI = /\bSafari\//;

function sistemaDe(ua: string): SistemaApp {
  if (IOS.test(ua)) return "ios";
  if (/\bAndroid\b/.test(ua)) return "android";
  return null;
}

/** O link foi aberto dentro de um app? Diz qual e o sistema (iOS ou Android) para a dica de como abrir no navegador.
 *  `instalado` = o próprio Ciclo aberto pelo ícone (display-mode standalone): nunca é navegador de app. */
export function navegadorDeApp(userAgent: unknown, instalado = false): NavegadorDeApp {
  if (instalado || typeof userAgent !== "string" || !userAgent) return { app: false };
  const ua = userAgent;
  for (const [nome, re] of MARCAS) if (re.test(ua)) return { app: true, nome, so: sistemaDe(ua) };
  if (WEBVIEW_ANDROID.test(ua) && /\bAndroid\b/.test(ua)) return { app: true, nome: "webview", so: "android" };
  if (IOS.test(ua) && !SAFARI.test(ua)) return { app: true, nome: "webview", so: "ios" };
  return { app: false };
}
