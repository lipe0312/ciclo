// #617/#618 Revisões de segurança e LGPD (docs/18 §4 e §6.2): executor desligado, categoria atrasada, retomada sem apagar o que
// veio depois, desfazer com o prazo vencido, alerta da administração, falhas, diário e restauração, passkey nova e espelho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARENCIA_MS, NOVA_TENTATIVA_FALHA_MS, chaveDoDiario, lerChaveDoDiario } from "@ciclo/core";
import { CATALOGO } from "@ciclo/core/consentimento";
import { eliminarPelaAdministracao, executarPedido, rodarTitular } from "../src/titular-executor.ts";
import { apagarCopiasDoEspelho, rodarEspelhoSemanal } from "../src/espelho-semanal.ts";
import { deleteAccount, marcarOrfaos } from "../src/db.ts";
import { PUBLICADOS, call, aceitarTodos } from "./fakes.ts";
import { rodarUso } from "../src/uso.ts";
import { ORIGEM, contaPorConvite, cookieDe, dono, entrar, envConta, ip, registrar, treino, doDono } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";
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

test("1. executor desligado: confirmar categoria é recusado (503), nada é apagado e o pedido segue aguardando; a de conta só vale na restauração", async () => {
  for (const flag of ["0", "restauracao"]) {
    const c = await cenario({ TITULAR_EXECUTOR: flag });
    const id = await pedir(c, categoria("dores")), r = await apagar(c, id);
    assert.deepEqual([r.status, r.data.code], [503, "exclusao_indisponivel"], r.text);
    assert.match(r.data.error, /nada foi apagado.*Privacidade/i);
    assert.equal(r.data.msg_humana, true, "o app mostra esta frase");
    assert.deepEqual([pedido(c.env, id).estado, contar(c.env, "pain", c.uid)], ["aguardando_confirmacao", 1]);
    assert.equal((await apagar(c, await pedir(c))).status, flag === "0" ? 503 : 200, "desligado, a conta ficaria travada sem nunca sair; a restauração passa antes dos 7 dias");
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
  const c = await cenario();
  const { id } = await confirmar(c);
  c.env.TITULAR_EXECUTOR = "0"; // desligado depois da confirmação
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
  const c = await cenario();
  const bia = await contaPorConvite(c.env, c.d.cookie, "Bia Fictícia");
  const { id } = await confirmar(c);
  const b = (await as(c.env, bia.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  await as(c.env, bia.cookie, "POST", `${P}/${b}/confirmar`, { palavra: "apagar" });
  c.env.TITULAR_EXECUTOR = "0"; // desligado depois da confirmação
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
  const c = await cenario();
  const { id } = await confirmar(c);
  c.env.TITULAR_EXECUTOR = "0"; // desligado depois da confirmação
  const ck = await sessao(c);
  assert.equal((await as(c.env, ck, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  for (const k of [...c.env.MEDIA.m.keys()]) if (lerChaveDoDiario(k as string)) c.env.MEDIA.m.delete(k); // a entrada se perdeu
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
  doDono(prod, uid);
  assert.equal((await as(prod, a.admin.cookie, "PUT", `/api/account/people/${uid}/espelho`, { autorizado: true })).status, 200);
  semear(prod, uid, "producao");
  const token = (await as(prod, a.cookie, "POST", "/api/account/espelho-token", {})).data.token as string;
  const stg = envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "s".repeat(32), ESPELHO_TOKEN: token, ESPELHO_ORIGEM: "https://ciclo.exemplo-ficticio.workers.dev" });
  const d = await treino(stg), uidStg = (await as(stg, d.cookie, "GET", "/api/account")).data.account.id as string;
  doDono(stg, uidStg);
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

// ---- terceira revisão: o que o corte de data pula também é conferido (§5) ----
/** 1º lote da categoria falha; devolve o pedido com o banco já normal para a retomada. */
async function loteFalho(c: C, cat: string, tabela: string) {
  falhaNoD1(c, tabela);
  const { id } = await confirmar(c, categoria(cat));
  c.env.DB.raw.exec("DROP TRIGGER falha");
  return id;
}

for (const [nome, cat, tabela, depois] of [
  ["check-in do dia editado", "diario", "checkin", "UPDATE checkin SET energy = 3, updated_at = ?1 WHERE user_id = ?2"],
  ["medida do dia editada", "medidas", "measurement", "UPDATE measurement SET arm_cm = 31, updated_at = ?1 WHERE user_id = ?2"],
  ["sessão antiga com série nova", "treinos", "session", "INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, created_at) VALUES (?2, 'sessao-ana', 'y', 'ombro', 2, 10, ?1)"],
  ["conversa antiga com mensagem nova", "conversas_ia", "conversa", "INSERT INTO conversa_msg (user_id, conversa_id, id, papel, texto, created_at) VALUES (?2, 'conversa-1', 'mensagem-nova', 'usuario', 'nova', ?1)"],
  ["memória antiga editada", "conversas_ia", "claude_memory", "UPDATE claude_memory SET fact = fact || ' editado', updated_at = ?1 WHERE user_id = ?2"],
] as const) test(`R3.1 retomada com ${nome}: o que sobrou de antes conta, nunca comprovado`, async (t) => {
  logs(t);
  const c = await cenario(), id = await loteFalho(c, cat, tabela);
  run(c.env, depois, Date.now() + 60_000, c.uid);
  await rodarTitular(c.env, Date.now() + H);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).verificacao], ["falhou", "sobrou"]);
  assert.ok(contar(c.env, tabela, c.uid) >= 1);
});

test("R3.1 retomada só com linha nova em tabela de data fixa: comprovado", async () => {
  const c = await cenario(), id = await loteFalho(c, "exames", "health_exam");
  run(c.env, "INSERT INTO health_exam (user_id, id, label, created_at, expires_at) VALUES (?, 'exame-novo', 'novo', ?, ?)", c.uid, Date.now() + 60_000, Date.now() + D);
  await rodarTitular(c.env, Date.now() + H);
  assert.equal(pedido(c.env, id).estado, "comprovado");
});

test("R3.1 logo após a confirmação, data no futuro não faz a linha escapar", async () => {
  const c = await cenario(), futuro = Date.now() + 5 * H;
  run(c.env, "UPDATE session SET started_at = ? WHERE user_id = ?", futuro, c.uid);
  run(c.env, "UPDATE set_log SET created_at = ? WHERE user_id = ?", futuro, c.uid);
  const { id } = await confirmar(c, categoria("treinos"));
  assert.deepEqual([pedido(c.env, id).estado, contar(c.env, "session", c.uid), contar(c.env, "set_log", c.uid)], ["comprovado", 0, 0]);
});

test("R3.1 POST /api/sessions com o relógio adiantado: aceita o treino, com o início em agora", async () => {
  const c = await cenario(), antes = Date.now();
  const r = await as(c.env, c.ana.cookie, "POST", "/api/sessions", { date: "2026-12-02", plan: { name: "A", items: [], exercises: [] }, startedAt: antes + 5 * 60_000 });
  assert.equal(r.status, 201, r.text);
  assert.ok(r.data.startedAt >= antes && r.data.startedAt <= Date.now(), String(r.data.startedAt - antes));
});

const atrasados = async (c: C) => (await as(c.env, c.d.cookie, "GET", "/api/account/people")).data.pedidosAtrasados as number;

test("R3.2 categoria confirmada que nunca rodou: alerta mesmo sem tentativa e fica 7 dias na contagem", async (t) => {
  const l = logs(t), c = await cenario(), prep = c.env.DB.prepare.bind(c.env.DB);
  c.env.DB.prepare = (s: string) => { if (s.includes("tentativas = tentativas + 1")) throw new Error("D1 fora"); return prep(s); };
  const { id } = await confirmar(c, categoria("exames"));
  c.env.DB.prepare = prep;
  await rodarTitular(c.env, Date.now() + 3 * H);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).tentativas, contar(c.env, "health_exam", c.uid)], ["expirado", 0, 1]);
  assert.ok(l.includes(`titular_falhou ${id}`));
  const encerrado = (dias: number) => run(c.env, "UPDATE pedido_titular SET encerrado_em = ? WHERE id = ?", Date.now() - dias * D, id);
  assert.equal(await atrasados(c), 1);
  encerrado(6);
  assert.equal(await atrasados(c), 1);
  encerrado(9);
  assert.equal(await atrasados(c), 0);
  await pedir(c, categoria("dores")); // um pedido que venceu sem confirmar não conta
  run(c.env, "UPDATE pedido_titular SET expira_em = ? WHERE estado = 'aguardando_confirmacao'", Date.now() - 1);
  await rodarTitular(c.env, Date.now() + 4 * H);
  assert.equal(await atrasados(c), 0);
});

