// #780 Backup do D1 e do R2 com ensaio de restauração: cifra, recusas, tudo ou nada e a eliminação feita depois do backup, que não
// pode voltar. Contas fictícias. O último teste roda a ferramenta de verdade (wrangler local); staging e produção, só com executor falso.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CARENCIA_MS, RETENCAO_DIARIO_MS, chaveDoDiario, lerChaveDoDiario } from "@ciclo/core";
import { USER_TABLES } from "../src/db.ts";
import { rodarTitular } from "../src/titular-executor.ts";
import { pseudonimoDe } from "../src/uso.ts";
import { abrirCofre } from "../../../scripts/backup/cofre.mjs";
import { ACESSOS, SEM_LINHAS, conferirBackup, criarBackup, lerDiario, restaurar } from "../../../scripts/backup/copia.mjs";
import { AMBIENTES, abrirAmbiente, alvoLocal, configDe, nomesNovos } from "../../../scripts/backup/ambiente.mjs";
import { main } from "../../../scripts/backup.mjs";
import { configComDbId, fixarBanco, readMigrations, readWrangler, staticProblems, stagingProblems } from "../../../scripts/predeploy.mjs";
import { call, fakeD1, fakeR2 } from "./fakes.ts";
import { contaPorConvite, dono, entrar, envConta, ip } from "./conta-helpers.ts";
import { semear } from "./titular-semear.ts";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url)), MIG = join(ROOT, "apps/worker/migrations");
const SENHA = "senha ficticia de teste", H = 3600_000, P = "/api/titular/pedidos";
const MIGRACOES = readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
const pasta = (t: TestContext) => { const d = realpathSync(mkdtempSync(join(tmpdir(), "ciclo-780-"))); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const todos = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).all(...a).map((r: any) => ({ ...r }));
const um = (env: any, sql: string, ...a: unknown[]) => todos(env, sql, ...a)[0];
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const retrato = (env: any, uid: string) => JSON.stringify([...USER_TABLES.filter((t) => ![...ACESSOS, ...SEM_LINHAS].includes(t)).map((t) => todos(env, `SELECT * FROM ${t} WHERE user_id = ?`, uid).map((l: any) => JSON.stringify(l)).sort()), um(env, "SELECT * FROM user WHERE id = ?", uid), [...env.MEDIA.m.keys()].filter((k: string) => k.includes(uid))]);
const ondeAparece = (env: any, texto: string) => todos(env, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'busca_%' AND name NOT LIKE 'sqlite%'")
  .filter((t: any) => JSON.stringify(todos(env, `SELECT * FROM ${t.name}`)).includes(texto)).map((t: any) => t.name);
const registrarMigracoes = (env: any, nomes: string[]) => {
  env.DB.raw.exec("CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)");
  for (const n of nomes) env.DB.raw.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(n);
};

/** Três contas: a Ana (que pede para sair), a Bia (que desfaz) e a Carla (em carência). */
async function origem() {
  const env = envConta(), d = await dono(env);
  registrarMigracoes(env, MIGRACOES);
  const ana = await contaPorConvite(env, d.cookie, "Ana Canaria"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia"), carla = await contaPorConvite(env, d.cookie, "Carla Fictícia");
  const id = async (c: { cookie: string }) => (await as(env, c.cookie, "GET", "/api/account")).data.account.id as string;
  const uid = await id(ana), uidBia = await id(bia), uidCarla = await id(carla);
  semear(env, uid, "ana-canario"); semear(env, uidBia, "bia"); semear(env, uidCarla, "carla");
  return { env, d, ana, bia, carla, uid, uidBia, uidCarla };
}
async function confirmar(env: any, conta: { cookie: string }, corpo: Record<string, unknown> = { tipo: "eliminar_conta" }) {
  const id = (await as(env, conta.cookie, "POST", P, corpo)).data.pedido.id as string;
  const r = await as(env, conta.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 200, r.text);
  return id;
}
const vencer = (env: any, id: string) => env.DB.raw.prepare("UPDATE pedido_titular SET executar_em = ? WHERE id = ?").run(Date.now(), id);

/** Ambiente vazio na memória, com as mesmas portas que o script usa. */
function alvoFalso(extra: Record<string, unknown> = {}) {
  const env: any = { DB: fakeD1("0"), MEDIA: fakeR2() }, passos: string[] = [];
  return {
    env, passos, ambiente: "local", abrir: async () => { passos.push("abrir"); return env; }, fechar: async () => {},
    migrar: async (faltam: string[]) => { passos.push("migrar"); for (const n of faltam) { env.DB.raw.exec(readFileSync(join(MIG, n), "utf8")); env.DB.raw.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(n); } },
    abrirApp: async () => { passos.push("app"); }, ...extra,
  };
}
const vazio = (a: { env: any }) => { assert.deepEqual(todos(a.env, "SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite%'"), []); assert.deepEqual([...a.env.MEDIA.m.keys()], []); };
const criar = (env: any, destino: string, extra: Record<string, unknown> = {}) => criarBackup({ env, ambiente: "local", destino, senha: SENHA, ...extra }) as Promise<{ pasta: string; contagens: Record<string, number>; objetos: number }>;
const conferir = (p: string, extra: Record<string, unknown> = {}) => conferirBackup({ pasta: p, senha: SENHA, migracoes: MIGRACOES, ...extra });
const voltar = async (p: string, env: any, alvo: any, extra: Record<string, unknown> = {}) => restaurar({ backup: await conferir(p), diario: await lerDiario({ env, ambiente: "local" }), alvo, ...extra });

test("ciclo inteiro: a conta apagada depois do backup não volta; o desfeito continua desfeito; o resto volta igual", async (t) => {
  const dir = pasta(t), c = await origem();
  c.env.DB.raw.prepare("INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos) VALUES (?, '2026-12-01', 'hoje', 1, 1)").run(await pseudonimoDe("salt-que-ninguem-passou", c.uid));
  const apagada = await confirmar(c.env, c.ana), desfeita = await confirmar(c.env, c.bia), esperando = await confirmar(c.env, c.carla);
  const antes = retrato(c.env, c.uidBia), tabelas = todos(c.env, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'busca_%' AND name NOT LIKE 'sqlite%'").map((x: any) => x.name);
  const contagens = Object.fromEntries(tabelas.map((n: string) => [n, SEM_LINHAS.includes(n) ? 0 : um(c.env, `SELECT COUNT(*) AS n FROM ${n}`).n]));
  const b = await criar(c.env, dir);
  assert.deepEqual(b.contagens, contagens, "toda tabela entra, sem lista de nomes");

  // depois do backup: a Ana é apagada de verdade e a Bia desfaz
  vencer(c.env, apagada);
  assert.equal((await as(c.env, (await entrar(c.env, c.bia.auth)).cookie, "POST", `${P}/${desfeita}/desfazer`, {})).status, 200);
  await rodarTitular(c.env, Date.now());
  assert.equal(um(c.env, "SELECT estado FROM pedido_titular WHERE id = ?", apagada).estado, "comprovado");

  const alvo = alvoFalso(), quando = Date.now() + H, r = await voltar(b.pasta, c.env, alvo, { agora: quando });
  assert.deepEqual(r.contagens, contagens, "contagem por tabela na carga");
  assert.equal(r.eliminacoes, 1);
  for (const texto of [c.uid, "ana-canario", "Ana Canaria"]) assert.deepEqual(ondeAparece(alvo.env, texto), [], texto);
  assert.deepEqual([...alvo.env.MEDIA.m.keys()].filter((k) => k.includes(c.uid)), []);
  assert.equal(um(alvo.env, "SELECT COUNT(*) AS n FROM uso_detalhado").n, 0, "a medição detalhada é opcional: sai toda");
  const p = (id: string) => um(alvo.env, "SELECT estado, user_id, executar_em FROM pedido_titular WHERE id = ?", id);
  assert.equal(p(apagada).estado, "comprovado");
  assert.deepEqual([p(desfeita).estado, p(desfeita).user_id], ["cancelado", null]);
  assert.deepEqual([p(esperando).estado, p(esperando).executar_em], ["em_carencia", quando + CARENCIA_MS], "ninguém perde a carência");
  const semPrazo = (s: string) => s.replace(/"exclusao_nao_antes":[^,}]+/, "");
  assert.equal(semPrazo(retrato(alvo.env, c.uidBia)), semPrazo(antes));
  assert.deepEqual(alvo.env.MEDIA.m.get(`u/${c.uidBia}/m1`), new Uint8Array([1, 2, 3]));
  assert.equal(um(alvo.env, "SELECT COUNT(*) AS n FROM busca WHERE user_id = ?", c.uidBia).n, um(c.env, "SELECT COUNT(*) AS n FROM busca WHERE user_id = ?", c.uidBia).n, "os gatilhos não duplicam a busca");
  assert.equal(alvo.passos.at(-1), "app", "o app só abre no fim");
  assert.deepEqual([...alvo.env.MEDIA.m.keys()].filter((k) => k.startsWith("titular-restauracao/")), []);
});

test("na pasta não há nada legível: nem conteúdo, nem nome de arquivo do R2; só o dono do computador abre", async (t) => {
  const dir = pasta(t), c = await origem(), b = await criar(c.env, dir);
  const arquivos = readdirSync(b.pasta);
  assert.ok(arquivos.length > 4);
  assert.equal(statSync(b.pasta).mode & 0o777, 0o700);
  for (const a of arquivos) {
    const f = join(b.pasta, a), bytes = readFileSync(f);
    assert.equal(statSync(f).mode & 0o777, 0o600, a);
    for (const x of [c.uid, "Canaria", "ana-canario", "@exemplo.com", "CREATE TABLE", SENHA]) assert.ok(!bytes.includes(x) && !a.includes(x), `${a}: ${x}`);
  }
  const outro = await criar(c.env, dir, { agora: Date.now() + 5000 });
  assert.equal(existsSync(b.pasta), true, "o backup antigo fica");
  assert.notDeepEqual(readFileSync(join(outro.pasta, "banco.cifrado")), readFileSync(join(b.pasta, "banco.cifrado")));
});

test("backup ruim: cada defeito tem a sua mensagem, e nada é restaurado", async (t) => {
  const dir = pasta(t), c = await origem(), b = await criar(c.env, dir);
  await assert.rejects(conferir(b.pasta, { senha: "outra senha qualquer" }), /senha errada/i);
  const f = (n: string) => join(b.pasta, n), nomes = readdirSync(b.pasta).filter((n) => n.startsWith("r2-"));
  const comDefeito = async (n: string, estraga: (b: Buffer) => Buffer, erro: RegExp) => {
    const certo = readFileSync(f(n));
    writeFileSync(f(n), estraga(Buffer.from(certo)));
    await assert.rejects(conferir(b.pasta), erro, n);
    writeFileSync(f(n), certo);
  };
  const vira = (x: Buffer) => { x[x.length >> 1]! ^= 1; return x; };
  for (const n of ["banco.cifrado", "manifesto.cifrado", nomes[0]!]) await comDefeito(n, vira, new RegExp(`corrompido.*${n.replace(".", "\\.")}|${n.replace(".", "\\.")}.*corrompido`, "i"));
  await comDefeito("banco.cifrado", (x) => x.subarray(0, 10), /corrompido/i);
  await comDefeito("cabecalho.json", () => Buffer.from("{"), /cabe[cç]alho/i);
  await comDefeito("cabecalho.json", (x) => Buffer.from(JSON.stringify({ ...JSON.parse(x.toString()), formato: 99 })), /mais nov/i);
  await comDefeito("cabecalho.json", (x) => { const j = JSON.parse(x.toString()); return Buffer.from(JSON.stringify({ ...j, scrypt: { ...j.scrypt, N: 2 ** 30 } })); }, /cabe[cç]alho/i);
  await comDefeito(nomes[0]!, () => readFileSync(f(nomes[1]!)), /corrompido/i); // um arquivo no lugar do outro
  renameSync(f(nomes[0]!), join(dir, "fora"));
  await assert.rejects(conferir(b.pasta), new RegExp(`falta.*${nomes[0]}`, "i"));
  renameSync(join(dir, "fora"), f(nomes[0]!));
  await assert.rejects(conferir(b.pasta, { migracoes: MIGRACOES.slice(0, -1) }), new RegExp(`mais novo que o código.*${MIGRACOES.at(-1)}`, "is"));
  await conferir(b.pasta); // de volta ao normal
  unlinkSync(f("manifesto.cifrado"));
  await assert.rejects(conferir(b.pasta), /incompleto/i);
  await assert.rejects(conferir(join(dir, "nao-existe")), /não achei/i);
});

test("destino com dados (tabela ou arquivo) é recusado e fica como estava", async (t) => {
  const c = await origem(), b = await criar(c.env, pasta(t));
  const comTabela = alvoFalso(); comTabela.env.DB.raw.exec("CREATE TABLE minha (x); INSERT INTO minha VALUES (7)");
  await assert.rejects(voltar(b.pasta, c.env, comTabela), /não está vazio/);
  assert.deepEqual(todos(comTabela.env, "SELECT x FROM minha"), [{ x: 7 }]);
  const comArquivo = alvoFalso(); comArquivo.env.MEDIA.m.set("u/x/1", new Uint8Array([1]));
  await assert.rejects(voltar(b.pasta, c.env, comArquivo), /não está vazio/);
  assert.deepEqual([...comArquivo.env.MEDIA.m.keys()], ["u/x/1"]);
});

test("falha em qualquer passo: o destino volta a ficar vazio", async (t) => {
  const c = await origem(), b = await criar(c.env, pasta(t));
  const quebra: [string, (a: any) => void][] = [
    ["R2", (a) => { const put = a.env.MEDIA.put; let n = 0; a.env.MEDIA.put = async (...x: unknown[]) => { if (++n === 3) throw new Error("r2 fora"); return put(...x); }; }],
    ["D1", (a) => { const batch = a.env.DB.batch; a.env.DB.batch = async (s: any[]) => { if (s.length > 100) throw new Error("d1 fora"); return batch(s); }; }],
    ["lote que cai e não entrou", (a) => { a.env.DB.batch = async (s: any[]) => { if (s.length > 100) throw new Error("fetch failed"); return s.map((x) => x.allSync()); }; }],
    ["arquivo trocado no caminho", (a) => { const get = a.env.MEDIA.get; a.env.MEDIA.get = async (k: string) => k.startsWith("u/") ? { body: new Response(new Uint8Array([9])).body } : get(k); }],
    ["app", (a) => { a.abrirApp = async () => { throw new Error("o app não respondeu"); }; }],
  ];
  for (const [nome, estraga] of quebra) {
    const alvo = alvoFalso(); estraga(alvo);
    await assert.rejects(voltar(b.pasta, c.env, alvo), undefined, nome);
    vazio(alvo);
  }
});

test("a conexão cai no meio da carga: tenta uma vez mais; se o lote já tinha entrado, não repete", async (t) => {
  const c = await origem(), b = await criar(c.env, pasta(t));
  for (const entrou of [false, true]) {
    const alvo = alvoFalso(), batch = alvo.env.DB.batch; let lotes = 0;
    alvo.env.DB.batch = async (s: any[]) => { if (s.length <= 100 || ++lotes > 1) return batch(s); if (entrou) await batch(s); throw new Error("fetch failed"); };
    await voltar(b.pasta, c.env, alvo);
    assert.equal(um(alvo.env, "SELECT COUNT(*) AS n FROM user").n, 4, String(entrou));
  }
});

test("backup de versão anterior: carrega, aplica as migrations que faltam e segue", async (t) => {
  const velhas = MIGRACOES.slice(0, -1), ultima = MIGRACOES.at(-1)!;
  const env: any = { DB: fakeD1(ultima), MEDIA: fakeR2() };
  registrarMigracoes(env, velhas);
  const b = await criar(env, pasta(t)), alvo = alvoFalso();
  await voltar(b.pasta, env, alvo);
  assert.ok(alvo.passos.includes("migrar"));
  assert.deepEqual(todos(alvo.env, "SELECT name FROM d1_migrations ORDER BY name").map((x: any) => x.name), MIGRACOES);
  const semEfeito = alvoFalso({ migrar: async () => {} });
  await assert.rejects(voltar(b.pasta, env, semEfeito), /migrations/i);
  vazio(semEfeito);
});

test("eliminação pedida E feita depois do backup: o pedido não está nele, então não abre sem o aceite com o número certo", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await origem(), b = await criar(c.env, pasta(t));
  await confirmar(c.env, c.ana, { tipo: "eliminar_categoria", categoria: "comida" });
  const alvo = alvoFalso();
  await assert.rejects(voltar(b.pasta, c.env, alvo), /1 eliminaç.*comida/s);
  vazio(alvo);
  await assert.rejects(voltar(b.pasta, c.env, alvoFalso(), { aceitarSemPedido: 2 }), /1 eliminaç/);
  assert.equal((await voltar(b.pasta, c.env, alvoFalso(), { aceitarSemPedido: 1 })).semPedido, 1);
  assert.equal((await voltar(b.pasta, c.env, alvoFalso(), { ensaio: true })).semPedido, 1, "o ensaio só avisa: ninguém entra nele");
});

test("categoria pedida antes e confirmada depois do backup: apaga de novo, até o arquivo que ficou sem linha no banco", async (t) => {
  const c = await origem();
  c.env.MEDIA.m.set(`u/${c.uid}/solto`, new Uint8Array([7]));
  const id = (await as(c.env, c.ana.cookie, "POST", P, { tipo: "eliminar_categoria", categoria: "midia" })).data.pedido.id;
  const b = await criar(c.env, pasta(t));
  assert.equal((await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 200);
  const alvo = alvoFalso(), list = alvo.env.MEDIA.list;
  // como no R2 de verdade: a data de envio é a da restauração, mais nova que o pedido
  alvo.env.MEDIA.list = async (o: any) => { const r = await list(o); return { ...r, objects: r.objects.map((x: any) => ({ ...x, uploaded: new Date(Date.now() + H) })) }; };
  assert.equal((await voltar(b.pasta, c.env, alvo)).eliminacoes, 1);
  assert.deepEqual([...alvo.env.MEDIA.m.keys()].filter((k) => k.includes(c.uid)), []);
  assert.equal(um(alvo.env, "SELECT COUNT(*) AS n FROM media WHERE user_id = ?", c.uid).n, 0);
  assert.equal(um(alvo.env, "SELECT COUNT(*) AS n FROM session WHERE user_id = ?", c.uid).n, 1, "o resto da conta fica");
});

/** Categoria confirmada que falhou, com o dado do mesmo dia e, depois dela, o do dia seguinte. */
async function categoriaQueFalhou() {
  const c = await origem();
  c.env.DB.raw.exec("CREATE TRIGGER falha BEFORE DELETE ON measurement BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END");
  const id = await confirmar(c.env, c.ana, { tipo: "eliminar_categoria", categoria: "medidas" });
  c.env.DB.raw.exec("DROP TRIGGER falha");
  c.env.DB.raw.prepare("INSERT INTO measurement (user_id, date, waist_cm, updated_at) VALUES (?, '2026-12-02', 80, ?)").run(c.uid, Date.now() - 1000);
  c.env.DB.raw.prepare("INSERT INTO measurement (user_id, date, waist_cm, updated_at) VALUES (?, '2027-01-09', 79, ?)").run(c.uid, Date.now() + 26 * H);
  return { ...c, id };
}

test("categoria confirmada que falhou e venceu: a eliminação é reaplicada e contada, e o que veio nos dias seguintes fica", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await categoriaQueFalhou();
  await rodarTitular(c.env, Date.now() + 2.5 * H);
  const p = um(c.env, "SELECT estado, user_id FROM pedido_titular WHERE id = ?", c.id);
  assert.deepEqual([p.estado, p.user_id], ["expirado", c.uid]);
  const b = await criar(c.env, pasta(t));
  for (const extra of [{}, { ensaio: true }]) {
    const alvo = alvoFalso(), r = await voltar(b.pasta, c.env, alvo, extra);
    assert.deepEqual([r.eliminacoes, r.vencidas, r.posteriores], [1, 1, 1]);
    assert.deepEqual(todos(alvo.env, "SELECT date FROM measurement WHERE user_id = ?", c.uid), [{ date: "2027-01-09" }]);
    assert.equal(um(alvo.env, "SELECT estado FROM pedido_titular WHERE id = ?", c.id).estado, "falhou", "há registro posterior: o app não dá por provado");
  }
  // pediu de novo e saiu: o vencido já está cumprido e não apaga mais nada
  c.env.DB.raw.prepare("DELETE FROM measurement WHERE date = '2027-01-09'").run();
  const limpo = alvoFalso(), rl = await voltar((await criar(c.env, pasta(t))).pasta, c.env, limpo);
  assert.deepEqual([rl.vencidas, rl.posteriores, um(limpo.env, "SELECT estado FROM pedido_titular WHERE id = ?", c.id).estado], [1, 0, "comprovado"]);
  await confirmar(c.env, c.ana, { tipo: "eliminar_categoria", categoria: "medidas" });
  c.env.DB.raw.prepare("INSERT INTO measurement (user_id, date, waist_cm, updated_at) VALUES (?, '2026-12-03', 78, ?)").run(c.uid, Date.now() + 2000);
  const outro = await criar(c.env, pasta(t)), alvo = alvoFalso();
  assert.equal((await voltar(outro.pasta, c.env, alvo)).vencidas, 0);
  assert.deepEqual(todos(alvo.env, "SELECT date FROM measurement WHERE user_id = ?", c.uid), [{ date: "2026-12-03" }]);
});

test("já apagou uma vez e sobrou registro novo: passa; mas se agora o apagar der erro, não passa por isso", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await categoriaQueFalhou();
  await rodarTitular(c.env, Date.now() + 1.1 * H);
  const p = um(c.env, "SELECT estado, contagens, verificacao FROM pedido_titular WHERE id = ?", c.id);
  assert.ok(p.estado === "falhou" && p.contagens && p.verificacao === "sobrou");
  const r = await voltar((await criar(c.env, pasta(t))).pasta, c.env, alvoFalso());
  assert.deepEqual([r.vencidas, r.posteriores], [0, 1]);
  c.env.DB.raw.prepare("INSERT INTO measurement (user_id, date, waist_cm, updated_at) VALUES (?, '2026-12-03', 81, 1)").run(c.uid);
  c.env.DB.raw.exec("CREATE TRIGGER falha BEFORE DELETE ON measurement BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END");
  const alvo = alvoFalso();
  await assert.rejects(voltar((await criar(c.env, pasta(t))).pasta, c.env, alvo), /não terminou/);
  vazio(alvo);
});

