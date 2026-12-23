// #565 Antes de enviar uma idade de menor, a pessoa confirma (erro de digitação é comum). Só o "Sim" vai ao servidor, direto
// (nunca pela fila offline nem pelo rascunho), e é o que marca a conta para revisão. Usado nos Primeiros passos e no Conta → Perfil.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, ehContaEmRevisao } from "../api/index.ts";
import { Botao } from "./botao.tsx";
import "./confirma-idade.css";

/** `focar` (Perfil, #565): o foco e o anúncio vão para a pergunta. Nos Primeiros passos ela aparece enquanto se digita: não rouba o foco. */
export function ConfirmaIdade({ anos, enviar, onCorrigir, focar }: { anos: number; enviar: () => Promise<unknown>; onCorrigir: () => void; focar?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const bloco = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focar) bloco.current?.focus(); }, []);
  const confirmar = async () => {
    if (busy) return;
    setErro(""); setBusy(true);
    try { await enviar(); }
    catch (e) {
      if (ehContaEmRevisao(e)) return; // o api() já abriu a tela da revisão
      setErro(e instanceof HttpError ? e.message : "Sem conexão: nada foi enviado. Tente de novo.");
    }
    setBusy(false);
  };
  return <div class="conf-idade" role="group" ref={bloco} tabIndex={-1} aria-labelledby="conf-idade-t" aria-describedby="conf-idade-d">
    <p id="conf-idade-t"><b>Confirme: você tem {anos} {anos === 1 ? "ano" : "anos"}?</b></p>
    <p class="small sub" id="conf-idade-d">O app é só para maiores de {C.IDADE_MINIMA}. Se confirmar, a conta fica em revisão e o uso é pausado. Você ainda pode exportar e apagar os seus dados. Não gravamos no seu perfil a idade que você informar aqui.</p>
    <div class="conf-idade-b">
      <Botao onClick={onCorrigir} disabled={busy}>Corrigir</Botao>
      <Botao onClick={() => void confirmar()} disabled={busy}>{busy ? "Enviando…" : `Sim, tenho ${anos}`}</Botao>
    </div>
    {erro && <p class="small conf-idade-e" role="alert">{erro}</p>}
  </div>;
}
