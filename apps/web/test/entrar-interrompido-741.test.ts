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
import { assentar, ate } from "./ate.ts";

const WEB = join(import.meta.dirname, ".."), CHAVE = "ciclo:v1:entrar", CONVITE = "ABCD-EFGH-JKLM-NPQR", OUTRO = "ABCD-EFGH-JKLM-NPQS";
const nav = instalarNavegador("#entrar");
const g = globalThis as any;
const ouvintes = new Map<string, Set<(e: object) => void>>();
g.addEventListener = (document as any).addEventListener = (t: string, f: (e: object) => void) => { if (!ouvintes.has(t)) ouvintes.set(t, new Set()); ouvintes.get(t)!.add(f); };
const aba = new Map<string, string>(), gravados: string[] = [];
g.sessionStorage = { getItem: (k: string) => aba.get(k) ?? null, setItem: (k: string, v: string) => { aba.set(k, String(v)); gravados.push(String(v)); }, removeItem: (k: string) => void aba.delete(k), clear: () => aba.clear() };
g.window = g; g.PublicKeyCredential = class {};
let recargas = 0;
const saidas: string[] = [];
Object.assign(nav.loc, { reload() { recargas++; }, assign: (u: string) => { saidas.push(u); } });
const cred = { id: "cred-ficticia", type: "public-key", response: { clientDataJSON: new ArrayBuffer(4), attestationObject: new ArrayBuffer(4), authenticatorData: new ArrayBuffer(4), signature: new ArrayBuffer(4), userHandle: null, getTransports: () => ["internal"] } };
let aparelho: () => Promise<unknown> = async () => cred, pedidosDeFaceId = 0, abortados = 0, aberto = false;
/** Como o navegador: um pedido por vez (o segundo falha com OperationError), e abortar o sinal encerra o que está aberto. */
const pedirPasskey = async ({ signal }: { signal?: AbortSignal }) => {
  pedidosDeFaceId++;
  if (aberto) throw Object.assign(new Error("texto do navegador"), { name: "OperationError" });
  aberto = true;
  try {
    return await Promise.race([aparelho(), new Promise((_, nao) => signal?.addEventListener("abort", () => { abortados++; nao(Object.assign(new Error("texto do navegador"), { name: "AbortError" })); }))]);
  } finally { aberto = false; }
};
const credentials = { get: pedirPasskey, create: pedirPasskey };
let focado: No | null = null;
No.prototype.focus = function () { if (!this.hasAttribute("disabled")) focado = this; };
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
      export { Seguranca } from "./src/screens/conta/seguranca.tsx"; export { erroPasskey, entrarComPasskey } from "./src/screens/entrar/webauthn.ts"; export { HttpError, api } from "./src/lib/api/index.ts";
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
  await assentar(80);
}
const recarregar = () => abrir(nav.loc.hash);
const T = () => texto(raiz!);
const ver = (re: RegExp) => ate(() => re.test(T()), `${re} em: ${T().slice(0, 300)}`, 4000);
const botao = (t: string) => raiz!.todos().find((e) => e.localName === "button" && texto(e).startsWith(t));
const tocar = (t: string) => { const b = botao(t); assert.ok(b && !b.hasAttribute("disabled"), `botão "${t}" em: ${T()}`); b.click(); };
const livre = (t: string) => ate(() => botao(t) && !botao(t)!.hasAttribute("disabled"), `"${t}" livre`, 4000);
const campo = (id: string) => raiz!.todos().find((e) => e.getAttribute("id") === id)!;
const digitar = async (id: string, v: string) => { campo(id).value = v; campo(id).dispatch("input"); await assentar(60); };
const enviar = async () => { raiz!.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await assentar(80); };
beforeEach(() => {
  aba.clear(); nav.mem.clear(); gravados.length = 0; pedidos.length = 0; saidas.length = 0; recargas = 0; pedidosDeFaceId = 0; abortados = 0; focado = null; aparelho = async () => cred;
  respostas = {
    "/auth/status": () => Response.json({ bootstrap: false, google: true }), "/auth/convite": () => Response.json(PREVIA),
    "/auth/login/options": () => Response.json(LOGIN), "/auth/login": () => Response.json({ ok: true, conta: "conta-bia" }),
    "/auth/reauth/options": () => Response.json(LOGIN), "/auth/reauth": () => Response.json({ ok: true, conta: "conta-bia" }),
  };
});
async function preencherConta() {
  await abrir(`#convite/${CONVITE}`); await ver(/convidou você/);
  await enviar(); await ver(/Crie sua conta/);
  await digitar("cad-email", "bia@exemplo.com"); await digitar("cad-sobre", "Teste");
  await ate(() => /"sobrenome":"Teste"/.test(aba.get(CHAVE) ?? ""), "rascunho guardado", 4000);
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
  await ate(() => /"etapa":"aceite"/.test(aba.get(CHAVE) ?? ""), "passo guardado", 4000);
  const caixas = () => raiz!.todos().filter((e) => e.getAttribute("type") === "checkbox");
  for (const c of caixas()) { (c as any).checked = true; c.dispatch("change"); }
  await recarregar(); await colarConvite(); await ver(/Termos e privacidade/);
  assert.ok(caixas().length && caixas().every((c) => (c as any).checked !== true && c.getAttribute("checked") !== "true"));
});

