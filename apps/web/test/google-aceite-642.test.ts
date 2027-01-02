// #642 O aviso do Google junto de cada botão que o abre (entrar, criar, 2º jeito, Segurança, conta parada). Em rascunho: só o aviso, pedido
// igual ao de antes. Em vigor (simulado): a caixa própria, sem marca; sem ela nada sai. Re-aceite: aceitar ou desconectar, com a passkey
// antes para quem só tem o Google. Renderizado de verdade (Preact + DOM mínimo), servidor falso, dados fictícios.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const { loc } = instalarNavegador("#entrar");
const idas: string[] = [];
(loc as any).assign = (u: string) => { idas.push(u); };
const URL_G = "https://accounts.google.com/o/oauth2/v2/auth?state=x";
const pedidos: { m: string; p: string; body: any }[] = [];
let extra: (m: string, p: string) => Response | undefined = () => undefined;
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  const m = init?.method ?? "GET";
  if (m !== "GET") pedidos.push({ m, p, body: init?.body ? JSON.parse(String(init.body)) : null });
  return extra(m, p) ?? (p === "/auth/google/inicio" ? Response.json({ url: URL_G }) : p === "/auth/status" ? Response.json({ bootstrap: false, google: true, turnstile: null })
    : p === "/api/account" ? Response.json({ account: { id: "u-ficticia", role: "user" } }) : m === "GET" ? Response.json({ error: "?" }, { status: 404 }) : Response.json({ ok: true }));
};
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, userAgent: "Mozilla/5.0 (iPhone) Version/17.4 Mobile Safari/604.1", credentials: {} } });
(globalThis as any).PublicKeyCredential = class {};
(globalThis as any).window = globalThis;

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-642-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { default as Entrar } from "./src/screens/entrar/index.tsx"; export { SegundoJeito } from "./src/screens/entrar/segundo-jeito.tsx";
      export { Reaceite } from "./src/screens/entrar/reaceite.tsx"; export { Carencia } from "./src/screens/entrar/carencia.tsx"; export { FolhaGoogle } from "./src/screens/conta/seguranca-folhas.tsx"; export { MeusConsentimentos } from "./src/screens/conta/consentimentos.tsx";
      export { Cadastro } from "./src/screens/entrar/cadastro.tsx"; export { CATALOGO } from "@ciclo/core/consentimento"; export { ENVIO_GOOGLE } from "@ciclo/core/aviso-google"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); });
beforeEach(() => { pedidos.length = 0; idas.length = 0; extra = () => undefined; M.ENVIO_GOOGLE.vigente = false; });
/** Mais que os 100 ms em que o Preact roda os efeitos sem requestAnimationFrame: com a máquina cheia, menos que isso falhava às vezes. */
const tick = (ms = 150) => new Promise((r) => setTimeout(r, ms));
const montar = async (v: unknown) => { const r = document.createElement("div") as unknown as No; raizes.push(r); M.render(v, r); await tick(); await tick(); return r; };
const achar = (n: No, t: string) => n.todos().find((e) => (e.localName === "button" || e.localName === "a") && texto(e).startsWith(t));
const caixa = (n: No) => n.todos().find((e) => e.getAttribute("data-item") === "transferencia_google");
const marcar = async (n: No) => { const c = caixa(n)!; (c as any).checked = true; c.dispatch("change"); await tick(); };
const AVISO = /Para entrar, vai ao Google \(Estados Unidos[^)]*\): .*IP.*Nada de treino, comida ou saúde.*Voltam identificador e e-mail, que guardamos, e a hora do login\. Para parar, desconecte em Conta, Segurança\./;
/** O aviso vem antes do botão na tela (e na leitura). */
const avisoAntes = (n: No, rotulo: string) => { const t = texto(n); assert.match(t, AVISO); assert.ok(t.indexOf("vai ao Google") < t.lastIndexOf(rotulo), rotulo); };
const google = { disponivel: true, conectado: false, email: null, desde: null, ultimoUso: null };
const TELAS: [string, string, () => unknown][] = [
  ["2º jeito", "Conectar o Google", () => M.h(M.SegundoJeito, { google: true, onFim() {} })],
  ["Segurança", "Conectar Google", () => M.h(M.FolhaGoogle, { estado: () => ({ soPasskey: false, passkeys: 1, google }), onMudou: async () => {} })],
];

