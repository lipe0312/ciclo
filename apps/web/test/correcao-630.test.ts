// #630 e #635 na tela (Preact + DOM mínimo): o rascunho inteiro vai depois da pergunta da idade, "era um erro?" nos Primeiros passos
// de quem já concluiu, e peso, altura e idade levando o `de` de onde partiram, com a pergunta quando o salvo já é outro. Dados fictícios.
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
  const r = resposta(); resposta = ok;
  return r;
};
const ok = () => Response.json({ ok: true, copiasCorrigidas: 1, perfilTreino: { weightKg: 72, heightCm: 170, age: 30 } });
let resposta = ok;
const conflita = (digitado: number, salvo: number, de?: number) => () => Response.json({ ok: true, conflitos: [{ campo: "weightKg", digitado, salvo, ...(de === undefined ? {} : { de }) }] });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-630-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { default as PrimeirosPassos, idadePendente } from "./src/screens/primeiros-passos/index.tsx";
        export { default as Perfil } from "./src/screens/perfil/index.tsx";
        export { S, loadLocal, commit, C, rascunhoPP, loadServer, perfilSync } from "./src/lib/store/index.ts";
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
async function boot(o: { onboarding?: string; profile?: Record<string, unknown> } = {}, limpar = true) {
  if (raiz) sair();
  M.closeSheet(); await tick(40);
  if (limpar) { localStorage.clear(); M.queue.length = 0; }
  estado = { account: CONTA, onboarding: o.onboarding ?? "pendente", profile: o.profile ?? {}, gyms: [], week: {} };
  M.perfilSync.pendente = false;
  M.idadePendente.presa = false; M.idadePendente.txt = ""; M.idadePendente.passos.clear();
  resposta = ok;
  M.S.account = null; // como num app que acabou de abrir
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
  assert.deepEqual(p.body, { data: { weightKg: 72 }, eraErro: ["peso"], valorErrado: { peso: [90, 200] }, de: { weightKg: 72, heightCm: null, age: null } }); // o `de` é o de quando a folha abriu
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

const porNome = (rotulo: string) => raiz.todos().find((e) => String(e.getAttribute("aria-label") ?? "").startsWith(rotulo))!;
const campoAberto = () => raiz.porClasse("campo-n-in")[0];
async function digitarNoCampo(rotulo: string, v: string) {
  porNome(`${rotulo}: `).click(); await tick(20);
  const c = campoAberto(); c.value = v; c.dispatch("input"); await tick(20);
}

test("#652 Primeiros passos: duração inválida segura o Continuar; a válida digitada vale sem Enter", async () => {
  await boot({ profile: { daysUsual: ["seg", "qua"], daysTarget: 2, minutes: 60 } });
  abrir("rotina"); await digitarNoCampo("Duração do treino", "200");
  botao(raiz, "Continuar").click(); await tick(50);
  assert.equal(nav.loc.hash, "#primeiros-passos/rotina", "não avançou");
  assert.match(texto(raiz), /De 20 a 180 min/);
  assert.equal(M.S.profile.minutes, 60);
  const c = campoAberto(); c.value = "50"; c.dispatch("input"); await tick();
  botao(raiz, "Continuar").click(); await tick(50);
  assert.equal(M.S.profile.minutes, 50);
  assert.notEqual(nav.loc.hash, "#primeiros-passos/rotina", "avançou");
});

test("#652 Dados básicos no Perfil: sair com o peso ainda aberto grava e pergunta se o de antes estava errado", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90, heightCm: 170, age: 30 } });
  nav.loc.hash = "#perfil/voce";
  raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.Perfil, { route: { screen: "perfil", parts: ["voce"], query: {} } }), raiz);
  await tick(50);
  await digitarNoCampo("Peso", "72");
  sair(); await tick(400);
  assert.equal(M.S.profile.weightKg, 72);
  assert.match(texto(folha), /Era um erro\?/);
});

test("#630 Dados básicos: passou pelo valor certo no caminho, ele vai junto para o trecho não parar nele", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 72 } });
  M.perguntarAoSair({ weightKg: [90, 72, 71] });
  await tick(300);
  botao(folha, "Era um erro").click(); await tick(200);
  assert.deepEqual(patches().at(-1)!.body.valorErrado, { peso: [90, 72, 71] });
});

const escritas = () => chamadas.filter((c) => (c.method === "PUT" || c.method === "PATCH") && c.path === "/api/profile");
const de = (weightKg: number | null) => ({ weightKg, heightCm: null, age: null });
/** Campo vazio pode vir ausente: o servidor lê como null. */
const lidoDe = (d: Record<string, unknown>) => ({ ...de(null), ...d });
const folhaDiz = () => texto(folha);

