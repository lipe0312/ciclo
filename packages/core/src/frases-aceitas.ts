// #633 A frase exata de cada `item@versão` que já pôde ser aceita. A tela só mostra a frase quando o SHA-256 dela é o mesmo
// gravado no registro da pessoa: sem hash, com outro hash ou sem a frase aqui, o app diz que ela não está disponível.
// Este arquivo só CRESCE: nunca edite nem apague uma entrada. Versão nova de item em vigor = entrada nova (o teste cobra).
import { CATALOGO, conteudoDoItem, rotuloDaCaixa } from "./consentimento.ts";
import type { Catalogo, EventoAceite, ItemConsent, Operador } from "./consentimento.ts";
import { CONSENT_VERSAO } from "./cadastro.ts";
import { sha256Hex } from "./sha256.ts";

export interface FraseArquivada {
  caixa: string;
  operadores?: readonly Operador[];
  /** `doc@versão` do texto a que a caixa remetia (entra no hash). Ausente = a versão do próprio item. */
  texto?: string;
}
export const FRASES_ACEITAS: Readonly<Record<string, FraseArquivada>> = {
  "termos@2026-12-18": { caixa: "Li e aceito os Termos do piloto, e consinto com o uso dos meus dados de saúde para montar o meu treino", texto: "termos@2026-11-14" },
  "privacidade@2026-11-14": { caixa: "Li e aceito a Política de privacidade", texto: "privacidade@2026-11-14" },
  "maior18@2026-12-10": { caixa: "Tenho 18 anos ou mais" },
};

const daChave = (chave: string) => (Object.hasOwn(FRASES_ACEITAS, chave) ? FRASES_ACEITAS[chave] : undefined);
/** O que o hash do registro cobre, remontado da entrada arquivada (mesmo formato de `conteudoDoItem`). */
export function conteudoArquivado(chave: string): string | null {
  const a = daChave(chave);
  if (!a) return null;
  return `${a.caixa}\n${JSON.stringify(a.operadores ?? [])}\n${chave.split("@")[1]}${a.texto ? `\n${a.texto}` : ""}`;
}

/** A frase que a pessoa marcou, ou null. Vale a arquivada e, para item ainda sem arquivo, a de agora: nos dois casos só com o
 *  hash do registro batendo (é a prova de que foi essa). */
export function fraseAceita(item: ItemConsent, versao: string, hash: string | null | undefined, cat: Catalogo = CATALOGO): string | null {
  if (!hash) return null;
  const chave = `${item}@${versao}`, guardado = conteudoArquivado(chave);
  if (guardado && sha256Hex(guardado) === hash) return daChave(chave)!.caixa;
  return cat[item].versao === versao && sha256Hex(conteudoDoItem(item, cat)) === hash ? rotuloDaCaixa(item, cat) : null;
}

/** Versão do texto (docs/legal ou o antigo) que o aceite de `item@versão` mostrava. null = item sem texto. Só os Termos têm a
 *  caixa numerada à parte do texto; nos outros, e antes da caixa nova, a versão do item é a do texto. */
export function versaoDoTexto(item: ItemConsent, versao: string, cat: Catalogo = CATALOGO): string | null {
  const guardado = daChave(`${item}@${versao}`)?.texto;
  if (guardado) return guardado.split("@")[1];
  const { doc, seloDaCaixa, versao: atual } = cat[item];
  if (!doc) return null;
  return seloDaCaixa && versao === atual && (doc === "termos" || doc === "privacidade") ? CONSENT_VERSAO[doc] : versao;
}

/** O hash gravado no aceite que vale hoje (último evento do item). null = sem aceite ou aceite sem hash. */
export function hashDoAceite(eventos: readonly EventoAceite[], item: ItemConsent): string | null {
  const u = eventos.filter((e) => e.item === item).at(-1);
  return u?.acao === "aceito" ? u.hash ?? null : null;
}
