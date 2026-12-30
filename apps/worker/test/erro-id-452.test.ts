// #452 Erro 500 com id de correlação: o log leva rota + nome do erro + id, a resposta leva o mesmo id ("código ABC123"), e NENHUM
// dos dois leva o corpo do pedido, o e-mail ou a mensagem da exceção. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";
import { REF_RE, idCorrelacao, logarErro } from "../src/erro-log.ts";
import { HttpError } from "../src/http.ts";

const EMAIL = "pessoa.ficticia.452@exemplo.test", NOME = "Fulana-Ficticia-452", MARCADOR = "MARCADOR-452-no-banco";

async function espiar(f: () => Promise<void>): Promise<string[]> {
  const c = console as unknown as Record<string, (...a: unknown[]) => void>, nomes = ["log", "info", "warn", "error", "debug"], orig = nomes.map((k) => c[k]);
  const linhas: string[] = [];
  nomes.forEach((k) => { c[k] = (...a: unknown[]) => { linhas.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); }; });
  try { await f(); } finally { nomes.forEach((k, i) => { c[k] = orig[i]; }); }
  return linhas;
}

test("idCorrelacao: 6 caracteres sem confusão e variado", () => {
  const ids = new Set(Array.from({ length: 200 }, idCorrelacao));
  for (const i of ids) assert.match(i, REF_RE);
  assert.ok(ids.size > 190, "ids não se repetem");
});

test("logarErro: rota sem query nem pedaço longo, só o nome do erro e o id", async () => {
  let ref = "";
  const l = await espiar(async () => { ref = logarErro("api", `/api/conversas/${"a1b2c3d4-".repeat(4)}?email=${EMAIL}`, new Error(`falha com ${EMAIL}`)); });
  assert.equal(l.length, 1);
  assert.equal(l[0], `api /api/conversas/:x Error ref=${ref}`);
  assert.ok(!l[0].includes(EMAIL) && !l[0].includes("falha"), l[0]);
});

test("rota da API que falha: 500 com ref, log com rota + nome + o mesmo ref, sem e-mail nem corpo", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/state", { user: "ana" });
  const prep = env.DB.prepare.bind(env.DB);
  (env.DB as any).prepare = (sql: string) => { if (/INSERT INTO health_exam/.test(sql)) throw new Error(`D1_ERROR: ${MARCADOR} ${EMAIL}`); return prep(sql); };
  let r: any;
  const l = await espiar(async () => { r = await call(env, "POST", "/api/exames", { user: "ana", body: { label: `Sangue de ${NOME}`, text: `Hemoglobina 13,5 g/dL (${EMAIL})` } }); });
  assert.equal(r.status, 500);
  assert.equal(r.data.error, "erro interno");
  assert.equal(r.data.code, "interno");
  assert.match(r.data.ref, REF_RE);
  const linha = l.find((x) => x.startsWith("api "));
  assert.ok(linha, `log do erro: ${l.join(" | ")}`);
  assert.match(linha!, /^api \/api\/exames Error amb=local ref=[A-Z2-9]{6}$/);
  assert.ok(linha!.endsWith(`ref=${r.data.ref}`), "o id do log é o da resposta");
  const tudo = l.join("\n") + r.text;
  for (const proibido of [EMAIL, NOME, MARCADOR, "Hemoglobina", "D1_ERROR"]) assert.ok(!tudo.includes(proibido), `vazou ${proibido}: ${tudo}`);
});

test("auth que falha: 500 com ref e log sem e-mail", async () => {
  const env = makeEnv();
  const prep = env.DB.prepare.bind(env.DB);
  (env.DB as any).prepare = () => { throw new Error(`D1_ERROR: ${MARCADOR} ${EMAIL}`); };
  let r: any;
  const l = await espiar(async () => { r = await call(env, "POST", "/auth/logout", { user: `__Host-ciclo=${"a".repeat(64)}`, body: { email: EMAIL } }); });
  void prep;
  assert.equal(r.status, 500);
  assert.match(r.data.ref, REF_RE);
  assert.ok(l.some((x) => x === `auth /auth/logout Error amb=local ref=${r.data.ref}`), l.join(" | "));
  assert.ok(!(l.join("\n") + r.text).includes(EMAIL));
});

test("erro de pedido (4xx) não vai para o log e não leva ref", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/state", { user: "ana" });
  let r: any;
  const l = await espiar(async () => { r = await call(env, "POST", "/api/exames", { user: "ana", body: { label: "x" } }); });
  assert.ok(r.status >= 400 && r.status < 500, String(r.status));
  assert.equal(r.data.ref, undefined);
  assert.equal(l.filter((x) => x.startsWith("api ")).length, 0);
});

test("falha de autenticação: o log leva rota fixa, nunca o pathname bruto (e-mail, id) nem o corpo", async () => {
  const env = makeEnv();
  (env.DB as any).prepare = () => { throw new Error(`D1_ERROR: ${MARCADOR} ${EMAIL}`); };
  let r: any;
  const l = await espiar(async () => { r = await call(env, "GET", `/api/ana@exemplo.test/${"9".repeat(12)}?x=${EMAIL}`, { user: "ana" }); });
  assert.equal(r.status, 500);
  assert.match(r.data.ref, REF_RE);
  assert.ok(l.some((x) => x === `api /api/(sessão) Error amb=local ref=${r.data.ref}`), l.join(" | "));
  const tudo = l.join("\n") + r.text;
  for (const p of ["ana@exemplo", EMAIL, "999999", MARCADOR]) assert.ok(!tudo.includes(p), `vazou ${p}: ${tudo}`);
});

test("logarErro: segmento com @, dígito ou longo vira :x", async () => {
  const l = await espiar(async () => { logarErro("auth", "/auth/convite/ana@exemplo.test/abc123", new Error("x")); });
  assert.match(l[0], /^auth \/auth\/convite\/:x\/:x Error amb=local ref=/);
});

test("HttpError 5xx leva ref e não leva msg_humana; 4xx leva msg_humana", async () => {
  const c5 = await new HttpError(503, "indisponível").resposta("ABC234").json() as any;
  assert.deepEqual(c5, { error: "indisponível", ref: "ABC234" });
  const c4 = await new HttpError(400, "peso entre 30 e 300 kg").resposta().json() as any;
  assert.equal(c4.msg_humana, true);
  const t = await new HttpError(400, "label obrigatório", undefined, undefined, false).resposta().json() as any;
  assert.equal(t.msg_humana, undefined);
});
