// #617/#618 Revisões de segurança e LGPD (docs/18 §4 e §6.2): executor desligado, categoria atrasada, retomada sem apagar o que
// veio depois, desfazer com o prazo vencido, alerta da administração, falhas, diário e restauração, passkey nova e espelho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARENCIA_MS, lerChaveDoDiario } from "@ciclo/core";
import { CATALOGO } from "@ciclo/core/consentimento";
import { rodarTitular } from "../src/titular-executor.ts";
import { rodarEspelhoSemanal } from "../src/espelho-semanal.ts";
import { deleteAccount, marcarOrfaos } from "../src/db.ts";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, entrar, envConta, ip, registrar, treino } from "./conta-helpers.ts";
import { semear } from "./titular-semear.ts";

const P = "/api/titular/pedidos", H = 3600_000, D = 24 * H;
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const um = (env: any, sql: string, ...a: unknown[]) => ({ ...env.DB.raw.prepare(sql).get(...a) }) as any;
const run = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).run(...a);
const pedido = (env: any, id: string) => um(env, "SELECT * FROM pedido_titular WHERE id = ?", id);
const contar = (env: any, t: string, uid: string) => um(env, `SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, uid).n as number;
const diario = (env: any) => [...env.MEDIA.m.keys()].map((k) => lerChaveDoDiario(k as string)).filter(Boolean).map((e) => `${e!.estado} ${e!.id}`).sort();
const logs = (t: any) => { const l: string[] = []; t.mock.method(console, "error", (...a: unknown[]) => { l.push(a.join(" ")); }); return l; };

async function cenario(extra: Record<string, unknown> = {}) {
  const env = envConta({ TITULAR_EXECUTOR: "1", ...extra }), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const uid = (await as(env, ana.cookie, "GET", "/api/account")).data.account.id as string;
  semear(env, uid, "ana");
  return { env, d, ana, uid };
}
type C = Awaited<ReturnType<typeof cenario>>;
const pedir = async (c: C, corpo: Record<string, unknown> = { tipo: "eliminar_conta" }) => (await as(c.env, c.ana.cookie, "POST", P, corpo)).data.pedido.id as string;
const apagar = (c: C, id: string, cookie = c.ana.cookie) => as(c.env, cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
async function confirmar(c: C, corpo: Record<string, unknown> = { tipo: "eliminar_conta" }) {
  const id = await pedir(c, corpo), r = await apagar(c, id);
  assert.equal(r.status, 200, r.text);
  return { id, r };
}
const categoria = (c: string) => ({ tipo: "eliminar_categoria", categoria: c });
const sessao = async (c: C) => (await entrar(c.env, c.ana.auth)).cookie;
const vencer = (c: C, id: string, ha = 1000) => run(c.env, "UPDATE pedido_titular SET executar_em = ? WHERE id = ?", Date.now() - ha, id);
const falhaNoD1 = (c: C, tabela: string) => c.env.DB.raw.exec(`CREATE TRIGGER falha BEFORE DELETE ON ${tabela} BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END`);

test("1. executor desligado: confirmar categoria é recusado (503), nada é apagado e o pedido segue aguardando; a de conta vale", async () => {
  for (const flag of ["0", "restauracao"]) {
    const c = await cenario({ TITULAR_EXECUTOR: flag });
    const id = await pedir(c, categoria("dores")), r = await apagar(c, id);
    assert.deepEqual([r.status, r.data.code], [503, "exclusao_indisponivel"], r.text);
    assert.match(r.data.error, /nada foi apagado.*Privacidade/i);
    assert.equal(r.data.msg_humana, true, "o app mostra esta frase");
    assert.deepEqual([pedido(c.env, id).estado, contar(c.env, "pain", c.uid)], ["aguardando_confirmacao", 1]);
    assert.equal((await apagar(c, await pedir(c))).status, 200, "a carência de 7 dias dá tempo de ligar");
  }
});

test("1. categoria que não rodou e passou 2 h: expira e pede nova confirmação, sem apagar o que veio depois", async (t) => {
  const l = logs(t), c = await cenario();
  falhaNoD1(c, "pain");
  const { id } = await confirmar(c, categoria("dores"));
  c.env.DB.raw.exec("DROP TRIGGER falha");
  run(c.env, "INSERT INTO pain (user_id, region, intensity, context, created_at) VALUES (?, 'lombar', 1, 'nova', ?)", c.uid, Date.now() + D);
  await rodarTitular(c.env, Date.now() + 3 * H);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id, contar(c.env, "pain", c.uid)], ["expirado", c.uid, 2]);
  assert.ok(l.includes(`titular_falhou ${id}`), "tinha falhado: o dono fica sabendo");
  await rodarTitular(c.env, Date.now() + 4 * H);
  assert.equal(pedido(c.env, id).estado, "expirado", "o diário não o ressuscita");
  assert.notEqual(await pedir(c, categoria("dores")), id, "pedir de novo cria outro");
});

test("1. categoria dentro das 2 h é retomada, e só apaga o que já existia na confirmação", async (t) => {
  logs(t);
  const c = await cenario();
  falhaNoD1(c, "pain");
  const { id } = await confirmar(c, categoria("dores"));
  c.env.DB.raw.exec("DROP TRIGGER falha");
  run(c.env, "INSERT INTO pain (user_id, region, intensity, context, created_at) VALUES (?, 'lombar', 1, 'nova', ?)", c.uid, Date.now() + 60_000);
  await rodarTitular(c.env, Date.now() + H);
  assert.equal(pedido(c.env, id).estado, "comprovado");
  assert.deepEqual(c.env.DB.raw.prepare("SELECT context FROM pain WHERE user_id = ?").all(c.uid).map((r: any) => r.context), ["nova"]);
});

test("2. R2 que não apaga e não lança erro: falhou, e a retomada só repete a limpeza (a foto nova fica)", async (t) => {
  logs(t);
  const c = await cenario(), del = c.env.MEDIA.delete;
  c.env.MEDIA.delete = async () => {};
  const { id } = await confirmar(c, categoria("midia"));
  assert.equal(pedido(c.env, id).estado, "falhou");
  c.env.MEDIA.delete = del;
  run(c.env, "INSERT INTO media (user_id, id, kind, r2_key, mime, bytes, created_at) VALUES (?, 'midia-nova', 'foto', ?, 'image/png', 1, ?)", c.uid, `u/${c.uid}/nova`, Date.now());
  c.env.MEDIA.m.set(`u/${c.uid}/nova`, new Uint8Array([1]));
  await rodarTitular(c.env, Date.now() + D);
  assert.equal(pedido(c.env, id).estado, "comprovado");
  assert.equal(contar(c.env, "media", c.uid), 1);
  assert.deepEqual([...c.env.MEDIA.m.keys()].filter((k: any) => k.includes(c.uid)), [`u/${c.uid}/nova`]);
});

test("3. sobra no D1: a nova tentativa apaga só o anterior à confirmação, mantém a 1ª contagem e não zera o que não tem data", async (t) => {
  logs(t);
  const c = await cenario();
  // um gatilho devolve peso, altura e uma medida antiga logo depois do lote: sobra proposital
  c.env.DB.raw.exec(`CREATE TRIGGER volta AFTER DELETE ON measurement BEGIN
    INSERT INTO measurement (user_id, date, arm_cm, updated_at) VALUES (OLD.user_id, '2026-01-01', 31, 1); END;
    CREATE TRIGGER volta_peso AFTER UPDATE ON diet_target_history BEGIN UPDATE user SET peso_kg = 72 WHERE id = OLD.user_id; END`);
  const { id } = await confirmar(c, categoria("medidas"));
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).verificacao], ["falhou", "sobrou"]);
  const primeira = pedido(c.env, id).contagens;
  c.env.DB.raw.exec("DROP TRIGGER volta; DROP TRIGGER volta_peso");
  run(c.env, "INSERT INTO measurement (user_id, date, arm_cm, updated_at) VALUES (?, '2026-12-30', 33, ?)", c.uid, Date.now() + 60_000);
  await rodarTitular(c.env, Date.now() + H);
  assert.deepEqual(c.env.DB.raw.prepare("SELECT date FROM measurement WHERE user_id = ?").all(c.uid).map((r: any) => r.date), ["2026-12-30"], "o registro novo fica");
  assert.equal(um(c.env, "SELECT peso_kg FROM user WHERE id = ?", c.uid).peso_kg, 72, "sem data: não se apaga de novo em silêncio");
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).contagens], ["falhou", primeira], "segue à vista, com a contagem de antes");
  // a saída: pedir de novo (o que falhou não prende o pedido de categoria)
  const outro = await confirmar(c, categoria("medidas"));
  assert.notEqual(outro.id, id);
  assert.equal(pedido(c.env, outro.id).estado, "comprovado");
  assert.equal(um(c.env, "SELECT peso_kg FROM user WHERE id = ?", c.uid).peso_kg, null);
});

test("4. desfazer vale enquanto for `em_carencia`, mesmo com o prazo vencido; o 423 diz a verdade em cada situação", async (t) => {
  logs(t);
  const c = await cenario({ TITULAR_EXECUTOR: "0" });
  const { id } = await confirmar(c);
  vencer(c, id);
  const ck = await sessao(c);
  const antes = await as(c.env, ck, "GET", "/api/state?date=2026-12-22");
  assert.equal(antes.status, 423);
  assert.match(antes.data.error, /ainda não começou/i);
  for (const [estado, texto] of [["executando", /não tem volta/i], ["falhou", /não terminou/i]] as const) {
    run(c.env, "UPDATE pedido_titular SET estado = ? WHERE id = ?", estado, id);
    assert.match((await as(c.env, ck, "GET", "/api/state?date=2026-12-22")).data.error, texto, estado);
    assert.equal((await as(c.env, ck, "POST", `${P}/${id}/desfazer`, {})).status, 409, estado);
  }
  run(c.env, "UPDATE pedido_titular SET estado = 'em_carencia' WHERE id = ?", id);
  assert.equal((await as(c.env, ck, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  assert.equal((await as(c.env, ck, "GET", "/api/state?date=2026-12-22")).status, 200);
});

test("5. alerta da administração: todo pedido vencido há mais de 2 h, em qualquer estado, com os dias do mais antigo, mesmo desligado", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "0" });
  const bia = await contaPorConvite(c.env, c.d.cookie, "Bia Fictícia");
  const { id } = await confirmar(c);
  const b = (await as(c.env, bia.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  await as(c.env, bia.cookie, "POST", `${P}/${b}/confirmar`, { palavra: "apagar" });
  const alerta = async () => { const r = (await as(c.env, (await entrar(c.env, c.d.auth)).cookie, "GET", "/api/account/people")).data; return [r.pedidosAtrasados, r.pedidosAtrasadosDias]; };
  assert.deepEqual(await alerta(), [0, 0]);
  vencer(c, id, 3 * D + 3 * H); vencer(c, b, H);
  assert.deepEqual(await alerta(), [1, 3], "o de 1 h atrás ainda não conta");
  vencer(c, b, 3 * H);
  run(c.env, "UPDATE pedido_titular SET estado = 'falhou' WHERE id = ?", b);
  assert.deepEqual(await alerta(), [2, 3]);
});

test("6. execução que morre antes de anotar a falha: de hora em hora nas 5 primeiras, chega a `falhou` e passa a 1×/dia", async (t) => {
  const l = logs(t), c = await cenario();
  const { id } = await confirmar(c);
  const put = c.env.MEDIA.put.bind(c.env.MEDIA), prep = c.env.DB.prepare.bind(c.env.DB);
  let morto = false;
  c.env.MEDIA.put = async (k: string, v: any) => { if (k.startsWith("orfaos/")) { morto = true; throw new Error("Too many subrequests"); } return put(k, v); };
  c.env.DB.prepare = (s: string) => { if (morto) throw new Error("Too many subrequests"); return prep(s); };
  let quando = pedido(c.env, id).executar_em + 1;
  const tentativas: number[] = [];
  for (let i = 0; i < 60; i++, quando += H) { morto = false; await rodarTitular(c.env, quando).catch(() => 0); morto = false; tentativas.push(pedido(c.env, id).tentativas); }
  assert.deepEqual(tentativas.slice(0, 5), [1, 2, 3, 4, 5]);
  assert.ok(tentativas[59]! <= 8, `depois, uma vez por dia (foram ${tentativas[59]})`);
  assert.equal(pedido(c.env, id).estado, "falhou");
  assert.equal(l.filter((x) => x === `titular_falhou ${id}`).length, 1);
});

test("6. marcadores de órfão em partes: o que já foi marcado não é gravado de novo", async () => {
  const c = await cenario(), chaves = Array.from({ length: 120 }, (_, i) => `u/${c.uid}/f${i}`);
  const put = c.env.MEDIA.put.bind(c.env.MEDIA);
  let puts = 0, limite = 50;
  c.env.MEDIA.put = async (k: string, v: any) => { if (++puts > limite) throw new Error("Too many subrequests"); return put(k, v); };
  await assert.rejects(marcarOrfaos(c.env, chaves));
  const feitos = [...c.env.MEDIA.m.keys()].filter((k: any) => k.startsWith("orfaos/")).length;
  assert.ok(feitos >= 50);
  puts = 0; limite = 1000;
  await marcarOrfaos(c.env, chaves);
  assert.equal(puts, 120 - feitos);
});

test("7. na carência dá para ver e revogar o consentimento; aceitar continua barrado", async () => {
  const c = await cenario();
  c.env.catalogoConsent = { ...CATALOGO, medicao_detalhada: { ...CATALOGO.medicao_detalhada, vigente: true } };
  const itens = { itens: { medicao_detalhada: true }, versoes: { medicao_detalhada: CATALOGO.medicao_detalhada.versao } };
  const ace = await as(c.env, c.ana.cookie, "POST", "/api/account/consent", itens);
  assert.equal(ace.status, 200, ace.text);
  await confirmar(c);
  const ck = await sessao(c);
  assert.equal((await as(c.env, ck, "GET", "/api/account/consents")).status, 200);
  const r = await as(c.env, ck, "POST", "/api/account/consent/revogar", { itens: { medicao_detalhada: true } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.data.revogados, ["medicao_detalhada"]);
  assert.equal((await as(c.env, ck, "POST", "/api/account/consent", itens)).status, 423);
});

test("8. executor desligado: o diário é completado com o desfeito e limpo por prazo", async (t) => {
  logs(t);
  const c = await cenario({ TITULAR_EXECUTOR: "0" });
  const { id } = await confirmar(c);
  const ck = await sessao(c), put = c.env.MEDIA.put;
  c.env.MEDIA.put = async () => { throw new Error("r2 fora"); };
  assert.equal((await as(c.env, ck, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  c.env.MEDIA.put = put;
  await rodarTitular(c.env, Date.now());
  assert.deepEqual(diario(c.env), [`cancelado ${id}`]);
  await rodarTitular(c.env, Date.now() + 16 * D);
  assert.deepEqual(diario(c.env), []);
});

test("8. `cancelado` vence `executando` do mesmo pedido, e a restauração reconcilia antes de limpar o diário", async (t) => {
  logs(t);
  const c = await cenario();
  const { id } = await confirmar(c);
  const antigo = (estado: string) => c.env.MEDIA.m.set(`titular-diario/2026-01-01.${estado}.eliminar_conta.-.${id}`, new Uint8Array());
  antigo("executando"); antigo("cancelado");
  await rodarTitular({ ...c.env, TITULAR_EXECUTOR: "restauracao" }, Date.now());
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id], ["cancelado", null], "mesmo vencidas, as linhas foram aplicadas antes de sair");
  assert.ok(!diario(c.env).some((x) => x.startsWith("executando")));
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uid).n, 1);
});

test("9. restauração: o prazo estende uma vez só e só de quem confirmou antes; alerta depois de 24 h e conta o que sumiu do banco", async (t) => {
  const l = logs(t), c = await cenario();
  const { id } = await confirmar(c);
  run(c.env, "UPDATE pedido_titular SET confirmado_em = ?, executar_em = ? WHERE id = ?", Date.now() - 6 * D, Date.now() + D, id);
  c.env.MEDIA.m.set(`titular-diario/2026-12-22.executando.eliminar_conta.-.${"f".repeat(32)}`, new Uint8Array());
  const env = { ...c.env, TITULAR_EXECUTOR: "restauracao" }, t0 = Date.now();
  await rodarTitular(env, t0);
  assert.equal(pedido(c.env, id).executar_em, t0 + CARENCIA_MS);
  const bia = await contaPorConvite(c.env, c.d.cookie, "Bia Fictícia");
  const b = (await as(c.env, bia.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  await as(c.env, bia.cookie, "POST", `${P}/${b}/confirmar`, { palavra: "apagar" });
  run(c.env, "UPDATE pedido_titular SET confirmado_em = ?, executar_em = ? WHERE id = ?", t0 + H, t0 + 2 * H, b);
  await rodarTitular(env, t0 + 2 * H);
  assert.deepEqual([pedido(c.env, id).executar_em, pedido(c.env, b).executar_em], [t0 + CARENCIA_MS, t0 + 2 * H]);
  assert.ok(l.includes("titular_diario_sem_pedido 1"));
  assert.ok(!l.includes("titular_restauracao_ha_mais_de_24h"));
  await rodarTitular(env, t0 + 25 * H);
  assert.ok(l.includes("titular_restauracao_ha_mais_de_24h"));
  await rodarTitular({ ...c.env, TITULAR_EXECUTOR: "0" }, t0 + 26 * H);
  await rodarTitular(env, t0 + 27 * H); // outra restauração: vale a nova hora
  assert.equal(pedido(c.env, id).executar_em, t0 + 27 * H + CARENCIA_MS);
});

test("10. passkey criada em sessão do Google não confirma a eliminação por 24 h, nem a criada a partir dela; a do cadastro confirma", async () => {
  const c = await cenario();
  const id = await pedir(c);
  const google = () => run(c.env, "UPDATE sessions SET via = 'google', reauth_via = 'google', reauth_at = ? WHERE user_id = ?", Date.now(), c.uid);
  google();
  const nova = await registrar(c.env, {}, { cookie: c.ana.cookie });
  assert.equal(nova.status, 201);
  const comNova = (await entrar(c.env, nova.auth)).cookie;
  const r = await apagar(c, id, comNova);
  assert.deepEqual([r.status, r.data.code], [403, "passkey_nova"], r.text);
  assert.match(r.data.error, /\d{2}\/\d{2} às \d{2}:\d{2}.*Privacidade/);
  assert.equal((await as(c.env, comNova, "DELETE", "/api/account", { confirm: "APAGAR" })).data.code, "passkey_nova", "a rota antiga também");
  const neta = await registrar(c.env, {}, { cookie: comNova });
  assert.equal((await apagar(c, id, (await entrar(c.env, neta.auth)).cookie)).data.code, "passkey_nova");
  // nem o desvio pelos códigos de recuperação gerados na sessão do Google
  google();
  const codigos = (await as(c.env, c.ana.cookie, "POST", "/api/account/recovery-codes", {})).data.codigos as string[];
  const porCodigo = (await call(c.env, "POST", "/auth/recover", { body: { codigo: codigos[0] }, headers: ip() })).headers.get("set-cookie")!.split(";")[0]!;
  const outra = await registrar(c.env, {}, { cookie: porCodigo });
  assert.equal((await apagar(c, id, (await entrar(c.env, outra.auth)).cookie)).data.code, "passkey_nova");
  assert.equal(pedido(c.env, id).estado, "aguardando_confirmacao");
  assert.equal((await apagar(c, id, await sessao(c))).status, 200, "a passkey do cadastro vale");
});

test("10. passadas 24 h, a passkey do Google confirma", async () => {
  const c = await cenario();
  run(c.env, "UPDATE sessions SET via = 'google', reauth_via = 'google', reauth_at = ? WHERE user_id = ?", Date.now(), c.uid);
  const nova = await registrar(c.env, {}, { cookie: c.ana.cookie });
  run(c.env, "UPDATE passkeys SET apagar_apos = ? WHERE apagar_apos IS NOT NULL", Date.now() - 1);
  assert.equal((await apagar(c, await pedir(c), (await entrar(c.env, nova.auth)).cookie)).status, 200);
});

/** Produção com a conta de treino autorizada e o token; staging com a conta-espelho já copiada. */
async function espelho() {
  const prod = envConta({ AUTH_PEPPER: "p".repeat(32) }), a = await treino(prod);
  const uid = (await as(prod, a.cookie, "GET", "/api/account")).data.account.id as string;
  assert.equal((await as(prod, a.admin.cookie, "PUT", `/api/account/people/${uid}/espelho`, { autorizado: true })).status, 200);
  semear(prod, uid, "producao");
  const token = (await as(prod, a.cookie, "POST", "/api/account/espelho-token", {})).data.token as string;
  const stg = envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "s".repeat(32), ESPELHO_TOKEN: token, ESPELHO_ORIGEM: "https://ciclo.exemplo-ficticio.workers.dev" });
  const d = await treino(stg), uidStg = (await as(stg, d.cookie, "GET", "/api/account")).data.account.id as string;
  await as(stg, d.admin.cookie, "PUT", `/api/account/people/${uidStg}/espelho`, { autorizado: true });
  const W = (await import("../src/index.ts")).default as any;
  let falha: number | null = null; // resposta nova a cada vez: um corpo clonado e cancelado nunca resolve
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: any, init?: RequestInit) => (falha ? new Response("{}", { status: falha }) : W.fetch(new Request(String(u), init), prod))) as typeof fetch;
  return { prod, stg, uid, uidStg, a, restaurar: () => { globalThis.fetch = real; }, falhar: (s: number | null) => { falha = s; } };
}

test("11. espelho: erro passageiro e token trocado não apagam a cópia; não autorizada e conta apagada apagam", async (t) => {
  logs(t);
  const e = await espelho();
  try {
    const copia = () => contar(e.stg, "measurement", e.uidStg);
    const rodar = () => rodarEspelhoSemanal(e.stg, Date.now());
    assert.equal(await rodar(), "ok");
    assert.ok(copia() > 0);
    for (const s of [500, 429, 403, 401, 423]) {
      e.falhar(s);
      await rodar();
      assert.ok(copia() > 0, `${s}`);
    }
    e.falhar(null);
    await as(e.prod, e.a.cookie, "POST", "/api/account/espelho-token", {}); // token trocado: o antigo é 401
    assert.equal(await rodar(), "http_401");
    assert.ok(copia() > 0);
    // autorização desligada na produção
    const novo = (await as(e.prod, (await entrar(e.prod, e.a.auth)).cookie, "POST", "/api/account/espelho-token", {})).data.token as string;
    e.stg.ESPELHO_TOKEN = novo;
    assert.equal(await rodar(), "ok");
    run(e.prod, "UPDATE user SET espelho_autorizado = 0 WHERE id = ?", e.uid);
    assert.equal(await rodar(), "nao_autorizado");
    assert.equal(copia(), 0);
    run(e.prod, "UPDATE user SET espelho_autorizado = 1 WHERE id = ?", e.uid);
    assert.equal(await rodar(), "ok");
    assert.ok(copia() > 0);
    // conta apagada na produção
    assert.equal(await deleteAccount(e.prod, e.uid), true);
    assert.equal(um(e.prod, "SELECT COUNT(*) AS n FROM espelho_token").n, 0);
    assert.equal(await rodar(), "conta_apagada");
    assert.equal(copia(), 0);
    assert.equal(um(e.stg, "SELECT ok_at FROM espelho_conta WHERE user_id = ?", e.uidStg).ok_at, null);
    await rodarTitular(e.prod, Date.now() + 31 * D);
    assert.equal(um(e.prod, "SELECT COUNT(*) AS n FROM espelho_token_apagado").n, 0, "a marca some em 30 dias");
  } finally { e.restaurar(); }
});

test("11. espelho: 14 dias sem rodada `ok` apagam a cópia (no cron horário do staging)", async (t) => {
  logs(t);
  const e = await espelho();
  try {
    assert.equal(await rodarEspelhoSemanal(e.stg, Date.now()), "ok");
    const W = (await import("../src/index.ts")).default as any;
    const hora = async (quando: number) => {
      const ps: Promise<unknown>[] = [];
      await W.scheduled({ cron: "0 * * * *", scheduledTime: quando - (quando % H) }, e.stg, { waitUntil: (p: Promise<unknown>) => ps.push(p) });
      await Promise.all(ps);
    };
    await hora(Date.now() + 13 * D);
    assert.ok(contar(e.stg, "measurement", e.uidStg) > 0);
    await hora(Date.now() + 15 * D);
    assert.equal(contar(e.stg, "measurement", e.uidStg), 0);
  } finally { e.restaurar(); }
});
