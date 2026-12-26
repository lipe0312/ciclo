// #649 Medidas de desempenho em tempo de CPU do processo, não no relógio: com a máquina carregada o relógio conta a espera na fila e
// reprovava código certo (razão 8 a 10 em código linear). Apoio dos testes, não é teste.

/** Milissegundos de CPU gastos por `f`. */
export function cpuMs(f: () => unknown): number {
  const t = process.cpuUsage(); f(); const u = process.cpuUsage(t);
  return (u.user + u.system) / 1000;
}

/** O menor de `vezes` medidas, depois de 2 passadas de aquecimento. */
export function melhorCpu(f: () => unknown, vezes = 5): number {
  f(); f();
  let m = Infinity;
  for (let i = 0; i < vezes; i++) m = Math.min(m, cpuMs(f));
  return m;
}

/** Razão grande/pequena pelo menor de cada tamanho, em rodadas intercaladas com a ordem alternada (um pico não pega só um lado).
 *  4x o tamanho: linear ≈ 4, quadrático ≈ 16. */
export function razaoCpu(peq: () => unknown, gra: () => unknown, rodadas = 9): number {
  peq(); gra();
  let a = Infinity, b = Infinity;
  for (let i = 0; i < rodadas; i++) {
    if (i % 2 === 0) { a = Math.min(a, cpuMs(peq)); b = Math.min(b, cpuMs(gra)); }
    else { b = Math.min(b, cpuMs(gra)); a = Math.min(a, cpuMs(peq)); }
  }
  return b / a;
}
