// Códigos de recuperação: aparecem UMA vez (na criação da conta ou ao gerar novos). `Codigos`: o cartão de Conta → Segurança.
// #433 `CodigosPasso`: a tela do cadastro (D-05): os códigos em blocos, Copiar e Baixar .txt, e o × e o Continuar só fecham depois de
// marcar "Já guardei os códigos"; antes disso, tocar mostra o que falta embaixo da caixa e leva o foco até ela.
import { useRef, useState } from "preact/hooks";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { CaixaEn } from "./aceite-passos.tsx";
import { FecharEn, TopoEn } from "./casca.tsx";
import { IcEn } from "./en-icones.tsx";

export function Codigos({ codigos, onOk, okLabel = "Já guardei" }: { codigos: string[]; onOk: () => void; okLabel?: string }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(codigos.join("\n")); setCopiado(true); } catch { setCopiado(false); }
  };
  return <Cartao marcado>
    <p class="kicker">Códigos de recuperação</p>
    <h2 style="margin:4px 0 8px">Guarde estes 8 códigos</h2>
    <p class="small sub">Se perder o aparelho, cada código entra uma vez. Eles não aparecem de novo: salve no gerenciador de senhas ou imprima.</p>
    <ul class="codigos" aria-label="Códigos de recuperação">{codigos.map((c) => <li key={c}>{c}</li>)}</ul>
    <div class="row wrapx" style="gap:8px">
      <Botao onClick={copiar}><Icon id={copiado ? "check" : "copy"} />{copiado ? "Copiados" : "Copiar códigos"}</Botao>
      <Botao v="pri" onClick={onOk}>{okLabel}</Botao>
    </div>
  </Cartao>;
}

/** Texto do .txt: os códigos, um por linha, e como usar. Nada além disso (nem e-mail nem nome). */
export const textoDosCodigos = (codigos: string[]) =>
  `Myko Health · códigos de recuperação\nCada código entra uma vez, em Entrar → Recuperar acesso.\n\n${codigos.map((c, i) => `${i + 1}. ${c}`).join("\n")}\n`;

export function CodigosPasso({ codigos, rotulo, okLabel, onOk, onFechar }: { codigos: string[]; rotulo: string; okLabel: string; onOk: () => void; onFechar: () => void }) {
  const [guardou, setGuardou] = useState(false);
  const [tentou, setTentou] = useState(0);
  const [feito, setFeito] = useState<"" | "copiado" | "baixado">("");
  const caixa = useRef<HTMLDivElement>(null);
  const exigir = (seguir: () => void) => {
    if (guardou) { seguir(); return; }
    setTentou((n) => n + 1);
    const el = caixa.current?.querySelector?.<HTMLInputElement>("input");
    el?.scrollIntoView?.({ block: "center" }); el?.focus?.();
  };
  const copiar = async () => {
    try { await navigator.clipboard.writeText(codigos.join("\n")); setFeito("copiado"); } catch { setFeito(""); }
  };
  const baixar = () => {
    const url = URL.createObjectURL(new Blob([textoDosCodigos(codigos)], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "myko-codigos-de-recuperacao.txt"; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeito("baixado");
  };
  return <>
    <TopoEn rotulo={rotulo} direita={<FecharEn rotulo={guardou ? "Fechar e abrir o app" : "Fechar e abrir o app (marque antes “Já guardei os códigos”)"} cls={guardou ? "" : "espera"} onClick={() => exigir(onFechar)} />} />
    <div class="en-intro">
      <h1 tabIndex={-1}>Guarde seus códigos de recuperação</h1>
      <p class="sub">Se perder o aparelho, cada código entra uma vez. Eles não aparecem de novo: guarde fora deste aparelho.</p>
    </div>
    <ol class="codigos en-cods num" aria-label="Códigos de recuperação">{codigos.map((c) => <li key={c}><span class="en-cod" aria-label={c}>{c.split("-").map((b, k) => <span key={k} aria-hidden="true">{b}</span>)}</span></li>)}</ol>
    <div class="en-2b">
      <Botao onClick={copiar}><IcEn nome={feito === "copiado" ? "check" : "copiar"} />{feito === "copiado" ? "Copiados" : "Copiar"}</Botao>
      <Botao onClick={baixar}><IcEn nome={feito === "baixado" ? "check" : "baixar"} />{feito === "baixado" ? "Baixado" : "Baixar .txt"}</Botao>
    </div>
    <div class="en-pe">
      <div ref={caixa} key={tentou} class={tentou && !guardou ? "en-pulsa" : undefined}>
        <CaixaEn id="guardei" marcada={guardou} onMuda={setGuardou} erro={tentou > 0 && !guardou}>Já guardei os códigos</CaixaEn>
      </div>
      <Botao v="pri" grande cheio onClick={() => exigir(onOk)}>{okLabel}</Botao>
    </div>
  </>;
}
