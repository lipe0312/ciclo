// #644 Com os textos publicados (simulado): o dono conclui o primeiro acesso num banco novo, em que /auth/legal ainda não tem nome, só o
// contato; e os passos do Aviso de saúde e da Medição levam ao texto inteiro. Servidor falso, dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#entrar");
let ctl: { nome: string | null; email: string | null } = { nome: null, email: null };
(globalThis as any).fetch = async (p: string) => p === "/auth/legal" ? Response.json({ controlador: ctl })
  : p === "/auth/setup/conferir" ? Response.json({ ok: true }) : Response.json({ error: "?" }, { status: 404 });
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, userAgent: "Mozilla/5.0 (iPhone) Version/17.4 Mobile Safari/604.1", credentials: {} } });
(globalThis as any).PublicKeyCredential = class {};
(globalThis as any).window = globalThis;

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-644-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Cadastro } from "./src/screens/entrar/cadastro.tsx"; export { ConteudoPasso } from "./src/screens/entrar/aceite-passos.tsx";
      export { TEXTOS_LEGAIS, CATALOGO, PASSOS_CADASTRO } from "@ciclo/core/consentimento"; export { CONSENT_VERSAO } from "@ciclo/core"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
  const textos = M.TEXTOS_LEGAIS as { doc: string; versao: string; publicadoEm: string | null }[];
  textos.forEach((t) => { t.publicadoEm = "2027-01-05"; });
  for (const d of ["termos", "privacidade"]) M.CONSENT_VERSAO[d] = textos.find((t) => t.doc === d)!.versao;
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); });
const tick = () => new Promise((r) => setTimeout(r, 120));
const montar = async (v: unknown) => { const r = document.createElement("div") as unknown as No; raizes.push(r); M.render(v, r); await tick(); return r; };
const botao = (n: No, t: string) => n.todos().find((e) => e.localName === "button" && texto(e).startsWith(t));
const enviar = async (n: No) => { n.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick(); await tick(); };
const digitar = async (n: No, id: string, v: string) => { const c = n.todos().find((e) => e.getAttribute("id") === id)!; c.value = v; c.dispatch("input"); await tick(); };
async function donoNosTermos() {
  const r = await montar(M.h(M.Cadastro, { modo: "dono", siteKey: null, onSair() {} }));
  await digitar(r, "cad-setup", "codigo-ficticio-0123"); await digitar(r, "cad-email", "dona@exemplo.com"); await enviar(r);
  await digitar(r, "cad-nome", "Dona"); await digitar(r, "cad-sobre", "Fictícia"); await enviar(r);
  assert.match(texto(r), /Termos e privacidade/);
  return r;
}
const FALTA = /Não deu para carregar quem responde pelos seus dados/;

test("primeiro acesso do dono em banco novo: o nome digitado vale, e da rota basta o contato", async () => {
  ctl = { nome: null, email: "contato@exemplo.com" };
  const r = await donoNosTermos();
  assert.doesNotMatch(texto(r), FALTA);
  for (const c of r.todos().filter((e) => e.getAttribute("type") === "checkbox")) { (c as any).checked = true; c.dispatch("change"); await tick(); }
  await enviar(r);
  assert.match(texto(r), /Sua idade/, "passa dos termos para o passo seguinte");
});

test("primeiro acesso do dono sem o contato configurado: continua travado", async () => {
  ctl = { nome: null, email: null };
  const r = await donoNosTermos();
  assert.match(texto(r), FALTA);
  assert.equal(botao(r, "Continuar"), undefined);
});

test("os passos do Aviso de saúde e da Medição têm o link do texto inteiro; o passo só da idade não", async () => {
  const link = async (passo: string, itens?: string[]) => {
    const p = M.PASSOS_CADASTRO.find((x: any) => x.passo === passo);
    const r = await montar(M.h(M.ConteudoPasso, { p: { ...p, itens: itens ?? p.itens }, esc: {}, marcar() {} }));
    return r.todos().filter((e) => e.localName === "a").map((a) => [a.getAttribute("href"), a.getAttribute("target"), texto(a)]);
  };
  assert.deepEqual(await link("aviso"), [["#termos/saude", "_blank", "Ler o Aviso de saúde completo"]]);
  assert.deepEqual(await link("medicao"), [["#termos/medicao", "_blank", "Ler o texto de Medição e cookies completo"]]);
  assert.deepEqual(await link("aviso", ["maior18"]), []);
});
