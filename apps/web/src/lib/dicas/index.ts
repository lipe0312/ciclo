// #417 As 10 dicas de UI/UX (D-02 §13) e os princípios de motion (docs/design/principios-ui.md M1–M13) como peças prontas: as telas
// só chamam. Valores e regras no core (dicas.ts); os tokens ficam em app.css (bloco #417) para valer no primeiro quadro. Fora do pacote
// inicial: as telas que usam já são rotas lazy. Só transform/scale/translate, opacity e clip-path animam. "Reduzir movimento" = troca
// seca; Econômico = ≤ 320 ms sem quique (o CSS troca os tokens; aqui `duracao()` do core).
import { ANTECIPA, CASCATA, CURVAS, MASCARA, duracao } from "@ciclo/core";
import type { Movimento } from "@ciclo/core";
import { crescer, focar, podeCrescer } from "../folha/movimento.ts";
import "./dicas.css";

export { ALVO, HICK, DOHERTY } from "@ciclo/core"; // dicas 7, 8 e 9 como constantes (Fitts, Hick, Doherty)
export { IconeTroca } from "./icone-troca.tsx";
export { medeToque } from "./doherty.ts";

const REDUZ = "(prefers-reduced-motion: reduce)";
const raiz = () => document.documentElement;
/** O nível de movimento agora: Econômico pelo data-graf do <html>, reduzir pelo sistema. */
export const movimento = (): Movimento => ({ nivel: raiz().getAttribute("data-graf") === "eco" ? "eco" : "alto", reduzir: matchMedia(REDUZ).matches });

/** Reinicia a classe `cls` em `h`. A animação anterior no mesmo elemento sai de cena por inteiro (timer e ouvinte), senão o timer
 *  velho encurta a nova. Só a animação `nome` do próprio elemento encerra (o halo ::after e os filhos da cascata não). */
const vivas = new WeakMap<HTMLElement, () => void>();
const reinicia = (h: HTMLElement, cls: string, ms: number, nome?: string) => {
  vivas.get(h)?.();
  h.classList.remove(cls); void h.offsetWidth; h.classList.add(cls);
  const acabou = (e: Event) => { const a = e as AnimationEvent; if (a.target === h && !a.pseudoElement && a.animationName === nome) fim(); };
  const tira = () => { clearTimeout(t); h.removeEventListener("animationend", acabou); vivas.delete(h); };
  const fim = () => { tira(); h.classList.remove(cls); };
  const t = setTimeout(fim, ms + 100); // rede de segurança (aba em segundo plano não termina a animação)
  if (nome) h.addEventListener("animationend", acabou);
  vivas.set(h, () => { tira(); h.classList.remove(cls); });
};

/** Dica 1 · Pulse to confirm: o elemento que gravou algo pulsa 1 → 1,06 → 1 com halo e, se tem check, o traço se desenha 40 ms
 *  depois (M11; poses em --pose-*, M12); "selo" (recorde) vai a 1,08 com --mola-press.
 *  Devolve false quando não pulsa (reduzir movimento). */
export function pulsa(el: Element | null | undefined, variante: "pulso" | "selo" = "pulso"): boolean {
  const h = el as HTMLElement | null | undefined;
  if (!h?.classList || movimento().reduzir) return false;
  const cls = variante === "selo" ? "dica-selo" : "dica-pulsa";
  reinicia(h, cls, 800, cls);
  return true;
}

/** Dica 2 · Expandir o mesmo elemento: o que abre cresce do elemento tocado (View Transition, grupo "met", --mola-abre 800 ms) e
 *  `voltaPara` encolhe de volta (--mola-sai). Sem suporte, no Econômico ou com reduzir movimento, troca seca. A folha já faz isso (#402). */
export function cresceDe(origem: Element | null, muda: () => void, alvo: () => HTMLElement | null) {
  if (!podeCrescer(origem)) { muda(); return; }
  crescer("met", false, origem, alvo, muda);
}
export function voltaPara(origem: Element | null, muda: () => void, aberto: () => HTMLElement | null) {
  const a = aberto();
  if (!a || !podeCrescer(origem)) { muda(); return; }
  crescer("met", true, a, () => (origem as HTMLElement).isConnected ? origem as HTMLElement : null, muda);
}

const INSET = { esquerda: "inset(0 100% 0 0)", direita: "inset(0 0 0 100%)", cima: "inset(0 0 100% 0)", baixo: "inset(100% 0 0 0)" } as const;
/** Dica 5 · Máscara: conteúdo novo entra por recorte (clip-path inset, 380 ms, cubic-bezier(.3,.9,.2,1)); nunca height animado.
 *  `lado` é de onde a revelação parte ("esquerda": selo do recorde; "cima": painel da dor e resultados da busca). */
export function revela(el: Element | null | undefined, lado: keyof typeof INSET = "cima"): Animation | null {
  const h = el as HTMLElement | null | undefined, ms = duracao(MASCARA.ms, movimento());
  if (!h?.animate || !ms) return null;
  return h.animate({ clipPath: [INSET[lado], "inset(0 0 0 0)"] }, { duration: ms, easing: MASCARA.curva });
}

/** Dica 6 · Palco: com algo aberto por cima, o fundo recua (0,94 e brilho 0,72), a barra vai a 50% e 0,96 e, só no Alto, o fundo
 *  desfoca 6 px. O foco vai para `el`; a função devolvida fecha o palco e devolve o foco a quem o tinha. */
export function focoEm(el: Element | null | undefined): () => void {
  const antes = document.activeElement;
  raiz().classList.add("palco-on");
  if (el) focar(el);
  let solto = false;
  return () => { if (solto) return; solto = true; raiz().classList.remove("palco-on"); focar(antes); };
}

const jaEntrou = new Set<string>();
/** M1 · Cascata: na primeira entrada da tela, as linhas entram com 35 ms entre elas (fade e 8 px de subida); do 7º item em diante,
 *  juntos. Rolar, filtrar ou redesenhar não repete (`chave` = a lista; uma vez por abertura do app). Seco no Econômico e com reduzir. */
export function cascata(lista: Element | null | undefined, chave: string): boolean {
  const h = lista as HTMLElement | null | undefined;
  if (!h?.children || jaEntrou.has(chave)) return false;
  jaEntrou.add(chave);
  const m = movimento();
  if (m.reduzir || m.nivel === "eco") return false;
  [...h.children].forEach((c, i) => (c as HTMLElement).style?.setProperty("--ordem", String(Math.min(i, CASCATA.max - 1))));
  reinicia(h, "dica-cascata", (CASCATA.max - 1) * CASCATA.passo + 250);
  return true;
}

/** M6 · Antecipação: a ação de peso (Terminar treino, "Vai!", Começar série) recua a 0,97 em 80 ms e só então age. Seco: age na hora. */
export function antecipar(el: Element | null | undefined, acao: () => void): Promise<void> {
  const h = el as HTMLElement | null | undefined, ms = duracao(ANTECIPA.ms, movimento());
  if (!h?.animate || !ms) { acao(); return Promise.resolve(); }
  const a = h.animate({ scale: ["1", String(ANTECIPA.escala)] }, { duration: ms, easing: CURVAS.in });
  return a.finished.then(acao, acao);
}

/** Só para teste: esquece quais listas já entraram em cascata. */
export const _zerarCascata = () => jaEntrou.clear();
