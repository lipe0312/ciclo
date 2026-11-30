// #173 Mostra um componente que vem de `import()` (fora do JS inicial, teto de 130 KB) e um "Abrindo…" enquanto o trecho chega.
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";

export function Tarde<P extends object>({ carregar, ...props }: { carregar: () => Promise<ComponentType<P>> } & P) {
  const [C, setC] = useState<null | ComponentType<P>>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => { carregar().then((f) => setC(() => f), () => setFalhou(true)); }, []);
  if (falhou) return <div class="entrar"><p class="sub" role="alert">Não deu para abrir esta tela. Confira a internet e recarregue a página.</p></div>;
  return C ? <C {...(props as unknown as P)} /> : <div class="entrar" aria-busy="true"><p class="sub">Abrindo…</p></div>;
}
