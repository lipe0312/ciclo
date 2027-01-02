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
/** `extra.de`: o que o aparelho leu antes de mudar (sem ele, o servidor trata como app antigo). */
const salvar = async (env: any, cookie: string, data: Record<string, unknown>, extra: Record<string, unknown> = {}, metodo = "PATCH") => {
  const r = await as(env, cookie, metodo, "/api/profile", { data, ...extra });
  assert.equal(r.status, 200, r.text);
  return r;
};
const concluir = async (env: any, cookie: string) => assert.equal((await as(env, cookie, "PATCH", "/api/account", { onboarding: "concluido" })).status, 200);
/** O que o aparelho leu: peso, altura e idade como o servidor os tem. */
const lido = (env: any, uid: string) => { const p = perfil(env, uid); return { weightKg: p.weightKg ?? null, heightCm: p.heightCm ?? null, age: p.age ?? null }; };
const conflito = (digitado: number | null, salvo: number | null, de?: number | null, campo = "weightKg") => [{ campo, digitado, salvo, ...(de === undefined ? {} : { de }) }];
/** Roda `outra` inteira entre a leitura e a gravação da próxima escrita (a que casa com `quando`). Devolve se ela rodou. */
function noMeio(env: any, outra: () => Promise<unknown>, quando = /INSERT INTO profile /) {
  const db = env.DB, batch = db.batch.bind(db), rodou = { sim: false };
  db.batch = async (st: any[]) => {
    if (!rodou.sim && st.some((s) => quando.test(s.sql))) { rodou.sim = true; db.batch = batch; await outra(); }
    return batch(st);
  };
  return rodou;
}

async function duasContas() {
  const env = envConta();
  const d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Ana");
  const b = await contaPorConvite(env, d.cookie, "Bia");
  return { env, a, b, uidA: uidDe(env, "Ana"), uidB: uidDe(env, "Bia") };
}
const claude = async (env: any, cookie: string) => {
  const t = await as(env, cookie, "POST", "/api/account/tokens", { label: "teste" });
  return async (args: Record<string, unknown>) => JSON.parse((await mcp(env, t.data.token, "ciclo_perfil_atualizar", args)).data.result.content[0].text);
};
/** #781 pede a prévia e confirma; devolve as duas respostas. */
const comSim = async (tool: (a: Record<string, unknown>) => Promise<any>, args: Record<string, unknown>) => {
  const pv = await tool(args);
  assert.equal(pv.previa, true, JSON.stringify(pv));
  return { pv, ok: await tool({ confirmar: pv.token }) };
};

test("Primeiros passos: salvou 200, voltou e corrigiu para 72; o 200 não fica em versão nenhuma", async () => {
  const { env, a, b, uidA, uidB } = await duasContas();
  for (const c of [a, b]) { await salvar(env, c.cookie, { minutes: 45 }); await salvar(env, c.cookie, { weightKg: 200, heightCm: 170 }); await salvar(env, c.cookie, { daysTarget: 3 }); }
  const antesB = foto(env, uidB);
  await salvar(env, a.cookie, { weightKg: 72 }, { de: lido(env, uidA) });
  assert.deepEqual(pesos(env, uidA), [null, 72, 72, 72], "o mesmo número de versões; quem não tinha peso não ganha");
  assert.deepEqual(historico(env, uidA).map((p: any) => p.heightCm ?? null), [null, 170, 170, 170]);
  assert.equal(foto(env, uidB), antesB, "a conta B não muda");
  // o perfil que outro aparelho montou antes, ainda no cadastro, não traz o 200 de volta (sem `de`: a fila, com a conta no corpo)
  for (const extra of [{ contaEsperada: uidA }, { de: { weightKg: 200, heightCm: 170 } }]) await salvar(env, a.cookie, { ...perfil(env, uidA), weightKg: 200, meta: undefined }, extra, "PUT");
  assert.ok(!pesos(env, uidA).includes(200));
  env.DB.raw.prepare("DELETE FROM profile_history WHERE user_id = ?1 AND id > (SELECT id FROM profile_history WHERE user_id = ?1 ORDER BY id LIMIT 1 OFFSET 3)").run(uidA);
  // concluídos os passos, mudança é mudança: o histórico fica
  await concluir(env, a.cookie);
  await salvar(env, a.cookie, { weightKg: 70 }, { de: lido(env, uidA) });
  assert.deepEqual(pesos(env, uidA), [null, 72, 72, 72, 70]);
});

test("conta pendente usada pelo Claude: os pesos de antes ficam; só as versões deste cadastro são substituídas", async () => {
  const { env, a, uidA } = await duasContas();
  const tool = await claude(env, a.cookie);
  await comSim(tool, { perfil: { weightKg: 80 } });
  await comSim(tool, { perfil: { weightKg: 78 }, de: { weightKg: 80 } });
  await salvar(env, a.cookie, { weightKg: 200 }, { de: lido(env, uidA) });
  await salvar(env, a.cookie, { weightKg: 72 }, { de: lido(env, uidA) });
  assert.deepEqual(pesos(env, uidA), [80, 78, 72, 72]);
});

