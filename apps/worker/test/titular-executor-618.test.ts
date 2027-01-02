// #618 Executor da eliminação (docs/18 §4.2, §5 e §6.2): reivindicação única, D1 antes do R2, verificação com sobra proposital,
// falha e nova tentativa, categorias, diário externo, restauração simulada e retenção. Contas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARENCIA_MS, CATEGORIAS, RETENCAO_PEDIDO_MS, TABELAS_DA_CATEGORIA, TENTATIVAS_MAX, lerChaveDoDiario, perfilSemCategoria, soDia, type Categoria } from "@ciclo/core";
import { USER_TABLES } from "../src/db.ts";
import { modoExecutor, purgarRegistros, rodarTitular } from "../src/titular-executor.ts";
import { pseudonimoDe } from "../src/uso.ts";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, entrar, envConta, ip } from "./conta-helpers.ts";
import { semear } from "./titular-semear.ts";

const P = "/api/titular/pedidos", H = 3600_000;
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const todos = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).all(...a).map((r: any) => ({ ...r }));
const um = (env: any, sql: string, ...a: unknown[]) => todos(env, sql, ...a)[0];
const pedido = (env: any, id: string) => um(env, "SELECT * FROM pedido_titular WHERE id = ?", id);
const contar = (env: any, tabela: string, uid: string) => um(env, `SELECT COUNT(*) AS n FROM ${tabela} WHERE user_id = ?`, uid).n as number;
const doR2 = (env: any, uid: string) => [...env.MEDIA.m.keys()].filter((k: string) => k.includes(uid));
/** Só os arquivos da conta, sem os marcadores de órfão (vazios, que a limpeza tira). */
const arquivos = (env: any, uid: string) => doR2(env, uid).filter((k) => !(k as string).startsWith("orfaos/"));
const diario = (env: any) => [...env.MEDIA.m.keys()].map((k) => lerChaveDoDiario(k as string)).filter(Boolean);
/** Retrato de uma conta: cada tabela dela e os objetos do R2 (para provar que a outra não mudou). */
const retrato = (env: any, uid: string) => JSON.stringify([...USER_TABLES.filter((t) => t !== "rate_limit" && t !== "sessions").map((t) => todos(env, `SELECT * FROM ${t} WHERE user_id = ?`, uid).map((l: any) => JSON.stringify(l)).sort()), arquivos(env, uid)]);
/** Onde o texto ainda aparece, em qualquer coluna de qualquer tabela. */
const ondeAparece = (env: any, texto: string) => todos(env, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'busca_%' AND name NOT LIKE 'sqlite%'")
  .filter((t: any) => JSON.stringify(todos(env, `SELECT * FROM ${t.name}`)).includes(texto)).map((t: any) => t.name);

async function cenario(extra: Record<string, unknown> = {}) {
  const env = envConta({ TITULAR_EXECUTOR: "1", ...extra }), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Canaria"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const id = async (c: { cookie: string }) => (await as(env, c.cookie, "GET", "/api/account")).data.account.id as string;
  const uid = await id(ana), uidBia = await id(bia), admin = await id(d);
  semear(env, uid, "ana-canario");
  semear(env, uidBia, "bia");
  return { env, d, ana, bia, uid, uidBia, admin };
}
type C = Awaited<ReturnType<typeof cenario>>;
async function confirmar(c: C, conta: { cookie: string }, corpo: Record<string, unknown> = { tipo: "eliminar_conta" }) {
  const id = (await as(c.env, conta.cookie, "POST", P, corpo)).data.pedido.id as string;
  const r = await as(c.env, conta.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 200, r.text);
  return { id, r };
}
/** Depois da carência. */
const vencido = (env: any, id: string) => (pedido(env, id).executar_em as number) + 1;
const naTrava = (env: any, sql: string) => env.DB.raw.exec(sql);

test("conta: nada da pessoa sobra em tabela nenhuma nem no R2; o registro fica sem ela, verificado; a outra conta intacta", async () => {
  const c = await cenario();
  const email = um(c.env, "SELECT email FROM user WHERE id = ?", c.uid).email as string;
  c.env.DB.raw.prepare("INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos) VALUES (?, '2026-12-01', 'hoje', 1, 1)").run(await pseudonimoDe("ciclo-uso-dev", c.uid));
  assert.ok(um(c.env, "SELECT COUNT(*) AS n FROM admin_log WHERE alvo IN (SELECT id FROM invites WHERE used_by = ?)", c.uid).n > 0, "a administração fala desta conta");
  const antesBia = retrato(c.env, c.uidBia);
  const { id } = await confirmar(c, c.ana);
  assert.equal(await rodarTitular(c.env, Date.now()), 0, "dentro da carência nada roda");
  const quando = vencido(c.env, id);
  assert.equal(await rodarTitular(c.env, quando), 1);
  const p = pedido(c.env, id);
  assert.deepEqual([p.estado, p.user_id, p.verificacao, p.reservado_ate, p.encerrado_em], ["comprovado", null, "ok", null, soDia(quando)]);
  for (const k of ["criado_em", "expira_em", "confirmado_em", "executar_em"]) assert.equal(p[k], soDia(p[k]), k);
  const n = JSON.parse(p.contagens);
  assert.deepEqual([n.user, n.session, n.media, n.r2, n.uso_detalhado], [1, 1, 1, 1, 1]);
  assert.ok(Object.values(n).every((v) => typeof v === "number"), "só números");
  for (const texto of [c.uid, email, "ana-canario", "Ana Canaria"]) assert.deepEqual(ondeAparece(c.env, texto), [], texto);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM uso_detalhado").n, 0);
  assert.deepEqual(doR2(c.env, c.uid), []);
  assert.deepEqual(diario(c.env).map((e) => [e!.id, e!.estado, e!.tipo]), [[id, "executando", "eliminar_conta"]]);
  assert.equal(retrato(c.env, c.uidBia), antesBia, "a outra conta não muda");
  assert.equal((await as(c.env, c.bia.cookie, "GET", "/api/account")).status, 200);
});

test("falha no meio do lote do D1: nada some (linha nem arquivo), o pedido não avança e a hora seguinte refaz", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  const quando = vencido(c.env, id), antes = retrato(c.env, c.uid);
  naTrava(c.env, "CREATE TRIGGER falha BEFORE DELETE ON measurement BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END");
  await rodarTitular(c.env, quando);
  assert.equal(retrato(c.env, c.uid), antes);
  assert.ok(c.env.MEDIA.m.has(`u/${c.uid}/m1`), "nenhum arquivo apagado");
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).tentativas, pedido(c.env, id).contagens], ["executando", 1, null]);
  assert.equal(await rodarTitular(c.env, quando + 60_000), 0, "não insiste antes da hora");
  naTrava(c.env, "DROP TRIGGER falha");
  await rodarTitular(c.env, quando + H);
  assert.equal(pedido(c.env, id).estado, "comprovado");
  assert.deepEqual(doR2(c.env, c.uid), []);
});

