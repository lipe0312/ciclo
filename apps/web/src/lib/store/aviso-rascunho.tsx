// #739 Aviso discreto de que o que está na tela veio de um rascunho, com a saída para descartar; e o estado de formulário que o usa.
import { useRef, useState } from "preact/hooks";
import { assinatura } from "@ciclo/core";
import { Dica } from "../ui/dica.tsx";
import { Botao } from "../ui/botao.tsx";
import { apagarRascunho, gravarRascunho, lerRascunho } from "./rascunhos.ts";

export const AvisoRascunho = ({ onDescartar }: { onDescartar: () => void }) => <div class="row between rascunho-aviso">
  <Dica estado="info" texto role="status">Rascunho recuperado</Dica>
  <Botao v="texto" onClick={onDescartar} aria-label="Descartar o rascunho recuperado">Descartar</Botao>
</div>;

/** Estado de um formulário que sobrevive a recarregar e ao desmonte (sessão vencida). Só o que a pessoa mexe vai para o aparelho, e só
 *  volta enquanto `de` (o que está salvo por trás) for o mesmo. `limpar`: enviado, cancelado ou descartado. */
export function useRascunho<T extends object>(id: string, base: T, de: unknown = base) {
  const marca = useRef(assinatura(de)).current;
  const [achado] = useState(() => { const g = lerRascunho<{ de: string; v: T }>(id); return g?.de === marca ? g.v : undefined; });
  const [v, setV] = useState<T>(achado ?? base), [recuperado, setRecuperado] = useState(!!achado);
  const atual = useRef(v);
  const muda = (p: Partial<T>) => { atual.current = { ...atual.current, ...p }; setV(atual.current); gravarRascunho(id, { de: marca, v: atual.current }); };
  const limpar = () => { apagarRascunho(id); atual.current = base; setV(base); setRecuperado(false); };
  return { v, atual, muda, recuperado, limpar };
}
