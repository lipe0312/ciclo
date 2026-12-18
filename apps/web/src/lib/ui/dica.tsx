// Dica: ícone + texto com alinhamento fixo (D-01 §3.4g B). Estado sempre por ícone + palavra, nunca só pela cor.
import type { ComponentChildren } from "preact";
import { Lucide, type NomeLucide } from "./lucide/index.tsx";
import "./dica.css";

export type EstadoDica = "feito" | "atencao" | "falta" | "info";
/** #524 o "info" não usa mais o ⓘ como coringa (dava cara de aviso onde o preview não tem ícone): só o texto, em --sub. */
export const ICONE_DICA: Record<EstadoDica, NomeLucide | null> = { feito: "circle-check", atencao: "circle-alert", falta: "circle-dashed", info: null };

/** `as="span"` para uso em linha (dentro de <p> ou <span>); `texto` = frase longa (13 px, peso 400); `role` opcional (status, alert, note). */
export const Dica = ({ estado, children, as = "div", role, texto, cls = "", id }: { estado: EstadoDica; children?: ComponentChildren; as?: "div" | "span"; role?: "status" | "alert" | "note"; texto?: boolean; cls?: string; id?: string }) => {
  const Tag = as;
  const ic = ICONE_DICA[estado];
  return <Tag class={`dica dica-${estado}${as === "span" ? " dica-em-linha" : ""}${texto ? " dica-texto" : ""} ${cls}`.trim()} role={role} id={id}>
    {ic && <Lucide nome={ic} />}<span>{children}</span>
  </Tag>;
};
