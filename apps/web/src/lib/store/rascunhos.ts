// #739 Rascunhos de tela no aparelho: o que a pessoa escreveu e ainda não salvou (check-in, checkout, recap, comida e folhas). Presos à
// conta dona, com validade de 48 h (core); somem ao enviar, descartar, sair ou apagar a conta (limparNavegador esvazia o localStorage).
// É dado de saúde no aparelho: nunca senha, código ou token. #757 o texto ainda não enviado do laudo, do Chat e da nota de dor também
// mora aqui, com as mesmas travas (conta dona, 48 h, apagado ao enviar, descartar ou sair). Telas sob demanda o usam: fora do JS inicial.
import { anotarCampos, assinatura, camposValidos, rascunhoVencido } from "@ciclo/core";
import type { CamposRascunho } from "@ciclo/core";
import { S, commit } from "./index.ts";
import { SERVER } from "../api/index.ts";
import { CHAVE_RASCUNHOS, donoConfere, donoDoAparelho, limparVencidos } from "./dono.ts";
import { aoSair, aoVoltar } from "../ciclo-vida/index.ts";
import { filaGravada } from "../api/index.ts";
import { CHAVE_SAIU } from "../saida/marca.ts";

/** Grava pouco depois da última tecla; ao sair da frente, na hora. */
export const ATRASO_MS = 300;
interface Item { em: number; v: unknown }
type Itens = Record<string, Item>;

// sem rede o app abre sem conta carregada: vale a dona do que está no aparelho (./dono.ts). Aba de conta que já não é a dona: nenhuma.
const contaDona = (): string => {
  if (!SERVER) return "demo";
  const c = (S.account?.id as string | undefined) ?? donoDoAparelho();
  return c && donoConfere(c) ? c : "";
};
const marcaDeSaida = () => { try { return localStorage.getItem(CHAVE_SAIU); } catch { return null; } };
/** Saíram da conta (aqui ou noutra aba) depois que esta página abriu: nada do que ela tem volta para o aparelho. */
const saidaAoAbrir = marcaDeSaida();
let dona = "";
/** A conta dona dos rascunhos agora ("" = não se sabe): quem guarda texto em memória compara antes de gravar ou mostrar (#757). */
export const contaDoRascunho = () => contaDona();
/** Mexidas ainda não gravadas (null = apagar). Sem conta conhecida, ficam só aqui. */
const pendentes = new Map<string, Item | null>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** A conta de agora; trocou de conta, o que estava na memória não é dela. */
function conta(): string {
  const c = contaDona();
  if (c !== dona) { pendentes.clear(); dona = c; } // digitado sem dono não vai para a conta que aparecer depois
  return c;
}
/** O gravado da conta de agora. Achou o de outra conta: apaga. */
function guardados(c: string): Itens {
  limparVencidos();
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE_RASCUNHOS) ?? "null") as { conta?: string; itens?: Itens } | null;
    if (!g || !c) return {};
    if (g.conta !== c) { localStorage.removeItem(CHAVE_RASCUNHOS); return {}; }
    return g.itens ?? {};
  } catch { return {}; }
}

/** Escreve o pendente agora (síncrono). */
export function descarregar() {
  clearTimeout(timer);
  const c = conta();
  if (!c || !pendentes.size) return;
  if (marcaDeSaida() !== saidaAoAbrir) return pendentes.clear();
  const itens = guardados(c), agora = Date.now();
  for (const [id, it] of pendentes) if (it) itens[id] = it; else delete itens[id];
  for (const [id, it] of Object.entries(itens)) if (rascunhoVencido(it.em, agora)) delete itens[id];
  try {
    if (Object.keys(itens).length) localStorage.setItem(CHAVE_RASCUNHOS, JSON.stringify({ conta: c, itens }));
    else localStorage.removeItem(CHAVE_RASCUNHOS);
    pendentes.clear();
  } catch { /* sem storage: segue na memória */ }
}