test("R2 falha depois do D1: fica `executado` (nunca comprovado sem verificar), com o marcador; a próxima passada termina", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  const quando = vencido(c.env, id), apagar = c.env.MEDIA.delete;
  c.env.MEDIA.delete = async () => { throw new Error("r2 fora"); };
  await rodarTitular(c.env, quando);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id], ["executado", c.uid]);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uid).n, 0);
  assert.ok(c.env.MEDIA.m.has(`orfaos/u/${c.uid}/m1`), "o marcador segue valendo");
  const n = pedido(c.env, id).contagens;
  c.env.MEDIA.delete = apagar;
  await rodarTitular(c.env, quando + H);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).contagens], ["comprovado", n], "as contagens são as de antes de apagar");
  assert.deepEqual(doR2(c.env, c.uid), []);
});

test("dois crons ao mesmo tempo: um só reivindica", async () => {
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  const quando = vencido(c.env, id);
  assert.deepEqual((await Promise.all([rodarTitular(c.env, quando), rodarTitular(c.env, quando)])).sort(), [0, 1]);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).tentativas], ["comprovado", 1]);
});

test("desfazer contra o cron: quem escreve primeiro vence, e o outro não faz nada", async () => {
  for (const vencedor of ["cron", "desfazer"] as const) {
    const c = await cenario();
    const { id } = await confirmar(c, c.ana);
    const ck = (await entrar(c.env, c.ana.auth)).cookie, depois = vencido(c.env, id);
    // o outro entra entre a leitura e a escrita de quem começou
    let entrou: Promise<unknown> | null = null;
    const outro = async () => { entrou = vencedor === "cron" ? rodarTitular(c.env, depois) : as(c.env, ck, "POST", `${P}/${id}/desfazer`, {}); await entrou; };
    if (vencedor === "cron") {
      // a 1ª escrita do desfazer é a reserva: antes dela o cron ainda passa na frente
      const real = c.env.DB.prepare.bind(c.env.DB);
      c.env.DB.prepare = (sql: string) => {
        const st = real(sql);
        if (entrou || !sql.startsWith("UPDATE pedido_titular SET reservado_ate = ?3")) return st;
        return { bind: (...a: unknown[]) => ({ run: async () => { await outro(); return st.bind(...a).run(); } }) };
      };
    } else {
      const real = c.env.DB.prepare.bind(c.env.DB);
      c.env.DB.prepare = (sql: string) => {
        const st = real(sql);
        if (entrou || !sql.startsWith("UPDATE pedido_titular SET reservado_ate = CASE")) return st;
        return { bind: (...a: unknown[]) => ({ first: async () => { await outro(); return st.bind(...a).first(); } }) };
      };
    }
    if (vencedor === "cron") {
      const r = await as(c.env, ck, "POST", `${P}/${id}/desfazer`, {});
      assert.deepEqual([r.status, r.data.code], [409, "sem_volta"], r.text);
      assert.equal(pedido(c.env, id).estado, "comprovado");
      assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uid).n, 0);
    } else {
      await rodarTitular(c.env, depois);
      assert.ok(entrou, "o desfazer entrou na janela");
      assert.equal(pedido(c.env, id).estado, "cancelado");
      assert.equal(contar(c.env, "session", c.uid), 1, "nada apagado");
      assert.deepEqual(diario(c.env).map((e) => e!.estado), ["cancelado"]);
    }
  }
});

