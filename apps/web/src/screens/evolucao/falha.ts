// #506 Por que a Evolução não carregou. Pedido sem resposta ou recusado (rede, 4xx, 5xx) é "conexão": o app já tem a frase pronta.
// Qualquer outra exceção é erro do app (conta, dado fora do formato, tela) e não pode se passar por "Sem conexão": mostra só a classe
// do erro e o ponto no código (arquivo:linha:coluna do bundle), nunca a mensagem da exceção (pode citar medida, nome ou texto da pessoa).
import { textoDoErro } from "../../lib/aviso/texto.ts";

/** Foi o pedido que falhou? (sem rede, ou o servidor respondeu com erro). */
export const ehFalhaDeConexao = (e: unknown): boolean => textoDoErro(e, "") !== "";

/** "TypeError · evolucao-ab12.js:1:2345": só a classe e o 1º ponto do bundle (/assets/<nome>.js); qualquer outro nome de arquivo vira "?". */
export function detalheDoErro(e: unknown): string {
  const nome = e instanceof Error && /^[A-Za-z]{3,30}$/.test(e.name) ? e.name : "Erro";
  const pilha = e instanceof Error && typeof e.stack === "string" ? e.stack : "";
  const ponto = /\/assets\/([\w-]{1,80}\.js):(\d{1,6}):(\d{1,6})/.exec(pilha);
  return `${nome} · ${ponto ? `${ponto[1]}:${ponto[2]}:${ponto[3]}` : "?"}`;
}
