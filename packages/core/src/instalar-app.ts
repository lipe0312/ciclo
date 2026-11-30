// #175 Instalar o app no celular. Regra pura (sem tocar no navegador): qual passo a passo mostrar pelo User-Agent, e como a tela de
// entrada se comporta quando o app já está instalado (display-mode: standalone / navigator.standalone). No iPhone o app da tela de
// início tem cookies separados do Safari: quem criou a conta no Safari entra de novo com 1 toque (passkey ou Google).

export type AparelhoInstalar = "ios-safari" | "ios-outro" | "android-chrome" | "android-samsung" | "android-outro" | "computador";

/** Marcas de navegadores que não são o Safari mesmo no iPhone (Chrome, Firefox, Edge, Opera, app do Google, DuckDuckGo). */
const IOS_OUTRO = /\b(CriOS|FxiOS|EdgiOS|OPiOS|GSA|DuckDuckGo)\b|\bDuckDuckGo\//;
const ANDROID_OUTRO = /\bEdgA\b|\bOPR\/|\bFirefox\/|\bUCBrowser\/|\bDuckDuckGo\/|\bBrave\b|;\s*wv\)/;

/** `toquePontos` = navigator.maxTouchPoints: o iPad novo se apresenta como Mac e só se distingue pelo toque. */
export function aparelhoParaInstalar(userAgent: unknown, toquePontos = 0): AparelhoInstalar {
  if (typeof userAgent !== "string" || !userAgent) return "computador";
  const ua = userAgent;
  const ios = /\b(iPhone|iPad|iPod)\b/.test(ua) || (/\bMacintosh\b/.test(ua) && toquePontos > 1);
  if (ios) return !IOS_OUTRO.test(ua) && /\bVersion\/[\d.]+/.test(ua) && /\bSafari\//.test(ua) ? "ios-safari" : "ios-outro";
  if (/\bAndroid\b/.test(ua)) {
    if (/\bSamsungBrowser\//.test(ua)) return "android-samsung";
    if (!ANDROID_OUTRO.test(ua) && /\bChrome\//.test(ua)) return "android-chrome";
    return "android-outro";
  }
  return "computador";
}

/** Sem sessão: o app instalado mostra "Bem-vindo de volta" (nunca o convite/cadastro). Um link de convite com código continua abrindo o cadastro. */
export function entradaNoApp(o: { instalado: boolean; comConvite: boolean }): "bem-vindo" | "padrao" {
  return o.instalado && !o.comConvite ? "bem-vindo" : "padrao";
}

/** O tutorial de instalação nunca aparece dentro do app já instalado. */
export const mostrarTutorialInstalar = (instalado: boolean) => !instalado;
