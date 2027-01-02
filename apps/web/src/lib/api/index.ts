// API + fila offline (a academia nem sempre tem sinal). Erro HTTP (com status) não vai para a fila.
import { IDADE_MINIMA } from "@ciclo/core";
import { AGORA_HEADER, APAGADO_HEADER, ENVIO_HEADER, ENVIO_TENTATIVAS, FEITA_HEADER, acertarDesvio, escreverFeita, prazoDoPedido, relogioPulou, retryAfterMs } from "@ciclo/core/envio-unico";
import type { ResumoPii } from "@ciclo/core/pii";
import { lsGet, lsSet, uid } from "../util.ts";
import { CONFERIR, aConfirmar, marcaAtual, sessaoAtual } from "../store/reter.ts";
import { SEM_REDE, erroHumano } from "../aviso/texto.ts";
import { marcaDaSaida, saidaPendente, saiuDesde } from "../saida/marca.ts";

export const SERVER = location.protocol.startsWith("http") && !/[?&]demo\b/.test(location.search);
const QK = "ciclo:v1:queue";
/** `conta` (#360): a conta de origem do item. Ele só sai com a tela nela e com ela no X-Ciclo-Conta; em outra conta fica preso na fila. */
export type Q = { method: string; path: string; body?: unknown; conta?: string; precisaFaceId?: boolean; em?: number;
  /** #740 chave do envio (a mesma em todo reenvio) */ chave?: string; /** falhas do servidor seguidas */ tentativas?: number;
  /** não tentar antes de (recuo) */ depois?: number; /** o servidor pediu espera (Retry-After) até */ aguarda?: number;
  /** o servidor recusou de vez: o motivo */ falha?: string; /** a pessoa tocou em "Tentar de novo" */ insistiu?: boolean;
  /** #739 nasceu sem se saber de quem era o aparelho: a marca daquele momento. Não sai enquanto não ganhar `conta`. */ semDono?: string | number;
  /** #739 PUT sem dono: contas que já salvaram um mais novo no mesmo endereço (para elas ele não conta nem vai) */ velho?: string[];
  /** #739 sem dono: contas que responderam "não são meus" (a pergunta some para elas) */ naoDe?: string[];
  /** #772 quando foi feita, no relógio do servidor (`em` é no do aparelho) */ feita?: number;
  /** #774 a última eliminação por categoria já aplicada a este item */ purga?: number; /** era sem dono e a pessoa disse "são meus" */ adotado?: boolean };
export const perfilDaConta = { atual: (): string | null => null };
/** Dono do item: o campo `conta` (#360) ou, no perfil de antes dele, a precondição no corpo. */
export const contaNaFila = (q: Q) => q.conta ?? (q.body as { contaEsperada?: string } | null)?.contaEsperada;
/** #360 a última conta que este aparelho abriu: dona do item enfileirado com o app aberto sem sinal (a conta ainda não carregou). */
const CK = "ciclo:v1:conta";
let ultimaConta = lsGet<string | null>(CK, null);
const lembrarConta = (c: string | null | undefined) => { if (c && c !== ultimaConta) { ultimaConta = c; lsSet(CK, c); } };
/** #668 A conta deste aparelho: a da tela ou, sem internet, a última aberta. null = nenhuma conhecida. */
export const contaDoAparelho = (): string | null => perfilDaConta.atual() ?? ultimaConta;
/** #360 409 conta_mudou de um pedido da tela: recarrega o app na conta do cookie (trocável no teste). */
export const recarga = { app: () => location.reload() };
export const escritaDePerfil = (method: string, path: string) => path === "/api/profile" && (method === "PUT" || method === "PATCH");
// ---- #772/#646 a hora de cada escrita (a regra é do core: envio-unico.ts) ----
const RELOGIO = "ciclo:v1:relogio";
/** Hora do servidor menos a deste aparelho, pelas respostas. null = nenhuma ainda. */
let desvio = lsGet<number | null>(RELOGIO, null), ultimaFeita = 0;
function acertarRelogio(r: Response, ida: number) {
  const servidor = Number(r.headers.get(AGORA_HEADER));
  if (!servidor) return;
  const novo = acertarDesvio(desvio, servidor, Date.now(), Math.ceil(ida));
  if (novo !== desvio) { desvio = novo; lsSet(RELOGIO, novo); }
}
/** `em` (relógio do aparelho) no relógio do servidor. Duas no mesmo instante saem em ordem. */
export function noServidor(em: number): number | undefined {
  if (desvio === null) return;
  const h = em + desvio;
  return (ultimaFeita = h <= ultimaFeita && ultimaFeita - h < 50 ? ultimaFeita + 1 : h);
}
type Carimbo = Pick<Q, "em" | "feita">;
/** O contador da página (performance.now) na hora do toque: diz quanto passou mesmo que o relógio do aparelho mude. Só nesta página. */
const toques = new WeakMap<Carimbo, number>();
/** A última escrita feita em cada endereço por esta página. */
const ultimas = new Map<string, Carimbo>();
/** Carimba a escrita que nasce agora. Ela é sempre mais nova que a anterior do mesmo endereço, mesmo com o relógio acertado para trás no meio. */
function carimbar<T extends Carimbo & { path: string }>(q: T, em: number): T {
  let h = noServidor(em);
  q.em = em;
  for (const a of [ultimas.get(q.path), ...queue.filter((x) => x.path === q.path)]) {
    if (!a) continue;
    if (a.em! >= q.em) q.em = a.em! + 1;
    if (h !== undefined && a.feita! >= h) h = a.feita! + 1;
  }
  if (h !== undefined) q.feita = h;
  ultimas.set(q.path, { em: q.em, feita: h });
  toques.set(q, performance.now());
  return q;
}
/** O cabeçalho que diz quando a escrita foi feita. Item de uma versão antiga sem hora nenhuma vai como 0: mais velho que tudo. */
export const carimbo = (q: Carimbo): Record<string, string> =>
  ({ [FEITA_HEADER]: escreverFeita(q.em === undefined ? { hora: 0 } : { hora: q.feita ?? (desvio === null ? undefined : q.em + desvio), espera: Date.now() - q.em }) });
