// #630 Depois de "era um erro", o valor errado não volta: Primeiros passos, aparelho desatualizado e fila antiga. #635 idade de menor
// antiga só no histórico corrige direto, sem voltar nem ficar guardada. Worker real sobre D1 em memória. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, mcp } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";

const uidDe = (env: any, nome: string) => env.DB.raw.prepare("SELECT id FROM user WHERE name = ?1").get(nome).id as string;
const historico = (env: any, uid: string) => env.DB.raw.prepare("SELECT data FROM profile_history WHERE user_id = ?1 ORDER BY id").all(uid).map((r: any) => JSON.parse(r.data));
const pesos = (env: any, uid: string) => historico(env, uid).map((p: any) => p.weightKg ?? null);
const perfil = (env: any, uid: string) => JSON.parse(env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = ?1").get(uid).data);
const foto = (env: any, uid: string) => JSON.stringify([historico(env, uid), perfil(env, uid)]);
const as = (env: any, cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { headers: { Cookie: cookie }, body });
const salvar = async (env: any, cookie: string, data: Record<string, unknown>, extra: Record<string, unknown> = {}, metodo = "PATCH") => {
  const r = await as(env, cookie, metodo, "/api/profile", { data, ...extra });
  assert.equal(r.status, 200, r.text);
  return r;
};
const concluir = async (env: any, cookie: string) => assert.equal((await as(env, cookie, "PATCH", "/api/account", { onboarding: "concluido" })).status, 200);
const vistas = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/state?date=2026-12-23")).data.correcoes as number;

async function duasContas() {
  const env = envConta();
  const d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Ana");
  const b = await contaPorConvite(env, d.cookie, "Bia");
  return { env, a, b, uidA: uidDe(env, "Ana"), uidB: uidDe(env, "Bia") };
}

test("Primeiros passos: salvou 200, voltou e corrigiu para 72; o 200 não fica em versão nenhuma", async () => {
  const { env, a, b, uidA, uidB } = await duasContas();
  for (const c of [a, b]) { await salvar(env, c.cookie, { minutes: 45 }); await salvar(env, c.cookie, { weightKg: 200, heightCm: 170 }); await salvar(env, c.cookie, { daysTarget: 3 }); }
  const antesB = foto(env, uidB);
  await salvar(env, a.cookie, { weightKg: 72 });
  assert.deepEqual(pesos(env, uidA), [null, 72, 72, 72], "o mesmo número de versões; quem não tinha peso não ganha");
  assert.deepEqual(historico(env, uidA).map((p: any) => p.heightCm ?? null), [null, 170, 170, 170]);
  assert.equal(foto(env, uidB), antesB, "a conta B não muda");
  // concluídos os passos, mudança é mudança: o histórico fica
  await concluir(env, a.cookie);
  await salvar(env, a.cookie, { weightKg: 70 });
  assert.deepEqual(pesos(env, uidA), [null, 72, 72, 72, 70]);
});

async function corrigida() {
  const c = await duasContas();
  const { env, a, b } = c;
  for (const x of [a, b]) { await concluir(env, x.cookie); await salvar(env, x.cookie, { weightKg: 68, heightCm: 170, age: 30, minutes: 45 }); await salvar(env, x.cookie, { weightKg: 200 }); }
  // o aparelho B (desatualizado) montou estes dados antes da correção
  const velho = { ...perfil(env, c.uidA), meta: undefined }, visto = await vistas(env, a.cookie);
  const r = await salvar(env, a.cookie, { weightKg: 72 }, { eraErro: ["peso"] });
  assert.deepEqual(pesos(env, c.uidA), [68, 72, 72]);
  return { ...c, velho, visto, novo: r.data.correcoes as number };
}

test("fila antiga e aparelho desatualizado: o perfil inteiro de antes da correção não regrava o peso, e o resto vale", async () => {
  for (const [nome, extra] of [["app antigo, sem o contador", {}], ["desatualizado", { correcoes: 0 }]] as const) {
    for (const metodo of ["PUT", "PATCH"]) {
      const { env, a, uidA, velho, visto } = await corrigida();
      assert.equal(visto, 0);
      await salvar(env, a.cookie, { ...velho, minutes: 60 }, extra, metodo);
      assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).minutes], [72, 60], `${nome} ${metodo}`);
      assert.ok(!pesos(env, uidA).includes(200), `${nome} ${metodo}: o 200 voltou ao histórico`);
    }
  }
});

