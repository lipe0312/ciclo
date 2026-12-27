// #744 Captura global de erro (ADR-0027): no JS inicial vão só os ouvintes; filtrar e mandar baixa à parte, no 1º erro.
// A origem dos eventos é um parâmetro: a casca nativa troca ou soma a dela sem mexer no resto.
// a tela de fato desenhada (o App avisa a cada desenho), não o que está no endereço; antes do 1º desenho não há tela
let desenhada = "outro";
export const marcarTela = (tela: string | null) => { desenhada = tela ?? "outro"; };
export const telaDesenhada = () => desenhada;

export function relatarErro(e: unknown) {
  if (navigator.onLine === false) return; // sem rede não há o que mandar (nem o que baixar)
  const tela = desenhada, hash = location.hash; // as da hora do erro, não as de quando o pedaço terminar de baixar
  void import("./relato.ts").then((m) => m.relatar(e, tela, hash), () => {}); // nunca vira erro novo (sem laço)
}

export function iniciarCaptura(alvo: Pick<EventTarget, "addEventListener"> = window) {
  alvo.addEventListener("error", (ev) => {
    const { error, filename } = ev as ErrorEvent;
    // sem exceção (recurso que não carregou, "Script error." de outra origem) ou script de fora do app (extensão): não é defeito nosso
    if (error && !(filename && !filename.startsWith(location.origin))) relatarErro(error);
  });
  alvo.addEventListener("unhandledrejection", (ev) => relatarErro((ev as PromiseRejectionEvent).reason));
}
