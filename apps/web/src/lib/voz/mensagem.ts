// #358 Mensagens do microfone: as do core + a cota global (429 cota_global na transcrição do servidor: limite do dia ou falta de espaço no R2).
import { diaUtc, voiceHelp } from "@ciclo/core";

export const MSG_VOZ_COTA = "O servidor chegou perto do limite grátis (do dia ou de espaço) e a transcrição por ele está indisponível por enquanto. Vou usar o reconhecimento do navegador ou o microfone do teclado.";
export const mensagemVoz = (codigo: string): string => (codigo === "cota_global" ? MSG_VOZ_COTA : voiceHelp(codigo));
/** O servidor não atende agora (desligado, falhou ou sem cota): a próxima gravação usa o navegador. */
export const usaNavegadorDepois = (codigo: string): boolean => codigo === "sem_servidor" || codigo === "falha_modelo" || codigo === "cota_global";

/** Memória "o servidor falhou": vale só no dia UTC em que falhou (a cota renova ao virar o dia); no dia seguinte volta ao servidor. */
export function memoriaDoServidor() {
  let dia: string | null = null;
  return {
    falhou: (agora = Date.now()) => dia === diaUtc(agora),
    marcar: (agora = Date.now()) => { dia = diaUtc(agora); },
  };
}
/** O corpo do catch da transcrição: marca a falha (se for do servidor) e devolve a mensagem para a tela. */
export function aoFalharTranscricao(codigo: string, mem: ReturnType<typeof memoriaDoServidor>, agora = Date.now()): string {
  if (usaNavegadorDepois(codigo)) mem.marcar(agora);
  return mensagemVoz(codigo) + (mem.falhou(agora) && codigo !== "cota_global" ? " Na próxima vez uso o reconhecimento do navegador." : "");
}