export function lerRascunho<T>(id: string): T | undefined {
  const c = conta(), it = pendentes.has(id) ? pendentes.get(id) : guardados(c)[id];
  return it && !rascunhoVencido(it.em, Date.now()) ? (it.v as T) : undefined;
}
/** Há quanto tempo (ms) foi a última mexida; sem rascunho, nunca. */
export function mexidoHa(id: string): number {
  const c = conta(), it = pendentes.has(id) ? pendentes.get(id) : guardados(c)[id];
  return it ? Date.now() - it.em : Infinity;
}
/** O mesmo conteúdo não renova o prazo: só uma mexida conta. */
export function gravarRascunho(id: string, v: unknown, em = Date.now()) {
  const c = conta(), antes = pendentes.has(id) ? pendentes.get(id) : guardados(c)[id];
  if (antes && !rascunhoVencido(antes.em, Date.now()) && assinatura(antes.v) === assinatura(v)) return;
  pendentes.set(id, { em, v });
  clearTimeout(timer);
  if (typeof document !== "undefined" && document.hidden) descarregar();
  else timer = setTimeout(descarregar, ATRASO_MS);
}
/** Formulário sobre uma base: intacto (aberto sem mexer, ou desfeito) não deixa rascunho. */
export const gravarSeMexeu = (id: string, v: unknown, intacto: boolean) => (intacto ? apagarRascunho(id) : gravarRascunho(id, v));
/** O registro ganhou o id definitivo: o rascunho dele vai junto, com o mesmo prazo. */
export function migrarRascunho(de: string, para: string) {
  const it = pendentes.has(de) ? pendentes.get(de) : guardados(conta())[de];
  if (!it) return;
  pendentes.set(para, it); pendentes.set(de, null); descarregar();
}
/** Enviado ou descartado: some já. */
export function apagarRascunho(id: string) {
  if (lerRascunho(id) === undefined && !pendentes.has(id)) return;
  pendentes.set(id, null); descarregar();
}
/** Os ids vivos com este começo, o mexido por último primeiro. */
export function rascunhosCom(prefixo: string): string[] {
  const c = conta(), tudo = { ...guardados(c), ...Object.fromEntries(pendentes) } as Record<string, Item | null>, agora = Date.now();
  return Object.entries(tudo).filter((x): x is [string, Item] => x[0].startsWith(prefixo) && !!x[1] && !rascunhoVencido(x[1].em, agora))
    .sort((a, b) => b[1].em - a[1].em).map(([id]) => id);
}

/** #757 Tempo para o "Descartar" terminar (a folha fecha animada antes de apagar). */
const ASSENTA_MS = 500;
/** Foto do guardado antes de um "Descartar"; o que volta é o Desfazer. Repõe só o que o descarte tirou ou mudou, na mesma conta, e nunca
 *  por cima do que foi escrito depois. Devolve se algo voltou. */
export function fotografar(): () => boolean {
  const c = conta();
  const vivos = (): Itens => Object.fromEntries(rascunhosCom("").map((id) => [id, (pendentes.get(id) ?? guardados(c)[id])!]));
  const antes = vivos();
  let depois: Itens | undefined;
  const medir = () => (depois ??= vivos());
  const t = setTimeout(medir, ASSENTA_MS);
  (t as { unref?: () => void }).unref?.(); // só no teste (Node)
  return () => {
    clearTimeout(t);
    if (!c || conta() !== c || marcaDeSaida() !== saidaAoAbrir) return false;
    const fim = medir(), agora = vivos(), igual = (a?: Item, b?: Item) => assinatura(a?.v ?? null) === assinatura(b?.v ?? null);
    let voltou = false;
    for (const [id, it] of Object.entries(antes)) if (!igual(fim[id], it) && igual(agora[id], fim[id])) { pendentes.set(id, it); voltou = true; }
    descarregar();
    return voltou;
  };
}

// ---------- formulários com registro salvo por trás ----------
/** O que do rascunho ainda vale sobre o salvo de agora (apagado ou mudado em outro lugar não volta). */
export const camposDe = (id: string, salvo: object): CamposRascunho => camposValidos(lerRascunho<CamposRascunho>(id) ?? {}, salvo);
/** Guarda o que a pessoa mexeu e devolve o rascunho que ficou. */
export function mexerCampos(id: string, salvo: object, mudanca: object): CamposRascunho {
  const campos = anotarCampos(camposDe(id, salvo), salvo, mudanca);
  if (Object.keys(campos).length) gravarRascunho(id, campos); else apagarRascunho(id);
  return campos;
}
/** O rascunho só some quando o envio chegou (ou entrou na fila): fechado no meio, ele volta. Mexeu de novo enquanto isso: fica. */
export function apagarDepoisDeEnviar(id: string, envio: Promise<unknown>) {
  const enviado = assinatura(lerRascunho(id));
  void envio.then((r) => { if (r !== "erro" && (r !== "fila" || filaGravada()) && assinatura(lerRascunho(id)) === enviado) apagarRascunho(id); }, () => {});
}
/** Depois de um envio aceito ou posto na fila: só apaga se a fila foi mesmo gravada no aparelho (#739). */
export function apagarEnviado(id: string) { if (filaGravada()) apagarRascunho(id); }

aoSair(descarregar);
// voltou dias depois com a tela na memória: o vencido sai e a tela redesenha sem ele
aoVoltar(() => { if (limparVencidos()) commit(); });
