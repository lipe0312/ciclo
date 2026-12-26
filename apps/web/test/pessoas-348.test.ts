// #348 Efeito da faixa viva de Pessoas (releitura silenciosa na volta à aba): aba oculta = zero chamadas; 401/403 vira "parar" e NÃO
// leva a #entrar; o cleanup solta os ouvintes ao desmontar. Renderizado de verdade (Preact + DOM mínimo). Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#conta/pessoas");
const g = globalThis as any;
const ouvintes = new Map<string, Set<() => void>>();
const chave = (alvo: string, t: string) => `${alvo}:${t}`;
for (const [alvo, o] of [["doc", g.document], ["win", g]] as const) {
  o.addEventListener = (t: string, f: () => void) => { const k = chave(alvo, t); (ouvintes.get(k) ?? ouvintes.set(k, new Set()).get(k)!).add(f); };
  o.removeEventListener = (t: string, f: () => void) => { ouvintes.get(chave(alvo, t))?.delete(f); };
}
const disparar = (alvo: string, t: string) => [...(ouvintes.get(chave(alvo, t)) ?? [])].forEach((f) => f());
const total = () => [...ouvintes.values()].reduce((n, s) => n + s.size, 0);

let chamadas = 0;
const caminhos: string[] = [];
let modo: "ok" | "401" | "403" | "aceite" = "ok";
g.fetch = async (path: string) => {
  if (path !== "/api/account/people" && path !== "/api/account/cota") return Response.json({ ok: true });
  chamadas++; caminhos.push(path); // #311 a carga usa a lista; a releitura, só a cota
  if (chamadas > 1 && modo === "401") return Response.json({ error: "entre", code: "entrar" }, { status: 401 });
  if (chamadas > 1 && modo === "403") return Response.json({ error: "faceid", code: "reauth" }, { status: 403 });
  if (chamadas > 1 && modo === "aceite") return Response.json({ error: "aceite", code: "aceite" }, { status: 403 });
  return Response.json({ fase: null, vagas: { texto: "1 de 5 vagas", pendentes: 0, livres: 4, cheio: false }, motivo: null, alertaEscritasPct: 10, separada: true,
    people: [{ id: "p1", nome: "Dona", role: "owner", espelhoAutorizado: false, createdAt: 1, lastSeenAt: 1, eu: true }], invites: [], log: [] });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-348-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Pessoas } from "./src/screens/conta/pessoas.tsx"; export { S, C } from "./src/lib/store/index.ts"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }

async function abrir() {
  chamadas = 0; caminhos.length = 0; modo = "ok"; nav.loc.hash = "#conta/pessoas"; ouvintes.clear();
  const real = Date.now; let agora = 10_000_000; Date.now = () => agora;
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Pessoas, {}), r);
  await ate(() => chamadas >= 1 && total() > 0);
  await tick();
  return { r, avancar: (ms: number) => { agora += ms; }, fim: () => { Date.now = real; } };
}

test("aba oculta = zero chamadas; ao voltar visível, uma releitura (com a janela de 1 s)", async () => {
  const { r, avancar, fim } = await abrir();
  try {
    assert.equal(chamadas, 1, "só a carga inicial");
    g.document.hidden = true; avancar(5000);
    disparar("doc", "visibilitychange"); disparar("win", "focus"); disparar("win", "online");
    await tick(); await tick();
    assert.equal(chamadas, 1, "oculta: nenhuma chamada");
    g.document.hidden = false;
    disparar("doc", "visibilitychange"); disparar("win", "focus"); disparar("win", "online");
    await ate(() => chamadas >= 2); await tick();
    assert.equal(chamadas, 2, "volta visível: uma só (visibilitychange + focus + online na mesma janela)");
    assert.deepEqual(caminhos, ["/api/account/people", "/api/account/cota"]);
    M.render(null, r);
  } finally { fim(); }
});

test("cleanup: desmontar solta os ouvintes; depois disso voltar à aba não chama", async () => {
  const { r, avancar, fim } = await abrir();
  try {
    M.render(null, r); await tick();
    assert.equal(total(), 0, "nenhum ouvinte sobrou");
    avancar(5000); g.document.hidden = false;
    disparar("doc", "visibilitychange"); disparar("win", "focus");
    await tick(); await tick();
    assert.equal(chamadas, 1);
  } finally { fim(); }
});

test("401 na releitura vira 'parar' e NÃO leva a #entrar sem ação da pessoa; a agenda não repete", async () => {
  const { r, avancar, fim } = await abrir();
  try {
    modo = "401"; avancar(5000); g.document.hidden = false;
    disparar("win", "focus");
    await ate(() => chamadas >= 2); await tick(); await tick();
    assert.equal(nav.loc.hash, "#conta/pessoas", "continua em Pessoas");
    assert.match(texto(r), /sessão expirou.*Entrar de novo/, "sessão vencida: mensagem com ação para entrar");
    assert.doesNotMatch(texto(r), /Confirme com o Face ID/);
    avancar(5000); disparar("win", "focus"); await tick(); await tick();
    assert.equal(chamadas, 2, "encerrada: não repete");
    M.render(null, r);
  } finally { fim(); }
});

test("403 reauth na releitura vira 'parar' (sem repetir) e pede o Face ID", async () => {
  const { r, avancar, fim } = await abrir();
  try {
    modo = "403"; avancar(5000); g.document.hidden = false;
    disparar("win", "focus");
    await ate(() => chamadas >= 2); await tick(); await tick();
    assert.match(texto(r), /Confirme com o Face ID/);
    assert.equal(nav.loc.hash, "#conta/pessoas");
    avancar(5000); disparar("win", "focus"); await tick(); await tick();
    assert.equal(chamadas, 2);
    M.render(null, r);
  } finally { fim(); }
});

test("403 aceite na releitura: pede para aceitar os termos, sem redirecionar sozinho", async () => {
  const { r, avancar, fim } = await abrir();
  try {
    modo = "aceite"; avancar(5000); g.document.hidden = false;
    disparar("win", "focus");
    await ate(() => chamadas >= 2); await tick(); await tick();
    assert.match(texto(r), /Aceite os termos.*Ver e aceitar/);
    assert.equal(nav.loc.hash, "#conta/pessoas", "não foi para #entrar");
    M.render(null, r);
  } finally { fim(); }
});
