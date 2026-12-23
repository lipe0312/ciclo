// #619 Conta marcada para ser apagada: faixa fixa no topo, com a data e o caminho do Desfazer (docs/18 §4.3). Baixa só quando um
// pedido volta 423 `conta_em_carencia` (quem chama é lib/ambiente.ts); a data e o estado vêm de GET /api/account, que a carência deixa passar.
import { textoDaFaixa, type EstadoPedido } from "@ciclo/core";
import { api } from "./api/index.ts";
import { hideFaixa, showFaixa } from "./faixa/index.tsx";

const ID = "carencia";
let lendo: Promise<void> | null = null;

export function avisarCarencia(): Promise<void> {
  return (lendo ??= api<{ carenciaAte?: number; carenciaEstado?: EstadoPedido }>("GET", "/api/account").then((c) => {
    if (c?.carenciaAte == null) return hideFaixa(ID);
    const estado = c.carenciaEstado ?? "em_carencia";
    showFaixa({ id: ID, tone: "bad", closable: false, text: textoDaFaixa(c.carenciaAte, estado, Date.now()),
      action: { label: estado === "em_carencia" ? "Desfazer" : "Ver pedido", href: "#conta/dados/pedidos" } });
  }, () => {}).finally(() => { lendo = null; }));
}
export const tirarAvisoCarencia = () => hideFaixa(ID);
