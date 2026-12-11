// #175 "Instale o app": o tutorial certo para o aparelho, com [Pular por agora] sempre visível. Aparece depois da conta criada
// (antes dos Primeiros passos) e em Mais > Instalar o app. Nunca dentro do app já instalado (quem chama confere).
// Por quê: no iPhone o app da tela de início tem cookies e armazenamento separados do Safari; quem cria a conta no Safari e abre
// pelo ícone novo não está logado, então entra com 1 toque (Face ID ou Google). O desenho dos passos é nosso (instalar-icones.tsx).
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { aparelhoParaInstalar } from "@ciclo/core";
import type { AparelhoInstalar } from "@ciclo/core";
import { Icon } from "../../lib/ui/index.tsx";
import { aoMudarInstalar, pedirInstalar, podeInstalar } from "./instalar-evento.ts";
import { IcAdicionar, IcApp, IcBaixar, IcBarra, IcChave, IcCompartilhar, IcMenuLinhas, IcMenuPontos } from "./instalar-icones.tsx";
import "./entrar.css";

type Passo = { ic: ComponentChildren; txt: ComponentChildren };
interface Guia { titulo: string; intro?: string; passos: Passo[]; depois?: string }

const DEPOIS = "Abra o Ciclo pelo ícone novo e toque em Entrar. Sua conta já existe: você entra com Face ID ou Google, sem novo convite.";

/** Os textos de cada aparelho (nada vem de fora: tudo fixo). */
const GUIAS: Record<AparelhoInstalar, Guia> = {
  "ios-safari": {
    titulo: "Instale o Ciclo no iPhone",
    intro: "Leva menos de um minuto e deixa o Ciclo na tela de início, como um app.",
    passos: [
      { ic: <IcCompartilhar />, txt: <>Toque em <b>Compartilhar</b>, na barra do Safari.</> },
      { ic: <IcAdicionar />, txt: <>Role e toque em <b>Adicionar à Tela de Início</b>.</> },
      { ic: <IcChave />, txt: <>Deixe <b>Abrir como App Web</b> ligado (no iOS 26).</> },
      { ic: <IcApp />, txt: <>Toque em <b>Adicionar</b>.</> },
    ],
    depois: DEPOIS,
  },
  "ios-outro": {
    titulo: "Instale o Ciclo no iPhone",
    intro: "A instalação funciona melhor pelo Safari. Neste navegador, tente pelo menu de compartilhar; se a opção não aparecer, abra o link no Safari.",
    passos: [
      { ic: <IcCompartilhar />, txt: <>Toque em <b>Compartilhar</b> (na barra de endereço ou no menu <b>•••</b>).</> },
      { ic: <IcAdicionar />, txt: <>Escolha <b>Adicionar à Tela de Início</b>.</> },
      { ic: <IcApp />, txt: <>Toque em <b>Adicionar</b>.</> },
    ],
    depois: DEPOIS,
  },
  "android-chrome": {
    titulo: "Instale o Ciclo no Android",
    intro: "Toque no botão abaixo para colocar o Ciclo na tela inicial.",
    passos: [
      { ic: <IcMenuPontos />, txt: <>Toque no menu <b>⋮</b>, no canto de cima do Chrome.</> },
      { ic: <IcBaixar />, txt: <>Escolha <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).</> },
      { ic: <IcApp />, txt: <>Toque em <b>Instalar</b>.</> },
    ],
    depois: DEPOIS,
  },
  "android-samsung": {
    titulo: "Instale o Ciclo no Android",
    intro: "No Samsung Internet, a instalação sai pelo menu.",
    passos: [
      { ic: <IcMenuLinhas />, txt: <>Toque no menu <b>≡</b>, embaixo à direita.</> },
      { ic: <IcAdicionar />, txt: <>Escolha <b>Adicionar página a</b> e depois <b>Tela inicial</b> (ou <b>Instalar</b>).</> },
      { ic: <IcApp />, txt: <>Toque em <b>Adicionar</b>.</> },
    ],
    depois: DEPOIS,
  },
  "android-outro": {
    titulo: "Instale o Ciclo no Android",
    intro: "Para instalar, o Chrome é o caminho mais simples. Em outro navegador, procure a opção no menu.",
    passos: [
      { ic: <IcMenuPontos />, txt: <>Abra o menu do navegador (<b>⋮</b> ou <b>≡</b>).</> },
      { ic: <IcBaixar />, txt: <>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</> },
      { ic: <IcApp />, txt: <>Confirme em <b>Instalar</b> ou <b>Adicionar</b>.</> },
    ],
    depois: DEPOIS,
  },
  computador: {
    titulo: "Instalar é opcional no computador",
    intro: "Você pode usar o Ciclo pelo navegador mesmo.",
    passos: [{ ic: <IcBarra />, txt: <>No Chrome ou no Edge, o ícone de instalar na barra de endereço cria um atalho, se você quiser.</> }],
  },
};