test("sobra proposital (convite e admin_log): `falhou`, alerta uma vez só com o id; a rotina refaz até comprovar", async (t) => {
  const logs: string[] = [];
  t.mock.method(console, "error", (...a: unknown[]) => { logs.push(a.join(" ")); });
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  const quando = vencido(c.env, id);
  naTrava(c.env, "PRAGMA foreign_keys = OFF"); // sem as chaves estrangeiras, para a sobra conseguir existir
  naTrava(c.env, `CREATE TRIGGER volta AFTER DELETE ON user BEGIN
    INSERT INTO invites (code_hash, id, created_by, email, created_at, expires_at, used_by, used_at) VALUES ('${"a".repeat(64)}', 'i-sobra', '${c.admin}', 'sobra@exemplo.com', 1, 2, OLD.id, 1);
    INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES ('${c.admin}', 'convite_criado', OLD.id, 1); END`);
  await rodarTitular(c.env, quando);
  const p = pedido(c.env, id);
  assert.deepEqual([p.estado, p.verificacao, p.user_id], ["falhou", "sobrou", c.uid], "nunca comprovado com sobra");
  assert.deepEqual(logs, [`titular_falhou ${id}`]);
  const adm = (await entrar(c.env, c.d.auth)).cookie;
  assert.equal((await as(c.env, adm, "GET", "/api/account/people")).data.pedidosAtrasados, 0, "o relógio do teste não passou do prazo");
  assert.equal(await rodarTitular(c.env, quando + 60_000), 0, "não insiste antes da hora");
  naTrava(c.env, "DROP TRIGGER volta");
  assert.equal(await rodarTitular(c.env, quando + H), 1, "nas primeiras, de hora em hora");
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id, pedido(c.env, id).verificacao], ["comprovado", null, "ok"]);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM invites WHERE id = 'i-sobra'").n, 0);
  assert.deepEqual(ondeAparece(c.env, c.uid), []);
  assert.equal(logs.length, 1);
});

