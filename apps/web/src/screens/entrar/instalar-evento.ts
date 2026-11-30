// #175 O Chrome (Android e computador) avisa uma vez, cedo, que o app pode ser instalado (beforeinstallprompt). O aviso chega antes
// de a tela existir, então ele é guardado aqui, assim que o pacote inicial carrega. O botão [Instalar app] usa o aviso guardado.
interface AvisoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
export type ResultadoInstalar = "instalado" | "recusado" | "indisponivel";

let guardado: AvisoInstalar | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

if (typeof addEventListener === "function") {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); guardado = e as AvisoInstalar; avisar(); });
  addEventListener("appinstalled", () => { guardado = null; avisar(); });
}

export const podeInstalar = () => guardado !== null;
/** A tela pede para ser avisada quando o evento chega ou some. Devolve como parar de ouvir. */
export function aoMudarInstalar(f: () => void) { ouvintes.add(f); return () => { ouvintes.delete(f); }; }

/** Abre o pedido de instalação do navegador. O aviso só vale uma vez: depois de usado, some. */
export async function pedirInstalar(): Promise<ResultadoInstalar> {
  const e = guardado;
  if (!e) return "indisponivel";
  guardado = null; avisar();
  try { await e.prompt(); return (await e.userChoice).outcome === "accepted" ? "instalado" : "recusado"; } catch { return "indisponivel"; }
}

/** O app já está instalado e aberto pelo ícone (Android/computador: display-mode; iPhone: navigator.standalone). */
export function appInstalado(): boolean {
  try {
    return (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch { return false; }
}
