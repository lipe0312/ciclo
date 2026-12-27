// #626 A marca "sair pendente" no aparelho, sem nada da pessoa. Fica no pacote inicial (mínimo); quem refaz o logout
// (./concluir.ts) e a tela (./tela.tsx) baixam à parte.
import { lsGet } from "../util.ts";

export const CHAVE_SAINDO = "ciclo:v1:saindo";
/** Reserva para o aparelho que recusa o localStorage: cookie próprio (`__Host-`: só este site, Secure e Path=/), sem nada da pessoa. */
export const COOKIE_SAINDO = "__Host-saindo=1";
/** Hora da última saída: a aba aberta antes dela não pode seguir mostrando a conta, mesmo com a marca já apagada. */
export const CHAVE_SAIU = "ciclo:v1:saiu";
/** #740 Foto da última saída, para comparar com `saiuDesde`: o que começou antes de a pessoa sair não grava mais nada aqui. */
export const marcaDaSaida = () => lsGet<unknown>(CHAVE_SAIU, null);
export const saiuDesde = (marca: unknown) => !!saidaPendente() || marcaDaSaida() !== marca;
export const saidaPendente = () => lsGet<unknown>(CHAVE_SAINDO, null) || document.cookie.split("; ").includes(COOKIE_SAINDO);
