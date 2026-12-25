// #649 Espera a CONDIÇÃO (a tela ou o banco chegar lá), não um tempo: com a máquina carregada o redesenho, o debounce e a ida ao Worker
// atrasam, e a espera fixa conferia cedo demais. Apoio dos testes, não é teste. O prazo é só o teto para não pendurar.
export async function ate<T>(cond: () => T, oQue: string, ms = 15_000): Promise<NonNullable<T>> {
  for (const fim = performance.now() + ms; ; await new Promise((r) => setTimeout(r, 5))) {
    const v = cond();
    if (v) return v as NonNullable<T>;
    if (performance.now() > fim) throw new Error(`não aconteceu em ${ms} ms: ${oQue}`);
  }
}

/** #649 Deixa o Preact e os temporizadores do app assentarem contando VOLTAS, não só tempo. O efeito do Preact são dois temporizadores
 *  encadeados (35 ms e depois 0): numa máquina carregada uma espera única vencia junto com o primeiro e a continuação corria antes do
 *  segundo. Cada volta só é criada depois da anterior disparar, então o que já venceu (e o que ele agendou) roda antes. */
export async function assentar(ms: number, voltas = 4) {
  for (let i = 0; i < voltas; i++) await new Promise((r) => setTimeout(r, ms / voltas));
}
