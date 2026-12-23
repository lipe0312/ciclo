// #630 e #635 na tela (Preact + DOM mínimo): o rascunho inteiro vai depois da pergunta da idade, "era um erro?" nos Primeiros passos
// de quem já concluiu, e as escritas do perfil levando quantas correções o aparelho conhecia. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const nav = instalarNavegador("#primeiros-passos/corpo");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
(document as any).querySelector = () => null;
const CONTA = { id: "conta-ana", email: "ana.teste@exemplo.test", name: "Ana", sexo: "feminino", nascimento: "1996-11-15", alturaCm: 165, pesoKg: null, createdAt: 1 };
const chamadas: { method: string; path: string; body: any }[] = [];
let estado: Record<string, unknown> = {};
(globalThis as any).fetch = async (path: string, init: { method?: string; body?: string } = {}) => {
  const method = init.method ?? "GET";
  chamadas.push({ method, path: String(path), body: init.body ? JSON.parse(init.body) : null });
  if (String(path).startsWith("/api/state")) return Response.json(estado);
  return Response.json({ ok: true, copiasCorrigidas: 1, correcoes: 3, perfilTreino: { weightKg: 72, heightCm: 170, age: 30 } });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-630-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { default as PrimeirosPassos, idadePendente } from "./src/screens/primeiros-passos/index.tsx";
        export { S, C, rascunhoPP, loadServer, perfilSync } from "./src/lib/store/index.ts";
        export { salvarPerfil } from "./src/lib/store/regras.ts";
        export { valerNoAparelho, perguntarAoSair } from "./src/lib/era-erro/index.tsx";
        export { queue } from "./src/lib/api/index.ts";
        export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx";
        export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, ".."), loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
let raiz: No, folha: No;
function abrir(passo: string) {
  if (raiz) M.render(null, raiz);
  nav.loc.hash = `#primeiros-passos/${passo}`;
  raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.PrimeirosPassos, { route: { screen: "primeiros-passos", parts: [passo], query: {} } }), raiz);
}
function sair() { M.render(null, raiz); raiz = undefined as unknown as No; }
/** Conta nova (ou já concluída) com o estado vindo do servidor, como no boot. */
async function boot(o: { onboarding?: string; profile?: Record<string, unknown>; correcoes?: number } = {}, limpar = true) {
  if (raiz) sair();
  M.closeSheet(); await tick(40);
  if (limpar) { localStorage.clear(); M.queue.length = 0; }
  estado = { account: CONTA, onboarding: o.onboarding ?? "pendente", profile: o.profile ?? {}, correcoes: o.correcoes ?? 0, gyms: [], week: {} };
  M.perfilSync.pendente = false;
  M.idadePendente.presa = false; M.idadePendente.txt = ""; M.idadePendente.passos.clear();
  await M.loadServer();
  chamadas.length = 0;
  folha = document.createElement("div") as unknown as No;
  let n = 0;
  const desenhar = () => M.render(M.h(M.Folha, { tick: n++ }), folha);
  M.setSheetRerender(desenhar); desenhar();
}
const campo = (id: string) => raiz.todos().find((e) => e.attrs.id === id)!;
const digitar = async (id: string, v: string) => { const c = campo(id); c.value = v; c.dispatch("input"); await tick(); };
const botao = (n: No, rotulo: string) => n.todos().find((e) => (e.localName === "button" || e.localName === "a") && texto(e) === rotulo)!;
const patches = () => chamadas.filter((c) => c.method === "PATCH" && c.path === "/api/profile");

test("#635 pergunta da idade aberta, outro passo respondido e o app recarregado: depois do 18+ vai tudo, não só o corpo", async () => {
  await boot();
  abrir("corpo"); await digitar("pp-age", "16");
  abrir("comida");
  raiz.todos().find((e) => e.localName === "button" && texto(e).startsWith("Leve"))!.click(); await tick();
  botao(raiz, "Continuar").click(); await tick(800);
  assert.deepEqual(patches(), [], "com a pergunta aberta nada sai");
  await boot({}, false); // recarregou: a pergunta e o que esperava na memória somem; o rascunho fica
  abrir("corpo"); await digitar("pp-age", "26");
  await tick(800);
  const data = patches().at(-1)!.body.data;
  assert.deepEqual([data.age, data.diet], [26, { mode: "leve" }]);
  assert.deepEqual(M.rascunhoPP.ler(), {}, "tudo enviado");
});

test("#630 quem já concluiu corrige o peso num passo: ao sair, \"Era um erro?\" leva os valores por onde passou", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90, heightCm: 170, age: 30 } });
  abrir("corpo"); await digitar("pp-weightKg", "200"); await tick(800);
  await digitar("pp-weightKg", "72");
  sair(); await tick(400); // saiu antes do debounce: o passo é gravado e a pergunta vem
  assert.match(texto(folha), /Era um erro\?/);
  botao(folha, "Era um erro").click(); await tick(200);
  const p = patches().find((c) => c.body.eraErro)!;
  assert.deepEqual(p.body, { data: { weightKg: 72 }, eraErro: ["peso"], valorErrado: { peso: [90, 200] } });
});

test("#630 sem mudança, ou nos Primeiros passos pendentes, não há pergunta", async () => {
  for (const onboarding of ["concluido", "pendente"]) {
    await boot({ onboarding, profile: { weightKg: 90 } });
    abrir("corpo");
    if (onboarding === "pendente") { await digitar("pp-weightKg", "200"); await tick(800); await digitar("pp-weightKg", "72"); await tick(800); }
    sair(); await tick(400);
    assert.doesNotMatch(texto(folha), /Era um erro/, onboarding);
  }
});

test("#630 Dados básicos: passou pelo valor certo no caminho, ele vai junto para o trecho não parar nele", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 72 } });
  M.perguntarAoSair({ weightKg: [90, 72, 71] });
  await tick(300);
  botao(folha, "Era um erro").click(); await tick(200);
  assert.deepEqual(patches().at(-1)!.body.valorErrado, { peso: [90, 72, 71] });
});

test("#630 as escritas do perfil levam quantas correções o aparelho conhecia; corrigir aqui atualiza o número", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 }, correcoes: 2 });
  await M.salvarPerfil();
  assert.equal(chamadas.find((c) => c.method === "PUT")!.body.correcoes, 2);
  chamadas.length = 0;
  abrir("corpo"); await digitar("pp-heightCm", "170"); await tick(800);
  assert.equal(patches()[0]!.body.correcoes, 2);
  sair(); await tick(400);
  M.perfilSync.pendente = true; // edição em curso: a releitura não troca o perfil nem o número dela
  await M.valerNoAparelho(CONTA.id, ["peso"], { weightKg: 72, heightCm: 170, age: 30 }, 3);
  assert.equal(M.perfilSync.correcoes, 3);
});

test("#630 rascunho e fila de antes da última correção não trazem o peso de volta para a tela nem para o envio", async () => {
  await boot();
  M.S.account = { ...CONTA };
  M.rascunhoPP.gravar({ weightKg: 200, minutes: 60 });
  M.queue.push({ method: "PUT", path: "/api/profile", conta: CONTA.id, body: { data: { weightKg: 200, daysTarget: 3 } } });
  await boot({ onboarding: "concluido", profile: { weightKg: 72 }, correcoes: 1 }, false);
  assert.deepEqual([M.S.profile.weightKg, M.S.profile.minutes, M.S.profile.daysTarget], [72, 60, 3]);
  assert.deepEqual(M.rascunhoPP.ler(), { minutes: 60 });
});
