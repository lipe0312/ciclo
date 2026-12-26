// #181 e2e estável no CI: build único (sem watch) no CI, 1º build do watch antes do wrangler, Worker estável antes do semeio,
// um único retry por roteiro SÓ no CI e sempre com aviso. Sem rede, sem Chrome, tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
// scripts JS (sem tipos)
import { emCI, esperarEstavel, esperarPrimeiroBuild, semearComRepeticao, umaVezMais, usarWatch } from "../../../scripts/cenarios/estavel.mjs";

const ROOT = new URL("../../../", import.meta.url);
const ler = (p: string) => readFileSync(new URL(p, ROOT), "utf8");

test("CI (CI=true) roda sem watch; local mantém o watch", () => {
  assert.equal(emCI({ CI: "true" }), true);
  assert.equal(emCI({}), false);
  assert.equal(emCI({ CI: "" }), false);
  assert.equal(usarWatch({ CI: "true" }), false, "no CI o dist do npm run build fica quieto");
  assert.equal(usarWatch({}), true);
});

test("esperarPrimeiroBuild: resolve true na linha 'built in' (mesmo partida em pedaços) e false no prazo", async () => {
  const s = new EventEmitter();
  const p = esperarPrimeiroBuild(s, { prazoMs: 2000 });
  s.emit("data", "vite v6 building for development...\n✓ 42 modules tr");
  s.emit("data", "ansformed.\n✓ built in 1.2s\n");
  assert.equal(await p, true);
  assert.equal(await esperarPrimeiroBuild(new EventEmitter(), { prazoMs: 30 }), false);
});

test("esperarEstavel: exige N respostas ok SEGUIDAS (um reload do Worker zera a contagem)", async () => {
  const respostas = [true, true, false, true, true, true];
  let i = 0;
  assert.equal(await esperarEstavel(async () => respostas[Math.min(i++, respostas.length - 1)], { n: 3, intervaloMs: 1, prazoMs: 2000 }), true);
  assert.equal(i, 6, "a falha no meio recomeçou a contagem");
  assert.equal(await esperarEstavel(async () => false, { n: 2, intervaloMs: 1, prazoMs: 40 }), false);
});

test("umaVezMais: local não repete; no CI repete UMA vez com ::warning:: e o motivo; 2ª falha propaga", async () => {
  const logs: string[] = [];
  const log = (l: string) => logs.push(l);
  let chamadas = 0;
  await assert.rejects(umaVezMais(async () => { chamadas++; throw new Error("falhou"); }, { ativo: false, nome: "x", log }), /falhou/);
  assert.equal(chamadas, 1); assert.deepEqual(logs, []);

  chamadas = 0;
  const r = await umaVezMais(async (t: number) => { chamadas++; if (t === 1) throw new Error("não abriu o passo do objetivo\nlinha 2"); return "ok"; }, { ativo: true, nome: "primeiro-acesso", log });
  assert.equal(r, "ok"); assert.equal(chamadas, 2);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^::warning title=e2e instável \(primeiro-acesso\)::.*não abriu o passo do objetivo/);
  assert.ok(!logs[0].includes("linha 2"), "só a 1ª linha do motivo");

  chamadas = 0;
  await assert.rejects(umaVezMais(async () => { chamadas++; throw new Error(`falha ${chamadas}`); }, { ativo: true, nome: "x", log }), /falha 2/);
  assert.equal(chamadas, 2, "nunca mais que uma repetição");

  chamadas = 0;
  assert.equal(await umaVezMais(async () => { chamadas++; return 1; }, { ativo: true, nome: "x", log }), 1);
  assert.equal(chamadas, 1, "sucesso na 1ª: sem repetir nem avisar");
});

