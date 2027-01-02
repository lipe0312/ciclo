// #622 Direitos do titular: "era um erro" corrige as cópias (app, Dados básicos e MCP, só a própria conta) e o export traz tudo que é da
// pessoa, com uma decisão por tabela e por coluna; segredo nunca sai. Worker real sobre D1 em memória. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { call, mcp } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";
import { EXPORT_CONTA, EXPORT_TABELAS, TABELAS_EXTRA_DO_EXPORT, USER_TABLES, deleteAccount } from "../src/db.ts";
import { marcaDoDia, pseudonimoDe } from "../src/uso.ts";
import { purgePrevias } from "../src/mcp-previa.ts";
import { diaDoUso } from "@ciclo/core/uso";
import { hojeCadastro, idade } from "@ciclo/core";

// idades relativas a hoje: o teste não vence com o tempo
const IDADE_ERRADA = idade("1980-01-15", hojeCadastro(Date.now())), IDADE_CERTA = idade("1990-01-15", hojeCadastro(Date.now()));
const uidDe = (env: any, nome: string) => env.DB.raw.prepare("SELECT id FROM user WHERE name = ?1").get(nome).id as string;
const historico = (env: any, uid: string) => env.DB.raw.prepare("SELECT data FROM profile_history WHERE user_id = ?1 ORDER BY id").all(uid).map((r: any) => JSON.parse(r.data));
const perfil = (env: any, uid: string) => JSON.parse(env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = ?1").get(uid).data);
const cadastroDe = (env: any, uid: string) => ({ ...env.DB.raw.prepare("SELECT peso_kg, altura_cm, nascimento FROM user WHERE id = ?1").get(uid) });
const foto = (env: any, uid: string) => JSON.stringify([historico(env, uid), perfil(env, uid), cadastroDe(env, uid)]);

async function duasContas() {
  const env = envConta();
  const d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Ana");
  const b = await contaPorConvite(env, d.cookie, "Bia");
  for (const c of [a, b]) {
    // #630 contas em uso: com os Primeiros passos pendentes o histórico é rascunho
    assert.equal((await call(env, "PATCH", "/api/account", { headers: { Cookie: c.cookie }, body: { onboarding: "concluido" } })).status, 200);
    assert.equal((await call(env, "PATCH", "/api/account/perfil", { headers: { Cookie: c.cookie }, body: { nascimento: "1980-01-15", alturaCm: 170, pesoKg: 90 } })).status, 200);
    // o histórico do perfil de treino: um peso legítimo antigo (68) e depois o digitado errado (90)
    for (const data of [{ weightKg: 68, heightCm: 170, age: IDADE_ERRADA }, { weightKg: 90, minutes: 45 }])
      assert.equal((await basicos(env, c.cookie, { data })).status, 200);
  }
  return { env, d, a, b, uidA: uidDe(env, "Ana"), uidB: uidDe(env, "Bia") };
}
const corrigir = (env: any, cookie: string, body: Record<string, unknown>) => call(env, "PATCH", "/api/account/perfil", { headers: { Cookie: cookie }, body });
/** Aparelho em dia: manda em `de` o que o servidor tem (#630). */
const basicos = async (env: any, cookie: string, body: Record<string, unknown>, metodo = "PATCH") => {
  const p = (await call(env, "GET", "/api/state?date=2026-12-23", { headers: { Cookie: cookie } })).data.profile;
  return call(env, metodo, "/api/profile", { headers: { Cookie: cookie }, body: { de: { weightKg: p.weightKg ?? null, heightCm: p.heightCm ?? null, age: p.age ?? null }, ...body } });
};
const pesos = (env: any, uid: string) => historico(env, uid).map((p: any) => p.weightKg);

test("era um erro: troca a cópia no histórico e no perfil de treino, só da própria conta e só o valor errado", async () => {
  const { env, a, uidA, uidB } = await duasContas();
  const antesB = foto(env, uidB);
  const r = await corrigir(env, a.cookie, { pesoKg: 72, alturaCm: 180, nascimento: "1990-01-15", eraErro: ["peso", "altura", "nascimento"] });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.perfil.pesoKg, 72);
  assert.deepEqual(historico(env, uidA).map((p: any) => [p.weightKg, p.heightCm, p.age]), [[68, 180, IDADE_CERTA], [72, 180, IDADE_CERTA]]);
  assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).heightCm, perfil(env, uidA).age, perfil(env, uidA).minutes], [72, 180, IDADE_CERTA, 45]);
  // cópias: altura e idade em 2 versões + perfil atual (3 cada) e peso em 1 versão + perfil atual (2)
  assert.equal(r.data.copiasCorrigidas, 8);
  assert.deepEqual(r.data.perfilTreino, { weightKg: 72, heightCm: 180, age: IDADE_CERTA });
  assert.equal(foto(env, uidB), antesB, "a conta B não muda");
});

