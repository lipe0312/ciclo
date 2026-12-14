// Faixa de aviso no topo (não é modal; vidro, #452). Qualquer tela chama showFaixa/hideFaixa (via lib/aviso); o shell desenha.
import { Icon } from "../ui/index.tsx";
import { Botao, BotaoIcone } from "../ui/botao.tsx";

export type Tom = "info" | "warn" | "bad";
export interface Aviso { id: string; text: string; tone: Tom; action?: { label: string; href?: string; onClick?: () => void }; closable?: boolean }
let avisos: Aviso[] = [];
let rerender: () => void = () => {};
export const setFaixaRerender = (f: () => void) => { rerender = f; };
export function showFaixa(a: Aviso) { avisos = avisos.filter((x) => x.id !== a.id).concat(a); rerender(); }
export function hideFaixa(id: string) { if (avisos.some((x) => x.id === id)) { avisos = avisos.filter((x) => x.id !== id); rerender(); } }

export function Faixa() {
  if (!avisos.length) return null;
  return <div class="faixas">{avisos.map((a) => <div key={a.id} class={`faixa vidro ${a.tone}`} role={a.tone === "bad" ? "alert" : "status"}>
    <Icon id={a.tone === "info" ? "info" : "warn"} /><span class="small" style="flex:1">{a.text}</span>
    {a.action && (a.action.href ? <Botao href={a.action.href}>{a.action.label}</Botao> : <Botao onClick={a.action.onClick}>{a.action.label}</Botao>)}
    {a.closable !== false && <BotaoIcone rotulo="Fechar aviso" icone="x" onClick={() => hideFaixa(a.id)} />}
  </div>)}</div>;
}