test("entrar: o aviso vem antes do botão; em rascunho o pedido é o de antes, em vigor leva a versão do aviso", async () => {
  const tela = () => montar(M.h(M.Entrar, { route: { screen: "entrar", parts: [], query: {} } }));
  const r = await tela(); avisoAntes(r, "Continuar com o Google");
  achar(r, "Continuar com o Google")!.click(); await tick();
  assert.deepEqual(pedidos.at(-1)!.body, { intencao: "entrar" }); assert.deepEqual(idas, [URL_G]);
  M.ENVIO_GOOGLE.vigente = true;
  const v = await tela(); achar(v, "Continuar com o Google")!.click(); await tick();
  assert.deepEqual(pedidos.at(-1)!.body, { intencao: "entrar", aviso: M.ENVIO_GOOGLE.versao });
});

test("conectar, em rascunho: aviso antes do botão, sem caixa, e o pedido é o de antes", async () => {
  for (const [nome, rotulo, tela] of TELAS) {
    const r = await montar(tela()); avisoAntes(r, rotulo);
    assert.equal(caixa(r), undefined, nome);
    achar(r, rotulo)!.click(); await tick();
    assert.deepEqual(pedidos.at(-1)!.body, { intencao: "vincular" }, nome);
  }
});

test("conectar, em vigor: a caixa vem sem marca, sem ela nada sai, e marcada o aceite vai com a versão exibida", async () => {
  M.ENVIO_GOOGLE.vigente = true;
  for (const [nome, rotulo, tela] of TELAS) {
    pedidos.length = 0; idas.length = 0;
    const r = await montar(tela());
    assert.ok(caixa(r), nome); assert.ok(!(caixa(r) as any).checked, nome);
    achar(r, rotulo)!.click(); await tick();
    assert.match(texto(r), /Marque para continuar/, nome); assert.deepEqual([pedidos.length, idas.length], [0, 0], nome);
    await marcar(r); achar(r, rotulo)!.click(); await tick();
    assert.deepEqual(pedidos.map((x) => x.body), [{ intencao: "vincular", itens: { transferencia_google: true }, versoes: { transferencia_google: M.ENVIO_GOOGLE.versao } }], nome);
    assert.deepEqual(idas, [URL_G], nome);
  }
});

test("criar a conta, em vigor: a caixa do Google é pedida ao lado do botão e vai junto dos outros aceites; o Face ID não a exige", async () => {
  M.ENVIO_GOOGLE.vigente = true;
  extra = (_m, p) => (p === "/auth/convite" ? Response.json({ reset: false, nome: "Bia", emailMascarado: null, por: "Dona Teste", expiresAt: Date.now() + 86_400_000 }) : undefined);
  const r = await montar(M.h(M.Cadastro, { modo: "convite", codigo: "ABCD-EFGH-IJKL-MNOP", siteKey: null, google: true, onSair() {} })); await tick();
  const seguir = async () => { r.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick(); };
  const digitar = async (id: string, v: string) => { const c = r.todos().find((e) => e.getAttribute("id") === id)!; c.value = v; c.dispatch("input"); await tick(); };
  await seguir(); await digitar("cad-email", "bia@exemplo.com"); await digitar("cad-sobre", "Teste"); await seguir();
  for (let i = 0; i < 2; i++) { // termos e privacidade; idade
    for (const c of r.todos().filter((e) => e.getAttribute("type") === "checkbox")) { (c as any).checked = true; c.dispatch("change"); await tick(); }
    assert.equal(caixa(r), undefined, "o item não entra nos passos de todo mundo"); await seguir();
  }
  avisoAntes(r, "Continuar com o Google"); pedidos.length = 0;
  assert.ok(!achar(r, "Criar conta com Face ID")!.hasAttribute("disabled"));
  achar(r, "Continuar com o Google")!.click(); await tick();
  assert.match(texto(r), /Marque para continuar/); assert.equal(pedidos.length, 0);
  await marcar(r); achar(r, "Continuar com o Google")!.click(); await tick();
  const { itens, versoes } = pedidos.at(-1)!.body;
  assert.deepEqual(Object.keys(itens).sort(), ["maior18", "privacidade", "termos", "transferencia_google"]);
  assert.equal(versoes.transferencia_google, M.ENVIO_GOOGLE.versao); assert.deepEqual(idas, [URL_G]);
});

