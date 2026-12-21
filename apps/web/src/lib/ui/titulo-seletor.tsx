// #557 (D-17) Título que vira seletor: no lugar da fileira de abas do topo, o título da tela é um botão ("Treino Hoje ⌄") que abre
// o menu das vistas (lib/ui/menu.tsx, o menu que nasce do botão) com a atual marcada. Escolher fecha o menu, devolve o foco ao título e
// troca de vista (quem chama decide como: link, replace ou estado). Padrão menu-button da WAI-ARIA: aria-haspopup, aria-expanded, setas,
// Esc e Tab já vêm do Menu. Alvo ≥ 44 px. O título é texto normal (nunca `.pri`); com reduzir movimento o chevron não gira.
// Importe direto deste arquivo (fora do JS inicial, como menu.tsx).
import { Menu } from "./menu.tsx";
import { Lucide } from "./lucide/index.tsx";
import "./titulo-seletor.css";

export interface VistaTitulo { id: string; rotulo: string }

/** `titulo`: o nome da tela; `atual`: o id da vista aberta (o rótulo dela aparece ao lado, em cinza); `como="h1"`: o título é o cabeçalho da página. */
export function TituloSeletor({ titulo, rotulo, vistas, atual, onEscolher, como = "div", cls = "" }: {
  titulo: string; rotulo: string; vistas: VistaTitulo[]; atual: string; onEscolher: (id: string) => void; como?: "h1" | "div"; cls?: string;
}) {
  const vista = vistas.find((v) => v.id === atual)?.rotulo ?? "";
  const Tag = como;
  return <Tag class={`tit-sel ${cls}`}>
    <Menu rotulo={rotulo} itens={vistas.map((v) => ({ id: v.id, rotulo: v.rotulo, marcado: v.id === atual, onEscolher: () => { if (v.id !== atual) onEscolher(v.id); } }))}
      gatilho={(p) => <button type="button" class="tit-sel-bt" {...p}>
        <span class="tit-sel-t">{titulo}</span>{" "}{vista && <span class="tit-sel-v">{vista}</span>}<Lucide nome="chevron-down" tam={22} cls="tit-sel-chv" /></button>} />
  </Tag>;
}
