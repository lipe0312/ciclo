// #633 O aceite de texto PUBLICADO só se conclui com quem responde pelos dados (nome e contato do /auth/legal): cadastro, re-aceite e
// medição. Com os textos de hoje nada muda. "O que mudou" não mostra marcador. Servidor falso, dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#convite");
type Ctl = { nome: string | null; email: string | null } | "falha";
let ctl: Ctl = "falha";
const posts: { p: string; body: any }[] = [];
const PREVIA = { reset: false, nome: "Bia", emailMascarado: "…@exemplo.com", por: "Dona Teste", expiresAt: Date.now() + 3 * 86_400_000, fimTestes: "2027-01-31" };
const CONSENTS = { pendentes: ["termos"], aceitePendente: true, itens: [{ item: "termos", estado: "aceito", versaoVigente: "2026-12-18", mudou: ["Dúvidas e pedidos: {{CONTATO}}.", "Responde: {{CONTROLADOR}}."] }] };
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  if (init?.method === "POST" && p !== "/auth/convite") posts.push({ p, body: JSON.parse(String(init.body)) });
  if (p === "/auth/legal") return ctl === "falha" ? Response.json({ error: "falhou" }, { status: 500 }) : Response.json({ controlador: ctl });
  if (p === "/auth/convite") return Response.json(PREVIA);
  if (p === "/api/account") return Response.json({ account: { id: "u-ficticia-1", role: "user" } });
  if (p === "/api/account/consents") return Response.json(CONSENTS);
  if (p === "/api/account/consent") return Response.json({ ok: true, pendentes: [] });
  return Response.json({ error: "?" }, { status: 404 });
};
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, userAgent: "Mozilla/5.0 (iPhone) Version/17.4 Mobile Safari/604.1", credentials: {} } });
(globalThis as any).PublicKeyCredential = class {};
(globalThis as any).window = globalThis;

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-633a-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Cadastro } from "./src/screens/entrar/cadastro.tsx"; export { Reaceite } from "./src/screens/entrar/reaceite.tsx";
      export { TEXTOS_LEGAIS } from "@ciclo/core/consentimento"; export { CONSENT_VERSAO } from "@ciclo/core"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
let desfazer = () => {};
after(() => { desfazer(); for (const r of raizes) M.render(null, r); });
const tick = () => new Promise((r) => setTimeout(r, 120));
function publicar(sim: boolean) {
  desfazer();
  if (!sim) return;
  const textos = M.TEXTOS_LEGAIS as { doc: string; versao: string; publicadoEm: string | null }[], antes = { ...M.CONSENT_VERSAO };
  textos.forEach((t) => { t.publicadoEm = "2027-01-05"; });
  for (const d of ["termos", "privacidade"]) M.CONSENT_VERSAO[d] = textos.find((t) => t.doc === d)!.versao;
  desfazer = () => { textos.forEach((t) => { t.publicadoEm = null; }); Object.assign(M.CONSENT_VERSAO, antes); desfazer = () => {}; };
}
async function montar(tela: "Cadastro" | "Reaceite", props: object) {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(M[tela], props), r); await tick(); await tick();
  return r;
}
const botao = (n: No, t: string) => n.todos().find((e) => e.localName === "button" && texto(e).startsWith(t));
const enviar = async (n: No, rotulo: string) => { let f: No | null = botao(n, rotulo)!; while (f && f.localName !== "form") f = f.parentNode; f!.dispatch("Submit"); await tick(); };
const digitar = async (n: No, id: string, v: string) => { const c = n.todos().find((e) => e.getAttribute("id") === id)!; c.value = v; c.dispatch("input"); await tick(); };
async function passoDosTermos() {
  const r = await montar("Cadastro", { modo: "convite", codigo: "ABCD-EFGH-IJKL-MNOP", siteKey: null, onSair() {} });
  await enviar(r, "Aceitar o convite");
  await digitar(r, "cad-email", "bia@exemplo.com"); await digitar(r, "cad-sobre", "Teste");
  await enviar(r, "Continuar"); await tick();
  assert.match(texto(r), /Termos e privacidade/);
  return r;
}
const FALTA = /Não deu para carregar quem responde pelos seus dados/;
const travado = (r: No, rotulo: string) => { const b = botao(r, rotulo); return !b || b.hasAttribute("disabled") || !!b.parentNode?.hasAttribute("disabled"); };

test("cadastro com os textos de hoje: segue como está, mesmo sem /auth/legal", async () => {
  publicar(false); ctl = "falha";
  const r = await passoDosTermos();
  assert.ok(!travado(r, "Continuar"));
  assert.doesNotMatch(texto(r), FALTA);
});

test("cadastro com texto publicado: sem o controlador (ou sem o contato) não passa; Tentar de novo libera", async () => {
  publicar(true);
  for (const ruim of ["falha", { nome: null, email: "contato@exemplo.com" }, { nome: "Ana Teste", email: null }] as Ctl[]) {
    ctl = ruim;
    const r = await passoDosTermos();
    assert.match(texto(r), FALTA, JSON.stringify(ruim));
    assert.ok(travado(r, "Continuar"), JSON.stringify(ruim));
    ctl = { nome: "Ana Teste", email: "contato@exemplo.com" };
    botao(r, "Tentar de novo")!.click(); await tick();
    assert.ok(!travado(r, "Continuar"));
    assert.doesNotMatch(texto(r), FALTA);
  }
});

test("re-aceite: 'O que mudou' com o nome e o contato no lugar dos marcadores; sem eles não grava", async () => {
  publicar(true); ctl = "falha"; posts.length = 0;
  const r = await montar("Reaceite", { volta: "#hoje" });
  assert.doesNotMatch(texto(r), /\{\{/);
  assert.match(texto(r), FALTA);
  const caixa = r.todos().find((e) => e.getAttribute("type") === "checkbox")!;
  (caixa as any).checked = true; caixa.dispatch("change"); await tick();
  assert.ok(travado(r, "Aceitar e continuar"));
  await enviar(r, "Aceitar e continuar");
  assert.equal(posts.length, 0, "nem pelo Enter do formulário");
  ctl = { nome: "Ana Teste", email: "contato@exemplo.com" };
  botao(r, "Tentar de novo")!.click(); await tick();
  assert.match(texto(r), /Dúvidas e pedidos: contato@exemplo\.com\./);
  assert.match(texto(r), /Responde: Ana Teste\./);
  assert.ok(!travado(r, "Aceitar e continuar"));
});

test("re-aceite: o marcador em 'O que mudou' já exige o controlador, mesmo com o app aberto de antes da publicação", async () => {
  publicar(false); ctl = "falha";
  const r = await montar("Reaceite", { volta: "#hoje" });
  assert.doesNotMatch(texto(r), /\{\{/);
  assert.match(texto(r), FALTA);
});
