// #311 O papel vem do servidor (login e /api/account), a administração abre sem pedir o treino (nem depender do 403), o link do
// Separar fica no cartão dele, a releitura usa a leitura leve da cota e um 403 conta_admin dentro de Pessoas não vira laço.
// Renderizado de verdade (Preact + DOM mínimo). Dados fictícios.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#hoje");
(globalThis as any).window = globalThis; // o menu Conta (aparência e lateral) lê `window`
let pedidos: string[] = [];
let resposta: (path: string) => Response = () => Response.json({ ok: true });
(globalThis as any).fetch = async (path: string) => { pedidos.push(path); return resposta(path); };

let M: any, M2: () => Promise<any>;
const dir = mkdtempSync(join(tmpdir(), "ciclo-311-"));
before(async () => {
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { api, souContaAdmin, abrirAdministracao } from "./src/lib/api/index.ts";
        export { Pessoas } from "./src/screens/conta/pessoas.tsx";
        export { default as Conta } from "./src/screens/conta/index.tsx";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  M2 = () => import(`${pathToFileURL(out).href}?de-novo`); // "reabrir o app": o módulo lê o aparelho outra vez
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => {
  nav.loc.hash = "#hoje"; resposta = () => Response.json({ ok: true });
  if (M) await M.api("POST", "/auth/logout", {});
  localStorage.clear(); pedidos = [];
});

const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }
function montar(comp: unknown, props: Record<string, unknown> = {}) {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(comp, props), r);
  return r;
}
const semRede = () => { throw new TypeError("Failed to fetch"); };
const conta = (role: string, extra: Record<string, unknown> = {}) => (p: string) => Response.json(p === "/api/account" ? { account: { id: "c1", role }, ...extra } : { ok: true });

test("o login diz o papel: o app sabe que é a administração sem nenhum 403, lembra ao reabrir e esquece ao sair", async () => {
  resposta = () => Response.json({ ok: true, papel: "owner" });
  await M.api("POST", "/auth/login", {});
  assert.equal(M.souContaAdmin(), true);
  assert.equal((await M2()).souContaAdmin(), true, "reaberto (até sem rede) continua sabendo");
  resposta = () => Response.json({ ok: true });
  await M.api("POST", "/auth/logout", {});
  assert.equal(M.souContaAdmin(), false);
  resposta = () => Response.json({ ok: true, papel: "user" });
  await M.api("POST", "/auth/login", {});
  assert.equal(M.souContaAdmin(), false);
});