test("R3.3 pedido novo comprovado encerra o `falhou` antigo da mesma categoria, e só dela", async (t) => {
  logs(t);
  const c = await cenario();
  const diario = await loteFalho(c, "diario", "checkin");
  run(c.env, "UPDATE checkin SET energy = 3, updated_at = ? WHERE user_id = ?", Date.now() + 1, c.uid);
  await rodarTitular(c.env, Date.now() + H);
  const medidas = await loteFalho(c, "medidas", "measurement");
  run(c.env, "UPDATE measurement SET updated_at = ? WHERE user_id = ?", Date.now() + 1, c.uid);
  await rodarTitular(c.env, Date.now() + H);
  assert.deepEqual([pedido(c.env, diario).estado, pedido(c.env, medidas).estado], ["falhou", "falhou"]);
  await new Promise((r) => setTimeout(r, 5)); // a edição de cima fica antes do novo pedido
  const { id } = await confirmar(c, categoria("diario"));
  assert.notEqual(id, diario);
  assert.equal(pedido(c.env, id).estado, "comprovado");
  const velho = pedido(c.env, diario);
  assert.deepEqual([velho.estado, velho.verificacao, velho.reservado_ate, velho.user_id], ["comprovado", "ok", null, c.uid]);
  assert.ok(velho.encerrado_em);
  assert.equal(pedido(c.env, medidas).estado, "falhou", "outra categoria segue aberta");
});

