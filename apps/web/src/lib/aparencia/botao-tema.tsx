// #504 Botão de tema da casca: céu com sol e lua (sol em cima no claro, lua no escuro). Fica no JS inicial e é mínimo: o seletor
// completo (./index.ts) baixa só no toque. A troca usa o mesmo crossfade de sempre (escolher sem origem, #417); a órbita do ícone gira
// meia volta junto (CSS em lib/ui/ui.css, parada com "reduzir movimento").
import { S } from "../store/index.ts";
import { BotaoIcone } from "../ui/botao.tsx";

/** Alterna claro/escuro na hora e grava a escolha na conta pelo mesmo caminho do seletor. */
export function alternarTema() {
  const claro = document.documentElement.dataset.modo === "claro";
  void import("./index.ts").then((m) => { const modo = claro ? "escuro" : "claro"; m.escolher({ modo }); if (S.account) return m.gravar({ modo }); }).catch(() => {}); // sem conta carregada (entrar, convite) só vale no aparelho: nada de erro à toa
}

/** Céu: horizonte embaixo; sol e lua em lados opostos de uma órbita com centro no horizonte (o que fica abaixo sai do desenho). A lua é
 *  desenhada de cabeça para baixo porque chega ao topo depois de meia volta. Raios = um círculo tracejado. Estrelas só no escuro. */
export const IconeTema = () =>
  <svg class="ic-tema" viewBox="0 0 24 24" aria-hidden="true">
    <path class="estrelas" d="M4.5 6h0M19.5 4.5h0M18.5 14h0" />
    <g class="orbita"><circle class="sol" cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="6" pathLength={16} stroke-dasharray="1 1" />
      <path class="lua" transform="rotate(180 12 22)translate(6 6)scale(.5)" d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></g>
    <path d="M2 22h20" />
  </svg>;

export const BotaoTema = () => <BotaoIcone rotulo="Alternar tema claro ou escuro" cls="botao-tema" onClick={alternarTema}><IconeTema /></BotaoIcone>;
