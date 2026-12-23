// #626 A marca "sair pendente" no aparelho, sem nada da pessoa. Fica no pacote inicial (mínimo); quem refaz o logout
// (./concluir.ts) e a tela (./tela.tsx) baixam à parte.
import { lsGet } from "../util.ts";

export const CHAVE_SAINDO = "ciclo:v1:saindo";
export const saidaPendente = () => lsGet<unknown>(CHAVE_SAINDO, null);