test("outro convite no mesmo aparelho nunca vê o rascunho do anterior", async () => {
  await preencherConta(); await recarregar();
  let chegar = () => {};
  const espera = new Promise<void>((r) => { chegar = r; }), antes = g.fetch;
  respostas["/auth/convite"] = () => Response.json({ ...PREVIA, nome: "Caio" }); // mesmo domínio e mesmo vencimento
  g.fetch = async (...a: [string]) => { if (a[0] === "/auth/convite") await espera; return antes(...a); };
  try {
    await ver(/Tenho um convite/); await digitar("en-conv", OUTRO); await enviar();
    assert.doesNotMatch(aba.get(CHAVE)!, /bia@|Teste/, "sai antes de o servidor responder");
  } finally { chegar(); g.fetch = antes; }
  await ver(/convidou você, Caio/); await enviar(); await ver(/Crie sua conta/);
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
    await assentar(60); await enviar();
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
    await assentar(100); assert.equal(pedidosDeFaceId, 1, nome);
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
  assert.equal(abortados, 1, "o pedido anterior foi encerrado no aparelho");
  respostas["/auth/login/options"] = () => Response.json(LOGIN); aparelho = async () => cred;
  tocar("Entrar com Face ID"); await ate(() => recargas === 1, "o segundo pedido não acha o primeiro aberto", 4000);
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
  nav.loc.hash = "#treino/exercicios?q=a%20b";
  respostas["/api/state"] = respostas["/api/account"] = () => Response.json({ error: "entre de novo", code: "entrar" }, { status: 401 });
  await assert.rejects(() => M.api("GET", "/api/state", undefined, undefined, "conta-bia"));
  assert.match(nav.loc.hash, /^#entrar\?volta=/);
  await abrir(nav.loc.hash); await ver(/Sua sessão terminou por segurança.*voltar aonde estava/);
  tocar("Entrar com Face ID"); await ate(() => recargas === 1, "entrou", 4000);
  assert.equal(nav.loc.hash, "#treino/exercicios?q=a%20b");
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

test("a sessão de A venceu e quem entra é B: B vê a tela, nunca o que A escreveu (Face ID, Face ID de novo e Google)", async () => {
  const volta = encodeURIComponent("#chat?texto=minha dor no ombro".replace(/ /g, "%20")), B = () => Response.json({ ok: true, conta: "conta-caio" });
  await assert.rejects(() => M.api("GET", "/api/x", undefined, undefined, "conta-bia")); // a última conta do aparelho é a da Bia
  respostas["/auth/login"] = respostas["/auth/reauth"] = B;
  await abrir(`#entrar?volta=${volta}`); tocar("Entrar com Face ID"); await ate(() => recargas === 1, "entrou", 4000); assert.equal(nav.loc.hash, "#chat");
  await abrir(`#entrar?modo=faceid&volta=${volta}`); tocar("Continuar com Face ID"); await ate(() => recargas === 2, "entrou", 4000); assert.equal(nav.loc.hash, "#chat");
  respostas["/auth/login"] = () => Response.json({ ok: true }); // servidor antigo, sem dizer quem entrou: na dúvida, limpo
  await abrir(`#entrar?volta=${volta}`); tocar("Entrar com Face ID"); await ate(() => recargas === 3, "entrou", 4000); assert.equal(nav.loc.hash, "#chat");
  respostas["/auth/google/inicio"] = () => Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?state=x" });
  await abrir(`#entrar?volta=${volta}`); await livre("Continuar com o Google"); tocar("Continuar com o Google"); await ate(() => saidas.length, "foi ao Google", 4000);
  assert.equal(pedidos.find((x) => x.p === "/auth/google/inicio")!.body.volta, "#chat");
  assert.doesNotMatch(gravados.join("\n"), /ombro/);
});

test("lugar com nome digitado: o id não vai ao Google, não fica no aparelho e não abre para outra conta; a mesma conta volta a ele", async () => {
  const rota = "#academias/clinica-dor-joelho/editar", volta = encodeURIComponent(rota);
  await assert.rejects(() => M.api("GET", "/api/x", undefined, undefined, "conta-bia"));
  for (const [conta, destino] of [["conta-bia", rota], ["conta-caio", "#academias"]]) {
    recargas = 0; respostas["/auth/login"] = () => Response.json({ ok: true, conta });
    await abrir(`#entrar?volta=${volta}`); tocar("Entrar com Face ID"); await ate(() => recargas === 1, "entrou", 4000); assert.equal(nav.loc.hash, destino);
  }
  respostas["/auth/google/inicio"] = () => Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?state=x" });
  await abrir(`#entrar?volta=${volta}`); await livre("Continuar com o Google"); tocar("Continuar com o Google"); await ate(() => saidas.length, "foi ao Google", 4000);
  assert.equal(pedidos.find((x) => x.p === "/auth/google/inicio")!.body.volta, "#academias");
  assert.doesNotMatch(gravados.join("\n"), /joelho/);
});

test("o pedido do Google venceu e voltou sem destino: vale o guardado neste aparelho", async () => {
  respostas["/auth/google/inicio"] = () => Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?state=x" });
  await abrir("#entrar?volta=%23comida"); await livre("Continuar com o Google"); tocar("Continuar com o Google"); await ate(() => saidas.length, "foi ao Google", 4000);
  await abrir("#entrar?google=state"); await ver(/venceu ou começou em outro navegador/);
  assert.equal(nav.loc.hash, "#entrar?volta=%23comida"); assert.ok(!aba.has(CHAVE), "guardado uma vez, usado uma vez");
  tocar("Entrar com Face ID"); await ate(() => recargas === 1, "entrou", 4000); assert.equal(nav.loc.hash, "#comida");
});

test("prévia do convite sem resposta (limite, servidor fora ou sem rede): o rascunho fica e dá para tentar de novo; recusado de vez, sai", async () => {
  await preencherConta();
  const falhas = [() => Response.json({ code: "limite" }, { status: 429 }), () => Response.json({}, { status: 503 }), () => { throw new TypeError("Failed to fetch"); }];
  for (const f of falhas) {
    respostas["/auth/convite"] = f; await recarregar(); await colarConvite(); await ver(/Não deu para abrir o convite agora.*o que você preencheu está guardado/);
    assert.match(aba.get(CHAVE)!, /bia@exemplo\.com/);
  }
  respostas["/auth/convite"] = () => Response.json(PREVIA); tocar("Tentar de novo"); await ver(/Crie sua conta/); assert.equal(campo("cad-email").value, "bia@exemplo.com");
  respostas["/auth/convite"] = () => Response.json({ error: "Este convite não vale mais.", code: "convite_invalido", msg_humana: true }, { status: 410 });
  await recarregar(); await colarConvite(); await ver(/Este convite não abre/); assert.ok(!aba.has(CHAVE));
});

test("convite de recuperação na mesma aba não mantém nem renova o rascunho de outra pessoa", async () => {
  await preencherConta();
  respostas["/auth/convite"] = () => Response.json({ ...PREVIA, reset: true, nome: "Caio" });
  await abrir(`#convite/${OUTRO}`); await ver(/Oi, Caio/); await enviar(); await ver(/Criar Face ID neste aparelho/);
  assert.deepEqual(Object.keys(JSON.parse(aba.get(CHAVE)!)).sort(), ["em", "passo"]);
  await abrir(`#convite/${CONVITE}`); await ver(/Oi, Caio/); // nem o código do rascunho, se virou recuperação
  assert.doesNotMatch(aba.get(CHAVE)!, /bia@/);
});

test("30 min sem mexer com a tela aberta: some do aparelho sozinho; reabrir não estica o prazo", async () => {
  await preencherConta();
  const faltam = (ms: number) => aba.set(CHAVE, aba.get(CHAVE)!.replace(/"em":\d+/, `"em":${Date.now() - 30 * 60_000 + ms}`));
  faltam(600); await recarregar(); await ver(/Tenho um convite/); assert.ok(aba.has(CHAVE));
  await ate(() => !aba.has(CHAVE), "apagado no vencimento", 3000); await ver(/Tenho um convite/);
});

test("passkey de outra conta no Face ID de novo: não é sessão encerrada, e a frase não diz se a conta existe", async () => {
  const frases = [];
  for (const error of ["use a passkey desta conta", "passkey não reconhecida neste app"]) {
    respostas["/auth/reauth"] = () => Response.json({ error, msg_humana: true }, { status: 401 });
    await abrir("#entrar?modo=faceid&volta=%23diario"); tocar("Continuar com Face ID"); await ver(/Esta passkey não vale aqui/);
    assert.match(T(), /Confirme que é você/); assert.doesNotMatch(T(), /Sua sessão terminou/); frases.push(T());
  }
  assert.equal(frases[0], frases[1]);
});

test("código de recuperação: abre Conta → Segurança com o caminho de volta, sem texto livre", async () => {
  respostas["/auth/recover"] = () => Response.json({ ok: true, papel: "user", restantes: 7 });
  const entrar = async (volta: string) => { recargas = 0; await abrir(`#entrar?volta=${encodeURIComponent(volta)}`); tocar("Recuperar acesso"); await ver(/Código de recuperação/); await digitar("en-rec", "ABCD-EFGH-JK"); await enviar(); await ate(() => recargas === 1, "entrou", 4000); return nav.loc.hash; };
  assert.equal(await entrar("#treino/exercicios?q=dor&m=peito"), `#conta/seguranca?volta=${encodeURIComponent("#treino/exercicios?m=peito")}`);
  assert.equal(await entrar("#hoje"), "#conta/seguranca");
  respostas["/api/account/devices"] = () => Response.json({ sessions: [], passkeys: [], codigosRestantes: 7 });
  const link = () => raiz!.todos().find((e) => texto(e) === "Voltar aonde eu estava" && e.localName === "a");
  await abrir(`#conta/seguranca?volta=${encodeURIComponent("#comida")}`, M.Seguranca); await ver(/Voltar aonde eu estava/); assert.equal(link()!.getAttribute("href"), "#comida");
  for (const h of ["#conta/seguranca", `#conta/seguranca?volta=${encodeURIComponent("//mau.exemplo")}`]) { await abrir(h, M.Seguranca); assert.equal(link(), undefined, h); }
});

test("foco e leitor de tela: erro ligado ao botão, foco não se perde, aviso de abertura é descrito por quem recebe o foco", async () => {
  /** O foco chegou a quem `quem` descreve, e o aria-describedby dele aponta para um texto que está na tela. */
  const focoLe = async (quem: (n: No) => boolean, aviso: RegExp) => {
    await ate(() => focado && quem(focado), `foco (está em ${focado?.localName} "${focado && texto(focado)}")`, 4000);
    await ate(() => aviso.test(texto(raiz!.todos().find((e) => e.getAttribute("id") === focado!.getAttribute("aria-describedby")) ?? new No(3, "#text"))), `${aviso} ligado a quem tem o foco`, 4000);
  };
  const porId = (id: string) => (n: No) => n.getAttribute("id") === id;
  aparelho = erroDe("NotAllowedError");
  await abrir("#entrar?modo=faceid&volta=%23diario"); tocar("Continuar com Face ID");
  await focoLe((n) => n === botao("Continuar com Face ID"), /foi cancelado/);
  await livre("Entrar de outro jeito"); tocar("Entrar de outro jeito");
  await ate(() => focado?.localName === "h1" && /Que bom te ver/.test(texto(focado)), "foco no título", 4000);
  await assert.rejects(() => M.api("GET", "/api/x", undefined, undefined, "conta-bia"));
  focado = null; await abrir("#entrar?volta=%23treino"); await focoLe((n) => n.localName === "h1", /Sua sessão terminou/);
  await preencherConta(); focado = null; await recarregar(); await focoLe(porId("en-conv"), /não fica guardado/);
  aba.clear(); await abrir("#entrar"); tocar("Recuperar acesso"); await ver(/Código de recuperação/); await ate(() => /recuperar/.test(aba.get(CHAVE) ?? ""), "passo guardado", 4000);
  focado = null; await recarregar(); await focoLe(porId("en-rec"), /não fica guardado/);
});

test("ir a Mensagens e voltar sem recarregar mantém o trecho digitado", async () => {
  await abrir("#entrar"); tocar("Recuperar acesso"); await ver(/Código de recuperação/); await digitar("en-rec", "ABCD-EF");
  const campoAntes = campo("en-rec");
  for (const oculto of [true, false]) { (document as any).hidden = oculto; for (const t of ["visibilitychange", oculto ? "blur" : "focus", oculto ? "pagehide" : "pageshow"]) for (const f of ouvintes.get(t) ?? []) f({ type: t, persisted: false }); await assentar(60); }
  assert.equal(campo("en-rec"), campoAntes, "o mesmo campo, não um novo"); assert.equal(campo("en-rec").value, "ABCD-EF"); assert.equal(recargas, 0);
});

test.after(() => { if (raiz) M.render(null, raiz); setTimeout(() => process.exit(), 50); });
