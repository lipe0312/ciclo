import { api, contaNaFila, escritaDePerfil, HttpError, perfilDaConta } from "./index.ts";
import type { Q } from "./index.ts";
import { PURGA, filaSem, type Purga } from "./purga.ts";
import { lsGet } from "../util.ts";

// Drenagens com o mesmo escopo compartilham a promessa. Escopos diferentes aguardam para não repetir itens.
let ultima: { conta?: string | null; tarefa: Promise<void> } | undefined;
export function limparFila(fila: Q[], mudou: () => void, soPerfilDaConta?: string | null): Promise<void> {
  if (ultima && ultima.conta === soPerfilDaConta) return ultima.tarefa;
  const anterior = ultima?.tarefa.catch(() => {});
  const tarefa = Promise.resolve(anterior).then(() => enviarItens(fila, mudou, soPerfilDaConta)).finally(() => {
    if (ultima?.tarefa === tarefa) ultima = undefined;
  });
  ultima = { conta: soPerfilDaConta, tarefa };
  return tarefa;
}

/** #619 Outra aba apagou uma categoria depois que esta abriu: a fila que esta tem na memória não pode trazer o dado de volta. */
const aplicadas = new Set<number>();
function aplicarPurgas(fila: Q[], mudou: () => void) {
  for (const p of lsGet<Purga[]>(PURGA, [])) {
    if (p.em <= performance.timeOrigin || aplicadas.has(p.em)) continue;
    aplicadas.add(p.em);
    fila.splice(0, fila.length, ...filaSem(fila, p.categoria, p.conta));
    mudou();
  }
}

async function enviarItens(fila: Q[], mudou: () => void, soPerfilDaConta?: string | null) {
  aplicarPurgas(fila, mudou);
  for (const item of [...fila]) {
    const perfil = escritaDePerfil(item.method, item.path);
    const conta = contaNaFila(item);
    const atual = perfilDaConta.atual();
    if (soPerfilDaConta !== undefined && (!perfil || !conta || conta !== soPerfilDaConta)) continue;
    if (perfil && conta && conta !== atual) continue;
    // #360 item de outra conta fica preso à conta de origem (nem sai com a sessão desta, nem some); volta a sair quando ela voltar
    if (conta && atual && conta !== atual) continue;
    // #398 a preferência de aparência nunca sai sem dono (não vai com a sessão de quem abriu o app depois)
    // (item legado sem dono: é só aparência, descarta em vez de ficar preso para sempre e contar na faixa de offline)
    if (!conta && item.path === "/api/preferencias") { fila.splice(fila.indexOf(item), 1); mudou(); continue; }
    // Uma entrada de perfil legada não identifica o dono. Nunca a envie usando a sessão atual.
    if (!perfil || conta) {
      // #360 sai sempre com a conta de origem no X-Ciclo-Conta (sem a tela carregada, o servidor confere com o cookie); o item de
      // antes do #360, sem dono, sai com a conta da tela, como antes
      try { await api(item.method, item.path, item.body, undefined, conta ?? atual); }
      catch (e) {
        if (!(e instanceof HttpError)) throw e;
        const code = (e.data as { code?: string } | null)?.code;
        if (code === "conta_revisao") continue; // #565 conta em revisão: nada foi gravado; o item espera a liberação
        if (code === "sessao_renovada") continue; // #322 o servidor não executou: fica para a próxima drenagem
        if (code === "conta_mudou") continue; // #360 o cookie é de outra conta: não gravou; fica preso à conta de origem
        if (item.path === "/api/preferencias" && (e.status === 429 || e.status >= 500)) continue; // #398 servidor ocupado ou fora: o item espera na fila (só 4xx definitivo descarta)
        if (item.path === "/api/preferencias" && code === "reauth") { item.precisaFaceId = true; mudou(); continue; } // #398 a administração pede o Face ID: o item fica e a Conta pede a confirmação
        if (perfil && e.status === 401) continue;
      }
    }
    fila.splice(fila.indexOf(item), 1);
    mudou();
  }
}
