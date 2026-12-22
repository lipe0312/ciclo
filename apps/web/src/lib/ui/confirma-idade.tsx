// #565 Antes de enviar uma idade de menor, a pessoa confirma (erro de digitação é comum). Só o "Sim" vai ao servidor, direto
// (nunca pela fila offline nem pelo rascunho), e é o que marca a conta para revisão. Usado nos Primeiros passos e no Conta → Perfil.
import { useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, ehContaEmRevisao } from "../api/index.ts";
import { Botao } from "./botao.tsx";
import "./confirma-idade.css";

export function ConfirmaIdade({ anos, enviar, onCorrigir }: { anos: number; enviar: () => Promise<unknown>; onCorrigir: () => void }) {
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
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
  return <div class="conf-idade" role="group" aria-labelledby="conf-idade-t">
    <p id="conf-idade-t"><b>Confirme: você tem {anos} {anos === 1 ? "ano" : "anos"}?</b></p>
    <p class="small sub">O app é só para maiores de {C.IDADE_MINIMA}. Se confirmar, a conta fica em revisão e o uso é pausado. Você ainda pode exportar e apagar os seus dados. A idade digitada não é salva.</p>
    <div class="conf-idade-b">
      <Botao onClick={onCorrigir} disabled={busy}>Corrigir</Botao>
      <Botao onClick={() => void confirmar()} disabled={busy}>{busy ? "Enviando…" : `Sim, tenho ${anos}`}</Botao>
    </div>
    {erro && <p class="small conf-idade-e" role="alert">{erro}</p>}
  </div>;
}