test("conta concluída não volta a pendente; mesmo pendente por dado antigo, o histórico legítimo fica", async () => {
  const { env, a, uidA } = await duasContas();
  await concluir(env, a.cookie);
  await salvar(env, a.cookie, { weightKg: 68 });
  await salvar(env, a.cookie, { weightKg: 72 }, { de: lido(env, uidA) });
  assert.equal((await as(env, a.cookie, "PATCH", "/api/account", { onboarding: "pendente" })).status, 400, "ninguém volta a pendente");
  env.DB.raw.prepare("UPDATE user SET onboarding_done_at = NULL WHERE id = ?").run(uidA);
  await salvar(env, a.cookie, { minutes: 30 });
  assert.deepEqual(pesos(env, uidA), [68, 72, 72]);
});

/** Conta concluída que digitou 200 e corrigiu para 72 com "era um erro" (o que a #622 já fazia). `velho`: o que outro aparelho leu antes. */
async function corrigida() {
  const c = await duasContas();
  const { env, a, b } = c;
  for (const x of [a, b]) {
    const uid = x === a ? c.uidA : c.uidB;
    await concluir(env, x.cookie);
    await salvar(env, x.cookie, { weightKg: 68, heightCm: 170, age: 30, minutes: 45 });
    await salvar(env, x.cookie, { weightKg: 200 }, { de: lido(env, uid) });
  }
  const velho = { ...perfil(env, c.uidA), meta: undefined }, de = lido(env, c.uidA);
  await salvar(env, a.cookie, { weightKg: 72 }, { eraErro: ["peso"], de });
  assert.deepEqual(pesos(env, c.uidA), [68, 72, 72]);
  return { ...c, velho, de };
}

test("fila antiga (perfil inteiro sem `de`, também em conta corrigida antes desta versão): o 200 não volta e o resto vale", async () => {
  for (const metodo of ["PUT", "PATCH"]) {
    const { env, a, uidA, velho } = await corrigida();
    const r = await salvar(env, a.cookie, { ...velho, minutes: 60 }, { contaEsperada: uidA }, metodo);
    assert.deepEqual(r.data.conflitos, conflito(200, 72), "sem `de`: o conflito volta sem o valor de partida");
    assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).minutes], [72, 60], metodo);
    assert.ok(!pesos(env, uidA).includes(200), `${metodo}: o 200 voltou ao histórico`);
  }
});

test("conta sem nada salvo aceita o app antigo; campo vazio continua preenchendo", async () => {
  const { env, b, uidB } = await duasContas();
  await salvar(env, b.cookie, { weightKg: 90, minutes: 45 }, {}, "PUT");
  await salvar(env, b.cookie, { ...perfil(env, uidB), heightCm: 170, meta: undefined }, {}, "PUT");
  assert.deepEqual([perfil(env, uidB).weightKg, perfil(env, uidB).heightCm], [90, 170]);
});

test("um aparelho corrigiu o peso e outro, desatualizado, mudou só a altura: as duas ficam", async () => {
  const { env, a, uidA, velho, de } = await corrigida();
  const r = await salvar(env, a.cookie, { ...velho, heightCm: 171 }, { de }, "PUT");
  assert.equal(r.data.conflitos, undefined, "não mexeu no peso: nada a perguntar");
  assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).heightCm], [72, 171]);
  assert.ok(!pesos(env, uidA).includes(200));
});

test("\"era um erro\" só da altura com o peso velho em memória: corrige a altura e o peso fica", async () => {
  const { env, a, uidA, de } = await corrigida();
  const r = await salvar(env, a.cookie, { weightKg: 200, heightCm: 171 }, { eraErro: ["altura"], de });
  assert.equal(r.data.conflitos, undefined);
  assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).heightCm], [72, 171]);
  assert.deepEqual(r.data.perfilTreino, { weightKg: 72, heightCm: 171, age: 30 });
});

test("confirmação \"era um erro\" aberta antes de outro aparelho corrigir: o 200 não volta e o conflito aparece", async () => {
  const { env, a, uidA, de } = await corrigida();
  const antes = foto(env, uidA).replace(/,"filledBy"[^}]*/g, "");
  const r = await salvar(env, a.cookie, { weightKg: 200 }, { eraErro: ["peso"], valorErrado: { peso: 68 }, de });
  assert.deepEqual(r.data.conflitos, conflito(200, 72, 200));
  assert.equal(r.data.copiasCorrigidas, 0);
  assert.deepEqual([perfil(env, uidA).weightKg, ...pesos(env, uidA)], [72, 68, 72, 72, 72], antes);
});