test("campo fora da lista não herda a resposta; sem lista, o histórico fica como está", async () => {
  const { env, a, uidA } = await duasContas();
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 72, alturaCm: 180, eraErro: ["altura"] })).status, 200);
  assert.deepEqual(pesos(env, uidA), [68, 90]);
  assert.equal(perfil(env, uidA).weightKg, 90);
  assert.deepEqual(historico(env, uidA).map((p: any) => p.heightCm), [180, 180]);
  const antes = JSON.stringify([historico(env, uidA), perfil(env, uidA)]);
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 73 })).status, 200);
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 74, eraErro: [] })).status, 200);
  assert.equal(JSON.stringify([historico(env, uidA), perfil(env, uidA)]), antes);
});

test("eraErro que não é lista de campos = 400 e nada muda", async () => {
  const { env, a, uidA } = await duasContas();
  const antes = foto(env, uidA);
  for (const eraErro of [true, "peso", ["idade"]]) {
    assert.equal((await corrigir(env, a.cookie, { pesoKg: 72, eraErro })).status, 400, JSON.stringify(eraErro));
    assert.equal((await basicos(env, a.cookie, { data: { weightKg: 72 }, eraErro })).status, 400, JSON.stringify(eraErro));
  }
  assert.equal(foto(env, uidA), antes);
});

test("duas correções ao mesmo tempo não deixam cadastro e histórico divergentes", async () => {
  const { env, a, uidA } = await duasContas();
  const db = env.DB, batch = db.batch.bind(db);
  let outra: Promise<unknown> | null = null;
  // a outra correção roda inteira entre a leitura da primeira e a gravação dela
  db.batch = async (st: any[]) => {
    if (!outra && st.some((s) => /UPDATE user SET name/.test(s.sql))) {
      outra = Promise.resolve();
      db.batch = batch;
      const r = await corrigir(env, a.cookie, { pesoKg: 73, eraErro: ["peso"] });
      assert.equal(r.status, 200, r.text);
    }
    return batch(st);
  };
  const r = await corrigir(env, a.cookie, { pesoKg: 72, eraErro: ["peso"] });
  assert.ok(outra, "a outra correção precisa ter entrado no meio desta"); // #630
  assert.ok(r.status === 200 || r.status === 409, r.text);
  const fim = cadastroDe(env, uidA).peso_kg;
  assert.deepEqual([perfil(env, uidA).weightKg, pesos(env, uidA).at(-1)], [fim, fim], `resposta ${r.status}`);
  assert.equal(pesos(env, uidA)[0], 68);
});

test("correção em dois passos: informando o valor errado, corrige depois de já salvo; sem cópia, conta zero", async () => {
  const { env, a, uidA } = await duasContas();
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 72 })).status, 200);
  const r = await corrigir(env, a.cookie, { eraErro: ["peso"], valorErrado: { peso: 90 } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.copiasCorrigidas, 2);
  assert.deepEqual(pesos(env, uidA), [68, 72]);
  const nada = await corrigir(env, a.cookie, { eraErro: ["peso"], valorErrado: { peso: 55 } });
  assert.equal(nada.data.copiasCorrigidas, 0);
  assert.deepEqual(pesos(env, uidA), [68, 72]);
});

