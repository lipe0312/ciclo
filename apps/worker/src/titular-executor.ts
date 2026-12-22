// #618 Direitos do titular: quem apaga (docs/18 §4.2, §5 e §6.2). O ponto sem volta: reivindica o pedido (um cron só), grava no
// diário externo, apaga (D1 tudo ou nada; R2 depois), verifica e só então marca `comprovado` e solta a pessoa do registro.
// O que apagar vem do core (titular.ts). Nada pessoal em log, alerta ou diário: só o id do pedido.
import {
  CAMPOS_DA_CATEGORIA, CARENCIA_MS, COPIAS_DA_CATEGORIA, NOVA_TENTATIVA_FALHA_MS, NOVA_TENTATIVA_MS, PREFIXO_DIARIO, RESERVA_MS,
  RETENCAO_DIARIO_MS, RETENCAO_PEDIDO_MS, TABELAS_DA_CATEGORIA, chaveDoDiario, chavesDoPerfil, execucaoFalhou, hojeCadastro, lerChaveDoDiario,
  modoDoExecutor, type Categoria, type EntradaDiario, type EstadoPedido, type TipoPedido,
} from "@ciclo/core";
import {
  ORFAOS, USER_TABLES, alvosDaConta, apagarDoR2, contarAlvos, deleteAccount, diaSql, donaComOutras, listarR2, marcarOrfaos, mediaPrefix,
} from "./db.ts";
import type { Env } from "./env.ts";
import { DIA_R2_TOTAL } from "./limites.ts";
import { subirVersao } from "./versao.ts";

/** Quantos pedidos o cron faz por vez (os demais ficam para a hora seguinte). */
const POR_VEZ = 5;
export const modoExecutor = (env: Env) => modoDoExecutor(env.TITULAR_EXECUTOR,
  env.DEV_NO_AUTH === "1" || env.DEV_TUNNEL === "1" || ["development", "local", "test"].includes(env.ENVIRONMENT ?? ""));

interface Pedido {
  id: string; user_id: string; tipo: TipoPedido; categoria: Categoria | null; estado: EstadoPedido; executar_em: number;
  tentativas: number; contagens: string | null; verificacao: "ok" | "sobrou" | null;
}

// ---- registro (§4.4) ----
const DATAS = ["criado_em", "expira_em", "confirmado_em", "executar_em"].map((c) => `${c} = ${diaSql(c)}`).join(", ");

/** Marca os não confirmados em 10 min (de uma conta ou de todas). Datas só no dia e `encerrado_em` no dia do vencimento; o de
 *  conta sai da pessoa (§4.4). */
export const expirarVencidos = (env: Env, uid: string | null, now: number) => env.DB.prepare(`UPDATE pedido_titular SET estado = 'expirado',
    user_id = CASE WHEN tipo = 'eliminar_conta' THEN NULL ELSE user_id END,
    criado_em = ${diaSql("criado_em")}, expira_em = ${diaSql("expira_em")}, encerrado_em = ${diaSql("expira_em")}
  WHERE (?1 IS NULL OR user_id = ?1) AND estado = 'aguardando_confirmacao' AND expira_em <= ?2`).bind(uid, now).run();