test("R3.4 passkey nova do Google não apaga categoria por 24 h", async () => {
  const c = await cenario();
  run(c.env, "UPDATE sessions SET apagar_apos = ? WHERE user_id = ?", Date.now() + D, c.uid);
  const id = await pedir(c, categoria("exames")), r = await apagar(c, id);
  assert.deepEqual([r.status, r.data.code], [403, "passkey_nova"], r.text);
  assert.match(r.data.error, /a partir de \d\d\/\d\d às \d\d:\d\d.*Privacidade/);
  assert.deepEqual([pedido(c.env, id).estado, contar(c.env, "health_exam", c.uid)], ["aguardando_confirmacao", 1]);
});

// ---- junção com #565 (revisão por idade), #622 (export) e o espelho só do dono ----
const marcar = (c: C, uid = c.uid) => run(c.env, "UPDATE user SET em_revisao = 1 WHERE id = ?", uid);
const revisaoVencida = (c: C) => run(c.env, "INSERT INTO admin_log (user_id, acao, alvo, created_at) SELECT id, 'revisao_aberta', ?, ? FROM user WHERE role = 'owner'", c.uid, Date.now() - 8 * D);
const existe = (c: C, uid = c.uid) => um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", uid).n as number;
const pelaAdm = (c: C) => as(c.env, c.d.cookie, "DELETE", `/api/account/people/${c.uid}/revisao`, { confirm: "APAGAR", semCopiaPendente: true });

