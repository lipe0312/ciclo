// #630 O app de verdade (Preact + DOM mínimo) contra o Worker de verdade (D1 em memória): o que sai do aparelho é o que o app
// monta, não um corpo escrito no teste. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { ate } from "../../web/test/ate.ts";
import { No, instalarNavegador, texto } from "../../web/test/mini-dom.ts";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";

const nav = instalarNavegador("#primeiros-passos/corpo");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
(document as any).querySelector = () => null;

let env: any, cookie = "", uid = "";
/** "fora": nada chega ao servidor. "perde": o servidor grava e a resposta não volta. */
/** "cheio": o servidor responde 503 sem gravar. */
let rede: "ok" | "fora" | "perde" | "cheio" = "ok";
/** "demora": o servidor grava na hora e a falha só chega quando `falhar()` é chamado. */
let falhar: (() => void) | undefined, demora = false;
/** #772 atraso de cada escrita do perfil até chegar ao servidor, na ordem em que saem. */
const atrasos: number[] = [];
/** O rascunho no aparelho na hora em que a última escrita do perfil saiu (é o que fica se o app morrer ali). */
let naSaida: string | null = null;
const chamadas: { method: string; path: string; body: any; status: number }[] = [];
(globalThis as any).fetch = async (path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
  const method = init.method ?? "GET", body = init.body ? JSON.parse(init.body) : undefined;
  if (method !== "GET" && String(path) === "/api/profile") naSaida = localStorage.getItem("ciclo:pp-rascunho");
  if (rede === "fora") throw new TypeError("sem rede");
  if (rede === "cheio" && method !== "GET") return Response.json({ error: "x" }, { status: 503 });
  if (method !== "GET" && String(path) === "/api/profile" && atrasos.length) await new Promise((x) => setTimeout(x, atrasos.shift()));
  const r = await call(env, method, String(path), { headers: { ...(init.headers ?? {}), Cookie: cookie }, body });
  chamadas.push({ method, path: String(path), body, status: r.status });
  if (rede === "perde" && method !== "GET") throw new TypeError("sem resposta");
  if (demora && method !== "GET") { demora = false; await new Promise<void>((x) => { falhar = x; }); throw new TypeError("sem resposta"); }
  return new Response(r.text, { status: r.status, headers: r.headers });
};

let M: any;
/** O relógio do aparelho = o do servidor + torto (só o pacote do app lê daqui). */
let torto = 0;
Object.assign(globalThis, { agoraDoAparelho: () => Date.now() + torto });
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-630-app-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { default as PrimeirosPassos, idadePendente } from "./src/screens/primeiros-passos/index.tsx";
        export { default as TelaPerfil } from "./src/screens/perfil/index.tsx";
        export { Perfil as ContaPerfil } from "./src/screens/conta/perfil.tsx";
        export { S, rascunhoPP, loadServer, loadLocal, perfilSync, useStore } from "./src/lib/store/index.ts";
        export { salvarPerfil } from "./src/lib/store/regras.ts";
        export { perguntarAoSair } from "./src/lib/era-erro/index.tsx";
        export { queue, flush, send } from "./src/lib/api/index.ts";
        export { Toast } from "./src/lib/aviso/toast.tsx";
        export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx";
        export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, "../../web"), loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent", define: { "Date.now": "globalThis.agoraDoAparelho" },
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const no = () => document.createElement("div") as unknown as No;
let raiz = undefined as unknown as No, folha = no();
const sair = () => { if (raiz) M.render(null, raiz); raiz = undefined as unknown as No; };
/** Como a casca do app: redesenha a tela a cada `commit()`. */
function tela(Tela: unknown, props: Record<string, unknown>) { sair(); raiz = no(); const Casca = () => { M.useStore(); return M.h(Tela, { ...props }); }; M.render(M.h(Casca, {}), raiz); }
const abrir = (passo: string) => { sair(); nav.loc.hash = `#primeiros-passos/${passo}`; tela(M.PrimeirosPassos, { route: { screen: "primeiros-passos", parts: [passo], query: {} } }); };
/** Como fechar e abrir o app: a memória zera, o aparelho (rascunho e fila) fica. */
async function abrirApp() {
  sair(); M.closeSheet(); await tick(40);
  M.perfilSync.pendente = false; M.perfilSync.de = undefined; M.perfilSync.abertos = undefined;
  M.idadePendente.presa = false; M.idadePendente.txt = ""; M.idadePendente.passos.clear();
  M.S.account = null;
  folha = no();
  let n = 0;
  const desenhar = () => M.render(M.h(M.Folha, { tick: n++ }), folha);
  M.setSheetRerender(desenhar); desenhar();
  await M.loadServer();
  await tick(400);
  chamadas.length = 0;
}

