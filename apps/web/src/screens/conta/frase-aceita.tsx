// #633 A frase que a pessoa marcou naquele aceite. O servidor só a manda quando o hash do registro é o dela: sem isso, a tela diz a
// versão e que a frase não está disponível, nunca a de hoje.
import { versaoBR } from "./comum.tsx";
import type { ItemTela } from "./consentimentos-dados.ts";

export function FraseAceita({ i }: { i: ItemTela }) {
  if (i.estado !== "aceito") return null;
  if (!i.fraseAceita) return <small class="sub">A frase que você marcou na versão {versaoBR(i.versaoAceita ?? "")} não está disponível.</small>;
  return <small class="sub">Você marcou: “{i.fraseAceita}”{i.versaoDoTexto && i.versaoDoTexto !== i.versaoAceita ? `. A caixa remetia ao texto de ${versaoBR(i.versaoDoTexto)}.` : ""}</small>;
}
