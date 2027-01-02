// #678 Banco de clipes do catálogo (ADR-0023): leitura igual para todas as contas, sem saída do prefixo catalogo/, Range e 304,
// apagar conta e limpeza de órfãos sem tocar nele, e a publicação do script de ponta a ponta (wrangler falso sobre o D1 e o R2 do teste).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EXERCISE_BY_ID } from "@ciclo/core";
import { ORFAOS, midiaAparelho, reconciliarOrfaos, routeSignatures } from "../src/api.ts";
import { mediaPrefix } from "../src/db.ts";
import { chaveDoClipe } from "../src/midia-catalogo.ts";
import { lerArgs, publicar, sqlDoIndice } from "../../../scripts/animacoes-publicar.mjs";
import { call, executarPedidos, makeEnv } from "./fakes.ts";
midiaAparelho.ativa = true; // #252: a mídia da conta entra no teste de apagar a conta

const EX = "Barbell_Curl", EX2 = "Barbell_Full_Squat", ROTA = "/api/catalogo/midia";
const worker = (await import("../src/index.ts")).default as any;
const pedir = (env: any, path: string, headers: Record<string, string> = {}, user = "ana"): Promise<Response> =>
  worker.fetch(new Request(`http://localhost:8791${path}`, { headers: { "x-dev-user": user, ...headers } }), env);
const bytesDe = async (r: Response) => Buffer.from(await r.arrayBuffer());