export function Instalar({ onFim, contexto }: { onFim: () => void; contexto: "cadastro" | "mais" }) {
  const aparelho = aparelhoParaInstalar(typeof navigator === "undefined" ? "" : navigator.userAgent, typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints);
  const g = GUIAS[aparelho];
  const [, rerender] = useState(0);
  const [feito, setFeito] = useState(false);
  const [recusou, setRecusou] = useState(false);
  const [copia, setCopia] = useState<"" | "ok" | "manual">("");
  useEffect(() => aoMudarInstalar(() => rerender((n) => n + 1)), []);

  const botao = podeInstalar() && !aparelho.startsWith("ios"); // beforeinstallprompt guardado (Chrome, Edge, Samsung Internet; o iPhone não tem)
  const computador = aparelho === "computador";
  const android = aparelho.startsWith("android");
  const instalar = async () => {
    const r = await pedirInstalar();
    if (r === "instalado") setFeito(true); else if (r === "recusado") setRecusou(true);
  };
  const copiar = async () => {
    try { await navigator.clipboard.writeText(location.origin + "/"); setCopia("ok"); } catch { setCopia("manual"); }
  };
  // com o botão do navegador, os passos pelo menu só valem de reserva (Android) ou nem aparecem (computador já é discreto)
  const mostrarPassos = !feito && !(android && botao);
  const H = contexto === "cadastro" ? "h2" : "h1";

  return <div class={`ins cad-form${contexto === "cadastro" ? " card hl" : ""}`}>
    {contexto === "cadastro" && <p class="kicker">Conta criada</p>}
    <H class="ins-titulo">{feito ? "Pronto: o Ciclo foi instalado" : g.titulo}</H>
    {feito
      ? <p class="small sub" role="status">{DEPOIS}</p>
      : <>
        {g.intro && <p class="small sub">{g.intro}</p>}
        {recusou && <div class="note" role="status"><Icon id="info" /><span>Tudo bem: dá para instalar depois, em Mais → Instalar o app.</span></div>}
        {botao && !computador && <button type="button" class="btn pri lg full" onClick={instalar}><IcBaixar />Instalar app</button>}
        {mostrarPassos && <ol class="ins-passos">
          {g.passos.map((p, i) => <li key={i} class="ins-passo">{g.passos.length > 1 && <span class="ins-n" aria-hidden="true">{i + 1}</span>}<span class="ins-ic">{p.ic}</span><span class="ins-txt">{p.txt}</span></li>)}
        </ol>}
        {android && botao && <p class="small sub">Não abriu? Use o menu <b>⋮</b> do navegador e escolha <b>Instalar app</b>.</p>}
        {botao && computador && <button type="button" class="btn full" onClick={instalar}><IcBaixar />Instalar app</button>}
        {aparelho === "ios-outro" && <>
          <button type="button" class="btn full" onClick={copiar}><Icon id={copia === "ok" ? "check" : "copy"} />{copia === "ok" ? "Endereço copiado" : "Copiar o endereço do app"}</button>
          {copia === "ok" && <p class="small sub" role="status">Abra o Safari, cole na barra de endereço e siga os passos do Safari.</p>}
          {copia === "manual" && <input class="input mono" readOnly value={location.origin + "/"} aria-label="Endereço do app" onFocus={(e) => e.currentTarget.select()} />}
        </>}
        {g.depois && mostrarPassos && <div class="note"><Icon id="info" /><span>{g.depois}</span></div>}
      </>}
    <button type="button" class={`btn full${feito ? " pri lg" : " ghost"}`} onClick={onFim}>{feito ? "Continuar" : "Pular por agora"}{feito && <Icon id="arrow" />}</button>
  </div>;
}
