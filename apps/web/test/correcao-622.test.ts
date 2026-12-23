// #622 A pergunta "era um erro?" na tela (Conta e Dados básicos), com render de verdade (Preact + DOM mínimo): o que vai ao servidor,
// o texto, o peso igual dos botões e o valor errado saindo deste aparelho (perfil em memória e fila). Dados fictícios.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#conta/perfil");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
(document as any).querySelector = () => null;
const chamadas: { method: string; path: string; body: any }[] = [];
let resposta: Record<string, unknown> = {};
(globalThis as any).fetch = async (path: string, init: { method?: string; body?: string } = {}) => {
  chamadas.push({ method: init.method ?? "GET", path: String(path), body: init.body ? JSON.parse(init.body) : null });
  if (String(path).startsWith("/api/state")) return Response.json({ error: "fora" }, { status: 503 });
  if (init.method === "PATCH") return Response.json({ ok: true, perfil: { nome: "Ana", sobrenome: "Teste", sexo: "f", nascimento: null, alturaCm: 170, pesoKg: 72 }, ...resposta });
  return Response.json({ ok: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-622-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { Perfil } from "./src/screens/conta/perfil.tsx";
        export { perguntarAoSair } from "./src/lib/era-erro/index.tsx";
        export { S } from "./src/lib/store/index.ts";
        export { queue, perfilDaConta } from "./src/lib/api/index.ts";
        export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx";
        export { Toast } from "./src/lib/aviso/toast.tsx";
        export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, ".."), loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"], logLevel: "silent",
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
  M.perfilDaConta.atual = () => "conta-ana";
});

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const ACC = { id: "conta-ana", name: "Ana", sobrenome: "Teste", email: "ana@exemplo.com", role: "user", via: null, sexo: "f", nascimento: "1990-05-10", alturaCm: 170, pesoKg: 90 };
let folha: No;
beforeEach(async () => {
  M.closeSheet(); await tick();
  chamadas.length = 0; resposta = { copiasCorrigidas: 2, perfilTreino: { weightKg: 72, heightCm: 170, age: 36 } };
  M.queue.length = 0;
  M.S.account = { ...ACC }; M.S.profile = { ...M.S.profile, weightKg: 90, heightCm: 170, age: 36 };
  folha = document.createElement("div") as unknown as No;
  let n = 0;
  const desenhar = () => M.render(M.h(M.Folha, { tick: n++ }), folha);
  M.setSheetRerender(desenhar); desenhar();
});
async function tela() {
  const raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.Perfil, { acc: ACC, onSalvo: () => {} }), raiz);
  await tick(150);
  return raiz;
}
const digitar = async (raiz: No, id: string, v: string) => { const c = raiz.todos().find((e) => e.attrs.id === id)!; c.value = v; c.dispatch("input"); await tick(); };
const enviar = async (raiz: No) => { raiz.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick(); };
const botoes = () => folha.todos().filter((e) => e.localName === "button" && e.attrs["aria-label"] !== "Fechar");
const clicar = async (rotulo: string, i = 0) => { const b = botoes().filter((e) => texto(e) === rotulo)[i]; assert.ok(b, `sem botão ${rotulo}: ${botoes().map(texto)}`); b.click(); await tick(120); };
const patches = () => chamadas.filter((c) => c.method === "PATCH");

test("um campo: texto claro, botões com o mesmo peso e o valor certo vale neste aparelho (perfil e fila)", async () => {
  M.queue.push({ method: "PATCH", path: "/api/profile", conta: "conta-ana", body: { data: { weightKg: 90, minutes: 45 } } });
  M.queue.push({ method: "PATCH", path: "/api/profile", conta: "conta-bia", body: { data: { weightKg: 90 } } });
  const raiz = await tela();
  await digitar(raiz, "pf-peso", "72"); await enviar(raiz);
  assert.equal(patches().filter((c) => c.path === "/api/account/perfil").length, 0, "nada antes da resposta");
  const t = texto(folha);
  assert.match(t, /Isso não pode ser desfeito/); assert.match(t, /Fechar não salva nada/); assert.match(t, /registros antigos/);
  assert.deepEqual(botoes().map(texto), ["Mudou de verdade", "Era um erro"]);
  assert.equal(botoes()[0]!.className, botoes()[1]!.className, "mesmo peso visual");
  assert.doesNotMatch(botoes()[0]!.className, /\bpri\b/);
  await clicar("Era um erro");
  const conta = patches().find((c) => c.path === "/api/account/perfil")!;
  assert.deepEqual(conta.body, { pesoKg: 72, eraErro: ["peso"], de: { pesoKg: 90 } });
  // o que estava na fila saiu antes da correção, e nada no aparelho volta com o valor errado
  assert.ok(chamadas.findIndex((c) => c.path === "/api/profile") < chamadas.findIndex((c) => c.path === "/api/account/perfil"));
  assert.equal(M.S.profile.weightKg, 72);
  assert.equal(M.queue.find((q: any) => q.conta === "conta-bia")!.body.data.weightKg, 90, "fila de outra conta não muda");
  assert.match(texto(raiz), /não atualizou/, "a falha ao recarregar aparece");
});

