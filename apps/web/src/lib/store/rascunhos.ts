// #739 Rascunhos de tela no aparelho: o que a pessoa escreveu e ainda não salvou (check-in, checkout, recap, comida e folhas). Presos à
// conta dona, com validade de 48 h (core); somem ao enviar, descartar, sair ou apagar a conta (limparNavegador esvazia o localStorage).
// É dado de saúde no aparelho: nunca senha, código, token ou texto de laudo. Telas sob demanda o usam: fora do JS inicial.
import { anotarCampos, assinatura, camposValidos, rascunhoVencido, rascunhosSemCategoria } from "@ciclo/core";
import type { CamposRascunho, Categoria } from "@ciclo/core";
import { S, commit } from "./index.ts";
import { SERVER, souContaEmRevisao } from "../api/index.ts";
import { CHAVE_RASCUNHOS, donoConfere, donoDoAparelho, limparVencidos } from "./dono.ts";
import { aoSair, aoVoltar } from "../ciclo-vida/index.ts";
import { filaGravada } from "../api/index.ts";
import { CHAVE_SAIU } from "../saida/marca.ts";
import { PURGA, type Purga } from "../api/purga.ts";
import { lsGet, lsSet } from "../util.ts";

/** Grava pouco depois da última tecla; ao sair da frente, na hora. */
export const ATRASO_MS = 300;
interface Item { em: number; v: unknown }
type Itens = Record<string, Item>;

// sem rede o app abre sem conta carregada: vale a dona do que está no aparelho (./dono.ts). Aba de conta que já não é a dona: nenhuma.
const donaAgora = (): string => {
  if (!SERVER) return "demo";
  const c = (S.account?.id as string | undefined) ?? donoDoAparelho();
  return c && donoConfere(c) ? c : "";
};
/** #634 Conta parada (exclusão, bloqueio ou revisão): nada se lê, mostra nem grava; apagar continua valendo (#757). */
const parada = () => SERVER && souContaEmRevisao();
const contaDona = () => (parada() ? "" : donaAgora());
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
  anotar(id, v);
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
/** O gravado com a conta parada: só para apagar. */
function doParado(id: string, tirar = false): unknown {
  const c = donaAgora(), g = lsGet<{ conta?: string; itens?: Itens } | null>(CHAVE_RASCUNHOS, null), it = c && g?.conta === c ? g.itens?.[id] : undefined;
  if (it && tirar) { delete g!.itens![id]; if (Object.keys(g!.itens!).length) lsSet(CHAVE_RASCUNHOS, g); else localStorage.removeItem(CHAVE_RASCUNHOS); }
  return it?.v;
}
/** Enviado ou descartado: some já. `enviado`: o Desfazer de um descarte nunca o traz de volta. */
export function apagarRascunho(id: string, enviado = false) {
  if (enviado) anotar(id, null, true);
  if (parada()) { pendentes.delete(id); return void doParado(id, true); }
  if (lerRascunho(id) === undefined && !pendentes.has(id)) return;
  if (!enviado) anotar(id, null);
  pendentes.set(id, null); descarregar();
}
/** Os ids vivos com este começo, o mexido por último primeiro. */
export function rascunhosCom(prefixo: string): string[] {
  const c = conta(), tudo = { ...guardados(c), ...Object.fromEntries(pendentes) } as Record<string, Item | null>, agora = Date.now();
  return Object.entries(tudo).filter((x): x is [string, Item] => x[0].startsWith(prefixo) && !!x[1] && !rascunhoVencido(x[1].em, agora))
    .sort((a, b) => b[1].em - a[1].em).map(([id]) => id);
}

// ---------- Desfazer do "Descartar" (#757) ----------
/** Tempo para o descarte terminar (a folha fecha animada antes de apagar) e até quando o Desfazer segue atento aos envios. */
const ASSENTA_MS = 500, VALE_MS = 60_000;
/** Cada mexida avisa as fotos abertas; a que venceu sai. */
type Foto = (id: string, v: unknown, enviado: boolean) => boolean;
const fotos = new Set<Foto>();
const anotar = (id: string, v: unknown, enviado = false) => fotos.forEach((f) => { if (!f(id, v, enviado)) fotos.delete(f); });
/** Foto do guardado antes de um "Descartar"; a função devolvida é o Desfazer. Repõe só o que o descarte tirou ou mudou (a 1ª mexida logo
 *  depois do toque), na mesma conta: o que foi reescrito depois fica, e o que foi enviado não volta. Devolve se algo voltou. */
