// #134 → #406 Composer do Chat: usa o composer compartilhado (lib/conversa, o mesmo da Comida) e põe só o que é do Chat:
// os atalhos do "+" (anexar foto ou PDF, nova conversa), o anexo escolhido e o "Mandar para a rotina". O rascunho vive em
// S.ui.inboxDraft (sobrevive a sair da tela) e, preso à conta, no aparelho (sobrevive a recarregar, #757). Enter envia, Shift+Enter quebra a linha.
import { useRef } from "preact/hooks";
import * as CH from "@ciclo/core/chat";
import { S, commit } from "../../lib/store/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Composer as ComposerConversa } from "../../lib/conversa/index.tsx";
import { chat, enviar, mudou, novaConversa } from "./conversa.ts";
import type { Envio } from "./conversa.ts";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { descartarChat, guardarChat } from "./rascunho-chat.ts";
import { Liga } from "../../lib/ui/liga.tsx";

export function Composer({ envio, foco, onTexto, recuperado = false }: { envio: Envio; foco: number; /** o texto passou a ter (ou deixou de ter) conteúdo */ onTexto: (tem: boolean) => void; /** o texto veio do aparelho (#757) */ recuperado?: boolean }) {
  const arquivo = useRef<HTMLInputElement>(null);
  const c = envio.caminho;
  const anexar = (f: File | undefined) => {
    if (!f) return;
    const v = CH.validarAnexo({ tipo: f.type, bytes: f.size });
    if (arquivo.current) arquivo.current.value = "";
    if (!v.ok) { toast(v.erro); return; }
    chat.anexo = { nome: f.name.slice(0, 60), tipo: v.anexo }; mudou();
  };
  const acima = <>
    {recuperado && <AvisoRascunho oQue="mensagem" onDescartar={() => { descartarChat(); onTexto(false); }} />}
    {chat.anexo && <div class="row ch-anexo"><span class="chip sug"><Icon id={chat.anexo.tipo === "pdf" ? "book" : "cam"} />{chat.anexo.nome}</span>
      <BotaoIcone icone="x" rotulo="Tirar o anexo" onClick={() => { chat.anexo = null; mudar(); }} /></div>}
    {/* #507 o rótulo envolve o Liga: tocar no texto também alterna (como fazia o rótulo do checkbox) */}
    {c.modo === "ambos" && c.conector && <label class="row ch-rotina">
      <Liga ligado={chat.paraRotina} rotulo={`Mandar para a rotina do ${c.conector.nome}`} onMuda={(v) => { chat.paraRotina = v; mudar(); }} />
      <span class="tiny" aria-hidden="true">Mandar para a rotina do {c.conector.nome}</span></label>}
    <input ref={arquivo} type="file" accept={CH.ANEXO_ACCEPT} hidden onChange={(e) => anexar(e.currentTarget.files?.[0])} />
  </>;
  function mudar() { mudou(); }
  return <ComposerConversa
    valor={S.ui.inboxDraft ?? ""} foco={foco} ocupado={chat.pensando} acima={acima}
    rotuloCampo="Mensagem para o Chat" placeholder="Mensagem" maxLength={CH.CHAT.textoMax}
    rotuloAtalhos="Mais: anexar foto ou PDF"
    atalhos={[
      { id: "anexo", rotulo: "Anexar foto ou PDF", icone: "cam", onEscolher: () => arquivo.current?.click() },
      { id: "nova", rotulo: "Nova conversa", icone: "plus", onEscolher: () => novaConversa() },
    ]}
    onValor={(v) => { S.ui.inboxDraft = v; guardarChat(v); onTexto(v.trim().length > 0); }}
    onBlur={() => commit()}
    onEnviar={() => { if (!chat.pensando) { dispatchEvent(new CustomEvent("ciclo:uso", { detail: "enviar_chat" })); void enviar(envio); } }} />;
}
