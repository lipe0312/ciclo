// #517 Passo 2 do vídeo · Segurar para confirmar (regra no core: botao-motion.ts). Sem Preact: o Botao guarda um por instância e o
// teste usa direto. Segurou 800 ms: confirma e engole o clique que o MESMO ponteiro manda ao soltar. Soltou no meio: o preenchimento
// volta (a classe sai e a transição do CSS recolhe) e o clique desse ponteiro é engolido. Toque curto, teclado (Enter/Espaço) e leitor
// de tela: o clique segue para o onClick, que é a alternativa acessível (no perigo, os 2 toques do #432). Rolar (pointercancel), o dedo
// sair do botão (mesmo com a captura implícita do toque) ou o botão travar no meio cancelam sem confirmar.
import { SEGURAR, podeSegurar, soltouSegurar } from "@ciclo/core";

const REDUZ = "(prefers-reduced-motion: reduce)";
/** Janela para engolir o clique que o navegador manda logo depois de soltar. */
const ENGOLE_MS = 400;

type Ponto = { clientX: number; clientY: number; pointerId?: number };
export interface Segurador {
  desce(e: PointerEvent): void;
  /** O dedo andou: saiu do retângulo do botão, cancela (a captura implícita do toque não deixa o pointerleave chegar). */
  move(e: Ponto): void;
  sobe(e?: Ponto): void;
  cancela(): void;
  /** Corta só o gesto em curso (o botão travou ou desarmou): o preenchimento volta e o clique do soltar é engolido. */
  interrompe(): void;
  /** true = o clique foi engolido (veio do ponteiro de um segurar que confirmou, voltou ou foi cortado). Clique de teclado nunca é engolido. */
  clique(e: Event): boolean;
  solta(): void;
}

const dentro = (el: HTMLElement, p: Ponto) => {
  const r = el.getBoundingClientRect?.();
  return !r || (p.clientX >= r.left && p.clientX <= r.right && p.clientY >= r.top && p.clientY <= r.bottom);
};

export function criaSegurar(confirma: () => void, o: { reduzir?: () => boolean; agora?: () => number; pode?: () => boolean } = {}): Segurador {
  const reduzir = o.reduzir ?? (() => matchMedia(REDUZ).matches), agora = o.agora ?? (() => performance.now()), pode = o.pode ?? (() => true);
  let el: HTMLElement | null = null, t0 = 0, timer: ReturnType<typeof setTimeout> | undefined, aposSoltar = false, engoleAte = 0, id: number | undefined;
  // #743 alarme ou outro app por cima sem pointercancel: o gesto cai (senão o tempo corre escondido e confirma sozinho)
  let fora: (() => void) | null = null;
  const vigia = (liga: boolean) => {
    const f = fora; if (!f) return;
    const m = liga ? "addEventListener" : "removeEventListener";
    globalThis[m]?.("blur", f); globalThis.document?.[m]?.("visibilitychange", f);
  };
  const limpa = () => { clearTimeout(timer); timer = undefined; el?.classList.remove("segurando"); el = null; vigia(false); };
  const engolir = () => { engoleAte = agora() + ENGOLE_MS; };
  const gestos: Segurador = {
    desce(e) {
      if (e.button !== 0 || e.isPrimary === false || !pode() || !podeSegurar({ nivel: "alto", reduzir: reduzir() })) return;
      limpa(); aposSoltar = false; engoleAte = 0;
      el = e.currentTarget as HTMLElement; t0 = agora(); id = e.pointerId;
      // sem a captura implícita do toque, o pointerleave chega quando o dedo sai do botão
      try { if (id != null && el.hasPointerCapture?.(id)) el.releasePointerCapture(id); } catch { /* ponteiro já solto */ }
      el.classList.add("segurando");
      fora = () => gestos.interrompe(); vigia(true);
      timer = setTimeout(() => {
        if (!pode()) { limpa(); aposSoltar = true; engoleAte = Infinity; return; } // travou no meio (carregando, disabled, motivo, desarmou): não confirma
        limpa(); aposSoltar = true; engoleAte = Infinity; confirma();
      }, SEGURAR.ms);
    },
    move(e) { if (el && (e.pointerId == null || e.pointerId === id) && !dentro(el, e)) { limpa(); engoleAte = 0; } },
    sobe(e) {
      if (el) {
        if (e && !dentro(el, e)) { limpa(); engoleAte = 0; return; } // soltou fora: não há clique para engolir
        const r = soltouSegurar(agora() - t0); limpa();
        if (r === "toque") engoleAte = 0; else engolir();
      } else if (aposSoltar) { aposSoltar = false; engolir(); }
    },
    interrompe() { if (el) { limpa(); aposSoltar = true; engoleAte = Infinity; } }, // o clique do soltar também cai
    cancela() { if (el || aposSoltar) { limpa(); aposSoltar = false; engoleAte = 0; } },
    clique(e) {
      const m = e as MouseEvent & { pointerId?: number };
      if (m.detail === 0) return false; // Enter/Espaço e leitor de tela: clique sem ponteiro, é a alternativa
      if (m.pointerId != null && m.pointerId >= 0 && id != null && m.pointerId !== id) return false;
      if (agora() > engoleAte) return false;
      engoleAte = 0; e.preventDefault(); return true;
    },
    solta() { limpa(); aposSoltar = false; engoleAte = 0; },
  };
  return gestos;
}
