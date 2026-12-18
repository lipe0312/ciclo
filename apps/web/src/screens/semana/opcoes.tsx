// #526 Folhas da Semana no desenho do preview d01: rádios com divisória e UM botão .pri embaixo (nada de caixas com ação em texto).
// `Opcoes` é a lista de rádios; `Recolhe` é a seção que abre (o "resto" da Semana vai para baixo, resumido, e nada some).
import type { ComponentChildren } from "preact";
import { Icon } from "../../lib/ui/index.tsx";
import "./semana.css";

export interface Opcao { id: string; titulo: ComponentChildren; sub?: ComponentChildren; desligada?: boolean }

/** Lista de rádios (um por linha, alvo ≥ 48 px). `nome` agrupa os rádios; `legenda` é o nome do grupo para o leitor de tela. */
export function Opcoes({ nome, legenda, itens, valor, onPick, travado }: {
  nome: string; legenda: string; itens: Opcao[]; valor: string | null; onPick: (id: string) => void; travado?: boolean;
}) {
  return <fieldset class="sem-radios" disabled={travado}><legend class="sr">{legenda}</legend>
    {itens.map((o) => <label key={o.id} class="sem-radio">
      <input type="radio" name={nome} value={o.id} checked={valor === o.id} disabled={o.desligada} onChange={() => onPick(o.id)} />
      <span class="sem-radio-t"><b>{o.titulo}</b>{o.sub != null && <small class="sub">{o.sub}</small>}</span>
    </label>)}
  </fieldset>;
}

/** Seção que abre e fecha (<details>): o título e um resumo curto ficam à vista; o conteúdo continua no DOM. */
export function Recolhe({ id, titulo, resumo, aberta, cls, children }: {
  id: string; titulo: string; resumo?: ComponentChildren; aberta?: boolean; cls?: string; children: ComponentChildren;
}) {
  return <details class={`cartao sem-recolhe${cls ? ` ${cls}` : ""}`} id={id} open={aberta}>
    <summary><span class="sem-rec-t"><b>{titulo}</b>{resumo != null && <small class="sub">{resumo}</small>}</span><Icon id="arrow" cls="sem-rec-chv" /></summary>
    <div class="sem-rec-c">{children}</div>
  </details>;
}