export let queue: Q[] = lsGet<Q[]>(QK, []);
// #565 idade de menor guardada na fila (antes desta versão): sai do aparelho sem ser enviada, para não travar de novo uma conta
// liberada. O resto do item segue como PATCH: um PUT sem a idade apagaria a que o servidor tem.
let limpou = false;
for (const q of queue) {
  delete q.depois; if (q.tentativas! >= ENVIO_TENTATIVAS) q.tentativas = ENVIO_TENTATIVAS - 1; // #740 app reaberto: mais uma chance, sem esperar o recuo de antes
  const d = escritaDePerfil(q.method, q.path) ? (q.body as { data?: { age?: number } } | undefined)?.data : undefined;
  if (d && d.age! > 0 && d.age! < IDADE_MINIMA) { delete d.age; q.method = "PATCH"; limpou = true; }
}
if (limpou) lsSet(QK, queue);
const listeners = new Set<() => void>();
export const onQueue = (f: () => void) => { listeners.add(f); return () => listeners.delete(f); };
/** #740 Escritas no ar (envio → promessa do fim). Ficam gravadas no aparelho junto da fila: o app morto no meio as acha ao reabrir. */
const noAr = new Map<Q, Promise<void>>();
const idDe = (q: Q) => q.chave ?? `${q.method} ${q.path} ${q.em} ${q.conta}`;
/** #740 O que esta aba já viu gravado. Era visto e sumiu do aparelho: outra aba concluiu (ou a pessoa saiu), então sai daqui também. */
let vistos = new Set(queue.map(idDe));
/** Acerta a fila desta aba com o aparelho. Devolve o que é só de outra aba. */
export function conferirFila(): Q[] {
  const disco = lsGet<Q[]>(QK, []), ids = new Set(disco.map(idDe)), foi = (q: Q) => vistos.has(idDe(q)) && !ids.has(idDe(q));
  for (let i = queue.length; i--;) if (foi(queue[i]!)) queue.splice(i, 1);
  for (const q of [...noAr.keys()]) if (foi(q)) noAr.delete(q);
  for (const q of [...queue, ...noAr.keys()]) { // #739 o que a outra aba já soube do item (dono, coberto, "não são meus") a cópia daqui não desfaz (sem conta e sem o campo é o item antigo, ainda sem resposta: #619)
    const d = disco.find((x) => idDe(x) === idDe(q));
    if (!d) continue;
    if (q.semDono !== undefined && d.semDono === undefined && d.conta) { q.conta = d.conta; delete q.semDono; }
    if (d.purga && d.purga > (q.purga ?? 0)) { q.body = d.body; q.purga = d.purga; } // #774 outra aba apagou uma categoria: o dado não volta pela cópia daqui
    for (const k of ["velho", "naoDe"] as const) if (d[k]) q[k] = [...new Set([...(q[k] ?? []), ...d[k]!])];
  }
  return disco.filter((q) => !vistos.has(idDe(q)));
}
function gravarFila() {
  const alheios = conferirFila(), meus = [...queue, ...noAr.keys()];
  lsSet(QK, alheios.length ? [...alheios, ...meus].sort((a, b) => (a.em ?? 0) - (b.em ?? 0)) : meus);
  const ids = new Set(lsGet<Q[]>(QK, []).map(idDe)); // o aparelho pode ter recusado gravar
  vistos = new Set(meus.map(idDe).filter((x) => ids.has(x)));
}
/** #740 A pessoa saiu: nada do que estava na fila ou no ar volta para o aparelho. */
export function esvaziarFila() { queue.length = 0; noAr.clear(); vistos = new Set(); }
/** A fila mudou: grava no aparelho e avisa a tela (quem mexe nela fora daqui, como o apagar de uma categoria #619, chama). */
export const changed = () => { gravarFila(); listeners.forEach((f) => f()); };
/** #740 Falhou vezes demais para tentar sozinho: espera a rede, o app voltar ou o toque. */
export const parado = (q: Q) => (q.tentativas ?? 0) >= ENVIO_TENTATIVAS;
let enviando = false;
export const marcarEnviando = (v: boolean) => { if (v !== enviando) { enviando = v; listeners.forEach((f) => f()); } };
/** #740 O item é da conta deste aparelho? O das outras fica guardado, sem contar na tela nem sair pelo toque desta. */
export const destaConta = (q: Q) => {
  if (q.semDono !== undefined) return true; // #739 de quem não se sabe: conta como esperando até virar pergunta
  const retida = filaRetida(), c = perfilDaConta.atual() ?? (retida ? null : ultimaConta);
  return c ? (contaNaFila(q) ?? c) === c : !retida || contaNaFila(q) === undefined; // retido sem conta na tela: o que tem dono é de outro
};
/** #739 Passou por entrar ou nasceu sessão e o servidor ainda não disse a conta: nada da fila sai e a última conta não vira dona de
 *  nada. A administração não pede /api/state (nunca confirma) e não tem treino: segue como antes. */
