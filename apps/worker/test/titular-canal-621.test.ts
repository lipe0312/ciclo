// #621 Pedido do titular aberto pela administração, em nome da pessoa (docs/18 §3.4 e §6.3): quem pode, a prova, o prazo, a pessoa que
// vê e desfaz, o bloqueio que acaba sozinho e os ataques (e-mail falso, pedido repetido). Contas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOQUEIO_MS, CARENCIA_MS, CODIGO_BLOQUEIO, CODIGO_CARENCIA, ESPERA_CANAL_MS, PROVAS_CANAL, ROTAS_LIVRES_BLOQUEIO, livreEmBloqueio, soDia } from "@ciclo/core";
import { routeSignatures } from "../src/api.ts";
import { closeStaleSessions } from "../src/db.ts";
import { rodarTitular } from "../src/titular-executor.ts";
import { GOOGLE_CLIENT_FICTICIO, call, googleFalso, mcp } from "./fakes.ts";
import { contaPorConvite, cookieDe, dono, entrar, envConta, ip } from "./conta-helpers.ts";

const H = 3600_000, DIA = 24 * H;
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const todos = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).all(...a).map((r: any) => ({ ...r }));
const um = (env: any, sql: string, ...a: unknown[]) => todos(env, sql, ...a)[0];
const run = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).run(...a);
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account")).data.account.id as string;
const diaSP = (ms: number) => new Date(ms - 3 * H).toISOString().slice(0, 10);
const hoje = () => diaSP(Date.now());
const exclusao = (o: Record<string, unknown> = {}) => ({ tipo: "eliminar_conta", prova: "segundo_canal", recebidoEm: hoje(), ...o });
const bloqueio = (o: Record<string, unknown> = {}) => ({ tipo: "bloquear_conta", prova: "procuracao", ...o });
const EST = "/api/state?date=2026-12-22", P = "/api/titular/pedidos", LIBERAR = "/api/titular/bloqueio/liberar";
const recusado = (r: any, status: number, code?: string) => assert.deepEqual([r.status, r.data?.code], [status, code], r.text);

async function cenario(extra: Record<string, unknown> = {}) {
  const env = envConta(extra), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const uid = await uidDe(env, ana.cookie), uidBia = await uidDe(env, bia.cookie);
  // as contas já existiam quando o e-mail chegou; o e-mail digitado é o do cadastro, salvo no teste que o troca
  env.DB.raw.prepare("UPDATE user SET created_at = ? WHERE role = 'user'").run(Date.now() - 60 * DIA);
  const comEmail = (body: any, alvo: string) => ({ email: um(env, "SELECT email FROM user WHERE id = ?", alvo)?.email ?? "ninguem@exemplo.test", ...body });
  const abrir = (body: unknown, alvo = uid) => as(env, d.cookie, "POST", `/api/account/people/${alvo}/pedido`, comEmail(body, alvo));
  const cancelar = (body: unknown, alvo = uid) => as(env, d.cookie, "POST", `/api/account/people/${alvo}/pedido/desfazer`, comEmail(body, alvo));
  const opcoes = async (alvo = uid, body: object = {}) => as(env, d.cookie, "POST", `/api/account/people/${alvo}/pedido/conferir`, comEmail(body, alvo));
  const responder = (assunto = "exclusao", alvo = uid) => as(env, d.cookie, "POST", `/api/account/people/${alvo}/pedido/respondido`, { assunto });
  const pessoa = async (id = uid) => (await as(env, d.cookie, "GET", "/api/account/people")).data.people.find((p: any) => p.id === id);
  return { env, d, ana, bia, uid, uidBia, abrir, cancelar, opcoes, responder, pessoa, uidDona: await uidDe(env, d.cookie) };
}
const registros = (env: any) => todos(env, "SELECT acao, alvo, prova FROM admin_log WHERE acao LIKE 'canal%' ORDER BY id");
const assuntos = (env: any) => todos(env, "SELECT acao, pedido FROM admin_log WHERE acao LIKE 'canal%' ORDER BY id").map((x: any) => `${x.acao}:${x.pedido}`);
const nadaMudou = (c: any) => {
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM pedido_titular").n, 0);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE bloqueado_ate IS NOT NULL").n, 0);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", c.uid).n, 1, "a sessão da pessoa segue de pé");
  assert.deepEqual(registros(c.env), []);
};

test("quem não é a administração recebe 403 ao abrir e ao desfazer, inclusive para a própria conta; sem sessão, 401", async () => {
  const c = await cenario();
  for (const alvo of [c.uidBia, c.uid]) for (const body of [exclusao(), bloqueio()]) {
    assert.equal((await as(c.env, c.ana.cookie, "POST", `/api/account/people/${alvo}/pedido`, body)).status, 403);
    assert.equal((await as(c.env, c.ana.cookie, "POST", `/api/account/people/${alvo}/pedido/desfazer`, { tipo: body.tipo, prova: body.prova })).status, 403);
  }
  assert.equal((await as(c.env, c.ana.cookie, "POST", `/api/account/people/${c.uid}/pedido/conferir`, { email: "ana@exemplo.test" })).status, 403);
  assert.equal((await as(c.env, c.ana.cookie, "POST", `/api/account/people/${c.uid}/pedido/respondido`, { assunto: "exclusao" })).status, 403);
  assert.equal((await call(c.env, "POST", `/api/account/people/${c.uid}/pedido`, { body: exclusao(), headers: ip() })).status, 401);
  nadaMudou(c);
});

test("a administração precisa da passkey dos últimos 5 min: Google, código de recuperação ou passkey antiga não abrem nem desfazem", async () => {
  const c = await cenario();
  for (const [via, ha] of [["google", 0], ["recuperacao", 0], ["passkey", 6 * 60_000]] as const) {
    run(c.env, "UPDATE sessions SET reauth_via = ?, reauth_at = ? WHERE user_id = ?", via, Date.now() - ha, c.uidDona);
    recusado(await c.abrir(exclusao()), 403, "reauth");
    recusado(await c.abrir(bloqueio()), 403, "reauth");
    recusado(await c.cancelar({ tipo: "eliminar_conta", prova: "procuracao" }), 403, "reauth");
    recusado(await c.opcoes(), 403, "reauth");
    recusado(await as(c.env, c.d.cookie, "POST", `/api/account/people/${c.uid}/pedido/respondido`, { assunto: "exclusao" }), 403, "reauth");
  }
  nadaMudou(c);
});

