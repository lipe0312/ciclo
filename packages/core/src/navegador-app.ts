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
/** #316 O iPadOS manda UA de Mac por padrão; só o toque (`navigator.maxTouchPoints` > 1) separa o iPad do Mac, que não tem tela de toque. */
const MAC = /\bMacintosh\b/;
const ehIos = (ua: string, toques: number) => IOS.test(ua) || (MAC.test(ua) && toques > 1);
/** #316 É um iPad (pelo nome ou UA de Mac com toque)? A tela troca a dica do iPhone pela do iPad. */
export function ehIpad(userAgent: unknown, toques: unknown = 0): boolean {
  if (typeof userAgent !== "string") return false;
  return /\biPad\b/.test(userAgent) || (MAC.test(userAgent) && typeof toques === "number" && toques > 1);
}

function sistemaDe(ua: string, toques: number): SistemaApp {
  if (ehIos(ua, toques)) return "ios";
  if (/\bAndroid\b/.test(ua)) return "android";
  return null;
}

/** O link foi aberto dentro de um app? Diz qual e o sistema (iOS ou Android) para a dica de como abrir no navegador.
 *  `instalado` = o próprio Ciclo aberto pelo ícone (display-mode standalone): nunca é navegador de app.
 *  `toques` = `navigator.maxTouchPoints`: com UA de Mac e toque, é um iPad (#316). */
export function navegadorDeApp(userAgent: unknown, instalado = false, toques: unknown = 0): NavegadorDeApp {
  if (instalado || typeof userAgent !== "string" || !userAgent) return { app: false };
  const ua = userAgent, t = typeof toques === "number" && Number.isFinite(toques) ? toques : 0;
  for (const [nome, re] of MARCAS) if (re.test(ua)) return { app: true, nome, so: sistemaDe(ua, t) };
  if (WEBVIEW_ANDROID.test(ua) && /\bAndroid\b/.test(ua)) return { app: true, nome: "webview", so: "android" };
  if (ehIos(ua, t) && !SAFARI.test(ua)) return { app: true, nome: "webview", so: "ios" };
  return { app: false };
}