test(`${TENTATIVAS_MAX} tentativas com erro: falhou; continua tentando 1×/dia sem repetir o alerta`, async (t) => {
  const logs: string[] = [];
  t.mock.method(console, "error", (...a: unknown[]) => { logs.push(a.join(" ")); });
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  let quando = vencido(c.env, id);
  naTrava(c.env, "CREATE TRIGGER falha BEFORE DELETE ON measurement BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END");
  for (let i = 1; i <= TENTATIVAS_MAX; i++, quando += H) {
    await rodarTitular(c.env, quando);
    assert.equal(pedido(c.env, id).estado, i < TENTATIVAS_MAX ? "executando" : "falhou", `tentativa ${i}`);
  }
  await rodarTitular(c.env, quando + 24 * H);
  assert.equal(pedido(c.env, id).estado, "falhou");
  assert.equal(logs.filter((l) => l.startsWith("titular_falhou")).length, 1);
  for (const l of logs) for (const x of [c.uid, "Canaria", "@"]) assert.ok(!l.includes(x), l);
  assert.equal((await as(c.env, (await entrar(c.env, c.ana.auth)).cookie, "GET", "/api/state?date=2026-12-22")).status, 423, "segue bloqueada");
});

test("flag: desligada não reivindica nada; sem valor, só dev e teste ligam", async () => {
  assert.equal(modoExecutor({ MEDIA: {} } as any), "desligado", "produção");
  assert.equal(modoExecutor({ MEDIA: {}, ENVIRONMENT: "staging" } as any), "desligado");
  assert.equal(modoExecutor({ MEDIA: {}, DEV_NO_AUTH: "1" } as any), "ligado");
  assert.equal(modoExecutor({ MEDIA: {}, ENVIRONMENT: "test" } as any), "ligado");
  assert.equal(modoExecutor({ ENVIRONMENT: "test", TITULAR_EXECUTOR: "1" } as any), "desligado", "sem R2, nem ligado");
  const c = await cenario();
  // categoria já na fila (o executor desligado depois da confirmação): ninguém a reivindica
  const cat = (await as(c.env, c.ana.cookie, "POST", P, { tipo: "eliminar_categoria", categoria: "comida" })).data.pedido.id;
  c.env.DB.raw.prepare("UPDATE pedido_titular SET estado = 'executando', confirmado_em = ?, executar_em = ? WHERE id = ?").run(Date.now() + 8 * 86_400_000, Date.now() + 8 * 86_400_000, cat);
  const { id } = await confirmar(c, c.ana);
  c.env.TITULAR_EXECUTOR = "0"; // desligado depois da confirmação: desligado antes, a conta também é recusada (503)
  const antes = retrato(c.env, c.uid);
  assert.equal(await rodarTitular(c.env, vencido(c.env, id)), 0);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).tentativas, pedido(c.env, cat).estado, pedido(c.env, cat).tentativas], ["em_carencia", 0, "executando", 0]);
  assert.equal(retrato(c.env, c.uid), antes);
  assert.deepEqual(diario(c.env), []);
});

