// #406 Sugestões acima do composer: até 3 chips no vocabulário Badge/Toggle, nas cores do tema (sem vidro, sem brilho,
// sem faísca). O 1º é o destaque suave; os outros, neutros. Nunca rolagem lateral: o chip encolhe o texto (reticências)
// ou cai para a linha de baixo. O texto é dado: sempre por JSX (escapado).
import { limitarSugestoes } from "./regras.ts";
import "./conversa.css";

export function Sugestoes({ itens, onEscolher, rotulo = "Sugestões" }: { itens: readonly string[]; onEscolher: (texto: string) => void; rotulo?: string }) {
  const lista = limitarSugestoes(itens);
  if (!lista.length) return null;
  return <div class="cv-sug" role="group" aria-label={rotulo}>
    {lista.map((t, i) => <button key={t} type="button" class={`cv-chip${i === 0 ? " destaque" : ""}`} onClick={() => onEscolher(t)}>{t}</button>)}
  </div>;
}
