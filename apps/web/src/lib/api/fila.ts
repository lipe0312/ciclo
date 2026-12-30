import { ENVIO_TENTATIVAS, ENVIO_VALIDADE_MS, destinoDoEnvio, dependeDe, impressaoDoEnvio, recuoDoEnvio } from "@ciclo/core/envio-unico";
import { lsGet, uid } from "../util.ts";
import { saidaPendente } from "../saida/marca.ts";
import { api, avisarRecusa, conferirFila, conferirSerie, contaNaFila, destaConta, entregue, escritaDePerfil, filaRetida, HttpError, marcarEnviando, marcarRecusa, parado, perfilDaConta, rotaPublica } from "./index.ts";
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
let tropecos = 0; // drenagens seguidas que pararam no meio (rede caiu, servidor ocupado ou fora): espaçam a próxima
/** Item em que a rede caiu: na próxima vez vai depois dos independentes, para um pedido que sempre trava não prender a fila. O recuo dele
 *  só segura o relógio: um envio novo da pessoa pode ser a rede de volta, e o tenta junto. */
let caiu = new WeakSet<Q>();
/** Itens que dependem da conta (entrar, aceitar, liberar): sem relógio, senão ficariam perguntando para sempre. */
let daConta = new WeakSet<Q>();
/** Alguém mais velho, de quem este depende, ainda está na fila? O recusado não segura ninguém: não vai ser gravado. */
const presoPor = (item: Q, antes: Q[]) => antes.some((a) => !a.falha && !a.precisaFaceId && (a.semDono === undefined || !contaNaFila(item)) && dependeDe({ ...item, conta: contaNaFila(item) }, { ...a, conta: contaNaFila(a) }));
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
  // #739 o PUT sem dono mais antigo no mesmo endereço não pode passar por cima deste, se esta mesma conta o mandar depois
  let cobriu = false;
  const por = contaNaFila(item) ?? perfilDaConta.atual();
  if (por && item.method === "PUT") for (const q of fila) if (q.semDono !== undefined && !q.velho?.includes(por) && q.method === "PUT" && q.path === item.path && (q.em ?? 0) <= (item.em ?? 0)) { q.velho = [...(q.velho ?? []), por]; cobriu = true; }
  const velhas = fila.filter((q) => q !== item && q.falha && q.method !== "POST" && q.path === item.path && contaNaFila(q) === contaNaFila(item));
  for (const q of velhas) fila.splice(fila.indexOf(q), 1);
  return cobriu || velhas.length > 0;
}

/** Mais uma falha deste item (sem `e` = a rede caiu): recuo próprio e, no limite, para e espera a pessoa, a rede ou o app voltar. */
function anotarFalha(item: Q, e?: HttpError) {
  item.tentativas = (item.tentativas ?? 0) + 1;
  // limite de uso passa e aparelho sem rede volta sozinho: não contam para parar
  if (e?.status === 429 || (!e && navigator.onLine === false)) item.tentativas = Math.min(item.tentativas, ENVIO_TENTATIVAS - 1);
  delete item.depois;
  if (e?.espera) item.aguarda = Date.now() + e.espera; // o tempo que o servidor pediu vale no lugar do nosso
  else item.depois = Date.now() + recuoDoEnvio(item.tentativas);
}
/** Resposta de erro de uma escrita direta: true = guarda na fila (falha passageira ou da conta). Perfil e aparência têm tela própria para o
 *  erro; conta trocada recarrega o app (#360; sem conta na tela não há recarga: fica com o dono) e saída pendente não guarda nada (#626). */
export function guardar(item: Q, e: HttpError): boolean {
  const d = destinoDoEnvio(item.method, e.status, codigo(e));
  if (temTela(item) || d === "feito" || d === "recusado" || /^(saindo|reauth)$/.test(codigo(e) ?? "") || (codigo(e) === "conta_mudou" && perfilDaConta.atual())) return false;
  if (d === "tentar") anotarFalha(item, e); else daConta.add(item);
  return true;
}

