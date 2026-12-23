// #633 Qual texto está em vigor e de onde ele vem. Regra pura: quem lê os textos (docs/legal/gerado) passa o que tem.
// Rascunho nunca é texto do app: só vale o antigo (escrito à mão), a cópia arquivada ou o gerado já publicado. Publicar é pôr
// `publicadoEm` (e subir CONSENT_VERSAO em Termos e Privacidade): a tela troca sozinha, e a versão anterior continua legível.
import { TEXTOS_ASSINADOS } from "./assinaturas.ts";
import { CONSENT_VERSAO } from "./cadastro.ts";
import { TEXTOS_LEGAIS, situacaoDeRascunho } from "./consentimento.ts";
import type { DocTextoLegal, TextoLegal } from "./consentimento.ts";

/** Textos escritos à mão que valiam antes de docs/legal (apps/web/src/screens/legal/antigos.tsx). Congelados. */
export const TEXTOS_ANTIGOS: readonly string[] = ["termos@2026-11-14", "privacidade@2026-11-14"];

interface TextoNoApp { id: string; versao: string; hash: string; situacao: string }
export interface FontesTexto {
  textos?: readonly TextoLegal[];
  /** Cópias das versões que já foram publicadas (docs/legal/arquivo). */
  arquivados?: readonly TextoNoApp[];
  /** Textos gerados de docs/legal de agora (podem ser rascunho). */
  gerados?: readonly TextoNoApp[];
  /** A lista que só cresce (assinaturas.ts): o que já foi publicado, com o hash. */
  assinados?: Readonly<Record<string, string>>;
  versoes?: Readonly<Record<"termos" | "privacidade", string>>;
}
export type FonteTexto = "antigo" | "arquivo" | "gerado";

/** De onde sai o texto de `doc` na `versao`. null = o app não mostra: rascunho, versão desconhecida e cópia que não bate com a
 *  assinatura caem aqui. */
export function fonteDoTexto(doc: DocTextoLegal, versao: string, f: FontesTexto = {}): FonteTexto | null {
  const chave = `${doc}@${versao}`;
  if (TEXTOS_ANTIGOS.includes(chave)) return "antigo";
  const vale = (x: TextoNoApp, hash: string) => x.id === doc && x.versao === versao && x.hash === hash && !situacaoDeRascunho(x.situacao);
  const assinado = (f.assinados ?? TEXTOS_ASSINADOS)[chave];
  if (assinado && f.arquivados?.some((a) => vale(a, assinado))) return "arquivo";
  const t = (f.textos ?? TEXTOS_LEGAIS).find((x) => x.doc === doc && x.versao === versao && x.publicadoEm != null);
  return t && f.gerados?.some((g) => vale(g, t.sha256)) ? "gerado" : null;
}

/** A versão que vale agora. Termos e Privacidade: a do aceite (CONSENT_VERSAO). Saúde e Medição: a publicada mais nova (assinada ou
 *  marcada no core); null = nenhuma. */
export function versaoEmVigor(doc: DocTextoLegal, f: FontesTexto = {}): string | null {
  if (doc === "termos" || doc === "privacidade") return (f.versoes ?? CONSENT_VERSAO)[doc];
  const publicadas = [
    ...Object.keys(f.assinados ?? TEXTOS_ASSINADOS).filter((k) => k.startsWith(`${doc}@`)).map((k) => k.slice(doc.length + 1)),
    ...(f.textos ?? TEXTOS_LEGAIS).filter((t) => t.doc === doc && t.publicadoEm != null).map((t) => t.versao),
  ];
  return publicadas.sort().at(-1) ?? null;
}

/** O aceite deste documento é de um texto PUBLICADO? Então só se conclui com o nome e o contato de quem responde pelos dados. */
export function pedeControlador(doc: DocTextoLegal | null, f: FontesTexto = {}): boolean {
  const versao = doc && versaoEmVigor(doc, f);
  return !!versao && !TEXTOS_ANTIGOS.includes(`${doc}@${versao}`);
}

export interface Controlador { nome: string | null; email: string | null }
export const SEM_CONTROLADOR = "quem administra este app";
export const SEM_CONTATO = "fale com quem te convidou";
/** Preenche {{CONTROLADOR}} e {{CONTATO}} numa linha de "o que mudou". */
export const preencher = (linha: string, c: Controlador | null): string =>
  linha.replaceAll("{{CONTROLADOR}}", c?.nome ?? SEM_CONTROLADOR).replaceAll("{{CONTATO}}", c?.email ?? SEM_CONTATO);
