// #633 Qual texto está em vigor e de onde ele vem. Regra pura: quem lê os textos (docs/legal/gerado) passa o que tem.
// Rascunho nunca é texto do app: só vale o antigo (escrito à mão), a cópia arquivada ou o gerado já publicado. Publicar é pôr
// `publicadoEm` (e subir CONSENT_VERSAO em Termos e Privacidade): a tela troca sozinha, e a versão anterior continua legível.
import { CONSENT_VERSAO } from "./cadastro.ts";
import { TEXTOS_LEGAIS } from "./consentimento.ts";
import type { DocTextoLegal, TextoLegal } from "./consentimento.ts";

/** Textos escritos à mão que valiam antes de docs/legal (apps/web/src/screens/legal/antigos.tsx). Congelados. */
export const TEXTOS_ANTIGOS: readonly string[] = ["termos@2026-11-14", "privacidade@2026-11-14"];

export interface FontesTexto {
  textos?: readonly TextoLegal[];
  /** Cópias das versões que já foram publicadas (docs/legal/arquivo). */
  arquivados?: readonly { id: string; versao: string }[];
  /** Textos gerados de docs/legal de agora (podem ser rascunho). */
  gerados?: readonly { id: string; versao: string; hash: string }[];
  versoes?: Readonly<Record<"termos" | "privacidade", string>>;
}
export type FonteTexto = "antigo" | "arquivo" | "gerado";

/** De onde sai o texto de `doc` na `versao`. null = o app não mostra (rascunho e versão desconhecida caem aqui). */
export function fonteDoTexto(doc: DocTextoLegal, versao: string, f: FontesTexto = {}): FonteTexto | null {
  if (TEXTOS_ANTIGOS.includes(`${doc}@${versao}`)) return "antigo";
  if (f.arquivados?.some((a) => a.id === doc && a.versao === versao)) return "arquivo";
  const t = (f.textos ?? TEXTOS_LEGAIS).find((x) => x.doc === doc && x.versao === versao && x.publicadoEm != null);
  return t && f.gerados?.some((g) => g.id === doc && g.versao === versao && g.hash === t.sha256) ? "gerado" : null;
}

/** A versão que vale agora. Termos e Privacidade: a do aceite (CONSENT_VERSAO). Saúde e Medição: a publicada mais nova; null = nenhuma. */
export function versaoEmVigor(doc: DocTextoLegal, f: FontesTexto = {}): string | null {
  if (doc === "termos" || doc === "privacidade") return (f.versoes ?? CONSENT_VERSAO)[doc];
  const publicadas = [
    ...(f.arquivados ?? []).filter((a) => a.id === doc).map((a) => a.versao),
    ...(f.textos ?? TEXTOS_LEGAIS).filter((t) => t.doc === doc && t.publicadoEm != null).map((t) => t.versao),
  ];
  return publicadas.sort().at(-1) ?? null;
}
