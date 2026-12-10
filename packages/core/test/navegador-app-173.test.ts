// #173 Aviso de navegador de app: o link do convite aberto dentro do Instagram, Facebook, TikTok, LinkedIn, Line, Snapchat ou num
// webview do Android não cria conta (o Google recusa com 403 disallowed_useragent e a passkey costuma falhar). Os navegadores de
// verdade (Safari, Chrome, Firefox, Samsung Internet, Edge) nunca são marcados. UAs reais (versões variam; o formato é o que importa).
import { test } from "node:test";
import assert from "node:assert/strict";
import { NOME_APP_NAVEGADOR, navegadorDeApp } from "../src/index.ts";

const APPS: [string, string, "ios" | "android", string][] = [
  ["Instagram iOS", "instagram", "ios",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0.0.34.111 (iPhone15,2; iOS 17_1; pt_BR; pt-BR; scale=3.00; 1179x2556; 534961953)"],
  ["Instagram Android", "instagram", "android",
    "Mozilla/5.0 (Linux; Android 13; SM-S911B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36 Instagram 309.1.0.41.113 Android (33/13; 420dpi; 1080x2340; samsung; SM-S911B; dm1q; qcom; pt_BR; 541635890)"],
  ["Facebook iOS", "facebook", "ios",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/437.0.0.36.103;FBBV/550512893;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.0;FBSS/3;FBID/phone;FBLC/pt_BR;FBOP/5;FBRV/552125094]"],
  ["Facebook Android", "facebook", "android",
    "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.5845.163 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/432.0.0.29.102;]"],
  ["TikTok iOS", "tiktok", "ios",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_32.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/pt Region/BR ByteFullLocale/pt-BR isDarkMode/0 WKWebView/1 RevealType/Dialog BytedanceWebview/d8a21c6"],
  ["TikTok Android", "tiktok", "android",
    "Mozilla/5.0 (Linux; Android 12; SM-A525F Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/114.0.5735.196 Mobile Safari/537.36 trill_310503 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/31.5.3 ByteLocale/pt-BR ByteFullLocale/pt-BR Region/BR BytedanceWebview/d8a21c6"],
  ["LinkedIn iOS", "linkedin", "ios",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.27.6301"],
  ["LinkedIn Android", "linkedin", "android",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UD1A.230803.041; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/118.0.5993.111 Mobile Safari/537.36 [LinkedInApp]/4.1.881"],
  ["Line iOS", "line", "ios",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/13.16.0"],
  ["Line Android", "line", "android",
    "Mozilla/5.0 (Linux; Android 13; SM-G991B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/117.0.5938.60 Mobile Safari/537.36 Line/13.16.1/IAB"],
  ["Snapchat iOS", "snapchat", "ios",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Snapchat/12.55.0.36 (like Safari/8617.1.17.10.12, panda)"],
  ["Snapchat Android", "snapchat", "android",
    "Mozilla/5.0 (Linux; Android 13; SM-A536B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/117.0.5938.153 Mobile Safari/537.36 Snapchat/12.56.0.43 (SM-A536B; Android 13#A536BXXS7CWI1#33; gzip; )"],
  // WhatsApp no Android abre o link num webview (`; wv)`) em alguns aparelhos: cai no genérico
  ["webview Android (WhatsApp)", "webview", "android",
    "Mozilla/5.0 (Linux; Android 11; moto g(30) Build/RRMS31.Q1-12-58-5; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.66 Mobile Safari/537.36"],
];

const NAVEGADORES: [string, string][] = [
  ["Safari iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1"],
  ["Safari iPad", "Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1"],
  ["Safari Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15"],
  ["Chrome Android", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36"],
  ["Chrome iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/119.0.6045.169 Mobile/15E148 Safari/604.1"],
  ["Chrome desktop", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"],
  ["Firefox Android", "Mozilla/5.0 (Android 14; Mobile; rv:120.0) Gecko/120.0 Firefox/120.0"],
  ["Firefox iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/120.0 Mobile/15E148 Safari/605.1.15"],
  ["Firefox desktop", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:120.0) Gecko/20100101 Firefox/120.0"],
  ["Samsung Internet", "Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36"],
  ["Edge Android", "Mozilla/5.0 (Linux; Android 10; HD1913) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.6045.163 Mobile Safari/537.36 EdgA/119.0.2151.78"],
  // WhatsApp no iPhone abre no Safari View Controller: o UA é o do Safari e a passkey funciona
  ["WhatsApp iPhone (Safari View Controller)", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1"],
];

test("navegador de app: Instagram, Facebook, TikTok, LinkedIn, Line, Snapchat e webview Android são marcados, com o sistema para a dica", () => {
  for (const [rotulo, nome, so, ua] of APPS) {
    assert.deepEqual(navegadorDeApp(ua), { app: true, nome, so }, rotulo);
    assert.ok(NOME_APP_NAVEGADOR[nome as keyof typeof NOME_APP_NAVEGADOR], `${rotulo}: tem nome para a tela`);
  }
});

test("navegadores de verdade não são marcados (Safari, Chrome, Firefox, Samsung Internet, Edge)", () => {
  for (const [rotulo, ua] of NAVEGADORES) assert.deepEqual(navegadorDeApp(ua), { app: false }, rotulo);
});

test("UA vazio, ausente ou de outro tipo: não marca (nunca esconde a tela por engano)", () => {
  for (const v of [undefined, null, "", 42, {}]) assert.deepEqual(navegadorDeApp(v), { app: false });
  assert.deepEqual(navegadorDeApp("x".repeat(5000) + " Instagram 1.0"), { app: true, nome: "instagram", so: null }, "UA longo não quebra; sem iPhone nem Android, o sistema fica null");
});

// #204 webview genérico do iOS: o app abre o link no WKWebView dele, sem a marca `Safari/` no fim (Gmail, Outlook, Telegram…).
// O Safari, o Safari View Controller (WhatsApp) e os navegadores de verdade do iPhone (CriOS, FxiOS, EdgiOS) trazem `Safari/`.
const WEBVIEW_IOS: [string, string][] = [
  ["Gmail iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"],
  ["webview iPad", "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"],
];

test("#204 webview genérico do iOS (sem Safari/, ex.: Gmail) é marcado como webview do iOS", () => {
  for (const [rotulo, ua] of WEBVIEW_IOS) assert.deepEqual(navegadorDeApp(ua), { app: true, nome: "webview", so: "ios" }, rotulo);
  const edge = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/120.0.2210.150 Mobile/15E148 Safari/605.1.15";
  assert.deepEqual(navegadorDeApp(edge), { app: false }, "Edge iPhone");
});

test("#204 app instalado na Tela de Início (o UA do iOS também vem sem Safari/): nunca é marcado", () => {
  for (const [rotulo, ua] of WEBVIEW_IOS) assert.deepEqual(navegadorDeApp(ua, true), { app: false }, rotulo);
  assert.deepEqual(navegadorDeApp(APPS[0][3], true), { app: false }, "instalado vale mais que a marca");
});
