// #270 Espelho no staging: o alimento personalizado (macros e porção em gramas) chega sem nome; a quantidade da porção chega só como
// número + unidade; dois lotes gravando a mesma tabela em contas diferentes (intercalados) não se misturam. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lotesDoEspelho, sanitizarEspelho } from "@ciclo/core";
import { call } from "./fakes.ts";
import { contaPorConvite, envConta, treino, doDono } from "./conta-helpers.ts";
import { CANARIO, PII } from "../../../packages/core/test/espelho-fixture.ts";

const P = "/api/dev/espelho";
const staging = () => envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "p".repeat(32) });
const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account/export", { user: cookie })).data.user.id;
const T0 = Date.parse("2026-09-01T12:00:00Z");

/** Duas contas de treino, as duas com espelho autorizado. */
async function duasContas() {
  const env = staging();
  const d = await treino(env);
  const uidD = await uidDe(env, d.cookie);
  doDono(env, uidD);
  assert.equal((await call(env, "PUT", `/api/account/people/${uidD}/espelho`, { user: d.admin.cookie, body: { autorizado: true } })).status, 200);
  const b = await contaPorConvite(env, d.admin.cookie, "Bia Fictícia");
  const uidB = await uidDe(env, b.cookie);
  doDono(env, uidB);
  assert.equal((await call(env, "PUT", `/api/account/people/${uidB}/espelho`, { user: d.admin.cookie, body: { autorizado: true } })).status, 200);
  doDono(env, uidD); // o espelho vale para uma conta por vez, a do dono: quem age como B troca antes
  return { env, d, b, uidD, uidB };
}

const uuid = (marca: string, i: number) => `${marca}${i.toString(16).padStart(7, "0")}-0000-4000-8000-000000000000`;
/** Export fictício de uma conta: `n` refeições (kcal 1000*marca + i, para saber de quem é cada linha) e alimentos personalizados com carbo próprio. */
function exportDe(marca: "a" | "b", n: number, carbOvo: number, qtd: string) {
  const base = marca === "a" ? 1000 : 2000;
  return {
    formato: "ciclo-export-1",
    food_log: Array.from({ length: n }, (_, i) => ({ id: uuid(marca, i), date: marca === "a" ? "2026-10-05" : "2026-10-06", raw_text: `${CANARIO} ${PII.nome}`, meal: "almoco", kcal: base + i, protein: 10, manual: 0, source: "local",
      items: [{ nome: `Comida do ${PII.nome}`, qtd, g: null, kcal: base + i, prot: 10, fonte: "parser", key: null }], created_at: T0 + i })),
    food_item: [
      { key: "ovo", name: `Ovo do ${PII.nome}`, kcal: 150, protein: 13, carb: carbOvo, fat: 10, units: JSON.stringify([{ nome: `caneca ${CANARIO}`, g: 55 }]), source: "usuario", uses: 3, last_used_at: T0, updated_at: T0 },
      ...(marca === "b" ? [{ key: "arroz", name: "Arroz da Bia", kcal: 130, protein: 2.5, carb: 28, fat: 0.3, units: JSON.stringify([{ nome: "colher", g: 25, pl: "colheres" }]), source: "usuario", uses: 1, last_used_at: null, updated_at: T0 }] : []),
    ],
  };
}

