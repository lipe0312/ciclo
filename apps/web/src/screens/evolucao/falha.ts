// #506 Por que a Evolução não carregou. Pedido sem resposta ou recusado (rede, 4xx, 5xx) é "conexão": o app já tem a frase pronta.
// Qualquer outra exceção é erro do app (conta, dado fora do formato, tela) e não pode se passar por "Sem conexão": mostra só a classe
// do erro e o ponto no código (arquivo:linha:coluna do bundle), nunca a mensagem da exceção (pode citar medida, nome ou texto da pessoa).
import { textoDoErro } from "../../lib/aviso/texto.ts";

/** Foi o pedido que falhou? (sem rede, ou o servidor respondeu com erro). */
export const ehFalhaDeConexao = (e: unknown): boolean => textoDoErro(e, "") !== "";

export { detalheDoErro } from "../../lib/erro-app/detalhe.ts"; // #744 a mesma linha em toda tela