test("eliminação em espera na origem (reserva, 5 tentativas ou R2 fora): na restauração roda na hora, sem esperar", async (t) => {
  t.mock.method(console, "error", () => {});
  const midia = await origem(), apagar = midia.env.MEDIA.delete;
  midia.env.MEDIA.delete = async () => { throw new Error("r2 fora"); };
  await confirmar(midia.env, midia.ana, { tipo: "eliminar_categoria", categoria: "midia" });
  midia.env.MEDIA.delete = apagar;
  assert.ok(um(midia.env, "SELECT reservado_ate FROM pedido_titular").reservado_ate > Date.now());
  assert.equal((await voltar((await criar(midia.env, pasta(t))).pasta, midia.env, alvoFalso())).eliminacoes, 1);
  const conta = await origem(), id = await confirmar(conta.env, conta.ana);
  vencer(conta.env, id);
  conta.env.DB.raw.exec("CREATE TRIGGER falha BEFORE DELETE ON measurement BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END");
  let quando = Date.now();
  for (let i = 0; i < 5; i++, quando += 1.1 * H) await rodarTitular(conta.env, quando);
  conta.env.DB.raw.exec("DROP TRIGGER falha");
  const b = await criar(conta.env, pasta(t), { agora: quando }), alvo = alvoFalso();
  await restaurar({ backup: await conferir(b.pasta), diario: await lerDiario({ env: conta.env, ambiente: "local", agora: quando + 1 }), alvo, agora: quando + 1 });
  assert.equal(um(alvo.env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", conta.uid).n, 0);
});

test("acessos revogados não voltam: sessão, conector, OAuth, desafio, aviso e convite; o opcional volta como não aceito", async (t) => {
  const c = await origem(), run = (sql: string, ...a: unknown[]) => c.env.DB.raw.prepare(sql).run(...a), h = (x: string) => x.repeat(64);
  run("INSERT INTO mcp_token (id, user_id, hash, label, created_at) VALUES ('m1', ?, ?, 'x', 1)", c.uidBia, h("a"));
  run("INSERT INTO oauth_client (id, name, redirect_uris, created_at) VALUES ('cliente-ficticio-1', 'x', '[]', 1)");
  run("INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, 'https://exemplo.com/p', 'x', 'x', 1)", c.uidBia);
  run("INSERT INTO espelho_token (id, user_id, hash, created_at, expires_at) VALUES ('aaaaaaaaaaaaaaaa', ?, ?, 1, 9999999999999)", c.uidBia, h("b"));
  run("INSERT INTO auth_challenge (id, challenge, kind, expires_at) VALUES ('d1', 'x', 'login', 9999999999999)");
  run("INSERT INTO invites (code_hash, id, created_by, email, created_at, expires_at) SELECT ?, 'aberto', id, 'nova@exemplo.com', 1, 9999999999999 FROM user WHERE role = 'owner'", h("c"));
  for (const doc of ["medicao_detalhada", "transferencia_ia", "saude_dados"]) run("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES (?, ?, 'v', 1)", c.uidBia, doc);
  run("INSERT INTO auth_falhas (key, falhas, updated_at) VALUES ('alvo:ficticio', 3, 1)");
  const b = await criar(c.env, pasta(t)), alvo = alvoFalso(), agora = Date.now();
  assert.ok(um(c.env, "SELECT COUNT(*) AS n FROM sessions").n > 0);
  for (const n of SEM_LINHAS) assert.equal(b.contagens[n], 0, `${n} fica fora do backup`);
  await voltar(b.pasta, c.env, alvo, { agora });
  for (const n of [...ACESSOS, ...SEM_LINHAS, "uso_detalhado", "uso_marca_dia"]) assert.equal(um(alvo.env, `SELECT COUNT(*) AS n FROM ${n}`).n, 0, n);
  assert.equal(um(alvo.env, "SELECT COUNT(*) AS n FROM invites WHERE used_at IS NULL AND expires_at >= ?", agora).n, 0);
  assert.ok(um(alvo.env, "SELECT COUNT(*) AS n FROM invites WHERE used_at IS NOT NULL").n >= 3, "o convite usado segue no histórico");
  assert.ok(um(alvo.env, "SELECT COUNT(*) AS n FROM passkeys").n >= 4, "a passkey é como a pessoa volta a entrar");
  const estado = (doc: string) => um(alvo.env, "SELECT acao FROM consent WHERE user_id = ? AND doc = ? ORDER BY id DESC LIMIT 1", c.uidBia, doc).acao;
  assert.deepEqual(["medicao_detalhada", "transferencia_ia", "saude_dados", "termos"].map(estado), ["revogado", "revogado", "aceito", "aceito"]);
  const app = envConta(); app.DB = alvo.env.DB; app.MEDIA = alvo.env.MEDIA;
  assert.equal((await as(app, c.bia.cookie, "GET", "/api/account")).status, 401, "o cookie de antes não entra");
  assert.equal((await as(app, (await entrar(app, c.bia.auth)).cookie, "GET", "/api/account")).status, 200, "com a passkey, entra");
});

test("toda tabela com segredo de acesso tem decisão: ou esvazia na restauração, ou está aqui com o motivo", () => {
  const FICA: Record<string, string> = {
    passkeys: "é como a pessoa entra; a removida é listada antes de restaurar", recovery_codes: "idem", user_google: "idem", chave_ia: "cifrada com a KEK; idem",
    invites: "os abertos vencem na restauração", espelho_token_apagado: "só o hash do que já acabou", consent: "hash do texto e do IP, prova do aceite",
    chave_ia_uso: "o id da chave e a contagem, sem a chave", espelho_uso: "o id do token e contagens, sem o token",
    mcp_previa: "vence em minutos e só vale com um token do conector", texto_legal: "hash de texto público", catalogo_midia: "hash de arquivo público",
  };
  const db = fakeD1().raw, nomes = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'busca%' AND name NOT LIKE 'sqlite%'").all() as any[]).map((x) => x.name as string);
  for (const n of [...ACESSOS, ...SEM_LINHAS]) assert.ok(nomes.includes(n), `${n} não existe no esquema`);
  const comSegredo = nomes.filter((n) => (db.prepare(`PRAGMA table_xinfo(${n})`).all() as any[]).some((c) => /hash|token|secret|challenge|endpoint|credential|public_key|^sub$|cifra/.test(c.name)));
  assert.deepEqual(comSegredo.filter((n) => !(n in FICA) && !ACESSOS.includes(n) && !SEM_LINHAS.includes(n)), [], "tabela nova com segredo: decida se ela volta");
});

test("cópia com mais de 7 dias (por horas) e backup de outro ambiente: não restaura, nem abre o destino", async (t) => {
  const c = await origem(), dia = 24 * H, agora = Date.now(), nega = async (backup: any, extra: Record<string, unknown>, erro: RegExp) => {
    const alvo = alvoFalso(extra.alvo as object);
    await assert.rejects(restaurar({ backup, diario: await lerDiario({ env: c.env, ambiente: backup.manifesto.ambiente }), agora, ...extra, alvo }), erro);
    assert.deepEqual(alvo.passos, []);
  };
  const velho = await conferir((await criar(c.env, pasta(t), { agora: agora - 7 * dia - 60_000 })).pasta);
  await nega(velho, {}, /mais de 7 dias/); await nega(velho, { ensaio: true }, /mais de 7 dias/);
  await restaurar({ backup: await conferir((await criar(c.env, pasta(t), { agora: agora - 7 * dia + 60_000 })).pasta), diario: await lerDiario({ env: c.env, ambiente: "local" }), alvo: alvoFalso(), agora });
  const staging = await conferir((await criar(c.env, pasta(t), { ambiente: "staging" })).pasta);
  await nega(staging, {}, /backup é de staging.*local/s);
  await nega(staging, { alvo: { ambiente: "producao" } }, /backup é de staging.*producao/s);
  await restaurar({ backup: staging, diario: await lerDiario({ env: c.env, ambiente: "staging" }), alvo: alvoFalso(), ensaio: true });
});

test("banco grande demais para o D1 devolver: criar falha antes de ler, com o tamanho e o limite", async (t) => {
  const env: any = { DB: fakeD1(), MEDIA: fakeR2() }, dir = pasta(t), batch = env.DB.batch; let lotes = 0;
  registrarMigracoes(env, MIGRACOES);
  env.DB.batch = async (s: any[]) => { lotes++; return (await batch(s)).map((r: any) => ({ ...r, meta: { ...r.meta, size_after: 51 * 1024 ** 2 } })); };
  await assert.rejects(criar(env, dir), /51(,0)? MB.*50 MB/);
  assert.deepEqual([lotes, readdirSync(dir)], [1, []]);
});

test("eliminação que não termina: não abre", async (t) => {
  t.mock.method(console, "error", () => {});
  const c = await origem(), id = await confirmar(c.env, c.ana);
  c.env.DB.raw.exec("CREATE TRIGGER falha BEFORE DELETE ON measurement BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END");
  const b = await criar(c.env, pasta(t));
  c.env.DB.raw.exec("DROP TRIGGER falha");
  vencer(c.env, id); await rodarTitular(c.env, Date.now());
  const alvo = alvoFalso();
  await assert.rejects(voltar(b.pasta, c.env, alvo), /não terminou.*Esperar não resolve/s);
  vazio(alvo);
});

test("diário: sem ele, velho, de outro ambiente, incompleto ou fora do prazo de guarda, não restaura", async (t) => {
  const c = await origem(), dir = pasta(t), id = await confirmar(c.env, c.ana);
  vencer(c.env, id); await rodarTitular(c.env, Date.now());
  const b = await criar(c.env, dir), backup = await conferir(b.pasta), diario: any = await lerDiario({ env: c.env, ambiente: "local" });
  const nega = async (d: any, erro: RegExp) => { const alvo = alvoFalso(); await assert.rejects(restaurar({ backup, diario: d, alvo }), erro); assert.deepEqual(alvo.passos, []); };
  await nega(undefined, /diário/i);
  await nega({ ...diario, em: backup.manifesto.criadoEm - 1 }, /antes do backup/);
  await nega({ ...diario, ambiente: "staging" }, /ambiente/);
  await nega({ ...diario, chaves: [] }, /faltam? 1/);
  await nega({ ...diario, chaves: [], temArquivos: false }, /vazi/);
  await nega({ ...diario, em: backup.manifesto.criadoEm + RETENCAO_DIARIO_MS + 25 * H }, /14 dias/);
  await restaurar({ backup, diario, alvo: alvoFalso() });
});

test("tabela, tipo e gatilho que ainda não existem hoje entram sozinhos; mais de mil arquivos também", async (t) => {
  const env: any = { DB: fakeD1(), MEDIA: fakeR2() };
  registrarMigracoes(env, MIGRACOES);
  env.DB.raw.exec(`CREATE TABLE "tabela nova" (id INTEGER PRIMARY KEY AUTOINCREMENT, b BLOB, r REAL, t TEXT, dobro INTEGER GENERATED ALWAYS AS (id * 2) STORED);
    CREATE TABLE eco (id INTEGER, UNIQUE (id));
    CREATE INDEX nova_t ON "tabela nova" (t);
    CREATE VIEW nova_v AS SELECT id FROM "tabela nova";
    CREATE TRIGGER nova_g AFTER INSERT ON "tabela nova" BEGIN INSERT INTO eco VALUES (NEW.id); END;
    INSERT INTO "tabela nova" (b, r, t) VALUES (x'00ff10', 0.1, 'aspas '' e "ç" 😀'), (NULL, 71, NULL), (NULL, 0.1234567890123456789, 'x'), (NULL, 71.35, '71'), (NULL, 3, 'a' || char(0) || 'b'), (NULL, -2.5, '[1,"\\u0041"]'), (x'', -1e300, '');
    DELETE FROM "tabela nova" WHERE id = 7;`);
  // mais de 1 MB de texto (vários comandos), na mesma ordem
  env.DB.raw.exec(`CREATE TABLE longa (n INTEGER, t TEXT); INSERT INTO longa WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 3000) SELECT 3001 - i, printf('%.1000c', 'é') || i FROM c`);
  for (let i = 0; i < 1003; i++) env.MEDIA.m.set(`catalogo/x/${i}`, new Uint8Array([i & 255]));
  const b = await criar(env, pasta(t)), alvo = alvoFalso();
  assert.equal(b.objetos, 1003);
  await voltar(b.pasta, env, alvo);
  for (const q of [`SELECT *, typeof(r), typeof(t), length(t) FROM "tabela nova"`, "SELECT rowid, n, t FROM longa", "SELECT * FROM eco", "SELECT * FROM nova_v", "SELECT * FROM sqlite_sequence WHERE name = 'tabela nova'", "SELECT type, name, sql FROM sqlite_master WHERE name LIKE '%nova%' ORDER BY name"]) assert.deepEqual(todos(alvo.env, q), todos(env, q), q);
  assert.equal(alvo.env.MEDIA.m.size, 1003);
});

test("banco que muda de forma no meio da leitura ou sem o registro de migrations: não vira backup, nem deixa pasta", async (t) => {
  const dir = pasta(t), env: any = { DB: fakeD1(), MEDIA: fakeR2() };
  await assert.rejects(criar(env, dir), /migrations/);
  registrarMigracoes(env, MIGRACOES);
  const get = env.MEDIA.get; env.MEDIA.m.set("a", new Uint8Array([1]));
  env.MEDIA.get = async () => { throw new Error("r2 fora"); };
  await assert.rejects(criar(env, dir), /r2 fora/);
  assert.deepEqual(readdirSync(dir), []);
  // tabela, coluna ou índice novos entre a leitura do esquema e a dos dados (a migration de outra pessoa entrando agora)
  const batch = env.DB.batch;
  for (const [i, sql] of ["CREATE TABLE exame_novo (user_id TEXT); INSERT INTO exame_novo VALUES ('u')", "ALTER TABLE exame_novo ADD COLUMN v TEXT", "DROP TABLE exame_novo"].entries()) for (const quando of [2, 3]) {
    let n = 0; const sufixo = `${i}${quando}`;
    env.DB.batch = async (st: any[]) => { if (++n === quando) env.DB.raw.exec(sql.replaceAll("exame_novo", i ? "velha" + sufixo : "nova" + sufixo)); return batch(st); };
    if (i) env.DB.raw.exec(`CREATE TABLE velha${sufixo} (user_id TEXT)`);
    await assert.rejects(criar(env, dir), /mudou de forma/, `${sql} no lote ${quando}`);
    assert.deepEqual(readdirSync(dir), []);
  }
  env.DB.batch = batch;
  env.MEDIA.get = async () => null; // apagado entre a lista e a leitura
  assert.equal(((await criar(env, dir)) as any).sumiram, 1);
  env.MEDIA.get = get;
});

// ---- linha de comando: nada sai do local sem opção explícita e o nome do banco digitado ----
function comando(resposta = "") {
  const abertos: string[] = [], linhas: string[] = [];
  const env: any = { DB: fakeD1(), MEDIA: fakeR2() };
  registrarMigracoes(env, MIGRACOES);
  const deps = {
    log: (s: string) => { linhas.push(s); }, lerSenha: async () => SENHA, perguntar: async () => resposta, dadoRealLiberado: true,
    abrir: async ({ ambiente }: { ambiente: string }) => { abertos.push(ambiente); return { env, fechar: async () => {} }; },
  };
  return { env, abertos, linhas, rodar: (...a: string[]) => main(a, deps) };
}

test("comando: o padrão é local; staging e produção pedem o nome exato do banco, antes de qualquer acesso", async (t) => {
  const dir = pasta(t), local = comando();
  await local.rodar("criar", "--destino", dir);
  assert.deepEqual(local.abertos, ["local"]);
  for (const [ambiente, banco] of [["staging", "ciclo-db-staging"], ["producao", AMBIENTES.producao.banco]] as const) {
    for (const resposta of ["", "sim", "s", banco + " ", banco.toUpperCase()]) {
      const c = comando(resposta);
      await assert.rejects(c.rodar("criar", "--destino", dir, "--ambiente", ambiente), /não confere/, resposta);
      assert.deepEqual(c.abertos, []);
    }
    const c = comando(banco);
    await c.rodar("criar", "--destino", dir, "--ambiente", ambiente);
    assert.deepEqual(c.abertos, [ambiente]);
  }
  await assert.rejects(comando().rodar("criar", "--destino", dir, "--ambiente", "prod"), /--ambiente/);
  await assert.rejects(comando().rodar("restaurar", "--backup", dir, "--diario-de", "producao", "--ambiente", "local"), /--para/);
});

test("comando: a senha nunca vem por argumento, e o destino nunca fica dentro de um repositório", async (t) => {
  const dir = pasta(t), c = comando();
  await assert.rejects(c.rodar("criar", "--destino", dir, `--senha=${SENHA}`), (e: Error) => /CICLO_BACKUP_SENHA/.test(e.message) && !e.message.includes(SENHA));
  await assert.rejects(main(["criar", "--destino", dir], { log() {}, abrir: async () => assert.fail("abriu"), lerSenha: async () => "curta" }), /12 caracteres/);
  const atalho = join(dir, "atalho"); symlinkSync(join(ROOT, "docs"), atalho);
  const outro = join(dir, "outro-repo"); mkdirSync(join(outro, ".git"), { recursive: true });
  for (const p of [ROOT, join(ROOT, "pasta-nova/funda"), atalho, join(atalho, "x"), join(outro, "y")]) await assert.rejects(c.rodar("criar", "--destino", p), /repositório/, p);
  assert.equal(existsSync(join(ROOT, "pasta-nova")), false);
  assert.deepEqual(c.abertos, []);
  await c.rodar("criar", "--destino", dir);
  assert.ok(!c.linhas.join("\n").includes(SENHA));
  assert.match(readFileSync(join(ROOT, ".gitignore"), "utf8"), /^\*\.cifrado$/m);
});

test("comando: produção e staging (tem o espelho da conta do dono) recusados até a decisão, sem opção que contorne; nada é aberto; o local segue livre", async (t) => {
  const dir = pasta(t), c = comando(), local = await criar(c.env, dir), abertos: string[] = [];
  const rodar = (...a: string[]) => main(a, { log() {}, lerSenha: async () => SENHA, perguntar: async () => assert.fail("perguntou"), abrir: async (o: any) => { abertos.push(o.ambiente); return { env: c.env, fechar: async () => {} }; } });
  for (const [amb, fim] of [["producao", ""], ["staging", "-staging"]] as const) {
    const b = await criar(c.env, dir, { ambiente: amb }), novos = ["--banco", `ciclo-db-r20990105${fim}`, "--bucket", `ciclo-media-r20990105${fim}`];
    for (const a of [["criar", "--destino", dir, "--ambiente", amb], ["diario", "--destino", dir, "--ambiente", amb], ["ensaiar", "--backup", b.pasta, "--diario-de", amb], ["ensaiar", "--backup", b.pasta, "--diario", dir],
      ["restaurar", "--backup", b.pasta, "--diario-de", amb, "--ambiente", amb, ...novos], ["restaurar", "--backup", local.pasta, "--diario-de", amb, "--para", join(dir, "x")]]) await assert.rejects(rodar(...a), /decisão do dono.*docs\/runbook-backup\.md/s, a.join(" "));
    for (const extra of ["--dado-real-liberado", "--dadoRealLiberado", "--force"]) await assert.rejects(rodar("criar", "--destino", dir, "--ambiente", amb, extra));
  }
  assert.deepEqual(abertos, []);
  await rodar("criar", "--destino", join(dir, "outra"));
  assert.deepEqual(abertos, ["local"]); // o ensaio local sem liberar nada está no teste de verdade, no fim
  const fonte = readFileSync(join(ROOT, "scripts/backup.mjs"), "utf8") + readFileSync(join(ROOT, "scripts/backup/ambiente.mjs"), "utf8");
  assert.match(fonte, /DADO_REAL_LIBERADO = false;/);
  assert.ok(!/env\.[A-Z_]*(PRODUCAO|LIBERAD)/.test(fonte));
});

test("por que o staging trava inteiro: o espelho manual não deixa marca, e desligar a conta não apaga a cópia", () => {
  const manual = readFileSync(join(ROOT, "apps/worker/src/dev-espelho.ts"), "utf8"), conta = readFileSync(join(ROOT, "apps/worker/src/auth-conta.ts"), "utf8");
  assert.ok(!/espelho_conta|espelho_rodada/.test(manual), "se passar a marcar, a trava pode olhar a marca");
  assert.match(conta, /UPDATE user SET espelho_autorizado = \?2/);
});

test("comando: cópia vencida barra a próxima; `vencidos` lista e só apaga com a palavra digitada", async (t) => {
  const dir = pasta(t), agora = Date.now(), c = comando(), prazo = 7 * 24 * H;
  const velho = (await criar(c.env, dir, { agora: agora - prazo - 60_000 })).pasta, novo = (await criar(c.env, dir, { agora: agora - prazo + 60_000 })).pasta;
  const resto = join(dir, "ciclo-backup-local-2026-01-01T000000.parcial"), minha = join(dir, "ciclo-backup-local-2026-01-02T000000"), fotos = join(dir, "fotos");
  for (const p of [resto, minha, fotos]) mkdirSync(p);
  writeFileSync(join(resto, "banco.cifrado"), "x"); writeFileSync(join(minha, "anotacao.txt"), "x");
  await assert.rejects(c.rodar("criar", "--destino", dir), /vencida.*vencidos/s);
  assert.deepEqual(c.abertos, []);
  await assert.rejects(comando("sim").rodar("vencidos", "--destino", dir), /nada foi apagado/i);
  assert.ok(existsSync(velho));
  const sim = comando("apagar");
  await sim.rodar("vencidos", "--destino", dir);
  assert.deepEqual([velho, resto, novo, minha, fotos].map((p) => existsSync(p)), [false, false, true, true, true], "só o que é do backup e venceu");
  assert.match(sim.linhas.join("\n"), /anotacao\.txt/);
  rmSync(minha, { recursive: true });
  await c.rodar("criar", "--destino", dir);
  await c.rodar("conferir", "--backup", novo);
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  assert.match(c.linhas.join("\n"), /apagar até \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}/i);
  assert.ok(c.linhas.join("\n").includes(quando.format(agora - prazo + 60_000 + prazo)), "o prazo conta da criação, por horas");
});

test("comando: pasta sincronizada com a nuvem é recusada no destino e no --para, também por atalho", async (t) => {
  const dir = pasta(t), c = comando(), b = await criar(c.env, dir);
  for (const n of ["Library/Mobile Documents/com~apple~CloudDocs", "Library/CloudStorage/GoogleDrive-ficticio@exemplo.com/Meu Drive", "Dropbox (Pessoal)", "OneDrive - Empresa", "Google Drive", "iCloud Drive"]) {
    const p = join(dir, n), atalho = join(dir, "atalho"); mkdirSync(p, { recursive: true }); rmSync(atalho, { force: true }); symlinkSync(p, atalho);
    for (const x of [p, join(p, "nova"), atalho]) {
      await assert.rejects(c.rodar("criar", "--destino", x), /nuvem/, x);
      await assert.rejects(c.rodar("restaurar", "--backup", b.pasta, "--diario-de", "local", "--para", join(x, "novo")), /nuvem/, x);
    }
  }
  assert.deepEqual(c.abertos, []);
  await c.rodar("criar", "--destino", join(dir, "sem-dropbox"));
});

test("comando: o diário guardado em arquivo serve para restaurar", async (t) => {
  const dir = pasta(t), c = comando();
  c.env.MEDIA.m.set(chaveDoDiario({ id: "ab12", tipo: "eliminar_conta", categoria: null, estado: "cancelado", dia: "2026-12-30" }), new Uint8Array());
  await c.rodar("diario", "--destino", dir);
  const p = readdirSync(dir).find((n) => n.startsWith("ciclo-diario-"))!;
  const m = abrirCofre(join(dir, p), SENHA).manifesto;
  assert.deepEqual([m.tipo, m.chaves.length, lerChaveDoDiario(m.chaves[0])!.id], ["diario", 1, "ab12"]);
  await assert.rejects(conferir(join(dir, p)), /diário/, "um diário não é um backup");
});

test("remoto (executor falso): config aponta só para o ambiente pedido; o id vem da conta; local nunca é remoto", async () => {
  const id = "11111111-2222-4333-8444-555555555555";
  const local = JSON.stringify(configDe("local"));
  assert.ok(!/remote/.test(local) && local.includes(AMBIENTES.local.banco) && !local.includes("staging"));
  for (const [ambiente, banco, bucket] of [["staging", "ciclo-db-staging", "ciclo-media-staging"], ["producao", AMBIENTES.producao.banco, AMBIENTES.producao.bucket]] as const) {
    const pedidos: string[][] = [], configs: any[] = [];
    const a = await abrirAmbiente({ ambiente, rodar: async (args: string[]) => { pedidos.push(args); return `aviso\n${JSON.stringify({ uuid: id })}`; },
      proxy: async (o: any) => { configs.push([JSON.parse(readFileSync(o.configPath, "utf8")), o]); return { env: {}, dispose: async () => {} }; } });
    const [cfg, o] = configs[0];
    assert.deepEqual([cfg.d1_databases[0].database_name, cfg.d1_databases[0].database_id, cfg.d1_databases[0].remote, cfg.r2_buckets[0].bucket_name, cfg.r2_buckets[0].remote], [banco, id, true, bucket, true]);
    assert.deepEqual([o.remoteBindings, o.envFiles, o.persist], [true, [], false]);
    assert.deepEqual(pedidos, [["d1", "info", banco, "--json"]]);
    await a.fechar();
    assert.equal(existsSync(o.configPath), false);
  }
  await assert.rejects(abrirAmbiente({ ambiente: "producao", rodar: () => "sem login", proxy: async () => assert.fail("abriu") }), /Não achei o banco ciclo-db/);
});

test("os nomes vêm do wrangler.jsonc: depois da troca, `producao` é o banco novo", () => {
  const cfg = readWrangler(), st = cfg.env.staging;
  assert.deepEqual(AMBIENTES, {
    local: { banco: cfg.d1_databases[0].database_name, bucket: cfg.r2_buckets[0].bucket_name }, producao: { banco: cfg.d1_databases[0].database_name, bucket: cfg.r2_buckets[0].bucket_name },
    staging: { banco: st.d1_databases[0].database_name, bucket: st.r2_buckets[0].bucket_name },
  });
  assert.ok(!/"ciclo-(db|media)/.test(readFileSync(join(ROOT, "scripts/backup/ambiente.mjs"), "utf8")));
});

test("a troca que o runbook manda fazer passa no predeploy, com todos os arquivos no mesmo banco; par trocado ou nome solto, não", (t) => {
  const dir = pasta(t), runbook = readFileSync(join(ROOT, "docs/runbook-backup.md"), "utf8");
  const comandoDaTroca = /^perl -pi -e .+$/m.exec(runbook)?.[0];
  assert.ok(comandoDaTroca, "o comando da troca está no runbook");
  const arquivos = comandoDaTroca.split("' ")[1]!.trim().split(/\s+/), nomesEm = (raiz: string) => new Set(arquivos.flatMap((a) => [...readFileSync(join(raiz, a), "utf8").matchAll(/\bciclo-(?:db|media)\b[\w-]*/g)].map((m) => m[0]).filter((n) => !n.endsWith("-staging"))));
  // hoje: nenhum arquivo ficou para trás no banco antigo
  assert.deepEqual([...nomesEm(ROOT)].sort(), [AMBIENTES.producao.banco, AMBIENTES.producao.bucket].sort());
  for (const a of arquivos) { mkdirSync(join(dir, dirname(a)), { recursive: true }); cpSync(join(ROOT, a), join(dir, a)); }
  const trocar = (cmd: string) => assert.equal(spawnSync("sh", ["-c", cmd], { cwd: dir, encoding: "utf8" }).status, 0);
  for (const dia of ["r20270105", "r20270210"]) { // a segunda parte do nome já trocado
    trocar(comandoDaTroca.replaceAll("r20270105", dia));
    const cfg = configComDbId(readWrangler(readFileSync(join(dir, "apps/worker/wrangler.jsonc"), "utf8")), "11111111-2222-4333-8444-555555555555", "production");
    const nome = `ciclo-db-${dia}`, id = cfg.d1_databases[0].database_id, info = (name: string, uuid = id) => `aviso do wrangler\n${JSON.stringify({ uuid, name })}`, bancoDe = (c: any, b: any) => staticProblems(c, readMigrations(), b);
    // o nome mudou e a impressão do id não: barra já no PR, sem id nenhum
    const noPr = readWrangler(readFileSync(join(dir, "apps/worker/wrangler.jsonc"), "utf8"));
    for (const velho of [{ nome: "ciclo-db", impressao: null }, { nome, impressao: null }, { nome: "ciclo-db-r20260101", impressao: "a".repeat(64) }]) assert.match(bancoDe(noPr, velho).join(), /--fixar-banco/);
    assert.throws(() => fixarBanco(info("ciclo-db"), noPr), /ciclo-db/, "o id do banco antigo não entra com o nome novo");
    assert.throws(() => fixarBanco("sem login", noPr), /d1 info/);
    const banco = fixarBanco(info(nome), noPr);
    assert.deepEqual([banco.nome, JSON.stringify(banco).includes(id)], [nome, false], "o id não vai para o git");
    assert.deepEqual([...bancoDe(noPr, banco), ...bancoDe(cfg, banco), ...stagingProblems(cfg)], []);
    // o secret esquecido: o deploy leva o id do banco antigo e para antes das migrations
    const antigo = bancoDe(configComDbId(noPr, "99999999-2222-4333-8444-555555555555", "production"), banco).join();
    assert.match(antigo, /D1_DATABASE_ID/); assert.ok(!antigo.includes("99999999"), "o log do CI é público");
    assert.deepEqual([...nomesEm(dir)].sort(), [`ciclo-db-${dia}`, `ciclo-media-${dia}`]);
    assert.equal(cfg.env.staging.d1_databases[0].database_name, "ciclo-db-staging");
  }
  // o id da produção no secret do staging: com a impressão gravada, barra; sem ela, segue como hoje
  const noStaging = configComDbId(readWrangler(), "11111111-2222-4333-8444-555555555555", "staging"), prod = readWrangler().d1_databases[0].database_name;
  const impressao = (uuid: string) => fixarBanco(JSON.stringify({ uuid, name: prod }), readWrangler());
  const trocado = stagingProblems(noStaging, impressao("11111111-2222-4333-8444-555555555555")).join();
  assert.match(trocado, /env\.staging.*produção.*D1_DATABASE_ID/); assert.ok(!trocado.includes("11111111"), "o log do CI é público");
  for (const b of [{ nome: prod, impressao: null }, impressao("99999999-2222-4333-8444-555555555555")]) assert.deepEqual(stagingProblems(noStaging, b), []);
  assert.deepEqual(stagingProblems(readWrangler(), impressao("11111111-2222-4333-8444-555555555555")), [], "no PR o id do staging é o de exemplo");
  const hoje = configComDbId(readWrangler(), "11111111-2222-4333-8444-555555555555", "production");
  hoje.d1_databases[0].database_name = "ciclo-db"; hoje.r2_buckets[0].bucket_name = "ciclo-media";
  assert.deepEqual(staticProblems(hoje, [], { nome: "ciclo-db", impressao: null }).filter((p: string) => /D1_|fixar/.test(p)), [], "sem impressão gravada, o nome de sempre segue como hoje");
  for (const [banco, bucket] of [["ciclo-db-r20270105", "ciclo-media"], ["ciclo-db", "ciclo-media-r20270105"], ["ciclo-db-r20270105", "ciclo-media-r20270106"], ["ciclo-db-staging", "ciclo-media-staging"], ["ciclo-db-novo", "ciclo-media-novo"], ["outro", "ciclo-media"], ["ciclo-db-r20270105-staging", "ciclo-media-r20270105-staging"]]) {
    const cfg = readWrangler(); cfg.d1_databases[0].database_name = banco; cfg.r2_buckets[0].bucket_name = bucket;
    assert.ok(staticProblems(cfg, []).some((p: string) => /D1|DB|MEDIA/.test(p)), `${banco} com ${bucket}`);
  }
});

test("restaurar no remoto (executor falso): par de nomes datado, aviso a todas as contas digitado e o nome do banco novo digitado", async (t) => {
  const dir = pasta(t), c = comando(), b = await criarBackup({ env: c.env, ambiente: "producao", destino: dir, senha: SENHA }) as { pasta: string };
  const banco = AMBIENTES.producao.banco, base = ["restaurar", "--backup", b.pasta, "--diario-de", "producao", "--ambiente", "producao"], novos = ["--banco", "ciclo-db-r20990105", "--bucket", "ciclo-media-r20990105"];
  const com = (...respostas: string[]) => {
    const pedidos: unknown[] = [], linhas: string[] = [], alvo = alvoFalso({ ambiente: "producao" });
    return { pedidos, alvo, linhas, rodar: (...a: string[]) => main(a, { dadoRealLiberado: true, log: (s: string) => { linhas.push(s); }, lerSenha: async () => SENHA, perguntar: async (q: string) => { linhas.push(q); return respostas.shift() ?? ""; }, abrir: async () => ({ env: c.env, fechar: async () => {} }), alvoRemoto: (...x: unknown[]) => { pedidos.push(x.slice(0, 2)); return alvo; } }) };
  };
  await assert.rejects(com(banco).rodar(...base), /--banco/);
  for (const [d, r] of [["x; drop", "y"], ["ciclo-db-novo", "ciclo-media-novo"], ["ciclo-db-r20990105", "ciclo-media-r20990106"], ["ciclo-db-r20990105-staging", "ciclo-media-r20990105-staging"]]) await assert.rejects(com(banco).rodar(...base, "--banco", d!, "--bucket", r!), /--banco/, d);
  for (const respostas of [[banco, "sim", "ciclo-db-r20990105"], [banco, "avisar 0 contas", banco]]) {
    const errou = com(...respostas);
    await assert.rejects(errou.rodar(...base, ...novos), /não confere/);
    assert.deepEqual([errou.pedidos, errou.alvo.passos], [[], []]);
  }
  const certo = com(banco, "avisar 0 contas", "ciclo-db-r20990105");
  await certo.rodar(...base, ...novos);
  assert.deepEqual(certo.pedidos, [["producao", { banco: "ciclo-db-r20990105", bucket: "ciclo-media-r20990105" }]]);
  const texto = certo.linhas.join("\n"), antes = texto.indexOf("avisar 0 contas");
  for (const x of [/passkey/i, /consentimento/i, /um a um/i, /recuperação/i, /bloqueada/i, /em revisão/i]) assert.ok(texto.search(x) >= 0 && texto.search(x) < antes, `${x} aparece antes da pergunta`);
  assert.match(texto, /antes do deploy/i);
  const par = { banco: "ciclo-db-r20990105", bucket: "ciclo-media-r20990105" }, st = { banco: "ciclo-db-r20990105-staging", bucket: "ciclo-media-r20990105-staging" };
  assert.deepEqual([nomesNovos("producao", par), nomesNovos("staging", st)], [par, st]);
  assert.throws(() => nomesNovos("producao", par, par.banco), /--banco/, "nunca o que está no ar");
  assert.throws(() => nomesNovos("staging", par), /--banco/);
  const semPedido = com(banco, "sim");
  await assert.rejects(semPedido.rodar(...base, ...novos, "--aceitar-sem-pedido", "2"), /não confere/);
  assert.match(semPedido.linhas.join("\n"), /2 eliminações.*volta/s);
});

/** Carregado antes do script (--require): derruba um processo filho no momento escolhido e manda o Ctrl+C na ordem escolhida, sem depender da
 *  carga da máquina. `abrir` = o workerd do destino acabou de nascer; `carga` = já há arquivo aberto na pasta; `app` = o wrangler dev, com os
 *  filhos dele de pé. Ordem `sinal`: o sinal já chegou ao processo, mas o Node só o entrega depois do erro (a libuv deixa os sinais por último). */
const DERRUBAR = `
const cp = require("node:child_process"), fs = require("node:fs"), path = require("node:path"), { spawn, spawnSync } = cp;
const { MOMENTO, ORDEM, ANOTAR, TMPDIR } = process.env, anotar = (x) => fs.appendFileSync(ANOTAR, JSON.stringify(x) + "\\n"), ps = () => spawnSync("ps", ["-axo", "pid=,pgid=,stat="], { encoding: "utf8" }).stdout.trim().split("\\n").map((l) => l.trim().split(/\\s+/));
const abertos = () => fs.readdirSync(TMPDIR, { recursive: true }).filter((n) => /r2.*blobs/.test(n) && fs.statSync(path.join(TMPDIR, n), { throwIfNoEntry: false })?.isFile()).length;
let workerds = 0;
function derrubar(f) {
  anotar({ derrubou: f.pid, abertos: abertos() });
  if (ORDEM === "sinal") process.kill(process.pid, "SIGINT");
  if (ORDEM === "erro") f.once("close", () => { anotar({ sinal: "depois" }); process.kill(process.pid, "SIGINT"); });
  f.kill("SIGKILL");
  while (ps().some(([pid, , st]) => +pid === f.pid && !st.startsWith("Z"))); // só volta ao laço com o filho morto
}
const quando = (f, pronto) => { const t = setInterval(() => { if (pronto()) { clearInterval(t); derrubar(f); } }, 5); };
cp.spawn = function (cmd, args, ...resto) {
  const f = spawn.call(this, cmd, args, ...resto), dev = Array.isArray(args) && args.includes("dev");
  anotar({ filho: f.pid });
  if (/workerd/.test(cmd) && ++workerds === 2) { if (MOMENTO === "abrir") derrubar(f); if (MOMENTO === "carga") quando(f, abertos); }
  if (dev && MOMENTO === "app") quando(f, () => ps().filter(([, grupo]) => +grupo === f.pid).length > 2);
  return f;
};
require("node:module").syncBuiltinESMExports();
`;

test("de verdade no wrangler local: criar, apagar a conta, restaurar numa pasta vazia, conferir e abrir o app", { timeout: 600_000 }, async (t) => {
  const dir = pasta(t), estado = join(dir, "origem"), c = await origem();
  const apagada = await confirmar(c.env, c.ana);
  const cli = (...a: string[]) => {
    const r = spawnSync(process.execPath, ["--no-warnings", join(ROOT, "scripts/backup.mjs"), ...a], { cwd: ROOT, encoding: "utf8", env: { ...process.env, ...(existsSync(join(dir, "tmp")) ? { TMPDIR: join(dir, "tmp") } : {}), CICLO_BACKUP_SENHA: SENHA, WRANGLER_SEND_METRICS: "false" } });
    return { status: r.status, saida: r.stdout + r.stderr };
  };
  const ok = (r: { status: number | null; saida: string }) => { assert.equal(r.status, 0, r.saida); for (const x of [SENHA, c.uid, "Canaria", "@exemplo"]) assert.ok(!r.saida.includes(x), x); return r.saida; };
  // a origem fictícia vai para um wrangler local de verdade pelo próprio caminho de restauração
  const semente = await criar(c.env, join(dir, "semente"));
  assert.match(cli("criar", "--destino", dir, "--estado", estado).saida, /Não há banco local/);
  await restaurar({ backup: await conferir(semente.pasta), diario: await lerDiario({ env: c.env, ambiente: "local" }), alvo: alvoLocal(estado) });

  ok(cli("criar", "--destino", join(dir, "backups"), "--estado", estado));
  const b = join(dir, "backups", readdirSync(join(dir, "backups"))[0]!);
  const a = await abrirAmbiente({ ambiente: "local", estado }), env = a.env as any;
  await env.DB.prepare("UPDATE pedido_titular SET executar_em = ?1 WHERE id = ?2").bind(Date.now(), apagada).run();
  await rodarTitular({ DB: env.DB, MEDIA: env.MEDIA, TITULAR_EXECUTOR: "1" } as any, Date.now());
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM user WHERE id = ?1").bind(c.uid).first("n"), 0);
  await a.fechar();

  const novo = join(dir, "novo");
  const saida = ok(cli("restaurar", "--backup", b, "--diario-de", "local", "--estado", estado, "--para", novo));
  assert.match(saida, /1 eliminação/); assert.match(saida, /api\/health/);
  const v = await abrirAmbiente({ ambiente: "local", estado: novo }), ve = v.env as any;
  assert.equal(await ve.DB.prepare("SELECT COUNT(*) AS n FROM user WHERE id = ?1").bind(c.uid).first("n"), 0, "a conta apagada não volta");
  assert.equal(await ve.DB.prepare("SELECT COUNT(*) AS n FROM session WHERE user_id = ?1").bind(c.uidBia).first("n"), 1);
  assert.deepEqual(new Uint8Array(await (await ve.MEDIA.get(`u/${c.uidBia}/m1`)).arrayBuffer()), new Uint8Array([1, 2, 3]));
  assert.equal(await ve.MEDIA.get(`u/${c.uid}/m1`), null);
  await v.fechar();
  assert.match(cli("restaurar", "--backup", b, "--diario-de", "local", "--estado", estado, "--para", novo).saida, /não está vazi/);

  const tmp = join(dir, "tmp"); mkdirSync(tmp);
  // interromper: nem dado aberto na pasta temporária, nem processo nosso vivo
  const cheio = await abrirAmbiente({ ambiente: "local", estado });
  for (let i = 0; i < 300; i++) await (cheio.env as any).MEDIA.put(`u/${c.uidBia}/g${i}`, new Uint8Array(20_000));
  await cheio.fechar();
  const grande = join(dir, "grande"); ok(cli("criar", "--destino", grande, "--estado", estado));
  const b2 = join(grande, readdirSync(grande)[0]!);
  const processos = () => new Map(spawnSync("ps", ["-axo", "pid=,ppid=,stat="], { encoding: "utf8" }).stdout.trim().split("\n").map((l) => { const [p, pai, st] = l.trim().split(/\s+/); return [Number(p), { pai: Number(pai), morto: st!.startsWith("Z") }] as const; }));
  const daArvore = (raiz: number) => { const m = processos(), r = [raiz]; for (const p of r) for (const [f, x] of m) if (x.pai === p) r.push(f); return r.slice(1); };
  for (const [sinal, codigo, espera, grupo, filhos] of [["SIGTERM", 143, 300, false, 0], ["SIGINT", 130, 350, true, 0], ["SIGHUP", 129, 600, false, 0], ["SIGHUP", 129, 0, true, 3], ["SIGTERM", 143, 0, false, 3], ["SIGINT", 130, 300, true, 3]] as const) // 3 = o app já subindo: o wrangler e os filhos dele
    {
    const f = spawn(process.execPath, ["--no-warnings", join(ROOT, "scripts/backup.mjs"), "ensaiar", "--backup", b2, "--diario-de", "local", "--estado", estado], { cwd: ROOT, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, TMPDIR: tmp, CICLO_BACKUP_SENHA: SENHA, WRANGLER_SEND_METRICS: "false" } });
    let texto = ""; for (const x of [f.stdout, f.stderr]) x.on("data", (d) => { texto += d; });
    const saiu = new Promise<number | null>((r) => { f.on("exit", (n) => r(n)); });
    while (f.exitCode === null && !(/eliminações lido/.test(texto) && daArvore(f.pid!).length >= filhos)) await new Promise((r) => setTimeout(r, 10));
    await new Promise((r) => setTimeout(r, espera));
    const vivos = daArvore(f.pid!);
    process.kill(grupo ? -f.pid! : f.pid!, sinal);
    assert.equal(await saiu, codigo, `${sinal}: ${texto}`);
    assert.ok(vivos.length, `${sinal}: havia processo aberto`);
    const agora = processos();
    assert.deepEqual(vivos.filter((p) => agora.has(p) && !agora.get(p)!.morto), [], `${sinal}: processo que sobrou`);
    assert.deepEqual(readdirSync(tmp), [], `${sinal}: pasta que sobrou`);
  }
  // um filho cai junto com o Ctrl+C: nas duas ordens é interrupção (130), e a limpeza é a mesma; sem sinal, é erro (1)
  const preparo = join(dir, "derrubar.cjs"); writeFileSync(preparo, DERRUBAR);
  const falhas: string[] = [];
  for (const momento of ["abrir", "carga", "app"]) for (const [ordem, codigo] of [["sinal", 130], ["erro", 130], ["nenhum", 1]] as const) {
    const anotar = join(dir, `anotado-${momento}-${ordem}`), caso = `${momento}, ${ordem}`;
    const r = spawnSync(process.execPath, ["--no-warnings", "--require", preparo, join(ROOT, "scripts/backup.mjs"), "ensaiar", "--backup", b2, "--diario-de", "local", "--estado", estado], { cwd: ROOT, encoding: "utf8", env: { ...process.env, TMPDIR: tmp, CICLO_BACKUP_SENHA: SENHA, WRANGLER_SEND_METRICS: "false", MOMENTO: momento, ORDEM: ordem, ANOTAR: anotar } });
    const notas: any[] = readFileSync(anotar, "utf8").trim().split("\n").map((l) => JSON.parse(l)), queda = notas.find((n) => n.derrubou);
    assert.ok(queda, `${caso}: derrubou o filho. ${r.stderr}`);
    if (momento !== "abrir") assert.ok(queda.abertos > 0, `${caso}: havia dado aberto na hora`);
    const nossos = new Set(notas.map((n) => n.filho)), vivos = spawnSync("ps", ["-axo", "pid=,pgid=,stat="], { encoding: "utf8" }).stdout.trim().split("\n").map((l) => l.trim().split(/\s+/)).filter(([pid, grupo, st]) => (nossos.has(Number(pid)) || nossos.has(Number(grupo))) && !st!.startsWith("Z"));
    assert.deepEqual([vivos, readdirSync(tmp)], [[], []], `${caso}: processo ou pasta que sobrou`);
    if (r.status !== codigo || /Interrompido/.test(r.stderr) !== (codigo === 130) || /✖ (?!Interrompido)/.test(r.stderr) !== (codigo === 1)) falhas.push(`${caso}: saiu ${r.status}, esperado ${codigo}: ${r.stderr.trim()}`);
  }
  assert.deepEqual(falhas, []);
  const ensaio = ok(cli("ensaiar", "--backup", b, "--diario-de", "local", "--estado", estado));
  assert.match(ensaio, /ensaio completo/); assert.match(ensaio, /pasta temporária foi apagada/);
  assert.deepEqual(readdirSync(tmp).filter((n) => n.startsWith("ciclo-")), [], "o dado aberto não fica no computador");
});
