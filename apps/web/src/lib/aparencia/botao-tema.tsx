// #504 Botão de tema da casca: céu com o sol (claro) ou a lua (escuro) sobre o horizonte, dentro do BotaoIcone redondo. Fica no JS inicial e é mínimo: o seletor
// completo (./index.ts) baixa só no toque. A troca usa o mesmo crossfade de sempre (escolher sem origem, #417); o ícone gira junto
// (CSS em lib/ui/ui.css, parado com "reduzir movimento").
import { S } from "../store/index.ts";
import { BotaoIcone } from "../ui/botao.tsx";

/** Alterna claro/escuro na hora e grava a escolha na conta pelo mesmo caminho do seletor. */
export function alternarTema() {
  const claro = document.documentElement.dataset.modo === "claro";
  void import("./index.ts").then((m) => { const modo = claro ? "escuro" : "claro"; m.escolher({ modo }); if (S.account) return m.gravar({ modo }); }).catch(() => {}); // sem conta carregada (entrar, convite) só vale no aparelho: nada de erro à toa
}

/** Céu da Myko: um arco de horizonte e, sobre ele, o sol (claro) ou a lua (escuro). Na troca, o astro desce por um lado do arco e o
 *  outro sobe pelo outro (CSS em lib/ui/ui.css; o que passa do horizonte é cortado). Traço 1,8 como o Lucide, legível em 22 px. */
export const IconeTema = () =>
  <svg class="ic-tema" viewBox="0 0 24 24" aria-hidden="true">
    <defs><clipPath id="ic-tema-ceu"><path d="M0 0H24V19.6Q12 15.4 0 19.6Z" /></clipPath></defs>
    <g clip-path="url(#ic-tema-ceu)">
      <g class="sol"><circle cx="12" cy="10" r="3.2" /><path d="M16.6 10H18.1M15.3 13.3l1 1M12 14.6v1.5M8.7 13.3l-1 1M7.4 10H5.9M8.7 6.7l-1-1M12 5.4V3.9M15.3 6.7l1-1" /></g>
      <g class="lua"><path vector-effect="non-scaling-stroke" transform="translate(12 10.5)scale(.7)translate(-12 -12)" d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></g>
    </g>
    <path d="M3 20.5Q12 16.3 21 20.5" />
  </svg>;

export const BotaoTema = () => <BotaoIcone rotulo="Alternar tema claro ou escuro" cls="botao-tema" onClick={alternarTema}><IconeTema /></BotaoIcone>;