/** Tabelas que cada categoria esvazia e o que mais some. */
const FICA_NA_INBOX: Partial<Record<Categoria, string>> = { treinos: "p-treino", comida: "p-comida", dores: "p-dor", exames: "p-exame" };
for (const categoria of CATEGORIAS) {
  test(`categoria ${categoria}: roda logo ao confirmar, só o que é dela, só nesta conta`, async () => {
    const c = await cenario();
    const antesBia = retrato(c.env, c.uidBia);
    const perfil = JSON.parse(um(c.env, "SELECT data FROM profile WHERE user_id = ?", c.uid).data);
    const contagem = () => Object.fromEntries(USER_TABLES.map((t) => [t, contar(c.env, t, c.uid)]));
    const antes = contagem();
    const { id, r } = await confirmar(c, c.ana, { tipo: "eliminar_categoria", categoria });
    assert.equal(r.data.pedido.estado, "comprovado", r.text);
    const p = pedido(c.env, id);
    assert.deepEqual([p.estado, p.user_id, p.verificacao], ["comprovado", c.uid, "ok"], "a conta existe: fica em Meus pedidos");
    for (const t of TABELAS_DA_CATEGORIA[categoria]) assert.equal(contar(c.env, t, c.uid), 0, t);
    for (const t of ["profile", "profile_history"]) for (const l of todos(c.env, `SELECT data FROM ${t} WHERE user_id = ?`, c.uid)) assert.deepEqual(JSON.parse(l.data), perfilSemCategoria(perfil, categoria), t);
    const acao = FICA_NA_INBOX[categoria];
    if (acao) assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM inbox WHERE user_id = ? AND id = ?", c.uid, `ana-canario-${acao}`).n, 0, "o pedido da caixa daquele assunto");
    // o que é de outra categoria fica
    const esperadas = new Set([...TABELAS_DA_CATEGORIA[categoria], "inbox", "conversa_msg", "busca", "rate_limit", "conta_versao", "mcp_previa", "chat_proposta", "categoria_corte"]);
    for (const [t, n] of Object.entries(contagem())) if (!esperadas.has(t)) assert.equal(n, antes[t], `${t} não é de ${categoria}`);
    assert.equal(um(c.env, "SELECT versao FROM conta_versao WHERE user_id = ?", c.uid).versao >= 1, true, "o app recarrega");
    assert.equal(doR2(c.env, c.uid).length, categoria === "midia" ? 0 : 1);
    if (categoria === "medidas") {
      assert.deepEqual(um(c.env, "SELECT peso_kg, altura_cm FROM user WHERE id = ?", c.uid), { peso_kg: null, altura_cm: null });
      assert.equal(um(c.env, "SELECT weight_kg FROM checkin WHERE user_id = ?", c.uid).weight_kg, null);
      assert.deepEqual(um(c.env, "SELECT trend_kg_week, tdee, reason FROM diet_target_history WHERE user_id = ?", c.uid), { trend_kg_week: null, tdee: null, reason: "" });
    }
    if (categoria === "dores") assert.equal(um(c.env, "SELECT reason FROM exercise_skip WHERE user_id = ?", c.uid).reason, "outro");
    assert.equal(retrato(c.env, c.uidBia), antesBia, "a outra conta não muda");
  });
}

test("categoria: R2 falha → refaz só o R2, sem apagar o que a pessoa registrou depois; sobra no D1 → falhou", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await cenario();
  const apagar = c.env.MEDIA.delete;
  c.env.MEDIA.delete = async () => { throw new Error("r2 fora"); };
  const { id, r } = await confirmar(c, c.ana, { tipo: "eliminar_categoria", categoria: "midia" });
  assert.equal(r.data.pedido.estado, "executado", r.text);
  assert.equal(contar(c.env, "media", c.uid), 0);
  c.env.DB.raw.prepare("INSERT INTO media (user_id, id, kind, r2_key, mime, bytes, created_at) VALUES (?, 'm2', 'foto', ?, 'image/png', 3, ?)").run(c.uid, `u/${c.uid}/m2`, Date.now() + 1000);
  c.env.MEDIA.m.set(`u/${c.uid}/m2`, new Uint8Array([9]));
  c.env.MEDIA.delete = apagar;
  await rodarTitular(c.env, Date.now() + H);
  assert.equal(pedido(c.env, id).estado, "comprovado");
  assert.equal(contar(c.env, "media", c.uid), 1, "a foto nova fica");
  assert.deepEqual(doR2(c.env, c.uid), [`u/${c.uid}/m2`]);

  // food_nao_comi é apagada depois de food_log: o gatilho devolve uma linha que o lote já não apaga
  c.env.DB.raw.prepare("INSERT INTO meal_template (user_id, id, name, meal, text, created_at) VALUES (?, 'modelo-ficticio', 'x', 'almoco', 'x', 1)").run(c.uid);
  naTrava(c.env, `CREATE TRIGGER volta AFTER DELETE ON meal_template BEGIN INSERT INTO food_log (user_id, date, raw_text, created_at) VALUES (OLD.user_id, '2026-12-02', 'sobra', 1); END`);
  const comida = await confirmar(c, c.ana, { tipo: "eliminar_categoria", categoria: "comida" });
  assert.deepEqual([pedido(c.env, comida.id).estado, pedido(c.env, comida.id).user_id], ["falhou", c.uid]);
});

