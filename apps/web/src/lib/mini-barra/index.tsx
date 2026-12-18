// Gancho de mini-barra global: telas registram um provedor; o shell mostra o primeiro que devolver algo
// (ex.: treino em andamento quando você está em outra tela). Fica acima da barra inferior.
// #522 Reserva espaço no fim do conteúdo e some enquanto uma folha ou um campo de texto está aberto (mini-barra.css).
import type { VNode } from "preact";
import "./mini-barra.css";

// campo de texto em foco (editor do cartão, busca, composer): a mini-barra sai da frente (classe no <html>, sem depender do foco da janela)
const CAMPO = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]),textarea,select,[contenteditable="true"]';
export const campoEmFoco = () => {
  const h = document.documentElement;
  h.classList.toggle("campo-on", !!document.activeElement?.matches?.(CAMPO));
  // escondida (folha aberta ou campo em foco) também sai da ordem de foco e do leitor de tela
  const mb = document.querySelector<HTMLElement>(".app>.minibar");
  if (mb) mb.inert = h.classList.contains("campo-on") || h.classList.contains("folha-on");
};
addEventListener("focusin", campoEmFoco); addEventListener("focusout", () => { setTimeout(campoEmFoco, 0); });

type Provider = (screen: string) => VNode | null;
const providers = new Map<string, Provider>();
export function registerMiniBar(id: string, p: Provider) { providers.set(id, p); }
export function MiniBarra({ screen }: { screen: string }) {
  for (const p of providers.values()) { const v = p(screen); if (v) return <div class="minibar">{v}</div>; }
  return null;
}
