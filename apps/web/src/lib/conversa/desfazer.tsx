// #406 "Desfazer" por 5 s (decisao-comida §2.6 A, componentes §13 dica 9): a ação já aconteceu na tela (otimista); o toast diz
// o que houve (ícone + palavra) com o botão de 44 px para voltar atrás. Montado uma vez no app, lê a fila global.
// O casco fica no pacote inicial (orçamento de JS): a vista e a fila só baixam com o primeiro Desfazer do Chat (evento abaixo).
import { useEffect, useState } from "preact/hooks";
import type { ComponentType } from "preact";

export const EVENTO_DESFAZER = "ciclo-desfazer";

export function ToastDesfazer() {
  const [V, setV] = useState<ComponentType | null>(null);
  useEffect(() => {
    const f = () => { void import("./vista-desfazer.tsx").then((m) => setV(() => m.VistaDesfazer)); };
    addEventListener(EVENTO_DESFAZER, f);
    return () => removeEventListener(EVENTO_DESFAZER, f);
  }, []);
  return V ? <V /> : null;
}
