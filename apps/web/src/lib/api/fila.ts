import { ENVIO_TENTATIVAS, ENVIO_VALIDADE_MS, destinoDoEnvio, dependeDe, impressaoDoEnvio, recuoDoEnvio } from "@ciclo/core/envio-unico";
import { uid } from "../util.ts";
import { api, avisarRecusa, contaNaFila, escritaDePerfil, HttpError, marcarEnviando, parado, perfilDaConta, rotaPublica } from "./index.ts";
import type { Q } from "./index.ts";

const APARENCIA = "/api/preferencias";
/** Perfil e aparência têm tela própria para o erro e tentam a cada chamada: o recuo só vale para o relógio. */
const temTela = (q: Q) => escritaDePerfil(q.method, q.path) || q.path === APARENCIA;
const codigo = (e: HttpError) => (e.data as { code?: string } | null)?.code;

// Drenagens com o mesmo escopo compartilham a promessa. Escopos diferentes aguardam para não repetir itens.
let ultima: { conta?: string | null; tarefa: Promise<void> } | undefined;
export function limparFila(fila: Q[], mudou: () => void, soPerfilDaConta?: string | null): Promise<void> {
  if (ultima && ultima.conta === soPerfilDaConta) return ultima.tarefa;
  const anterior = ultima?.tarefa.catch(() => {});
  const tarefa = Promise.resolve(anterior).then(() => enviarItens(fila, mudou, soPerfilDaConta)).finally(() => {
    if (ultima?.tarefa === tarefa) ultima = undefined;
    marcarEnviando(false); agendar(fila, mudou);
  });
  ultima = { conta: soPerfilDaConta, tarefa };
  return tarefa;
}

// ---- #740 quando cada item sai (a regra é do core: envio-unico.ts, ADR-0026) ----
let quedas = 0; // quedas de rede seguidas
/** Item em que a rede caiu: na próxima vez vai depois dos independentes, para um pedido que sempre trava não prender a fila. */
let caiu = new WeakSet<Q>();
/** Itens que dependem da conta (entrar, aceitar, liberar): sem relógio, senão ficariam perguntando para sempre. */
let daConta = new WeakSet<Q>();
/** Alguém mais velho, de quem este depende, ainda está na fila? O recusado não segura ninguém: não vai ser gravado. */
const presoPor = (item: Q, antes: Q[]) => antes.some((a) => !a.falha && !a.precisaFaceId && dependeDe({ ...item, conta: contaNaFila(item) }, { ...a, conta: contaNaFila(a) }));
/** Até quando o servidor pediu para esta conta esperar (Retry-After). */
const esperaDaConta = (fila: Q[], conta?: string) => Math.max(0, ...fila.filter((q) => contaNaFila(q) === conta).map((q) => q.aguarda ?? 0));

/** Escrita direta: espera as que estão no ar e vêm antes. Se ficou alguém na frente, ou o servidor pediu espera, lança e ela entra na fila. */
export async function minhaVez(item: Q, fila: Q[], noAr: Map<Q, Promise<void>>) {
  const voando = [...noAr.keys()], i = voando.indexOf(item), antes = i < 0 ? voando : voando.slice(0, i); // o perfil não entra em noAr
  await Promise.all(antes.filter((a) => presoPor(item, [a])).map((a) => noAr.get(a)));
  if (presoPor(item, fila) || Date.now() < esperaDaConta(fila, item.conta)) throw new Error("atrás na fila");
}

/** O registro novo entrou: a versão antiga e recusada dele não pode voltar por cima no "Tentar de novo". Devolve se tirou alguma. */
export function superar(item: Q, fila: Q[]): boolean {
  if (item.method === "POST") return false;
  const velhas = fila.filter((q) => q !== item && q.falha && q.method !== "POST" && q.path === item.path && contaNaFila(q) === contaNaFila(item));
  for (const q of velhas) fila.splice(fila.indexOf(q), 1);
  return velhas.length > 0;
}