const CONSENTS = (pend: string[], soGoogle = false) => ({ pendentes: pend, soGoogle, itens: [{ item: "transferencia_google", estado: "nunca", versaoVigente: "2026-12-27", caixa: "Frase do servidor", vai: "Texto do servidor sobre o que vai.", mudou: [], operadores: [{ nome: "Google", pais: "Estados Unidos", para: "entrar" }] }] });
test("re-aceite: mostra o que vai (do servidor) e aceita só o item, com a versão dele", async () => {
  extra = (_m, p) => (p === "/api/account/consents" ? Response.json(CONSENTS(["transferencia_google"])) : undefined);
  const r = await montar(M.h(M.Reaceite, { volta: "#hoje" }));
  for (const t of ["Entrar com o Google", "Texto do servidor sobre o que vai.", "Google: Estados Unidos", "Frase do servidor", "Desconectar o Google"]) assert.ok(texto(r).includes(t), t);
  await marcar(r);
  r.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick();
  assert.deepEqual(pedidos.at(-1), { m: "POST", p: "/api/account/consent", body: { itens: { transferencia_google: true }, versoes: { transferencia_google: "2026-12-27" }, controle: "reaceite" } });
});

test("re-aceite sem aceitar: só com o Google, cria a passkey antes; depois desconecta e o pedido some", async () => {
  let temPk = false, ligado = true;
  extra = (m, p) => {
    if (p === "/api/account/consents") return Response.json(CONSENTS(ligado ? ["transferencia_google"] : []));
    if (m === "DELETE") { if (!temPk) return Response.json({ error: "o Google é o seu único jeito de entrar", code: "ultimo_acesso" }, { status: 409 }); ligado = false; return Response.json({ ok: true }); }
    if (p === "/auth/register/options") return Response.json({ challengeId: "c", options: { challenge: "AAAA", user: { id: "AAAA" } } });
    if (p === "/auth/register") { temPk = true; return Response.json({ ok: true }); }
  };
  const buf = new Uint8Array([1]).buffer;
  (globalThis.navigator as any).credentials.create = async () => ({ id: "x", type: "public-key", response: { clientDataJSON: buf, attestationObject: buf } });
  const r = await montar(M.h(M.Reaceite, { volta: "#hoje" }));
  achar(r, "Desconectar o Google")!.click(); await tick();
  assert.match(texto(r), /É o seu único jeito de entrar/); assert.equal(achar(r, "Desconectar o Google"), undefined);
  achar(r, "Criar passkey neste aparelho")!.click(); await tick();
  achar(r, "Desconectar o Google")!.click(); await tick();
  assert.match(texto(r), /Tudo em dia/);
  assert.deepEqual(pedidos.filter((x) => x.m === "DELETE").map((x) => x.p), ["/api/account/google", "/api/account/google"]);
});

test("só com o Google e login antigo: a passkey pede para entrar de novo, com o aviso junto", async () => {
  extra = (_m, p) => (p === "/auth/register/options" ? Response.json({ error: "confirme", code: "reauth" }, { status: 403 }) : undefined);
  const r = await montar(M.h(M.FolhaGoogle, { estado: () => ({ soPasskey: false, passkeys: 0, google: { ...google, conectado: true, email: "ana@exemplo.com", desde: 1 } }), onMudou: async () => {} }));
  achar(r, "Criar passkey neste aparelho")!.click(); await tick();
  avisoAntes(r, "Entrar de novo com o Google");
  assert.equal(achar(r, "Entrar de novo com o Google")!.getAttribute("href"), "/auth/google/inicio?intencao=entrar");
});

