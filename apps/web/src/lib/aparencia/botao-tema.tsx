// #504 Botão de tema da casca: lua no escuro, sol no claro, dentro do BotaoIcone redondo. Fica no JS inicial e é mínimo: o seletor
// completo (./index.ts) baixa só no toque. A troca usa o mesmo crossfade de sempre (escolher sem origem, #417); o ícone gira junto
// (CSS em lib/ui/ui.css, parado com "reduzir movimento").
import { S } from "../store/index.ts";
import { BotaoIcone } from "../ui/botao.tsx";

/** Alterna claro/escuro na hora e grava a escolha na conta pelo mesmo caminho do seletor. */
export function alternarTema() {
  const claro = document.documentElement.dataset.modo === "claro";
  void import("./index.ts").then((m) => { const modo = claro ? "escuro" : "claro"; m.escolher({ modo }); if (S.account) return m.gravar({ modo }); }).catch(() => {}); // sem conta carregada (entrar, convite) só vale no aparelho: nada de erro à toa
}

/** Lua (escuro) e sol (claro), os dois do Lucide; o CSS mostra um e gira o outro para fora (lib/ui/ui.css). */
export const IconeTema = () =>
  <svg class="ic-tema" viewBox="0 0 24 24" aria-hidden="true">
    <g class="lua"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></g>
    <g class="sol"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4" /></g>
  </svg>;

export const BotaoTema = () => <BotaoIcone rotulo="Alternar tema claro ou escuro" cls="botao-tema" onClick={alternarTema}><IconeTema /></BotaoIcone>;
