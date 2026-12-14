// #406 A vista do toast de Desfazer (baixa só com o primeiro Desfazer; o casco está em desfazer.tsx, no pacote inicial).
import { useEffect, useState } from "preact/hooks";
import { Icon } from "../ui/index.tsx";
import { desfazerItem, itemAtual, ouvirFila } from "./fila-desfazer.ts";
import "./conversa.css";
import { Botao } from "../ui/botao.tsx";

export function VistaDesfazer() {
  const [it, nova] = useState(itemAtual());
  useEffect(() => ouvirFila(() => nova(itemAtual())), []);
  if (!it) return null;
  return <div class="cv-desfazer vidro" role="status" aria-live="polite">
    <span class="cv-desfazer-txt"><Icon id="check" />{it.texto}</span>
    <Botao v="texto" cls="cv-desfazer-btn" onClick={() => desfazerItem(it.id)}>Desfazer</Botao>
  </div>;
}