export const filaRetida = () => aConfirmar() && !souContaAdmin();
/** #739 Houve sessão nova (outra aba) depois que esta página abriu: o que ela lembra da conta não vale mais. */
let sessaoDaPagina = sessaoAtual();
const atrasada = () => sessaoAtual() !== sessaoDaPagina;
/** O login foi nesta página, ou o servidor acabou de dizer a conta a ela. */
export function paginaEmDia(conta?: string) { sessaoDaPagina = sessaoAtual(); lembrarConta(conta); }
/** #739 A escrita feita agora, com a rede, pode ir direto? Retido ou atrasado não se sabe de quem é o aparelho: só guarda. */
export const podeSairAgora = () => !filaRetida() && !atrasada();
/** A conta que o servidor confirmou a esta página, sem retenção nem sessão nova depois. null na administração. */
const contaConfirmada = () => (filaRetida() || souContaAdmin() || atrasada() ? null : perfilDaConta.atual());
/** Dono do item que nasce (tabela do ADR-0026): a conta da tela; sem ela, a última deste aparelho (#360), salvo quando não se sabe. */
const donoDoItem = (conta: string | null): Pick<Q, "conta" | "semDono"> =>
  conta ? { conta } : atrasada() ? { semDono: 1 } : filaRetida() ? { semDono: marcaAtual() ?? 1 } : ultimaConta ? { conta: ultimaConta } : { semDono: 1 };
/** #739 O servidor disse a conta e a marca saiu: o que nasceu sob a mesma sessão nova é dela, e a fila volta a andar. O sem dono de
 *  qualquer outra origem fica para a pergunta. */
export function liberarFila(conta: string, marca: unknown) {
  const outros = conferirFila().filter((q) => q.semDono !== undefined); // gravados por outra aba depois que esta abriu
  for (const q of outros) vistos.add(idDe(q));
  queue.push(...outros);
  if (typeof marca === "string") for (const q of queue) if (q.semDono === marca && !q.velho?.includes(conta)) { q.conta = conta; delete q.semDono; }
  changed();
  if (queue.length) void import("./fila.ts").then((m) => m.contaPronta(queue, changed), () => {});
}
/** #739 Os sem dono que pedem a resposta desta conta. Vazio retido, sem conta confirmada e na administração. Fica de fora o que ela
 *  já cobriu com um mais novo e o que ela disse não ser dela. */
