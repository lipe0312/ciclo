import { api, contaNaFila, ehContaEmRevisao, escritaDePerfil, HttpError, perfilDaConta } from "./index.ts";
import type { Q } from "./index.ts";
import { lsGet } from "../util.ts";

/** #619 A regra da fila, para quem grava direto (`send`): o que vai para a fila em vez de passar na frente ou de se perder. */
export interface Regra {
  /** Ficou registro desta conta esperando: o novo entra atrás dele (a série não passa na frente da sessão que não foi). A aparência é
   *  à parte: não espera nem segura ninguém. Sem conta da tela, vale a última deste aparelho. */
  atras(path: string, conta: string | null | undefined): boolean;
  /** O servidor não gravou e o registro espera: sem sessão (401: confirmar a exclusão em outro aparelho derruba esta), aceite de texto
   *  novo pendente ou conta parada (423). */
  guarda(e: HttpError): boolean;
}
const APARENCIA = "/api/preferencias";
const regra = (fila: Q[]): Regra => ({
  atras: (path, conta) => {
    const dono = conta ?? lsGet<string | null>("ciclo:v1:conta", null);
    return !!dono && path !== APARENCIA && fila.some((q) => q.path !== APARENCIA && contaNaFila(q) === dono);
  },
  guarda: (e) => e.status === 401 || (e.data as { code?: string } | null)?.code === "aceite" || ehContaEmRevisao(e),
});

// Drenagens com o mesmo escopo compartilham a promessa. Escopos diferentes aguardam para não repetir itens.
let ultima: { conta?: string | null; tarefa: Promise<Regra> } | undefined;
export function limparFila(fila: Q[], mudou: () => void, soPerfilDaConta?: string | null): Promise<Regra> {
  if (ultima && ultima.conta === soPerfilDaConta) return ultima.tarefa;
  const anterior = ultima?.tarefa.catch(() => {});
  const tarefa = Promise.resolve(anterior).then(() => enviarItens(fila, mudou, soPerfilDaConta)).then(() => regra(fila)).finally(() => {
    if (ultima?.tarefa === tarefa) ultima = undefined;
  });
  ultima = { conta: soPerfilDaConta, tarefa };
  return tarefa;
}

async function enviarItens(fila: Q[], mudou: () => void, soPerfilDaConta?: string | null) {
  // #619 só quem já apagou uma categoria neste aparelho baixa a limpeza da fila; sem ela, nada sai
  if (lsGet("ciclo:v1:purga", null)) (await import("./purga.ts")).aplicarPurgas(fila, mudou);
  // #619 quem já ficou esperando nesta drenagem: o que vem depois, da mesma conta, não passa na frente (preferências são à parte)
  const esperando = new Set<string>();
  for (const item of [...fila]) {
    const perfil = escritaDePerfil(item.method, item.path);
    const conta = contaNaFila(item);
    const atual = perfilDaConta.atual();
    if (soPerfilDaConta !== undefined && (!perfil || !conta || conta !== soPerfilDaConta)) continue;
    // #619 item sem dono (fila de antes do #360) não sai em conta nenhuma nem ganha dono por suposição, e não trava os outros.
    // Aparência (#398) e perfil sem dono são descartados, como antes; um registro fica parado na fila.
    if (!conta) { if (perfil || item.path === "/api/preferencias") { fila.splice(fila.indexOf(item), 1); mudou(); } continue; }
    if (perfil && conta !== atual) continue;
    // #360 item de outra conta fica preso à conta de origem (nem sai com a sessão desta, nem some); volta a sair quando ela voltar
    if (atual && conta !== atual) continue;
    const serie = item.path === "/api/preferencias" ? `pref:${conta}` : conta;
    if (esperando.has(serie)) continue;
    // #360 sai sempre com a conta de origem no X-Ciclo-Conta (sem a tela carregada, o servidor confere com o cookie)
    // #630 há quanto tempo a escrita do perfil espera: se o campo foi corrigido depois, o servidor não a grava
    const b = item.body as { espera?: number };
    const corpo = perfil && item.em ? { ...b, espera: (b.espera ?? 0) + Math.max(0, Date.now() - item.em) } : b; // relógio atrasado não perde o item
    try { await api(item.method, item.path, corpo, undefined, conta); }
    catch (e) {
      if (!(e instanceof HttpError)) throw e;
      const code = (e.data as { code?: string } | null)?.code;
      // sem sessão (401, #322): nada foi gravado; o item espera e a drenagem para (os próximos dariam o mesmo, e a ordem se mantém)
      if (e.status === 401) return;
      const espera = () => { esperando.add(serie); };
      // conta presa (em revisão #565; marcada para ser apagada ou bloqueada #619/#620) ou aceite pendente (#62, texto legal novo):
      // nada foi gravado, o item espera. #360 conta_mudou: o cookie é de outra conta; fica preso à conta de origem.
      if (/^conta_(revisao|em_carencia|bloqueada|mudou)$/.test(code ?? "") || (e.status === 403 && code === "aceite")) { espera(); continue; }
      if (item.path === "/api/preferencias" && (e.status === 429 || e.status >= 500)) { espera(); continue; } // #398 servidor ocupado ou fora: o item espera na fila (só 4xx definitivo descarta)
      if (item.path === "/api/preferencias" && code === "reauth") { item.precisaFaceId = true; mudou(); espera(); continue; } // #398 a administração pede o Face ID: o item fica e a Conta pede a confirmação
    }
    fila.splice(fila.indexOf(item), 1);
    mudou();
  }
}
