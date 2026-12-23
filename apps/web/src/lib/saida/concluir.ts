// #626 Refaz o logout que ficou pendente e segura tudo o que depende dele. Baixa só quando há saída (tela de Sair ou marca).
import { saidaConcluida } from "@ciclo/core";
import { CHAVE_SAINDO, COOKIE_SAINDO, saidaPendente } from "./marca.ts";

let naMemoria = false; // só quando o aparelho recusa gravar (localStorage e cookie): vale enquanto esta aba viver
/** Saída por terminar, gravada no aparelho ou só nesta aba. */
export const pendente = () => saidaPendente() || naMemoria;
const cookieSaida = (idade: number) => { document.cookie = `${COOKIE_SAINDO}; Path=/; Max-Age=${idade}; SameSite=Strict; Secure`; };
/** Grava a marca: no localStorage; se o aparelho recusar (bloqueado ou cheio), num cookie, que também sobrevive a fechar o app. */
export function marcarSaida() {
  try { localStorage.setItem(CHAVE_SAINDO, "1"); } catch { cookieSaida(31_536_000); }
  naMemoria = !saidaPendente();
}
const limparSaida = () => { naMemoria = false; cookieSaida(0); try { localStorage.removeItem(CHAVE_SAINDO); } catch { /* sem storage */ } };

// Um de cada vez, entre abas (Web Locks): o "apaga o cookie" de um logout atrasado não pode chegar depois do cookie de um login.
let cadeia: Promise<unknown> = Promise.resolve();
function comTrava<T>(f: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request("ciclo-saida", f) as Promise<T>;
  const r = cadeia.then(f);
  cadeia = r.catch(() => {});
  return r;
}

async function tentar(aoPedir?: (saiu: boolean) => void): Promise<boolean> {
  if (!pendente()) return true; // outra aba já saiu ou entrou de novo: o que está no aparelho não é de quem saiu
  let saiu = false;
  try {
    const r = await fetch("/auth/logout", {
      method: "POST", credentials: "same-origin", body: "{}", signal: AbortSignal.timeout?.(10_000),
      headers: { "Content-Type": "application/json" },
    });
    const ok = r.headers.get("Content-Type")?.includes("json") ? (await r.json() as { ok?: unknown } | null)?.ok : false;
    saiu = saidaConcluida(r.status, ok);
  } catch { /* sem rede (ou resposta quebrada): segue pendente */ }
  aoPedir?.(saiu); // ainda dentro da trava e com a marca: ninguém entrou no meio
  if (saiu) limparSaida();
  return saiu;
}

/** true = não há mais saída pendente. `aoPedir` (limpar o aparelho) só roda se ESTA aba fez o pedido. */
export const concluirSaida = (aoPedir?: (saiu: boolean) => void) => comTrava(() => tentar(aoPedir));

/** Pedido do app com saída pendente (lib/api): dado da conta só depois do logout; entrar de novo é permitido e encerra a pendência. */
export async function depoisDaSaida<T>(path: string, pedir: () => Promise<T>, Erro: new (m: string, status: number, data: unknown) => Error): Promise<T> {
  if (/^\/auth\/(login|register|recover|google\/inicio)$/.test(path)) return comTrava(async () => {
    await tentar();
    const r = await pedir();
    // só a resposta do NOSSO servidor encerra (portal cativo responde 2xx com outra coisa). O Google só entra na volta (aqui vem o
    // endereço, sem ok): no caso raro de a marca seguir lá, a pessoa entra de novo
    if ((r as { ok?: unknown } | null)?.ok === true) limparSaida();
    return r;
  });
  if (/^\/(api|oauth)\//.test(path) && !await concluirSaida()) throw new Erro("Ainda falta terminar de sair.", 401, { code: "saindo" }); // HttpError: não vai para a fila
  return pedir();
}