/** Arquivo fictício de 40 bytes com a assinatura do formato; `marca` muda o conteúdo. */
const CABECA: Record<string, number[]> = { webm: [0x1a, 0x45, 0xdf, 0xa3], mp4: [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70], webp: [...Buffer.from("RIFF0000WEBP")] };
const clipe = (formato: string, marca: number) => Buffer.from([...CABECA[formato]!, ...Array.from({ length: 40 - CABECA[formato]!.length }, (_, i) => (i + marca) % 256)]);
function pastaCom(t: any, ...exercicios: string[]) {
  const pasta = mkdtempSync(join(tmpdir(), "clipes-678-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  for (const [i, ex] of exercicios.entries()) {
    mkdirSync(join(pasta, ex));
    for (const [j, tema] of ["escuro", "claro"].entries()) for (const f of ["webm", "mp4", "webp"]) writeFileSync(join(pasta, ex, `${tema}.${f}`), clipe(f, i * 10 + j));
  }
  return pasta;
}
/** O wrangler do script, sobre o D1 e o R2 falsos. Guarda os comandos na ordem. */
function wranglerFalso(env: any) {
  const cmds: string[][] = [];
  const rodar = (a: string[]) => {
    cmds.push(a);
    if (a[0] === "d1") {
      const q = a[a.indexOf("--command") + 1]!;
      if (q.startsWith("SELECT")) return JSON.stringify([{ results: env.DB.raw.prepare(q).all(), success: true }]);
      env.DB.raw.exec(q);
      return "[]";
    }
    if (a[1] === "bulk") for (const { key, file } of JSON.parse(readFileSync(a[a.indexOf("--filename") + 1]!, "utf8"))) env.MEDIA.m.set(key, new Uint8Array(readFileSync(file)));
    else env.MEDIA.m.delete(a[3]!.slice(a[3]!.indexOf("/") + 1));
    return "";
  };
  return { cmds, rodar };
}
function publicado(t: any, ...exercicios: string[]) {
  const env = makeEnv(), pasta = pastaCom(t, ...(exercicios.length ? exercicios : [EX]));
  publicar({ pasta, rodar: wranglerFalso(env).rodar });
  return { env, pasta };
}
const lista = async (env: any, user = "ana") => (await (await pedir(env, ROTA, {}, user)).json() as any).midia;

test("duas contas recebem a mesma lista e o mesmo clipe, com o tipo certo; sem login, 401", async (t) => {
  const { env } = publicado(t);
  const m = await lista(env);
  assert.deepEqual(m, await lista(env, "bia"));
  assert.deepEqual(Object.keys(m), [EX]);
  for (const [j, tema] of ["escuro", "claro"].entries()) for (const [f, mime] of [["webm", "video/webm"], ["mp4", "video/mp4"], ["webp", "image/webp"]] as const) {
    const url = m[EX][tema][f];
    assert.match(url, new RegExp(`^${ROTA}/${EX}/${tema}-[0-9a-f]{16}\\.${f}$`));
    for (const user of ["ana", "bia"]) {
      const r = await pedir(env, url, {}, user);
      assert.equal(r.status, 200);
      assert.deepEqual(await bytesDe(r), clipe(f, j));
      assert.equal(r.headers.get("Content-Type"), mime);
      assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
      assert.equal(r.headers.get("Content-Security-Policy"), "default-src 'none'; media-src 'self'; img-src 'self'; sandbox");
      assert.equal(r.headers.get("Cache-Control"), "private, max-age=31536000, immutable");
    }
  }
  const url = m[EX].escuro.mp4;
  for (const p of [ROTA, url]) {
    const r = await call(env, "GET", p, { host: "ciclo.exemplo.workers.dev" });
    assert.equal(r.status, 401, p);
    assert.equal(r.headers.get("Cache-Control"), "no-store");
  }
});

test("fora do catálogo, arquivo inexistente ou outra chave do R2: 404", async (t) => {
  const { env } = publicado(t);
  const url: string = (await lista(env))[EX].escuro.mp4, nome = url.split("/").pop()!;
  await env.MEDIA.put("u/bia/segredo.mp4", "SEGREDO");
  await env.MEDIA.put("catalogo/Nao_Existe/" + nome, "SEGREDO");
  await env.MEDIA.put(`catalogo/${EX}/claro-0000000000000000.mp4`, "SEGREDO"); // está no R2, mas fora do índice
  // exercício que saiu do catálogo com linha e arquivo ainda publicados: nem na lista, nem no arquivo
  const saiu = chaveDoClipe("Fora_Do_Catalogo", "escuro", "bbbbbbbbbbbbbbbb", "mp4");
  await env.MEDIA.put(saiu, "SEGREDO");
  env.DB.raw.prepare("INSERT INTO catalogo_midia (exercicio, tema, formato, hash, r2_key, bytes) VALUES ('Fora_Do_Catalogo', 'escuro', 'mp4', 'bbbbbbbbbbbbbbbb', ?, 7)").run(saiu);
  assert.deepEqual(Object.keys(await lista(env)), [EX]);
  const ruins = ["Fora_Do_Catalogo/escuro-bbbbbbbbbbbbbbbb.mp4", `Nao_Existe/${nome}`, `constructor/${nome}`, `__proto__/${nome}`, `${EX2}/${nome}`, `${EX}/claro-0000000000000000.mp4`, `${EX}/escuro.mp4`,
    `${EX}/${nome.replace("mp4", "webm")}`, `${EX}/${nome}.txt`, `${EX}/${nome.toUpperCase()}`, `${EX}/..%2F..%2Fu%2Fbia%2Fsegredo.mp4`, `..%2Fu%2Fbia/segredo.mp4`,
    "../../u/bia/segredo.mp4", "u/segredo.mp4", `${EX}/`, `${EX}/%00${nome}`, `${EX}/${nome}%0A`];
  for (const r of ruins) {
    const x = await call(env, "GET", `${ROTA}/${r}`, { user: "ana" });
    assert.equal(x.status, 404, r);
    assert.ok(!x.text.includes("SEGREDO"), r);
  }
  // o índice também não aponta para fora do prefixo: o CHECK recusa a linha
  const linha = (chave: string) => () => env.DB.raw.prepare("INSERT INTO catalogo_midia (exercicio, tema, formato, hash, r2_key, bytes) VALUES (?, 'escuro', 'mp4', 'aaaaaaaaaaaaaaaa', ?, 1)").run(EX2, chave);
  assert.throws(linha("u/bia/segredo.mp4"), /CHECK/);
  linha(chaveDoClipe(EX2, "escuro", "aaaaaaaaaaaaaaaa", "mp4"))();
  assert.equal((await pedir(env, `${ROTA}/${EX2}/escuro-aaaaaaaaaaaaaaaa.mp4`)).status, 404, "no índice, mas sem o arquivo no R2");
});

test("Range: 206 com os bytes certos e 416 fora do arquivo", async (t) => {
  const { env } = publicado(t);
  const url = (await lista(env))[EX].escuro.webm, tudo = clipe("webm", 0);
  for (const [range, de, ate] of [["bytes=0-1", 0, 1], ["bytes=10-19", 10, 19], ["bytes=30-", 30, 39], ["bytes=-4", 36, 39], ["bytes=35-999", 35, 39]] as const) {
    const r = await pedir(env, url, { Range: range });
    assert.equal(r.status, 206, range);
    assert.equal(r.headers.get("Content-Range"), `bytes ${de}-${ate}/40`);
    assert.equal(r.headers.get("Content-Length"), String(ate - de + 1));
    assert.ok(r.headers.get("ETag"));
    assert.deepEqual(await bytesDe(r), tudo.subarray(de, ate + 1));
  }
  for (const range of ["bytes=40-", "bytes=500-600", "bytes=9-3"]) {
    const r = await pedir(env, url, { Range: range });
    assert.equal(r.status, 416, range);
    assert.equal(r.headers.get("Content-Range"), "bytes */40");
  }
});

test("If-None-Match: 304 no clipe e na lista; a lista muda de etag quando um clipe muda", async (t) => {
  const { env, pasta } = publicado(t);
  for (const path of [ROTA, (await lista(env))[EX].claro.webp]) {
    const etag = (await pedir(env, path)).headers.get("ETag")!;
    assert.match(etag, /^"[0-9a-f]+"$/);
    for (const v of [etag, `W/${etag}`, `"outra", ${etag}`, "*"]) {
      const r = await pedir(env, path, { "If-None-Match": v });
      assert.equal(r.status, 304, v);
      assert.equal(r.headers.get("ETag"), etag);
      assert.equal((await bytesDe(r)).length, 0);
    }
    assert.equal((await pedir(env, path, { "If-None-Match": '"outra"' })).status, 200);
  }
  const antes = await pedir(env, ROTA);
  assert.equal(antes.headers.get("Cache-Control"), "private, no-cache", "a lista sempre confere");
  writeFileSync(join(pasta, EX, "claro.webp"), clipe("webp", 99));
  publicar({ pasta, rodar: wranglerFalso(env).rodar });
  assert.equal((await pedir(env, ROTA, { "If-None-Match": antes.headers.get("ETag")! })).status, 200);
});

test("apagar a conta e a limpeza de órfãos não tocam em catalogo/", async (t) => {
  const { env } = publicado(t);
  const doCatalogo = () => [...env.MEDIA.m.keys()].filter((k: string) => k.startsWith("catalogo/")).sort();
  const antes = doCatalogo(), linhas = () => env.DB.raw.prepare("SELECT * FROM catalogo_midia").all().length;
  assert.equal(antes.length, 6);
  // marcadores de órfão: um de conta (sai com o arquivo) e um apontando para o catálogo (só o marcador sai)
  await env.MEDIA.put("u/fulano/x.mp4", "x"); await env.MEDIA.put(`${ORFAOS}u/fulano/x.mp4`, "");
  await env.MEDIA.put(ORFAOS + antes[0], "");
  assert.equal(await reconciliarOrfaos(env), 1);
  assert.ok(!env.MEDIA.m.has("u/fulano/x.mp4") && !env.MEDIA.m.has(ORFAOS + antes[0]));
  assert.deepEqual(doCatalogo(), antes);

  const up = await call(env, "POST", "/api/media", { user: "ana", raw: new Uint8Array([137, 80, 78, 71, 1]), ct: "image/png" });
  assert.equal(up.status, 201);
  const uid = env.DB.raw.prepare("SELECT user_id FROM media").get().user_id;
  assert.ok([...env.MEDIA.m.keys()].some((k: string) => k.startsWith(mediaPrefix(uid))));
  assert.equal((await call(env, "DELETE", "/api/account", { user: "ana", body: { confirm: "APAGAR" } })).status, 200);
  await executarPedidos(env);
  assert.ok(![...env.MEDIA.m.keys()].some((k: string) => k.startsWith(mediaPrefix(uid))), "a mídia da conta sai");
  assert.deepEqual(doCatalogo(), antes);
  assert.equal(linhas(), 6);
});

test("toda tabela tem user_id, menos as desta lista (conteúdo sem dono só com ADR)", () => {
  const SEM_USER_ID = [
    "catalogo_midia", // ADR-0023: clipes do catálogo, iguais para todas as contas; nunca dado de pessoa
    "user", "oauth_client", "oauth_request", "auth_falhas", "auth_rate_limit", // cadastro e portas de entrada, antes de haver sessão
    "alimento_externo", "cerebro_gasto", "fase", "geocode_gate", "texto_legal", "uso_agregado", "uso_config", "uso_dia", // globais do serviço
    "entrada_falha_dia", // #779 só o total por dia das entradas sem sucesso em que não se sabe a conta
    "espelho_token_apagado", "pedido_titular_total", // #621/#622: só o hash de uma chave que já saiu e a soma por mês, sem dizer de quem
    "espelho_rodada", "uso_detalhado", "uso_marca_dia", // sem a conta por decisão de privacidade (#216, #377)
    "busca_config", "busca_content", "busca_data", "busca_docsize", "busca_idx", // internas do índice de busca (a `busca` tem user_id)
  ];
  const achadas = makeEnv().DB.raw.prepare(`SELECT name FROM sqlite_master m WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    AND NOT EXISTS (SELECT 1 FROM pragma_table_info(m.name) WHERE name = 'user_id')`).all().map((r: any) => r.name);
  assert.deepEqual(achadas.sort(), SEM_USER_ID.sort(), "tabela nova sem user_id: registre aqui com o motivo (e a ADR, se for conteúdo)");
});

test("todo id do catálogo cabe na forma do CHECK da migration (é o que entra no SQL do script)", () => {
  assert.deepEqual(Object.keys(EXERCISE_BY_ID).filter((id) => !/^[A-Za-z0-9_-]{1,80}$/.test(id)), []);
});

test("o app não tem rota de escrita no catálogo", () => {
  assert.deepEqual(routeSignatures().filter((s) => s.includes("/api/catalogo")), ["GET /api/catalogo/midia", "GET /api/catalogo/midia/:exercicio/:arquivo"]);
});

test("publicar: envia antes de gravar o índice, repetir não envia nada e só o que mudou troca (a versão velha sai do R2)", (t) => {
  const env = makeEnv(), pasta = pastaCom(t, EX, EX2), w = wranglerFalso(env);
  const tipos = () => w.cmds.splice(0).map((c) => (c[0] === "d1" ? c[c.indexOf("--command") + 1]!.split(" ")[0] : c[1] === "bulk" ? "ENVIA" : "APAGA"));
  assert.deepEqual(publicar({ pasta, rodar: w.rodar }), { enviados: 12, iguais: 0 });
  assert.deepEqual(tipos(), ["SELECT", "ENVIA", "INSERT"]);
  assert.deepEqual(publicar({ pasta, rodar: w.rodar }), { enviados: 0, iguais: 12 });
  assert.deepEqual(tipos(), ["SELECT"]);
  writeFileSync(join(pasta, EX, "escuro.mp4"), clipe("mp4", 77));
  assert.deepEqual(publicar({ pasta, rodar: w.rodar }), { enviados: 1, iguais: 11 });
  assert.deepEqual(tipos(), ["SELECT", "ENVIA", "INSERT", "APAGA"]);
  const chaves = env.DB.raw.prepare("SELECT r2_key FROM catalogo_midia").all().map((r: any) => r.r2_key).sort();
  assert.equal(chaves.length, 12);
  assert.deepEqual([...env.MEDIA.m.keys()].sort(), chaves, "R2 e índice iguais: nada velho, nada sobrando");
  // publicar outra pasta, só com um exercício, não mexe no que já está publicado
  publicar({ pasta: pastaCom(t, EX2), rodar: w.rodar });
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM catalogo_midia").get().n, 12);
});

test("publicar: se o envio falha, o índice não muda; pasta com problema não envia nada", (t) => {
  const env = makeEnv(), pasta = pastaCom(t, EX), w = wranglerFalso(env);
  assert.throws(() => publicar({ pasta, rodar: (a: string[]) => { if (a[0] === "r2") throw new Error("sem rede"); return w.rodar(a); } }), /sem rede/);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM catalogo_midia").get().n, 0);
  w.cmds.length = 0;
  rmSync(join(pasta, EX, "claro.webm"));
  writeFileSync(join(pasta, EX, "escuro.webp"), "<html>");
  mkdirSync(join(pasta, "Nao_Existe"));
  assert.throws(() => publicar({ pasta, rodar: w.rodar }), (e: Error) => /claro\.webm: falta/.test(e.message) && /escuro\.webp: o conteúdo/.test(e.message) && /Nao_Existe: não está/.test(e.message));
  assert.throws(() => publicar({ pasta: pastaCom(t), rodar: w.rodar }), /nenhum exercício/);
  const outra = pastaCom(t, EX), alvo = join(outra, EX, "claro.mp4");
  writeFileSync(alvo, Buffer.concat([clipe("mp4", 0), Buffer.alloc(2 * 1024 ** 2 - 39)])); // 2 MB + 1 byte
  rmSync(join(outra, EX, "claro.webp")); symlinkSync(join(outra, EX, "escuro.webp"), join(outra, EX, "claro.webp"));
  assert.throws(() => publicar({ pasta: outra, rodar: w.rodar }), (e: Error) => /claro\.mp4: precisa ser/.test(e.message) && /claro\.webp: precisa ser/.test(e.message));
  assert.equal(w.cmds.length, 0);
});

test("publicar: o padrão é local; staging e produção só com a escolha explícita, cada um no seu banco e bucket", (t) => {
  const pasta = pastaCom(t, EX);
  const comandos = (ambiente?: string) => { const w = wranglerFalso(makeEnv()); publicar({ pasta, ambiente, rodar: w.rodar }); return w.cmds; };
  for (const [amb, alvo, db, bucket] of [[undefined, "--local", "ciclo-db", "ciclo-media"], ["staging", "--remote", "ciclo-db-staging", "ciclo-media-staging"], ["producao", "--remote", "ciclo-db", "ciclo-media"]] as const) {
    const cmds = comandos(amb);
    assert.equal(cmds.length, 3);
    for (const c of cmds) {
      assert.equal(c.includes("--remote"), alvo === "--remote", c.join(" "));
      assert.ok(c.includes(alvo));
      assert.equal(c[0] === "d1" ? c[2] : c[3], c[0] === "d1" ? db : bucket);
    }
  }
  // a linha de comando (só a leitura das opções: o teste nunca chama o wrangler de verdade)
  assert.equal(lerArgs(["--pasta", "x"]).ambiente, "local");
  assert.equal(lerArgs(["--pasta", "x", "--ambiente", "staging"]).ambiente, "staging");
  for (const ruim of ["prod", "", "constructor"]) assert.throws(() => comandos(ruim), /local, staging ou producao/);
});

test("#717 o SQL do índice recusa valor fora do formato, mesmo que a leitura da pasta deixe passar", () => {
  const hash = "a".repeat(16), bom = { exercicio: EX, tema: "claro", formato: "mp4", hash, bytes: 40, chave: chaveDoClipe(EX, "claro", hash, "mp4") };
  assert.match(sqlDoIndice([bom]), new RegExp(`VALUES \\('${EX}', 'claro', 'mp4', '${hash}', '${bom.chave}', 40\\)`));
  const golpe = "x'); DROP TABLE users; --";
  for (const troca of [{ exercicio: golpe }, { exercicio: "Fora_Do_Catalogo" }, { exercicio: "__proto__" }, { tema: golpe }, { tema: "claro\n" }, { formato: golpe }, { formato: "toString" }, { hash: golpe }, { hash: "A".repeat(16) },
    { hash: `${hash}\n` }, { chave: golpe }, { chave: `${bom.chave}'` }, { bytes: "40); DROP TABLE users; --" }, { bytes: 1.5 }, { bytes: -1 }, { bytes: NaN }, { bytes: 2 * 1024 ** 2 + 1 },
    { exercicio: [EX] }, { tema: ["claro"] }, { formato: ["mp4"] }, { hash: [hash] }, { chave: [bom.chave] }]) {
    const c = { ...bom, ...troca }; // a chave acompanha a troca: cada campo é recusado por si, e não pela chave que não bate
    assert.throws(() => sqlDoIndice([bom, { ...c, chave: "chave" in troca ? c.chave : chaveDoClipe(c.exercicio, c.tema, c.hash, c.formato) }]), /valor inválido/, JSON.stringify(troca));
  }
  for (const lista of [[], [false, bom], [bom, 0]] as any[]) assert.throws(() => sqlDoIndice(lista), /valor inválido/, JSON.stringify(lista));
});
