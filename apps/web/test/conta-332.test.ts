// #332 Testes dos itens 1–5 da #268 (conta de administração) e conferência dos itens 2 e 3 da #332. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const ler = (p: string) => readFileSync(join(WEB, "src", p), "utf8");
instalarNavegador("#hoje");
let resposta: (path: string, init?: RequestInit) => Response = () => Response.json({ ok: true });
(globalThis as any).fetch = async (path: string, init?: RequestInit) => resposta(path, init);

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-332-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { api, souContaAdmin } from "./src/lib/api/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

test("#268 papel: 403 conta_admin liga a flag; logout, login, cadastro e recuperação desligam (sessão nova descobre o papel de novo)", async () => {
  for (const rota of ["/auth/logout", "/auth/login", "/auth/register", "/auth/recover"]) {
    resposta = () => Response.json({ error: "x", code: "conta_admin" }, { status: 403 });
    await M.api("GET", "/api/state").catch(() => {});
    assert.equal(M.souContaAdmin(), true, `liga antes de ${rota}`);
    resposta = () => Response.json({ ok: true });
    await M.api("POST", rota, {});
    assert.equal(M.souContaAdmin(), false, `${rota} limpa a flag`);
  }
});

test("#268 a administração não monta a barra de treino nem o lembrete, e só enxerga Conta e Mais", () => {
  const app = ler("app.tsx");
  assert.match(app, /\{!adm && <MiniBarra screen=\{screen\} \/>\}/);
  assert.match(app, /\{!adm && <Pilula /);
  assert.match(app, /if \(!adm\) void import\(".\/lib\/lembrete-diario/);
  assert.match(app, /const wanted = adm \? \(pedida === "mais" \? "mais" : "conta"\)/);
});

test("#268 o 403 conta_admin não vira 'Não deu para carregar' no Hoje nem na Semana", () => {
  assert.match(ler("screens/hoje/estado.ts"), /!H\.view && !ehContaAdmin\(e\)/);
  assert.match(ler("screens/semana/estado.ts"), /ehContaAdmin\(e\)\) return/);
  assert.match(ler("main.tsx"), /if \(souContaAdmin\(\)\) return;/);
});

test("#268 Conta: 'Mais' como Voltar só com Primeiros passos pendente; o '‹ Conta' do detalhe some na casca larga", () => {
  assert.match(ler("screens/conta/index.tsx"), /S\.onboarding === "pendente" && <Botao v="texto" cls="conta-voltar" href="#mais">/);
  assert.match(ler("screens/conta/conta.css"), /@container casca \(min-width:820px\)\{\.conta-detalhe \.conta-voltar\{display:none\}\}/);
});

test("#332 a lateral (.side) é sticky no topo e com a altura da janela: não termina no meio da página", () => {
  const css = ler("lib/lateral/lateral.css");
  const m = css.match(/\.side\{([^}]*)\}/);
  assert.ok(m, "regra .side não achada");
  assert.match(m![1], /position:sticky/);
  assert.match(m![1], /top:0/);
  assert.match(m![1], /height:100dvh/);
});

test("#332 Sobre: os dois links têm alvo de 44 px (flex + min-height do toque)", () => {
  assert.match(ler("screens/conta/linhas.css"), /\.sobre-card \.link44\.sobre-link\{display:flex;align-items:center;min-height:var\(--alvo\);padding:0\}/);
  const sobre = ler("screens/mais/sobre.tsx");
  assert.equal((sobre.match(/class="link44 sobre-link"/g) ?? []).length, 2);
});