test("duas gravações do mesmo campo ao mesmo tempo: uma grava, a outra recebe o conflito", async () => {
  const { env, a, uidA } = await corrigida();
  const de = lido(env, uidA);
  let outra: any;
  const rodou = noMeio(env, async () => { outra = await salvar(env, a.cookie, { weightKg: 75 }, { de }); });
  const r = await salvar(env, a.cookie, { weightKg: 80 }, { de });
  assert.ok(rodou.sim, "a outra precisa ter entrado no meio desta");
  assert.equal(outra.data.conflitos, undefined);
  assert.deepEqual(r.data.conflitos, conflito(80, 75, 72));
  assert.equal(perfil(env, uidA).weightKg, 75);
  assert.ok(!pesos(env, uidA).includes(80));
});

test("peso corrigido no meio de uma gravação de altura: as duas ficam", async () => {
  const { env, a, uidA } = await corrigida();
  const de = lido(env, uidA);
  const rodou = noMeio(env, () => salvar(env, a.cookie, { weightKg: 75 }, { eraErro: ["peso"], de }));
  await salvar(env, a.cookie, { ...perfil(env, uidA), heightCm: 171, meta: undefined }, { de }, "PUT");
  assert.ok(rodou.sim);
  assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).heightCm], [75, 171]);
});

test("cópia igual do errado gravada no meio da correção também é corrigida", async () => {
  const { env, a, uidA } = await duasContas();
  await concluir(env, a.cookie);
  await salvar(env, a.cookie, { weightKg: 200, minutes: 45 });
  const de = lido(env, uidA);
  const rodou = noMeio(env, () => salvar(env, a.cookie, { weightKg: 200 }, { de }));
  await salvar(env, a.cookie, { weightKg: 72 }, { eraErro: ["peso"], de });
  assert.ok(rodou.sim);
  assert.ok(!pesos(env, uidA).includes(200), JSON.stringify(pesos(env, uidA)));
});

test("edição sem internet legítima chega depois, em sequência, e não se perde", async () => {
  const { env, a, uidA } = await corrigida();
  const r1 = await salvar(env, a.cookie, { ...perfil(env, uidA), weightKg: 74, meta: undefined }, { de: lido(env, uidA) }, "PUT");
  const r2 = await salvar(env, a.cookie, { weightKg: 75 }, { de: { weightKg: 74 } });
  assert.deepEqual([r1.data.conflitos, r2.data.conflitos, perfil(env, uidA).weightKg], [undefined, undefined, 75]);
  // a mesma escrita de novo (resposta perdida): o salvo já é o novo, sem conflito
  assert.equal((await salvar(env, a.cookie, { weightKg: 75 }, { de: { weightKg: 74 } })).data.conflitos, undefined);
});

test("`de` que não é objeto de números é recusado", async () => {
  const { env, a } = await duasContas();
  for (const de of [1, "x", [], { weightKg: "72" }]) assert.equal((await as(env, a.cookie, "PATCH", "/api/profile", { data: { weightKg: 72 }, de })).status, 400, JSON.stringify(de));
});

test("correção e apagar cópias em Conta → Perfil: tela velha é recusada; depois de apagar, o app antigo não regrava o histórico", async () => {
  const { env, a, uidA } = await duasContas();
  await concluir(env, a.cookie);
  assert.equal((await as(env, a.cookie, "PATCH", "/api/account/perfil", { pesoKg: 90 })).status, 200);
  await salvar(env, a.cookie, { weightKg: 90, minutes: 45 });
  assert.equal((await as(env, a.cookie, "PATCH", "/api/account/perfil", { pesoKg: 72, eraErro: ["peso"], de: { pesoKg: 90 } })).status, 200);
  const antes = foto(env, uidA);
  const velha = await as(env, a.cookie, "PATCH", "/api/account/perfil", { pesoKg: 200, eraErro: ["peso"], de: { pesoKg: 90 } });
  assert.equal(velha.status, 409, velha.text);
  assert.equal(foto(env, uidA), antes);
  assert.equal(env.DB.raw.prepare("SELECT peso_kg FROM user WHERE id = ?").get(uidA).peso_kg, 72);
});

