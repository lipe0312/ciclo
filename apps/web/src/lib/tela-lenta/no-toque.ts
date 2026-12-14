// #504 Módulo que baixa à parte e abre no toque (folhas do Treino, menu do avatar). `f(usar)` baixa e usa; sem sinal, um toast curto
// com "Tentar de novo" (nunca um toque mudo). `f.preload()` baixa no ócio para o service worker guardar antes de o sinal cair.
import { toast } from "../aviso/toast.tsx";

export type NoToque<M> = ((usar: (m: M) => void) => void) & { preload: () => Promise<unknown> };
export function baixarNoToque<M>(carregar: () => Promise<M>): NoToque<M> {
  const f = ((usar: (m: M) => void) => {
    carregar().then(usar, () => toast("Sem conexão para abrir agora.", { tom: "erro", acao: { rotulo: "Tentar de novo", fn: () => f(usar) } }));
  }) as NoToque<M>;
  f.preload = carregar;
  return f;
}
