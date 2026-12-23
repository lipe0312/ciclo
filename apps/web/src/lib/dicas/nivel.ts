// #643 O nível de movimento, sozinho: é o que o pacote inicial usa das dicas (o menu). As animações (./index.ts) baixam com as telas.
// O CSS das dicas continua no CSS que abre com o app.
import type { Movimento } from "@ciclo/core";
import "./dicas.css";

/** O nível de movimento agora: Econômico pelo data-graf do <html>, reduzir pelo sistema. */
export const movimento = (): Movimento => ({ nivel: document.documentElement.getAttribute("data-graf") === "eco" ? "eco" : "alto", reduzir: matchMedia("(prefers-reduced-motion: reduce)").matches });
