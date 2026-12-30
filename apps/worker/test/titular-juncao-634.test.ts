// #615 a #622 com o que entrou no app enquanto os direitos do titular eram feitos: as migrations nas duas ordens, os dados novos
// (chaves de envio, exercícios da dor, carboidrato e gordura, respostas dos Primeiros passos) no export e na eliminação, a conta
// parada sem saída para o Open Food Facts nem relato de erro, e a fila antiga que não traz de volta o que foi apagado. Tudo fictício.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { rodarTitular } from "../src/titular-executor.ts";
import { buscarPorCodigo } from "../src/alimento-codigo.ts";
import { autorizarEnvios, call } from "./fakes.ts";
import { contaPorConvite, dono, entrar, envConta, ip } from "./conta-helpers.ts";
import { semear } from "./titular-semear.ts";

const MIG = new URL("../migrations/", import.meta.url), TARDIAS = ["0256_616_pedido_titular.sql", "0260_621_canal.sql"];
const P = "/api/titular/pedidos";
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const todos = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).all(...a).map((r: any) => ({ ...r }));
const contar = (env: any, t: string, uid: string) => todos(env, `SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, uid)[0].n as number;
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

async function cenario() {
  const env = autorizarEnvios(envConta({ TITULAR_EXECUTOR: "1" })), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const id = async (c: { cookie: string }) => (await as(env, c.cookie, "GET", "/api/account")).data.account.id as string;
  const uid = await id(ana), uidBia = await id(bia);
  semear(env, uid, "ana-canario"); semear(env, uidBia, "bia-canario");
  return { env, ana, bia, uid, uidBia };
}
async function apagar(env: any, cookie: string, corpo: Record<string, unknown>) {
  const id = (await as(env, cookie, "POST", P, corpo)).data.pedido.id as string;
  const r = await as(env, cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 200, r.text);
  return id;
}

test("migrations: em ordem de número ou com a 0256 e a 0260 por último (banco que já está na 0740), o banco fica igual e nada se perde", () => {
  const arquivos = readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
  assert.deepEqual(TARDIAS.filter((f) => !arquivos.includes(f)), []);
  const aplicar = (db: DatabaseSync, fs: string[]) => { for (const f of fs) db.exec(readFileSync(new URL(f, MIG), "utf8")); };
  const novo = () => { const db = new DatabaseSync(":memory:"); db.exec("PRAGMA foreign_keys = ON"); return db; };
  const linhas = (db: DatabaseSync, sql: string) => db.prepare(sql).all().map((r) => ({ ...r }));
  /** Colunas (com tipo, obrigatória, padrão e chave), chaves estrangeiras, índices e gatilhos; a posição da coluna pode variar. */
  const forma = (db: DatabaseSync) => ({
    colunas: linhas(db, `SELECT m.name AS tabela, c.name, c.type, c."notnull", c.dflt_value, c.pk FROM sqlite_master m, pragma_table_info(m.name) c WHERE m.type = 'table' ORDER BY 1, 2`),
    chaves: linhas(db, `SELECT m.name AS tabela, f."from", f."table", f."to", f.on_delete FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table' ORDER BY 1, 2`),
    outros: linhas(db, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type <> 'table' ORDER BY 1, 2"),
  });
  const emOrdem = novo(); aplicar(emOrdem, arquivos);
  const jaNoAr = novo(); aplicar(jaNoAr, arquivos.filter((f) => !TARDIAS.includes(f)));
  jaNoAr.exec(`INSERT INTO user (id, email, name, role, created_at) VALUES ('dona', 'dona@exemplo.test', 'Dona Fictícia', 'owner', 1), ('ana', 'ana@exemplo.test', 'Ana Fictícia', 'user', 2);
    UPDATE user SET em_revisao = 1 WHERE id = 'ana';
    INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES ('dona', 'revisao_aberta', 'ana', 3), ('dona', 'login', NULL, 4);
    INSERT INTO envio_unico (user_id, chave, impressao, ref, criado_em) VALUES ('ana', '${"a".repeat(64)}', '${"b".repeat(64)}', 'r1', 5);`);
  const ler = (t: string) => linhas(jaNoAr, `SELECT * FROM ${t} ORDER BY 1`), antes = { log: ler("admin_log"), envio: ler("envio_unico") };
  aplicar(jaNoAr, TARDIAS);
  assert.deepEqual(forma(jaNoAr), forma(emOrdem));
  assert.deepEqual(ler("admin_log"), antes.log.map((l) => ({ ...l, prova: null, pedido: null })));
  assert.deepEqual(ler("envio_unico"), antes.envio);
  assert.equal(linhas(jaNoAr, "SELECT em_revisao FROM user WHERE id = 'ana'")[0]!.em_revisao, 1);
  for (const db of [emOrdem, jaNoAr]) assert.deepEqual(linhas(db, "PRAGMA foreign_key_check"), []);
});