test("desfazer: entra no diário na hora (sem ele, não desfaz); o cron repõe o que sumir; o diário some em N + 7 dias", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  const ck = (await entrar(c.env, c.ana.auth)).cookie, put = c.env.MEDIA.put;
  c.env.MEDIA.put = async () => { throw new Error("r2 fora"); };
  assert.equal((await as(c.env, ck, "POST", `${P}/${id}/desfazer`, {})).status, 503, "sem o diário não se diz que desfez");
  c.env.MEDIA.put = put;
  assert.equal((await as(c.env, ck, "POST", `${P}/${id}/desfazer`, {})).status, 200);
  for (const k of [...c.env.MEDIA.m.keys()]) if (lerChaveDoDiario(k as string)) c.env.MEDIA.m.delete(k); // a entrada se perdeu
  await rodarTitular(c.env, Date.now());
  assert.deepEqual(diario(c.env).map((e) => [e!.id, e!.estado]), [[id, "cancelado"]]);
  await rodarTitular(c.env, Date.now() + 16 * 24 * H);
  assert.deepEqual(diario(c.env), []);
});

/** Cópia e volta do banco inteiro: a restauração do Time Travel, em miniatura. */
function copiarBanco(env: any) {
  const tabelas = todos(env, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'busca%' AND name NOT LIKE 'sqlite%' AND name != 'texto_legal'").map((t: any) => t.name as string);
  const copia = tabelas.map((t) => [t, todos(env, `SELECT * FROM ${t}`)] as const);
  return () => {
    env.DB.raw.exec("PRAGMA foreign_keys = OFF");
    for (const [t] of copia) env.DB.raw.exec(`DELETE FROM ${t}`);
    for (const [t, linhas] of copia) for (const l of linhas) env.DB.raw.prepare(`INSERT OR REPLACE INTO ${t} (${Object.keys(l).join(", ")}) VALUES (${Object.keys(l).map(() => "?").join(", ")})`).run(...Object.values(l));
    env.DB.raw.exec("PRAGMA foreign_keys = ON");
  };
}

test("restauração simulada: o diário reapaga a conta, mantém o desfeito e devolve a carência inteira a quem estava nela", async () => {
  const c = await cenario();
  const carla = await contaPorConvite(c.env, c.d.cookie, "Carla Fictícia");
  const apagada = (await confirmar(c, c.ana)).id, desfeita = (await confirmar(c, c.bia)).id, esperando = (await confirmar(c, carla)).id;
  const ck = (await entrar(c.env, c.bia.auth)).cookie;
  c.env.DB.raw.prepare("UPDATE pedido_titular SET executar_em = ? WHERE id = ?").run(Date.now(), apagada);
  const restaurar = copiarBanco(c.env);
  assert.equal((await as(c.env, ck, "POST", `${P}/${desfeita}/desfazer`, {})).status, 200);
  await rodarTitular(c.env, Date.now());
  assert.equal(pedido(c.env, apagada).estado, "comprovado");
  restaurar();
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uid).n, 1, "a conta ressuscitou");
  assert.equal(pedido(c.env, desfeita).estado, "em_carencia", "o desfazer foi desfeito");

  const agora = Date.now() + H;
  assert.equal(await rodarTitular({ ...c.env, TITULAR_EXECUTOR: "restauracao" }, agora), 0, "nesse modo nada é apagado");
  assert.deepEqual([pedido(c.env, apagada).estado, pedido(c.env, desfeita).estado, pedido(c.env, desfeita).user_id], ["executando", "cancelado", null]);
  assert.deepEqual([pedido(c.env, esperando).estado, pedido(c.env, esperando).executar_em], ["em_carencia", agora + CARENCIA_MS]);
  assert.equal(await rodarTitular(c.env, agora + H), 1);
  assert.equal(pedido(c.env, apagada).estado, "comprovado");
  assert.deepEqual(ondeAparece(c.env, c.uid), []);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uidBia).n, 1);
  assert.equal(pedido(c.env, esperando).estado, "em_carencia");
});

