// #633 O link para o texto de um aceite. A versão aceita nunca é trocada calada: enquanto os textos carregam (ou se a carga falha)
// o link leva a ela, e só com eles carregados a tela pode dizer que ela não está no app.
import type { ComponentChildren } from "preact";
import { fonteDoTexto } from "@ciclo/core/textos-vigentes";
import type { DocTextoLegal } from "@ciclo/core/consentimento";
import type { EstadoTextos } from "../legal/textos.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { versaoBR } from "./comum.tsx";
import { aceitoAgora } from "./consentimentos-dados.ts";
import type { ItemTela } from "./consentimentos-dados.ts";

/** Onde ler o texto de um item (as telas de texto do app); com `versao`, o daquela versão. */
export function textoDoItem(i: Pick<ItemTela, "item" | "doc">, versao?: string | null): string | null {
  if (!i.doc) return null;
  const rota = i.doc === "medicao" ? "#termos/medicao" : i.doc === "saude" ? "#termos/saude" : i.doc === "termos" ? "#termos" : "#privacidade";
  const secao = i.item === "saude_dados" ? "secao=dados" : i.item.startsWith("transferencia_") ? "secao=operadores" : "";
  const q = [secao, versao ? `v=${versao}` : ""].filter(Boolean).join("&");
  return q ? `${rota}?${q}` : rota;
}

/** Aceito e com o texto daquele aceite (ou ainda por saber): o link é o dele. Senão, o de agora. `nota` explica o que falta. */
export function textoAceito(i: ItemTela, t: EstadoTextos): { href: string; aceito: boolean; nota: ComponentChildren } | null {
  const agora = textoDoItem(i);
  if (!agora) return null;
  if (i.estado !== "aceito") return { href: agora, aceito: false, nota: null };
  const v = i.versaoDoTexto, fontes = { arquivados: t.textos?.arquivados, gerados: t.textos?.gerados };
  const noApp = !!v && !!fonteDoTexto(i.doc as DocTextoLegal, v, fontes);
  if (v && (noApp || !t.textos)) {
    const nota = noApp ? null : t.falhou
      ? <small class="sub" role="alert">Não deu para carregar o texto aceito. <Botao v="texto" onClick={t.tentar}>Tentar de novo</Botao></small>
      : <small class="sub" role="status">Carregando o texto aceito…</small>;
    return { href: textoDoItem(i, v)!, aceito: true, nota };
  }
  return { href: agora, aceito: false, nota: <small class="sub">{aceitoAgora(i)
    ? `O texto da versão ${versaoBR(i.versaoAceita ?? "")}, que você aceitou, ainda não está no app: o link abre o que o app mostra hoje.`
    : `A versão ${versaoBR(i.versaoAceita ?? "")}, que você aceitou, não está no app: o link abre a atual.`}</small> };
}
