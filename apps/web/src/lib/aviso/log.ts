// #452 Log do app: `console` só existe aqui e só em desenvolvimento (npm run dev). Em produção nada vai para o console, e mesmo em dev
// só entram a etiqueta e o nome do erro: nunca a mensagem (pode citar texto da pessoa) nem o corpo da resposta.
export function logDev(etiqueta: string, e?: unknown) {
  if (import.meta.env?.DEV) console.error(etiqueta, e instanceof Error ? e.name : "erro");
}
