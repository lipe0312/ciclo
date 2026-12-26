// #741 Autenticação interrompida, com a tela renderizada de verdade (Preact + DOM mínimo): recarregar no meio do convite, da
// recuperação e dos códigos; passkey cancelada, sem resposta e sem suporte; sessão vencida e a volta à tela. Tudo fictício.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { ate } from "./ate.ts";

const WEB = join(import.meta.dirname, ".."), CHAVE = "ciclo:v1:entrar", CONVITE = "ABCD-EFGH-JKLM-NPQR";
const nav = instalarNavegador("#entrar");
const g = globalThis as any;
const aba = new Map<string, string>(), gravados: string[] = [];
g.sessionStorage = { getItem: (k: string) => aba.get(k) ?? null, setItem: (k: string, v: string) => { aba.set(k, String(v)); gravados.push(String(v)); }, removeItem: (k: string) => void aba.delete(k), clear: () => aba.clear() };
g.window = g; g.PublicKeyCredential = class {};
let recargas = 0;
const saidas: string[] = [];
Object.assign(nav.loc, { reload() { recargas++; }, assign: (u: string) => { saidas.push(u); } });
const cred = { id: "cred-ficticia", type: "public-key", response: { clientDataJSON: new ArrayBuffer(4), attestationObject: new ArrayBuffer(4), authenticatorData: new ArrayBuffer(4), signature: new ArrayBuffer(4), userHandle: null, getTransports: () => ["internal"] } };
let aparelho: () => Promise<unknown> = async () => cred, pedidosDeFaceId = 0;
const credentials = { get: () => { pedidosDeFaceId++; return aparelho(); }, create: () => { pedidosDeFaceId++; return aparelho(); } };
Object.defineProperty(g, "navigator", { configurable: true, value: { onLine: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1", maxTouchPoints: 5, credentials } });
const erroDe = (name: string) => async () => { throw Object.assign(new Error("texto do navegador"), { name }); };

const PREVIA = { reset: false, nome: "Bia", emailMascarado: "… @exemplo.com", por: "Dona Teste", expiresAt: Date.now() + 3 * 86_400_000 };
const LOGIN = { challengeId: "desafio-ficticio", options: { challenge: "AAAA", rpId: "localhost", timeout: 120_000, allowCredentials: [] } };
const pedidos: { p: string; body: any }[] = [];
let respostas: Record<string, () => Response> = {};
g.fetch = async (p: string, init: RequestInit = {}) => {
  pedidos.push({ p, body: init.body ? JSON.parse(String(init.body)) : null });
  return respostas[p]?.() ?? Response.json({ error: "?" }, { status: 404 });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-741-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { default as Entrar } from "./src/screens/entrar/index.tsx"; export { default as Personalizar } from "./src/screens/entrar/tema.tsx";
      export { erroPasskey, entrarComPasskey } from "./src/screens/entrar/webauthn.ts"; export { HttpError, api } from "./src/lib/api/index.ts";
      export { parse } from "./src/lib/roteador/index.ts"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
let raiz: No | null = null;
/** Abre (ou recarrega) a tela na rota: componente novo, só com o que ficou no aparelho. */
async function abrir(hash: string, tela = M.Entrar) {
  if (raiz) M.render(null, raiz);
  nav.loc.hash = hash; raiz = document.createElement("div") as unknown as No;
  M.render(M.h(tela, { route: M.parse(hash) }), raiz);
  await new Promise((r) => setTimeout(r, 80));
}
const recarregar = () => abrir(nav.loc.hash);
const T = () => texto(raiz!);
const ver = (re: RegExp) => ate(() => re.test(T()), `${re} em: ${T().slice(0, 300)}`, 4000);
const botao = (t: string) => raiz!.todos().find((e) => e.localName === "button" && texto(e).startsWith(t));
const tocar = (t: string) => { const b = botao(t); assert.ok(b && !b.hasAttribute("disabled"), `botão "${t}" em: ${T()}`); b.click(); };
const livre = (t: string) => ate(() => botao(t) && !botao(t)!.hasAttribute("disabled"), `"${t}" livre`, 4000);
const campo = (id: string) => raiz!.todos().find((e) => e.getAttribute("id") === id)!;
const digitar = async (id: string, v: string) => { campo(id).value = v; campo(id).dispatch("input"); await new Promise((r) => setTimeout(r, 60)); };
const enviar = async () => { raiz!.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await new Promise((r) => setTimeout(r, 80)); };
beforeEach(() => {
  aba.clear(); nav.mem.clear(); gravados.length = 0; pedidos.length = 0; saidas.length = 0; recargas = 0; pedidosDeFaceId = 0; aparelho = async () => cred;
  respostas = {
    "/auth/status": () => Response.json({ bootstrap: false, google: true }), "/auth/convite": () => Response.json(PREVIA),
    "/auth/login/options": () => Response.json(LOGIN), "/auth/login": () => Response.json({ ok: true }),
    "/auth/reauth/options": () => Response.json(LOGIN), "/auth/reauth": () => Response.json({ ok: true }),
  };
});
async function preencherConta() {
  await abrir(`#convite/${CONVITE}`); await ver(/convidou você/);
  await enviar(); await ver(/Crie sua conta/);
  await digitar("cad-email", "bia@exemplo.com"); await digitar("cad-sobre", "Teste");
}
const colarConvite = async () => { await ver(/Tenho um convite/); await digitar("en-conv", CONVITE); await enviar(); };

test("convite: recarregou com os campos preenchidos → pede o código de novo e volta ao mesmo passo, com tudo", async () => {
  await preencherConta();
  await recarregar();
  await ver(/o convite não fica guardado.*O que você já preencheu volta em seguida/);
  await colarConvite(); await ver(/Crie sua conta/);
  assert.deepEqual(["cad-email", "cad-nome", "cad-sobre"].map((i) => campo(i).value), ["bia@exemplo.com", "Bia", "Teste"]);
});

test("convite: recarregou no aceite → volta ao primeiro passo do aceite, sem caixa marcada", async () => {
  await preencherConta(); await enviar(); await ver(/Termos e privacidade/);
  const caixas = () => raiz!.todos().filter((e) => e.getAttribute("type") === "checkbox");
  for (const c of caixas()) { (c as any).checked = true; c.dispatch("change"); }
  await recarregar(); await colarConvite(); await ver(/Termos e privacidade/);
  assert.ok(caixas().length && caixas().every((c) => (c as any).checked !== true && c.getAttribute("checked") !== "true"));
});

test("outro convite no mesmo aparelho nunca vê o rascunho do anterior", async () => {
  await preencherConta(); await recarregar();
  respostas["/auth/convite"] = () => Response.json({ ...PREVIA, nome: "Caio", expiresAt: PREVIA.expiresAt + 5 });
  await colarConvite(); await ver(/convidou você, Caio/); await enviar(); await ver(/Crie sua conta/);
  assert.deepEqual(["cad-email", "cad-nome", "cad-sobre"].map((i) => campo(i).value), ["", "Caio", ""]);
  assert.doesNotMatch(aba.get(CHAVE)!, /bia@|Teste/);
});

test("sair do cadastro e o #personalizar do Google limpam o rascunho", async () => {
  await preencherConta(); assert.ok(aba.has(CHAVE));
  raiz!.todos().find((e) => e.getAttribute("aria-label") === "Sair do cadastro")!.click(); await ver(/Sair agora/);
  tocar("Sair e perder"); await ver(/Entrar com Face ID/); await ate(() => !aba.has(CHAVE), "rascunho limpo", 2000);
  aba.set(CHAVE, "x"); await abrir("#personalizar", M.Personalizar); assert.ok(!aba.has(CHAVE));
});

test("recuperação: recarregou → continua em Recuperar acesso, com o campo vazio e o motivo", async () => {
  await abrir("#entrar?volta=%23treino"); tocar("Recuperar acesso"); await ver(/Código de recuperação/);
  await digitar("en-rec", "ABCD-EFGH-JK");
  await recarregar(); await ver(/o código não fica guardado: digite de novo/);
  assert.equal(campo("en-rec").value, "");
});

test("passo vencido não volta: abre no começo e some do aparelho", async () => {
  await preencherConta();
  aba.set(CHAVE, aba.get(CHAVE)!.replace(/"em":\d+/, `"em":${Date.now() - 31 * 60_000}`));
  await recarregar(); await ver(/Entrar com Face ID/); assert.ok(!aba.has(CHAVE));
});

test("conta criada e recarregou nos códigos: diz que o acesso existe e abre o app (o convite já foi gasto); nenhum segredo foi gravado", async () => {
  respostas["/auth/register/options"] = () => Response.json({ challengeId: "desafio-ficticio", options: { challenge: "REVTQUZJTw", user: { id: "AAAA", name: "x", displayName: "x" }, rp: { id: "localhost", name: "x" }, pubKeyCredParams: [] } });
  respostas["/auth/register"] = () => Response.json({ ok: true, conta: "conta-bia", codigos: ["ZZZZ-YYYY-XX"] });
  await preencherConta(); await enviar();
  for (let i = 0; i < 8 && !/Como você quer entrar/.test(T()); i++) {
    for (const c of raiz!.todos().filter((e) => e.getAttribute("type") === "checkbox")) { (c as any).checked = true; c.dispatch("change"); }
    await new Promise((r) => setTimeout(r, 60)); await enviar();
  }
  await ver(/Como você quer entrar/); await enviar(); await ver(/ZZZZ-?YYYY-?XX/);
  await recarregar(); await ver(/Seu acesso já está criado/);
  const tudo = gravados.join("\n") + [...nav.mem.values()].join("\n");
  assert.doesNotMatch(tudo, /ZZZZ|ABCD-?EFGH|desafio-ficticio|REVTQUZJTw|cred-ficticia/);
  assert.doesNotMatch(aba.get(CHAVE)!, /bia|Teste/, "criada a conta, o rascunho sai");
  tocar("Abrir o app"); assert.equal(nav.loc.hash, "#hoje"); assert.equal(recargas, 1); assert.ok(!aba.has(CHAVE));
});

test("passkey cancelada, sem suporte ou já pedida: diz o que houve, solta o botão e não pede de novo sozinha", async () => {
  for (const [nome, re] of [["NotAllowedError", /foi cancelado, ou este aparelho não tem a passkey/], ["AbortError", /foi cancelado/], ["NotSupportedError", /Use outro jeito de entrar/], ["OperationError", /Já há um pedido de Face ID aberto/]] as const) {
    pedidosDeFaceId = 0; aparelho = erroDe(nome);
    await abrir("#entrar?volta=%23treino"); tocar("Entrar com Face ID"); await ver(re); await livre("Entrar com Face ID");
    await new Promise((r) => setTimeout(r, 100)); assert.equal(pedidosDeFaceId, 1, nome);
    assert.doesNotMatch(T(), /texto do navegador|Error/);
    assert.ok(botao("Continuar com o Google") && botao("Recuperar acesso"), "outro método à vista");
  }
  aparelho = async () => cred; tocar("Entrar com Face ID"); await ate(() => recargas === 1, "tentou de novo e entrou", 4000);
  assert.equal(nav.loc.hash, "#treino");
});

test("Face ID que nunca responde: o prazo encerra o pedido e o botão volta", async () => {
  respostas["/auth/login/options"] = () => Response.json({ ...LOGIN, options: { ...LOGIN.options, timeout: -4900 } });
  aparelho = () => new Promise(() => {});
  await abrir("#entrar"); tocar("Entrar com Face ID"); await ver(/demorou demais/); await livre("Entrar com Face ID");
});

test("aparelho sem passkey: diz isso e deixa o Google e o código de recuperação", async () => {
  delete g.PublicKeyCredential;
  try { await abrir("#entrar"); await ver(/não tem passkey/); await livre("Continuar com o Google"); assert.ok(botao("Entrar com Face ID")!.hasAttribute("disabled")); assert.ok(botao("Recuperar acesso")); } finally { g.PublicKeyCredential = class {}; }
});

test("7 dias fechado: Face ID que não passa tem outro jeito de entrar, sem sair da conta e com a mesma volta", async () => {
  aparelho = erroDe("NotAllowedError");
  await abrir("#entrar?modo=faceid&volta=%23diario"); tocar("Continuar com Face ID"); await ver(/foi cancelado/); await livre("Entrar de outro jeito");
  tocar("Entrar de outro jeito"); await ver(/Recuperar acesso/);
  assert.equal(nav.loc.hash, "#entrar?volta=%23diario"); assert.ok(!pedidos.some((x) => x.p === "/auth/logout"));
});

test("7 dias fechado e a sessão já não vale: a frase certa, não 'Não deu certo'", async () => {
  respostas["/auth/reauth/options"] = () => Response.json({ error: "entre de novo", code: "entrar", msg_humana: true }, { status: 401 });
  await abrir("#entrar?modo=faceid&volta=%23diario"); tocar("Continuar com Face ID"); await ver(/Sua sessão terminou: entre de novo/);
  tocar("Entrar com Face ID"); await ate(() => recargas === 1, "entrou", 4000); assert.equal(nav.loc.hash, "#diario");
});

test("sessão vencida no uso: vai para #entrar com o motivo e, ao entrar, volta à mesma tela", async () => {
  nav.loc.hash = "#treino/exercicio/Face_Pull?q=a%20b";
  respostas["/api/state"] = respostas["/api/account"] = () => Response.json({ error: "entre de novo", code: "entrar" }, { status: 401 });
  await assert.rejects(() => M.api("GET", "/api/state", undefined, undefined, "conta-bia"));
  assert.match(nav.loc.hash, /^#entrar\?volta=/);
  await abrir(nav.loc.hash); await ver(/Sua sessão terminou por segurança.*voltar aonde estava/);
  tocar("Entrar com Face ID"); await ate(() => recargas === 1, "entrou", 4000);
  assert.equal(nav.loc.hash, "#treino/exercicio/Face_Pull?q=a%20b");
});

test("volta de fora ou com script no endereço: entra e abre o Hoje", async () => {
  for (const v of ["https://mau.exemplo", "//mau.exemplo", "javascript:alert(1)", "#javascript:alert(1)", "#entrar?volta=%23treino", "#hoje\"><script>alert(1)</script>"]) {
    recargas = 0; await abrir(`#entrar?volta=${encodeURIComponent(v)}`);
    assert.doesNotMatch(T(), /mau\.exemplo|alert/);
    tocar("Entrar com Face ID"); await ate(() => recargas === 1, "entrou", 4000); assert.equal(nav.loc.hash, "#hoje", v);
  }
});

test("Google leva a volta no corpo e o cancelamento durante o convite aparece no formulário do convite", async () => {
  respostas["/auth/google/inicio"] = () => Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?state=x" });
  await abrir("#entrar?volta=%23comida"); await livre("Continuar com o Google"); tocar("Continuar com o Google"); await ate(() => saidas.length, "foi ao Google", 4000);
  assert.deepEqual(pedidos.find((x) => x.p === "/auth/google/inicio")!.body, { intencao: "entrar", volta: "#comida" });
  await preencherConta(); await abrir("#entrar?google=cancelado");
  await ver(/Tenho um convite.*Login com o Google cancelado/);
});

test("erros em palavras: sem rede, recusa técnica do servidor e desafio vencido", async () => {
  g.fetch = ((antes) => { g.fetchAntes = antes; return async () => { throw new TypeError("Failed to fetch"); }; })(g.fetch);
  try { await assert.rejects(() => M.entrarComPasskey(), (e) => { assert.match(M.erroPasskey(e), /Sem conexão/); return true; }); } finally { g.fetch = g.fetchAntes; }
  const http = (m: string, s = 401) => M.erroPasskey(new M.HttpError(m, s, null));
  for (const m of ["Login recusado (rpId)", "Login recusado (assinatura)", "Passkey recusada (formato)", "Credencial malformada"]) assert.match(http(m), /Tente de novo ou use outro jeito de entrar/);
  assert.match(http("Desafio vencido; tente de novo", 400), /pedido do Face ID venceu/);
  assert.equal(http("Login recusado: confirme com Face ID, Touch ID ou senha do aparelho"), "Login recusado: confirme com Face ID, Touch ID ou senha do aparelho");
  assert.equal(M.erroPasskey(new Error("detalhe interno")), "Não deu certo. Tente de novo.");
});

test.after(() => { if (raiz) M.render(null, raiz); setTimeout(() => process.exit(), 50); });
