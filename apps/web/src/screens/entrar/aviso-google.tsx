// #642 O aviso que fica junto de todo botão que abre o Google: o que vai, em que país e para quê, antes do toque. Está no pacote
// inicial (tela de entrar), por isso só lê o item (@ciclo/core/aviso-google); o aceite de criar e conectar é o aceite-google.tsx.
import { ENVIO_GOOGLE } from "@ciclo/core/aviso-google";

export function AvisoGoogle({ id }: { id?: string }) {
  const [quem] = ENVIO_GOOGLE.operadores!;
  return <p class="small sub en-google" id={id}>
    <b>O que vai ao Google:</b> {ENVIO_GOOGLE.pedido!.vai} <b>Em que país:</b> {quem.pais}. <b>Para quê:</b> {quem.para}.
  </p>;
}