test("conta parada: o aviso vem antes do link, e em vigor o link leva a versão do aviso", async () => {
  extra = (_m, p) => (p === "/api/titular/pedidos" ? Response.json({ pedidos: [], bloqueadoAte: Date.now() + 86_400_000, desfazerCom: "google" }) : undefined);
  M.ENVIO_GOOGLE.vigente = true;
  const r = await montar(M.h(M.Carencia, { volta: "#hoje" })); avisoAntes(r, "Entrar de novo com o Google");
  assert.equal(achar(r, "Entrar de novo com o Google")!.getAttribute("href"), `/auth/google/inicio?intencao=entrar&aviso=${M.ENVIO_GOOGLE.versao}`);
});

/** Passkey perdida: o servidor pede o Face ID e o aparelho não tem a passkey. Criar uma nova neste aparelho resolve. */
function passkeyPerdida(alvo: (m: string, p: string) => boolean) {
  const buf = new Uint8Array([1]).buffer, st = { criada: false, feitos: 0 };
  Object.assign((globalThis.navigator as any).credentials, {
    get: async () => { if (!st.criada) throw Object.assign(new Error("x"), { name: "NotAllowedError" }); return { id: "x", type: "public-key", response: { clientDataJSON: buf, authenticatorData: buf, signature: buf, userHandle: null } }; },
    create: async () => ({ id: "x", type: "public-key", response: { clientDataJSON: buf, attestationObject: buf } }),
  });
  let provado = false;
  extra = (m, p) => {
    if (alvo(m, p)) { if (!provado) return Response.json({ error: "confirme com o Face ID", code: "reauth" }, { status: 403 }); st.feitos++; return Response.json({ ok: true, itens: [] }); }
    if (p === "/auth/reauth/options") return Response.json({ challengeId: "c", options: { challenge: "AAAA", allowCredentials: [] } });
    if (p === "/auth/reauth") { provado = true; return Response.json({ ok: true }); }
    if (p === "/auth/register/options") return Response.json({ challengeId: "c", options: { challenge: "AAAA", user: { id: "AAAA" } } });
    if (p === "/auth/register") { st.criada = true; return Response.json({ ok: true }); }
    if (p === "/api/account/consents") return Response.json({ ...CONSENTS(["transferencia_google"]), itens: [{ ...CONSENTS([]).itens[0], rotulo: "Enviar ao Google", doc: "privacidade", vigente: true, revogavel: true, estado: "aceito", versaoAceita: "2026-12-27", aceitoEm: "2027-01-01T00:00:00.000Z", consequencia: { efeito: "desconectar_google", texto: "O Google é desconectado." } }] });
  };
  return st;
}
const DEL = (m: string, p: string) => m === "DELETE" && p === "/api/account/google";

test("passkey perdida, no re-aceite: o Face ID não abre, a tela oferece criar outra ali e então desconecta", async () => {
  const st = passkeyPerdida(DEL), r = await montar(M.h(M.Reaceite, { volta: "#hoje" }));
  assert.equal(achar(r, "Criar passkey neste aparelho"), undefined);
  achar(r, "Desconectar o Google")!.click(); await tick();
  assert.match(texto(r), /Não tem a passkey à mão\?/); assert.equal(st.feitos, 0);
  achar(r, "Criar passkey neste aparelho")!.click(); await tick();
  achar(r, "Desconectar o Google")!.click(); await tick();
  assert.equal(st.feitos, 1);
});