test("Dados básicos (PUT e PATCH /api/profile): mesma correção, só da própria conta, e o cadastro com o mesmo erro junto", async () => {
  for (const metodo of ["PATCH", "PUT"]) {
    const { env, a, uidA, uidB } = await duasContas();
    const antesB = foto(env, uidB);
    assert.equal((await basicos(env, a.cookie, { data: { weightKg: 89.5 } })).status, 200); // o toque no meio do caminho
    const data = metodo === "PUT" ? { ...perfil(env, uidA), weightKg: 72, meta: undefined } : { weightKg: 72 };
    const r = await basicos(env, a.cookie, { data, eraErro: ["peso"], valorErrado: { peso: [90, 89.5] } }, metodo);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(pesos(env, uidA), [68, 72, 72, 72], metodo);
    assert.equal(cadastroDe(env, uidA).peso_kg, 72, metodo);
    assert.equal(r.data.copiasCorrigidas, 3, metodo);
    assert.equal(r.data.perfilTreino.weightKg, 72);
    assert.equal(foto(env, uidB), antesB);
  }
});

// uma conexão MCP da conta: `tool` devolve o JSON, ou { erro } quando a ferramenta recusa
async function conexao(env: any, cookie: string, label = "teste") {
  const t = await call(env, "POST", "/api/account/tokens", { headers: { Cookie: cookie }, body: { label } });
  return async (args: Record<string, unknown>) => {
    const r = await mcp(env, t.data.token, "ciclo_perfil_atualizar", args);
    assert.equal(r.status, 200, r.text);
    const txt = r.data.result.content[0].text;
    return r.data.result.isError ? { erro: txt as string } : JSON.parse(txt);
  };
}
const confirmado = async (tool: Awaited<ReturnType<typeof conexao>>, args: Record<string, unknown>) => {
  const pv = await tool(args);
  assert.equal(pv.previa, true, JSON.stringify(pv));
  return { pv, ok: await tool({ confirmar: pv.token }) };
};

test("MCP com eraErro: só prévia até confirmar; ela diz o errado, o certo, as cópias e que não dá para desfazer", async () => {
  const { env, a, uidA, uidB } = await duasContas();
  const tool = await conexao(env, a.cookie);
  const antesB = foto(env, uidB);
  const { pv: simples, ok: sem } = await confirmado(tool, { perfil: { weightKg: 88 }, de: { weightKg: 90 } }); // #630 trocar o salvo pede o valor lido
  assert.deepEqual([simples.correcoes, simples.aviso, sem.salvo, sem.historico], [undefined, undefined, true, undefined], "#781 atualização comum: prévia, sem falar do histórico");
  assert.deepEqual(pesos(env, uidA), [68, 90, 88]);
  assert.equal(cadastroDe(env, uidA).peso_kg, 90);
  // dois passos: 90 ainda está no histórico e no cadastro
  const antes = foto(env, uidA);
  const pv = await tool({ perfil: {}, eraErro: ["peso"], valorErrado: { peso: 90 } });
  assert.equal(foto(env, uidA), antes, "sem confirmar, nada muda");
  assert.equal(pv.previa, true);
  assert.deepEqual(pv.correcoes, [{ campo: "peso", errado: 90, certo: 88, copias: 2 }]);
  assert.equal(pv.copias, 2);
  assert.match(pv.aviso, /não (pode ser desfeita|dá para desfazer)/);
  const ok = await tool({ confirmar: pv.token });
  assert.equal(ok.historico.copiasCorrigidas, 2, "a versão do histórico e o cadastro");
  assert.equal(cadastroDe(env, uidA).peso_kg, 88);
  assert.deepEqual(pesos(env, uidA).slice(0, 3), [68, 88, 88]);
  const depois = foto(env, uidA);
  assert.equal((await tool({ confirmar: pv.token })).jaConfirmado, true, "usada uma vez só");
  assert.equal(foto(env, uidA), depois);
  const h = await confirmado(tool, { perfil: { heightCm: 180, age: 36 }, eraErro: ["altura", "nascimento"] });
  assert.equal(cadastroDe(env, uidA).altura_cm, 180);
  assert.equal(cadastroDe(env, uidA).nascimento, "1980-01-15", "idade não deduz nascimento");
  for (const r of [h.pv, h.ok.historico]) assert.match(r.aviso, /Conta > Perfil/);
  const zero = await confirmado(tool, { perfil: {}, eraErro: ["peso"], valorErrado: { peso: 55 } });
  assert.equal(zero.pv.copias, 0);
  for (const r of [zero.pv, zero.ok.historico]) assert.match(r.aviso, /Nenhuma cópia/);
  assert.equal(zero.ok.historico.copiasCorrigidas, 0);
  assert.equal(foto(env, uidB), antesB);
});