test("sem prova forte, com data futura, com texto ou por categoria: 400 e nada muda", async () => {
  const c = await cenario();
  for (const b of [exclusao({ prova: undefined }), exclusao({ prova: "email" }), exclusao({ prova: "" }), bloqueio({ prova: null }), exclusao({ recebidoEm: diaSP(Date.now() + DIA) }),
    exclusao({ recebidoEm: "2099-01-01" }), exclusao({ recebidoEm: undefined }), exclusao({ obs: "texto" }), exclusao({ documento: "123" }), exclusao({ tipo: "eliminar_categoria", categoria: "comida" }), bloqueio({ recebidoEm: hoje() }), {}])
    assert.equal((await c.abrir(b)).status, 400, JSON.stringify(b));
  assert.equal((await c.cancelar({ tipo: "eliminar_conta" })).status, 400);
  nadaMudou(c);
});

test("só conta de treino que existe: a administração, a inexistente e a apagada dão 404", async () => {
  const c = await cenario();
  for (const alvo of [c.uidDona, "nao-existe"]) assert.equal((await c.opcoes(alvo)).status, 404);
  for (const alvo of [c.uidDona, "nao-existe"]) for (const b of [exclusao(), bloqueio()]) assert.equal((await c.abrir(b, alvo)).status, 404);
  run(c.env, "UPDATE user SET deleted_at = 1 WHERE id = ?", c.uid);
  assert.equal((await c.abrir(exclusao())).status, 404);
  assert.deepEqual(registros(c.env), []);
});

test("exclusão: 7 dias do recebimento, registro com o tipo da prova, sessões caem, e a pessoa entra, vê e desfaz", async () => {
  const c = await cenario();
  const antes = Date.now(), r = await c.abrir(exclusao({ recebidoEm: diaSP(antes - 2 * DIA) }));
  assert.equal(r.status, 201, r.text);
  const p = um(c.env, "SELECT * FROM pedido_titular");
  assert.deepEqual([p.user_id, p.tipo, p.estado, p.origem, p.prova, p.codigo], [c.uid, "eliminar_conta", "em_carencia", "canal", "segundo_canal", r.data.codigo]);
  assert.equal((await c.responder()).status, 200);
  assert.equal(p.recebido_em, soDia(antes - 2 * DIA), "só o dia, sem hora");
  assert.equal(p.executar_em, p.recebido_em + DIA + CARENCIA_MS);
  assert.equal(r.data.naoAntes, p.executar_em);
  assert.deepEqual(registros(c.env), [{ acao: "canal_exclusao", alvo: c.uid, prova: "segundo_canal" }, { acao: "canal_respondido", alvo: c.uid, prova: null }]);
  assert.equal((await as(c.env, c.ana.cookie, "GET", EST)).status, 401, "as sessões caíram");
  assert.equal((await as(c.env, c.bia.cookie, "GET", EST)).status, 200, "a outra conta não muda");
  assert.equal((await c.pessoa()).canalExclusaoEm, p.executar_em);

  const s = await entrar(c.env, c.ana.auth);
  recusado(await as(c.env, s.cookie, "GET", EST), 423, CODIGO_CARENCIA);
  const visto = (await as(c.env, s.cookie, "GET", P)).data;
  assert.deepEqual([visto.desfazerCom, visto.pedidos.length, visto.pedidos[0].origem, visto.pedidos[0].recebidoEm, visto.pedidos[0].executarEm], ["agora", 1, "canal", p.recebido_em, p.executar_em]);
  assert.equal(visto.pedidos[0].prova, undefined);
  assert.equal((await as(c.env, s.cookie, "GET", "/api/account/export")).status, 200);
  assert.equal((await as(c.env, s.cookie, "POST", `${P}/${p.id}/desfazer`, {})).status, 200);
  assert.deepEqual((await as(c.env, s.cookie, "GET", "/api/account/export")).data.pedidos_pelo_contato.map((x: any) => [x.acao, x.prova]), [["canal_exclusao", "segundo_canal"], ["canal_respondido", null], ["canal_desfeito", null]]);
  assert.equal((await as(c.env, s.cookie, "GET", EST)).status, 200);
  assert.deepEqual(registros(c.env).at(-1), { acao: "canal_desfeito", alvo: c.uid, prova: null });
  assert.equal((await as(c.env, s.cookie, "POST", `${P}/${p.id}/desfazer`, {})).status, 200, "toque repetido");
  assert.equal(registros(c.env).length, 3, "o toque repetido não registra de novo");
});

test("as 48 h contam de quando a administração marca que respondeu: antes disso não há data e a rotina não apaga", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "1" });
  const antes = Date.now(), r = await c.abrir(exclusao({ recebidoEm: diaSP(antes - 15 * DIA) }));
  assert.equal(r.status, 201, r.text);
  assert.ok(r.data.naoAntes >= antes + 48 * H && r.data.naoAntes <= Date.now() + 48 * H);
  const vivo = () => um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uid).n;
  await rodarTitular(c.env, antes + 40 * DIA);
  assert.deepEqual([vivo(), um(c.env, "SELECT estado AS e FROM pedido_titular").e], [1, "em_carencia"], "sem resposta, nem 40 dias depois");

  // a pessoa entra: sem data em lugar nenhum
  const s = await entrar(c.env, c.ana.auth), p = (await as(c.env, s.cookie, "GET", P)).data.pedidos[0];
  assert.deepEqual([p.executarEm, p.semData, p.estado], [null, true, "em_carencia"]);
  const barrada = await as(c.env, s.cookie, "GET", EST);
  recusado(barrada, 423, CODIGO_CARENCIA); assert.equal(barrada.data.executarEm, null); assert.match(barrada.data.error, /ainda sem data/); assert.doesNotMatch(barrada.data.error, /\d/);
  assert.equal((await as(c.env, s.cookie, "GET", "/api/account")).data.carenciaSemData, true);

  // o dono só respondeu depois de a data mais cedo ter passado: o prazo é inteiro a partir dali, e ele viu o atraso
  run(c.env, "UPDATE pedido_titular SET executar_em = ?", antes - DIA);
  const pessoas = (await as(c.env, c.d.cookie, "GET", "/api/account/people")).data;
  assert.equal(pessoas.pedidosAtrasados, 1);
  assert.ok(pessoas.people.find((x: any) => x.id === c.uid).responder[0].ate >= Date.now() + 48 * H - 5000, "a resposta pronta não cita data que já passou");
  const marcou = Date.now();
  assert.equal((await c.responder()).status, 200);
  const depois = um(c.env, "SELECT respondido_em AS r, executar_em AS t FROM pedido_titular");
  assert.ok(depois.r >= marcou && depois.t === depois.r + 48 * H);
  assert.equal((await c.responder()).status, 200);
  assert.deepEqual(um(c.env, "SELECT respondido_em AS r, executar_em AS t FROM pedido_titular"), depois, "marcar de novo não muda");
  assert.equal((await as(c.env, s.cookie, "GET", P)).data.pedidos[0].executarEm, depois.t);
  run(c.env, "UPDATE pedido_titular SET executar_em = ?", antes); // mesmo com a data errada no banco
  await rodarTitular(c.env, depois.t - 1);
  assert.equal(vivo(), 1);
  await rodarTitular(c.env, depois.t);
  assert.equal(vivo(), 0);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM admin_log WHERE alvo = ?", c.uid).n, 0, "o registro perde o alvo quando a conta some");
  assert.equal(registros(c.env)[0].prova, "segundo_canal");
});

