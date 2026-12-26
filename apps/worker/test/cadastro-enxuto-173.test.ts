// #173 Cadastro enxuto e conferência do código do primeiro acesso, de ponta a ponta pelo Worker (dados fictícios):
// - POST /auth/setup/conferir responde só { ok: true } ou { ok: false } (sem dizer qual errou, sem eco), só com o primeiro acesso
//   aberto (depois, 403), no limite por IP e na contagem de falhas dos outros /auth/*;
// - conta criada sem sexo e sem nascimento funciona (estado, conta, perfil); sem a confirmação 18+ é recusada; e-mail ≠ convite, recusado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTH_TENTATIVAS, AUTH_GLOBAL } from "@ciclo/core";
import { call, relogioParado } from "./fakes.ts";
import { CAD, DONO_EMAIL, SETUP, cadastro, convite, dono, envConta, ip, registrar, reserva } from "./conta-helpers.ts";
import { CATALOGO } from "@ciclo/core/consentimento";

const CONFERIR = "/auth/setup/conferir";
const conferir = (env: any, body: Record<string, unknown>, headers: Record<string, string> = ip()) => call(env, "POST", CONFERIR, { body, headers });
const as = (env: any, cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: cookie, body });

test("conferir o primeiro acesso: certo → ok:true; código ou e-mail errado → a MESMA resposta ok:false, sem eco do digitado nem do configurado", async () => {
  const env = envConta();
  const certo = await conferir(env, { setup: SETUP, email: DONO_EMAIL });
  assert.equal(certo.status, 200); assert.equal(certo.text, '{"ok":true}');
  assert.equal(certo.headers.get("set-cookie"), null, "conferir não cria sessão");
  const ok2 = await conferir(env, { setup: `  ${SETUP} `, email: " Dona@Exemplo.com " });
  assert.equal(ok2.text, '{"ok":true}', "espaços nas pontas e maiúsculas no e-mail: mesma regra do registro");

  const DIGITADO = "codigo-digitado-errado-123", OUTRO = "outra-pessoa@exemplo.com";
  const errados = [
    await conferir(env, { setup: DIGITADO, email: DONO_EMAIL }),
    await conferir(env, { setup: SETUP, email: OUTRO }),
    await conferir(env, { setup: DIGITADO, email: OUTRO }),
    await conferir(env, { setup: "", email: DONO_EMAIL }),
    await conferir(env, { email: DONO_EMAIL }),
  ];
  for (const r of errados) {
    assert.equal(r.status, 200); assert.equal(r.text, '{"ok":false}', "um corpo só: não diz qual dos dois errou");
    assert.equal(r.headers.get("content-type"), errados[0].headers.get("content-type"));
  }
  for (const r of [certo, ...errados]) for (const segredo of [SETUP, DONO_EMAIL, "dona@", DIGITADO, OUTRO]) assert.ok(!r.text.includes(segredo), `sem eco de ${segredo}`);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM auth_challenge").get().n, 0, "conferir não começa cerimônia de Face ID");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM user").get().n, 0, "nem cria conta");
  // as falhas contam no global do setup (o mesmo do registro); o acerto não
  assert.equal(env.DB.raw.prepare("SELECT count FROM auth_rate_limit WHERE key = 'g:setup'").get().count, errados.length);
});

// #204 checagem estrutural no lugar das medianas de tempo (que falhavam à toa na CI): os dois caminhos fazem o MESMO trabalho
// (as mesmas chamadas de hash/HMAC, as mesmas leituras e escritas no banco) e respondem igual, byte a byte.
test("conferir: código errado e e-mail errado fazem o mesmo trabalho (mesmas chamadas de cripto e de banco, mesma resposta)", async () => {
  const sutil = crypto.subtle as any;
  const contar = async (body: Record<string, unknown>) => {
    const env = envConta(); // banco novo a cada caminho: o estado de partida é o mesmo
    const usos: string[] = [];
    const orig = { digest: sutil.digest, sign: sutil.sign, importKey: sutil.importKey };
    const texto = (d: unknown) => { try { return new TextDecoder().decode(d as Uint8Array); } catch { return ""; } };
    // digest do e-mail fica marcado (sem o valor): prova que a comparação do e-mail roda nos dois caminhos
    for (const k of Object.keys(orig) as (keyof typeof orig)[]) sutil[k] = function (...a: unknown[]) { usos.push(k === "digest" && texto(a[1]).startsWith("email:") ? "digest:email" : k); return (orig[k] as Function).apply(this, a); };
    const sqls: string[] = [], prep = env.DB.prepare;
    env.DB.prepare = (sql: string) => { sqls.push(sql.replace(/\s+/g, " ").trim()); return prep(sql); };
    try {
      const r = await conferir(env, body, { "CF-Connecting-IP": "10.7.7.7" });
      const falhas = env.DB.raw.prepare("SELECT key, falhas FROM auth_falhas ORDER BY key").all().map((x: any) => [x.key.slice(0, 2), x.falhas]);
      const global = env.DB.raw.prepare("SELECT key, count FROM auth_rate_limit ORDER BY key").all().map((x: any) => [x.key, x.count]);
      return { status: r.status, text: r.text, ct: r.headers.get("content-type"), usos, sqls, falhas, global };
    } finally { Object.assign(sutil, orig); env.DB.prepare = prep; }
  };
  const codigo = await contar({ setup: "errado-errado-errado-0", email: DONO_EMAIL });
  const email = await contar({ setup: SETUP, email: "x0@exemplo.com" });
  assert.equal(codigo.text, '{"ok":false}');
  assert.ok(codigo.usos.filter((u) => u === "digest").length >= 2, "o código digitado e o configurado passam pelo hash");
  // o e-mail (digitado e configurado) é comparado nos DOIS caminhos: um curto-circuito (código errado → nem olha o e-mail) reprova aqui
  for (const [nome, c] of [["código errado", codigo], ["e-mail errado", email]] as const) assert.equal(c.usos.filter((u) => u === "digest:email").length, 2, nome);
  assert.deepEqual(email, codigo, "caminho do e-mail errado ≠ caminho do código errado");
});

