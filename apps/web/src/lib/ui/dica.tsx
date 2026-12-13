// Dica: ícone + texto com alinhamento fixo (D-01 §3.4g B). Estado sempre por ícone + palavra, nunca só pela cor.
import type { ComponentChildren } from "preact";
import { Lucide, type NomeLucide } from "./lucide/index.tsx";
import "./dica.css";

export type EstadoDica = "feito" | "atencao" | "falta";
export const ICONE_DICA: Record<EstadoDica, NomeLucide> = { feito: "circle-check", atencao: "circle-alert", falta: "circle-dashed" };

/** `linha` = opção C (alerta em linha): só para erro ou offline. `alerta` põe role="alert". */
export const Dica = ({ estado, children, linha, alerta, cls = "", id }: { estado: EstadoDica; children?: ComponentChildren; linha?: boolean; alerta?: boolean; cls?: string; id?: string }) =>
  <div class={`dica dica-${estado}${linha ? " dica-linha" : ""} ${cls}`.trim()} role={alerta ? "alert" : undefined} id={id}>
    <Lucide nome={ICONE_DICA[estado]} /><span>{children}</span>
  </div>;
