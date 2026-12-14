// #452 O desenho do toast (lazy). Vidro na camada de controle, entra por máscara (dica 5), o check pulsa ao confirmar (dica 1),
// sai em 70% do tempo de entrada (M3) e nunca quica (M10). Duas regiões fixas (status e alert) para o leitor de tela anunciar.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Lucide } from "../ui/lucide/index.tsx";
import type { OpcoesToast } from "./toast.tsx";

export const MS_TOAST = 5000;
interface Atual { id: number; texto: string; o: OpcoesToast; aberto: boolean }
let atual: Atual | null = null, aviso: (() => void) | null = null, relogio: ReturnType<typeof setTimeout> | undefined, n = 0, lugar: HTMLElement | null = null;
const emite = () => aviso?.();
const fecha = () => { if (atual) { atual = { ...atual, aberto: false }; emite(); } };

/** Tira o toast da tela já (abrir o exercício no modo treino: o aviso não cobre os botões). */
export const dispensar = () => { clearTimeout(relogio); fecha(); };

/** Mostra (ou troca) o toast; `raiz` recebe a vista na primeira vez. */
export function mostrar(raiz: HTMLElement, texto: string, o: OpcoesToast) {
  clearTimeout(relogio);
  const novo = { id: ++n, texto, o: o.recarregar ? { ...o, acao: { rotulo: "Recarregar", fn: () => location.reload() } } : o };
  relogio = setTimeout(fecha, MS_TOAST);
  if (lugar !== raiz) {
    // 1º toast (ou a casca trocou de lugar): monta fechado e abre no quadro seguinte, para a máscara entrar em vez de já aparecer
    lugar = raiz; atual = { ...novo, aberto: false }; render(<Vista />, raiz);
    const abre = () => { if (atual?.id === novo.id) { atual = { ...atual, aberto: true }; emite(); } };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(abre)); else setTimeout(abre, 16);
  } else { atual = { ...novo, aberto: true }; emite(); }
}

function Vista() {
  const [, set] = useState(0);
  useEffect(() => { aviso = () => set((x) => x + 1); aviso(); return () => { aviso = null; }; }, []);
  return <>{(["status", "alert"] as const).map((papel) => {
    const a = atual && (atual.o.tom === "erro" ? "alert" : "status") === papel ? atual : null;
    const tom = a?.o.tom ?? "ok";
    return <div key={papel} class={`toast vidro${a?.aberto ? " show" : ""} toast-${tom}`} role={papel} aria-live={papel === "alert" ? "assertive" : "polite"}>
      {a && <div class="toast-in" key={a.id}>
        <Lucide nome={tom === "ok" ? "circle-check" : tom === "erro" ? "circle-alert" : "info"} cls="toast-ic" />
        <span class="toast-t">{a.texto}</span>
        {a.o.acao && <button type="button" class="toast-acao" onClick={() => { const f = a.o.acao!.fn; clearTimeout(relogio); fecha(); f(); }}>{a.o.acao.rotulo}</button>}
      </div>}
    </div>;
  })}</>;
}