export function orfaos(): Q[] {
  const conta = contaConfirmada();
  if (!conta) return [];
  conferirFila(); // outra aba pode ter respondido, enviado ou coberto
  return queue.filter((q) => q.semDono !== undefined && !q.velho?.includes(conta) && !q.naoDe?.includes(conta));
}
/** "São meus": ganham a conta confirmada e saem pela fila, cada um com a sua chave. Devolve quantos. */
export function enviarOrfaos(): number {
  const meus = orfaos(), conta = contaConfirmada();
  if (!conta || !meus.length) return 0;
  for (const q of meus) { q.conta = conta; q.adotado = true; delete q.semDono; }
  changed();
  void flush().catch(() => {});
  return meus.length;
}
/** A pessoa descartou o que a pergunta mostrava. Recarrega: a tela podia mostrar algum como feito. */
export function descartarOrfaos() {
  const fora = new Set(orfaos());
  if (!fora.size) return;
  queue.splice(0, queue.length, ...queue.filter((q) => !fora.has(q))); changed(); recarga.app();
}
/** "Não são meus": nada sai nem é apagado; a pergunta só some para esta conta. Devolve o Desfazer. */
export function naoSaoMeus(): (() => void) | undefined {
  const conta = contaConfirmada();
  if (!conta) return;
  const deles = orfaos(), ids = new Set(deles.map(idDe));
  for (const q of deles) q.naoDe = [...(q.naoDe ?? []), conta];
  changed();
  return () => {
    // o aparelho sai primeiro: juntar com o que está gravado (conferirFila) traria o "não são meus" de volta
    const disco = lsGet<Q[]>(QK, []);
    for (const q of [...disco, ...queue]) if (ids.has(idDe(q))) q.naoDe = q.naoDe?.filter((c) => c !== conta);
    lsSet(QK, disco); changed();
  };
}
/** #739 O registro que esperou na fila chegou ao servidor: quem o pôs lá recebe a resposta (o id definitivo). */
const entregas = new Set<(body: unknown, resposta: unknown) => void>();
export const aoEntregar = (f: (body: unknown, resposta: unknown) => void) => { entregas.add(f); };
export const entregue = (body: unknown, resposta: unknown) => entregas.forEach((f) => f(body, resposta));
/** #739 Tudo o que está na fila desta aba foi mesmo gravado no aparelho (armazenamento cheio deixa só na memória). */
export const filaGravada = () => queue.every((q) => vistos.has(idDe(q)));
let recusou = false; // a última saída da fila foi uma recusa (aparência, plano trocado): não é "Tudo enviado"
export const marcarRecusa = (v: boolean) => { recusou = v; };
/** #740 Para a peça de conexão, só desta conta: a fila está saindo agora? Quantos itens há, quantos precisam da pessoa, quantos o servidor recusou? */
export const estadoDaFila = () => {
  // com a conta confirmada o sem dono não é pendência: ou vira pergunta, ou fica guardado sem contar
  const pergunta = orfaos().length, confirmada = contaConfirmada(), q = queue.filter((x) => destaConta(x) && !(confirmada && x.semDono !== undefined));
  return { enviando, recusou, total: q.length, falhas: q.filter((x) => x.falha || parado(x)).length, recusados: q.filter((x) => x.falha).length, orfaos: pergunta };
};

// #114 quem quiser saber que uma escrita deste aparelho foi aceita pelo servidor (o atualizador confere a versão da conta)
let ouveEscrita: () => void = () => {};
export const onEscrita = (f: () => void) => { ouveEscrita = f; };

/** Erro HTTP do servidor. `message` já é a frase para a pessoa (mapa único em lib/aviso/mapa.ts, #452); em 5xx ela traz o "código ABC123" do log do Worker. */
export class HttpError extends Error {
  status: number; data: unknown; /** #740 Retry-After, em ms */ espera = 0;
  constructor(msg: string, status: number, data: unknown) { super(msg); this.status = status; this.data = data; }
}

export function api<T = any>(method: string, path: string, body?: unknown, raw?: Blob, conta = perfilDaConta.atual(), chave?: string, feita?: Carimbo): Promise<T> {
  const quando = method === "GET" ? undefined : feita ?? carimbar<Carimbo & { path: string }>({ path }, Date.now()); // #772 a hora é a deste toque, não a de quando sair
  // #740 a foto leva a chave do próprio conteúdo: tentar de novo depois de uma resposta perdida não duplica
  const ir = async () => requisitar<T>(method, path, body, raw, conta, false, raw && path.startsWith("/api/media") ? await import("./fila.ts").then((m) => m.chaveDoArquivo(path, raw)) : chave, quando);
  // #626 saída pendente: o logout vem antes de qualquer dado (lib/saida/concluir.ts)
  if (saidaPendente()) return import("../saida/concluir.ts").then((m) => m.depoisDaSaida(path, ir, HttpError));
  if (escritaDePerfil(method, path)) return import("./perfil.ts").then(({ serializarPerfil }) => serializarPerfil(conta, body, ir, queue.includes(feita as Q)));
  return ir();
}

/** #348 Releitura silenciosa (faixa viva de Pessoas): um 401/aceite vem como erro para a tela decidir; o app NÃO vai para #entrar sem ação da pessoa. */
export const apiQuieto = <T = any>(method: string, path: string): Promise<T> => requisitar<T>(method, path, undefined, undefined, perfilDaConta.atual(), true);