test("food_item e a quantidade da porção chegam ao staging: macros e unidades iguais, nome do catálogo, texto livre fora; a conta B não muda", async () => {
  const { env, d, b, uidD, uidB } = await duasContas();
  const db = env.DB.raw;
  db.prepare("INSERT INTO food_item (user_id, key, name, kcal, protein, carb, fat, units, source, uses, updated_at) VALUES (?, 'ovo', 'Ovo da B', 140, 12, 2, 9, '[{\"nome\":\"ovo\",\"g\":50}]', 'usuario', 0, ?)").run(uidB, T0);
  const antesB = JSON.stringify(db.prepare("SELECT * FROM food_item WHERE user_id = ?").all(uidB));
  const r = await call(env, "POST", P, { user: d.cookie, body: exportDe("a", 2, 1.1, `2 unidades do ${PII.nome}`) });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.linhas.food_item, 1);
  for (const p of [CANARIO, PII.nome, "Fulano"]) assert.ok(!r.text.includes(p), `resposta: ${p}`);
  const fi = db.prepare("SELECT key, name, kcal, protein, carb, fat, units, source, uses FROM food_item WHERE user_id = ?").all(uidD);
  assert.equal(fi.length, 1);
  assert.deepEqual({ ...fi[0], units: JSON.parse(fi[0].units) }, { key: "ovo", name: "Ovo de galinha, cozido", kcal: 150, protein: 13, carb: 1.1, fat: 10, units: [{ nome: "unidade", g: 55 }], source: "usuario", uses: 3 });
  // o app no staging lê os mesmos números (carbo e gordura) pela base pessoal
  const api = await call(env, "GET", "/api/food-items", { user: d.cookie });
  assert.equal(api.status, 200);
  assert.deepEqual(api.data.itens.map((i: any) => [i.key, i.kcal, i.prot, i.carb, i.gord, i.fonte]), [["ovo", 150, 13, 1.1, 10, "usuario"]]);
  // quantidade: só número + unidade; gramas e texto livre fora
  const it = JSON.parse(db.prepare("SELECT items FROM food_log WHERE user_id = ? LIMIT 1").get(uidD).items);
  assert.deepEqual(it.map((i: any) => [i.qtd, i.g]), [["2 unidades", null]]);
  const tudo = JSON.stringify([db.prepare("SELECT * FROM food_log WHERE user_id = ?").all(uidD), fi]);
  for (const p of [CANARIO, PII.nome, "Fulano", "Ovo do"]) assert.ok(!tudo.includes(p), `banco: ${p}`);
  assert.equal(JSON.stringify(db.prepare("SELECT * FROM food_item WHERE user_id = ?").all(uidB)), antesB, "a conta B não mudou");
  // DELETE leva os alimentos da conta junto (e só os dela)
  assert.equal((await call(env, "DELETE", P, { user: d.cookie })).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM food_item WHERE user_id = ?").get(uidD).n, 0);
  assert.equal(JSON.stringify(db.prepare("SELECT * FROM food_item WHERE user_id = ?").all(uidB)), antesB);
  assert.ok(b.cookie);
});

