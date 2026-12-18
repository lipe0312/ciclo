// #443 (da #410) Cor da barra do navegador (<meta name="theme-color">) igual ao fundo do tema e modo de agora. O index.html traz o escuro
// do Reishi (antes de o app abrir); depois de pintar o <html>, o fundo (`--bg`) vira a cor da barra, também no modo claro. Sem dependências.

/** `--bg` do tema → cor da meta. Só hexadecimal (#rgb ou #rrggbb); qualquer outra coisa deixa a meta como está. */
export function corDaBarra(bg: unknown): string | null {
  const v = typeof bg === "string" ? bg.trim() : "";
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v) ? v.toLowerCase() : null;
}

/** Lê o `--bg` já aplicado no <html> e grava na meta `theme-color` (sem meta ou sem cor válida: não mexe). */
export function pintarBarra(doc: Document = document) {
  try {
    const meta = doc.querySelector('meta[name="theme-color"]');
    const cor = corDaBarra(getComputedStyle(doc.documentElement).getPropertyValue("--bg"));
    if (meta && cor) meta.setAttribute("content", cor);
  } catch { /* ambiente sem estilo calculado (teste, SSR): a meta fica como está */ }
}