// #237 O Face ID de novo (/auth/reauth) gira o token. Nenhum pedido repete depois de um 401. Dois Face ID da mesma sessão: o perdedor
// recebe 409 sessao_girada, que só vale como Face ID feito com prova (abaixo); sem ela, sobe como "tente de novo".
let giros = 0;
const girando = new Set<Promise<void>>();
/** Houve Face ID com sucesso nesta aba desde `g0`? Espera antes os que ainda não voltaram (o Set-Cookie chega com a resposta). */
async function girouDesde(g0: number) { await esperaGiros(); return giros !== g0; }
const esperaGiros = () => Promise.all([...girando]);
/** O cookie atual é da conta aberta no app? Consulta direta (sem ir para #entrar); qualquer dúvida = não. Só decide navegação e
 *  aviso: a ação seguinte não confia nesta resposta (#322: ela leva a conta no X-Ciclo-Conta e o servidor recusa outra, 409 conta_mudou). */
async function mesmaConta() {
  const id = perfilDaConta.atual();
  if (!id) return false;
  try {
    const x = await fetch("/api/account", { credentials: "same-origin" });
    return x.ok && ((await x.json()) as { account?: { id?: string } } | null)?.account?.id === id;
  } catch { return false; }
}

/** #322 Texto do pedido recusado porque outra aba girou o cookie desta sessão (ele segue válido): não repete, não vai para #entrar. */
export const SESSAO_RENOVADA_MSG = "A sessão foi renovada em outra aba. Tente de novo.";

