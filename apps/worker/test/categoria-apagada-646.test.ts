// #646 Categoria apagada não volta: a escrita feita antes do apagar e parada na fila de outro aparelho é recusada, e a feita depois vale.
// Contas e dados fictícios; a hora de cada escrita vai no cabeçalho, como o app manda.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AGORA_HEADER, APAGADO_HEADER, FEITA_HEADER, escreverFeita } from "@ciclo/core/envio-unico";
import type { Categoria } from "@ciclo/core";
import { rodarTitular } from "../src/titular-executor.ts";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta, ip } from "./conta-helpers.ts";
import { semear } from "./titular-semear.ts";

const P = "/api/titular/pedidos", H = 3600_000, HOJE = new Date().toISOString().slice(0, 10);
type Conta = { cookie: string };
const as = (env: any, c: Conta, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => call(env, method, path, { user: c.cookie, body, headers: { ...ip(), ...headers } });
const todos = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).all(...a).map((r: any) => ({ ...r }));
const contar = (env: any, t: string, uid: string) => todos(env, `SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, uid)[0].n as number;
const perfil = (env: any, uid: string) => JSON.parse(todos(env, "SELECT data FROM profile WHERE user_id = ?", uid)[0].data);
/** O cabeçalho de uma escrita feita há `ms` (negativo = daqui a pouco). */
const ha = (ms: number) => ({ [FEITA_HEADER]: escreverFeita({ hora: Date.now() - ms, espera: ms }) });

async function cenario(extra: Record<string, unknown> = {}) {
  const env = envConta({ TITULAR_EXECUTOR: "1", ...extra }), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Canaria"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const id = async (c: Conta) => (await as(env, c, "GET", "/api/account")).data.account.id as string;
  const uid = await id(ana), uidBia = await id(bia);
  semear(env, uid, "ana-canario"); semear(env, uidBia, "bia-canario");
  return { env, ana, bia, uid, uidBia };
}
async function apagar(env: any, c: Conta, categoria: Categoria) {
  const id = (await as(env, c, "POST", P, { tipo: "eliminar_categoria", categoria })).data.pedido.id as string;
  const r = await as(env, c, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 200, r.text);
  await new Promise((x) => setTimeout(x, 3)); // a próxima escrita é de depois do corte
  return id;
}

const ESCRITAS: [Categoria, string, string, string, unknown][] = [
  ["comida", "food_log", "POST", "/api/food", { date: HOJE, text: "arroz", meal: "almoco" }],
  ["dores", "pain", "POST", "/api/pains", { region: "lombar", intensity: 2 }],
  ["medidas", "measurement", "PUT", `/api/measurements/${HOJE}`, { armCm: 33 }],
  ["diario", "checkin", "PUT", `/api/checkin/${HOJE}`, { sleepH: 7, energy: 2, soreness: 1, stress: 1, food: 1 }],
  ["academias", "gym", "PUT", "/api/gyms/velha", { name: "Velha", kind: "casa", equipment: [] }],
  ["treinos", "cardio_log", "POST", "/api/cardio", { date: HOJE, type: "Running_Treadmill", minutes: 20, intensity: "moderado" }],
];
for (const [categoria, tabela, method, path, body] of ESCRITAS)
  test(`${categoria}: a fila de outro aparelho, de antes do apagar, não traz de volta; o registrado depois vale; a outra conta não sente`, async () => {
    const c = await cenario();
    await apagar(c.env, c.ana, categoria);
    assert.equal(contar(c.env, tabela, c.uid), 0);
    const velha = await as(c.env, c.ana, method, path, body, ha(H));
    assert.deepEqual([velha.status, velha.data.code, velha.data.msg_humana], [409, "categoria_apagada", true], velha.text);
    assert.match(velha.data.error, /Você apagou .* não foi salva/);
    assert.equal(velha.headers.get(APAGADO_HEADER), categoria);
    assert.equal((await as(c.env, c.ana, method, path, body, { [FEITA_HEADER]: escreverFeita({ hora: 0 }) })).status, 409, "item sem hora conhecida é antigo");
    assert.equal(contar(c.env, tabela, c.uid), 0, "nada voltou");
    const nova = await as(c.env, c.ana, method, path, body, ha(0));
    assert.ok(nova.status < 300, nova.text);
    assert.equal(nova.headers.get(APAGADO_HEADER), null);
    assert.equal(contar(c.env, tabela, c.uid), 1);
    const antes = contar(c.env, tabela, c.uidBia);
    assert.ok((await as(c.env, c.bia, method, path, body, ha(H))).status < 300);
    assert.equal(contar(c.env, tabela, c.uidBia), antes + 1, "a fila da outra conta entra");
  });

test("exames: a escrita velha é recusada antes de ler o corpo; o relógio do aparelho mudado no meio não a faz parecer nova", async () => {
  const c = await cenario();
  await apagar(c.env, c.ana, "exames");
  const agora = Date.now(), corpo = { label: "Hemograma", text: "texto fictício" };
  for (const feita of [{ hora: agora + 5 * H, espera: H }, { hora: agora - H, espera: 0 }, { hora: agora - H }, { espera: H }])
    assert.equal((await as(c.env, c.ana, "POST", "/api/exames", corpo, { [FEITA_HEADER]: escreverFeita(feita) })).data.code, "categoria_apagada", JSON.stringify(feita));
  assert.equal(contar(c.env, "health_exam", c.uid), 0);
});

test("check-in e fechamento velhos: o dia entra sem o peso apagado, e a resposta diz o que não entrou", async () => {
  const c = await cenario();
  await apagar(c.env, c.ana, "medidas");
  const ck = { sleepH: 7, energy: 2, soreness: 1, stress: 1, food: 1 }, linha = () => todos(c.env, "SELECT sleep_h, weight_kg FROM checkin WHERE user_id = ? AND date = ?", c.uid, HOJE)[0];
  const velho = await as(c.env, c.ana, "PUT", `/api/checkin/${HOJE}`, { ...ck, weightKg: 71 }, ha(H));
  assert.deepEqual([velho.status, velho.headers.get(APAGADO_HEADER)], [200, "medidas"], velho.text);
  assert.deepEqual(linha(), { sleep_h: 7, weight_kg: null });
  const semPeso = await as(c.env, c.ana, "PUT", `/api/checkin/${HOJE}`, { ...ck, weightKg: null }, ha(H));
  assert.deepEqual([semPeso.status, semPeso.headers.get(APAGADO_HEADER)], [200, null], "campo vazio não é perda");
  assert.equal((await as(c.env, c.ana, "PUT", `/api/checkin/${HOJE}`, { ...ck, weightKg: 72 }, ha(0))).status, 200);
  assert.deepEqual(linha(), { sleep_h: 7, weight_kg: 72 });
});

test("perfil de outro aparelho: nenhum campo da categoria apagada volta, e o resto da escrita vale", async () => {
  const c = await cenario();
  await apagar(c.env, c.ana, "dores"); await apagar(c.env, c.ana, "medidas");
  const envelope = { de: { weightKg: 71, heightCm: 170, age: null }, contaEsperada: c.uid };
  const velho = { minutes: 60, mobility: { squat: false }, bodyType: "magro", weightKg: 71, heightCm: 170 };
  // PATCH que esperava na fila
  const r = await as(c.env, c.ana, "PATCH", "/api/profile", { ...envelope, data: velho }, ha(H));
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.headers.get(APAGADO_HEADER)?.split(",").sort(), ["dores", "medidas"]);
  const p = perfil(c.env, c.uid);
  assert.deepEqual([p.minutes, p.mobility, p.bodyType, p.weightKg, p.heightCm], [60, undefined, undefined, undefined, undefined]);
  // não sobra nada além do que foi apagado
  const so = await as(c.env, c.ana, "PATCH", "/api/profile", { ...envelope, data: { mobility: { squat: false } } }, ha(H));
  assert.deepEqual([so.status, so.data.code], [409, "categoria_apagada"], so.text);
  assert.ok(!todos(c.env, "SELECT data FROM profile_history WHERE user_id = ?", c.uid).some((l: any) => /squat":false|magro/.test(l.data)), "nem no histórico");
  // respondido depois
  assert.equal((await as(c.env, c.ana, "PATCH", "/api/profile", { ...envelope, data: { mobility: { squat: true } } }, ha(0))).status, 200);
  assert.deepEqual(perfil(c.env, c.uid).mobility, { squat: true });
});

test("perfil inteiro de uma tela aberta antes do apagar: a edição é de agora, mas a cópia velha não volta nem apaga o respondido depois", async () => {
  const c = await cenario();
  c.env.DB.raw.prepare("UPDATE profile SET data = ? WHERE user_id = ?").run(JSON.stringify({ level: 1, weightKg: 71, heightCm: 170, minutes: 45, mobility: { squat: false } }), c.uid);
  const lido = (await as(c.env, c.ana, "GET", `/api/state?date=${HOJE}`)).data.lidoEm as number;
  assert.ok(Math.abs(Date.now() - lido) < 60_000, "o estado diz quando foi lido");
  const copia = perfil(c.env, c.uid);
  const de = { weightKg: 71, heightCm: 170, age: null };
  await apagar(c.env, c.ana, "dores");
  assert.equal((await as(c.env, c.ana, "PATCH", "/api/profile", { data: { mobility: { squat: true } }, de, contaEsperada: c.uid }, ha(0))).status, 200);
  const put = (extra: object, data = copia) => as(c.env, c.ana, "PUT", "/api/profile", { data: { ...data, minutes: 50 }, de, contaEsperada: c.uid, ...extra }, ha(0));
  for (const extra of [{ lido }, {}]) { // sem a hora da leitura não há como saber: vale o lado seguro
    const r = await put(extra);
    assert.deepEqual([r.status, r.headers.get(APAGADO_HEADER)], [200, "dores"], r.text);
    assert.deepEqual([perfil(c.env, c.uid).mobility, perfil(c.env, c.uid).minutes], [{ squat: true }, 50]);
  }
  const novo = (await as(c.env, c.ana, "GET", `/api/state?date=${HOJE}`)).data;
  const r = await put({ lido: novo.lidoEm }, { ...novo.profile, mobility: { overhead: true } });
  assert.deepEqual([r.status, r.headers.get(APAGADO_HEADER), perfil(c.env, c.uid).mobility], [200, null, { overhead: true }], "depois de reler, a edição vale");
});

test("app antigo (sem a hora): só é barrado no que a pessoa apagou, com o recado de recarregar; o resto segue como hoje", async () => {
  const c = await cenario(), comida = { date: HOJE, text: "arroz", meal: "almoco" };
  assert.equal((await as(c.env, c.ana, "POST", "/api/food", comida)).status < 300, true, "nada apagado: o formato de hoje vale");
  await apagar(c.env, c.ana, "comida");
  const r = await as(c.env, c.ana, "POST", "/api/food", comida);
  assert.deepEqual([r.status, r.data.code], [409, "app_antigo"], r.text);
  assert.match(r.data.error, /desatualizado.*Recarregue/);
  assert.equal(contar(c.env, "food_log", c.uid), 0);
  assert.ok((await as(c.env, c.ana, "POST", "/api/cardio", { date: HOJE, type: "Running_Treadmill", minutes: 20, intensity: "moderado" })).status < 300);
  // o perfil do app antigo já diz há quanto tempo esperava
  await as(c.env, c.ana, "PATCH", "/api/profile", { data: { diet: { mode: "leve" }, minutes: 40 }, contaEsperada: c.uid, espera: H });
  assert.deepEqual([perfil(c.env, c.uid).diet, perfil(c.env, c.uid).minutes], [undefined, 40]);
  // e o perfil inteiro dele leva a cópia do que foi apagado, sem dizer de quando é
  const inteiro = await as(c.env, c.ana, "PUT", "/api/profile", { data: { ...perfil(c.env, c.uid), diet: { mode: "leve" } }, de: { weightKg: 71, heightCm: 170, age: null }, contaEsperada: c.uid });
  assert.deepEqual([inteiro.status, inteiro.data.code], [409, "app_antigo"], inteiro.text);
  assert.equal(perfil(c.env, c.uid).diet, undefined);
});

test("apagar que ainda não terminou já barra a fila velha; o corte fica com a hora exata da confirmação", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await cenario();
  c.env.DB.raw.exec("CREATE TRIGGER falha BEFORE DELETE ON food_log BEGIN SELECT RAISE(ABORT, 'falha'); END");
  const id = await apagar(c.env, c.ana, "comida");
  const p = () => todos(c.env, "SELECT estado, executar_em FROM pedido_titular WHERE id = ?", id)[0];
  assert.equal(p().estado, "executando"); assert.equal(contar(c.env, "categoria_corte", c.uid), 0);
  const quando = p().executar_em;
  assert.equal((await as(c.env, c.ana, "POST", "/api/food", { date: HOJE, text: "arroz", meal: "almoco" }, ha(H))).data.code, "categoria_apagada");
  c.env.DB.raw.exec("DROP TRIGGER falha");
  await rodarTitular(c.env, quando + H);
  assert.equal(p().estado, "comprovado");
  assert.deepEqual(todos(c.env, "SELECT categoria, em FROM categoria_corte WHERE user_id = ?", c.uid), [{ categoria: "comida", em: quando }]);
});

test("o corte sai no export da própria conta e some com ela", async () => {
  const c = await cenario();
  await apagar(c.env, c.ana, "comida"); await apagar(c.env, c.bia, "comida");
  const ex = (await as(c.env, c.ana, "GET", "/api/account/export")).data;
  assert.deepEqual(ex.categoria_corte.map((l: any) => l.categoria), ["comida"]);
  const id = (await as(c.env, c.ana, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  assert.equal((await as(c.env, c.ana, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 200);
  await rodarTitular(c.env, todos(c.env, "SELECT executar_em AS t FROM pedido_titular WHERE id = ?", id)[0].t + 1);
  assert.deepEqual([contar(c.env, "categoria_corte", c.uid), contar(c.env, "categoria_corte", c.uidBia)], [0, 1]);
});

test("toda resposta da API diz a hora do servidor", async () => {
  const c = await cenario();
  for (const r of [await as(c.env, c.ana, "GET", "/api/version"), await as(c.env, c.ana, "PUT", "/api/measurements/errada", {})])
    assert.ok(Math.abs(Number(r.headers.get(AGORA_HEADER)) - Date.now()) < 60_000, String(r.status));
});

test("apagado antes de existir a tabela do corte: vale o dia que ficou no pedido comprovado", async () => {
  const c = await cenario(), comida = { date: HOJE, text: "arroz", meal: "almoco" };
  await apagar(c.env, c.ana, "comida");
  c.env.DB.raw.exec("DELETE FROM categoria_corte");
  assert.equal((await as(c.env, c.ana, "POST", "/api/food", comida, ha(30 * H))).data.code, "categoria_apagada");
  assert.ok((await as(c.env, c.ana, "POST", "/api/food", comida, ha(0))).status < 300);
});
