// API + fila offline (a academia nem sempre tem sinal). Erro HTTP (com status) não vai para a fila.
import type { ResumoPii } from "@ciclo/core/pii";
import { lsGet, lsSet } from "../util.ts";

export const SERVER = location.protocol.startsWith("http") && !/[?&]demo\b/.test(location.search);
const QK = "ciclo:v1:queue";
export type Q = { method: string; path: string; body?: unknown };
export const perfilDaConta = { atual: (): string | null => null };
export const contaNaFila = (q: Q) => (q.body as { contaEsperada?: string } | null)?.contaEsperada;
export const escritaDePerfil = (method: string, path: string) => path === "/api/profile" && (method === "PUT" || method === "PATCH");
export let queue: Q[] = lsGet<Q[]>(QK, []);
const listeners = new Set<() => void>();
export const onQueue = (f: () => void) => { listeners.add(f); return () => listeners.delete(f); };
const changed = () => { lsSet(QK, queue); listeners.forEach((f) => f()); };

// #114 quem quiser saber que uma escrita deste aparelho foi aceita pelo servidor (o atualizador confere a versão da conta)
let ouveEscrita: () => void = () => {};
export const onEscrita = (f: () => void) => { ouveEscrita = f; };

export class HttpError extends Error {
  status: number; data: unknown;
  constructor(msg: string, status: number, data: unknown) { super(msg); this.status = status; this.data = data; }
}

export function api<T = any>(method: string, path: string, body?: unknown, raw?: Blob, conta = perfilDaConta.atual()): Promise<T> {
  if (escritaDePerfil(method, path)) return import("./perfil.ts").then(({ serializarPerfil }) =>
    serializarPerfil(conta, () => requisitar<T>(method, path, body, raw, conta)));
  return requisitar<T>(method, path, body, raw);
}

async function requisitar<T>(method: string, path: string, body?: unknown, raw?: Blob, conta?: string | null): Promise<T> {
  const r = await fetch(path, {
    method, credentials: "same-origin",
    headers: raw ? { "Content-Type": raw.type } : body ? { "Content-Type": "application/json", ...(conta && { "X-Ciclo-Conta": conta }) } : {},
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const data = r.headers.get("Content-Type")?.includes("json") ? await r.json() : null;
  // #54: sessão ausente/vencida em /api → tela #entrar (volta para a rota de origem depois do login)
  // #62: app fechado há mais de 7 dias → Face ID de novo; termos/privacidade em versão nova → aceite antes de usar
  if (r.status === 401 && (data?.code === "entrar" || data?.code === "faceid")) paraEntrar(data.code === "faceid" ? "faceid" : undefined);
  if (r.status === 403 && data?.code === "aceite") paraEntrar("aceite");
  if (r.status === 403 && data?.code === "conta_admin") paraAdministracao(); // #287 a conta de administração não tem treino: vai para Pessoas
  if (!r.ok) throw new HttpError(data?.error || `HTTP ${r.status}`, r.status, data);
  // #166 o servidor tirou dado pessoal do texto livre (só total e tipos): aviso curto pelo mesmo canal do toast.
  // O filtro (core/pii) baixa só aqui ou na tela de exames, fora do JS inicial.
  const pii = (data as { pii?: ResumoPii } | null)?.pii;
  if (pii && pii.total > 0) await import("@ciclo/core/pii").then((m) => { const a = m.avisoPii(pii); if (a) onHttpError(a); }, () => {});
  if (method !== "GET" && method !== "HEAD" && path.startsWith("/api/")) ouveEscrita(); // /auth e /oauth não sobem a versão da conta
  return data as T;
}

/** Vai para #entrar guardando a rota atual em ?volta= (não repete se já está lá). #62: convite, termos, privacidade e segurança abrem sem sessão. */
export function paraEntrar(modo?: "faceid" | "aceite") {
  if (/^#(entrar|convite|privacidade|termos|seguranca)\b/.test(location.hash)) return;
  const volta = location.hash && location.hash !== "#" ? location.hash : "#hoje";
  location.hash = "#entrar?" + (modo ? `modo=${modo}&` : "") + "volta=" + encodeURIComponent(volta);
}

/** #234/#287 Conta de administração recusada numa rota de treino (403 conta_admin): abre Conta → Pessoas. Fica onde está nas telas que
 *  abrem sem sessão (convite, entrar, termos, privacidade, segurança) e nas da própria Conta, que ela usa. */
export const ehContaAdmin = (e: unknown) => e instanceof HttpError && e.status === 403 && (e.data as { code?: string } | null)?.code === "conta_admin";
export function paraAdministracao() {
  if (/^#(convite|entrar|termos|privacidade|seguranca|conta)\b/.test(location.hash)) return;
  location.hash = "#conta/pessoas";
}

let onHttpError: (msg: string) => void = () => {}; // mensagem curta na tela (toast): erro HTTP e aviso de dado pessoal removido
export const setHttpErrorHandler = (f: (msg: string) => void) => { onHttpError = f; };

/** Grava no servidor; sem rede, entra na fila e sai quando voltar. No demo, não faz nada. */
export async function send<T = any>(method: string, path: string, body?: unknown, conta = perfilDaConta.atual()): Promise<T | null> {
  if (!SERVER) return null;
  const perfil = escritaDePerfil(method, path);
  try {
    if (perfil && !conta) throw new HttpError("Reabra o perfil para confirmar a conta.", 409, null);
    await flush();
    return await api<T>(method, path, body, undefined, conta);
  } catch (e) {
    if (e instanceof HttpError) { onHttpError(e.message); throw e; }
    queue.push({ method, path, body: perfil ? { ...(body as object), contaEsperada: conta } : body }); changed(); return null;
  }
}
export function flush(soPerfilDaConta?: string | null): Promise<void> {
  return import("./fila.ts").then(({ limparFila }) => limparFila(queue, changed, soPerfilDaConta));
}
addEventListener("online", () => { flush().catch(() => {}); changed(); });
addEventListener("offline", changed);