async function requisitar<T>(method: string, path: string, body?: unknown, raw?: Blob, conta?: string | null, quieto = false, chave?: string, feita?: Carimbo): Promise<T> {
  const g0 = giros, t0 = performance.now(), d0 = Date.now();
  lembrarConta(conta);
  // #322 todo pedido leva a conta aberta no app: a ação que pede Face ID (e o próprio Face ID) só vale para ela no servidor
  const quem: Record<string, string> = conta ? { "X-Ciclo-Conta": conta } : {};
  if (chave) quem[ENVIO_HEADER] = chave; // #740
  if (feita) Object.assign(quem, carimbo(feita));
  const hora = feita?.feita;
  const semRede = () => erroHumano(new TypeError(SEM_REDE));
  const pedido = fetch(path, {
    method, credentials: "same-origin",
    headers: raw ? { "Content-Type": raw.type, ...quem } : body ? { "Content-Type": "application/json", ...quem } : quem,
    body: raw ?? (body ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout?.(prazoDoPedido(path, !!raw)), // #740 rede morta tem prazo
  });
  if (path === "/auth/reauth") {
    const fim: Promise<void> = pedido.then((x) => { if (x.ok) giros++; }, () => {}).finally(() => girando.delete(fim));
    girando.add(fim);
  }
  const r = await pedido.catch(() => { throw semRede(); }); // #452 sem rede: frase pronta (não o "Failed to fetch" do navegador); não é HttpError, então vai para a fila
  const ida = performance.now() - t0;
  if (relogioPulou(Date.now() - d0, ida) !== 1) acertarRelogio(r, ida); // o celular dormiu com a resposta a caminho: ela já não diz a hora de agora
  const data = r.headers.get("Content-Type")?.includes("json") ? await r.json().catch(() => { throw semRede(); }) : null; // #740 resposta cortada no meio = não sabemos: vale como sem rede
  if (r.ok && !data && method !== "GET" && path.startsWith("/api/")) throw semRede(); // #740 a página de login do Wi-Fi responde 200: não é o nosso servidor
  // #646 o servidor tirou dado de uma categoria apagada depois desta escrita
  const apagadas = r.headers.get(APAGADO_HEADER);
  if (apagadas || data?.code === "categoria_apagada") {
    // o relógio do aparelho já estava errado no toque: uma escrita de agora pareceu antiga. Com a hora certa, vai de novo uma vez. Se ele
    // mudou depois do toque, a hora certa não se sabe: fica a recusa
    const toque = feita && toques.get(feita), passou = performance.now() - (toque ?? 0);
    const certa = toque !== undefined && desvio !== null && passou < 60_000 && !relogioPulou(Date.now() - feita!.em!, passou) ? feita!.em! + desvio : 0;
    if (!r.ok && hora !== undefined && certa > hora + 1000) return requisitar<T>(method, path, body, raw, conta, quieto, chave, { em: feita!.em, feita: certa });
    void import("./releitura.ts").then((m) => m.perdeu(r.ok && apagadas, conta), () => {});
  }
  // 409 sessao_girada: outro Face ID desta sessão ganhou a corrida. Vale como feito só se ele foi DESTA aba (a resposta dele, com o
  // cookie novo, já chegou ou é esperada aqui) E o cookie atual é da mesma conta aberta no app; senão, "tente de novo".
  if (path === "/auth/reauth" && r.status === 409 && data?.code === "sessao_girada" && await girouDesde(g0) && await mesmaConta()) return data as T;
  // #54: sessão ausente/vencida em /api → tela #entrar (volta para a rota de origem depois do login)
  // #62: app fechado há mais de 7 dias → Face ID de novo; termos/privacidade em versão nova → aceite antes de usar
  // #322 401 entrar com o cookie atual ainda valendo para a mesma conta = outra aba girou a sessão no meio (corrida entre abas). O pedido
  // NÃO repete (#237: o servidor não o executou, mas quem decide repetir é a tela ou a fila) e o app não vai para #entrar.
  if (r.status === 401 && data?.code === "entrar" && await esperaGiros().then(mesmaConta)) throw new HttpError(SESSAO_RENOVADA_MSG, 401, { code: "sessao_renovada" });
  if (!quieto && r.status === 401 && (data?.code === "entrar" || data?.code === "faceid")) paraEntrar(data.code === "faceid" ? "faceid" : undefined);
  if (!quieto && r.status === 403 && data?.code === "aceite") paraEntrar("aceite");
  if (contaPresa(r.status, data)) { marcarLocal(data.code === "conta_revisao" || "carencia"); if (!quieto) paraEntrar("revisao"); } // #565 #620
  if (r.ok && (path.startsWith("/api/state") || (path === "/api/account" && data?.emRevisao === false && !data.carenciaAte && !data.bloqueadoAte))) marcarLocal(false); // #565 liberada
  if (r.ok && queue.length && path.startsWith("/api/state")) void import("./fila.ts").then((m) => m.contaPronta(queue, changed), () => {}); // #740
  if (r.status === 403 && data?.code === "conta_admin") { marcarPapel(true); paraAdministracao(); } // #287 a conta de administração não tem treino: vai para Pessoas
  if (r.ok && method === "POST" && /^\/auth\/(logout|login|register|recover)$/.test(path)) { marcarPapel(data?.papel === "owner"); marcarLocal(false); } // #268 sessão nova (ou saída): a revisão se descobre de novo; #311 o papel vem junto
  if (r.ok && data?.account?.role && (path === "/api/account" || path.startsWith("/api/state"))) marcarPapel(data.account.role === "owner"); // #311
  // #360 a tela ainda mostra a conta que saiu (login em outra aba): o servidor não gravou; recarrega na conta do cookie. Item da fila
  // de outra conta (ou com a tela sem conta carregada) não recarrega: ele só fica preso à conta de origem, sem laço de recargas.
  if (r.status === 409 && data?.code === "conta_mudou" && conta && conta === perfilDaConta.atual()) recarga.app();
  if (!r.ok) {
    // #452 o mapa baixa só quando um pedido falha; se nem ele baixar, é falta de sinal
    const m = await import("../aviso/mapa.ts").catch(() => null);
    throw Object.assign(new HttpError(m ? m.mensagem(r.status, data) : SEM_REDE, r.status, data), { espera: retryAfterMs(r.headers.get("Retry-After")) });
  }
  // #166 o servidor tirou dado pessoal do texto livre (só total e tipos): aviso curto pelo mesmo canal do toast.
  // O filtro (core/pii) baixa só aqui ou na tela de exames, fora do JS inicial.
  const pii = (data as { pii?: ResumoPii } | null)?.pii;
  if (pii && pii.total > 0) await import("@ciclo/core/pii").then((m) => { const a = m.avisoPii(pii); if (a) onHttpError(a); }, () => {});
  if (method !== "GET" && method !== "HEAD" && path.startsWith("/api/")) ouveEscrita(); // /auth e /oauth não sobem a versão da conta
  return data as T;
}

/** #633 Rotas que abrem sem sessão: nelas o app não busca dado nenhum. */
export const rotaPublica = (h = location.hash) => /^#(entrar|convite|privacidade|termos|seguranca|pedido)\b/.test(h);

/** Vai para #entrar guardando a rota atual em ?volta= (não repete se já está lá). #62: convite, termos, privacidade e segurança abrem sem
 *  sessão (#620: e a consulta do pedido). "revisao" = conta presa: abre a tela do motivo que está valendo. */
export function paraEntrar(modo?: "faceid" | "aceite" | "revisao" | "carencia") {
  if (modo === "revisao" && emRevisao === "carencia") modo = emRevisao;
  const h = location.hash, noEntrar = /^#entrar\b/.test(h);
  // #565 a conta presa (revisão ou carência) passa por cima de outro modo do #entrar (ex.: a conta foi marcada durante o re-aceite)
  if (/^#(convite|termos|privacidade|seguranca|pedido)\b/.test(h) || (noEntrar && (!/^[rc]/.test(modo!) || h.includes("modo=" + modo)))) return;
  const volta = noEntrar ? new URLSearchParams(h.split("?")[1]).get("volta") || "#hoje" : h && h !== "#" ? h : "#hoje";
  location.hash = "#entrar?" + (modo ? `modo=${modo}&` : "") + "volta=" + encodeURIComponent(volta);
}

/** #565 Conta em revisão: o app só mostra a tela da revisão (o servidor barra o resto). No aparelho fica só a marca, sem idade, para
 *  o aviso aparecer também sem rede (nunca o treino salvo); sai quando a conta é liberada ou a pessoa sai. */
const RVK = "ciclo:v1:revisao";
// #620 "carencia" = marcada para ser apagada ou bloqueada a pedido: a mesma trava no app, com outra tela
type Presa = boolean | "carencia";
let emRevisao = lsGet<Presa>(RVK, false);
const marcarLocal = (v: Presa) => { if (v !== emRevisao) { emRevisao = v; lsSet(RVK, v); } };
export const souContaEmRevisao = () => !!emRevisao;
const contaPresa = (status: number, data: unknown) => status === 423 && /^conta_/.test((data as { code?: string } | null)?.code!);
export const ehContaEmRevisao = (e: unknown) => e instanceof HttpError && contaPresa(e.status, e.data);

/** #268/#311 Conta de administração: o app só mostra a administração e não busca dado de treino. Quem diz é o servidor (login, cadastro,
 *  recuperação e /api/account); o aparelho lembra, para abrir sem pedir o treino. O 403 conta_admin fica de reserva. Só a marca, sem dado. */
const PAPEL = "ciclo:v1:admin";
let contaAdmin = lsGet<boolean>(PAPEL, false) === true;
const marcarPapel = (v: boolean) => { if (v !== contaAdmin) { contaAdmin = v; lsSet(PAPEL, v); } };
export const souContaAdmin = () => contaAdmin;
/** #311 Arranque num aparelho marcado: confere o papel em /api/account em vez de pedir o treino. false = a sessão é de treino (carregue);
 *  sem rede vale a marca; 401 sobe (o api() já abriu o #entrar). */
export async function abrirAdministracao(): Promise<boolean> {
  let aceite = false;
  try {
    aceite = !!(await api<{ aceitePendente?: boolean }>("GET", "/api/account")).aceitePendente;
    if (!contaAdmin) return false;
  } catch (e) { if (e instanceof HttpError && e.status === 401) throw e; }
  if (aceite) paraEntrar("aceite"); else paraAdministracao();
  return true;
}
export const ehContaAdmin = (e: unknown) => e instanceof HttpError && e.status === 403 && (e.data as { code?: string } | null)?.code === "conta_admin";
/** #234/#287 Abre Conta → Pessoas. Fica onde está nas telas que abrem sem sessão (convite, entrar, termos, privacidade, segurança) e nas
 *  da própria Conta, que a administração usa. */
export function paraAdministracao() {
  if (/^#(convite|entrar|termos|privacidade|seguranca|pedido|conta)\b/.test(location.hash)) return;
  location.hash = "#conta/pessoas";
}

let onHttpError: (msg: string, e?: HttpError) => void = () => {}; // mensagem curta na tela (toast): erro HTTP (com `e`) e aviso de dado pessoal removido
export const setHttpErrorHandler = (f: (msg: string, e?: HttpError) => void) => { onHttpError = f; };
/** Aviso curto pelo mesmo canal. */
export const avisar = (msg: string) => onHttpError(msg);
/** #740 Recusa de um item da fila: a pessoa fica sabendo pelo mesmo aviso. */
export const avisarRecusa = (e: HttpError) => onHttpError(e.message, e);

/** #740 A série que o servidor respondeu sem gravar (treino terminado) é recusa, na hora ou pela fila: a pessoa precisa saber. */
export function conferirSerie(method: string, path: string, r: unknown) {
  if ((r as { saved?: boolean } | null)?.saved === false && method === "POST" && path.endsWith("/sets")) throw new HttpError("Uma série não entrou: o treino já tinha terminado ou mudou em outro aparelho.", 422, null);
}
/** Grava no servidor; sem rede (ou com o servidor fora, #740), entra na fila e sai quando voltar: devolve null. No demo, não faz nada.
 *  #740 A escrita vai para o aparelho ANTES de sair, com a chave do envio: interromper em qualquer ponto não perde nem duplica. */
export async function send<T = any>(method: string, path: string, body?: unknown, conta = perfilDaConta.atual(), em = Date.now()): Promise<T | null> {
  if (!SERVER) return null;
  const perfil = escritaDePerfil(method, path); // #630 `em` é a hora deste envio: a falha pode demorar
  // #360 sem a conta da tela (aberto sem sinal): a última deste aparelho
  const item = carimbar<Q>({ method, path, body: perfil ? { ...(body as object), contaEsperada: conta } : body, ...donoDoItem(conta), ...(perfil ? {} : { chave: uid() }) }, em);
  // #739 sem dono e sem poder sair agora: só guarda. Sem conta conhecida mas sem retenção, a escrita direta segue (quem está no
  // aparelho é a sessão de agora); se cair na fila, fica sem dono.
  if (!perfil && item.semDono !== undefined && !podeSairAgora()) { if (!saidaPendente()) { queue.push(item); changed(); } return null; }
  let fim = () => {}, fila: typeof import("./fila.ts") | undefined;
  const saida = marcaDaSaida(), saindo = !!saidaPendente(); // #626 com a saída pendente, nada da pessoa volta para o aparelho
  // o perfil não é gravado antes: tem rascunho próprio, e a idade de um menor não pode ficar no aparelho (#565)
  if (!perfil && !saindo) { noAr.set(item, new Promise((r) => { fim = r; })); gravarFila(); }
  const pousou = () => { if (noAr.delete(item)) gravarFila(); fim(); };
  try {
    if (perfil && !conta) throw new HttpError("Reabra o perfil para confirmar a conta.", 409, null);
    fila = await import("./fila.ts");
    await flush();
    await fila.minhaVez(item, queue, noAr);
    if (item.semDono !== undefined && !podeSairAgora()) throw new Error("sem dono"); // #739 alguém entrou nas esperas: fila, não a sessão dele
    const r = await api<T>(method, path, body, undefined, item.conta ?? null, item.chave, item); // sempre com o dono do item
    conferirSerie(method, path, r);
    pousou();
    if (fila.superar(item, queue)) changed();
    return r;
  } catch (e) {
    if (e instanceof HttpError && !fila?.guardar(item, e)) {
      pousou();
      // #398 reauth da aparência: a tela faz o Face ID (comFaceId) e tenta de novo; o toast de erro antes dele só confunde
      // #638 plano da sessão recusado (mudou em outro aparelho): o aviso fica só no treino (`planoQueVence`), sem o toast com "Recarregar"
      const code = (e.data as { code?: string } | null)?.code, planoMudou = code === "plano_mudou" && /^\/api\/sessions\/[^/]+\/plan$/.test(path);
      if (!ehContaEmRevisao(e) && !planoMudou && !(path === "/api/preferencias" && code === "reauth")) onHttpError(e.message, e);
      throw e;
    }
    conferirFila();
    const meu = perfil || noAr.delete(item); fim();
    if (saindo || saiuDesde(saida) || !meu) return null; // a pessoa saiu, ou outra aba já mandou este
    queue.push(item); changed(); fila?.agendar(queue, changed); return null;
  }
}
/** Põe a escrita direto na fila offline (persistida no ato; sai quando a rede volta). Para quem não pode esperar a rede, como o `pagehide`.
 *  #740 Devolve o item (com a chave), ou null se a pessoa está saindo. */
export function enfileirar(method: string, path: string, body: unknown, conta = perfilDaConta.atual()): Q | null {
  if (saidaPendente()) return null;
  const item = carimbar<Q>({ method, path, body, ...donoDoItem(conta), chave: uid() }, Date.now());
  queue.push(item); changed();
  void import("./fila.ts").then((m) => m.agendar(queue, changed), () => {});
  return item;
}
/** #740 O servidor confirmou um item por fora da fila (o keepalive do `pagehide`). */
export function concluir(item: Q) { const i = queue.indexOf(item); if (i >= 0) { queue.splice(i, 1); changed(); } }
/** #622 Corrige o perfil que ainda espera na fila desta conta (o valor errado não volta quando o sinal voltar). */
export function corrigirFilaDePerfil(conta: string, corrigir: (data: Record<string, unknown>) => void) {
  for (const q of queue) {
    const data = (q.body as { data?: Record<string, unknown> } | null)?.data;
    if (data && escritaDePerfil(q.method, q.path) && contaNaFila(q) === conta) corrigir(data);
  }
  changed();
}
export function flush(soPerfilDaConta?: string | null): Promise<void> {
  return import("./fila.ts").then(({ limparFila }) => limparFila(queue, changed, soPerfilDaConta));
}
/** #740 "Tentar de novo": tudo o que espera sai agora, inclusive o recusado. */
export const tentarDeNovo = (): Promise<void> => import("./fila.ts").then((m) => m.insistir(queue, changed)).catch(() => {});
/** #740 A pessoa desistiu do que o servidor recusou. Recarrega: a tela ainda mostrava o registro como feito. */
export function descartarRecusados() {
  const fica = queue.filter((q) => !q.falha || !destaConta(q));
  if (fica.length === queue.length) return;
  queue.splice(0, queue.length, ...fica); changed(); recarga.app();
}
// #740 outra aba mexeu na fila
addEventListener("storage", (e) => {
  if (e?.key === QK) { conferirFila(); listeners.forEach((f) => f()); }
  if (e?.key === CONFERIR && !e.newValue && queue.length) void import("./fila.ts").then((m) => m.agendar(queue, changed), () => {}); // #739 outra aba soltou a marca
});
addEventListener("online", () => { if (queue.length) import("./fila.ts").then((m) => m.retomar(queue, changed)).catch(() => {}); changed(); });
addEventListener("offline", changed);
