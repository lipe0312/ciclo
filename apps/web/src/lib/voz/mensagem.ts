// #358 Mensagens do microfone: as do core + a cota global do dia (429 cota_global na transcrição do servidor).
import { voiceHelp } from "@ciclo/core";

export const MSG_VOZ_COTA = "O app chegou perto do limite grátis de hoje: a transcrição no servidor volta amanhã. Vou usar o reconhecimento do navegador ou o microfone do teclado.";
export const mensagemVoz = (codigo: string): string => (codigo === "cota_global" ? MSG_VOZ_COTA : voiceHelp(codigo));
/** O servidor não atende agora (desligado, falhou ou sem cota do dia): a próxima gravação usa o navegador. */
export const usaNavegadorDepois = (codigo: string): boolean => codigo === "sem_servidor" || codigo === "falha_modelo" || codigo === "cota_global";
