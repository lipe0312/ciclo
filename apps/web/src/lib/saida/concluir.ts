// #626 Refaz o logout que ficou pendente e segura tudo o que depende dele. Baixa só quando há saída (tela de Sair ou marca).
import { saidaConcluida } from "@ciclo/core";
import { CHAVE_SAINDO, saidaPendente } from "./marca.ts";

let naMemoria: string | null = null; // só quando o aparelho recusa gravar: vale enquanto esta aba viver
/** Saída por terminar, gravada no aparelho ou só nesta aba. */
export const pendente = (): unknown => saidaPendente() ?? naMemoria;
/** false = o aparelho não deixou gravar a marca (o logout é tentado do mesmo jeito). */
export function marcarSaida(): boolean {
  try { localStorage.setItem(CHAVE_SAINDO, "1"); naMemoria = null; return true; } catch { naMemoria = "1"; return false; }
}
const limparSaida = () => { naMemoria = null; try { localStorage.removeItem(CHAVE_SAINDO); } catch { /* sem storage */ } };

// Um de cada vez, entre abas (Web Locks): o "apaga o cookie" de um logout atrasado não pode chegar depois do cookie de um login.
let cadeia: Promise<unknown> = Promise.resolve();
function comTrava<T>(f: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request("ciclo-saida", f) as Promise<T>;
  const r = cadeia.then(f);
  cadeia = r.catch(() => {});
  return r;
}

async function tentar(): Promise<boolean> {
  if (pendente() === null) return true;
  try {
    const r = await fetch("/auth/logout", {
      method: "POST", credentials: "same-origin", body: "{}", signal: AbortSignal.timeout?.(10_000),
      headers: { "Content-Type": "application/json" },
    });
    const ok = r.headers.get("Content-Type")?.includes("json") ? (await r.json() as { ok?: unknown } | null)?.ok : false;
    if (!saidaConcluida(r.status, ok)) return false;
    limparSaida();
    return true;
  } catch { return false; } // sem rede (ou resposta quebrada): segue pendente
}

/** true = não há mais saída pendente. */
export const concluirSaida = () => comTrava(tentar);

/** Pedido do app com saída pendente (lib/api): dado da conta só depois do logout; entrar de novo é permitido e encerra a pendência. */
export async function depoisDaSaida<T>(path: string, pedir: () => Promise<T>, Erro: new (m: string, status: number, data: unknown) => Error): Promise<T> {
  if (/^\/auth\/(login|register|recover|google\/inicio)$/.test(path)) return comTrava(async () => {
    await tentar();
    const r = await pedir();
    if (!path.includes("google")) limparSaida(); // o Google só entra na volta: no caso raro de a marca seguir lá, a pessoa entra de novo
    return r;
  });
  if (/^\/(api|oauth)\//.test(path) && !await concluirSaida()) throw new Erro("Ainda falta terminar de sair.", 401, { code: "saindo" }); // HttpError: não vai para a fila
  return pedir();
}