test("revisão: a pessoa pede, confirma, consulta e desfaz a eliminação da CONTA, e nada mais do titular (ponta a ponta)", async () => {
  const c = await cenario();
  const velho = await pedir(c, categoria("dores")); // pedido de categoria aberto antes da marca
  marcar(c);
  for (const [m, p, body] of [["POST", P, categoria("exames")], ["POST", `${P}/${velho}/confirmar`, { palavra: "apagar" }]] as const) {
    const r = await as(c.env, c.ana.cookie, m, p, body);
    assert.deepEqual([r.status, r.data.code], [423, "conta_revisao"], `${m} ${p}: ${r.text}`);
  }
  assert.equal(contar(c.env, "pain", c.uid), 1);
  const { id } = await confirmar(c);
  assert.equal(pedido(c.env, id).estado, "em_carencia");
  const cookie = await sessao(c);
  const lista = await as(c.env, cookie, "GET", P);
  assert.deepEqual(lista.data.pedidos.map((p: any) => p.tipo), ["eliminar_conta"], lista.text);
  const conta = await as(c.env, cookie, "GET", "/api/account");
  assert.ok(conta.data.emRevisao && conta.data.carenciaAte, conta.text);
  // as duas travas: responde a da exclusão; exportar, ver o consentimento e desfazer seguem
  const barrada = await as(c.env, cookie, "GET", "/api/state");
  assert.deepEqual([barrada.status, barrada.data.code], [423, "conta_em_carencia"]);
  assert.equal((await as(c.env, cookie, "DELETE", "/api/account", { confirm: "APAGAR" })).status, 423);
  assert.equal((await as(c.env, cookie, "GET", "/api/account/export")).status, 200);
  assert.equal((await as(c.env, cookie, "GET", "/api/account/consents")).status, 200);
  assert.equal((await as(c.env, cookie, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  // desfeita a exclusão, a trava da revisão continua
  const depois = await as(c.env, cookie, "GET", "/api/state");
  assert.deepEqual([depois.status, depois.data.code], [423, "conta_revisao"]);
});

test("revisão: a administração apaga pela exclusão verificada (pedido, D1, R2), na hora", async () => {
  const c = await cenario();
  marcar(c); revisaoVencida(c);
  const r = await pelaAdm(c);
  assert.equal(r.status, 200, r.text);
  assert.equal(existe(c), 0);
  assert.equal([...c.env.MEDIA.m.keys()].filter((k: any) => String(k).includes(c.uid)).length, 0);
  const p = um(c.env, "SELECT * FROM pedido_titular WHERE tipo = 'eliminar_conta'");
  assert.deepEqual([p.estado, p.verificacao, p.user_id, p.codigo], ["comprovado", "ok", null, null]);
  assert.ok(JSON.parse(p.contagens).user === 1 && JSON.parse(p.contagens).r2 === 1, p.contagens);
  assert.ok(diario(c.env).includes(`executando ${p.id}`));
});

test("revisão: a administração reaproveita o pedido em carência; sem o executor ligado, recusa e nada muda", async () => {
  const c = await cenario();
  const { id } = await confirmar(c);
  marcar(c); revisaoVencida(c);
  c.env.TITULAR_EXECUTOR = "restauracao";
  const nao = await pelaAdm(c);
  assert.deepEqual([nao.status, nao.data.code, existe(c)], [503, "exclusao_indisponivel", 1], nao.text);
  assert.equal(um(c.env, "SELECT deleted_at FROM user WHERE id = ?", c.uid).deleted_at, null);
  c.env.TITULAR_EXECUTOR = "1";
  assert.equal((await pelaAdm(c)).status, 200);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM pedido_titular WHERE tipo = 'eliminar_conta'").n, 1);
  assert.equal(pedido(c.env, id).estado, "comprovado");
});

test("revisão e carência: cada caminho sem pedido respeita as duas travas", async () => {
  const c = await cenario();
  const t = (await as(c.env, c.ana.cookie, "POST", "/api/account/tokens", { label: "ia" })).data.token as string;
  const mcp = () => call(c.env, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" }, headers: { ...ip(), Authorization: `Bearer ${t}` } });
  assert.equal((await mcp()).status, 200);
  marcar(c);
  assert.equal((await mcp()).data.error.data.code, "conta_revisao");
  await confirmar(c);
  assert.equal((await mcp()).data.error.data.code, "conta_em_carencia");
});

test("carência: a correção \"era um erro\" é barrada no app e no MCP, e a medição não conta a conta", async () => {
  const c = await cenario();
  const t = (await as(c.env, c.ana.cookie, "POST", "/api/account/tokens", { label: "ia" })).data.token as string;
  await confirmar(c);
  const cookie = await sessao(c), antes = um(c.env, "SELECT data FROM profile WHERE user_id = ?", c.uid).data;
  for (const [p, body] of [["/api/profile", { data: { weightKg: 70 }, eraErro: ["peso"] }], ["/api/account/perfil", { pesoKg: 70, eraErro: ["peso"] }], ["/api/uso", { eventos: [] }]] as const) {
    const r = await as(c.env, cookie, p === "/api/uso" ? "POST" : "PATCH", p, body);
    assert.deepEqual([r.status, r.data.code], [423, "conta_em_carencia"], p);
  }
  const r = await call(c.env, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "ciclo_perfil_atualizar", arguments: { perfil: { weightKg: 70 }, eraErro: ["peso"] } } }, headers: { ...ip(), Authorization: `Bearer ${t}` } });
  assert.equal(r.status, 423, r.text);
  assert.equal(um(c.env, "SELECT data FROM profile WHERE user_id = ?", c.uid).data, antes);
});

test("medidas: a prévia da correção (MCP) com o peso informado sai junto", async () => {
  const c = await cenario();
  run(c.env, "INSERT INTO mcp_previa (user_id, token_hash, kind, payload, created_at, expires_at) VALUES (?, ?, 'treino_corrigir', ?, 1, 2)", c.uid, "a".repeat(64), JSON.stringify({ args: { perfil: { weightKg: 70 } } }));
  const { id } = await confirmar(c, categoria("medidas"));
  assert.deepEqual([pedido(c.env, id).estado, contar(c.env, "mcp_previa", c.uid)], ["comprovado", 0]);
});

test("1º lote é sinal explícito: a retomada não zera o peso digitado de novo, e ele conta como sobra", async (t) => {
  logs(t);
  const c = await cenario(), id = await loteFalho(c, "medidas", "measurement");
  run(c.env, "UPDATE user SET peso_kg = 80 WHERE id = ?", c.uid);
  await rodarTitular(c.env, Date.parse("2020-01-01")); // o relógio não decide o que é 1º lote
  run(c.env, "UPDATE pedido_titular SET reservado_ate = NULL WHERE id = ?", id);
  await rodarTitular(c.env, Date.now() + H);
  assert.equal(um(c.env, "SELECT peso_kg FROM user WHERE id = ?", c.uid).peso_kg, 80);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).verificacao], ["falhou", "sobrou"]);
});