/** 90 dias depois de encerrado o registro some; das eliminações feitas fica o total por mês e tipo. */
export async function purgarRegistros(env: Env, now = Date.now()) {
  const ate = now - RETENCAO_PEDIDO_MS;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO pedido_titular_total (mes, tipo, total)
      SELECT strftime('%Y-%m', encerrado_em / 1000, 'unixepoch'), tipo, COUNT(*) FROM pedido_titular WHERE estado = 'comprovado' AND encerrado_em <= ?1 GROUP BY 1, 2
      ON CONFLICT(mes, tipo) DO UPDATE SET total = total + excluded.total`).bind(ate),
    env.DB.prepare("DELETE FROM pedido_titular WHERE estado IN ('comprovado', 'cancelado', 'expirado') AND encerrado_em <= ?1").bind(ate),
  ]);
}

// ---- diário externo (§6.2): fora do D1, para sobreviver a uma restauração do banco ----
export async function anotarNoDiario(env: Env, p: { id: string; tipo: TipoPedido; categoria: Categoria | null }, estado: EntradaDiario["estado"], now: number) {
  if (env.MEDIA) await env.MEDIA.put(chaveDoDiario({ id: p.id, tipo: p.tipo, categoria: p.categoria, estado, dia: hojeCadastro(now) }), "");
}

/** O banco volta a dizer o mesmo que o diário: o que já tinha começado a apagar apaga de novo, e o que foi desfeito continua
 *  desfeito. Fora de uma restauração nada casa. Também completa o diário dos desfeitos e apaga as linhas vencidas. */
export async function reconciliarDiario(env: Env, now = Date.now()) {
  if (!env.MEDIA) return;
  const corte = hojeCadastro(now - RETENCAO_DIARIO_MS), velhas: string[] = [], cancelados = new Set<string>();
  for (const o of await listarR2(env, PREFIXO_DIARIO)) {
    const e = lerChaveDoDiario(o.key);
    if (!e) continue;
    if (e.dia < corte) { velhas.push(o.key); continue; }
    if (e.estado === "cancelado") {
      cancelados.add(e.id);
      await env.DB.prepare(`UPDATE pedido_titular SET estado = 'cancelado', user_id = NULL, reservado_ate = NULL, ${DATAS}, encerrado_em = ${diaSql("?2")}
        WHERE id = ?1 AND estado IN ('aguardando_confirmacao', 'em_carencia')`).bind(e.id, now).run();
    } else {
      // o ponto restaurado é anterior à execução: o pedido ainda tem a pessoa
      await env.DB.prepare(`UPDATE pedido_titular SET estado = 'executando', confirmado_em = COALESCE(confirmado_em, ?2), executar_em = MIN(COALESCE(executar_em, ?2), ?2),
          reservado_ate = NULL, encerrado_em = NULL, contagens = NULL, verificacao = NULL
        WHERE id = ?1 AND user_id IS NOT NULL AND estado IN ('aguardando_confirmacao', 'expirado', 'em_carencia')`).bind(e.id, now).run();
    }
  }
  if (velhas.length) await apagarDoR2(env, velhas);
  const { results } = await env.DB.prepare("SELECT id, tipo, categoria, encerrado_em FROM pedido_titular WHERE estado = 'cancelado' AND encerrado_em > ?1")
    .bind(now - RETENCAO_DIARIO_MS).all<{ id: string; tipo: TipoPedido; categoria: Categoria | null; encerrado_em: number }>();
  for (const p of results) if (!cancelados.has(p.id)) await anotarNoDiario(env, p, "cancelado", p.encerrado_em);
}

/** #54 A dona não sai enquanto houver outras contas: vencida a carência assim, e sem nada apagado ainda (`contagens` nula), o
 *  pedido é cancelado (senão ela ficaria presa, bloqueada e já sem poder desfazer). */
async function cancelarDonaComContas(env: Env, now: number) {
  await env.DB.prepare(`UPDATE pedido_titular SET estado = 'cancelado', user_id = NULL, reservado_ate = NULL, ${DATAS}, encerrado_em = ${diaSql("?1")}
    WHERE tipo = 'eliminar_conta' AND estado IN ('em_carencia', 'executando', 'falhou') AND contagens IS NULL AND executar_em <= ?1 AND ${donaComOutras("pedido_titular.user_id")}`).bind(now).run();
}

// ---- apagar e verificar ----
async function apagarConta(env: Env, uid: string): Promise<string[]> {
  await deleteAccount(env, uid);
  const sobras = Object.keys(await contarAlvos(env, await alvosDaConta(env, uid)));
  if (env.MEDIA && ((await listarR2(env, mediaPrefix(uid))).length || (await listarR2(env, ORFAOS + mediaPrefix(uid))).length)) sobras.push("r2");
  return sobras;
}

/** O que a categoria apaga, na ordem (§5): as cópias primeiro (elas se ligam a linhas que somem depois), as tabelas, os campos e
 *  o perfil com cada linha do histórico. `alvos` conta o que há em cada lugar: antes é a contagem, depois é a verificação. */
function planoDaCategoria(env: Env, uid: string, categoria: Categoria) {
  const apagar: D1PreparedStatement[] = [], alvos: { nome: string; stmt: D1PreparedStatement }[] = [];
  const q = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a);
  // nomes de tabela, colunas e condições são constantes do core, nunca do usuário
  for (const c of COPIAS_DA_CATEGORIA[categoria] ?? []) {
    apagar.push(q(`DELETE FROM ${c.tabela} WHERE user_id = ?1 AND (${c.onde})`, uid));
    alvos.push({ nome: c.tabela, stmt: q(`SELECT COUNT(*) AS n FROM ${c.tabela} WHERE user_id = ?1 AND (${c.onde})`, uid) });
  }
  if (categoria === "midia") apagar.push(q("UPDATE uso_dia SET r2_bytes = MAX(0, r2_bytes - COALESCE((SELECT SUM(bytes) FROM media WHERE user_id = ?2), 0)) WHERE dia = ?1", DIA_R2_TOTAL, uid));
  const ordem = (t: string) => (USER_TABLES as readonly string[]).indexOf(t); // a ordem de USER_TABLES respeita as chaves estrangeiras
  for (const t of [...TABELAS_DA_CATEGORIA[categoria]].sort((a, b) => ordem(a) - ordem(b))) {
    apagar.push(q(`DELETE FROM ${t} WHERE user_id = ?1`, uid));
    alvos.push({ nome: t, stmt: q(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?1`, uid) });
  }
  for (const c of CAMPOS_DA_CATEGORIA[categoria] ?? []) {
    const cols = Object.keys(c.vazio), onde = `${c.dono ?? "user_id"} = ?1${c.onde ? ` AND (${c.onde})` : ""}`, valores = cols.map((k) => c.vazio[k]);
    apagar.push(q(`UPDATE ${c.tabela} SET ${cols.map((k, i) => `${k} = ?${i + 2}`).join(", ")} WHERE ${onde}`, uid, ...valores));
    alvos.push({ nome: c.tabela, stmt: q(`SELECT COUNT(*) AS n FROM ${c.tabela} WHERE ${onde} AND NOT (${cols.map((k, i) => `${k} IS ?${i + 2}`).join(" AND ")})`, uid, ...valores) });
  }
  // o `perfilSemCategoria` do core feito no próprio banco: não há leitura antes da escrita para um salvamento passar no meio
  const chaves = chavesDoPerfil(categoria).map((k) => `'$.${k}'`);
  if (chaves.length) for (const t of ["profile", "profile_history"]) {
    apagar.push(q(`UPDATE ${t} SET data = json_remove(data, ${chaves.join(", ")}) WHERE user_id = ?1`, uid));
    alvos.push({ nome: t, stmt: q(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?1 AND (${chaves.map((k) => `json_type(data, ${k}) IS NOT NULL`).join(" OR ")})`, uid) });
  }
  return { apagar, alvos };
}

/** Fotos e vídeos no R2: saem os arquivos sem linha (os marcados e os anteriores ao pedido; um envio novo, depois dele, fica). */
async function limparMidia(env: Env, uid: string, ate: number): Promise<string[]> {
  if (!env.MEDIA) return [];
  const vivas = new Set((await env.DB.prepare("SELECT r2_key FROM media WHERE user_id = ?1").bind(uid).all<{ r2_key: string }>()).results.map((r) => r.r2_key));
  const marcadas = (await listarR2(env, ORFAOS + mediaPrefix(uid))).map((o) => o.key.slice(ORFAOS.length));
  const sobrando = async () => (await listarR2(env, mediaPrefix(uid)))
    .filter((o) => !vivas.has(o.key) && (marcadas.includes(o.key) || !o.uploaded || o.uploaded.getTime() <= ate)).map((o) => o.key);
  await apagarDoR2(env, await sobrando());
  const resta = await sobrando();
  if (!resta.length) await apagarDoR2(env, marcadas.map((k) => ORFAOS + k));
  return resta.length ? ["r2"] : [];
}

async function apagarCategoria(env: Env, p: Pedido): Promise<string[]> {
  const uid = p.user_id, categoria = p.categoria!;
  // D1 já feito e verificado (falhou só o R2): não apaga de novo o que a pessoa registrou depois
  if (p.contagens == null || p.verificacao === "sobrou") {
    const chaves = categoria === "midia" && env.MEDIA
      ? (await env.DB.prepare("SELECT r2_key FROM media WHERE user_id = ?1").bind(uid).all<{ r2_key: string }>()).results.map((r) => r.r2_key) : [];
    if (chaves.length) await marcarOrfaos(env, chaves);
    const { apagar, alvos } = planoDaCategoria(env, uid, categoria);
    const contagens = await contarAlvos(env, alvos);
    if (chaves.length) contagens.r2 = chaves.length;
    // um lote só: apaga, conta o que sobrou e marca `executado` na mesma transação
    const res = await env.DB.batch([
      ...apagar,
      ...alvos.map((a) => a.stmt),
      env.DB.prepare("UPDATE pedido_titular SET estado = 'executado', contagens = ?3, verificacao = NULL WHERE id = ?1 AND user_id = ?2 AND estado IN ('executando', 'executado', 'falhou')")
        .bind(p.id, uid, JSON.stringify(contagens)),
    ]);
    const sobras = Object.keys(await contarAlvos(env, alvos, res.slice(apagar.length, apagar.length + alvos.length)));
    await subirVersao(env, uid); // o app aberto recarrega
    if (sobras.length) return sobras;
    if (chaves.length) await marcarOrfaos(env, chaves); // a limpeza de órfãos pode ter tirado o marcador enquanto a linha existia
  }
  return categoria === "midia" ? limparMidia(env, uid, p.executar_em) : [];
}

/** Verificou e não sobrou nada: `comprovado`, datas só no dia. Na conta apagada o registro deixa de ser de alguém. */
async function comprovar(env: Env, p: Pedido, now: number) {
  await env.DB.batch([
    env.DB.prepare("UPDATE pedido_titular SET estado = 'executado' WHERE id = ?1 AND user_id = ?2 AND estado = 'falhou'").bind(p.id, p.user_id),
    env.DB.prepare(`UPDATE pedido_titular SET estado = 'comprovado', verificacao = 'ok', reservado_ate = NULL, ${DATAS}, encerrado_em = ${diaSql("?3")},
      user_id = CASE WHEN tipo = 'eliminar_categoria' AND EXISTS (SELECT 1 FROM user u WHERE u.id = ?2) THEN user_id END
      WHERE id = ?1 AND user_id = ?2 AND estado = 'executado'`).bind(p.id, p.user_id, now),
  ]);
}

/** Erro ou sobra. Sobra, 5 tentativas ou 24 h = `falhou`: alerta uma vez e passa a tentar uma vez por dia. */
async function registrarFalha(env: Env, p: Pedido, now: number, sobrou: boolean) {
  const falhou = sobrou || p.estado === "falhou" || execucaoFalhou(p.tentativas, p.executar_em, now);
  await env.DB.prepare(`UPDATE pedido_titular SET estado = CASE WHEN ?3 THEN 'falhou' ELSE estado END, verificacao = CASE WHEN ?4 THEN 'sobrou' ELSE verificacao END, reservado_ate = ?5
    WHERE id = ?1 AND user_id = ?2 AND estado IN ('executando', 'executado', 'falhou')`)
    .bind(p.id, p.user_id, falhou ? 1 : 0, sobrou ? 1 : 0, now + (falhou ? NOVA_TENTATIVA_FALHA_MS : NOVA_TENTATIVA_MS)).run();
  if (falhou && p.estado !== "falhou") console.error("titular_falhou", p.id); // alerta ao dono: só o id do pedido
}

/** Executa UM pedido, se for a vez dele e ninguém o estiver fazendo. Devolve false se não reivindicou. */
export async function executarPedido(env: Env, id: string, now = Date.now()): Promise<boolean> {
  if (modoExecutor(env) !== "ligado") return false;
  // reivindicação atômica: dois crons não fazem o mesmo, e o desfazer (que exige `em_carencia` e prazo no futuro) perde depois daqui
  const p = await env.DB.prepare(`UPDATE pedido_titular SET reservado_ate = ?3, tentativas = tentativas + 1, estado = CASE WHEN estado = 'em_carencia' THEN 'executando' ELSE estado END
    WHERE id = ?1 AND user_id IS NOT NULL AND (reservado_ate IS NULL OR reservado_ate <= ?2)
      AND (estado IN ('executando', 'executado', 'falhou') OR (estado = 'em_carencia' AND executar_em <= ?2 AND NOT ${donaComOutras("pedido_titular.user_id")}))
    RETURNING id, user_id, tipo, categoria, estado, executar_em, tentativas, contagens, verificacao`).bind(id, now, now + RESERVA_MS).first<Pedido>();
  if (!p) return false;
  try {
    await anotarNoDiario(env, p, "executando", now); // antes de apagar: sem diário, não apaga
    const sobras = p.tipo === "eliminar_conta" ? await apagarConta(env, p.user_id) : await apagarCategoria(env, p);
    if (sobras.length) await registrarFalha(env, p, now, true);
    else await comprovar(env, p, now);
  } catch (e) {
    console.error("titular_executor", p.id, e instanceof Error ? e.name : "erro");
    await registrarFalha(env, p, now, false);
  }
  return true;
}

/** `executarPedido` sem lançar: quem chama (confirmação e cron) segue, e o cron seguinte retoma. */
export const tentarPedido = (env: Env, id: string, now: number) => executarPedido(env, id, now).catch((e) => {
  console.error("titular_executor", id, e instanceof Error ? e.name : "erro");
  return false;
});

/** Cron horário. Expirar, purgar e o diário valem sempre; apagar, só com o executor ligado. Devolve quantos pedidos rodaram. */
export async function rodarTitular(env: Env, now = Date.now()): Promise<number> {
  await expirarVencidos(env, null, now);
  await purgarRegistros(env, now);
  const modo = modoExecutor(env);
  if (modo === "desligado") return 0;
  await reconciliarDiario(env, now);
  if (modo === "restauracao") {
    // §6.2: quem estava em carência no ponto restaurado ganha a carência inteira de novo
    await env.DB.prepare("UPDATE pedido_titular SET executar_em = ?1 WHERE estado = 'em_carencia' AND executar_em < ?1").bind(now + CARENCIA_MS).run();
    return 0;
  }
  await cancelarDonaComContas(env, now);
  const { results } = await env.DB.prepare(`SELECT id FROM pedido_titular WHERE user_id IS NOT NULL AND (reservado_ate IS NULL OR reservado_ate <= ?1)
    AND (estado IN ('executando', 'executado', 'falhou') OR (estado = 'em_carencia' AND executar_em <= ?1)) ORDER BY reservado_ate, executar_em LIMIT ?2`).bind(now, POR_VEZ).all<{ id: string }>();
  let n = 0;
  for (const r of results) if (await tentarPedido(env, r.id, now)) n++; // um pedido com problema não segura os outros
  return n;
}
