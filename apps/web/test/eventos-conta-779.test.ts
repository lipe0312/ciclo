// #779 Conta › Segurança: a folha "Atividade da conta" (carrega sob demanda) mostra os eventos, o vazio e a falha com "Tentar de novo".
// Renderizada de verdade (Preact + DOM mínimo). Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#conta/seguranca");
(globalThis as { window?: unknown }).window ??= globalThis;
let resposta: () => Response = () => Response.json({ eventos: [] });
const chamadas: string[] = [];
(globalThis as any).fetch = async (path: string, init?: RequestInit) => { chamadas.push(`${init?.method ?? "GET"} ${path}`); return resposta(); };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-779-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { FolhaEventos } from "./src/screens/conta/eventos.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); assert.ok(ok()); }
const abrir = (props = {}) => { const r = new No("div") as any; M.render(M.h(M.FolhaEventos, props), r); return r; };
/** O que a tela promete, com a lista cheia ou vazia. */
const promessas = (t: string) => {
  assert.match(t, /No app, só você vê esta lista/); assert.doesNotMatch(t, /(^|\. ?)Só você vê/);
  assert.match(t, /180 dias/); assert.match(t, /Não dá para apagar um registro só/); assert.match(t, /tudo sai junto com a conta/);
};
const T = Date.UTC(2026, 11, 31, 17, 32);

test("mostra cada evento com texto claro e hora; a tentativa sem sucesso vem marcada também por palavra", async () => {
  resposta = () => Response.json({ eventos: [
    { tipo: "entrada", meio: "passkey", resultado: "falha", aparelho: null, vezes: 3, em: T }, { tipo: "entrada", meio: "google", resultado: "ok", aparelho: "iPhone", vezes: 1, em: T },
  ] });
  const r = abrir();
  await ate(() => /tentativas/.test(texto(r)));
  const t = texto(r);
  assert.match(t, /3 tentativas de entrada sem sucesso/); assert.match(t, /Entrada com o Google/); assert.match(t, /31\/12 às 14:32 · iPhone/);
  assert.match(t, /pode ter sido você/);
  promessas(t);
  assert.deepEqual(chamadas, ["GET /api/account/eventos"]);
});

test("vazio diz que está vazio; falha não finge lista vazia e deixa tentar de novo", async () => {
  resposta = () => Response.json({ eventos: [] });
  const v = abrir();
  await ate(() => /Nada registrado ainda/.test(texto(v)));
  promessas(texto(v));
  resposta = () => Response.json({ error: "x" }, { status: 500 });
  const r = abrir();
  await ate(() => /Tentar de novo/.test(texto(r)));
  assert.doesNotMatch(texto(r), /Nada registrado/);
  resposta = () => Response.json({ eventos: [{ tipo: "exportacao", meio: null, resultado: "ok", aparelho: "Mac", vezes: 1, em: T }] });
  const b = r.todos().find((e: any) => e.localName === "button" && /Tentar de novo/.test(texto(e)));
  b.click();
  await ate(() => /Cópia dos dados exportada/.test(texto(r)));
});

test("não reconheceu: a saída cobre passkey, conector, códigos e sessões, com atalho; na administração não há conector", async () => {
  resposta = () => Response.json({ eventos: [] });
  let abriu = 0;
  const r = abrir({ passkeys: () => { abriu++; } });
  await ate(() => /Nada registrado/.test(texto(r)));
  const t = texto(r);
  for (const x of [/apague a passkey que não é sua/i, /revogue o conector/i, /códigos novos/i, /Sair de todos/]) assert.match(t, x);
  r.todos().find((e: any) => e.localName === "button" && /Face ID e passkeys/.test(texto(e))).click();
  assert.equal(abriu, 1);
  assert.equal(r.todos().find((e: any) => e.localName === "a" && /Sua IA/.test(texto(e))).getAttribute("href"), "#perfil/ia");
  assert.doesNotMatch(t, /Google/, "sem Google no servidor, não fala dele");
  const comGoogle = abrir({ google: true });
  await ate(() => /Nada registrado/.test(texto(comGoogle)));
  assert.match(texto(comGoogle), /confira o Google conectado/);
  const adm = abrir({ passkeys: () => {}, admin: true });
  await ate(() => /Nada registrado/.test(texto(adm)));
  assert.doesNotMatch(texto(adm), /Sua IA|conector/i);
});

test("a folha só baixa no toque: Segurança não a importa direto", () => {
  const src = readFileSync(join(WEB, "src/screens/conta/seguranca.tsx"), "utf8");
  assert.match(src, /import\("\.\/eventos\.tsx"\)/);
  assert.doesNotMatch(src, /from "\.\/eventos\.tsx"/);
});