test("quem já viu a correção muda o peso normalmente; conta sem correção aceita a fila antiga como antes", async () => {
  const { env, a, b, uidA, uidB, novo } = await corrigida();
  assert.equal(novo, 1);
  assert.equal(await vistas(env, a.cookie), 1);
  await salvar(env, a.cookie, { weightKg: 74 }, { correcoes: novo }, "PUT");
  assert.equal(perfil(env, uidA).weightKg, 74);
  assert.equal(await vistas(env, b.cookie), 0);
  await salvar(env, b.cookie, { ...perfil(env, uidB), weightKg: 90, meta: undefined }, {}, "PUT");
  assert.equal(perfil(env, uidB).weightKg, 90);
});

test("correção em Conta → Perfil (e apagar as cópias) também vale contra a fila antiga", async () => {
  const { env, a, uidA } = await duasContas();
  await concluir(env, a.cookie);
  assert.equal((await as(env, a.cookie, "PATCH", "/api/account/perfil", { pesoKg: 200 })).status, 200);
  await salvar(env, a.cookie, { weightKg: 200, minutes: 45 });
  const r = await as(env, a.cookie, "PATCH", "/api/account/perfil", { pesoKg: null, apagarCopias: ["peso"] });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.correcoes, 1);
  await salvar(env, a.cookie, { weightKg: 200, minutes: 60 }, {}, "PUT");
  assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).minutes], [undefined, 60]);
  assert.ok(!pesos(env, uidA).includes(200));
});

/** Conta antiga (#344): idade de menor gravada no histórico antes da regra; hoje a conta é de adulto. */
async function antiga() {
  const c = await duasContas();
  const { env, a, uidA } = c;
  await concluir(env, a.cookie);
  await salvar(env, a.cookie, { age: 30, weightKg: 70 });
  env.DB.raw.prepare("INSERT INTO profile_history (user_id, data, created_at) VALUES (?, ?, 1)").run(uidA, JSON.stringify({ age: 16, weightKg: 60 }));
  const t = await as(env, a.cookie, "POST", "/api/account/tokens", { label: "teste" });
  const tool = async (args: Record<string, unknown>) => (await mcp(env, t.data.token, "ciclo_perfil_atualizar", args)).data.result.content[0].text as string;
  return { ...c, tool };
}
const idades = (env: any, uid: string) => historico(env, uid).map((p: any) => p.age);

test("idade de menor só no histórico: o MCP corrige direto, sem devolver nem guardar o valor", async () => {
  for (const args of [{ valorErrado: { nascimento: 16 } }, {}]) {
    const { env, uidA, tool } = await antiga();
    const previa = await tool({ perfil: {}, eraErro: ["nascimento"], ...args });
    const pv = JSON.parse(previa);
    assert.equal(pv.previa, true, previa);
    assert.equal(pv.copias, 1);
    assert.deepEqual(pv.correcoes, [{ campo: "nascimento", certo: 30, copias: 1 }]);
    const guardada = env.DB.raw.prepare("SELECT payload FROM mcp_previa WHERE user_id = ?").get(uidA).payload as string;
    assert.doesNotMatch(guardada, /\b16\b/);
    const ok = JSON.parse(await tool({ confirmar: pv.token }));
    assert.equal(ok.historico.copiasCorrigidas, 1, JSON.stringify(ok));
    assert.deepEqual(idades(env, uidA), [30, 30, 30], "a antiga virou 30 (a 3ª versão é a desta gravação)");
  }
});

test("idade de menor só no histórico: os Dados básicos corrigem direto", async () => {
  const { env, a, uidA } = await antiga();
  const r = await salvar(env, a.cookie, { age: 31 }, { eraErro: ["nascimento"], valorErrado: { nascimento: [30, 16] } });
  assert.doesNotMatch(r.text, /\b16\b/);
  assert.deepEqual(idades(env, uidA), [31, 31, 31]);
});
