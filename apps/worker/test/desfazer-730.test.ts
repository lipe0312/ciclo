// #730 Os três casos do desfazer do último envio: linha mexida antes da #367, lote esvaziado pelo app e "corrigir" do Chat.
// E o isolamento entre contas. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";
import { devEmail } from "../src/auth.ts";

const D = new Date(Date.now() - 3 * 3600e3 - 864e5).toISOString().slice(0, 10);

async function conta(env: any, user: string) {
  const ok = async (m: string, p: string, body?: unknown) => { const r = (await call(env, m, p, { user, body })) as any; assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const t = (await ok("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await mcp(env, t, name, args)).data.result as { isError?: boolean; content: { text: string }[] };
    assert.ok(!r.isError, r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  const uid = (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?").get(devEmail(user)) as { id: string }).id;
  const linhas = () => env.DB.raw.prepare("SELECT id, meal, raw_text, kcal, lote FROM food_log WHERE user_id = ? ORDER BY created_at, meal").all(uid) as { id: string; meal: string; raw_text: string; kcal: number; lote: string | null }[];
  const enviar = async (texto: string) => {
    const p = await tool("ciclo_comida_registrar", { texto, data: D, simular: true, modo: "complementar" });
    await tool("ciclo_comida_registrar", { confirmar: p.token });
  };
  return { ok, tool, uid, linhas, enviar, desfazer: () => tool("ciclo_comida_desfazer") };
}
const DOIS = "de manhã comi 2 ovos, almocei arroz e feijão";

test("linha editada no app antes da #367 (ainda com lote): o desfazer ignora e a prévia diz quantas", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  await a.enviar(DOIS);
  const enviadas = a.linhas(), [r1] = enviadas;
  // o que o PUT antigo deixava: texto novo, origem "local", lote intacto
  env.DB.raw.prepare("UPDATE food_log SET raw_text = '3 ovos', source = 'local', kcal = 210, protein = 18 WHERE id = ?").run(r1.id);
  const d = await a.desfazer();
  assert.equal(d.ficaramDeFora, 1);
  assert.match(d.mensagem, /1 linha/);
  assert.equal(d.vaiSair.length, enviadas.length - 1);
  assert.equal((await a.tool("ciclo_comida_desfazer", { confirmar: d.token })).desfeito, enviadas.length - 1);
  assert.deepEqual(a.linhas().map((x) => x.id), [r1.id]);
});

test("só os valores diferentes do envio (sem mudar a origem) também ficam de fora", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  await a.enviar("almocei arroz e feijão");
  env.DB.raw.prepare("UPDATE food_log SET kcal = 999 WHERE id = ?").run(a.linhas()[0].id);
  const d = await a.desfazer();
  assert.deepEqual([d.nadaParaDesfazer, d.ficaramDeFora], [true, 1]);
  assert.equal(a.linhas().length, 1);
});

test("o app tirou todas as linhas do último envio: nada a desfazer, nunca o envio anterior", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  await a.enviar("jantei macarrão");
  await a.enviar(DOIS);
  const ultimas = a.linhas().filter((x) => x.meal !== "jantar");
  for (const r of ultimas) await a.ok("PUT", "/api/food/" + r.id, { text: "2 maçãs" });
  const antes = a.linhas();
  const d = await a.desfazer();
  assert.equal(d.nadaParaDesfazer, true);
  assert.equal(d.ficaramDeFora, ultimas.length);
  assert.equal(d.token, undefined);
  assert.match(d.mensagem, /Nada a desfazer/);
  assert.deepEqual(a.linhas(), antes);
});

test("uma linha do último envio virar bebida no app também não traz o envio anterior", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  await a.enviar("jantei macarrão");
  await a.enviar("almocei arroz");
  await a.ok("PUT", "/api/food/" + a.linhas().find((x) => x.meal === "almoco")!.id, { bebida: true, ml: 300, teor: 5 });
  assert.equal((await a.desfazer()).nadaParaDesfazer, true);
});

test("'corrigir' tira a linha do desfazer, como o editar: o ajuste não volta atrás", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  await a.enviar(DOIS);
  const [r1] = a.linhas();
  const c = await a.tool("ciclo_comida_corrigir", { id: r1.id, fator: 0.5, simular: true });
  await a.tool("ciclo_comida_corrigir", { confirmar: c.token });
  const corrigida = a.linhas().find((x) => x.id === r1.id)!;
  const d = await a.desfazer();
  assert.deepEqual([d.ficaramDeFora, d.vaiSair.length, d.voltaAoQueEra.length], [1, a.linhas().length - 1, 0]);
  await a.tool("ciclo_comida_desfazer", { confirmar: d.token });
  assert.deepEqual(a.linhas(), [corrigida]);
});

test("corrigir depois do editar: o desfazer não volta à foto de antes", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await a.ok("POST", "/api/food", { date: D, meal: "almoco", text: "arroz", kcal: 500, protein: 20 });
  const e = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens: [{ nome: "Lasanha", kcal: 600, proteina: 30, fonte: "estimativa" }] }], simular: true });
  await a.tool("ciclo_comida_editar", { confirmar: e.token });
  const c = await a.tool("ciclo_comida_corrigir", { id: f.id, fator: 0.5, simular: true });
  await a.tool("ciclo_comida_corrigir", { confirmar: c.token });
  const d = await a.desfazer();
  assert.equal(d.nadaParaDesfazer, true);
  assert.equal(a.linhas()[0].kcal, 300);
});

test("desfazer isolado entre contas: o envio e as linhas de fora de uma não aparecem para a outra", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  await b.enviar("jantei macarrão");
  await a.enviar("almocei arroz");
  await a.ok("PUT", "/api/food/" + a.linhas()[0].id, { text: "2 maçãs" });
  const db = await b.desfazer();
  assert.equal(db.ficaramDeFora, 0, "a linha marcada da A não conta na B");
  assert.equal(db.vaiSair.length, 1);
  assert.equal(db.vaiSair[0].refeicao, "jantar");
  const da = await a.desfazer();
  assert.deepEqual([da.nadaParaDesfazer, da.ficaramDeFora], [true, 1]);
});