const as = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => call(env, method, path, { headers: { Cookie: cookie, ...headers }, body });
const salvo = () => JSON.parse(env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = ?1").get(uid).data);
const historico = () => env.DB.raw.prepare("SELECT data FROM profile_history WHERE user_id = ?1 ORDER BY id").all(uid).map((r: any) => JSON.parse(r.data).weightKg ?? null);
const pesoConta = () => env.DB.raw.prepare("SELECT peso_kg FROM user WHERE id = ?1").get(uid).peso_kg;
/** Outro aparelho da mesma conta: o corpo tem o formato que o app manda, partindo do que está salvo. */
async function outro(data: Record<string, number | null>, erro?: number) {
  const p = salvo(), de = { weightKg: p.weightKg ?? null, heightCm: p.heightCm ?? null, age: p.age ?? null };
  const r = await as("PATCH", "/api/profile", { data, ...(erro === undefined ? {} : { eraErro: ["peso"], valorErrado: { peso: [erro] } }), de }, { "X-Ciclo-Conta": uid });
  assert.equal(r.status, 200, r.text);
}
/** Conta nova, já concluída, com este peso salvo; o app abre nela com o aparelho vazio. */
async function conta(peso: number, onboarding = true) {
  sair(); rede = "ok";
  env = envConta();
  const d = await dono(env);
  cookie = (await contaPorConvite(env, d.cookie, "Ana")).cookie;
  uid = env.DB.raw.prepare("SELECT id FROM user WHERE name = 'Ana'").get().id;
  assert.equal((await as("PATCH", "/api/profile", { data: { weightKg: peso, minutes: 45 } })).status, 200);
  if (onboarding) assert.equal((await as("PATCH", "/api/account", { onboarding: "concluido" })).status, 200);
  localStorage.clear(); M.queue.length = 0;
  await abrirApp();
}

const campo = (id: string) => raiz.todos().find((e) => e.attrs.id === id)!;
const digitar = async (id: string, v: string) => { const c = campo(id); c.value = v; c.dispatch("input"); await tick(); };
const botao = (n: No, rotulo: string) => n.todos().find((e) => (e.localName === "button" || e.localName === "a") && texto(e) === rotulo)!;
const comida = (nome: string) => raiz.todos().find((e) => e.localName === "button" && texto(e).startsWith(nome))!.click();
const corpos = () => chamadas.filter((c) => c.path === "/api/profile").map((c) => c.body);
// #649 as esperas são por condição: o debounce de 700 ms, a ida ao Worker e o redesenho atrasam sob carga
const perguntaQual = () => ate(() => /Qual peso vale\?/.test(texto(folha)), "a folha \"Qual peso vale?\"");
const gravou = (kg: number) => ate(() => salvo().weightKg === kg, `o peso ${kg} no servidor`);
const comidaGravada = (modo: string) => ate(() => salvo().diet?.mode === modo, `a comida "${modo}" no servidor`);
/** O debounce do passo saiu e, sem rede, a escrita ficou na fila. */
const naFila = (trecho: string) => ate(() => JSON.stringify(M.queue).includes(trecho), `a escrita com ${trecho} na fila`);

test("peso digitado sem sinal e corrigido em outro aparelho: responder outro passo não traz o errado de volta", async () => {
  await conta(90);
  rede = "fora";
  abrir("corpo"); await digitar("pp-weightKg", "200"); await naFila('"weightKg":200');
  abrir("comida"); comida("Leve"); await naFila('"leve"');
  sair(); rede = "ok";
  await M.flush(); await gravou(200);
  await outro({ weightKg: 72 }, 200);
  await abrirApp();
  abrir("comida"); comida("Detalhado"); await comidaGravada("detalhado");
  assert.deepEqual(corpos().filter((b) => "weightKg" in b.data), [], JSON.stringify(corpos()));
  assert.equal(salvo().weightKg, 72);
  assert.ok(!historico().includes(200), JSON.stringify(historico()));
});

test("\"Era um erro?\" aberta antes de outro aparelho corrigir: confirmar depois de reler não regrava o errado", async () => {
  await conta(200);
  M.perguntarAoSair({ weightKg: [90, 200] }); await ate(() => botao(folha, "Era um erro"), "a folha \"Era um erro?\"");
  await outro({ weightKg: 72 }, 200);
  await M.loadServer();
  botao(folha, "Era um erro").click(); await perguntaQual();
  assert.equal(salvo().weightKg, 72);
  assert.deepEqual(corpos().at(-1)!.de, { weightKg: 200, heightCm: null, age: null }, "o `de` é o de quando a folha abriu");
});

for (const onde of ["Dados básicos", "Conta"]) {
  test(`resposta perdida e o valor corrigido de volta (${onde}): a fila não regrava e pergunta`, async () => {
    await conta(90);
    rede = "perde";
    M.S.profile.weightKg = 200;
    await M.salvarPerfil(); await tick(20);
    assert.deepEqual([salvo().weightKg, M.queue.length], [200, 1]);
    rede = "ok"; await tick(5);
    if (onde === "Conta") {
      assert.equal((await as("PATCH", "/api/account/perfil", { pesoKg: 200 })).status, 200);
      assert.equal((await as("PATCH", "/api/account/perfil", { pesoKg: 90, eraErro: ["peso"], de: { pesoKg: 200 } })).status, 200);
    } else await outro({ weightKg: 90 }, 200);
    assert.equal(salvo().weightKg, 90);
    await M.flush(); await perguntaQual();
    assert.equal(salvo().weightKg, 90);
    assert.ok(!historico().includes(200), JSON.stringify(historico()));
  });
}

test("fila sem internet feita depois da correção vale", async () => {
  await conta(200);
  await outro({ weightKg: 90 }, 200);
  await abrirApp(); await tick(5);
  rede = "fora";
  M.S.profile.weightKg = 91; await M.salvarPerfil();
  rede = "ok"; await M.flush(); await gravou(91);
});

test("fila de um app antigo (sem `de`) com o salvo diferente: não grava e a folha pergunta", async () => {
  await conta(90);
  const velho = { ...salvo(), weightKg: 200 };
  await outro({ weightKg: 72 });
  // o formato da fila antes desta versão: perfil inteiro e a conta no corpo, sem `de` e sem idade do item
  M.queue.push({ method: "PUT", path: "/api/profile", conta: uid, body: { data: velho, contaEsperada: uid } });
  await abrirApp();
  await M.flush(); await perguntaQual();
  assert.equal(salvo().weightKg, 72);
  assert.match(texto(folha), /Neste aparelho: 200 kg, ainda sem salvar\. O peso salvo é 72 kg: mudou em outro aparelho, na Conta ou pela sua IA\./);
});

test("Conta → Perfil: \"Mudou de verdade\" e \"Era um erro\" com a conta mudada em outro lugar perguntam qual vale", async () => {
  for (const [opcao, escolha, fica] of [["Mudou de verdade", "Ficar com 72 kg", 72], ["Era um erro", "Trocar para 91 kg", 91]] as const) {
    await conta(90);
    assert.equal((await as("PATCH", "/api/account/perfil", { pesoKg: 90 })).status, 200);
    let acc = (await as("GET", "/api/account")).data.account;
    const desenhar = () => M.render(M.h(M.ContaPerfil, { acc, onSalvo: (a: any) => { acc = a; desenhar(); } }), raiz);
    sair(); raiz = no(); desenhar(); await ate(() => campo("pf-peso")?.value === "90", "o formulário preenchido com o salvo");
    const aviso = no(); M.render(M.h(M.Toast, {}), aviso);
    await digitar("pf-peso", "91"); await tick(50);
    assert.equal((await as("PATCH", "/api/account/perfil", { pesoKg: 72 })).status, 200); // outro aparelho
    raiz.todos().find((e) => e.localName === "form")!.dispatch("Submit"); // sem `onsubmit` no mini-dom, o Preact guarda o nome como veio
    (await ate(() => botao(folha, opcao), `o botão "${opcao}"`)).click(); await perguntaQual();
    assert.equal(pesoConta(), 72, `${opcao}: não passa por cima`);
    assert.match(texto(folha), /Neste aparelho: 91 kg, ainda sem salvar\. O peso salvo é 72 kg/);
    botao(folha, escolha).click();
    await ate(() => pesoConta() === fica && campo("pf-peso").value === String(fica), `${opcao}: a conta e a tela com ${fica} kg`);
    // quem disse "era um erro" e trocou não fica achando que os registros antigos mudaram
    if (opcao === "Era um erro") await ate(() => /Perfil salvo\. Os registros antigos ficaram como estavam/.test(texto(aviso)), "o aviso de que os registros antigos ficaram");
  }
});

test("fechar \"Qual vale?\" sem escolher: a tela diz o que ficou salvo, em Primeiros passos e no Perfil, até a escolha", async () => {
  await conta(90);
  abrir("corpo");
  await outro({ weightKg: 72 });
  await digitar("pp-weightKg", "80"); await perguntaQual();
  const pendencia = () => ate(() => /Peso ainda não salvo: o salvo é 72 kg/.test(texto(raiz)), "a tela dizendo o que ficou salvo");
  M.closeSheet(); await pendencia();
  assert.doesNotMatch(texto(raiz), /Rascunho salvo/);
  // outro passo não reenvia o que espera a escolha
  chamadas.length = 0;
  abrir("comida"); comida("Leve"); await comidaGravada("leve");
  assert.deepEqual(corpos().filter((b) => "weightKg" in b.data), []);
  assert.equal(salvo().weightKg, 72);
  // Perfil → Dados básicos: a mesma pendência, e o botão reabre a folha
  sair(); nav.loc.hash = "#perfil/voce";
  tela(M.TelaPerfil, { route: { screen: "perfil", parts: ["voce"], query: {} } });
  await pendencia();
  botao(raiz, "Escolher").click(); await perguntaQual();
  (await ate(() => botao(folha, "Trocar para 80 kg"), "o botão \"Trocar para 80 kg\"")).click();
  await gravou(80);
  await ate(() => !M.perfilSync.abertos?.length, "a pendência fechada");
});

test("resposta que demora a falhar, com a correção no meio: a fila não regrava", async () => {
  await conta(90);
  demora = true;
  M.S.profile.weightKg = 200;
  const escrita = M.salvarPerfil();
  await ate(() => falhar && salvo().weightKg === 200, "o servidor gravar com a resposta no ar");
  await outro({ weightKg: 90 }, 200);
  await tick(5); falhar!(); await escrita;
  await M.flush(); await perguntaQual();
  assert.equal(salvo().weightKg, 90);
  assert.ok(!historico().includes(200), JSON.stringify(historico()));
});

test("Primeiros passos pendentes: resposta perdida e o peso corrigido em outro aparelho não volta pela fila", async () => {
  await conta(90, false);
  rede = "perde";
  M.S.profile.weightKg = 200; await M.salvarPerfil();
  rede = "ok"; await tick(5);
  await outro({ weightKg: 90 });
  await M.flush(); await tick(400);
  assert.equal(salvo().weightKg, 90);
  assert.ok(!historico().includes(200), JSON.stringify(historico()));
});

test("Primeiros passos pendentes: duas mudanças sem sinal chegam em ordem, sem pergunta", async () => {
  await conta(90, false);
  rede = "fora";
  M.S.profile.weightKg = 80; await M.salvarPerfil(); await tick(5);
  M.S.profile.weightKg = 82; await M.salvarPerfil(); await tick(5);
  rede = "ok"; await M.flush(); await gravou(82);
  assert.doesNotMatch(texto(folha), /vale\?/);
});

// #772 a demora da rede não entra na hora da escrita: com o atraso controlado, o resultado não depende da carga da máquina
for (const [primeiro, segundo] of [[0, 0], [30, 0], [300, 0], [0, 300]] as const)
  test(`#772 duas mudanças sem sinal, 1º envio com ${primeiro} ms e 2º com ${segundo} ms de atraso: fica a última, sem pergunta`, async () => {
    await conta(90, false);
    rede = "fora";
    M.S.profile.weightKg = 80; await M.salvarPerfil(); await tick(5);
    M.S.profile.weightKg = 82; await M.salvarPerfil(); await tick(5);
    rede = "ok"; atrasos.push(primeiro, segundo);
    await M.flush(); await tick(400);
    assert.equal(atrasos.length, 0, "os dois envios saíram com o atraso");
    assert.equal(salvo().weightKg, 82);
    assert.doesNotMatch(texto(folha), /vale\?/);
  });

test("#772 com o 1º envio lento, a correção feita em outro aparelho depois das duas mudanças continua valendo", async () => {
  await conta(90, false);
  rede = "fora";
  M.S.profile.weightKg = 80; await M.salvarPerfil(); await tick(5);
  M.S.profile.weightKg = 82; await M.salvarPerfil(); await tick(5);
  await outro({ weightKg: 72 });
  rede = "ok"; atrasos.push(100, 0);
  await M.flush(); await tick(400);
  assert.equal(salvo().weightKg, 72);
  assert.equal(M.queue.length, 0);
  // não some calada: a pessoa vê o que ficou e escolhe
  await perguntaQual();
});

test("#772 a escrita mais antiga que não valeu, sem nada a perguntar: o app relê o valor salvo", async () => {
  await conta(90);
  rede = "fora";
  M.S.profile.minutes = 30; await M.salvarPerfil(); await tick(5); // o perfil inteiro, com o peso de 90 que a pessoa não mudou
  await outro({ weightKg: 72 });
  rede = "ok"; await M.flush();
  await ate(() => M.S.profile.weightKg === 72, "a tela com o peso salvo");
  assert.deepEqual([salvo().weightKg, salvo().minutes], [72, 30]);
  assert.doesNotMatch(texto(folha), /vale\?/);
});

test("#646 o servidor fora não cria pergunta falsa: a escrita que seguiu na fila é o ponto de partida da próxima", async () => {
  await conta(90);
  rede = "fora"; M.S.profile.weightKg = 80; await M.salvarPerfil(); await tick(5);
  rede = "cheio"; await M.flush(); assert.equal(M.queue.length, 1);
  rede = "ok"; M.S.profile.weightKg = 82; await M.salvarPerfil(); await gravou(82); await tick(400);
  assert.doesNotMatch(texto(folha), /vale\?/);
});

test("#646 no envio direto a falha do servidor não entra na fila: a próxima escrita parte do que está salvo, sem pergunta", async () => {
  await conta(90);
  rede = "cheio"; M.S.profile.weightKg = 80; await assert.rejects(M.salvarPerfil()); await tick(5);
  assert.equal(M.queue.length, 0);
  rede = "ok"; M.S.profile.weightKg = 82; await M.salvarPerfil(); await M.flush(); await gravou(82); await tick(400);
  assert.doesNotMatch(texto(folha), /vale\?/);
});

/** A mesma pessoa, noutro aparelho, apaga uma categoria. */
async function apagarNoOutro(categoria: string) {
  env.TITULAR_EXECUTOR = "1";
  const id = (await as("POST", "/api/titular/pedidos", { tipo: "eliminar_categoria", categoria })).data.pedido.id;
  const r = await as("POST", `/api/titular/pedidos/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.data.pedido.estado, "comprovado", r.text);
  await tick(5);
}

test("#646 perfil inteiro na fila deste aparelho e a categoria apagada em outro: o dado não volta, a edição entra, e a tela relê", async () => {
  await conta(90);
  M.S.profile.mobility = { squat: true, overhead: true }; await M.salvarPerfil();
  assert.deepEqual(salvo().mobility, { squat: true, overhead: true });
  rede = "fora"; M.S.profile.minutes = 30; await M.salvarPerfil(); await tick(5);
  await apagarNoOutro("dores"); await apagarNoOutro("medidas");
  rede = "ok"; await M.flush();
  assert.deepEqual([salvo().minutes, salvo().mobility, salvo().weightKg, M.queue.length], [30, undefined, undefined, 0]);
  await ate(() => M.S.profile.weightKg == null, "a tela sem o peso apagado");
  // o que a pessoa informa depois, neste mesmo aparelho, vale
  await tick(5);
  M.S.profile.weightKg = 77; M.S.profile.mobility = { squat: false }; await M.salvarPerfil();
  assert.deepEqual([salvo().weightKg, salvo().mobility.squat], [77, false]);
  assert.doesNotMatch(texto(folha), /vale\?/);
});

test("#646 tela aberta desde antes do apagar: o próximo salvamento não leva a cópia velha", async () => {
  await conta(90);
  M.S.profile.mobility = { squat: true, overhead: true }; await M.salvarPerfil();
  await apagarNoOutro("dores");
  M.S.profile.minutes = 30; await M.salvarPerfil();
  assert.deepEqual([salvo().minutes, salvo().mobility], [30, undefined]);
});

test("#772 relógio acertado para trás entre duas mudanças sem sinal: fica a última digitada, sem pergunta", async () => {
  await conta(90, false);
  rede = "fora";
  M.S.profile.weightKg = 80; await M.salvarPerfil(); await tick();
  torto = -2000;
  try {
    M.S.profile.weightKg = 82; await M.salvarPerfil(); await tick();
    rede = "ok"; await M.flush(); await tick(300);
    assert.deepEqual([salvo().weightKg, M.S.profile.weightKg, M.queue.length], [82, 82, 0]);
    assert.doesNotMatch(texto(folha), /Qual peso vale/);
  } finally { torto = 0; }
});

test("#646 relógio que volta entre o toque e a resposta: a comida de antes do apagar não entra num reenvio", async () => {
  await conta(90);
  const f = globalThis.fetch; let vezes = 0;
  (globalThis as any).fetch = async (p: string, i: any) => {
    if (i?.method === "POST" && p === "/api/food" && !vezes++) { await tick(30); await apagarNoOutro("comida"); torto = -30_000; }
    return f(p, i);
  };
  try { await assert.rejects(M.send("POST", "/api/food", { date: new Date().toISOString().slice(0, 10), text: "arroz", meal: "almoco" })); }
  finally { (globalThis as any).fetch = f; torto = 0; }
  assert.equal(vezes, 1);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM food_log WHERE user_id = ?1").get(uid).n, 0);
});

test("app morto depois de o servidor gravar e antes da resposta: o passo seguinte não traz o valor corrigido de volta", async () => {
  await conta(90);
  abrir("corpo"); await digitar("pp-weightKg", "200"); await gravou(200);
  sair(); localStorage.setItem("ciclo:pp-rascunho", naSaida!); // o aparelho como estava quando o app morreu
  await outro({ weightKg: 90 }, 200);
  await abrirApp();
  abrir("comida"); comida("Leve"); await perguntaQual();
  assert.equal(salvo().weightKg, 90);
  assert.ok(!historico().includes(200), JSON.stringify(historico()));
});

test("rascunho que saiu e não teve resposta, sem correção no meio: segue e grava", async () => {
  await conta(90);
  rede = "fora";
  abrir("corpo"); await digitar("pp-weightKg", "91"); await naFila('"weightKg":91');
  sair(); await tick(50); M.queue.length = 0; // morreu antes de a escrita entrar na fila
  localStorage.setItem("ciclo:v1:queue", "[]"); localStorage.setItem("ciclo:pp-rascunho", naSaida!);
  rede = "ok";
  await abrirApp();
  abrir("comida"); comida("Leve"); await gravou(91);
});
