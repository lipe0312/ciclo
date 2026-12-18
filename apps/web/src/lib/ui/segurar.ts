// #517 Passo 2 do vídeo · Segurar para confirmar (regra no core: botao-motion.ts). Sem Preact: o Botao guarda um por instância e o
// teste usa direto. Segurou 800 ms: confirma e engole o clique que vem ao soltar. Soltou no meio: o preenchimento volta (classe sai,
// a transição do CSS recolhe) e o clique é engolido. Toque curto, teclado e leitor de tela: o clique segue para o onClick, que é a
// alternativa acessível (no perigo, os 2 toques do #432). Rolar (pointercancel) ou sair do botão cancela sem engolir nada.
import { SEGURAR, podeSegurar, soltouSegurar } from "@ciclo/core";

const REDUZ = "(prefers-reduced-motion: reduce)";
/** Janela para engolir o clique que o navegador manda logo depois de soltar. */
const ENGOLE_MS = 400;

export interface Segurador {
  desce(e: PointerEvent): void;
  sobe(): void;
  cancela(): void;
  /** true = o clique foi engolido (veio de um segurar que confirmou ou voltou). */
  clique(e: Event): boolean;
  solta(): void;
}

export function criaSegurar(confirma: () => void, o: { reduzir?: () => boolean; agora?: () => number } = {}): Segurador {
  const reduzir = o.reduzir ?? (() => matchMedia(REDUZ).matches), agora = o.agora ?? (() => performance.now());
  let el: HTMLElement | null = null, t0 = 0, timer: ReturnType<typeof setTimeout> | undefined, confirmou = false, engoleAte = 0;
  const limpa = () => { clearTimeout(timer); timer = undefined; el?.classList.remove("segurando"); el = null; };
  return {
    desce(e) {
      if (e.button !== 0 || e.isPrimary === false || !podeSegurar({ nivel: "alto", reduzir: reduzir() })) return;
      limpa(); confirmou = false; engoleAte = 0;
      el = e.currentTarget as HTMLElement; t0 = agora();
      el.classList.add("segurando");
      timer = setTimeout(() => { limpa(); confirmou = true; engoleAte = Infinity; confirma(); }, SEGURAR.ms);
    },
    sobe() {
      if (el) { const r = soltouSegurar(agora() - t0); limpa(); engoleAte = r === "toque" ? 0 : agora() + ENGOLE_MS; }
      else if (confirmou) { confirmou = false; engoleAte = agora() + ENGOLE_MS; }
    },
    cancela() { if (el || confirmou) { limpa(); confirmou = false; engoleAte = 0; } },
    clique(e) {
      if (agora() > engoleAte) return false;
      engoleAte = 0; e.preventDefault(); return true;
    },
    solta() { limpa(); confirmou = false; engoleAte = 0; },
  };
}