test("resposta marcada cedo não encurta a data; e o registro que não aponta para conta nenhuma sai em 90 dias", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "1" }), r = await c.abrir(exclusao());
  await c.responder();
  assert.equal(um(c.env, "SELECT executar_em AS t FROM pedido_titular").t, r.data.naoAntes, "7 dias, e não 48 h");
  await c.abrir(bloqueio(), c.uidBia);
  await rodarTitular(c.env, r.data.naoAntes);
  assert.deepEqual(registros(c.env).map((x: any) => x.alvo), [null, null, c.uidBia]);
  await rodarTitular(c.env, Date.now() + 89 * DIA);
  assert.equal(registros(c.env).length, 3);
  const outros = um(c.env, "SELECT COUNT(*) AS n FROM admin_log WHERE pedido IS NULL").n;
  await rodarTitular(c.env, Date.now() + 90 * DIA);
  assert.deepEqual(registros(c.env).map((x: any) => x.alvo), [c.uidBia], "o da conta que existe fica com ela");
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM admin_log WHERE pedido IS NULL").n, outros);
});

test("repetir o pedido não muda a data, nem o do contato nem o que a pessoa fez no app; o não confirmado dá lugar", async () => {
  const c = await cenario();
  await as(c.env, c.ana.cookie, "POST", P, { tipo: "eliminar_conta" }); // abriu a tela e não confirmou
  const r = await c.abrir(exclusao());
  assert.equal(r.status, 201, r.text);
  assert.deepEqual(todos(c.env, "SELECT estado, user_id FROM pedido_titular ORDER BY estado"), [{ estado: "em_carencia", user_id: c.uid }, { estado: "expirado", user_id: null }]);
  recusado(await c.abrir(exclusao({ recebidoEm: diaSP(Date.now() - 10 * DIA) })), 409, "pedido_em_andamento");
  recusado(await c.abrir(bloqueio()), 409, "pedido_em_andamento");
  assert.equal(um(c.env, "SELECT executar_em AS t FROM pedido_titular WHERE estado = 'em_carencia'").t, r.data.naoAntes);

  const id = (await as(c.env, c.bia.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  const doApp = (await as(c.env, c.bia.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).data.pedido.executarEm;
  recusado(await c.abrir(exclusao({ recebidoEm: diaSP(Date.now() - 10 * DIA) }), c.uidBia), 409, "pedido_em_andamento");
  assert.equal(um(c.env, "SELECT executar_em AS t FROM pedido_titular WHERE id = ?", id).t, doApp);
  assert.equal((await c.pessoa(c.uidBia)).canalExclusaoEm, undefined, "o pedido feito no app não aparece com nome");
});

test("só entra a conta certa: e-mail trocado, vazio ou de outra pessoa é recusado, sem dizer o certo e sem deixar rastro", async () => {
  const c = await cenario(), log: string[] = [], antigos = [console.error, console.log, console.warn] as const;
  const certo = um(c.env, "SELECT email FROM user WHERE id = ?", c.uid).email as string, outro = um(c.env, "SELECT email FROM user WHERE id = ?", c.uidBia).email as string;
  console.error = console.log = console.warn = (...a: unknown[]) => { log.push(a.join(" ")); };
  try {
    for (const email of [outro, "errado@exemplo.test"]) for (const r of [await c.abrir(exclusao({ email })), await c.abrir(bloqueio({ email })), await c.cancelar({ tipo: "eliminar_conta", prova: "procuracao", email }), await c.opcoes(c.uid, { email })]) {
      recusado(r, 400, "email_nao_confere");
      for (const x of [certo, outro, "errado@"]) assert.ok(!r.text.includes(x), r.text);
    }
    for (const email of [undefined, "", "ana"]) assert.equal((await c.abrir(exclusao({ email }))).status, 400);
    assert.deepEqual(log, []);
  } finally { [console.error, console.log, console.warn] = antigos; }
  nadaMudou(c);
  assert.equal((await c.abrir(exclusao({ email: `  ${certo.toUpperCase()} ` }))).status, 201, "maiúsculas e espaços não atrapalham");
  for (const t of ["pedido_titular", "admin_log"]) assert.ok(!JSON.stringify(todos(c.env, `SELECT * FROM ${t}`)).includes(certo), `${t} não guarda o e-mail`);
  assert.ok(!(await as(c.env, c.d.cookie, "GET", "/api/account/people")).text.includes(certo), "nem a lista mostra");
});

test("o dia do recebimento não pode ser de antes de a conta existir nem ter mais de 15 dias", async () => {
  const c = await cenario();
  run(c.env, "UPDATE user SET created_at = ? WHERE id = ?", Date.now() - 3 * DIA, c.uid);
  for (const [d, m] of [[4, /anterior à criação/], [16, /mais de 15 dias/]] as const) {
    const r = await c.abrir(exclusao({ recebidoEm: diaSP(Date.now() - d * DIA) }));
    assert.equal(r.status, 400); assert.match(r.data.error, m);
  }
  nadaMudou(c);
  assert.equal((await c.abrir(exclusao({ recebidoEm: diaSP(Date.now() - 3 * DIA) }))).status, 201);
});

test("depois que a pessoa desfaz, a exclusão espera 30 dias com qualquer prova; o bloqueio não é afetado", async () => {
  const c = await cenario();
  await c.abrir(exclusao());
  const s = await entrar(c.env, c.ana.auth), id = um(c.env, "SELECT id FROM pedido_titular").id;
  assert.equal((await as(c.env, s.cookie, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  for (const prova of PROVAS_CANAL) {
    const nao = await c.abrir(exclusao({ prova }));
    recusado(nao, 409, "canal_em_espera"); assert.match(nao.data.error, /Resetar acesso/, "aponta o caminho de novo acesso");
  }
  // sem a leitura de antes, a condição da escrita segura sozinha
  const real = c.env.DB.prepare.bind(c.env.DB);
  c.env.DB.prepare = (q: string) => real(q.startsWith("SELECT email, created_at") ? q.replace(/\(SELECT MAX\(created_at\)[^)]*\)\)/g, "NULL") : q);
  recusado(await c.abrir(exclusao({ prova: "procuracao" })), 409, "tente_de_novo");
  c.env.DB.prepare = real;
  assert.equal((await as(c.env, s.cookie, "GET", EST)).status, 200, "segue entrando");
  assert.equal((await as(c.env, s.cookie, "POST", P, { tipo: "eliminar_conta" })).status, 201, "o app segue aberto para ela");
  assert.equal((await c.abrir(bloqueio({ prova: "segundo_canal" }))).status, 201, "a espera da exclusão não prende o bloqueio");
  assert.deepEqual(assuntos(c.env), ["canal_exclusao:exclusao", "canal_desfeito:exclusao", "canal_bloqueio:bloqueio"]);
  run(c.env, "UPDATE admin_log SET created_at = ? WHERE acao = 'canal_desfeito'", Date.now() - ESPERA_CANAL_MS - 1000);
  assert.equal((await c.abrir(exclusao())).status, 201, "passados os 30 dias, vale de novo");
});

test("o que a administração desfaz não gera espera, nem se a rotina terminar por ela; o da pessoa que parou no meio gera", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "1" });
  await c.abrir(bloqueio());
  assert.equal((await c.cancelar({ tipo: "bloquear_conta", prova: "procuracao" })).status, 200);
  assert.equal((await c.abrir(bloqueio())).status, 201, "um engano da administração não prende o representante");
  assert.equal((await c.abrir(exclusao({ prova: "representante_legal" }))).status, 201);
  assert.equal((await c.cancelar({ tipo: "eliminar_conta", prova: "representante_legal" })).status, 200);
  const deNovo = await c.abrir(exclusao({ prova: "representante_legal" }));
  assert.equal(deNovo.status, 201, deNovo.text);

  // o diário foi gravado e o Worker parou antes de escrever no banco
  const parar = async (f: () => Promise<any>) => {
    const real = c.env.DB.batch.bind(c.env.DB), erros = console.error;
    c.env.DB.batch = async () => { c.env.DB.batch = real; throw new Error("parou"); };
    console.error = () => {};
    try { assert.equal((await f()).status, 500); } finally { console.error = erros; }
    assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM pedido_titular WHERE estado = 'em_carencia'").n, 1);
    await rodarTitular(c.env, Date.now());
    assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM pedido_titular WHERE estado = 'em_carencia' OR user_id IS NOT NULL").n, 0);
  };
  await parar(() => c.cancelar({ tipo: "eliminar_conta", prova: "representante_legal" }));
  assert.deepEqual(registros(c.env).at(-1), { acao: "canal_cancelado", alvo: c.uid, prova: null });
  assert.equal((await c.abrir(exclusao())).status, 201);

  const executa = um(c.env, "SELECT executar_em AS t FROM pedido_titular WHERE estado = 'em_carencia'").t;
  const s = await entrar(c.env, c.ana.auth), id = um(c.env, "SELECT id FROM pedido_titular WHERE estado = 'em_carencia'").id;
  await parar(() => as(c.env, s.cookie, "POST", `${P}/${id}/desfazer`, {}));
  assert.deepEqual(registros(c.env).at(-1), { acao: "canal_encerrado", alvo: c.uid, prova: null });
  await rodarTitular(c.env, Date.now());
  assert.equal(registros(c.env).filter((x: any) => x.acao === "canal_encerrado").length, 1, "uma vez só");
  recusado(await c.abrir(exclusao()), 409, "canal_em_espera");
  assert.equal(um(c.env, "SELECT exclusao_nao_antes AS t FROM user WHERE id = ?", c.uid).t, executa);
});

test("conta sem e-mail no cadastro: pelo contato não dá para conferir, e a recusa aponta Resetar acesso", async () => {
  const c = await cenario();
  run(c.env, "UPDATE user SET email = 'p-ficticio@passkey.invalid' WHERE id = ?", c.uid);
  for (const r of [await c.opcoes(), await c.opcoes(c.uid, { email: "ana@exemplo.test" }), await c.abrir(exclusao()), await c.abrir(bloqueio()), await c.cancelar({ tipo: "eliminar_conta", prova: "procuracao" })]) {
    recusado(r, 400, "sem_email"); assert.match(r.data.error, /Resetar acesso/); assert.ok(r.data.error.length <= 200); assert.ok(!r.text.includes("passkey.invalid"));
  }
  nadaMudou(c);
});

test("a administração não encurta o prazo: desfazer o pedido do app e abrir outro pelo contato mantém a data", async () => {
  const c = await cenario(), id = (await as(c.env, c.ana.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  const doApp = (await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).data.pedido.executarEm;
  assert.equal((await c.cancelar({ tipo: "eliminar_conta", prova: "procuracao" })).status, 200);
  assert.equal((await c.opcoes()).data.naoAntes, doApp);
  const r = await c.abrir(exclusao({ recebidoEm: diaSP(Date.now() - 14 * DIA) }));
  assert.deepEqual([r.status, r.data.naoAntes], [201, doApp], r.text);
  assert.equal(um(c.env, "SELECT executar_em AS t FROM pedido_titular WHERE estado = 'em_carencia'").t, doApp);
  await rodarTitular(c.env, doApp - 1);
  assert.equal(um(c.env, "SELECT exclusao_nao_antes AS t FROM user WHERE id = ?", c.uid).t, doApp);
  run(c.env, "UPDATE pedido_titular SET estado = 'cancelado', user_id = NULL");
  await rodarTitular(c.env, doApp);
  assert.equal(um(c.env, "SELECT exclusao_nao_antes AS t FROM user WHERE id = ?", c.uid).t, null, "passou: a data sai da conta");
});

test("revisão por idade: a administração não apaga antes das 48 h de um pedido do contato em aberto", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "1" });
  run(c.env, "UPDATE user SET em_revisao = 1 WHERE id = ?", c.uid);
  run(c.env, "INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES (?, 'revisao_aberta', ?, ?)", c.uidDona, c.uid, Date.now() - 20 * DIA);
  assert.equal((await c.abrir(exclusao())).status, 201);
  const apagar = () => as(c.env, c.d.cookie, "DELETE", `/api/account/people/${c.uid}/revisao`, { confirm: "APAGAR", semCopiaPendente: true });
  const r = await apagar();
  recusado(r, 409, "canal_48h"); assert.match(r.data.error, /sem resposta.*Já respondi/); assert.ok(r.data.error.length <= 200);
  await c.responder();
  const r2 = await apagar();
  recusado(r2, 409, "canal_48h"); assert.match(r2.data.error, /a partir de \d\d\/\d\d às/);
  // o pedido chega entre a leitura e o lote: a condição do UPDATE segura
  const real = c.env.DB.prepare.bind(c.env.DB);
  c.env.DB.prepare = (q: string) => (q.startsWith("SELECT pc.respondido_em") ? { bind: () => ({ first: async () => null }) } as any : real(q));
  assert.equal((await apagar()).status, 404);
  c.env.DB.prepare = real;
  assert.equal(um(c.env, "SELECT deleted_at AS d FROM user WHERE id = ?", c.uid).d, null);
  run(c.env, "UPDATE pedido_titular SET respondido_em = respondido_em - ?", 48 * H + 1000);
  assert.equal((await apagar()).status, 200);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uid).n, 0);
});