test("profile_history gravado depois da confirmação com o valor antigo conta como sobra", async (t) => {
  logs(t);
  const c = await cenario(), id = await loteFalho(c, "exames", "health_exam");
  assert.ok(id);
  const dores = await loteFalho(c, "dores", "pain");
  run(c.env, "INSERT INTO profile_history (user_id, data, created_at) SELECT user_id, data, ? FROM profile WHERE user_id = ?", Date.now() + 60_000, c.uid);
  run(c.env, "UPDATE profile SET data = json_remove(data, '$.saude', '$.mobility') WHERE user_id = ?", c.uid);
  await rodarTitular(c.env, Date.now() + H);
  assert.deepEqual([pedido(c.env, dores).estado, pedido(c.env, dores).verificacao], ["falhou", "sobrou"]);
});

test("espelho: só a conta de treino do dono pode ser marcada; desligar vale para qualquer uma", async () => {
  const c = await cenario();
  const por = (autorizado: boolean) => as(c.env, c.d.cookie, "PUT", `/api/account/people/${c.uid}/espelho`, { autorizado });
  const nao = await por(true);
  assert.deepEqual([nao.status, nao.data.code], [403, "espelho_so_dono"], nao.text);
  assert.equal((await por(false)).status, 200);
  c.env.OWNER_EMAIL = undefined;
  assert.equal((await por(true)).status, 403, "sem o e-mail configurado, nenhuma");
  doDono(c.env, c.uid);
  assert.equal((await por(true)).status, 200);
});

test("medição: conta em exclusão ou em revisão não entra nas pessoas ativas", async () => {
  const c = await cenario({ textosLegais: PUBLICADOS });
  for (let i = 0; i < 6; i++) run(c.env, "INSERT INTO user (id, email, created_at, last_seen_at) VALUES (?, ?, 1, 1)", `ativa-${i}`, `ativa-${i}@exemplo.com`);
  const agora = Date.now(), ativas = () => um(c.env, "SELECT MAX(pessoas) AS n FROM uso_agregado WHERE evento = 'pessoas_ativas'").n;
  run(c.env, "UPDATE user SET last_seen_at = ? WHERE role = 'user'", agora);
  await confirmar(c);
  marcar(c, "ativa-0");
  run(c.env, "UPDATE user SET last_seen_at = ? WHERE role = 'user'", agora);
  aceitarTodos(c.env); // #633 só conta quem aceitou os textos em vigor
  await rodarUso(c.env, agora);
  assert.equal(ativas(), 5, "são 7 contas de treino: saem a que está em exclusão e a em revisão");
});

// ---- revisão do Codex no PR #634 ----
/** Roda `antes` uma vez, na hora em que o SQL com `trecho` é preparado (o que aconteceu "no meio" da requisição). */
function noMeio(env: any, trecho: string, antes: () => void) {
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql: string) => { if (sql.includes(trecho)) { env.DB.prepare = prepare; antes(); } return prepare(sql); };
}

