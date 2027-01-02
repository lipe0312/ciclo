// #642 O aviso que fica junto de todo botão que abre o Google: o que vai, em que país, para quê e como parar, antes do toque. Está no pacote
// inicial (tela de entrar), por isso só lê o item (@ciclo/core/aviso-google); o aceite de criar e conectar é o aceite-google.tsx.
import { ENVIO_GOOGLE } from "@ciclo/core/aviso-google";

/** Até 5 linhas em 390 px, também dentro da folha de Segurança. */
export function AvisoGoogle({ id }: { id?: string }) {
  const [quem] = ENVIO_GOOGLE.operadores!;
  return <p class="small sub en-google" id={id}>
    <b>Para entrar, vai ao Google</b> ({quem.pais}): {ENVIO_GOOGLE.pedido!.vai}
  </p>;
}