test("MCP: prévia de outra conta, de outra conexão, vencida ou com os dados mudados é recusada sem mudar nada", async () => {
  const { env, a, b, uidA, uidB } = await duasContas();
  const tool = await conexao(env, a.cookie), outraConta = await conexao(env, b.cookie), outraConexao = await conexao(env, a.cookie, "outra");
  const pedir = () => tool({ perfil: { weightKg: 72 }, eraErro: ["peso"] });
  const nada = async (t: typeof tool, token: string, motivo: RegExp) => {
    const antes = [foto(env, uidA), foto(env, uidB)];
    assert.match((await t({ confirmar: token })).erro, motivo);
    assert.deepEqual([foto(env, uidA), foto(env, uidB)], antes);
  };
  const p1 = await pedir();
  await nada(outraConta, p1.token, /não encontrada/);
  await nada(outraConexao, p1.token, /não encontrada/);
  // a prévia de perfil não vale na outra ferramenta de correção
  const outra = await call(env, "POST", "/api/account/tokens", { headers: { Cookie: a.cookie }, body: { label: "treino" } });
  const cruzada = await mcp(env, outra.data.token, "ciclo_treino_corrigir", { confirmar: p1.token });
  assert.match(cruzada.data.result.content[0].text, /não encontrada/);
  env.DB.raw.prepare("UPDATE mcp_previa SET expires_at = 1 WHERE user_id = ?").run(uidA);
  await nada(tool, p1.token, /expirou/);
  const p2 = await pedir();
  assert.equal((await basicos(env, a.cookie, { data: { weightKg: 80 } })).status, 200);
  await nada(tool, p2.token, /mudaram desde a prévia/);
  // nova prévia sobre os dados de agora vale
  const p3 = await pedir();
  assert.equal((await tool({ confirmar: p3.token })).salvo, true);
  assert.equal(perfil(env, uidA).weightKg, 72);
});

test("MCP: a prévia (dado de saúde) sai no export, vence, é apagada pelo cron e some com a conta", async () => {
  const { env, a, uidA } = await duasContas();
  const tool = await conexao(env, a.cookie);
  const pv = await tool({ perfil: { weightKg: 72 }, eraErro: ["peso"] });
  const linha = () => env.DB.raw.prepare("SELECT created_at, expires_at FROM mcp_previa WHERE user_id = ?").get(uidA) as { created_at: number; expires_at: number } | undefined;
  assert.equal(linha()!.expires_at - linha()!.created_at, 15 * 60_000);
  const x = await call(env, "GET", "/api/account/export", { headers: { Cookie: a.cookie } });
  assert.match(x.data.mcp_previa[0].payload, /"weightKg":72/);
  assert.ok(!x.text.includes(pv.token));
  await purgePrevias(env, linha()!.expires_at + 2 * 86_400_000);
  assert.equal(linha(), undefined);
  await tool({ perfil: { weightKg: 72 }, eraErro: ["peso"] });
  assert.equal(await deleteAccount(env, uidA), true);
  assert.equal(linha(), undefined);
});

