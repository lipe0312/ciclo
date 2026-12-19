// #173 O link do convite aberto dentro de um app (Instagram, Facebook, TikTok…): a conta não nasce com segurança aqui (o Google
// recusa e a passkey costuma falhar). Esta é a ÚNICA coisa na tela: o motivo, [Copiar link] e a dica de como abrir no navegador.
import { useState } from "preact/hooks";
import { NOME_APP_NAVEGADOR, ehIpad } from "@ciclo/core";
import type { NavegadorDeApp } from "@ciclo/core";
import { Icon } from "../../lib/ui/index.tsx";
import "./entrar.css";
import { Marca } from "../../lib/marca/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";

export function AvisoApp({ info, link }: { info: Extract<NavegadorDeApp, { app: true }>; link: string }) {
  const [copia, setCopia] = useState<"" | "ok" | "manual">("");
  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); setCopia("ok"); } catch { setCopia("manual"); } // sem permissão: mostra o link para copiar à mão
  };
  // #316 iPad (às vezes com UA de Mac): texto sem "iPhone"
  const ipad = info.so === "ios" && typeof navigator !== "undefined" && ehIpad(navigator.userAgent, navigator.maxTouchPoints);
  const app = `${info.nome === "webview" ? "de" : "do"} ${NOME_APP_NAVEGADOR[info.nome]}`; // #316 "do Instagram", "de um app"
  return <div class="cad-app">
    <Marca cls="en-marca-g" />
    <div class="en-intro"><h1>Abra este link no navegador</h1>
    <p class="sub">Você abriu o convite dentro {app}. Para criar sua conta com segurança, abra este link {ipad ? "no Safari ou no Chrome do iPad" : "no Safari (iPhone) ou no Chrome (Android)"}.</p></div>
    {/* #204 sem sistema conhecido (so === null): fica só o texto geral acima, sem dica de um aparelho que pode não ser o da pessoa */}
    {info.so === "android" && <div class="note"><Icon id="info" /><span>No Android, toque nos três pontinhos e escolha <b>Abrir no Chrome</b>.</span></div>}
    {info.so === "ios" && <div class="note"><Icon id="info" /><span>{ipad ? "No iPad" : "No iPhone"}, toque em <b>•••</b> → <b>Abrir no navegador</b>.</span></div>}
    <div class="en-pe"><Botao v="pri" grande cheio onClick={copiar}><Icon id={copia === "ok" ? "check" : "copy"} />{copia === "ok" ? "Link copiado" : "Copiar link"}</Botao>
    {copia === "ok" && <p class="small sub" role="status">Agora abra o Safari ou o Chrome, cole na barra de endereço e entre.</p>}
    {copia === "manual" && <div class="cad-form" role="status">
      <p class="small sub">Não deu para copiar sozinho. Toque no campo e copie o link.</p>
      <input class="input mono" readOnly value={link} aria-label="Link do convite" onFocus={(e) => e.currentTarget.select()} />
    </div>}</div>
  </div>;
}