test("Claude troca peso salvo só com o valor lido; sem ele recebe o conflito", async () => {
  const { env, a, uidA } = await corrigida();
  const tool = await claude(env, a.cookie);
  const { pv: sem } = await comSim(tool, { perfil: { weightKg: 74, minutes: 50 } });
  assert.deepEqual(sem.conflitos, conflito(74, 72));
  assert.match(sem.avisoConflito, /Confirme/);
  assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).minutes], [72, 50]);
  assert.equal((await comSim(tool, { perfil: { weightKg: 74 }, de: { weightKg: 72 } })).pv.conflitos, undefined);
  assert.equal(perfil(env, uidA).weightKg, 74);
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
  for (const args of [{ valorErrado: { nascimento: 16 } }, { de: { age: 16 } }]) {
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
  const r = await salvar(env, a.cookie, { age: 31 }, { eraErro: ["nascimento"], valorErrado: { nascimento: [30, 16] }, de: lido(env, uidA) });
  assert.doesNotMatch(r.text, /\b16\b/);
  assert.deepEqual(idades(env, uidA), [31, 31, 31]);
});

const gym = (env: any, cookie: string, m: string, body?: unknown) => as(env, cookie, m, "/api/gyms/g1", body);
/** O que o app manda ao salvar um lugar. */
const LUGAR = { name: "Academia Fictícia", kind: "academia", address: null, lat: null, lng: null, equipment: [], busyHours: [] };

test("apagar o lugar no meio de uma correção não regrava o perfil velho por cima", async () => {
  const { env, a, uidA } = await duasContas();
  await concluir(env, a.cookie);
  assert.equal((await gym(env, a.cookie, "PUT", LUGAR)).status, 200);
  assert.equal((await gym(env, a.cookie, "PUT", { weekdays: ["seg"] })).status, 200);
  await salvar(env, a.cookie, { weightKg: 200, minutes: 45 });
  assert.equal((await gym(env, a.cookie, "PUT", { weekdays: ["seg", "ter"] })).status, 200);
  const de = lido(env, uidA);
  const rodou = noMeio(env, () => salvar(env, a.cookie, { weightKg: 72 }, { eraErro: ["peso"], de }), /UPDATE gym SET deleted_at/);
  const r = await gym(env, a.cookie, "DELETE");
  assert.equal(r.status, 200, r.text);
  assert.ok(rodou.sim);
  assert.equal(perfil(env, uidA).weightKg, 72);
  assert.ok(!pesos(env, uidA).includes(200), JSON.stringify(pesos(env, uidA)));
  assert.equal(env.DB.raw.prepare("SELECT deleted_at IS NULL AS vivo FROM gym WHERE user_id = ?1 AND id = 'g1'").get(uidA).vivo, 0);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM gym_weekday WHERE user_id = ?1").get(uidA).n, 0);
});

test("Primeiros passos concluídos pelo Claude: o que o app gravou como rascunho (também nos dias do lugar) fica com o valor de agora", async () => {
  const { env, a, uidA } = await duasContas();
  assert.equal((await gym(env, a.cookie, "PUT", LUGAR)).status, 200);
  await salvar(env, a.cookie, { weightKg: 200, minutes: 45 });
  assert.equal((await gym(env, a.cookie, "PUT", { weekdays: ["seg", "ter"] })).status, 200);
  const tool = await claude(env, a.cookie);
  await comSim(tool, { perfil: { weightKg: 72 }, de: { weightKg: 200 }, concluirPrimeirosPassos: true });
  assert.equal(perfil(env, uidA).weightKg, 72);
  assert.ok(!pesos(env, uidA).includes(200), JSON.stringify(pesos(env, uidA)));
});

test("aba de um app antigo (sem `de` e sem `contaEsperada`) com conflito: 409 e nada é salvo", async () => {
  const { env, a, uidA, velho } = await corrigida();
  const antes = foto(env, uidA);
  // como a aba antiga manda: só `data`; a conta vai no cabeçalho
  const r = await as(env, a.cookie, "PUT", "/api/profile", { data: { ...velho, minutes: 60 } });
  assert.equal(r.status, 409, r.text);
  assert.match(r.data.error, /mudou em outro lugar\. Recarregue/);
  assert.equal(foto(env, uidA), antes);
  // sem conflito ela segue salvando
  assert.equal((await as(env, a.cookie, "PATCH", "/api/profile", { data: { minutes: 60 } })).status, 200);
});

test("apagar no cadastro também marca a correção: a fila antiga não preenche o campo de volta", async () => {
  const { env, a, uidA } = await duasContas();
  await concluir(env, a.cookie);
  assert.equal((await as(env, a.cookie, "PATCH", "/api/account/perfil", { pesoKg: 90 })).status, 200);
  await salvar(env, a.cookie, { weightKg: 90, minutes: 45 });
  assert.equal((await as(env, a.cookie, "PATCH", "/api/account/perfil", { pesoKg: null, apagarCopias: ["peso"], de: { pesoKg: 90 } })).status, 200);
  assert.equal(perfil(env, uidA).weightKg ?? null, null);
  const r = await salvar(env, a.cookie, { weightKg: 90 }, { contaEsperada: uidA });
  assert.deepEqual(r.data.conflitos, conflito(90, null));
  assert.equal(perfil(env, uidA).weightKg ?? null, null);
});