let relogio: ReturnType<typeof setTimeout> | undefined;
/** O app voltou para a frente. É o ÚNICO ponto da fila que sabe disso: a porta lib/ciclo-vida (#739) entra aqui. */
const aoVoltarOApp = (f: () => void) => document.addEventListener("visibilitychange", () => { if (!document.hidden) f(); });
let ouvindo = false;
/** A próxima tentativa sozinha, na hora do item que vence primeiro. Quem depende da pessoa ou da conta não entra na conta. */
export function agendar(fila: Q[], mudou: () => void) {
  if (relogio) clearTimeout(relogio);
  relogio = undefined;
  if (fila.length && !ouvindo) { ouvindo = true; aoVoltarOApp(() => { retomar(fila, mudou).catch(() => {}); }); } // só quem já teve algo pendente ouve
  const agora = Date.now();
  const horas = saidaPendente() || filaRetida() ? [] : fila.filter((q, i) => q.semDono === undefined && !q.falha && !parado(q) && !q.precisaFaceId && !daConta.has(q) && destaConta(q) && !presoPor(q, fila.slice(0, i)))
    .map((q) => {
      const pedida = esperaDaConta(fila, contaNaFila(q)); // recuo já vencido não é "agora": quem não saiu espera a próxima rodada
      return Math.max((q.depois ?? 0) > agora ? q.depois! : pedida > agora ? 0 : agora + recuoDoEnvio(tropecos), pedida);
    });
  if (!horas.length) return;
  relogio = setTimeout(() => { relogio = undefined; limparFila(fila, mudou).catch(() => {}); }, Math.min(3_600_000, Math.max(500, Math.min(...horas) - agora)));
  (relogio as { unref?: () => void }).unref?.(); // só no teste (Node)
}
/** Os dados da conta carregaram (abriu, entrou, foi liberada): quem esperava por ela sai em instantes. */
export function contaPronta(fila: Q[], mudou: () => void) { daConta = new WeakSet(); agendar(fila, mudou); }
/** A rede ou o app voltou: o recuo zera e quem tinha parado ganha mais uma chance. A espera pedida pelo servidor continua valendo. */
export async function retomar(fila: Q[], mudou: () => void) {
  if (!fila.length || rotaPublica() || saidaPendente()) return; // #633 tela sem sessão não busca nem manda dado
  tropecos = 0;
  for (const q of fila) if (destaConta(q)) { delete q.depois; if (q.tentativas && parado(q)) q.tentativas--; }
  return limparFila(fila, mudou);
}
/** A pessoa tocou em "Tentar de novo": só o que é da conta dela. */
export async function insistir(fila: Q[], mudou: () => void) {
  await ultima?.tarefa.catch(() => {});
  tropecos = 0;
  for (const q of fila) if (destaConta(q) && q.semDono === undefined) { if (q.falha || parado(q)) q.insistiu = true; delete q.falha; delete q.depois; delete q.aguarda; delete q.tentativas; }
  await limparFila(fila, mudou);
}

/** Chave de um arquivo: sai do conteúdo e do destino, então vale também se a pessoa escolher a mesma foto outra vez. */
export async function chaveDoArquivo(path: string, arquivo: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) return uid();
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer()));
  return impressaoDoEnvio("arquivo", path, h.join());
}