function anotarFalha(item: Q, e: HttpError) {
  item.tentativas = (item.tentativas ?? 0) + 1;
  if (e.status === 429) item.tentativas = Math.min(item.tentativas, ENVIO_TENTATIVAS - 1); // limite de uso passa: não conta para parar
  if (e.espera) item.aguarda = Date.now() + e.espera; // o tempo que o servidor pediu vale no lugar do nosso
  else item.depois = Date.now() + recuoDoEnvio(item.tentativas);
}
/** Resposta de erro de uma escrita direta: true = guarda na fila (falha passageira ou da conta). Perfil e aparência têm tela própria para o
 *  erro; conta trocada recarrega o app (#360) e saída pendente não guarda nada (#626). */
export function guardar(item: Q, e: HttpError): boolean {
  const d = destinoDoEnvio(item.method, e.status, codigo(e));
  if (temTela(item) || d === "feito" || d === "recusado" || /^(conta_mudou|saindo|reauth)$/.test(codigo(e) ?? "")) return false;
  if (d === "tentar") anotarFalha(item, e); else daConta.add(item);
  return true;
}

let relogio: ReturnType<typeof setTimeout> | undefined;
/** O app voltou para a frente. É o ÚNICO ponto da fila que sabe disso: a porta lib/ciclo-vida (#739) entra aqui. */
const aoVoltarOApp = (f: () => void) => document.addEventListener("visibilitychange", () => { if (!document.hidden) f(); });
let ouvindo = false;
/** A próxima tentativa sozinha, na hora do item que vence primeiro. Quem depende da pessoa ou da conta não entra na conta. */
export function agendar(fila: Q[], mudou: () => void) {
  clearTimeout(relogio);
  if (fila.length && !ouvindo) { ouvindo = true; aoVoltarOApp(() => { retomar(fila, mudou).catch(() => {}); }); } // só quem já teve algo pendente ouve
  const atual = perfilDaConta.atual(), agora = Date.now();
  const horas = fila.filter((q) => !q.falha && !parado(q) && !q.precisaFaceId && !daConta.has(q) && (!atual || (contaNaFila(q) ?? atual) === atual))
    .map((q) => Math.max(q.depois ?? (q.aguarda ? 0 : agora + recuoDoEnvio(quedas)), q.aguarda ?? 0));
  if (!horas.length) return;
  relogio = setTimeout(() => { limparFila(fila, mudou).catch(() => {}); }, Math.min(3_600_000, Math.max(500, Math.min(...horas) - agora)));
  (relogio as { unref?: () => void }).unref?.(); // só no teste (Node)
}
/** Os dados da conta carregaram (abriu, entrou, foi liberada): quem esperava por ela sai em instantes. */
export function contaPronta(fila: Q[], mudou: () => void) { daConta = new WeakSet(); agendar(fila, mudou); }
/** A rede ou o app voltou: o recuo zera e quem tinha parado ganha mais uma chance. A espera pedida pelo servidor continua valendo. */
export async function retomar(fila: Q[], mudou: () => void) {
  if (!fila.length || rotaPublica()) return; // #633 tela sem sessão não busca nem manda dado
  for (const q of fila) { delete q.depois; if (q.tentativas && parado(q)) q.tentativas--; }
  return limparFila(fila, mudou);
}
/** A pessoa tocou em "Tentar de novo". */
export async function insistir(fila: Q[], mudou: () => void) {
  await ultima?.tarefa.catch(() => {});
  for (const q of fila) { if (q.falha || parado(q)) q.insistiu = true; delete q.falha; delete q.depois; delete q.aguarda; delete q.tentativas; }
  await limparFila(fila, mudou);
}

/** Chave de um arquivo: sai do conteúdo e do destino, então vale também se a pessoa escolher a mesma foto outra vez. */
export async function chaveDoArquivo(path: string, arquivo: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) return uid();
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer()));
  return impressaoDoEnvio("arquivo", path, h.join());
}

