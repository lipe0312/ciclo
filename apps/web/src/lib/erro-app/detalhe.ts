/** "TypeError · evolucao-ab12.js:1:2345": só a classe e o 1º ponto do bundle (/assets/<nome>.js); qualquer outro nome de arquivo vira
 *  "?". Nunca a mensagem da exceção (pode citar medida, nome ou texto da pessoa). Fica na tela e no aparelho: não vai no relato. */
export function detalheDoErro(e: unknown): string {
  const nome = e instanceof Error && /^[A-Za-z]{3,30}$/.test(e.name) ? e.name : "Erro";
  const pilha = e instanceof Error && typeof e.stack === "string" ? e.stack : "";
  const ponto = /\/assets\/([\w-]{1,80}\.js):(\d{1,6}):(\d{1,6})/.exec(pilha);
  return `${nome} · ${ponto ? `${ponto[1]}:${ponto[2]}:${ponto[3]}` : "?"}`;
}