test("#630 voltou ao peso de partida depois de salvar outro: ainda pergunta, pelo valor do meio", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 72 } });
  M.perguntarAoSair({ weightKg: [72, 200, 72] });
  await tick(300);
  assert.match(folhaDiz(), /Antes de voltar ao que era, o peso chegou a ser salvo com outro valor/);
  botao(folha, "Era um erro").click(); await tick(200);
  assert.deepEqual(escritas().at(-1)!.body.valorErrado, { peso: [200] });
});

test("#630 o perfil leva o `de` lido; a escrita seguinte parte da anterior, e a recusada não conta", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 } });
  M.S.profile.weightKg = 91; await M.salvarPerfil();
  M.S.profile.weightKg = 92; await M.salvarPerfil();
  assert.deepEqual(escritas().map((c) => lidoDe(c.body.de)), [de(90), de(91)]);
  M.rascunhoPP.gravar({ minutes: 50 }); // o rascunho no aparelho não ganha uma cópia do perfil inteiro
  assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem("ciclo:pp-rascunho")!).de).sort(), ["age", "heightCm", "weightKg"]);
  chamadas.length = 0;
  resposta = () => Response.json({ error: "não deu" }, { status: 400 });
  M.S.profile.weightKg = 93; await M.salvarPerfil().catch(() => {});
  await M.salvarPerfil();
  assert.deepEqual(escritas().map((c) => lidoDe(c.body.de)), [de(92), de(92)]);
});

test("#630 salvo diferente: a folha mostra os dois, o digitado fica no rascunho e \"Ficar\" não grava nada", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 } });
  resposta = conflita(80, 72, 90);
  M.S.profile.weightKg = 80; await M.salvarPerfil(); await tick(400);
  assert.match(folhaDiz(), /Neste aparelho: 80 kg, ainda sem salvar\. O peso salvo é 72 kg/);
  assert.deepEqual(M.rascunhoPP.ler(), { weightKg: 80 });
  chamadas.length = 0;
  botao(folha, "Ficar com 72 kg").click(); await tick(50);
  assert.deepEqual([M.S.profile.weightKg, M.rascunhoPP.ler(), escritas()], [72, {}, []]);
});

test("#630 \"Trocar\" grava partindo do salvo; fechar sem escolher faz a escrita seguinte perguntar de novo", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 } });
  resposta = conflita(81, 72, 90);
  M.S.profile.weightKg = 81; await M.salvarPerfil(); await tick(400);
  M.closeSheet(); await tick(40); chamadas.length = 0;
  resposta = conflita(81, 72, 90);
  await M.salvarPerfil(); await tick(400);
  assert.deepEqual(lidoDe(escritas()[0]!.body.de), de(90), "o `de` antigo: o servidor recusa de novo");
  chamadas.length = 0;
  botao(folha, "Trocar para 81 kg").click(); await tick(50);
  assert.deepEqual(escritas().map((c) => c.body), [{ data: { weightKg: 81 }, de: de(72) }]);
  assert.deepEqual(M.rascunhoPP.ler(), {});
});

test("#630 recusa a uma fila antiga (sem `de`) também pergunta: nada some calado", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 } });
  resposta = conflita(200, 72);
  await M.salvarPerfil(); await tick(400);
  assert.match(folhaDiz(), /Qual peso vale\?/);
});

test("#630 fila antiga ou velha não aparece na tela nem vira o `de`; a edição sem sinal legítima aparece", async () => {
  await boot();
  M.S.account = { ...CONTA };
  const item = (data: Record<string, unknown>, antes?: Record<string, unknown>) => ({ method: "PUT", path: "/api/profile", conta: CONTA.id, body: { data, ...(antes ? { de: antes } : {}) } });
  M.queue.push(item({ weightKg: 200, daysTarget: 3 }), item({ weightKg: 201 }, { weightKg: 90 }), item({ heightCm: 171 }, { heightCm: 170 }));
  await boot({ onboarding: "concluido", profile: { weightKg: 72, heightCm: 170 } }, false);
  assert.deepEqual([M.S.profile.weightKg, M.S.profile.heightCm, M.S.profile.daysTarget], [72, 171, 3]);
  M.queue.length = 0;
  await M.salvarPerfil();
  assert.deepEqual(lidoDe(escritas()[0]!.body.de), { weightKg: 72, heightCm: 171, age: null });
});

test("#630 rascunho de antes da correção: aparece, pergunta e a escrita não passa por cima calada", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 } });
  M.rascunhoPP.gravar({ weightKg: 202, minutes: 60 });
  await boot({ onboarding: "concluido", profile: { weightKg: 72 } }, false);
  await tick(400);
  assert.match(folhaDiz(), /Neste aparelho: 202 kg, ainda sem salvar\. O peso salvo é 72 kg/);
  assert.equal(M.S.profile.weightKg, 202);
  await M.salvarPerfil();
  assert.deepEqual(lidoDe(escritas()[0]!.body.de), de(90));
});