test("fila que não saiu (sem sinal para ela) é reescrita com o valor certo", async () => {
  const raiz = await tela();
  await digitar(raiz, "pf-peso", "72"); await enviar(raiz);
  const original = globalThis.fetch;
  (globalThis as any).fetch = async (path: string, init: any) => {
    if (path === "/api/profile") throw new TypeError("sem rede");
    return original(path, init);
  };
  M.queue.push({ method: "PATCH", path: "/api/profile", conta: "conta-ana", body: { data: { weightKg: 90, minutes: 45 } } });
  await clicar("Era um erro");
  (globalThis as any).fetch = original;
  assert.deepEqual(M.queue.map((q: any) => q.body.data), [{ weightKg: 72, minutes: 45 }]);
});

test("dois campos: responde um a um, e só o marcado como erro vai na lista", async () => {
  const raiz = await tela();
  await digitar(raiz, "pf-peso", "72"); await digitar(raiz, "pf-alt", "180"); await enviar(raiz);
  assert.match(texto(folha), /a altura/); assert.match(texto(folha), /o peso/);
  await clicar("Era um erro", 0); // peso
  await clicar("Mudou de verdade", 1); // altura
  await clicar("Salvar");
  assert.deepEqual(patches().find((c) => c.path === "/api/account/perfil")!.body, { alturaCm: 180, pesoKg: 72, eraErro: ["peso"], de: { alturaCm: 170, pesoKg: 90 } });
});

test("apagar o peso: avisa das cópias e oferece tirá-las", async () => {
  resposta = { copiasCorrigidas: 3, perfilTreino: { weightKg: null, heightCm: 170, age: 36 } };
  const raiz = await tela();
  await digitar(raiz, "pf-peso", ""); await enviar(raiz);
  assert.match(texto(folha), /cópias no perfil de treino e nos registros antigos/);
  assert.match(texto(folha), /Isso não pode ser desfeito/);
  await clicar("Apagar também as cópias");
  assert.deepEqual(patches().find((c) => c.path === "/api/account/perfil")!.body, { pesoKg: null, apagarCopias: ["peso"], de: { pesoKg: 90 } });
  assert.equal(M.S.profile.weightKg, null);
});

test("Dados básicos: pergunta uma vez ao sair do bloco, com os valores por onde passou", async () => {
  M.S.profile.weightKg = 72;
  M.perguntarAoSair({ weightKg: [90, 89.5, 89] });
  await tick(300);
  assert.match(texto(folha), /o peso/); assert.match(texto(folha), /já está salvo/);
  assert.equal(botoes()[0]!.className, botoes()[1]!.className);
  await clicar("Era um erro");
  const p = patches().find((c) => c.path === "/api/profile")!;
  const { de, ...corpo } = p.body as { de?: object };
  assert.deepEqual(corpo, { data: { weightKg: 72 }, eraErro: ["peso"], valorErrado: { peso: [90, 89.5, 89] } });
  assert.ok(de, "#630 leva o `de` das escritas do perfil");
});

test("sem cópia com o valor errado, a tela não anuncia correção", async () => {
  resposta = { copiasCorrigidas: 0, perfilTreino: { weightKg: 72, heightCm: 170, age: 36 } };
  const avisos = document.createElement("div") as unknown as No;
  M.render(M.h(M.Toast, {}), avisos);
  const raiz = await tela();
  await digitar(raiz, "pf-peso", "72"); await enviar(raiz);
  await clicar("Era um erro");
  await tick(200);
  assert.match(texto(avisos), /Não havia cópia para mudar/);
  assert.doesNotMatch(texto(avisos), /corrigid/);
});

test("Dados básicos: sem mudança no fim (ou sem toque), não pergunta", async () => {
  M.S.profile.weightKg = 90;
  M.perguntarAoSair({ weightKg: [90, 90] }); // #630 nada além do valor de agora foi salvo
  M.perguntarAoSair({});
  await tick(300);
  assert.deepEqual(botoes(), []);
});
