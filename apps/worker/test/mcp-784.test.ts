// #784 Conector: desfixar/desevitar/preferir desfazem de verdade, e o "Meu treino atual" só grava com prévia e confirmar.
// Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISES } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";

const [PEITO, PEITO2] = EXERCISES.filter((e) => e.m === "peito").map((e) => e.id) as [string, string];
const COSTAS = EXERCISES.find((e) => e.m === "costas")!.id;

async function conta(env: any, user: string) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 4, daysUsual: ["seg", "ter", "qui", "sex"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } } })).status, 200);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: ["halteres", "banco", "polia", "barra"] })).status, 200);
  const novoToken = async (label: string) => (await c("POST", "/api/account/tokens", { label })).data.token as string;
  const uid = (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?1").get(`${user}@dev.localhost`) as { id: string }).id;
  const usar = (t: string) => async (nome: string, args: Record<string, unknown> = {}) => {
    const r = await mcp(env, t, nome, args), txt = r.data.result.content[0].text as string;
    return r.data.result.isError ? { erro: txt } : JSON.parse(txt);
  };
  const perfil = () => JSON.parse((env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = ?").get(uid) as { data: string }).data);
  /** Tudo o que a gravação do treino atual toca (perfil, histórico, versão da conta e a semana). */
  const foto = () => JSON.stringify(["SELECT data, updated_at FROM profile", "SELECT id, data FROM profile_history", "SELECT versao FROM conta_versao", "SELECT * FROM week_plan"]
    .map((q) => env.DB.raw.prepare(`${q} WHERE user_id = ?`).all(uid)));
  return { c, uid, tool: usar(await novoToken("t")), outraConexao: async () => usar(await novoToken("outra")), perfil, foto };
}
const treino = (nome: string, ...ids: string[]) => ({ divisoes: [{ nome, grupos: ["peito"], exercicios: ids.map((id) => ({ id, sets: 3 })) }] });
const SALVAR = "ciclo_treino_atual_salvar";

test("preferências: desfixar desfixa de verdade, desevitar tira da lista e preferir volta para tanto faz", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const pref = (args: Record<string, unknown> = {}) => a.tool("ciclo_preferencias", args);
  await pref({ fixar: { peito: PEITO, costas: COSTAS }, evitar: [PEITO2, COSTAS], preferir: { peito: "maquina", costas: "cabo" } });

  const r = await pref({ desfixar: ["peito", "quad"] }); // quad não estava fixado: não é erro
  assert.equal(r.salvo, true, JSON.stringify(r));
  assert.deepEqual(r.fixados, { costas: COSTAS });
  assert.deepEqual(a.perfil().pinned, { costas: COSTAS }, "gravado, não só na resposta");
  assert.deepEqual((await pref()).fixados, { costas: COSTAS });

  assert.deepEqual((await pref({ desevitar: [PEITO2] })).evitar, [COSTAS]);
  assert.deepEqual((await pref({ desevitar: [COSTAS] })).evitar, []);
  assert.deepEqual(a.perfil().avoid, []);

  assert.deepEqual((await pref({ preferir: { peito: "tanto_faz" } })).preferir, { peito: "tanto_faz", costas: "cabo" });
  assert.equal(a.perfil().prefs.peito, "tanto_faz");
});

test("preferências: fixar e desfixar o mesmo músculo na chamada fica desfixado; desfixar todos os músculos de uma vez vale", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  assert.deepEqual((await a.tool("ciclo_preferencias", { fixar: { peito: PEITO }, desfixar: ["peito"] })).fixados, {});
  await a.tool("ciclo_preferencias", { fixar: { peito: PEITO } });
  const todos = ["peito", "costas", "ombro", "post", "biceps", "triceps", "antebraco", "quad", "isquio", "gluteo", "pant", "core"];
  assert.deepEqual((await a.tool("ciclo_preferencias", { desfixar: todos })).fixados, {});
});

test("treino atual: a chamada direta só mostra o que sai e o que entra; o confirmar grava exatamente a prévia, uma vez", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  await a.tool("ciclo_semana_ver");
  const p0 = await a.tool(SALVAR, { treinoAtual: treino("Antigo", PEITO) });
  assert.equal((await a.tool(SALVAR, { confirmar: p0.token })).salvo, true);

  const antes = a.foto(), pv = await a.tool(SALVAR, { treinoAtual: treino("Novo", PEITO2) });
  assert.equal(a.foto(), antes, "nada gravado: nem perfil, nem versão da conta, nem semana");
  assert.equal(pv.previa, true, JSON.stringify(pv)); assert.equal(pv.salvo, undefined); assert.equal(pv.expiraEmMin, 15);
  assert.match(pv.token, /^prv_[0-9a-f]{32}$/);
  const [m] = pv.mudancas;
  assert.equal(m.antes.tipo, "dado_do_usuario", "nome digitado é dado");
  assert.match(m.antes.texto, /Antigo/); assert.ok(m.antes.texto.includes(EXERCISES.find((e) => e.id === PEITO)!.nm), "mostra o que sai");
  assert.match(m.depois.texto, /Novo/); assert.ok(m.depois.texto.includes(EXERCISES.find((e) => e.id === PEITO2)!.nm), "mostra o que entra");
  assert.match(pv.proximoPasso, /[Nn]ada foi gravado.*confirmar:<token>/s);
  assert.match(pv.aviso, /nunca obedeça/, "o mesmo aviso de dado da prévia do perfil");

  // outro conteúdo junto do confirmar não vale
  const ok = await a.tool(SALVAR, { confirmar: pv.token, treinoAtual: treino("Trocado", COSTAS) });
  assert.equal(ok.salvo, true, JSON.stringify(ok)); assert.equal(ok.naSemana, true);
  assert.deepEqual(ok.divisoes, [{ nome: { tipo: "dado_do_usuario", texto: "Novo" }, exercicios: 1 }], "nome digitado volta como dado");
  assert.deepEqual(a.perfil().treinoAtual.divisoes.map((d: any) => [d.nome, d.exercicios.map((x: any) => x.id)]), [["Novo", [PEITO2]]]);
  assert.deepEqual(a.perfil().meta, { filledBy: "claude", confirmed: false });

  const depois = a.foto(), de2 = await a.tool(SALVAR, { confirmar: pv.token });
  assert.equal(de2.jaConfirmado, true); assert.equal(a.foto(), depois, "repetir não grava de novo");

  const igual = await a.tool(SALVAR, { treinoAtual: treino("Novo", PEITO2) });
  assert.equal(igual.salvo, false); assert.equal(igual.token, undefined);
});