test("passkey perdida, em Segurança (rascunho): desconectar oferece criar outra ali mesmo", async () => {
  const st = passkeyPerdida(DEL);
  const r = await montar(M.h(M.FolhaGoogle, { estado: () => ({ soPasskey: false, passkeys: 1, google: { ...google, conectado: true, email: "ana@exemplo.com", desde: 1 } }), onMudou: async () => {} }));
  const desconectar = async () => { achar(r, "Desconectar Google")!.click(); await tick(450); achar(r, "Toque de novo")!.click(); await tick(); };
  assert.equal(achar(r, "Criar passkey neste aparelho"), undefined);
  await desconectar(); assert.equal(st.feitos, 0);
  assert.match(texto(r), /Não tem a passkey à mão\?/);
  achar(r, "Criar passkey neste aparelho")!.click(); await tick();
  assert.equal(achar(r, "Criar passkey neste aparelho"), undefined, "criada: o bloco sai");
  await desconectar(); assert.equal(st.feitos, 1);
});

test("passkey perdida, em Meus consentimentos: retirar o aceite oferece criar outra ali mesmo", async () => {
  const st = passkeyPerdida((m, p) => m === "POST" && p === "/api/account/consent/revogar"), r = await montar(M.h(M.MeusConsentimentos, {}));
  r.todos().find((e) => e.getAttribute("aria-label") === "Retirar aceite: Enviar ao Google")!.click(); await tick();
  achar(r, "Retirar o consentimento")!.click(); await tick();
  assert.equal(st.feitos, 0); assert.match(texto(r), /Não tem a passkey à mão\?/);
  achar(r, "Criar passkey neste aparelho")!.click(); await tick();
  achar(r, "Retirar o consentimento")!.click(); await tick();
  assert.equal(st.feitos, 1);
});

test("re-aceite só do Google: diz as duas saídas (aceitar ou desconectar e seguir igual), sem empurrar para apagar a conta", async () => {
  extra = (_m, p) => (p === "/api/account/consents" ? Response.json(CONSENTS(["transferencia_google"])) : undefined);
  const r = await montar(M.h(M.Reaceite, { volta: "#hoje" }));
  assert.match(texto(r), /Você escolhe: aceite o envio ao Google ou desconecte o Google e siga usando o app igual, com a passkey\./);
  assert.match(texto(r), /Falta: marcar o item ou desconectar o Google\./);
  assert.doesNotMatch(texto(r), /Sem o aceite, o app fica bloqueado/);
  // com outro item pendente, aceitar segue sendo o único jeito de continuar
  extra = (_m, p) => (p === "/api/account/consents" ? Response.json(CONSENTS(["termos", "transferencia_google"])) : undefined);
  const dois = await montar(M.h(M.Reaceite, { volta: "#hoje" }));
  assert.match(texto(dois), /Sem o aceite, o app fica bloqueado/); assert.doesNotMatch(texto(dois), /Você escolhe:/);
});

test("pendente e só com o Google: 'Criar passkey' aparece junto de Apagar minha conta, antes de qualquer recusa", async () => {
  const buf = new Uint8Array([1]).buffer; let criada = false;
  (globalThis.navigator as any).credentials.create = async () => ({ id: "x", type: "public-key", response: { clientDataJSON: buf, attestationObject: buf } });
  for (const pend of [["termos"], ["transferencia_google"]]) {
    criada = false;
    extra = (_m, p) => (p === "/api/account/consents" ? Response.json(CONSENTS(pend, !criada))
      : p === "/auth/register/options" ? Response.json({ challengeId: "c", options: { challenge: "AAAA", user: { id: "AAAA" } } })
      : p === "/auth/register" ? ((criada = true), Response.json({ ok: true })) : undefined);
    const r = await montar(M.h(M.Reaceite, { volta: "#hoje" }));
    for (let i = 0; i < 40 && !achar(r, "Apagar minha conta"); i++) await tick(); // baixa à parte
    const t = texto(r), onde = t.indexOf("Para apagar a conta é preciso uma passkey");
    assert.ok(onde > 0 && onde < t.lastIndexOf("Apagar minha conta"), pend[0]);
    assert.match(t, /24 horas/);
    pedidos.length = 0;
    achar(r, "Criar passkey neste aparelho")!.click(); await tick();
    assert.ok(criada); assert.doesNotMatch(texto(r), /Para apagar a conta é preciso uma passkey/);
    assert.ok(!pedidos.some((x) => x.p.startsWith("/api/titular")), "nenhum pedido de apagar saiu");
  }
});
