// #417 Dica 9 · Doherty: helper de teste com dois tempos (D-02 §13). Do clique ao requestAnimationFrame seguinte (primeiro retorno,
// < 100 ms) e do clique até o resultado estar no DOM (MutationObserver, < 400 ms). Passar no primeiro não prova o segundo.
// Autocontido de propósito (sem import nem variável de fora): o e2e manda `String(medeToque)` para a página e chama lá.

/** `acao` faz o toque; `pronto` diz se o resultado já está no DOM (seletor CSS ou função). Sem resultado até `limite`, volta Infinity. */
export function medeToque(acao: () => void, pronto: string | (() => boolean), limite = 3000): Promise<{ primeiro: number; resultado: number }> {
  const ok = typeof pronto === "string" ? () => !!document.querySelector(pronto) : pronto;
  return new Promise((fim) => {
    let primeiro = Infinity, resultado = Infinity, feito = false;
    const t0 = performance.now();
    const acabar = () => { if (feito || primeiro === Infinity || resultado === Infinity) return; feito = true; obs.disconnect(); fim({ primeiro, resultado }); };
    const olhar = () => { if (resultado === Infinity && ok()) { resultado = performance.now() - t0; acabar(); } };
    const obs = new MutationObserver(olhar);
    obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    requestAnimationFrame(() => { primeiro = performance.now() - t0; acabar(); });
    acao();
    olhar();
    setTimeout(() => { if (!feito) { feito = true; obs.disconnect(); fim({ primeiro, resultado }); } }, limite);
  });
}