test("abrir a administração não pede o treino: confere o papel em /api/account e vai para Pessoas", async () => {
  resposta = () => Response.json({ ok: true, papel: "owner" });
  await M.api("POST", "/auth/login", {});
  pedidos = []; resposta = conta("owner");
  assert.equal(await M.abrirAdministracao(), true);
  assert.deepEqual(pedidos, ["/api/account"]);
  assert.equal(nav.loc.hash, "#conta/pessoas");
  nav.loc.hash = "#hoje"; resposta = semRede;
  assert.equal(await M.abrirAdministracao(), true, "sem rede vale o que o aparelho sabe");
  assert.equal(nav.loc.hash, "#conta/pessoas");
  nav.loc.hash = "#hoje"; resposta = conta("owner", { aceitePendente: true });
  assert.equal(await M.abrirAdministracao(), true);
  assert.match(nav.loc.hash, /^#entrar\?modo=aceite/);
});

test("aparelho marcado como administração, mas a sessão é de treino: desmarca e carrega o treino; sessão vencida sobe o 401", async () => {
  resposta = () => Response.json({ ok: true, papel: "owner" });
  await M.api("POST", "/auth/login", {});
  resposta = conta("user");
  assert.equal(await M.abrirAdministracao(), false);
  assert.equal(M.souContaAdmin(), false);
  assert.equal(nav.loc.hash, "#hoje");
  resposta = () => Response.json({ ok: true, papel: "owner" });
  await M.api("POST", "/auth/login", {});
  resposta = () => Response.json({ error: "x", code: "entrar" }, { status: 401 });
  await assert.rejects(M.abrirAdministracao(), (e: any) => e.status === 401);
});

test("o arranque só pede o treino quando não abriu a administração", () => {
  const main = readFileSync(join(WEB, "src", "main.tsx"), "utf8");
  assert.match(main, /if \(!\(souContaAdmin\(\) && await abrirAdministracao\(\)\)\) await loadServer\(\);/);
});

const PESSOAS = {
  fase: null, vagas: { texto: "1 de 5 vagas", pendentes: 0, livres: 4, cheio: false }, motivo: null, separada: false,
  people: [{ id: "p1", nome: "Dona", role: "owner", espelhoAutorizado: false, createdAt: 1, lastSeenAt: 1, eu: true }], invites: [], log: [],
};
const secao = (r: No, id: string) => r.todos().find((e) => e.getAttribute("aria-labelledby") === id)!;
const pronto = (r: No) => ate(() => !!secao(r, "pp-conv"));

test("o link do Separar aparece no cartão Separar, não no Convidar, e a frase não se repete", async () => {
  const LINK = "https://ciclo.exemplo.test/#convite/ficticio-admin";
  resposta = (p) => Response.json(p === "/api/account/people" ? PESSOAS : { codigo: "ficticio-admin", link: LINK });
  nav.loc.hash = "#conta/pessoas";
  const r = montar(M.Pessoas);
  await pronto(r);
  assert.equal(texto(r).match(/esta conta vira a sua conta de treino/g)?.length, 1, "a explicação fica só no cartão Separar");
  const campo = r.todos().find((e) => e.getAttribute("id") === "pp-adm-email")!;
  campo.value = "adm.teste@exemplo.test"; campo.dispatch("input");
  await ate(() => !secao(r, "pp-adm").todos().some((e) => e.localName === "button" && e.hasAttribute("disabled")));
  secao(r, "pp-adm").todos().find((e) => e.localName === "form")!.dispatch("Submit");
  await ate(() => texto(r).includes(LINK));
  assert.ok(texto(secao(r, "pp-adm")).includes(LINK), "no cartão Separar");
  assert.ok(!texto(secao(r, "pp-conv")).includes(LINK), "não no Convidar");
  assert.equal(secao(r, "pp-adm").porClasse("pri").length, 1, "um .pri por cartão");
});

test("403 conta_admin de dentro de #conta/pessoas: não navega, não repete o pedido e mostra o erro com a nova tentativa", async () => {
  resposta = () => Response.json({ error: "a conta de administração não usa treino", code: "conta_admin" }, { status: 403 });
  nav.loc.hash = "#conta/pessoas";
  const r = montar(M.Pessoas);
  await ate(() => /Tentar com Face ID/.test(texto(r)));
  await new Promise((ok) => setTimeout(ok, 80));
  assert.equal(nav.loc.hash, "#conta/pessoas");
  assert.equal(M.souContaAdmin(), true);
  assert.equal(pedidos.filter((p) => p === "/api/account/people").length, 1, "sem laço");
  assert.match(texto(r), /Tentar com Face ID/);
});

test("a releitura silenciosa de Pessoas usa a leitura leve da cota", () => {
  const src = readFileSync(join(WEB, "src", "screens", "conta", "pessoas.tsx"), "utf8");
  assert.match(src, /apiQuieto<.*>\("GET", "\/api\/account\/cota"\)/);
  assert.doesNotMatch(src, /apiQuieto.*\/api\/account\/people/);
});

/** Preenche os campos (id → valor), espera o botão habilitar e envia o formulário da seção. */
async function enviar(r: No, idSecao: string, campos: Record<string, string>) {
  for (const [id, valor] of Object.entries(campos)) {
    const c = r.todos().find((e) => e.getAttribute("id") === id)!;
    c.value = valor; c.dispatch("input"); await tick(); await tick();
  }
  await ate(() => !secao(r, idSecao).todos().some((e) => e.localName === "button" && e.hasAttribute("disabled")));
  secao(r, idSecao).todos().find((e) => e.localName === "form" && e.porClasse("chv-salvar").length > 0)!.dispatch("Submit");
}
const compartilharDe = (r: No, idSecao: string) => secao(r, idSecao).todos().find((e) => e.localName === "button" && texto(e) === "Compartilhar");

test("o texto do Compartilhar traz a validade de cada tipo de convite (1 hora na administração, 7 dias no comum)", async () => {
  const enviados: string[] = [];
  (navigator as any).share = async (d: { text: string }) => { enviados.push(d.text); };
  resposta = (p) => Response.json(p === "/api/account/people" ? PESSOAS : { codigo: "ficticio", link: `https://ciclo.exemplo.test/#convite${p.endsWith("/admin") ? "/adm" : "/comum"}` });
  nav.loc.hash = "#conta/pessoas";
  const r = montar(M.Pessoas);
  await pronto(r);
  assert.match(texto(secao(r, "pp-conv")), /O convite vale 7 dias, uma vez/);
  await enviar(r, "pp-adm", { "pp-adm-email": "adm.teste@exemplo.test" });
  await ate(() => !!compartilharDe(r, "pp-adm"));
  compartilharDe(r, "pp-adm")!.click();
  await enviar(r, "pp-conv", { "pp-nome": "Caio", "pp-email": "caio.teste@exemplo.test" });
  await ate(() => !!compartilharDe(r, "pp-conv"));
  compartilharDe(r, "pp-conv")!.click();
  await ate(() => enviados.length === 2);
  assert.match(enviados[0]!, /vale 1 hora, uma vez/);
  assert.match(enviados[1]!, /^Caio, você foi convidado.*vale 7 dias, uma vez/);
  const src = readFileSync(join(WEB, "src", "screens", "conta", "pessoas.tsx"), "utf8");
  assert.doesNotMatch(src, /\d+ (dias|horas?)\b/, "nenhuma validade escrita à mão");
});

test("menu Conta: 'saia e entre com a conta de treino' só depois de separar", async () => {
  const abrir = async (separada: boolean) => {
    resposta = (p) => Response.json(p === "/api/account" ? { account: { id: "c1", role: "owner", name: "Dona", email: "dona.teste@exemplo.test" }, separada } : p === "/api/account/people" ? PESSOAS : {});
    nav.loc.hash = "#conta";
    const r = montar(M.Conta, { route: { screen: "conta", parts: [], query: {} } });
    await ate(() => /Conta de administração/.test(texto(r)));
    await tick();
    return texto(r);
  };
  assert.doesNotMatch(await abrir(false), /saia e entre com ela/);
  assert.match(await abrir(true), /Esta conta só administra convites e pessoas\. Treino, Chat e IA ficam na sua conta de treino: saia e entre com ela\./);
});

const primarios = (r: No, idSecao: string) => secao(r, idSecao).porClasse("pri").map(texto);
const links = () => (p: string) => Response.json(p === "/api/account/people" ? PESSOAS : { codigo: "ficticio", link: `https://ciclo.exemplo.test/#convite${p.endsWith("/admin") ? "/adm" : "/comum"}` });

test("o link do Separar fica na tela depois de gerar um convite comum, diz que vale 1 hora e respira da dica de cima", async () => {
  resposta = links();
  nav.loc.hash = "#conta/pessoas";
  const r = montar(M.Pessoas);
  await pronto(r);
  await enviar(r, "pp-adm", { "pp-adm-email": "adm.teste@exemplo.test" });
  await ate(() => texto(secao(r, "pp-adm")).includes("#convite/adm"));
  assert.match(texto(secao(r, "pp-adm")), /Vale 1 hora, uma vez\./);
  await enviar(r, "pp-conv", { "pp-nome": "Caio", "pp-email": "caio.teste@exemplo.test" });
  await ate(() => texto(secao(r, "pp-conv")).includes("#convite/comum"));
  assert.ok(texto(secao(r, "pp-adm")).includes("#convite/adm"), "o do Separar continua");
  assert.ok(!texto(secao(r, "pp-adm")).includes("#convite/comum"));
  assert.ok(!texto(secao(r, "pp-conv")).includes("#convite/adm"));
  assert.match(readFileSync(join(WEB, "src", "app.css"), "utf8"), /\.conta-convite\{[^}]*margin-top:var\(--sp-3\)/);
});

test("Convidar tem um só .pri: 'Gerar convite' sem link, 'Compartilhar' com link", async () => {
  resposta = links();
  nav.loc.hash = "#conta/pessoas";
  const r = montar(M.Pessoas);
  await pronto(r);
  assert.deepEqual(primarios(r, "pp-conv"), ["Gerar convite"]);
  await enviar(r, "pp-conv", { "pp-nome": "Caio", "pp-email": "caio.teste@exemplo.test" });
  await ate(() => !!compartilharDe(r, "pp-conv"));
  await tick();
  assert.deepEqual(primarios(r, "pp-conv"), ["Compartilhar"]);
});
