// #739 Aviso discreto de que o que está na tela veio de um rascunho, com a saída para descartar; e o estado de formulário que o usa.
import { useEffect, useRef, useState } from "preact/hooks";
import { assinatura } from "@ciclo/core";
import { Dica } from "../ui/dica.tsx";
import { Botao } from "../ui/botao.tsx";
import { toast } from "../aviso/toast.tsx";
import { apagarRascunho, fotografar, gravarSeMexeu, lerRascunho } from "./rascunhos.ts";

/** Evento que avisa a tela (e a folha) para reler o aparelho: o limite de erro em volta dela a remonta. */
export const RASCUNHO_VOLTOU = "ciclo:rascunho-voltou";
/** O `limpar` de useRascunho serve ao envio e ao descarte: só durante o descarte o Desfazer pode trazer de volta. */
let descartando = false;
/** #757 "Descartar" com Desfazer (o toast de 5 s do app): descarta já e, se a pessoa voltar atrás, repõe e remonta. */
export function descartarComDesfazer(descartar: () => void) {
  const desfazer = fotografar();
  descartando = true;
  try { descartar(); } finally { descartando = false; }
  toast("Rascunho descartado", { tom: "info", acao: { rotulo: "Desfazer", fn: () => { if (desfazer()) dispatchEvent(new Event(RASCUNHO_VOLTOU)); } } });
}

const CAMPO = "textarea, input:not([type=hidden]):not([type=file])";
/** #757 O botão some junto com o aviso: o foco, que cairia no body, vai para o campo de onde o rascunho saiu (sem campo, para o Desfazer). */
function devolverFoco(botao: Element) {
  const acima: Element[] = [];
  for (let e = botao.parentNode as Element | null; e?.querySelector && e !== document.body; e = e.parentNode as Element | null) acima.push(e);
  const folha = botao.closest?.(".sheet");
  setTimeout(() => {
    const atual = document.activeElement;
    // em folha aberta o foco caiu no "fechar" (é o que a folha faz quando ele some): o campo vale mais; fechada, ela já devolveu o foco
    if (folha ? !folha.classList.contains("open") : atual && atual !== document.body && atual !== botao) return;
    const campo = acima.find((e) => e.isConnected && e.querySelector(CAMPO))?.querySelector<HTMLElement>(CAMPO);
    (campo ?? document.querySelector<HTMLElement>(".toast-acao"))?.focus();
  }, 100);
}

/** Só um por vez na área; `oQue` diz o que o "Descartar" joga fora. */
export function AvisoRascunho({ onDescartar, oQue = "rascunho" }: { onDescartar: () => void; oQue?: string }) {
  const [txt, setTxt] = useState("");
  useEffect(() => setTxt("Rascunho recuperado"), []); // o role=status já está na tela quando o texto chega: o leitor anuncia
  return <div class="row between wrapx rascunho-aviso">
    <Dica estado="info" texto role="status">{txt}</Dica>
    <Botao v="texto" onClick={(e) => { devolverFoco(e.currentTarget as Element); descartarComDesfazer(onDescartar); }}>Descartar {oQue}</Botao>
  </div>;
}

/** Estado de um formulário que sobrevive a recarregar e ao desmonte (sessão vencida). Só o que a pessoa mexe vai para o aparelho, e só
 *  volta enquanto `de` (o que está salvo por trás) for o mesmo. `semLocal` tira o que nunca vai para o aparelho (endereço e ponto);
 *  `i` é só a posição: guarda junto, mas não conta como coisa recuperada. `limpar`: enviado, cancelado ou descartado. */
export function useRascunho<T extends object>(id: string, base: T, de: unknown = base, semLocal: (v: T) => object = (v) => v) {
  const marca = useRef(assinatura(de)).current;
  const dito = (v: T) => assinatura({ ...semLocal(v), i: 0 });
  const [achado] = useState(() => {
    const g = lerRascunho<{ de: string; v: any }>(id);
    if (g?.de !== marca) return undefined;
    const b = base as any;
    return { ...b, ...g.v, ...(g.v.d ? { d: { ...b.d, ...g.v.d } } : {}) } as T;
  });
  const [v, setV] = useState<T>(achado ?? base), [recuperado, setRecuperado] = useState(() => !!achado && dito(achado) !== dito(base));
  const atual = useRef(v);
  const muda = (p: Partial<T>) => {
    atual.current = { ...atual.current, ...p }; setV(atual.current);
    gravarSeMexeu(id, { de: marca, v: semLocal(atual.current) }, dito(atual.current) === dito(base)); // só andar pelos passos não guarda
  };
  const limpar = () => { apagarRascunho(id, !descartando); atual.current = base; setV(base); setRecuperado(false); };
  return { v, atual, muda, recuperado, limpar };
}
