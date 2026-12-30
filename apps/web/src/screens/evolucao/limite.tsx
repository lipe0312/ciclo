// #506 Limite de erro da Evolução: o mesmo de toda tela (#744, lib/erro-app/limite.tsx), com a frase dela.
import type { ComponentChildren } from "preact";
import { LimiteTela } from "../../lib/erro-app/limite.tsx";

export const LimiteErro = ({ children }: { children?: ComponentChildren }) =>
  <LimiteTela frase="Não consegui montar a Evolução. O que já foi enviado continua guardado.">{children}</LimiteTela>;