test("a dona que ganhou outras contas na carência: o pedido é cancelado (não fica presa) e nada é apagado", async () => {
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  c.env.DB.raw.exec("UPDATE user SET role = 'user' WHERE role = 'owner'");
  c.env.DB.raw.prepare("UPDATE user SET role = 'owner' WHERE id = ?").run(c.uid);
  await rodarTitular(c.env, vencido(c.env, id));
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id], ["cancelado", null]);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", c.uid).n, 1);
});

test("cron horário: expira os não confirmados de todas as contas e, 90 dias depois, o registro vira só o total por mês", async () => {
  const c = await cenario();
  const aberta = (await as(c.env, c.bia.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id;
  const cat = (await confirmar(c, c.ana, { tipo: "eliminar_categoria", categoria: "comida" })).id;
  const { id } = await confirmar(c, c.ana);
  const quando = vencido(c.env, id);
  const worker = (await import("../src/index.ts")).default as any;
  const espera: Promise<unknown>[] = [];
  await worker.scheduled({ cron: "* * * * *", scheduledTime: quando - (quando % H) + H }, c.env, { waitUntil: (p: Promise<unknown>) => espera.push(p) });
  await Promise.all(espera);
  assert.deepEqual([pedido(c.env, aberta).estado, pedido(c.env, id).estado, pedido(c.env, cat).estado], ["expirado", "comprovado", "comprovado"]);
  await purgarRegistros(c.env, pedido(c.env, cat).encerrado_em + RETENCAO_PEDIDO_MS - 1);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM pedido_titular").n, 3);
  await purgarRegistros(c.env, quando + RETENCAO_PEDIDO_MS + 86_400_000);
  await purgarRegistros(c.env, quando + RETENCAO_PEDIDO_MS + 86_400_000);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM pedido_titular").n, 0);
  assert.deepEqual(todos(c.env, "SELECT tipo, total FROM pedido_titular_total ORDER BY tipo"), [{ tipo: "eliminar_categoria", total: 1 }, { tipo: "eliminar_conta", total: 1 }]);
});

test("a dona cujo lote falhou e depois ganhou outras contas: nada foi apagado, então o pedido é cancelado", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await cenario();
  const { id } = await confirmar(c, c.ana);
  const quando = vencido(c.env, id);
  naTrava(c.env, "CREATE TRIGGER falha BEFORE DELETE ON measurement BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END");
  await rodarTitular(c.env, quando);
  naTrava(c.env, "DROP TRIGGER falha");
  c.env.DB.raw.exec("UPDATE user SET role = 'user' WHERE role = 'owner'");
  c.env.DB.raw.prepare("UPDATE user SET role = 'owner' WHERE id = ?").run(c.uid);
  await rodarTitular(c.env, quando + H);
  assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id], ["cancelado", null]);
  assert.equal((await as(c.env, c.bia.cookie, "GET", "/api/account")).status, 200);
  assert.equal(contar(c.env, "session", c.uid), 1);
});

test("#630 categoria apagada: a escrita que já esperava na fila de um aparelho não traz o peso de volta; a nova grava", async () => {
  const c = await cenario();
  const peso = () => JSON.parse(um(c.env, "SELECT data FROM profile WHERE user_id = ?", c.uid).data).weightKg;
  assert.ok(peso() > 0);
  const { r } = await confirmar(c, c.ana, { tipo: "eliminar_categoria", categoria: "medidas" });
  assert.equal(r.data.pedido.estado, "comprovado", r.text);
  assert.equal(peso(), undefined);
  const salvar = (extra: object) => as(c.env, c.ana.cookie, "PATCH", "/api/profile", { data: { weightKg: 81 }, de: { weightKg: null }, contaEsperada: c.uid, ...extra });
  await salvar({ espera: 3_600_000 });
  assert.equal(peso(), undefined, "a escrita de uma hora atrás é de antes do pedido");
  assert.equal((await salvar({})).status, 200);
  assert.equal(peso(), 81, "o que a pessoa informa depois vale");
});
