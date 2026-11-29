import { api, contaNaFila, escritaDePerfil, HttpError, perfilDaConta } from "./index.ts";
import type { Q } from "./index.ts";

export async function limparFila(fila: Q[], mudou: () => void) {
  for (const item of [...fila]) {
    const perfil = escritaDePerfil(item.method, item.path);
    const conta = contaNaFila(item);
    if (perfil && conta && conta !== perfilDaConta.atual()) continue;
    // Uma entrada de perfil legada não identifica o dono. Nunca a envie usando a sessão atual.
    if (!perfil || conta) {
      try { await api(item.method, item.path, item.body, undefined, conta); }
      catch (e) {
        if (!(e instanceof HttpError)) throw e;
        if (perfil && (e.status === 401 || (e.data as { code?: string } | null)?.code === "conta_mudou")) continue;
      }
    }
    fila.splice(fila.indexOf(item), 1);
    mudou();
  }
}