test("o servidor não confia no navegador: food_item com nome digitado ou chave inventada é recusado ou saneado, e nada vaza", async () => {
  const { env, d, uidD } = await duasContas();
  const r = await call(env, "POST", P, { user: d.cookie, body: { ...exportDe("a", 1, 1, "x"), food_item: [{ key: CANARIO, name: "x", kcal: 1, protein: 1, carb: 1, fat: 1, units: "[]", source: "usuario", uses: 0, updated_at: T0 }, ...exportDe("a", 1, 1, "x").food_item] } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.linhas.food_item, 1);
  assert.equal(r.data.descartados.linhas, 1);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM food_item WHERE user_id = ?").get(uidD).n, 1);
});

test("dois lotes gravando a mesma tabela em contas diferentes, intercalados, não se misturam (food_log, food_item, IDs)", async () => {
  const { env, d, b, uidD, uidB } = await duasContas();
  const db = env.DB.raw;
  const sD = sanitizarEspelho(exportDe("a", 160, 11, "3 fatias")), sB = sanitizarEspelho(exportDe("b", 160, 22, "1 colher de sopa"));
  assert.ok(sD.ok && sB.ok);
  if (!sD.ok || !sB.ok) return;
  const lD = lotesDoEspelho(sD.espelho, 25_000), lB = lotesDoEspelho(sB.espelho, 25_000);
  assert.ok(lD.length >= 3 && lB.length >= 3, `${lD.length}/${lB.length}`);
  const url = (n: number, de: number, carga: string | null) => `${P}?lote=${n}&de=${de}${carga ? `&carga=${carga}` : ""}`;
  const cargas: Record<string, string | null> = { d: null, b: null };
  const enviar = async (quem: "d" | "b", n: number) => {
    const lotes = quem === "d" ? lD : lB, cookie = quem === "d" ? d.cookie : b.cookie;
    doDono(env, quem === "d" ? uidD : uidB);
    const r = await call(env, "POST", url(n, lotes.length, cargas[quem]), { user: cookie, body: lotes[n - 1] });
    assert.equal(r.status, 200, `${quem} lote ${n}: ${r.text}`);
    cargas[quem] = r.data.carga ?? null;
    return r;
  };
  // D1, B1, B2, D2, D3, B3 …: a mesma tabela, no meio uma da outra
  const ordem: ["d" | "b", number][] = [];
  for (let n = 1; n <= Math.max(lD.length, lB.length); n++) { if (n <= lB.length) ordem.push(["b", n]); if (n <= lD.length) ordem.push(["d", n]); }
  for (const [q, n] of ordem) await enviar(q, n);
  const linhas = (uid: string) => db.prepare("SELECT id, kcal FROM food_log WHERE user_id = ? ORDER BY kcal").all(uid) as { id: string; kcal: number }[];
  const [ld, lb] = [linhas(uidD), linhas(uidB)];
  assert.equal(ld.length, 160); assert.equal(lb.length, 160);
  assert.ok(ld.every((x) => x.kcal >= 1000 && x.kcal < 1160), "só refeição da conta D na conta D");
  assert.ok(lb.every((x) => x.kcal >= 2000 && x.kcal < 2160), "só refeição da conta B na conta B");
  const idsB = new Set(lb.map((x) => x.id));
  assert.equal(ld.filter((x) => idsB.has(x.id)).length, 0, "nenhum ID repetido entre as contas");
  const datas = (uid: string) => db.prepare("SELECT DISTINCT date FROM food_log WHERE user_id = ?").all(uid).map((x: any) => x.date);
  assert.deepEqual(datas(uidD), ["2026-10-05"]); assert.deepEqual(datas(uidB), ["2026-10-06"]);
  const fi = (uid: string) => db.prepare("SELECT key, carb FROM food_item WHERE user_id = ? ORDER BY key").all(uid).map((x: any) => [x.key, x.carb]);
  assert.deepEqual(fi(uidD), [["ovo", 11]]);
  assert.deepEqual(fi(uidB), [["arroz", 28], ["ovo", 22]]);
  const q = (uid: string) => [...new Set(db.prepare("SELECT items FROM food_log WHERE user_id = ?").all(uid).map((x: any) => JSON.parse(x.items)[0].qtd))];
  assert.deepEqual(q(uidD), ["3 fatias"]); assert.deepEqual(q(uidB), ["1 colher de sopa"]);
  // o token de lote de uma conta não vale na outra: corpo mínimo e válido (nenhuma chave pode colidir) e mesma versão nas duas contas,
  // então só o user_id preso ao token separa. O corpo é de outra tabela (medida): nada nos lotes anteriores pode colidir com ele. O controle prova que o mesmo corpo com o mesmo token entra na conta dona.
  const miudo = sanitizarEspelho({ formato: "ciclo-export-1", measurement: [{ date: "2026-10-07", arm_cm: 35, waist_cm: 80, updated_at: T0 }] });
  assert.ok(miudo.ok);
  if (!miudo.ok) return;
  const corpoMiudo = lotesDoEspelho(miudo.espelho, 1_000_000)[0];
  doDono(env, uidD);
  const d1 = await call(env, "POST", url(1, 2, null), { user: d.cookie, body: lD[0] });
  assert.equal(d1.status, 200);
  const vD = db.prepare("SELECT versao FROM conta_versao WHERE user_id = ?").get(uidD).versao;
  db.prepare("INSERT INTO conta_versao (user_id, versao) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET versao = excluded.versao").run(uidB, vD);
  const antesB = JSON.stringify(db.prepare("SELECT * FROM measurement WHERE user_id = ?").all(uidB));
  doDono(env, uidB);
  const cruzado = await call(env, "POST", url(2, 2, d1.data.carga), { user: b.cookie, body: corpoMiudo });
  assert.equal(cruzado.status, 409, cruzado.text);
  assert.equal(cruzado.data.code, "lote");
  assert.equal(JSON.stringify(db.prepare("SELECT * FROM measurement WHERE user_id = ?").all(uidB)), antesB, "B não recebeu nada");
  doDono(env, uidD);
  const controle = await call(env, "POST", url(2, 2, d1.data.carga), { user: d.cookie, body: corpoMiudo });
  assert.equal(controle.status, 200, controle.text);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM measurement WHERE user_id = ? AND date = '2026-10-07'").get(uidD).n, 1, "o controle entrou na conta dona");
});
