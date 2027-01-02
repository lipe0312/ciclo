// #642 Criar a conta com o Google ou conectá-lo: o aviso e, com o item em vigor, a caixa própria (nunca pré-marcada), ao lado do botão.
// Em rascunho só o aviso aparece e nada vai a mais no pedido. O servidor confere de novo. Também o caminho de quem só tem o Google e
// quer desconectar: cria a passkey antes, para não perder o acesso.
import { useRef, useState } from "preact/hooks";
import { ENVIO_GOOGLE, corpoAceiteGoogle, linkGoogle } from "@ciclo/core/aviso-google";
import { HttpError } from "../../lib/api/index.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { FaltaControlador, useControladorDoAceite } from "../legal/controlador-do-aceite.tsx";
import { CaixaEn } from "./aceite-passos.tsx";
import { AvisoGoogle } from "./aviso-google.tsx";
import { ErroEn } from "./casca.tsx";
import { criarPasskey, erroPasskey, temPasskey } from "./webauthn.ts";
import "./entrar.css";

/** `no` vai logo antes do botão; `pronto()` no toque (falta marcar = mostra o erro e leva à caixa); `corpo()` segue no pedido. */
export function useAceiteGoogle(g = ENVIO_GOOGLE) {
  const [marcado, setMarcado] = useState(false), [falta, setFalta] = useState(false);
  const quem = useControladorDoAceite(g.vigente ? [g.doc] : []); // #633 aceite de texto publicado: só com quem responde pelos dados
  const caixa = useRef<HTMLDivElement>(null);
  const pronto = () => {
    if (!g.vigente || (marcado && quem.ok)) return true;
    if (!marcado) { setFalta(true); setTimeout(() => caixa.current?.querySelector?.("input")?.focus(), 0); }
    return false;
  };
  const no = <div class="en-google-ac" ref={caixa}>
    <AvisoGoogle id="av-google" />
    {g.vigente && <>
      <CaixaEn id="transferencia_google" marcada={marcado} onMuda={(v) => { setMarcado(v); setFalta(false); }} erro={falta}>{g.rotulo}</CaixaEn>
      <p class="small sub">É opcional: dá para entrar só com o Face ID.</p>
      <a class="link44" href="#privacidade?secao=operadores" target="_blank" rel="noopener">Ler o texto completo</a>
      <FaltaControlador a={quem} />
    </>}
  </div>;
  return { no, pronto, corpo: () => corpoAceiteGoogle(g) };
}

const MOTIVO = {
  unico: "É o seu único jeito de entrar: crie uma passkey antes de desconectar, para não perder o acesso.",
  perdida: "Não tem a passkey à mão? Crie uma neste aparelho e tente de novo. Só ela confirma que você não vai perder o acesso.",
  apagar: "Para apagar a conta é preciso uma passkey. Criada agora, ela libera o apagar em 24 horas. Com pressa, use o contato que está em Privacidade.",
};
/** Por que a desconexão parou: sem passkey nenhuma (o servidor diz), ou o Face ID não abriu neste aparelho. null = outro erro. */
export function faltaPasskey(e: unknown): "unico" | "perdida" | null {
  if (e instanceof HttpError) return (e.data as { code?: string } | null)?.code === "ultimo_acesso" ? "unico" : null;
  return /^(NotAllowed|Abort|Timeout|NotSupported)Error$/.test((e as Error)?.name) || (e as Error)?.message === "cancelado" ? "perdida" : null;
}

/** Cria a passkey deste aparelho antes de desconectar (ou de apagar a conta). Login antigo demais: entra de novo com o Google e volta. */
export function PasskeyAntes({ motivo = "unico", onFeito }: { motivo?: keyof typeof MOTIVO; onFeito: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false), [erro, setErro] = useState(""), [velho, setVelho] = useState(false);
  const criar = async () => {
    if (busy) return;
    setBusy(true); setErro("");
    try { await criarPasskey({}); await onFeito(); } catch (e) {
      if (e instanceof HttpError && (e.data as { code?: string } | null)?.code === "reauth") setVelho(true); else setErro(erroPasskey(e));
    } finally { setBusy(false); }
  };
  return <div class="en-google-ac">
    <p class="small">{MOTIVO[motivo]}</p>
    {velho ? <>
      <p class="small" role="alert">Para criar a passkey, confirme que é você: entre de novo com o Google e volte aqui em até 5 minutos.</p>
      <AvisoGoogle />
      <Botao cheio href={linkGoogle()}>Entrar de novo com o Google</Botao>
    </> : <Botao cheio disabled={busy || !temPasskey()} onClick={() => void criar()}>{busy ? "Aguardando o aparelho…" : "Criar passkey neste aparelho"}</Botao>}
    {!temPasskey() && <p class="small sub">Este navegador não tem passkey. Use o Safari do iPhone ou um navegador atualizado.</p>}
    {erro && <ErroEn>{erro}</ErroEn>}
  </div>;
}
