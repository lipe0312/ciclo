// #763 Alimento próprio e valores escritos no texto, pelo app (API) e pelo Chat (MCP). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { autorizarEnvios, call, makeEnv, mcp } from "./fakes.ts";
import { devEmail } from "../src/auth.ts";
import { interpretarComIA } from "../src/porcao-ia.ts";
import { basePessoal } from "../src/comida.ts";

const D = new Date(Date.now() - 3 * 3600e3 - 864e5).toISOString().slice(0, 10); // ontem (dentro do limite do MCP)
const COXINHA = { nome: "Coxinha", kcal: 260, prot: 9 };

async function conta(env: any, user: string) {
  const api = async (m: string, p: string, body?: unknown) => (await call(env, m, p, { user, body })) as any;
  const ok = async (m: string, p: string, body?: unknown) => { const r = await api(m, p, body); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const t = (await ok("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await mcp(env, t, name, args)).data.result as { isError?: boolean; content: { text: string }[] };
    assert.ok(!r.isError, r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  const registrar = (text: string) => ok("POST", "/api/food", { date: D, text });
  return { api, ok, tool, registrar, itens: async () => (await ok("GET", "/api/food-items")).itens as any[] };
}

test("cadastrar o alimento próprio faz o app e o Chat reconhecerem, sem carbo/gordura inventados", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  assert.equal((await a.registrar("coxinha")).kcal, null, "antes do cadastro não reconhece");
  await a.ok("PUT", "/api/food-items/meu-cox001", COXINHA);
  const r = await a.registrar("2 coxinhas");
  assert.deepEqual([r.kcal, r.prot, r.carb, r.gord], [520, 18, null, null]);
  const [item] = await a.itens();
  assert.deepEqual([item.key, item.nome, item.fonte, item.usos, item.unidades[0].semPeso], ["meu-cox001", "Coxinha", "usuario", 1, true]);
  const p = await a.tool("ciclo_comida_registrar", { texto: "almocei uma coxinha", data: D, simular: true, modo: "complementar" });
  assert.deepEqual(p.refeicoes[0].itens.map((i: any) => [i.kcal, i.proteina]), [[260, 9]]);
  // editar e apagar pelo mesmo caminho
  await a.ok("PUT", "/api/food-items/meu-cox001", { nome: "Coxinha da padaria", kcal: 300, prot: 10, carb: 30, gord: 15, g: 120 });
  assert.equal((await a.registrar("coxinha da padaria")).carb, 30);
  await a.ok("DELETE", "/api/food-items/meu-cox001");
  assert.equal((await a.registrar("coxinha")).kcal, null);
});

test("valores no texto: o número é o da pessoa no app e no Chat", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const r = await a.registrar("coxinha 250 kcal 8 g de proteína");
  assert.deepEqual([r.kcal, r.prot], [250, 8]);
  assert.equal((await a.registrar("frango 300 kcal")).kcal, 300);
  const p = await a.tool("ciclo_comida_registrar", { texto: "jantei coxinha 250 kcal e 8 g de proteína", data: D, simular: true });
  assert.deepEqual([p.refeicoes[0].itens.length, p.refeicoes[0].itens[0].kcal, p.refeicoes[0].itens[0].proteina], [1, 250, 8]);
  const q = await a.tool("ciclo_comida_registrar", { texto: "comi 20 ovos no café", data: D, simular: true });
  assert.equal(q.refeicoes[0].itens[0].kcal, 1460);
  assert.match(JSON.stringify(q), /confira a quantidade|conferir/i);
});

test("entrada: valores fora do limite, chave inválida e nome vazio são recusados", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  for (const body of [{ ...COXINHA, kcal: -1 }, { ...COXINHA, kcal: 99999 }, { ...COXINHA, prot: "9" }, { ...COXINHA, nome: "" }, { nome: "Coxinha" }, { ...COXINHA, kcal: 900, g: 10 }])
    assert.equal((await a.api("PUT", "/api/food-items/meu-cox001", body)).status, 400, JSON.stringify(body));
  for (const key of ["meu-", "meu-AAA", "meu-a_b"]) assert.equal((await a.api("PUT", "/api/food-items/" + key, COXINHA)).status, 404, key);
  assert.deepEqual(await a.itens(), []);
});

test("XSS e SQL no nome do alimento próprio: gravado literal (bind), devolvido como texto e nada some", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const nome = `<img src=x onerror=alert(1)>'); DROP TABLE food_item;--`;
  await a.ok("PUT", "/api/food-items/meu-xss001", { ...COXINHA, nome });
  const r = await a.api("GET", "/api/food-items");
  assert.equal(r.data.itens[0].nome, nome.slice(0, 60));
  assert.match(r.headers?.get?.("Content-Type") ?? "application/json", /application\/json/, "nunca HTML");
  assert.equal((await a.registrar(nome)).kcal, 260, "o nome com símbolos é texto: não vira expressão");
});

test("base pessoal isolada entre contas: B não vê, não reconhece, não altera nem apaga o alimento da A", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  await a.ok("PUT", "/api/food-items/meu-cox001", COXINHA);
  assert.deepEqual(await b.itens(), []);
  assert.equal((await b.registrar("coxinha")).kcal, null);
  assert.equal((await b.api("DELETE", "/api/food-items/meu-cox001")).status, 404);
  await b.ok("PUT", "/api/food-items/meu-cox001", { nome: "Coxinha", kcal: 10, prot: 1 }); // mesma chave: é outro item, o da B
  assert.equal((await a.registrar("coxinha")).kcal, 260);
  assert.equal((await b.registrar("coxinha")).kcal, 10);
});

test("com a IA ligada, o número da pessoa não passa pela IA (não duplica) e a quantidade no limite não é trocada calada", async () => {
  let chamadas = 0;
  const enviado: string[] = [];
  const AI = { run: async (_m: string, entrada: unknown) => { chamadas++; enviado.push(JSON.stringify(entrada)); return { response: { itens: [{ id: "ovo", gramas: 100 }] } }; } };
  const env = autorizarEnvios(makeEnv({ AI }));
  const a = await conta(env, "ana");
  await a.ok("PUT", "/api/food-items/meu-seg001", { nome: "Marmita Zyxw", kcal: 500, prot: 30 });
  const u = (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?").get(devEmail("ana")) as { id: string }).id;
  const ler = async (texto: string) => (await interpretarComIA(env, u, { texto, hoje: D, hora: 12 })).refeicoes[0].itens.map((i) => [i.nome, i.kcal]);
  assert.deepEqual(await ler("coxinha 250 kcal"), [["Coxinha", 250]]);
  assert.equal(chamadas, 0);
  assert.deepEqual((await ler("20 ovos")).map((x) => x[1]), [1460], "a IA devolveria 2 ovos: vale o que a pessoa escreveu, com 'conferir'");
  chamadas = 0;
  await ler("um pouco de pão");
  assert.ok(chamadas > 0, "o controle: sem número da pessoa a IA segue valendo");
  const base = await basePessoal(env, u);
  chamadas = 0;
  await interpretarComIA(env, u, { texto: "um pouco de queijo", hoje: D, hora: 12, base });
  assert.ok(chamadas > 0 && base.length > 0);
  assert.doesNotMatch(enviado.join(), /zyxw|meu-seg001/i, "o alimento que a pessoa cadastrou não vai ao provedor junto dos candidatos");
});
