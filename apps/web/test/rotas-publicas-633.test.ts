// #633 Rota pública ou sem sessão: o app de verdade (main.tsx) não busca dado nenhum e 401 não vira aviso. Servidor falso que
// responde 401 a tudo em /api/.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const { loc } = instalarNavegador("#privacidade");
const g = globalThis as any;
const ouvintes = new Map<string, Set<() => void>>();
g.addEventListener = (t: string, f: () => void) => { if (!ouvintes.has(t)) ouvintes.set(t, new Set()); ouvintes.get(t)!.add(f); };
g.removeEventListener = (t: string, f: () => void) => { ouvintes.get(t)?.delete(f); };
const disparar = (t: string) => { for (const f of [...(ouvintes.get(t) ?? [])]) f(); };
g.window = g;
Object.defineProperty(g, "navigator", { value: { onLine: true, userAgent: "" }, configurable: true }); // sem service worker
g.setInterval = () => 0; // a conferência de versão é disparada à mão (focus)
g.requestIdleCallback = () => 0;
g.requestAnimationFrame = () => 0;
g.cancelAnimationFrame = () => {};
let raiz: No;
g.document.getElementById = (id: string) => (id === "app" ? raiz : null);
g.document.querySelector = () => null;
g.onstorage = g.onpageshow = null; // #626 no navegador já existem; em módulo, atribuir a global que não existe é erro
g.document.querySelectorAll = () => [];
let pedidos: string[] = [];
let recargas = 0;
loc.reload = () => { recargas++; };
g.fetch = async (p: string) => {
  pedidos.push(String(p));
  return String(p).startsWith("/api/") && p !== "/api/health"
    ? Response.json({ error: "entre de novo", code: "entrar" }, { status: 401 })
    : Response.json({ controlador: { nome: "Ana Teste", email: null }, versoes: {} });
};
const dados = () => pedidos.filter((p) => p.startsWith("/api/") && p !== "/api/health");

let saida = "", dir = "";
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ciclo-633r-"));
  const out = join(dir, "app.mjs");
  await build({
    entryPoints: [join(WEB, "src/main.tsx")], bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty", ".svg": "empty", ".png": "empty" }, external: ["leaflet"],
    // os `?url` do Vite (worker do leitor de PDF) não existem no esbuild
    plugins: [{ name: "url", setup(b) { b.onResolve({ filter: /\?url$/ }, () => ({ path: "url", namespace: "url" })); b.onLoad({ filter: /.*/, namespace: "url" }, () => ({ contents: 'export default "";' })); } }],
  });
  saida = pathToFileURL(out).href;
});
const espera = (ms = 400) => new Promise((ok) => setTimeout(ok, ms));
/** Abre o app do zero na rota `hash` (um módulo novo a cada vez). */
async function abrir(hash: string) {
  loc.hash = hash; pedidos = []; recargas = 0; ouvintes.clear();
  raiz = document.createElement("div") as unknown as No;
  await import(`${saida}?${encodeURIComponent(hash)}`);
  await espera();
  disparar("focus"); disparar("online"); await espera(100);
}

test("rota pública: nenhuma chamada de dado e nenhum aviso por cima do texto", async () => {
  for (const rota of ["#privacidade", "#termos", "#termos/saude", "#entrar", "#seguranca", "#convite/ABCD"]) {
    await abrir(rota);
    assert.deepEqual(dados(), [], rota);
    assert.doesNotMatch(texto(raiz), /Não deu para carregar a semana|entre de novo|Sua sessão/, rota);
  }
});

test("sem sessão: só a conferência da sessão; vai para #entrar sem buscar mais nada nem avisar", async () => {
  await abrir("#hoje");
  assert.match(loc.hash, /^#entrar/);
  const sessao = dados();
  assert.ok(sessao.length && sessao.every((p) => p.startsWith("/api/state")), sessao.join(" "));
  assert.doesNotMatch(texto(raiz), /Não deu para carregar|entre de novo/);
});

// por último: o reload daqui é de mentira, e o app desta instância segue vivo buscando a conta
test("saindo da rota pública o app abre do zero e carrega a conta", async () => {
  await abrir("#termos?v=x");
  loc.hash = "#entrar"; disparar("hashchange");
  assert.equal(recargas, 0, "pública para pública não recarrega");
  loc.hash = "#conta/privacidade"; disparar("hashchange");
  assert.equal(recargas, 1);
});

after(() => { rmSync(dir, { recursive: true, force: true }); setTimeout(() => process.exit(), 50); });
