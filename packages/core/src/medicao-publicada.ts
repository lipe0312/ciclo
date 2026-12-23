// #378 Trava da medição de uso: enquanto o texto da medição e o da privacidade forem rascunho, nada é medido (nem a contagem por dia).
// Publicar = pôr `publicadoEm` nos dois textos (consentimento.ts) com a privacidade na versão que o app mostra. Usada pelo coletor do
// app, pelo POST /api/uso, pela contagem de pessoas ativas do cron e pela tela Medição.
import { CONSENT_VERSAO } from "./cadastro.ts";
import { TEXTOS_LEGAIS } from "./consentimento.ts";
import type { TextoLegal } from "./consentimento.ts";

export function medicaoPublicada(textos: readonly TextoLegal[] = TEXTOS_LEGAIS): boolean {
  const publicado = (doc: TextoLegal["doc"], versao?: string) => textos.some((t) => t.doc === doc && t.publicadoEm != null && (!versao || t.versao === versao));
  return publicado("medicao") && publicado("privacidade", CONSENT_VERSAO.privacidade);
}
/** #633 O primeiro dia (AAAA-MM-DD) em que se pode medir: o da última das duas publicações. null = travada. */
export function medicaoDesde(textos: readonly TextoLegal[] = TEXTOS_LEGAIS): string | null {
  if (!medicaoPublicada(textos)) return null;
  const dias = textos.filter((t) => t.publicadoEm != null && (t.doc === "medicao" || (t.doc === "privacidade" && t.versao === CONSENT_VERSAO.privacidade))).map((t) => t.publicadoEm!.slice(0, 10));
  return dias.sort().at(-1)!;
}
