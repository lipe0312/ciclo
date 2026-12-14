// #504 Conexão: a pílula de status e a faixa "Sem conexão" viraram uma peça só, leve, no lugar da faixa. Só aparece quando há o que dizer:
// sem rede (ou com alterações na fila), "De volta online" por 3 s quando o sinal volta, e "Demonstração" no ?demo. Sem vidro, brilho nem emoji.
import { useEffect, useRef, useState } from "preact/hooks";
import { SERVER, queue } from "../api/index.ts";

/** Texto da peça (puro): null = nada a dizer. */
export const textoConexao = (servidor: boolean, online: boolean, fila: number, voltou: boolean): [string, string] | null =>
  !servidor ? ["demo", "Demonstração"] : !online || fila ? ["fora", `Sem conexão · salvando no aparelho${fila ? ` · ${fila} na fila` : ""}`] : voltou ? ["ok", "De volta online"] : null;

export function Conexao() {
  const [, setT] = useState(0), [voltou, setVoltou] = useState(false);
  const fora = !!SERVER && (!navigator.onLine || queue.length > 0), antes = useRef(fora);
  useEffect(() => { const f = () => setT((x) => x + 1); addEventListener("online", f); addEventListener("offline", f); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  useEffect(() => { const era = antes.current; antes.current = fora; if (!era || fora) return; setVoltou(true); const t = setTimeout(() => setVoltou(false), 3000); return () => clearTimeout(t); }, [fora]);
  const c = textoConexao(!!SERVER, navigator.onLine, queue.length, voltou && !fora);
  if (!c) return null;
  const [curto, ...resto] = c[1].split(" · "); // no celular fica a 1ª parte à vista; o resto continua para o leitor de tela
  return <p class={`conexao ${c[0]}`} role="status"><i aria-hidden="true" /><span class="cx-t">{curto}{resto.length > 0 && <span class="cx-mais"> · {resto.join(" · ")}</span>}</span></p>;
}