test("#649 semeio: queda de conexão limpa e semeia de novo (até 3); outro erro propaga na hora", async () => {
  const queda = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_SOCKET" } });
  const passos: string[] = [], logs: string[] = [];
  const limpar = async () => { passos.push("limpar"); };
  let n = 0;
  await semearComRepeticao(async () => { passos.push("semear"); if (++n < 3) throw queda(); }, limpar, { log: (l: string) => logs.push(l) });
  assert.deepEqual(passos, ["semear", "limpar", "semear", "limpar", "semear"], "nunca semeia por cima do que ficou pela metade");
  assert.equal(logs.length, 2);
  assert.match(logs[0], /UND_ERR_SOCKET/);

  n = 0;
  await assert.rejects(semearComRepeticao(async () => { n++; throw queda(); }, limpar, { log: () => {} }), /fetch failed/);
  assert.equal(n, 3, "desiste na 3ª");
  n = 0;
  await assert.rejects(semearComRepeticao(async () => { n++; throw new Error("POST /api/food → 500"); }, limpar, { log: () => {} }), /500/);
  assert.equal(n, 1, "erro do servidor não repete");
});

test("#649 fiação: o SQL do semeio não trava o event loop (conexão velha no pool vira 'fetch failed') e os dois semeios repetem", () => {
  const d = ler("scripts/dev-cenario.mjs");
  assert.doesNotMatch(d, /execFileSync\("npx"/);
  assert.equal((d.match(/semearComRepeticao\(/g) ?? []).length, 1, "um só ponto de semeio, usado na subida e no reset");
  assert.equal((d.match(/await semear\(\)/g) ?? []).length, 2);
});

test("fiação: dev-cenario espera o 1º build antes do wrangler e o Worker estável antes de semear; roteiros aquecem o Chrome e usam o retry", () => {
  const d = ler("scripts/dev-cenario.mjs");
  assert.ok(d.indexOf("esperarPrimeiroBuild(") < d.indexOf("kids.push(wrangler(cmd.dev))"), "1º build antes do wrangler");
  assert.ok(d.indexOf("esperarEstavel(") < d.indexOf("await semear()"), "estável antes do semeio");
  assert.match(d, /if \(usarWatch\(\)\)/);
  const e = ler("scripts/e2e-cenario.mjs");
  assert.match(e, /\.view\.on > \*/, "espera o conteúdo da tela, não só a casca");
  assert.ok(e.indexOf("chrome.aquecer(BASE)") < e.indexOf("ROTEIROS[nome](chrome)"), "aquece antes do passo 1");
  assert.match(e, /umaVezMais\(tentativa, \{ ativo: emCI\(\)/);
  assert.match(ler("scripts/e2e-mcp.mjs"), /umaVezMais\(.*ativo: emCI\(\)/);
});

test("ci.yml: o dist é construído uma vez antes dos roteiros e o teto do job continua 15 min (roteiro 7)", () => {
  const y = ler(".github/workflows/ci.yml");
  const e2e = y.split(/^ {2}e2e:$/m)[1].split(/^ {2}deploy-dry:$/m)[0];
  assert.match(e2e, /timeout-minutes: 15\n/);
  assert.ok(e2e.indexOf("run: npm run build") < e2e.indexOf("npm run e2e:primeiro-acesso"), "build antes dos roteiros");
  assert.equal((e2e.match(/timeout-minutes: 6/g) ?? []).length, 11);
  const roteiros = [...e2e.matchAll(/run: npm run (e2e:[\w-]+)/g)].map((m) => m[1]);
  // #204 + convite-novo e convite-app (o convite saiu do primeiro-acesso); #398 + convite-tema (o passo 2 de 3, "Pular")
  assert.deepEqual(roteiros, ["e2e:primeiro-acesso", "e2e:convite-novo", "e2e:convite-tema", "e2e:convite-app", "e2e:pular", "e2e:treino-atual", "e2e:navegacao", "e2e:chat", "e2e:mcp", "e2e:diario", "e2e:sem-academia"]);
  // o gate local roda os mesmos roteiros, na mesma ordem
  const gate = JSON.parse(ler("package.json")).scripts.gate as string;
  assert.deepEqual([...gate.matchAll(/npm run (e2e:[\w-]+)/g)].map((m) => m[1]), roteiros);
});