export function fotografar(): () => boolean {
  const c = conta(), t0 = Date.now(), primeiro = new Map<string, string>(), enviados = new Set<string>();
  // o registro no prazo do Desfazer da Comida é envio, não rascunho: reposto, seria enviado de novo
  const antes = rascunhosCom("").filter((id) => !id.startsWith("comida:pend:")).map((id) => [id, (pendentes.get(id) ?? guardados(c)[id])!] as const);
  const foto: Foto = (id, v, enviado) => {
    const passou = Date.now() - t0;
    if (enviado) enviados.add(id); else if (passou <= ASSENTA_MS && !primeiro.has(id)) primeiro.set(id, assinatura(v));
    return passou < VALE_MS;
  };
  fotos.add(foto);
  return () => {
    fotos.delete(foto);
    if (!c || conta() !== c || marcaDeSaida() !== saidaAoAbrir) return false;
    // uma eliminação por categoria depois do toque (nesta aba ou noutra) vale também para a foto
    let repor = Object.fromEntries(antes), voltou = false;
    for (const p of lsGet<Purga[]>(PURGA, [])) if (p.em >= t0 && p.conta === c) repor = rascunhosSemCategoria(repor, p.categoria);
    for (const [id, it] of Object.entries(repor)) if (!enviados.has(id) && primeiro.get(id) === assinatura(lerRascunho(id) ?? null)) { pendentes.set(id, it); voltou = true; }
    descarregar();
    return voltou;
  };
}

// ---------- eliminação por categoria: a memória também larga o que saiu (#757) ----------
type Fica = (id: string) => boolean;
const memorias: ((fica: Fica) => void)[] = [];
/** Tela que guarda texto em memória própria: zera o que é de um rascunho que a eliminação tirou. */
export const aoEliminar = (f: (fica: Fica) => void) => void memorias.push(f);
export function esquecerDaMemoria(categoria: Categoria) {
  for (const [id, it] of pendentes) if (it) { const resto = rascunhosSemCategoria({ [id]: it }, categoria)[id]; if (resto) pendentes.set(id, resto); else pendentes.delete(id); }
  const fica: Fica = (id) => id in rascunhosSemCategoria({ [id]: { v: 0 } }, categoria);
  if (!fica("chat")) S.ui.inboxDraft = "";
  if (!fica("comida")) S.ui.foodDraft = "";
  memorias.forEach((f) => f(fica));
}
// outra aba apagou: esta esquece também, e as telas abertas remontam (o mesmo caminho do Desfazer)
if (typeof addEventListener === "function") addEventListener("storage", (e: StorageEvent) => {
  const p = e.key === PURGA ? lsGet<Purga[]>(PURGA, []).at(-1) : undefined;
  if (!p || p.conta !== conta()) return;
  esquecerDaMemoria(p.categoria); dispatchEvent(new Event("ciclo:rascunho-voltou")); commit(); // o evento de lib/erro-app/limite.tsx
});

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
  descarregar(); // o que está no aparelho é o que vai: a conta pode parar no meio do envio, e a memória some
  const enviado = assinatura(lerRascunho(id));
  void envio.then((r) => { if (r !== "erro" && (r !== "fila" || filaGravada())) apagarSeEnviado(id, (v) => assinatura(v) === enviado); }, () => {});
}
/** Saiu (ou entrou na fila): sai do aparelho se o guardado ainda é o enviado, mesmo que a conta tenha parado no envio. */
export function apagarSeEnviado<T = unknown>(id: string, ehEle: (v: T) => boolean) {
  if (ehEle((parada() ? doParado(id) : lerRascunho(id)) as T)) apagarRascunho(id, true);
}
/** Depois de um envio aceito ou posto na fila: só apaga se a fila foi mesmo gravada no aparelho (#739). */
export function apagarEnviado(id: string) { if (filaGravada()) apagarRascunho(id, true); }

aoSair(descarregar);
// voltou dias depois com a tela na memória: o vencido sai e a tela redesenha sem ele
aoVoltar(() => { if (limparVencidos()) commit(); });
