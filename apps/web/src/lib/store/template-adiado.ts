import { DIET } from "./regras.ts";
import { SERVER, perfilDaConta, send } from "../api/index.ts";

/** #452 Apagar refeição salva com "Desfazer" por 5 s (decisao-comida §2.6), sem rota nova: sai da lista já, o DELETE só vai depois de 5 s
 *  (ou quando a página fecha, com keepalive). `desfazer` devolve a refeição à mesma posição e cancela o DELETE. */
const MS_DESFAZER = 5000;
const adiados = new Map<string, { path: string; timer: ReturnType<typeof setTimeout> }>();
function efetivar(id: string) {
  const a = adiados.get(id); if (!a) return;
  clearTimeout(a.timer); adiados.delete(id);
  send("DELETE", a.path).catch(() => {});
}
if (typeof addEventListener === "function") addEventListener("pagehide", () => {
  for (const [id, a] of [...adiados]) {
    clearTimeout(a.timer); adiados.delete(id);
    if (SERVER) { const c = perfilDaConta.atual(); void fetch(a.path, { method: "DELETE", keepalive: true, credentials: "same-origin", headers: c ? { "X-Ciclo-Conta": c } : {} }).catch(() => {}); }
  }
});
export function apagarTemplateComDesfazer(id: string): (() => void) | null {
  const i = DIET.templates.findIndex((t) => t.id === id); if (i < 0) return null;
  const t = DIET.templates[i];
  DIET.templates = DIET.templates.filter((x) => x !== t);
  adiados.set(id, { path: `/api/meal-templates/${encodeURIComponent(id)}`, timer: setTimeout(() => efetivar(id), MS_DESFAZER) });
  return () => {
    const a = adiados.get(id); if (!a) return;
    clearTimeout(a.timer); adiados.delete(id);
    DIET.templates.splice(Math.min(i, DIET.templates.length), 0, t);
  };
}