async function enviarItens(fila: Q[], mudou: () => void, soPerfilDaConta?: string | null) {
  // #619 só quem já apagou uma categoria neste aparelho baixa a limpeza da fila; sem ela, nada sai
  if (lsGet("ciclo:v1:purga", null)) (await import("./purga.ts")).aplicarPurgas(fila, mudou);
  const presas = new Set<string>(); // #619 o cookie é de outra conta: o resto desta daria o mesmo, e não passa na frente
  let falhas = 0;
  marcarRecusa(false);
  const depois = new Set(fila.filter((q, i) => caiu.has(q) || presoPor(q, fila.slice(0, i).filter((a) => caiu.has(a)))));
  for (const item of [...fila.filter((q) => !depois.has(q)), ...depois]) {
    if (saidaPendente() || filaRetida()) return; // #626; #739 retido, nada da fila sai
    conferirFila(); // o que outra aba já mandou não sai de novo
    const lugar = fila.indexOf(item);
    if (lugar < 0 || item.semDono !== undefined) continue; // saiu no meio (a pessoa saiu da conta); #739 sem dono não sai
    const perfil = escritaDePerfil(item.method, item.path);
    const conta = contaNaFila(item);
    const atual = perfilDaConta.atual();
    if (soPerfilDaConta !== undefined && (!perfil || !conta || conta !== soPerfilDaConta)) continue;
    // #619 item sem dono (fila de antes do #360) não sai em conta nenhuma nem ganha dono por suposição: vira "sem dono" e a pessoa
    // responde (#739). Aparência (#398) e perfil sem dono são descartados: um perfil legado não identifica de quem é.
    if (!conta) { if (perfil || item.path === APARENCIA) fila.splice(lugar, 1); else item.semDono = 1; mudou(); continue; }
    if (perfil && conta !== atual) continue;
    // #360 item de outra conta fica preso à conta de origem (nem sai com a sessão desta, nem some); volta a sair quando ela voltar
    if ((atual && conta !== atual) || presas.has(conta)) continue;
    // #740 recusado, parado, no recuo ou atrás de alguém que não foi: fica, e os independentes seguem
    if (item.chave && !item.falha && !item.insistiu && Date.now() - (item.em ?? Infinity) > ENVIO_VALIDADE_MS) { item.falha = "Esperou mais de 30 dias neste aparelho."; mudou(); } // o servidor já não o reconheceria: só com a pessoa
    if (item.falha || (parado(item) && !temTela(item)) || Date.now() < Math.max(temTela(item) || caiu.has(item) ? 0 : item.depois ?? 0, esperaDaConta(fila, conta)) || presoPor(item, fila.slice(0, lugar))) continue;
    // #360 sai sempre com a conta de origem no X-Ciclo-Conta (sem a tela carregada, o servidor confere com o cookie)
    // #630 há quanto tempo a escrita do perfil espera: se o campo foi corrigido depois, o servidor não a grava
    const b = item.body as { espera?: number };
    const corpo = perfil && item.em ? { ...b, espera: (b.espera ?? 0) + Math.max(0, Date.now() - item.em) } : b; // relógio atrasado não perde o item
    if (!perfil && !item.chave) { item.chave = uid(); mudou(); } // #740 item de antes da chave: gravada antes de sair
    marcarEnviando(true);
    try {
      const r = await api(item.method, item.path, corpo, undefined, conta, item.chave);
      tropecos = 0; caiu.delete(item); superar(item, fila);
      conferirSerie(item.method, item.path, r);
      entregue(item.body, r);
    } catch (e) {
      if (!(e instanceof HttpError)) { tropecos++; caiu.add(item); anotarFalha(item); if (fila.includes(item)) mudou(); throw e; }
      caiu.delete(item);
      const code = codigo(e), destino = destinoDoEnvio(item.method, e.status, code, item.path);
      if (destino !== "tentar") tropecos = 0;
      if (destino === "esperar") {
        // nada foi gravado: #565 conta em revisão, #322 sessão renovada, #360 cookie de outra conta, sem sessão ou aceite pendente
        if (item.path === APARENCIA && code === "reauth") { item.precisaFaceId = true; mudou(); } // #398 a administração pede o Face ID: o item fica e a Conta pede a confirmação
        daConta.add(item);
        if (e.status === 401 || e.status === 423 || code === "aceite") { for (const q of fila) if (contaNaFila(q) === conta) daConta.add(q); return; } // os próximos dariam o mesmo
        if (code === "conta_mudou") presas.add(conta);
        continue;
      }
      if (destino === "tentar") {
        anotarFalha(item, e); mudou();
        if (e.status === 429 || ++falhas >= 3) { tropecos++; return; } // servidor ocupado ou fora: não insiste com o resto agora
        continue;
      }
      // recusado: fica na fila, marcado, até dar certo ou a pessoa descartar. Só dois saem sozinhos, porque não são registro: a aparência
      // (a Conta mostra o erro) e o plano trocado em outro aparelho (#638: a tela do treino já avisa e adota o de lá)
      if (destino === "recusado") {
        if (code !== "plano_mudou") avisarRecusa(e);
        if (code !== "plano_mudou" && item.path !== APARENCIA) { item.falha = e.message; mudou(); continue; }
        marcarRecusa(true);
      }
    }
    const i = fila.indexOf(item);
    if (i >= 0) fila.splice(i, 1);
    mudou();
  }
}