test("ao escolher a conta, a administração já vê o que impede cada pedido", async () => {
  const c = await cenario(), codigos = async (alvo?: string) => Object.fromEntries(Object.entries((await c.opcoes(alvo)).data.impede).map(([k, v]: any) => [k, v.code]));
  assert.deepEqual(await codigos(), { renovar_bloqueio: "sem_bloqueio" });
  await c.abrir(bloqueio());
  assert.deepEqual(await codigos(), { bloquear_conta: "ja_bloqueada" });
  assert.equal((await c.cancelar({ tipo: "bloquear_conta", prova: "procuracao" })).status, 200);
  const o = (await c.opcoes()).data;
  assert.deepEqual([o.impede.bloquear_conta, o.impede.eliminar_conta], [undefined, undefined], "o que a administração desfez não prende");
  const id = (await as(c.env, c.bia.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  const doApp = (await as(c.env, c.bia.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).data.pedido.executarEm;
  assert.deepEqual(await codigos(c.uidBia), { eliminar_conta: "pedido_em_andamento", bloquear_conta: "pedido_em_andamento", renovar_bloqueio: "pedido_em_andamento" });
  assert.equal((await c.opcoes(c.uidBia)).data.exclusaoEm, doApp);
  assert.equal((await c.opcoes(c.uidDona)).status, 404);
});

test("falta responder: o pedido fica pendente, com o código, até a administração marcar; desfeito não pede resposta", async () => {
  const c = await cenario(), { responder } = c;
  const r = await c.abrir(exclusao({ prova: "representante_legal" }));
  assert.deepEqual((await c.pessoa()).responder, [{ assunto: "exclusao", prova: "representante_legal", ate: r.data.naoAntes, codigo: r.data.codigo, recebidoEm: um(c.env, "SELECT recebido_em AS t FROM pedido_titular").t }]);
  assert.equal((await c.pessoa(c.uidBia)).responder, undefined);
  assert.equal((await responder("bloqueio")).status, 200);
  assert.equal((await c.pessoa()).responder.length, 1, "marcar o outro assunto não vale");
  for (let i = 0; i < 2; i++) assert.equal((await responder("exclusao")).status, 200);
  assert.equal((await c.pessoa()).responder, undefined);
  assert.deepEqual(assuntos(c.env), ["canal_exclusao:exclusao", "canal_respondido:exclusao"], "uma vez só");
  assert.equal((await responder("x")).status, 400);

  const b = await c.abrir(bloqueio(), c.uidBia);
  assert.deepEqual((await c.pessoa(c.uidBia)).responder, [{ assunto: "bloqueio", prova: "procuracao", ate: b.data.bloqueadoAte }]);
  await responder("bloqueio", c.uidBia);
  await c.abrir(bloqueio({ tipo: "renovar_bloqueio" }), c.uidBia);
  assert.equal((await c.pessoa(c.uidBia)).responder[0].ate, b.data.bloqueadoAte + BLOQUEIO_MS, "a renovação tem data nova: avisa de novo");
  await c.cancelar({ tipo: "bloquear_conta", prova: "procuracao" }, c.uidBia);
  assert.equal((await c.pessoa(c.uidBia)).responder, undefined);
});

test("entrar de novo com o Google desfaz e libera o que veio pelo contato, com ou sem passkey, nunca o que a pessoa confirmou no app", async () => {
  const c = await cenario();
  await c.abrir(exclusao());
  let s = await entrar(c.env, c.ana.auth);
  const id = um(c.env, "SELECT id FROM pedido_titular").id, com = async () => { const d = (await as(c.env, s.cookie, "GET", P)).data; return [d.desfazerCom, d.comGoogle]; };
  /** A sessão que nasceu da volta do Google há `ha` ms, sem dizer quando a pessoa se autenticou. */
  const google = (ha: number, uid = c.uid) => run(c.env, "UPDATE sessions SET via = 'google', reauth_via = NULL, reauth_at = NULL, created_at = ? WHERE user_id = ?", Date.now() - ha, uid);
  google(6 * 60_000);
  assert.deepEqual(await com(), ["passkey", undefined], "sem o Google ligado, só a passkey");
  run(c.env, "INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'sub-ficticio', 'ana@exemplo.test', 1)", c.uid);
  assert.deepEqual(await com(), ["passkey", true], "tem as duas saídas");
  recusado(await as(c.env, s.cookie, "POST", `${P}/${id}/desfazer`, {}), 403, "reauth");
  run(c.env, "DELETE FROM passkeys WHERE user_id = ?", c.uid);
  assert.deepEqual(await com(), ["google", undefined], "precisa entrar de novo");
  recusado(await as(c.env, s.cookie, "POST", `${P}/${id}/desfazer`, {}), 403, "reauth");
  google(0);
  assert.deepEqual(await com(), ["agora_google", undefined]);
  assert.equal((await as(c.env, s.cookie, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  assert.equal((await as(c.env, s.cookie, "POST", `${P}/${id}/desfazer`, {})).status, 200, "toque repetido");
  assert.equal((await as(c.env, s.cookie, "GET", EST)).status, 200);
  assert.deepEqual(registros(c.env).at(-1), { acao: "canal_desfeito", alvo: c.uid, prova: null });

  // o pedido que a própria pessoa confirmou no app
  const doApp = (await as(c.env, c.bia.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  await as(c.env, c.bia.cookie, "POST", `${P}/${doApp}/confirmar`, { palavra: "apagar" });
  s = await entrar(c.env, c.bia.auth);
  run(c.env, "INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'sub-ficticio-2', 'bia@exemplo.test', 1)", c.uidBia);
  google(0, c.uidBia);
  assert.deepEqual(await com(), ["passkey", undefined], "no pedido do app, o Google não entra");
  recusado(await as(c.env, s.cookie, "POST", `${P}/${doApp}/desfazer`, {}), 403, "reauth");
  run(c.env, "DELETE FROM passkeys WHERE user_id = ?", c.uidBia);
  assert.deepEqual(await com(), ["canal", undefined]);
  recusado(await as(c.env, s.cookie, "POST", `${P}/${doApp}/desfazer`, {}), 403, "reauth");
  assert.equal((await c.cancelar({ tipo: "eliminar_conta", prova: "segundo_canal" }, c.uidBia)).status, 200, "aí o caminho é o contato");
  assert.equal((await as(c.env, s.cookie, "GET", EST)).status, 200);
  recusado(await c.cancelar({ tipo: "eliminar_conta", prova: "segundo_canal" }, c.uidBia), 409, "nada_a_desfazer");
});

test("a volta do Google sem `auth_time` basta para desfazer o que veio do contato (com passkey na conta) e para mais nada", async () => {
  const c = await cenario({ GOOGLE_CLIENT_ID: GOOGLE_CLIENT_FICTICIO, GOOGLE_CLIENT_SECRET: "segredo-ficticio" }), g = googleFalso();
  try {
    run(c.env, "INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'sub-ficticio', 'ana@exemplo.test', 1)", c.uid);
    /** A rota de ida e a de volta, com um id_token que não diz quando a pessoa se autenticou. */
    const voltar = async () => {
      const ida = await call(c.env, "GET", "/auth/google/inicio?intencao=entrar", { headers: ip() }), q = new URL(ida.headers.get("location")!).searchParams, S = Math.floor(Date.now() / 1000);
      const code = g.codigo({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_FICTICIO, azp: GOOGLE_CLIENT_FICTICIO, sub: "sub-ficticio", email: "ana@exemplo.test", email_verified: true, iat: S, exp: S + 3600, nonce: q.get("nonce") }, q.get("code_challenge")!);
      const volta = await call(c.env, "GET", `/auth/google/callback?code=${encodeURIComponent(code)}&state=${q.get("state")}`, { headers: { ...ip(), Cookie: cookieDe(ida) } });
      const cookie = volta.headers.getSetCookie().map((x) => x.split(";")[0]!).find((x) => /^__Host-ciclo=[0-9a-f]{64}$/.test(x));
      assert.ok(cookie, volta.headers.get("location") ?? volta.text);
      return cookie;
    };
    await c.abrir(exclusao());
    let s = await voltar();
    assert.equal(um(c.env, "SELECT reauth_at AS r FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1", c.uid).r, null, "a sessão não conta como confirmação recente");
    const lista = (await as(c.env, s, "GET", P)).data;
    assert.equal(lista.desfazerCom, "agora_google");
    assert.equal((await as(c.env, s, "POST", `${P}/${lista.pedidos[0].id}/desfazer`, {})).status, 200);
    recusado(await as(c.env, s, "POST", "/api/account/tokens", {}), 403, "reauth");
    await c.abrir(bloqueio());
    s = await voltar();
    assert.equal((await as(c.env, s, "POST", LIBERAR, {})).status, 200);
    assert.equal((await as(c.env, s, "GET", EST)).status, 200);
  } finally { g.restaurar(); }
});

test("só o Google libera o bloqueio, entrando de novo; e a resposta de quem desfaz diz o que ainda para a conta", async () => {
  const c = await cenario();
  await c.abrir(bloqueio());
  const s = await entrar(c.env, c.ana.auth);
  run(c.env, "DELETE FROM passkeys WHERE user_id = ?", c.uid);
  run(c.env, "UPDATE sessions SET via = 'google', reauth_via = NULL, reauth_at = NULL, created_at = ? WHERE user_id = ?", Date.now() - 6 * 60_000, c.uid);
  recusado(await as(c.env, s.cookie, "POST", LIBERAR, {}), 403, "reauth");
  run(c.env, "UPDATE sessions SET created_at = ? WHERE user_id = ?", Date.now(), c.uid);
  assert.equal((await as(c.env, s.cookie, "POST", LIBERAR, {})).status, 200);
  assert.equal((await as(c.env, s.cookie, "GET", EST)).status, 200);
  recusado(await c.abrir(bloqueio({ prova: "segundo_canal" })), 409, "canal_em_espera");
  run(c.env, "UPDATE admin_log SET created_at = 1"); run(c.env, "UPDATE user SET bloqueado_ate = NULL WHERE id = ?", c.uid);
  assert.equal((await c.abrir(bloqueio({ prova: "segundo_canal" }))).status, 201);
  await c.abrir(exclusao());
  assert.equal((await c.cancelar({ tipo: "eliminar_conta", prova: "segundo_canal" })).data.resta, "bloqueio");
  run(c.env, "UPDATE user SET em_revisao = 1 WHERE id = ?", c.uid);
  assert.equal((await c.cancelar({ tipo: "bloquear_conta", prova: "segundo_canal" })).data.resta, "revisao");
  recusado(await c.cancelar({ tipo: "bloquear_conta", prova: "segundo_canal" }), 409, "sem_bloqueio");
});

test("a administração não desfaz o que já começou a apagar", async () => {
  const c = await cenario();
  await c.abrir(exclusao());
  run(c.env, "UPDATE pedido_titular SET estado = 'executando'");
  recusado(await c.cancelar({ tipo: "eliminar_conta", prova: "procuracao" }), 409, "sem_volta");
  assert.equal(registros(c.env).length, 1);
});

test("bloqueio: 423 com texto próprio em toda rota barrada, MCP parado sem revogar, sem passkey nova; a pessoa libera antes", async () => {
  const c = await cenario();
  const chave = (await as(c.env, c.ana.cookie, "POST", "/api/account/tokens", {})).data.token as string;
  const antes = Date.now(), r = await c.abrir(bloqueio());
  assert.equal(r.status, 201, r.text);
  const ate = r.data.bloqueadoAte;
  assert.ok(ate >= antes + BLOQUEIO_MS && ate <= Date.now() + BLOQUEIO_MS);
  assert.deepEqual(registros(c.env), [{ acao: "canal_bloqueio", alvo: c.uid, prova: "procuracao" }]);
  assert.equal((await as(c.env, c.ana.cookie, "GET", EST)).status, 401);
  const s = await entrar(c.env, c.ana.auth);
  const amostra = (p: string) => p.replace(/:date/g, "2026-12-01").replace(/:setNo/g, "1").replace(/:\w+/g, "x-ficticio");
  for (const rota of routeSignatures().filter((x) => !ROTAS_LIVRES_BLOQUEIO.includes(x))) {
    const [m, p] = rota.split(" ");
    assert.equal(livreEmBloqueio(m!, amostra(p!)), false, rota);
    const x = await as(c.env, s.cookie, m!, amostra(p!), m === "GET" ? undefined : {});
    assert.deepEqual([x.status, x.data?.code, x.data?.bloqueadoAte], [423, CODIGO_BLOQUEIO, ate], `${rota}: ${x.text}`);
  }
  assert.match((await as(c.env, s.cookie, "GET", EST)).data.error, /bloqueada a pedido até .* nada é apagado/);
  const pelaIa = await mcp(c.env, chave, "ciclo_estado");
  assert.deepEqual([pelaIa.status, pelaIa.data?.error?.data?.code], [423, CODIGO_BLOQUEIO], pelaIa.text);
  recusado(await call(c.env, "POST", "/auth/register/options", { body: {}, headers: { ...ip(), Cookie: s.cookie } }), 423, CODIGO_BLOQUEIO);
  const conta = (await as(c.env, s.cookie, "GET", "/api/account")).data;
  assert.deepEqual([conta.bloqueadoAte, conta.carenciaAte], [ate, undefined]);
  const lista = (await as(c.env, s.cookie, "GET", P)).data;
  assert.deepEqual([lista.bloqueadoAte, lista.desfazerCom, lista.pedidos], [ate, "agora", []]);
  assert.equal((await as(c.env, s.cookie, "GET", "/api/account/export")).status, 200);
  assert.equal((await as(c.env, c.bia.cookie, "GET", EST)).status, 200);

  run(c.env, "UPDATE sessions SET via = 'google', reauth_via = 'google', created_at = ? WHERE user_id = ?", Date.now() - 6 * 60_000, c.uid);
  recusado(await as(c.env, s.cookie, "POST", LIBERAR, {}), 403, "reauth");
  run(c.env, "UPDATE sessions SET via = 'recuperacao', reauth_via = 'recuperacao', reauth_at = 1 WHERE user_id = ?", c.uid);
  assert.equal((await as(c.env, s.cookie, "POST", LIBERAR, {})).status, 200, "o código de recuperação libera");
  assert.equal((await as(c.env, s.cookie, "GET", EST)).status, 200);
  assert.equal((await mcp(c.env, chave, "ciclo_estado")).status, 200, "a mesma chave volta");
  assert.deepEqual(registros(c.env).at(-1), { acao: "canal_desfeito", alvo: c.uid, prova: null });
  recusado(await c.abrir(bloqueio()), 409, "canal_em_espera");
});

test("o bloqueio acaba sozinho pela data, sem rotina; a pessoa é avisada uma vez e outro espera 30 dias", async () => {
  const c = await cenario();
  await c.abrir(bloqueio());
  const s = await entrar(c.env, c.ana.auth);
  recusado(await as(c.env, s.cookie, "GET", EST), 423, CODIGO_BLOQUEIO);
  run(c.env, "INSERT INTO session (user_id, id, date, plan, started_at) VALUES (?, 'sessao-ficticia', '2026-12-01', '{}', 1)", c.uid);
  await closeStaleSessions(c.env);
  assert.equal(um(c.env, "SELECT finished_at AS f FROM session").f, null, "bloqueada: nem a rotina mexe");
  const fim = Date.now() - 2000;
  run(c.env, "UPDATE user SET bloqueado_ate = ? WHERE id = ?", fim, c.uid);
  const st = await as(c.env, s.cookie, "GET", EST);
  assert.equal(st.status, 200, st.text);
  assert.equal(st.data.account.bloqueioFim, fim, "o aviso vai no estado do app");
  await closeStaleSessions(c.env);
  assert.ok(um(c.env, "SELECT finished_at AS f FROM session").f);
  assert.equal((await c.pessoa()).bloqueadoAte, undefined);
  assert.equal((await as(c.env, c.bia.cookie, "POST", LIBERAR, {})).status, 200);
  assert.equal((await as(c.env, s.cookie, "GET", EST)).data.account.bloqueioFim, fim, "outra conta não dispensa o aviso desta");
  assert.equal((await as(c.env, s.cookie, "POST", LIBERAR, {})).status, 200);
  assert.equal((await as(c.env, s.cookie, "GET", EST)).data.account.bloqueioFim, undefined);
  assert.deepEqual(registros(c.env).map((x: any) => x.acao), ["canal_bloqueio"], "acabar sozinho não é desfazer");
  for (const prova of PROVAS_CANAL) recusado(await c.abrir(bloqueio({ prova })), 409, "canal_em_espera");
  run(c.env, "UPDATE user SET bloqueado_ate = ? WHERE id = ?", Date.now() - ESPERA_CANAL_MS - 1000, c.uid);
  assert.equal((await c.abrir(bloqueio())).status, 201);
});

test("renovar: uma vez só, soma 30 dias, e só com bloqueio de pé; bloquear de novo não estica", async () => {
  const c = await cenario();
  recusado(await c.abrir(bloqueio({ tipo: "renovar_bloqueio" })), 409, "sem_bloqueio");
  const ate = (await c.abrir(bloqueio())).data.bloqueadoAte;
  recusado(await c.abrir(bloqueio()), 409, "ja_bloqueada");
  const r = await c.abrir(bloqueio({ tipo: "renovar_bloqueio" }));
  assert.deepEqual([r.status, r.data.bloqueadoAte], [200, ate + BLOQUEIO_MS], r.text);
  recusado(await c.abrir(bloqueio({ tipo: "renovar_bloqueio" })), 409, "bloqueio_ja_renovado");
  const p = await c.pessoa();
  assert.deepEqual([p.bloqueadoAte, p.bloqueioRenovado], [ate + BLOQUEIO_MS, true]);
  assert.deepEqual(registros(c.env).map((x: any) => x.acao), ["canal_bloqueio", "canal_renovacao"]);
});

test("exclusão sobre uma conta bloqueada: vale a exclusão; desfeita, o bloqueio continua até acabar", async () => {
  const c = await cenario();
  const ate = (await c.abrir(bloqueio())).data.bloqueadoAte;
  assert.equal((await c.abrir(exclusao())).status, 201);
  const s = await entrar(c.env, c.ana.auth);
  recusado(await as(c.env, s.cookie, "GET", EST), 423, CODIGO_CARENCIA);
  recusado(await as(c.env, s.cookie, "POST", LIBERAR, {}), 423, CODIGO_CARENCIA);
  await as(c.env, s.cookie, "POST", `${P}/${um(c.env, "SELECT id FROM pedido_titular").id}/desfazer`, {});
  const x = await as(c.env, s.cookie, "GET", EST);
  assert.deepEqual([x.status, x.data.code, x.data.bloqueadoAte], [423, CODIGO_BLOQUEIO, ate]);
});

test("em revisão por idade: não se bloqueia por cima, e a exclusão pelo contato vale", async () => {
  const c = await cenario();
  run(c.env, "UPDATE user SET em_revisao = 1 WHERE id = ?", c.uid);
  recusado(await c.abrir(bloqueio()), 409, "conta_revisao");
  assert.equal((await c.abrir(exclusao())).status, 201);
});

test("corrida: a conta de administração trocada no meio, ou dois pedidos juntos, não abrem nada a mais", async () => {
  const c = await cenario();
  const rs = await Promise.all([c.abrir(exclusao()), c.abrir(exclusao())]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409]);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM pedido_titular WHERE estado = 'em_carencia'").n, 1);
  assert.equal(registros(c.env).length, 1);
  const real = c.env.DB.batch.bind(c.env.DB);
  c.env.DB.batch = async (l: any[]) => { run(c.env, "UPDATE user SET role = 'user' WHERE id = ?", c.uidDona); c.env.DB.batch = real; return real(l); };
  assert.equal((await c.abrir(bloqueio(), c.uidBia)).status, 409);
  assert.equal(um(c.env, "SELECT bloqueado_ate AS b FROM user WHERE id = ?", c.uidBia).b, null);
  assert.equal(registros(c.env).length, 1);
  assert.equal((await as(c.env, c.bia.cookie, "GET", EST)).status, 200, "a sessão dela não caiu");
});

test("Pessoas: o espelho só é oferecido para a conta de treino do dono, e o e-mail não sai", async () => {
  const c = await cenario();
  c.env.OWNER_EMAIL = um(c.env, "SELECT email FROM user WHERE id = ?", c.uid).email;
  assert.equal((await c.pessoa()).podeEspelho, true);
  assert.equal((await c.pessoa(c.uidBia)).podeEspelho, undefined);
  assert.equal((await c.pessoa(c.uidDona)).podeEspelho, undefined);
  assert.equal("email" in (await c.pessoa()), false);
});

test("consulta pública: o pedido do contato responde só estado e dia", async () => {
  const c = await cenario(), r = await c.abrir(exclusao({ recebidoEm: diaSP(Date.now() - DIA) }));
  const st = await call(c.env, "POST", "/api/titular/status", { body: { codigo: r.data.codigo }, headers: ip() });
  assert.deepEqual(st.data, { estado: "em_carencia", dia: hoje() });
  assert.equal(st.headers.get("set-cookie"), null);
});

test("apagar categoria: as recusas dizem que o contato só devolve o acesso, cabem na tela, e as da conta seguem indicando o contato", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "1" });
  const recusa = async (corpo: object) => { const id = (await as(c.env, c.ana.cookie, "POST", P, corpo)).data.pedido.id; return (await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).data; };
  const cat = { tipo: "eliminar_categoria", categoria: "comida" }, conta = { tipo: "eliminar_conta" };
  run(c.env, "UPDATE sessions SET apagar_apos = ? WHERE user_id = ?", Date.now() + DIA, c.uid);
  const nova = [await recusa(cat), await recusa(conta)];
  run(c.env, "DELETE FROM passkeys WHERE user_id = ?", c.uid); run(c.env, "UPDATE sessions SET reauth_via = 'google' WHERE user_id = ?", c.uid);
  const sem = [await recusa(cat), await recusa(conta)];
  assert.deepEqual([...nova, ...sem].map((x) => x.code), ["passkey_nova", "passkey_nova", "sem_passkey", "sem_passkey"]);
  for (const x of [nova[0], sem[0]]) { assert.match(x.error, /só devolve o acesso: a categoria você apaga no app/); assert.doesNotMatch(x.error, /peça pelo contato/); }
  for (const x of [nova[1], sem[1]]) assert.match(x.error, /peça pelo contato/);
  for (const x of [...nova, ...sem]) assert.ok(x.error.length <= 200, `${x.error.length}: ${x.error}`);
});

test("executor desligado: a administração não abre exclusão (a conta travaria sem ser apagada) e vê o motivo antes; o bloqueio segue valendo", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "0" });
  assert.equal((await c.opcoes()).data.impede.eliminar_conta.code, "exclusao_indisponivel");
  const foto = () => JSON.stringify(["SELECT * FROM pedido_titular", "SELECT * FROM sessions ORDER BY user_id", "SELECT * FROM admin_log ORDER BY id", "SELECT * FROM conta_evento", "SELECT * FROM user ORDER BY id"].map((q) => todos(c.env, q)));
  const antes = foto(), r = await c.abrir(exclusao());
  recusado(r, 503, "exclusao_indisponivel");
  assert.equal(r.data.msg_humana, true, "a tela mostra a frase");
  assert.match(r.data.error, /Nada foi feito/);
  assert.equal(foto(), antes, "nada gravado: nem pedido, nem sessão caída, nem registro");
  assert.equal((await as(c.env, c.ana.cookie, "GET", EST)).status, 200, "a conta segue como está");
  assert.equal((await c.abrir(bloqueio())).status, 201, "o bloqueio acaba sozinho pela data: não depende do executor");
});

test("restaurando o banco a exclusão pelo contato segue aceita, como a pedida pela própria pessoa", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "restauracao" });
  assert.equal((await c.abrir(exclusao())).status, 201);
});