test("634.1 desfazer só responde sucesso com o diário gravado; enquanto grava, o executor não reivindica", async (t) => {
  logs(t);
  const c = await cenario(), { id } = await confirmar(c), cookie = await sessao(c);
  vencer(c, id);
  const put = c.env.MEDIA.put;
  let pegou: boolean | null = null;
  c.env.MEDIA.put = async () => { pegou = await executarPedido(c.env, id); throw new Error("R2 fora do ar (fictício)"); };
  const nao = await as(c.env, cookie, "POST", `${P}/${id}/desfazer`, {});
  assert.deepEqual([nao.status, nao.data.code, pedido(c.env, id).estado, pegou], [503, "tente_de_novo", "em_carencia", false], nao.text);
  assert.equal(pedido(c.env, id).reservado_ate, null, "a reserva é solta");
  c.env.MEDIA.put = put;
  assert.equal((await as(c.env, cookie, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  assert.deepEqual([pedido(c.env, id).estado, diario(c.env)], ["cancelado", [`cancelado ${id}`]]);
});

test("634.2 sem o binding de arquivos o executor se recusa a rodar: nada é apagado nem comprovado", async (t) => {
  const l = logs(t), c = await cenario(), m = c.env.MEDIA;
  c.env.MEDIA = undefined;
  const cat = await apagar(c, await pedir(c, categoria("midia")));
  assert.deepEqual([cat.status, cat.data.code], [503, "exclusao_indisponivel"], cat.text);
  const daConta = await pedir(c), recusa = await apagar(c, daConta);
  assert.deepEqual([recusa.status, pedido(c.env, daConta).estado], [503, "aguardando_confirmacao"], "a conta também: ela ficaria travada sem sair");
  c.env.MEDIA = m;
  const { id } = await confirmar(c);
  c.env.MEDIA = undefined; // o binding sumiu depois
  vencer(c, id);
  assert.equal(await rodarTitular(c.env), 0);
  assert.deepEqual([pedido(c.env, id).estado, contar(c.env, "media", c.uid)], ["em_carencia", 1]);
  assert.ok(l.includes("titular_sem_media"), l.join());
  c.env.MEDIA = m;
  await rodarTitular(c.env);
  assert.equal(pedido(c.env, id).estado, "comprovado");
});

test("634.3 o que outro aparelho salva entre a confirmação e o lote fica", async () => {
  const c = await cenario();
  c.env.DB.raw.exec(`CREATE TRIGGER outro AFTER UPDATE OF tentativas ON pedido_titular BEGIN
    INSERT INTO pain (user_id, region, intensity, context, created_at) VALUES (NEW.user_id, 'lombar', 1, 'outro aparelho', NEW.executar_em + 1); END`);
  const { id } = await confirmar(c, categoria("dores"));
  assert.equal(pedido(c.env, id).estado, "comprovado");
  assert.deepEqual(c.env.DB.raw.prepare("SELECT context FROM pain WHERE user_id = ?").all(c.uid).map((r: any) => r.context), ["outro aparelho"]);
});

test("634.4 Worker parado entre o lote e o registro da falha: a retomada confere o D1 de novo", async (t) => {
  logs(t);
  const c = await cenario(), prepare = c.env.DB.prepare.bind(c.env.DB);
  c.env.DB.raw.exec(`CREATE TRIGGER sobra AFTER DELETE ON pain BEGIN
    INSERT INTO pain (user_id, region, intensity, context, created_at) VALUES (OLD.user_id, 'lombar', 1, 'sobra', 1); END`);
  c.env.DB.prepare = (sql: string) => { if (sql.includes("SET estado = CASE WHEN ?3")) throw new Error("parou (fictício)"); return prepare(sql); };
  const { id } = await confirmar(c, categoria("dores"));
  c.env.DB.prepare = prepare;
  await rodarTitular(c.env, Date.now() + H);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).verificacao], ["falhou", "sobrou"]);
});

test("634.5 restauração para antes da confirmação, com os 10 min já vencidos: o diário reaplica antes de expirar", async (t) => {
  logs(t);
  const c = await cenario(), id = await pedir(c);
  await c.env.MEDIA.put(chaveDoDiario({ id, tipo: "eliminar_conta", categoria: null, estado: "executando", dia: new Date().toISOString().slice(0, 10) }), "");
  await rodarTitular(c.env, Date.now() + H);
  assert.deepEqual([pedido(c.env, id).estado, existe(c)], ["comprovado", 0]);
});

test("634.5 em modo restauracao nada expira antes da reconciliação; o já expirado sem a pessoa levanta o alerta", async (t) => {
  const l = logs(t), c = await cenario({ TITULAR_EXECUTOR: "restauracao" }), id = await pedir(c);
  run(c.env, "UPDATE pedido_titular SET expira_em = ? WHERE id = ?", Date.now() - 1000, id);
  await rodarTitular(c.env, Date.now()); // a rodada chama `expirarVencidos`
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id], ["aguardando_confirmacao", c.uid]);
  run(c.env, "UPDATE pedido_titular SET estado = 'expirado', user_id = NULL WHERE id = ?", id);
  await c.env.MEDIA.put(chaveDoDiario({ id, tipo: "eliminar_conta", categoria: null, estado: "executando", dia: new Date().toISOString().slice(0, 10) }), "");
  await rodarTitular(c.env, Date.now() + H);
  assert.ok(l.includes("titular_diario_sem_pedido 1"), l.join());
});

test("634.6 conta apagada com categoria que nunca rodou: o registro da categoria fecha e sai da pessoa", async (t) => {
  logs(t);
  const c = await cenario(), id = await loteFalho(c, "dores", "pain");
  assert.equal(await deleteAccount(c.env, c.uid), true);
  await rodarTitular(c.env, Date.now() + 3 * H);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id], ["comprovado", null]);
});