test("apagar do cadastro: as cópias só saem se a pessoa pedir", async () => {
  const { env, a, uidA, uidB } = await duasContas();
  const antesB = foto(env, uidB);
  assert.equal((await corrigir(env, a.cookie, { alturaCm: null })).status, 200);
  assert.deepEqual(historico(env, uidA).map((p: any) => p.heightCm), [170, 170]);
  const r = await corrigir(env, a.cookie, { pesoKg: null, nascimento: null, apagarCopias: ["peso", "nascimento"] });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(historico(env, uidA).map((p: any) => ["weightKg" in p, "age" in p]), [[false, false], [false, false]]);
  assert.deepEqual(["weightKg" in perfil(env, uidA), "age" in perfil(env, uidA)], [false, false]);
  assert.equal(r.data.copiasCorrigidas, 6);
  assert.deepEqual(r.data.perfilTreino, { weightKg: null, heightCm: 170, age: null });
  assert.equal(foto(env, uidB), antesB);
});

// ---------- export ----------
// lista independente do código: chave nova no export (ou que sumiu) precisa mudar aqui e em docs/export.md
const CHAVES = ["formato", "exportadoEm", "user", "admin_log", "attendance", "busca", "cardio_log", "categoria_corte", "chat_proposta", "chave_ia", "chave_ia_chamada", "chave_ia_evento",
  "chave_ia_uso", "checkin", "checkout", "claude_heartbeat", "claude_memory", "consent", "conta_evento", "conta_versao", "conversa", "conversa_msg", "day_override", "day_plan",
  "diet_target_history", "envio_unico", "espelho_conta", "espelho_token", "espelho_uso", "exercicio_personalizado", "exercise_skip", "food_item", "food_log", "food_nao_comi",
  "gym", "gym_weekday", "health_exam", "inbox", "invites", "mcp_previa", "mcp_token", "meal_template", "measurement", "media", "medicao_detalhada", "pedido_titular", "pedidos_pelo_contato",
  "medicao_do_dia", "pain", "passkeys", "plan_edit", "porcao_cache", "porcao_pessoal", "porcao_sombra", "profile", "profile_history", "push_subscription",
  "rate_limit", "recovery_codes", "reminder_state", "rest_timer", "revisao_decisoes", "rotina_chat", "session", "sessions", "set_log", "ui_pref", "user_google", "week_plan"];
const SEGREDAS = ["auth_challenge", "oauth_code", "oauth_code_usado"];