test("conferir: depois que existe dono → 403 igual ao registro, mesmo com código e e-mail certos", async () => {
  const env = envConta();
  await dono(env);
  const r = await conferir(env, { setup: SETUP, email: DONO_EMAIL });
  const reg = await call(env, "POST", "/auth/register/options", { body: { setup: SETUP, email: DONO_EMAIL, nome: "Intrusa", ...CAD }, headers: ip() });
  assert.equal(r.status, 403); assert.equal(r.status, reg.status); assert.equal(r.data.error, reg.data.error);
  assert.ok(!r.text.includes(SETUP) && !r.text.includes(DONO_EMAIL));
  // sem os secrets do primeiro acesso: fechado também
  assert.equal((await conferir(envConta({ OWNER_SETUP_CODE: "curto" }), { setup: "curto", email: DONO_EMAIL })).status, 403);
});

test("conferir: limite por IP (5/min, como login e registro), bloqueio depois de 10 falhas seguidas e limite global do setup", async (t) => {
  relogioParado(t);
  const env = envConta();
  const IP = { "CF-Connecting-IP": "10.9.9.9" };
  for (let i = 0; i < AUTH_TENTATIVAS.max; i++) assert.equal((await conferir(env, { setup: `errado-errado-errado-${i}`, email: DONO_EMAIL }, IP)).text, '{"ok":false}');
  const passou = await conferir(env, { setup: SETUP, email: DONO_EMAIL }, IP);
  assert.equal(passou.status, 429, "a 6ª tentativa no minuto espera, mesmo com o código certo"); assert.equal(passou.data.code, "limite");
  assert.ok(Number(passou.headers.get("Retry-After")) >= 1);
  assert.ok(!passou.text.includes(SETUP));
  // as falhas do IP somam no bloqueio de 15 min (#56), como nas outras rotas que validam segredo
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM auth_falhas WHERE key LIKE 'f:%' AND falhas >= ?").get(AUTH_TENTATIVAS.max).n, 1);

  // global: muitos IPs errando o código fecham o setup para todos (sem Turnstile ligado, espera)
  const g = envConta();
  for (let i = 0; i < AUTH_GLOBAL.setup.max; i++) await conferir(g, { setup: `errado-errado-errado-${i}`, email: DONO_EMAIL });
  const fechado = await conferir(g, { setup: SETUP, email: DONO_EMAIL });
  assert.equal(fechado.status, 429); assert.equal(fechado.data.code, "limite_global");
});

test("conferir: corpo que não é JSON ou campo de tipo errado é recusado sem eco", async () => {
  const env = envConta();
  const ct = await call(env, "POST", CONFERIR, { raw: new TextEncoder().encode(`setup=${SETUP}`), ct: "text/plain", headers: ip() });
  assert.equal(ct.status, 415);
  const tipo = await conferir(env, { setup: 12345, email: ["x"] });
  assert.equal(tipo.status, 400); assert.ok(!tipo.text.includes("12345"));
  const longo = await conferir(env, { setup: "a".repeat(300), email: DONO_EMAIL });
  assert.equal(longo.status, 400);
});