test("#630 a folha fala certo da altura e da idade", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90, heightCm: 170 } });
  resposta = () => Response.json({ ok: true, conflitos: [{ campo: "heightCm", digitado: 180, salvo: 171, de: 170 }] });
  M.S.profile.heightCm = 180; await M.salvarPerfil(); await tick(400);
  assert.match(folhaDiz(), /Neste aparelho: 180 cm, ainda sem salvar\. A altura salva é 171 cm: mudou em outro aparelho, na Conta ou pela sua IA\./);
});

test("#630 o `de` de cada escrita leva só os três campos, também na fila sem internet", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90, heightCm: 170, age: 30, minutes: 45 } });
  M.S.profile.weightKg = 91; await M.salvarPerfil();
  const antes = globalThis.fetch;
  (globalThis as any).fetch = async () => { throw new TypeError("sem rede"); };
  M.queue.push({ method: "POST", path: "/api/food", body: {}, conta: CONTA.id }); // faz o flush falhar antes do envio
  try { M.S.profile.weightKg = 92; await M.salvarPerfil(); } finally { (globalThis as any).fetch = antes; }
  chamadas.length = 0;
  await M.salvarPerfil(); // voltou o sinal: a fila sai pelo mesmo caminho
  assert.deepEqual(escritas()[0]!.body.de, { weightKg: 91, heightCm: 170, age: 30 });
  M.queue.length = 0;
});

test("#630 depois de um conflito não vem \"Era um erro?\" sobre o que outro aparelho mudou", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 } });
  abrir("corpo");
  resposta = conflita(80, 72, 90);
  await digitar("pp-weightKg", "80"); await tick(1200);
  botao(folha, "Ficar com 72 kg").click(); await tick(100);
  sair(); await tick(400);
  assert.doesNotMatch(folhaDiz(), /Era um erro/);
});

test("#630 o rascunho guarda o valor de onde cada campo partiu, mesmo reescrito depois", async () => {
  await boot({ profile: { weightKg: 90 } });
  M.rascunhoPP.gravar({ weightKg: 200 });
  M.perfilSync.de = { weightKg: 200, heightCm: 171 };
  M.rascunhoPP.gravar({ minutes: 50, heightCm: 180 });
  const r = JSON.parse(localStorage.getItem("ciclo:pp-rascunho")!);
  assert.deepEqual([r.de.weightKg, r.de.heightCm, r.data], [90, 171, { weightKg: 200, minutes: 50, heightCm: 180 }]);
});

test("#630 app aberto sem sinal: a escrita parte do que o aparelho mostra, não de nada", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90 } });
  M.commit(); // a cópia do aparelho
  M.perfilSync.de = undefined; // como num app que acabou de abrir
  assert.ok(M.loadLocal());
  const antes = globalThis.fetch;
  (globalThis as any).fetch = async () => { throw new TypeError("sem rede"); };
  try { M.S.profile.weightKg = 91; await M.salvarPerfil(); } finally { (globalThis as any).fetch = antes; }
  assert.equal((M.queue.at(-1).body as any).de.weightKg, 90);
  assert.ok(M.queue.at(-1).em > 0, "a fila guarda há quanto tempo a escrita espera");
  M.queue.length = 0;
});

test("#630 vários campos: uma folha por vez, com o campo no título e \"1 de 3\"; fechar mantém todos na tela", async () => {
  await boot({ onboarding: "concluido", profile: { weightKg: 90, heightCm: 170, age: 30 } });
  abrir("corpo");
  resposta = () => Response.json({ ok: true, conflitos: [{ campo: "weightKg", digitado: 80, salvo: 72, de: 90 }, { campo: "heightCm", digitado: 180, salvo: null, de: 170 }, { campo: "age", digitado: 31, salvo: 40, de: 30 }] });
  await digitar("pp-weightKg", "80"); await tick(1200);
  assert.match(folhaDiz(), /1 de 3Qual peso vale\?/);
  M.closeSheet(); await tick(400);
  assert.doesNotMatch(folhaDiz(), /2 de 3/, "fechar não passa para o próximo");
  abrir("corpo"); // o teste não tem a casca do app, que redesenha a cada mudança
  const tela = texto(raiz);
  for (const frase of [/Peso ainda não salvo: o salvo é 72 kg/, /Altura ainda não salva: a salva está vazia/, /Idade ainda não salva: a salva é 40 anos/]) assert.match(tela, frase);
});
