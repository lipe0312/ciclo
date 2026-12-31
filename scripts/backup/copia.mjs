// #780 O que entra no backup e como volta. Recebe os bindings (`env.DB` e `env.MEDIA`), de verdade ou de teste, e não sabe de ambiente.
// Nenhuma tabela é citada pelo nome para copiar: tudo sai do esquema do próprio banco. Quem reapaga depois de restaurar é o executor
// da eliminação (`rodarTitular`, docs/18 §6.2); aqui só se confere que ele terminou.
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { DIAS_TIME_TRAVEL, PREFIXO_DIARIO, RETENCAO_DIARIO_MS, hojeCadastro, lerChaveDoDiario } from "@ciclo/core";
import { CATALOGO } from "../../packages/core/src/consentimento.ts";
import { ORFAOS, listarR2 } from "../../apps/worker/src/db.ts";
import { PREFIXO_RESTAURACAO, rodarTitular } from "../../apps/worker/src/titular-executor.ts";
import { abrirCofre, criarCofre, sha256 } from "./cofre.mjs";

/** Guarda sugerida (decisão do dono): a mesma janela do Time Travel, para a Política continuar com um número só. */
export const GUARDA_DIAS = DIAS_TIME_TRAVEL;
export const GUARDA_MS = GUARDA_DIAS * 86_400_000;
/** Limite de tentativas: não é dado de ninguém e venceria antes de voltar. A tabela entra; as linhas, não. */
export const SEM_LINHAS = ["rate_limit", "auth_rate_limit", "auth_falhas"];
/** Acessos abertos: o que foi revogado depois do backup voltaria valendo, sem aviso. Depois da carga ficam vazias e cada pessoa entra de novo.
 *  Tabela nova com segredo de acesso sem decisão aqui quebra o teste. */
