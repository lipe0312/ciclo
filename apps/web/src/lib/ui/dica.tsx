// Dica: ícone + texto com alinhamento fixo (D-01 §3.4g B). Estado sempre por ícone + palavra, nunca só pela cor.
import type { ComponentChildren } from "preact";
import { Lucide, type NomeLucide } from "./lucide/index.tsx";
import "./dica.css";

export type EstadoDica = "feito" | "atencao" | "falta" | "info";
export const ICONE_DICA: Record<EstadoDica, NomeLucide> = { feito: "circle-check", atencao: "circle-alert", falta: "circle-dashed", info: "info" };

/** `as="span"` para uso em linha (dentro de <p> ou <span>); `texto` = frase longa (13 px, peso 400); `role` opcional (status, alert, note). */
export const Dica = ({ estado, children, as = "div", role, texto, cls = "", id }: { estado: EstadoDica; children?: ComponentChildren; as?: "div" | "span"; role?: "status" | "alert" | "note"; texto?: boolean; cls?: string; id?: string }) => {
  const Tag = as;
  return <Tag class={`dica dica-${estado}${as === "span" ? " dica-em-linha" : ""}${texto ? " dica-texto" : ""} ${cls}`.trim()} role={role} id={id}>
    <Lucide nome={ICONE_DICA[estado]} /><span>{children}</span>
  </Tag>;
};
