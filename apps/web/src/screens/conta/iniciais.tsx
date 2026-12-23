// Avatar de iniciais. Sozinho porque o menu do topo (avatar.tsx) vem no pacote inicial e o resto da Conta não (#64).
import * as C from "@ciclo/core";

export function Avatar({ nome, sobrenome, grande }: { nome: string | null | undefined; sobrenome?: string | null; grande?: boolean }) {
  return <span class={`avatar${grande ? " lg" : ""}`} aria-hidden="true">{C.iniciais(nome, sobrenome)}</span>;
}