async function enviarItens(fila: Q[], mudou: () => void, soPerfilDaConta?: string | null) {
  let falhas = 0;
  const depois = new Set(fila.filter((q, i) => caiu.has(q) || presoPor(q, fila.slice(0, i).filter((a) => caiu.has(a)))));
  for (const item of [...fila.filter((q) => !depois.has(q)), ...depois]) {
    const lugar = fila.indexOf(item);
    if (lugar < 0) continue; // saiu no meio (a pessoa saiu da conta)
    const perfil = escritaDePerfil(item.method, item.path);
    const conta = contaNaFila(item);
    const atual = perfilDaConta.atual();
    if (soPerfilDaConta !== undefined && (!perfil || !conta || conta !== soPerfilDaConta)) continue;
    if (perfil && conta && conta !== atual) continue;
    // #360 item de outra conta fica preso à conta de origem (nem sai com a sessão desta, nem some); volta a sair quando ela voltar
    if (conta && atual && conta !== atual) continue;
    // #398 a preferência de aparência nunca sai sem dono (não vai com a sessão de quem abriu o app depois)
    // (item legado sem dono: é só aparência, descarta em vez de ficar preso para sempre e contar na faixa de offline)
    // Uma entrada de perfil legada não identifica o dono. Nunca a envie usando a sessão atual.
    if (!conta && (perfil || item.path === APARENCIA)) { fila.splice(lugar, 1); mudou(); continue; }
    // #740 recusado, parado, no recuo ou atrás de alguém que não foi: fica, e os independentes seguem
    if (item.chave && !item.falha && !item.insistiu && Date.now() - (item.em ?? Infinity) > ENVIO_VALIDADE_MS) { item.falha = "Esperou mais de 30 dias neste aparelho."; mudou(); } // o servidor já não o reconheceria: só com a pessoa
    if (item.falha || parado(item) || Date.now() < Math.max(temTela(item) ? 0 : item.depois ?? 0, esperaDaConta(fila, conta)) || presoPor(item, fila.slice(0, lugar))) continue;
    // #360 sai sempre com a conta de origem no X-Ciclo-Conta (sem a tela carregada, o servidor confere com o cookie); o item de
    // antes do #360, sem dono, sai com a conta da tela, como antes
    // #630 há quanto tempo a escrita do perfil espera: se o campo foi corrigido depois, o servidor não a grava
    const b = item.body as { espera?: number };
    const corpo = perfil && item.em ? { ...b, espera: (b.espera ?? 0) + Math.max(0, Date.now() - item.em) } : b; // relógio atrasado não perde o item
    if (!perfil && !item.chave) { item.chave = uid(); mudou(); } // #740 item de antes da chave: gravada antes de sair
    marcarEnviando(true);
    try {
      const r = await api<{ saved?: boolean }>(item.method, item.path, corpo, undefined, conta ?? atual, item.chave);
      quedas = 0; caiu.delete(item); superar(item, fila);
      if (r?.saved === false && item.method === "POST" && item.path.endsWith("/sets")) throw new HttpError("Uma série não entrou: o treino já tinha terminado ou mudou em outro aparelho.", 422, null);
    } catch (e) {
      if (!(e instanceof HttpError)) { quedas++; caiu.add(item); throw e; }
      quedas = 0; caiu.delete(item);
      const code = codigo(e), destino = destinoDoEnvio(item.method, e.status, code);
      if (destino === "esperar") {
        // nada foi gravado: #565 conta em revisão, #322 sessão renovada, #360 cookie de outra conta, sem sessão ou aceite pendente
        if (item.path === APARENCIA && code === "reauth") { item.precisaFaceId = true; mudou(); } // #398 a administração pede o Face ID: o item fica e a Conta pede a confirmação
        daConta.add(item);
        if (e.status === 401 || e.status === 423 || code === "aceite") { for (const q of fila) if (contaNaFila(q) === conta) daConta.add(q); return; } // os próximos dariam o mesmo
        continue;
      }
      if (destino === "tentar") {
        anotarFalha(item, e); mudou();
        if (e.status === 429 || ++falhas >= 3) return; // servidor ocupado ou fora: não insiste com o resto agora
        continue;
      }
      // #638 o plano mudou em outro aparelho: a tela do treino já avisa e adota o de lá
      if (destino === "recusado" && code !== "plano_mudou") {
        avisarRecusa(e);
        if (!item.insistiu && item.path !== APARENCIA) { item.falha = e.message; mudou(); continue; }
      }
    }
    const i = fila.indexOf(item);
    if (i >= 0) fila.splice(i, 1);
    mudou();
  }
}