export const ACESSOS = ["oauth_code_usado", "oauth_code", "oauth_request", "mcp_token", "oauth_client", "auth_challenge", "push_subscription", "espelho_token", "sessions"];
/** O D1 devolve no máximo 50 MB por consulta. Banco menor que isso não tem tabela que passe do limite pelo tamanho em disco. */
export const BANCO_MAX = 50 * 1024 ** 2;
const EM_PARALELO = 5; // arquivos do R2 por vez
const BANCO = "banco.cifrado";
const aspas = (nome) => `"${nome.replaceAll('"', '""')}"`;
const doSistema = (nome) => /^(sqlite_|_cf_)/.test(nome);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// ---- banco ----
const SQL_ESQUEMA = "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid";
const linhasDe = async (env, sql) => (await env.DB.prepare(sql).all()).results;
/** A forma do banco, para comparar antes e depois: qualquer objeto a mais, a menos ou mudado. */
const forma = (objetos) => JSON.stringify(objetos.filter((o) => !/^_cf_/.test(o.name)).map((o) => [o.type, o.name, o.sql]));
/** Tabelas de dados (comuns e virtuais) e o SQL de tudo. As tabelas internas das virtuais (FTS5) nascem com elas e ficam fora. */
async function esquemaDe(env) {
  const [r1, r2] = await env.DB.batch([env.DB.prepare("PRAGMA table_list"), env.DB.prepare(SQL_ESQUEMA)]);
  const lista = r1.results.filter((t) => t.schema === "main"), internas = new Set(lista.filter((t) => t.type === "shadow").map((t) => t.name));
  return {
    sql: r2.results.filter((o) => !doSistema(o.name) && !internas.has(o.name)), sequencia: lista.some((t) => t.name === "sqlite_sequence"),
    tabelas: lista.filter((t) => (t.type === "table" || t.type === "virtual") && !doSistema(t.name)).map((t) => ({ nome: t.name, semRowid: !!t.wr })),
    forma: forma(r2.results), bytes: r2.meta?.size_after ?? 0,
  };
}
/** Só o que o JSON guarda sem perda; BLOB vira base64 marcado. */
function guardar(v, onde) {
  if (v === null || typeof v === "string") return v;
  if (typeof v === "number") {
    if (!Number.isFinite(v) || (Number.isInteger(v) && Math.abs(v) < 2 ** 63 && !Number.isSafeInteger(v))) throw new Error(`Número grande demais para copiar sem perda em ${onde}: nada foi gravado.`);
    return v;
  }
  if (Array.isArray(v) || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return { b64: Buffer.from(Array.isArray(v) || ArrayBuffer.isView(v) ? v : new Uint8Array(v)).toString("base64") };
  throw new Error(`Tipo de valor desconhecido em ${onde}: nada foi gravado.`);
}
const devolver = (v) => (v !== null && typeof v === "object" ? new Uint8Array(Buffer.from(v.b64, "base64")) : v);
/** Impressão do conteúdo, sem depender da ordem das linhas. */
const impressao = (t) => sha256(t.linhas.map((l) => JSON.stringify(l)).sort().join("\n"));

const MUDOU = "O banco mudou de forma durante a leitura (migration em andamento?). Rode de novo.";
async function lerTudo(env, lote, formaAntes) {
  try { return await env.DB.batch(lote); } catch (e) {
    if ((await esquemaDe(env)).forma !== formaAntes) throw new Error(MUDOU, { cause: e });
    throw new Error(`O D1 não devolveu o banco: ${e.message}\nO lote inteiro tem 30 s, e cada tabela, ${BANCO_MAX / 1024 ** 2} MB. Nada foi gravado. Se repetir, o banco ficou grande demais para esta cópia.`, { cause: e });
  }
}
/** Foto do banco inteiro num lote só (uma transação): nenhuma tabela fica à frente da outra. */
export async function lerBanco(env) {
  const esquema = await esquemaDe(env), mb = (n) => `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
  if (esquema.bytes > BANCO_MAX) throw new Error(`O banco tem ${mb(esquema.bytes)} e esta cópia só vai até ${BANCO_MAX / 1024 ** 2} MB (o que o D1 devolve por consulta). Nada foi gravado. Enquanto isso não mudar, vale só o Time Travel (docs/runbook-backup.md).`);
  if (!esquema.tabelas.length) return { ...esquema, tabelas: [], sequencia: [] };
  const colunas = (await env.DB.batch(esquema.tabelas.map((t) => env.DB.prepare(`PRAGMA table_xinfo(${aspas(t.nome)})`))))
    .map((r) => r.results.filter((c) => c.hidden === 0).map((c) => c.name)); // coluna gerada se refaz sozinha
  const res = await lerTudo(env, [
    env.DB.prepare(SQL_ESQUEMA),
    env.DB.prepare(esquema.sequencia ? "SELECT name, seq FROM sqlite_sequence ORDER BY name" : "SELECT 1 WHERE 0"),
    ...esquema.tabelas.map((t, i) => env.DB.prepare(`SELECT ${colunas[i].map(aspas).join(", ")} FROM ${aspas(t.nome)}${SEM_LINHAS.includes(t.nome) ? " WHERE 0" : t.semRowid ? "" : " ORDER BY rowid"}`)),
  ], esquema.forma);
  if (forma(res[0].results) !== esquema.forma) throw new Error(MUDOU);
  return {
    sql: esquema.sql, sequencia: res[1].results,
    tabelas: esquema.tabelas.map((t, i) => ({ nome: t.nome, colunas: colunas[i], linhas: res[i + 2].results.map((l) => colunas[i].map((c) => guardar(l[c], `${t.nome}.${c}`))) })),
  };
}
const contagensDe = (banco) => Object.fromEntries(banco.tabelas.map((t) => [t.nome, t.linhas.length]));
const migracoesDe = (banco) => banco.tabelas.find((t) => t.nome === "d1_migrations")?.linhas.map((l) => l[1]) ?? [];

/** Vai em JSON sem perder nada? Fica fora: BLOB, texto com NUL e número com casas demais (o leitor de JSON do SQLite arredonda). */
const cabeEmJson = (v) => v === null || (typeof v === "string" ? !v.includes("\0") : typeof v === "number" && (Number.isSafeInteger(v) || /^-?[\d.]{1,16}$/.test(String(v))));
const JSON_MAX = 1024 ** 2; // o D1 aceita valores de até 2 MB
/** Os INSERTs de uma tabela, na ordem das linhas: um comando por ~1 MB (json_each), não um por linha. Milhares de comandos num lote
 *  derrubavam a conexão com o wrangler local. A linha que não cabe em JSON vai com os valores ligados um a um. */
function insercoes(env, t) {
  const para = `INSERT INTO ${aspas(t.nome)} (${t.colunas.map(aspas).join(", ")})`, stmts = [];
  let junto = [], bytes = 0;
  const soltar = () => {
    if (junto.length) stmts.push(env.DB.prepare(`${para} SELECT ${t.colunas.map((_c, i) => `json_extract(value, '$[${i}]')`).join(", ")} FROM json_each(?1) ORDER BY key`).bind(`[${junto.join(",")}]`));
    junto = []; bytes = 0;
  };
  for (const l of t.linhas) {
    const j = JSON.stringify(l), n = Buffer.byteLength(j);
    if (n > JSON_MAX || !l.every(cabeEmJson)) { soltar(); stmts.push(env.DB.prepare(`${para} VALUES (${l.map(() => "?").join(", ")})`).bind(...l.map(devolver))); continue; }
    if (bytes + n > JSON_MAX) soltar();
    junto.push(j); bytes += n + 1;
  }
  soltar();
  return stmts;
}
/** Tabelas, linhas, contadores e, por último, índices e gatilhos (antes, os gatilhos repetiriam o que já vem copiado). Tudo ou nada. */
async function gravarBanco(env, banco) {
  const p = (sql) => env.DB.prepare(sql), criar = (tipo) => banco.sql.filter((o) => o.type === tipo).map((o) => p(o.sql));
  const lote = () => [
    p("PRAGMA defer_foreign_keys = ON"), ...criar("table"), ...banco.tabelas.flatMap((t) => insercoes(env, t)),
    ...(banco.sequencia.length ? [p("DELETE FROM sqlite_sequence"), ...banco.sequencia.map((s) => p("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)").bind(s.name, s.seq))] : []),
    ...criar("index"), ...criar("view"), ...criar("trigger"),
  ];
  try { await env.DB.batch(lote()); } catch {
    // conexão que caiu: o lote entrou inteiro ou não entrou. Se não entrou, mais uma vez; se entrou, a conferência a seguir decide
    if (!(await esquemaDe(env)).tabelas.length) await env.DB.batch(lote());
  }
}

// ---- arquivos ----
const bytesDe = async (o) => Buffer.from(await new Response(o.body).arrayBuffer());
async function emLotes(itens, fazer) {
  for (let i = 0; i < itens.length; i += EM_PARALELO) await Promise.all(itens.slice(i, i + EM_PARALELO).map((x, k) => fazer(x, i + k)));
}
/** O diário das eliminações (só nomes, sem pessoa): do bucket que está valendo agora, nunca só do backup. */
export async function lerDiario({ env, ambiente, agora = Date.now() }) {
  const chaves = (await listarR2(env, PREFIXO_DIARIO)).map((o) => o.key).filter((k) => lerChaveDoDiario(k));
  return { tipo: "diario", ambiente, em: agora, chaves, temArquivos: (await env.MEDIA.list({ limit: 1 })).objects.length > 0 };
}

// ---- criar ----
const carimbo = (ms) => new Date(ms).toISOString().slice(0, 19).replaceAll(":", "");
export const nomeDaPasta = (tipo, ambiente, ms) => `ciclo-${tipo}-${ambiente}-${carimbo(ms)}`;

/** Copia tudo para `<destino>/ciclo-backup-<ambiente>-<data>`. Banco primeiro: um arquivo apagado no meio falta, nunca sobra sem dono. */
export async function criarBackup({ env, ambiente, destino, senha, agora = Date.now(), aoAbrir = () => {} }) {
  const banco = await lerBanco(env), migracoes = migracoesDe(banco);
  if (!migracoes.length) throw new Error("O banco não tem o registro de migrations (d1_migrations): não parece ser o do Ciclo. Nada foi gravado.");
  const cofre = criarCofre(join(destino, nomeDaPasta("backup", ambiente, agora)), senha);
  aoAbrir(cofre.parcial);
  try {
    const claro = Buffer.from(JSON.stringify(banco));
    cofre.gravar(BANCO, gzipSync(claro));
    const chaves = (await listarR2(env, "")).map((o) => o.key).filter((k) => !k.startsWith(PREFIXO_RESTAURACAO)), objetos = [];
    await emLotes(chaves, async (chave, i) => {
      const o = await env.MEDIA.get(chave);
      if (!o) return; // apagado entre a lista e a leitura
      const b = await bytesDe(o), arquivo = `r2-${String(i + 1).padStart(6, "0")}.cifrado`;
      cofre.gravar(arquivo, b);
      objetos[i] = { chave, arquivo, bytes: b.length, sha256: sha256(b), http: o.httpMetadata ?? {}, extra: o.customMetadata ?? {} };
    });
    const contagens = contagensDe(banco), copiados = objetos.filter(Boolean);
    const pasta = cofre.fechar({
      tipo: "backup", ambiente, criadoEm: agora, migracoes, contagens, objetos: copiados,
      impressoes: Object.fromEntries(banco.tabelas.map((t) => [t.nome, impressao(t)])), banco: sha256(claro),
    });
    return {
      pasta, contagens, objetos: copiados.length, sumiram: chaves.length - copiados.length, bytes: copiados.reduce((n, o) => n + o.bytes, 0),
      operacoes: { listar: Math.floor(chaves.length / 1000) + 1, ler: chaves.length },
    };
  } catch (e) { cofre.desistir(); throw e; }
}

/** Só o diário, num arquivo cifrado à parte (para o dia em que o bucket também se perder). */
export async function guardarDiario({ env, ambiente, destino, senha, agora = Date.now(), aoAbrir = () => {} }) {
  const diario = await lerDiario({ env, ambiente, agora }), cofre = criarCofre(join(destino, nomeDaPasta("diario", ambiente, agora)), senha);
  aoAbrir(cofre.parcial);
  try { return { pasta: cofre.fechar(diario), entradas: diario.chaves.length }; } catch (e) { cofre.desistir(); throw e; }
}
export function abrirDiario(pasta, senha) {
  const { manifesto } = abrirCofre(pasta, senha);
  if (manifesto.tipo !== "diario") throw new Error("Esta pasta é um backup, não um diário.");
  return manifesto;
}

// ---- conferir ----
/** Abre e confere o backup inteiro (senha, cada arquivo, cada hash, versão) sem tocar em destino nenhum. */
export async function conferirBackup({ pasta, senha, migracoes }) {
  const cofre = abrirCofre(pasta, senha), m = cofre.manifesto;
  if (m.tipo !== "backup") throw new Error("Esta pasta é um diário das eliminações, não um backup.");
  const novas = m.migracoes.filter((n) => !migracoes.includes(n));
  if (novas.length) throw new Error(`O backup é mais novo que o código: ${plural(novas.length, "migration dele não existe", "migrations dele não existem")} aqui (a última é ${[...novas].sort().at(-1)}). Atualize o código (git pull) e tente de novo.`);
  const claro = gunzipSync(cofre.ler(BANCO)), banco = JSON.parse(claro.toString("utf8"));
  const arquivo = (o) => {
    const b = cofre.ler(o.arquivo);
    if (b.length !== o.bytes || sha256(b) !== o.sha256) throw new Error(`Arquivo corrompido no backup: ${o.arquivo}. Nada foi restaurado.`);
    return b;
  };
  if (sha256(claro) !== m.banco) throw new Error(`Arquivo corrompido no backup: ${BANCO}. Nada foi restaurado.`);
  for (const o of m.objetos) arquivo(o);
  return { manifesto: m, banco, arquivo, pendentes: migracoes.filter((n) => !m.migracoes.includes(n)) };
}

// ---- restaurar ----
/** O diário precisa alcançar do backup até agora: o que faltar nele voltaria sem ninguém saber. */
function conferirDiario(m, d) {
  if (!d) throw new Error("Falta o diário das eliminações (--diario-de ou --diario): sem ele, uma conta apagada depois do backup voltaria.");
  if (d.ambiente !== m.ambiente) throw new Error(`O diário é de outro ambiente (${d.ambiente}) e o backup é de ${m.ambiente}.`);
  if (d.em < m.criadoEm) throw new Error("O diário foi lido antes do backup: não mostra as eliminações feitas depois dele.");
  const corte = hojeCadastro(d.em - RETENCAO_DIARIO_MS);
  if (corte > hojeCadastro(m.criadoEm)) throw new Error(`O backup passou de ${RETENCAO_DIARIO_MS / 86_400_000} dias: o diário já não guarda todas as eliminações feitas desde então, e contas apagadas voltariam.`);
  if (!d.temArquivos && m.objetos.length) throw new Error("O bucket de onde veio o diário está vazio, e o do backup não estava. Use o diário guardado em arquivo (--diario).");
  const tem = new Set(d.chaves), faltam = m.objetos.filter((o) => { const e = lerChaveDoDiario(o.chave); return e && e.dia >= corte && !tem.has(o.chave); }).length;
  if (faltam) throw new Error(`No diário ${faltam === 1 ? "falta 1 entrada" : `faltam ${faltam} entradas`} que o backup tem: é de outro lugar ou se perdeu.`);
}
async function exigirVazio(env) {
  const { tabelas } = await esquemaDe(env), arquivos = (await env.MEDIA.list({ limit: 1 })).objects.length;
  if (tabelas.length || arquivos) throw new Error(`O destino não está vazio (${plural(tabelas.length, "tabela", "tabelas")}${arquivos ? ", com arquivos no R2" : ""}). Use um banco e um bucket novos, sem rodar as migrations. Nada foi mudado.`);
}
const objetosDe = (m) => m.objetos.filter((o) => !o.chave.startsWith(PREFIXO_RESTAURACAO));
/** Desfaz a carga num destino que estava vazio: tira só o que veio do backup e as marcas da própria restauração. */
async function esvaziar(env, m) {
  const { sql } = await esquemaDe(env), tirar = (tipo) => sql.filter((o) => o.type === tipo).map((o) => env.DB.prepare(`DROP ${tipo.toUpperCase()} ${aspas(o.name)}`));
  if (sql.length) await env.DB.batch([env.DB.prepare("PRAGMA defer_foreign_keys = ON"), ...tirar("trigger"), ...tirar("view"), ...tirar("table").reverse()]);
  const nossas = new Set(m.objetos.map((o) => o.chave)), chaves = (await listarR2(env, "")).map((o) => o.key)
    .filter((k) => nossas.has(k) || [ORFAOS, PREFIXO_DIARIO, PREFIXO_RESTAURACAO].some((p) => k.startsWith(p)));
  for (let i = 0; i < chaves.length; i += 1000) await env.MEDIA.delete(chaves.slice(i, i + 1000));
}
async function carregar(env, backup) {
  const { manifesto: m, banco } = backup;
  await emLotes(objetosDe(m), (o) => env.MEDIA.put(o.chave, backup.arquivo(o), { httpMetadata: o.http, customMetadata: o.extra }));
  await gravarBanco(env, banco);
  const lido = await lerBanco(env), contagens = contagensDe(lido);
  for (const [tabela, n] of Object.entries(m.contagens)) {
    if (contagens[tabela] !== n) throw new Error(`A tabela ${tabela} voltou com ${contagens[tabela] ?? 0} linhas; o backup tem ${n}.`);
    if (impressao(lido.tabelas.find((t) => t.nome === tabela)) !== m.impressoes[tabela]) throw new Error(`O conteúdo da tabela ${tabela} não voltou igual ao do backup.`);
  }
  await emLotes(objetosDe(m), async (o) => {
    const volta = await env.MEDIA.get(o.chave);
    if (!volta || sha256(await bytesDe(volta)) !== o.sha256) throw new Error(`O arquivo ${o.arquivo} não voltou igual ao do backup.`);
  });
  return contagens;
}

/** O que foi revogado ou retirado depois do backup não volta valendo: acessos abertos, convites por usar e consentimento opcional.
 *  O consentimento é só inserção: entra uma linha de retirada (controle `reaceite`: o app volta a perguntar). */
async function fecharAcessos(env, agora) {
  const p = (sql, ...a) => env.DB.prepare(sql).bind(...a), tem = new Set((await esquemaDe(env)).tabelas.map((t) => t.nome));
  const opcionais = Object.entries(CATALOGO).filter(([, i]) => !i.obrigatorio && i.revogavel).map(([k]) => k);
  await env.DB.batch([
    env.DB.prepare("PRAGMA defer_foreign_keys = ON"),
    // a medição detalhada também é opcional: sai com o consentimento dela (e a marca do dia, que só serve para contar pessoas)
    ...[...ACESSOS, ...SEM_LINHAS, "uso_detalhado", "uso_marca_dia"].filter((n) => tem.has(n)).map((n) => env.DB.prepare(`DELETE FROM ${aspas(n)}`)),
    p("UPDATE invites SET expires_at = MIN(expires_at, ?1) WHERE used_at IS NULL", agora - 1),
    p(`INSERT INTO consent (user_id, doc, versao, aceito_em, ip_hash, hash, acao, controle)
       SELECT c.user_id, c.doc, c.versao, ?1, NULL, c.hash, 'revogado', 'reaceite' FROM consent c
       WHERE c.acao = 'aceito' AND c.doc IN (SELECT value FROM json_each(?2)) AND c.id = (SELECT MAX(z.id) FROM consent z WHERE z.user_id = c.user_id AND z.doc = c.doc)`, agora, JSON.stringify(opcionais)),
  ]);
}

/** Categoria confirmada que falhou por 2 h vira `expirado` ainda com a pessoa, e o executor não a pega mais. Aqui ela é reaplicada, a não
 *  ser que um pedido seguinte da mesma categoria já a tenha cumprido. Ao encerrar, a data ficou só com o dia: vale até o fim dele. */
async function reabrirVencidas(env, comecadas) {
  let n = 0;
  for (const e of comecadas) n += (await env.DB.prepare(`UPDATE pedido_titular AS p SET estado = 'executando', executar_em = p.executar_em + 86399999, verificacao = 'sobrou', contagens = NULL, encerrado_em = NULL
    WHERE p.id = ?1 AND p.tipo = 'eliminar_categoria' AND p.estado = 'expirado' AND p.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pedido_titular n
      WHERE n.user_id = p.user_id AND n.categoria = p.categoria AND n.estado = 'comprovado' AND n.rowid > p.rowid)`).bind(e.id).run()).meta.changes;
  return n;
}

/** Roda o executor da eliminação sobre o banco restaurado: primeiro só reconcilia com o diário, depois apaga (docs/18 §6.2). */
async function reaplicarEliminacoes(env, diario, { agora, aceitarSemPedido, ensaio }) {
  await emLotes(diario.chaves, (k) => env.MEDIA.put(k, ""));
  const entradas = diario.chaves.map(lerChaveDoDiario), desfeitas = new Set(entradas.filter((e) => e.estado === "cancelado").map((e) => e.id));
  const comecadas = [...new Map(entradas.filter((e) => e.estado === "executando" && !desfeitas.has(e.id)).map((e) => [e.id, e])).values()];
  const situacao = async () => {
    const abertas = [], semPedido = [];
    for (const e of comecadas) {
      const p = await env.DB.prepare("SELECT estado, user_id, contagens, verificacao FROM pedido_titular WHERE id = ?1").bind(e.id).first();
      if (!p || (p.estado === "expirado" && !p.user_id)) semPedido.push(e);
      else if (!["comprovado", "cancelado"].includes(p.estado) && !(p.estado === "expirado" && e.tipo === "eliminar_categoria")) abertas.push({ ...e, apagou: p.contagens != null && p.verificacao === "sobrou" });
    }
    return { abertas, semPedido };
  };
  // no destino todo arquivo é de antes do pedido: sem a data de envio (que aqui é a da restauração), o executor não poupa nenhum
  const media = { put: (...a) => env.MEDIA.put(...a), get: (...a) => env.MEDIA.get(...a), delete: (...a) => env.MEDIA.delete(...a),
    list: async (o) => { const r = await env.MEDIA.list(o); return { objects: r.objects.map((x) => ({ key: x.key })), truncated: r.truncated, cursor: r.cursor }; } };
  // o executor engole o erro de cada pedido: aqui ele conta, para não confundir "não apagou" com "sobrou o que veio depois"
  let erros = 0;
  const DB = { prepare: (sql) => env.DB.prepare(sql), batch: async (st) => { try { return await env.DB.batch(st); } catch (e) { erros++; throw e; } } };
  const rodar = (modo) => rodarTitular({ DB, MEDIA: media, TITULAR_EXECUTOR: modo }, agora);
  await rodar("restauracao");
  const vencidas = await reabrirVencidas(env, comecadas);
  const antes = await situacao();
  if (antes.semPedido.length && !ensaio && antes.semPedido.length !== aceitarSemPedido) {
    const por = Object.entries(Object.groupBy(antes.semPedido, (e) => e.categoria ?? "conta")).map(([k, v]) => `${k}: ${v.length}`).join(", ");
    throw new Error(`${plural(antes.semPedido.length, "eliminação foi pedida e feita", "eliminações foram pedidas e feitas")} depois deste backup (${por}). O pedido não está nele, então o app não sabe de quem é, e o dado apagado voltaria. `
      + `Use um backup mais novo ou, se não houver, avise as pessoas (docs/18, 6.2) e repita com --aceitar-sem-pedido ${antes.semPedido.length}.`);
  }
  // a reserva e a espera entre tentativas (até 23 h) são do cron da origem: aqui ninguém mais executa
  for (const e of antes.abertas) await env.DB.prepare("UPDATE pedido_titular SET reservado_ate = NULL WHERE id = ?1").bind(e.id).run();
  while ((await situacao()).abertas.length && await rodar("1") > 0);
  await rodar("0"); // tira a marca da restauração e não apaga mais nada
  const fim = await situacao();
  // categoria apagada até o dia da confirmação, com registro novo por cima: o app só a dá por provada sem linha nenhuma. O pedido fica
  // `falhou`, à vista da pessoa e da administração, e não prende a restauração
  const posteriores = erros ? [] : fim.abertas.filter((e) => e.tipo === "eliminar_categoria" && e.apagou), presas = fim.abertas.length - posteriores.length;
  if (presas) throw new Error(`${plural(presas, "eliminação", "eliminações")} do diário não terminou, mesmo sem a espera entre tentativas: o acesso não é liberado. Esperar não resolve: o app não consegue apagar esse dado. Veja o erro acima (titular_executor), corrija o código e repita já com o mesmo backup, até o prazo dele.`);
  return { eliminacoes: antes.abertas.length, vencidas, posteriores: posteriores.length, semPedido: fim.semPedido.length };
}

/** Restaura em `alvo` (vazio). Qualquer falha esvazia o destino de novo; o app só abre depois das eliminações.
 *  O ensaio aceita backup de qualquer ambiente (é descartado); a restauração, só no mesmo.
 *  alvo: { ambiente, abrir() → env, fechar(), migrar(faltam), abrirApp(), limpar?() } */
export async function restaurar({ backup, diario, alvo, agora = Date.now(), aceitarSemPedido = 0, ensaio = false }) {
  const { ambiente, criadoEm } = backup.manifesto;
  if (!ensaio && ambiente !== alvo.ambiente) throw new Error(`O backup é de ${ambiente} e o destino é ${alvo.ambiente}: dado de um ambiente não vai para outro. Para só conferir, use ensaiar.`);
  if (agora - criadoEm > GUARDA_MS) throw new Error(`O backup tem mais de ${GUARDA_DIAS} dias: já devia ter sido apagado e não pode ser restaurado (npm run backup -- vencidos --destino <pasta>).`);
  conferirDiario(backup.manifesto, diario);
  let env = await alvo.abrir();
  try { await exigirVazio(env); } catch (e) { await alvo.fechar(); throw e; }
  try {
    const contagens = await carregar(env, backup);
    if (backup.pendentes.length) {
      await alvo.fechar();
      await alvo.migrar(backup.pendentes);
      env = await alvo.abrir();
      const tem = new Set((await linhasDe(env, "SELECT name FROM d1_migrations")).map((l) => l.name)), faltam = backup.pendentes.filter((n) => !tem.has(n));
      if (faltam.length) throw new Error(`As migrations que faltavam não foram aplicadas: ${faltam.join(", ")}.`);
    }
    await fecharAcessos(env, agora);
    const r = await reaplicarEliminacoes(env, diario, { agora, aceitarSemPedido, ensaio });
    const depois = contagensDe(await lerBanco(env));
    await alvo.fechar();
    await alvo.abrirApp();
    return { ...r, contagens, depois, objetos: objetosDe(backup.manifesto).length, migracoes: backup.pendentes.length };
  } catch (e) {
    try {
      await alvo.fechar();
      if (alvo.limpar) await alvo.limpar();
      else { await esvaziar(await alvo.abrir(), backup.manifesto); await alvo.fechar(); }
    } catch (e2) { throw new Error(`${e.message}\nE não consegui esvaziar o destino (${e2.message}): apague o banco e o bucket de destino antes de tentar de novo. Não libere o acesso.`, { cause: e }); }
    throw new Error(`${e.message}\nO destino voltou a ficar vazio.`, { cause: e });
  }
}