test("634.8 passkey removida entre a verificação e a sessão: nem o login nem o Face ID de novo abrem sessão", async () => {
  const c = await cenario(), tirar = () => run(c.env, "DELETE FROM passkeys WHERE user_id = ?", c.uid);
  run(c.env, "UPDATE passkeys SET apagar_apos = ? WHERE user_id = ?", Date.now() + D, c.uid);
  const guardada = { ...um(c.env, "SELECT * FROM passkeys WHERE user_id = ?", c.uid) };
  const repor = () => run(c.env, `INSERT INTO passkeys (${Object.keys(guardada).join(", ")}) VALUES (${Object.keys(guardada).map(() => "?").join(", ")})`, ...Object.values(guardada));
  const sessoes = () => contar(c.env, "sessions", c.uid);
  const antes = sessoes();
  noMeio(c.env, "INSERT INTO sessions", tirar);
  const login = await entrar(c.env, c.ana.auth);
  assert.deepEqual([login.status, login.data.code, sessoes()], [401, "entrar", antes], login.text);
  repor();
  const opt = await as(c.env, c.ana.cookie, "POST", "/auth/reauth/options", {});
  const credential = await assinar(c.ana.auth, { ...ORIGEM, challenge: opt.data.options.challenge });
  noMeio(c.env, "INSERT INTO sessions", tirar);
  const de_novo = await as(c.env, c.ana.cookie, "POST", "/auth/reauth", { challengeId: opt.data.challengeId, credential });
  assert.equal(de_novo.status, 401, de_novo.text);
  assert.equal(cookieDe(de_novo).includes("="), false);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND apagar_apos IS NULL AND reauth_at >= ?", c.uid, Date.now() - 100).n, 0);
});

test("634.9 o botão da administração não solta a reserva de um dia de quem acabou de reivindicar", async (t) => {
  logs(t);
  const c = await cenario();
  marcar(c);
  const { id } = await confirmar(c), t0 = Date.now();
  run(c.env, "UPDATE pedido_titular SET estado = 'executando', tentativas = 6, reservado_ate = ? WHERE id = ?", t0 + NOVA_TENTATIVA_FALHA_MS, id);
  assert.equal(await eliminarPelaAdministracao(c.env, c.uid, t0 + 60_000), false);
  assert.deepEqual([pedido(c.env, id).tentativas, existe(c)], [6, 1]);
  assert.equal(await eliminarPelaAdministracao(c.env, c.uid, t0 + 11 * 60_000), true, "passados 10 min é espera, e o botão tenta");
});

test("634.10 cópia atualizada entre a escolha e o lote da limpeza não é apagada", async (t) => {
  logs(t);
  const e = await espelho();
  try {
    assert.equal(await rodarEspelhoSemanal(e.stg, Date.now()), "ok");
    run(e.stg, "UPDATE espelho_conta SET ok_at = ?", Date.now() - 15 * D);
    const batch = e.stg.DB.batch.bind(e.stg.DB);
    e.stg.DB.batch = async (st: any) => { e.stg.DB.batch = batch; run(e.stg, "UPDATE espelho_conta SET ok_at = ?", Date.now()); return batch(st); };
    await apagarCopiasDoEspelho(e.stg, Date.now());
    assert.ok(contar(e.stg, "measurement", e.uidStg) > 0);
    assert.ok(um(e.stg, "SELECT ok_at FROM espelho_conta WHERE user_id = ?", e.uidStg).ok_at);
  } finally { e.restaurar(); }
});

test("634.7 marca antiga em conta que não é a do dono: a produção recusa e o staging apaga a cópia pela limpeza que já existe", async (t) => {
  logs(t);
  const e = await espelho();
  try {
    assert.equal(await rodarEspelhoSemanal(e.stg, Date.now()), "ok");
    e.prod.OWNER_EMAIL = "outra@exemplo.com";
    const cookie = (await entrar(e.prod, e.a.auth)).cookie;
    assert.equal((await as(e.prod, cookie, "GET", "/api/account/espelho-token")).data.autorizado, false);
    assert.equal((await as(e.prod, cookie, "POST", "/api/account/espelho-token", {})).status, 403);
    assert.equal(await rodarEspelhoSemanal(e.stg, Date.now()), "nao_autorizado");
    assert.equal(contar(e.stg, "measurement", e.uidStg), 0);
    assert.equal(um(e.prod, "SELECT espelho_autorizado FROM user WHERE id = ?", e.uid).espelho_autorizado, 1, "a marca não é apagada sozinha");
  } finally { e.restaurar(); }
});

test("634.7 no staging a marca antiga de outra conta não recebe cópia", async (t) => {
  logs(t);
  const e = await espelho();
  try {
    e.stg.OWNER_EMAIL = "outra@exemplo.com";
    assert.equal(await rodarEspelhoSemanal(e.stg, Date.now()), "destino");
    assert.equal(contar(e.stg, "measurement", e.uidStg), 0);
  } finally { e.restaurar(); }
});