test("o que entrou depois sai no export só da própria conta, e some na eliminação da conta sem tocar na outra", async () => {
  const c = await cenario();
  const ex = (await as(c.env, c.ana.cookie, "GET", "/api/account/export")).data;
  assert.deepEqual(ex.envio_unico, [{ ref: "ref-ana-canario", criado_em: 1 }]);
  assert.deepEqual([ex.food_log[0].carb, ex.food_log[0].fat], [40, 12]);
  assert.match(JSON.stringify(ex.pain[0]), /exercicios/);
  assert.match(JSON.stringify(ex.profile), /barreira.*acompanhar/s);
  assert.doesNotMatch(JSON.stringify(ex), /bia-canario/, "nada da outra conta");

  const daBia = () => JSON.stringify(["envio_unico", "food_log", "pain", "profile"].map((t) => todos(c.env, `SELECT * FROM ${t} WHERE user_id = ?`, c.uidBia)));
  const antes = daBia();
  const id = await apagar(c.env, c.ana.cookie, { tipo: "eliminar_conta" });
  const quando = todos(c.env, "SELECT executar_em AS t FROM pedido_titular WHERE id = ?", id)[0].t + 1;
  assert.equal(await rodarTitular(c.env, quando), 1);
  assert.equal(todos(c.env, "SELECT estado FROM pedido_titular WHERE id = ?", id)[0].estado, "comprovado");
  for (const t of ["envio_unico", "food_log", "pain", "profile", "profile_history"]) assert.equal(contar(c.env, t, c.uid), 0, t);
  assert.equal(daBia(), antes);
});

test("por categoria: Comida leva carboidrato e gordura, Dores leva os exercícios da dor; a chave de envio e as respostas dos Primeiros passos ficam", async () => {
  const c = await cenario();
  await apagar(c.env, c.ana.cookie, { tipo: "eliminar_categoria", categoria: "comida" });
  await apagar(c.env, c.ana.cookie, { tipo: "eliminar_categoria", categoria: "dores" });
  assert.deepEqual([contar(c.env, "food_log", c.uid), contar(c.env, "pain", c.uid), contar(c.env, "envio_unico", c.uid)], [0, 0, 1], "sem a chave, um reenvio atrasado gravaria de novo");
  assert.deepEqual([contar(c.env, "food_log", c.uidBia), contar(c.env, "pain", c.uidBia)], [1, 1]);
  const perfil = JSON.parse(todos(c.env, "SELECT data FROM profile WHERE user_id = ?", c.uid)[0].data);
  assert.deepEqual([perfil.barreira, perfil.acompanhar], ["tempo", ["sono"]]);
});

test("conta parada: nem código de barras (Open Food Facts) nem relato de erro; a outra conta segue", async () => {
  const c = await cenario(), saiu: string[] = [];
  globalThis.fetch = (async (u: unknown) => { saiu.push(String(u)); return Response.json({ status: 0 }, { status: 404 }); }) as typeof fetch;
  await apagar(c.env, c.ana.cookie, { tipo: "eliminar_conta" });
  const { cookie } = await entrar(c.env, c.ana.auth);
  assert.equal((await as(c.env, cookie, "GET", "/api/food-codigo/96385074")).status, 423);
  const relato = { classe: "TypeError", tela: "hoje", versao: "Ab_1-cD9", plataforma: "web" };
  const erro = await call(c.env, "POST", "/api/erro-app", { user: cookie, body: relato, headers: { ...ip(), Origin: "http://localhost:8791" } });
  assert.deepEqual([erro.status, erro.data?.code], [423, "conta_em_carencia"], erro.text);
  await assert.rejects(async () => { const r = await buscarPorCodigo(c.env, c.uid, "96385074"); if (!r.achado) throw new Error(r.motivo); });
  assert.deepEqual(saiu, [], "nada saiu, nem por quem chama a busca sem passar pela rota");
  assert.equal((await as(c.env, c.bia.cookie, "GET", "/api/food-codigo/96385074")).status, 200);
  assert.equal(saiu.length, 1);
});

test("#630 medidas apagadas: a escrita velha da fila, sem `de`, não traz peso nem altura de volta", async () => {
  const c = await cenario();
  await apagar(c.env, c.ana.cookie, { tipo: "eliminar_categoria", categoria: "medidas" });
  const perfil = () => JSON.parse(todos(c.env, "SELECT data FROM profile WHERE user_id = ?", c.uid)[0].data);
  await as(c.env, c.ana.cookie, "PATCH", "/api/profile", { data: { weightKg: 81, heightCm: 180 }, contaEsperada: c.uid, espera: 3_600_000 });
  assert.deepEqual([perfil().weightKg, perfil().heightCm], [undefined, undefined]);
  const corrigido = JSON.parse(todos(c.env, "SELECT corrigido FROM profile WHERE user_id = ?", c.uid)[0].corrigido);
  assert.ok(Object.keys(corrigido).length >= 2, JSON.stringify(corrigido));
});