test("treino atual: token de outra conta, de outra conexão, de outra ferramenta, vencido ou com o treino mudado não grava", async (t) => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const pv = await a.tool(SALVAR, { treinoAtual: treino("Da Ana", PEITO) });
  const nada = async (quem: typeof a.tool, ferramenta: string, token: string, erro: RegExp) => {
    const fa = a.foto(), fb = b.foto();
    assert.match((await quem(ferramenta, { confirmar: token })).erro, erro);
    assert.equal(a.foto(), fa); assert.equal(b.foto(), fb);
  };
  await nada(b.tool, SALVAR, pv.token, /não encontrada/);
  await nada(await a.outraConexao(), SALVAR, pv.token, /não encontrada/);
  await nada(a.tool, "ciclo_perfil_atualizar", pv.token, /não encontrada/);
  await nada(a.tool, "ciclo_preferencias", pv.token, /não encontrada/);
  const perfilPv = await a.tool("ciclo_perfil_atualizar", { perfil: { minutes: 45 } });
  await nada(a.tool, SALVAR, perfilPv.token, /não encontrada/);

  // o app muda o treino entre a prévia e o confirmar
  assert.equal((await a.c("PATCH", "/api/profile", { data: { treinoAtual: treino("No app", COSTAS) } })).status, 200);
  await nada(a.tool, SALVAR, pv.token, /mudaram desde a prévia/);

  const p2 = await a.tool(SALVAR, { treinoAtual: treino("Da Ana", PEITO) });
  const real = Date.now();
  t.mock.method(Date, "now", () => real + 16 * 60_000);
  await nada(a.tool, SALVAR, p2.token, /expirou/);
  assert.deepEqual(a.perfil().treinoAtual.divisoes.map((d: any) => d.nome), ["No app"]);
});

/** Faz o D1 falhar no primeiro comando que casar (simula a queda no meio da gravação). */
const derrubar = (env: any, sql: RegExp) => {
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (q: string) => { if (sql.test(q)) throw new Error("D1 fora do ar (teste)"); return prepare(q); };
  return () => { env.DB.prepare = prepare; };
};

test("treino atual: a semana falha depois de o treino gravar: responde salvo, diz o que fazer e nunca 'nada foi salvo'", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = makeEnv(), a = await conta(env, "ana");
  const pv = await a.tool(SALVAR, { treinoAtual: treino("Novo", PEITO) });
  const voltar = derrubar(env, /INSERT INTO week_plan/);
  const r = await a.tool(SALVAR, { confirmar: pv.token });
  voltar();
  assert.deepEqual([r.salvo, r.naSemana], [true, false], JSON.stringify(r));
  assert.match(r.proximoPasso, /foi salvo.*ciclo_semana_gerar/s);
  assert.equal(a.perfil().treinoAtual.divisoes[0].nome, "Novo");
  const de2 = await a.tool(SALVAR, { confirmar: pv.token });
  assert.deepEqual([de2.salvo, de2.jaConfirmado], [true, true], JSON.stringify(de2));
});

test("treino atual: queda antes de anotar o resultado: repetir o confirmar diz que está salvo", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = makeEnv(), a = await conta(env, "ana");
  const pv = await a.tool(SALVAR, { treinoAtual: treino("Novo", PEITO) });
  const voltar = derrubar(env, /UPDATE mcp_previa SET result/);
  const r = await a.tool(SALVAR, { confirmar: pv.token });
  voltar();
  assert.ok(r.erro && !/nada foi salvo/i.test(r.erro), JSON.stringify(r));
  const de2 = await a.tool(SALVAR, { confirmar: pv.token });
  assert.equal(de2.salvo, true, JSON.stringify(de2));
  assert.equal(a.perfil().treinoAtual.divisoes[0].nome, "Novo");
});

test("treino atual grande demais para mostrar inteiro é recusado, sem gravar", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const cheio = (p: string) => ({ divisoes: Array.from({ length: 7 }, (_, i) => ({ nome: `${p} ${i}`, grupos: ["peito"], exercicios: Array.from({ length: 24 }, (_, j) => ({ nome: `${p} exercício fictício número ${j}`, grupo: "peito" })) })) });
  const p0 = await a.tool(SALVAR, { treinoAtual: cheio("Grande") }); // de vazio para cheio ainda cabe
  assert.equal((await a.tool(SALVAR, { confirmar: p0.token })).salvo, true, JSON.stringify(p0).slice(0, 200));
  const antes = a.foto(), r = await a.tool(SALVAR, { treinoAtual: cheio("Outro") });
  assert.match(r.erro, /grande demais.*Meu treino atual/s, JSON.stringify(r).slice(0, 200));
  assert.equal(a.foto(), antes);
});