test("cadastro enxuto: conta por convite sem sexo e sem nascimento funciona; sem 18+ é recusada; e-mail ≠ convite, recusado", async () => {
  const env = envConta();
  const d = await registrar(env, { setup: SETUP, email: DONO_EMAIL, nome: "Dona Fictícia", sobrenome: "Fictícia", aceite: { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao }, maior18: true });
  assert.equal(d.status, 201, JSON.stringify(d.data));
  await reserva(env, d.cookie); // #288 a administração convida com duas passkeys
  const semIdade = await registrar(env, { setup: SETUP, email: DONO_EMAIL, nome: "Dona", sobrenome: "Fictícia", aceite: { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao } });
  assert.equal(semIdade.status, 403, "dono já existe: fechado antes de validar");

  const inv = (await convite(env, d.cookie, { nome: "Ana" })).data;
  const base = { convite: inv.codigo, email: inv.email, nome: "Ana", sobrenome: "Fictícia", aceite: { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao } };
  const sem18 = await registrar(env, base);
  assert.equal(sem18.status, 400); assert.equal(sem18.data.code, "cadastro"); assert.match(sem18.data.error, /18 anos/);
  const falso = await registrar(env, { ...base, maior18: false });
  assert.equal(falso.status, 400, "a caixa desmarcada também recusa");
  const outro = await registrar(env, { ...base, maior18: true, email: "intrusa@exemplo.com" });
  assert.equal(outro.status, 403); assert.equal(outro.data.code, "convite_email", "e-mail diferente do convite");
  env.DB.raw.prepare("UPDATE auth_falhas SET updated_at = updated_at - 2000 WHERE key LIKE 'alvo:%'").run(); // a espera de 1 s do convite passou
  const ana = await registrar(env, { ...base, maior18: true });
  assert.equal(ana.status, 201, JSON.stringify(ana.data));

  // a conta sem sexo e nascimento abre tudo e o perfil continua editável
  const st = await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14");
  assert.equal(st.status, 200); assert.equal(st.data.account.sexo, null); assert.equal(st.data.account.nascimento, null);
  assert.equal((await as(env, ana.cookie, "GET", "/api/account")).status, 200);
  assert.equal((await as(env, ana.cookie, "GET", "/api/home?date=2026-11-14")).status, 200);
  const p = await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nome: "Ana", sobrenome: "Fictícia", sexo: "", nascimento: null, alturaCm: 165, pesoKg: null });
  assert.equal(p.status, 200, p.text); assert.equal(p.data.perfil.sexo, null); assert.equal(p.data.perfil.alturaCm, 165);
  const p2 = await as(env, ana.cookie, "PATCH", "/api/account/perfil", { sexo: "feminino", nascimento: "1995-03-20" });
  assert.deepEqual([p2.data.perfil.sexo, p2.data.perfil.nascimento], ["feminino", "1995-03-20"], "os Primeiros passos/Perfil completam depois");
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { sexo: "" })).data.perfil.sexo, "feminino", "vazio não apaga o salvo");
});

test("cadastro enxuto também no corpo do convite pelo helper (sem sexo)", async () => {
  const env = envConta();
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const r = await registrar(env, cadastro(inv, "Bia Fictícia", { sexo: undefined }));
  assert.equal(r.status, 201, JSON.stringify(r.data));
});

test("prévia do convite traz fimTestes da fase do convite (#165): com data, sem data, e nada mais da fase", async () => {
  const env = envConta();
  const d = await dono(env);
  const previa = async (codigo: string) => call(env, "POST", "/auth/convite", { body: { convite: codigo }, headers: ip() });
  const sem = (await convite(env, d.cookie)).data;
  const r0 = await previa(sem.codigo);
  assert.equal(r0.status, 200); assert.ok("fimTestes" in r0.data); assert.equal(r0.data.fimTestes, null, "fase sem data: null");
  assert.equal(env.DB.raw.prepare("SELECT fase_id FROM invites WHERE id = ?").get(sem.id).fase_id, "piloto-2027");
  env.DB.raw.prepare("UPDATE fase SET fim_testes = '2099-06-30' WHERE id = 'piloto-2027'").run();
  const r1 = await previa(sem.codigo);
  assert.equal(r1.data.fimTestes, "2099-06-30", "a data da fase do convite");
  // só a data: nada de nome, teto, cotas ou id da fase
  assert.deepEqual(Object.keys(r1.data).sort(), ["admin", "emailMascarado", "expiresAt", "fimTestes", "nome", "por", "reset"]);
  for (const vaza of ["piloto-2027", "Piloto 2027", "teto", "cota"]) assert.ok(!r1.text.includes(vaza), `sem ${vaza}`);
  // a data é a da fase DO convite, não a da fase mais nova
  env.DB.raw.prepare("INSERT INTO fase (id, nome, teto, inicio, fim_testes, aberta, cota_escritas_dia, cota_r2_mb, created_at) VALUES ('fase-ficticia-2', 'Fase 2', 50, '2099-01-01', '2100-01-31', 1, 2000, 500, ?)").run(Date.now() + 1000);
  assert.equal((await previa(sem.codigo)).data.fimTestes, "2099-06-30");
  // convite inválido: o mesmo 410 de sempre, sem data
  const ruim = await previa("ABCD-EFGH-JKMN-PQRS");
  assert.equal(ruim.status, 410); assert.ok(!("fimTestes" in ruim.data));
});

test("#268 prévia do convite diz admin: true no convite de administração e false no comum", async () => {
  const env = envConta();
  const d = await dono(env);
  const previa = async (codigo: string) => call(env, "POST", "/auth/convite", { body: { convite: codigo }, headers: ip() });
  const comum = (await convite(env, d.cookie)).data;
  assert.equal((await previa(comum.codigo)).data.admin, false);
  const adm = await call(env, "POST", "/api/account/invites/admin", { user: d.cookie, body: { email: "adm@exemplo.com", nome: "Admin" } });
  assert.equal(adm.status, 201, adm.text);
  const r = await previa(adm.data.codigo);
  assert.equal(r.status, 200, r.text); assert.equal(r.data.admin, true);
});
