// #379 Conta → Uso e conformidade: renderizado de verdade (Preact + DOM mínimo). Normal (números, "< 5", nenhuma pessoa), vazio
// (Estado que diz o próximo passo, conformidade continua) e erro (Tentar com Face ID). O link fica só na lista da Conta do dono.
// Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#conta/uso");
let resposta: (path: string) => Response | Promise<Response> = () => Response.json({});
const pedidos: string[] = [];
(globalThis as any).fetch = async (path: string) => { pedidos.push(path); return resposta(path); };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-379-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Uso } from "./src/screens/conta/uso.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); });
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }
function montar() { const r = document.createElement("div") as unknown as No; raizes.push(r); M.render(M.h(M.Uso, {}), r); return r; }

const CONF = {
  documentos: [{ item: "termos", rotulo: "Termos de uso", versao: "2026-12-18", obrigatorio: true, aceitos: "≥ 10", pendentes: "< 5" }],
  foto: "2026-12-13", medicao: { vigente: false, versao: "2026-12-18", optaram: "< 5", naoOptaram: "—" }, pedidosTitular: { disponivel: false, issue: 218 },
};
const USO = {
  periodo: { dias: 7, de: "2026-12-07", ate: "2026-12-13", semanas: 1 },
  telas: [{ chave: "treino", pessoasDia: 13, vezes: 29 }, { chave: "outros", pessoasDia: 5, vezes: 6 }],
  acoes: [{ chave: "iniciar_treino", pessoasDia: 9, vezes: 30 }, { chave: "outros", pessoasDia: 5, vezes: 7 }],
  ia: { sim: 11, nao: "< 5", pct: null }, semanasGeradas: [{ origem: "app", pessoasDia: 5 }, { origem: "chat", pessoasDia: "< 5" }],
  ativos: [{ de: "2026-12-07", ate: "2026-12-13", mediaDia: 8, dias: 2 }], vazio: false,
};

test("normal: telas, ativos, IA, aceites com \"< 5\"; período de 7 dias; nenhuma pessoa", async () => {
  resposta = () => Response.json({ uso: USO, conformidade: CONF });
  const r = montar();
  await ate(() => /Telas mais vistas/.test(texto(r)));
  const t = texto(r);
  for (const s of ["Telas mais vistas", "Treino", "13", "29 vezes", "Outras telas (juntas)", "Pessoas ativas", "07/12 a 13/12", "IA conectada", "Termos de uso", "≥ 10 aceitaram", "< 5 pendentes", "Foto de 13/12", "Medição detalhada", "Desligada", "Exportar CSV",
    "Ações mais usadas", "Iniciar treino", "30 vezes", "Outras ações (juntas)", "Modelo do registro de incidentes (o registro fica fora do git, em arquivo seu)"])
    assert.ok(t.includes(s), `falta "${s}" em: ${t.slice(0, 400)}`);
  assert.ok(pedidos.some((p) => p === "/api/admin/uso?dias=7"));
  assert.doesNotMatch(t, /@|Bia|Fictíci/);
  assert.ok(t.includes("versão 18/12/2026"), "#378 data de versão como na Privacidade");
  assert.doesNotMatch(t, /virar código|2026-12-18/);
});

test("vazio: diz o próximo passo e a conformidade continua", async () => {
  resposta = () => Response.json({ uso: { ...USO, telas: [], ativos: [{ ...USO.ativos[0], mediaDia: "< 5", dias: 0 }], vazio: true }, conformidade: CONF });
  const r = montar();
  await ate(() => /Ainda sem números/.test(texto(r)));
  assert.match(texto(r), /Quando a semana fechar/);
  assert.match(texto(r), /Aceites da versão vigente/);
  assert.doesNotMatch(texto(r), /Telas mais vistas/);
});

test("erro 500 ou rede: uma frase só, e não pede Face ID", async () => {
  for (const f of [() => Response.json({ error: "erro interno" }, { status: 500 }), () => { throw new TypeError("Failed to fetch"); }]) {
    resposta = f;
    const r = montar();
    await ate(() => /Não deu para carregar o painel/.test(texto(r)));
    const t = texto(r);
    assert.match(t, /Tentar de novo/);
    assert.doesNotMatch(t, /Face ID/);
    assert.equal((t.match(/tente de novo/gi) ?? []).length, 1, t);
  }
});

test("erro 403 de Face ID vencido (sem passkey neste ambiente): pede o Face ID", async () => {
  resposta = () => Response.json({ error: "confirme", code: "admin_passkey" }, { status: 403 });
  const r = montar();
  await ate(() => /Não deu para carregar o painel/.test(texto(r)));
  assert.match(texto(r), /Tentar com Face ID/);
});

test("o link mora só na lista da Conta do dono (dono: true); a tela é arquivo próprio e baixa à parte", () => {
  const idx = readFileSync(join(WEB, "src/screens/conta/index.tsx"), "utf8");
  assert.match(idx, /id: "uso", nm: "Uso e conformidade"[^\n]*dono: true/);
  assert.match(idx, /telaLenta<object>\(\(\) => import\("\.\/uso\.tsx"\)/);
});