test("toda tabela de USER_TABLES tem decisão no export e toda coluna também: sai ou fica de fora, com motivo", () => {
  const env = envConta(), db = env.DB.raw;
  assert.deepEqual(Object.keys(EXPORT_TABELAS).sort(), [...USER_TABLES, ...TABELAS_EXTRA_DO_EXPORT].sort(), "tabela nova em USER_TABLES: decida em EXPORT_TABELAS (db.ts)");
  const colunas = (t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  for (const [t, d] of [...Object.entries(EXPORT_TABELAS), ["user", EXPORT_CONTA]] as [string, any][]) {
    if ("segredo" in d) {
      assert.ok(SEGREDAS.includes(t) && d.segredo.length > 10, `${t}: segredo sem motivo`);
      assert.deepEqual([...d.colunas].sort(), colunas(t).sort(), `${t}: coluna nova sem decisão`);
      continue;
    }
    const saem = db.prepare(d.sql).columns().map((c: any) => c.name as string), fora = Object.keys(d.fora ?? {});
    const apelido: Record<string, string> = t === "consent" ? { doc: "item" } : {}; // coluna que sai com outro nome
    for (const c of colunas(t)) {
      if (c === "user_id") continue; // é a própria conta
      assert.ok(saem.includes(apelido[c] ?? c) || fora.includes(c), `${t}.${c}: coluna sem decisão (no SELECT ou em fora, com motivo)`);
    }
    for (const c of fora) assert.ok(colunas(t).includes(c) && !saem.includes(c) && d.fora[c].length > 10, `${t}.${c}: exclusão sem motivo ou coluna que sai`);
    if (t === "invites") assert.match(d.sql, /WHERE \(created_by = \?1 OR user_id = \?1\)/);
    else if (t === "user") assert.match(d.sql, /FROM user WHERE id = \?1$/);
    else assert.match(d.sql, new RegExp(`FROM ${t} WHERE user_id = \\?1( ORDER BY [a-z_, ]+)?$`), `${t}: sem o filtro da conta`);
  }
});

test("export: tudo da própria conta, com aceites, medição sem o HMAC e sem nenhum segredo", async () => {
  const { env, d, a, b, uidA, uidB } = await duasContas();
  const db = env.DB.raw, now = Date.now(), hex = (s: string, n = 64) => Buffer.from(s).toString("hex").padEnd(n, "0").slice(0, n);
  const canarios: string[] = [];
  const s = (v: string) => { canarios.push(v); return v; };
  for (const [uid, m] of [[uidA, "da-ana"], [uidB, "da-bia"]] as const) {
    db.prepare("INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)").run(uid, s(`https://push.exemplo/SEGREDO-${m}`), s(`SEGREDO-p256dh-${m}`), s(`SEGREDO-auth-${m}`), now);
    db.prepare("INSERT INTO rest_timer (user_id, session_id, fire_at) VALUES (?, ?, ?)").run(uid, `sessao-${m}`, now);
    db.prepare("INSERT INTO rate_limit (user_id, bucket, window_start, count) VALUES (?, ?, ?, 1)").run(uid, `balde-${m}`, now);
    db.prepare("INSERT INTO busca (texto, user_id, fonte, ref, date) VALUES (?, ?, 'memoria', ?, '2026-12-22')").run(`texto ${m}`, uid, `ref-${m}`);
    db.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, refresh_hash) VALUES (?, ?, ?, ?, ?, ?)").run(`tok-${m}`, uid, s(hex(`h-${m}`)), `conexão ${m}`, now, s(hex(`r-${m}`)));
    db.prepare("INSERT INTO chave_ia (id, user_id, provedor, apelido, ultimos4, impressao, ciphertext, iv, dek_cifrada, kek_versao, teto_dia, teto_mes, criado_em) VALUES (?, ?, 'openai', 'minha', 'abcd', 'abcdefabcdef', ?, ?, ?, 1, 1, 1, ?)")
      .run(`chave-${m}`, uid, s(`SEGREDO-cifra-${m}`), s(`SEGREDO-iv-${m}`), s(`SEGREDO-dek-${m}`), now);
    db.prepare("INSERT INTO espelho_token (id, user_id, hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").run(hex(m, 16), uid, s(hex(`e-${m}`)), now, now + 1000);
    db.prepare("INSERT INTO mcp_previa (user_id, token_hash, kind, payload, created_at, expires_at, result) VALUES (?, ?, 'semana_gerar', '{}', ?, ?, ?)").run(uid, s(hex(`p-${m}`)), now, now, `{"feito":"${m}"}`);
    db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, hash, acao, controle, ip_hash) VALUES (?, 'privacidade', 'v-teste', ?, ?, 'aceito', 'privacidade', ?)").run(uid, now, "ab".repeat(32), s(hex(`ip-${m}`)));
  }
  const pa = s(await pseudonimoDe("ciclo-uso-dev", uidA)), pb = s(await pseudonimoDe("ciclo-uso-dev", uidB));
  db.prepare("INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos) VALUES (?, '2026-12-20', 'hoje', 3, 40)").run(pa);
  db.prepare("INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos) VALUES (?, '2026-12-20', 'comida', 9, 90)").run(pb);
  const hoje = diaDoUso(now), ma = s(await marcaDoDia("ciclo-uso-dev", hoje, uidA)), mb = s(await marcaDoDia("ciclo-uso-dev", hoje, uidB));
  db.prepare("INSERT INTO uso_marca_dia (dia, evento, chave, marca, eventos) VALUES (?, 'tela_vista', 'hoje', ?, 2)").run(hoje, ma);
  db.prepare("INSERT INTO uso_marca_dia (dia, evento, chave, marca, eventos) VALUES (?, 'tela_vista', 'comida', ?, 7)").run(hoje, mb);
  db.prepare("UPDATE user SET espelho_autorizado = 1 WHERE id = ?").run(uidA);
  // #616 o pedido de cada uma: o código de consulta e o controle interno não saem
  for (const [uid, m] of [[uidA, "da-ana"], [uidB, "da-bia"]] as const) db.prepare("INSERT INTO pedido_titular (id, user_id, codigo, tipo, estado, criado_em, expira_em) VALUES (?, ?, ?, 'eliminar_conta', 'cancelado', ?, ?)").run(`pedido-${m}`, uid, s(`CODIGO-SEGREDO-${m}`), now, now);
  const r = await call(env, "GET", "/api/account/export", { headers: { Cookie: a.cookie } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.data).sort(), [...CHAVES].sort());
  assert.ok(r.data.consent.length >= 3);
  for (const c of r.data.consent) assert.ok(c.item && c.versao && "hash" in c && c.acao && c.aceito_em_utc, JSON.stringify(c));
  assert.equal(r.data.consent.find((c: any) => c.versao === "v-teste").hash, "ab".repeat(32));
  assert.equal(r.data.user.espelho_autorizado, 1);
  assert.ok("fase_id" in r.data.user);
  assert.ok(r.data.profile_history.length >= 2);
  assert.deepEqual(r.data.medicao_detalhada, [{ dia: "2026-12-20", tela: "hoje", contagem: 3, segundos: 40 }]);
  assert.deepEqual(r.data.medicao_do_dia, [{ dia: hoje, evento: "tela_vista", chave: "hoje", eventos: 2 }]);
  assert.equal(r.data.rest_timer[0].session_id, "sessao-da-ana");
  assert.equal(r.data.busca.some((x: any) => x.texto === "texto da-ana"), true);
  assert.deepEqual(r.data.push_subscription, [{ created_at: now }]);
  assert.equal(r.data.mcp_token[0].label, "conexão da-ana");
  assert.equal(r.data.chave_ia[0].apelido, "minha");
  assert.deepEqual(r.data.pedido_titular.map((p: any) => [p.id, p.estado]), [["pedido-da-ana", "cancelado"]]);
  for (const x of [...canarios, "da-bia", uidB, "ciclo-uso-dev"]) assert.ok(!r.text.includes(x), `vazou: ${x}`);
  for (const [t, col] of [["sessions", "id_hash"], ["passkeys", "public_key"], ["recovery_codes", "code_hash"]] as const) {
    for (const row of db.prepare(`SELECT ${col} AS v FROM ${t} WHERE user_id = ?`).all(uidA) as { v: unknown }[]) assert.ok(!r.text.includes(String(row.v)), `${t}.${col}`);
  }
  // a administração criou os convites de Ana e Bia: o e-mail e o nome delas não saem no export de quem convidou
  const admin = await call(env, "GET", "/api/account/export", { headers: { Cookie: d.cookie } });
  assert.equal(admin.status, 200, admin.text);
  const convites = admin.data.invites.filter((i: any) => i.tipo === "criado_por_mim");
  assert.ok(convites.length >= 2);
  for (const i of convites) assert.deepEqual([i.email, i.nome], [null, null]);
  for (const x of [a.data.email, b.data.email].filter(Boolean)) assert.ok(!admin.text.includes(x));
});

test("docs/export.md descreve toda chave do export e toda coluna que fica de fora", () => {
  const doc = readFileSync(new URL("../../../docs/export.md", import.meta.url), "utf8");
  for (const k of CHAVES) assert.ok(doc.includes(`\`${k}\``), `falta em docs/export.md: ${k}`);
  for (const [t, d] of Object.entries(EXPORT_TABELAS) as [string, any][]) {
    if ("segredo" in d) assert.ok(doc.includes(`\`${t}\``), `falta em docs/export.md: ${t}`);
    for (const c of Object.keys(d.fora ?? {})) assert.ok(doc.includes(`\`${t}.${c}\``), `falta em docs/export.md: ${t}.${c}`);
  }
});
