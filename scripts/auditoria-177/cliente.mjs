// #177 HTTP do ataque controlado: um pedido por vez, só para o alvo, com o cookie da conta que se quiser usar (inclusive a errada).
import { assinar, ligarAutenticador } from "../cenarios/passkey.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const COOKIE = "__Host-ciclo";

/** `req(método, caminho, { cookie, bearer, body | form | raw+ct, headers })`. O 429 de /api, /mcp e da tela de consentimento
 *  (limite por minuto, que não é o que se testa ali) espera e repete; o de /auth, do registro e da troca de token volta como veio. */
export function criarCliente(base, access, cofre) {
  return async function req(metodo, caminho, { cookie, bearer, body, form, raw, ct, headers = {} } = {}) {
    if (!caminho.startsWith("/") || new URL(caminho, base).origin !== base) throw new Error("caminho fora do alvo");
    const h = { "User-Agent": "auditoria-177", Origin: base, ...access, ...headers };
    if (cookie) h.Cookie = `${COOKIE}=${cookie}`;
    if (bearer) h.Authorization = `Bearer ${bearer}`;
    let corpo;
    if (raw !== undefined) { h["Content-Type"] = ct; corpo = raw; }
    else if (form) { h["Content-Type"] = "application/x-www-form-urlencoded"; corpo = new URLSearchParams(form).toString(); }
    else if (body !== undefined) { h["Content-Type"] = "application/json"; corpo = JSON.stringify(body); }
    for (let vez = 0; ; vez++) {
      const r = await fetch(base + caminho, { method: metodo, headers: h, body: corpo, redirect: "manual" });
      const text = await r.text();
      if (r.status === 429 && vez < 3 && /^\/(api|mcp|oauth\/(authorize|decidir))/.test(caminho) && !/cota/.test(text)) { await sleep(Math.min(65, (Number(r.headers.get("Retry-After")) || 5) + 1) * 1000); continue; }
      let data = null; try { data = JSON.parse(text); } catch { /* não é JSON */ }
      const novo = r.headers.getSetCookie().map((c) => c.match(new RegExp(`^${COOKIE}=([0-9a-f]{64})`))?.[1]).find(Boolean);
      cofre.guardar(novo, data?.access_token, data?.refresh_token, data?.token, data?.client_secret, ...(data?.codigos ?? []));
      return { status: r.status, text, data, headers: r.headers, cookie: novo };
    }
  };
}

/** Uma pessoa do ensaio: o Chrome com a passkey dela e o cookie atual. */
export class Conta {
  constructor({ nome, c, req, ritmo, url }) { Object.assign(this, { nome, c, req, ritmo, url, cookie: null, id: null, faceIdEm: 0 }); }
  /** Pedido com o cookie desta conta. */
  api(metodo, caminho, body, o = {}) { return this.req(metodo, caminho, { cookie: this.cookie, body, ...o }); }
  /** O cookie de sessão que está no Chrome (HttpOnly: só pelo protocolo de depuração). */
  async cookieDoChrome() { return (await this.c.send("Network.getCookies", { urls: [this.url] })).result.cookies.find((k) => k.name === COOKIE); }
  async porCookieNoChrome() {
    await this.c.send("Network.setCookie", { url: this.url, name: COOKIE, value: this.cookie, path: "/", secure: true, httpOnly: true, sameSite: "Lax" });
  }
  /** A página do app, onde a passkey pode assinar. */
  async naPagina() { if (!(await this.c.ev("location.origin").catch(() => "")).startsWith(this.url)) { await this.c.abrir(`${this.url}/#entrar`); await this.c.esperar("document.readyState === 'complete' && isSecureContext", 15_000); } }
  async assinar(tipo, options) { await this.naPagina(); return assinar(this.c, tipo, options); }
  /** Assina o Face ID de novo sem mandar: devolve o corpo do /auth/reauth. Gasta 1 pedido de /auth. */
  async provaDeReauth() {
    const o = await this.req("POST", "/auth/reauth/options", { cookie: this.cookie, body: {} });
    if (o.status !== 200) throw new Error(`/auth/reauth/options respondeu ${o.status} ${o.data?.error ?? ""}`);
    return { challengeId: o.data.challengeId, credential: await this.assinar("get", o.data.options) };
  }
  async faceId() {
    await this.ritmo.reservar({ tentativas: 1, pedidos: 2 });
    const r = await this.req("POST", "/auth/reauth", { cookie: this.cookie, body: await this.provaDeReauth() });
    if (r.status !== 200 || !r.cookie) throw new Error(`o Face ID de ${this.nome} não foi aceito (${r.status} ${r.data?.error ?? ""})`);
    this.trocarSessao(r.cookie);
  }
  trocarSessao(cookie) { this.cookie = cookie; this.faceIdEm = Date.now(); }
}

/** Cria uma passkey pela API com a assinatura do Chrome (dono do ensaio e 2ª passkey). */
export async function registrarPasskey(conta, corpo) {
  const o = await conta.req("POST", "/auth/register/options", { cookie: conta.cookie, body: corpo });
  if (o.status !== 200) throw new Error(`/auth/register/options respondeu ${o.status} ${o.data?.error ?? ""}`);
  const r = await conta.req("POST", "/auth/register", { cookie: conta.cookie, body: { challengeId: o.data.challengeId, credential: await conta.assinar("create", o.data.options) } });
  if (r.status !== 201) throw new Error(`/auth/register respondeu ${r.status} ${r.data?.error ?? ""}`);
  if (r.cookie) conta.trocarSessao(r.cookie);
  return r;
}
export { ligarAutenticador, sleep };
