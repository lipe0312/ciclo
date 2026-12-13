// Esporos vivos da marca (D-01 §6): três discos que respiram em 3,2 s, atrasados 0,4 s entre si, com a hifa ligando os três.
// Soltos, sem fundo colorido (D-02 §2.8 vence a D-01). Param no Econômico e com "reduzir movimento" (CSS, aparencia.css).
import "./aparencia.css";

export const Esporos = ({ px = 38, cls = "" }: { px?: number; cls?: string }) =>
  <svg class={cls} width={px} height={px} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <path class="tm-hifa" d="M50 30 L28 68 L72 68 Z" />
    <circle class="tm-e e1" cx="50" cy="30" r="15" /><circle class="tm-e e2" cx="28" cy="68" r="13" /><circle class="tm-e e3" cx="72" cy="68" r="13" />
  </svg>;