test("634.A revisão: o pedido nasce no mesmo lote do deleted_at, e o cron termina sozinho", async (t) => {
  logs(t);
  const c = await cenario();
  marcar(c); revisaoVencida(c);
  noMeio(c.env, "SET reservado_ate = NULL WHERE user_id", () => { throw new Error("parou (fictício)"); });
  assert.equal((await pelaAdm(c)).status, 500);
  assert.ok(um(c.env, "SELECT deleted_at FROM user WHERE id = ?", c.uid).deleted_at);
  await rodarTitular(c.env);
  assert.equal(existe(c), 0);
});

// ---- lote final do PR #634 ----
const dormir = (ms: number) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

test("634b teto do 1º lote pelo relógio do banco: 1,5 s de demora não apaga o que outro aparelho salvou no meio", async () => {
  const c = await cenario();
  noMeio(c.env, "SET estado = 'executado', contagens", () => {
    dormir(1500);
    run(c.env, "INSERT INTO pain (user_id, region, intensity, context, created_at) VALUES (?, 'lombar', 1, 'no meio', ?)", c.uid, Date.now());
  });
  const { id } = await confirmar(c, categoria("dores"));
  assert.equal(pedido(c.env, id).estado, "comprovado");
  assert.deepEqual(c.env.DB.raw.prepare("SELECT context FROM pain WHERE user_id = ?").all(c.uid).map((r: any) => r.context), ["no meio"]);
});

test("634b a foto enviada durante a demora fica: linha e arquivo", async () => {
  const c = await cenario(), chave = `u/${c.uid}/no-meio`;
  noMeio(c.env, "SELECT r2_key FROM media WHERE user_id = ?1 AND (created_at", () => {
    dormir(1500);
    run(c.env, "INSERT INTO media (user_id, id, kind, r2_key, mime, bytes, created_at) VALUES (?, 'midia-no-meio', 'foto', ?, 'image/png', 1, ?)", c.uid, chave, Date.now());
    c.env.MEDIA.m.set(chave, new Uint8Array([1]));
  });
  const { id } = await confirmar(c, categoria("midia"));
  assert.equal(pedido(c.env, id).estado, "comprovado");
  assert.equal(contar(c.env, "media", c.uid), 1);
  assert.deepEqual([...c.env.MEDIA.m.keys()].filter((k: any) => k.includes(c.uid)), [chave]);
});

test("634b o registro da administração entra no lote do deleted_at: o cron no meio não deixa o id voltar", async (t) => {
  logs(t);
  const c = await cenario();
  marcar(c); revisaoVencida(c);
  const batch = c.env.DB.batch.bind(c.env.DB);
  c.env.DB.batch = async (l: any[]) => {
    const marcou = l.some((st) => st.sql.startsWith("UPDATE user SET deleted_at"));
    const r = await batch(l);
    if (marcou) { c.env.DB.batch = batch; await rodarTitular(c.env); }
    return r;
  };
  await pelaAdm(c);
  assert.equal(existe(c), 0);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM admin_log WHERE alvo = ?", c.uid).n, 0);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM admin_log WHERE acao = 'revisao_apagada'").n, 1);
});

test("634b desfazer: o cron aplica o diário antes da escrita e a resposta segue 200", async () => {
  const c = await cenario(), { id } = await confirmar(c), cookie = await sessao(c), put = c.env.MEDIA.put;
  c.env.MEDIA.put = async (...a: unknown[]) => { c.env.MEDIA.put = put; await put.apply(c.env.MEDIA, a); await rodarTitular(c.env); };
  const r = await as(c.env, cookie, "POST", `${P}/${id}/desfazer`, {});
  assert.deepEqual([r.status, r.data.pedido?.estado], [200, "cancelado"], r.text);
  assert.equal((await as(c.env, cookie, "POST", `${P}/${id}/desfazer`, {})).status, 200, "o toque repetido também");
});

test("634b a produção mandou apagar: a cópia sai mesmo que outra tenha terminado no meio", async (t) => {
  logs(t);
  const e = await espelho();
  try {
    assert.equal(await rodarEspelhoSemanal(e.stg, Date.now()), "ok");
    const batch = e.stg.DB.batch.bind(e.stg.DB);
    e.stg.DB.batch = async (st: any) => { e.stg.DB.batch = batch; run(e.stg, "UPDATE espelho_conta SET ok_at = ?", Date.now() + 5); return batch(st); };
    await apagarCopiasDoEspelho(e.stg, Date.now(), true);
    assert.equal(contar(e.stg, "measurement", e.uidStg), 0);
    assert.equal(um(e.stg, "SELECT ok_at FROM espelho_conta WHERE user_id = ?", e.uidStg).ok_at, null);
  } finally { e.restaurar(); }
});
