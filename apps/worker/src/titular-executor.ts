// #618 Direitos do titular: quem apaga (docs/18 §4.2, §5 e §6.2). O ponto sem volta: reivindica o pedido (um cron só), grava no
// diário externo, apaga (D1 tudo ou nada; R2 depois), verifica e só então marca `comprovado` e solta a pessoa do registro.
// O que apagar vem do core (titular.ts). Nada pessoal em log, alerta ou diário: só o id do pedido.
import {
  ALERTA_RESTAURACAO_MS, ANTERIOR_AO_PEDIDO, CAMPO_DO_PERFIL, CARENCIA_MINIMA_CANAL_MS, CAMPOS_DA_CATEGORIA, CARENCIA_MS, CHAVES_DA_CATEGORIA, COPIAS_DA_CATEGORIA, ESTADOS_ATIVOS, FOLGA_DO_LOTE_MS, NOVA_TENTATIVA_FALHA_MS, PRAZO_CATEGORIA_MS,
  PREFIXO_DIARIO, RESERVA_MS, RETENCAO_DIARIO_MS, RETENCAO_PEDIDO_MS, SEM_TETO, TABELAS_DA_CATEGORIA, TENTATIVAS_MAX, chaveDoDiario, chavesDoPerfil,
  condicaoDeSobra, esperaDaTentativa, execucaoFalhou, hojeCadastro, lerChaveDoDiario, modoDoExecutor, type Categoria, type EntradaDiario, type EstadoPedido, type TipoPedido,
  temChaveSql,
} from "@ciclo/core";
import {
  ORFAOS, USER_TABLES, alvosDaConta, apagarDoR2, contarAlvos, deleteAccount, diaSql, donaComOutras, listarR2, marcarOrfaos, mediaPrefix,
} from "./db.ts";
import type { Env } from "./env.ts";
import { marcarCorte } from "./categoria-corte.ts";
import { DIA_R2_TOTAL } from "./limites.ts";
import { subirVersao } from "./versao.ts";

/** Por quanto tempo o hash do token do espelho de uma conta apagada fica, para o staging saber. */
const MARCA_ESPELHO_MS = 30 * 86_400_000;
/** Marca no R2 (fora do D1) de quando a restauração em curso começou a ser reconciliada. */
export const PREFIXO_RESTAURACAO = "titular-restauracao/";
/** Quantos pedidos o cron faz por vez (os demais ficam para a hora seguinte). */
const POR_VEZ = 5;
const modoConfigurado = (env: Env, temArquivos: boolean) => modoDoExecutor(env.TITULAR_EXECUTOR,
  env.DEV_NO_AUTH === "1" || env.DEV_TUNNEL === "1" || ["development", "local", "test"].includes(env.ENVIRONMENT ?? ""), temArquivos);
export const modoExecutor = (env: Env) => modoConfigurado(env, !!env.MEDIA);

interface Pedido {
  id: string; user_id: string; tipo: TipoPedido; categoria: Categoria | null; estado: EstadoPedido; executar_em: number;
  tentativas: number; contagens: string | null; verificacao: "ok" | "sobrou" | null;
}

// ---- registro (§4.4) ----
// função: este módulo entra num ciclo de imports com o db.ts, e `diaSql` ainda não existe quando ele é avaliado
const datas = () => ["criado_em", "expira_em", "confirmado_em", "executar_em"].map((c) => `${c} = ${diaSql(c)}`).join(", ");

/** Marca os não confirmados em 10 min (de uma conta ou de todas). Datas só no dia e `encerrado_em` no dia do vencimento; o de
 *  conta sai da pessoa (§4.4). Restaurando o banco, nada expira: o pedido sem a pessoa não teria como ser reaplicado (§6.2). */
export async function expirarVencidos(env: Env, uid: string | null, now: number) {
  if (modoExecutor(env) !== "restauracao") await expiracao(env, uid, now).run();
}
const expiracao = (env: Env, uid: string | null, now: number) => env.DB.prepare(`UPDATE pedido_titular SET estado = 'expirado',
    user_id = CASE WHEN tipo = 'eliminar_conta' THEN NULL ELSE user_id END,
    criado_em = ${diaSql("criado_em")}, expira_em = ${diaSql("expira_em")}, encerrado_em = ${diaSql("expira_em")}
  WHERE (?1 IS NULL OR user_id = ?1) AND estado = 'aguardando_confirmacao' AND expira_em <= ?2`).bind(uid, now);

/** 90 dias depois de encerrado o registro some; das eliminações feitas fica o total por mês e tipo. */
export async function purgarRegistros(env: Env, now = Date.now()) {
  const ate = now - RETENCAO_PEDIDO_MS;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO pedido_titular_total (mes, tipo, total)
      SELECT strftime('%Y-%m', encerrado_em / 1000, 'unixepoch'), tipo, COUNT(*) FROM pedido_titular WHERE estado = 'comprovado' AND encerrado_em <= ?1 GROUP BY 1, 2
      ON CONFLICT(mes, tipo) DO UPDATE SET total = total + excluded.total`).bind(ate),
    env.DB.prepare("DELETE FROM pedido_titular WHERE estado IN ('comprovado', 'cancelado', 'expirado') AND encerrado_em <= ?1").bind(ate),
    // #621 o registro do contato que já não aponta para conta nenhuma
    env.DB.prepare("DELETE FROM admin_log WHERE pedido IS NOT NULL AND alvo IS NULL AND created_at <= ?1").bind(ate),
    env.DB.prepare("DELETE FROM espelho_token_apagado WHERE apagado_em <= ?1").bind(now - MARCA_ESPELHO_MS),
  ]);
}

// ---- diário externo (§6.2): fora do D1, para sobreviver a uma restauração do banco ----
export async function anotarNoDiario(env: Env, p: { id: string; tipo: TipoPedido; categoria: Categoria | null }, estado: EntradaDiario["estado"], now: number) {
  if (env.MEDIA) await env.MEDIA.put(chaveDoDiario({ id: p.id, tipo: p.tipo, categoria: p.categoria, estado, dia: hojeCadastro(now) }), "");
}

/** O diário, em toda rodada. Conta as entradas sem pedido no banco; com `aplicar` (executor ligado ou restaurando) o banco volta a
 *  dizer o mesmo que ele: o que já tinha começado a apagar apaga de novo, e o desfeito continua desfeito (`cancelado` vence).
 *  Fora de uma restauração nada casa. Só DEPOIS de aplicar saem as linhas vencidas e entram os desfeitos que faltam. */
export async function cuidarDoDiario(env: Env, now: number, modo: "ligado" | "desligado" | "restauracao") {
  if (!env.MEDIA) return;
  const entradas = (await listarR2(env, PREFIXO_DIARIO)).flatMap((o) => { const e = lerChaveDoDiario(o.key); return e ? [{ ...e, chave: o.key }] : []; });
  const cancelados = new Set(entradas.filter((e) => e.estado === "cancelado").map((e) => e.id));
  const ids = [...new Set(entradas.map((e) => e.id))];
  // o que começou a apagar e hoje consta `expirado` sem a pessoa também não tem mais como ser reaplicado: conta junto
  const comecados = new Set(entradas.filter((e) => e.estado === "executando" && !cancelados.has(e.id)).map((e) => e.id));
  let semPedido = ids.length;
  for (let i = 0; i < ids.length; i += 50) {
    const lote = ids.slice(i, i + 50);
    const { results: achados } = await env.DB.prepare(`SELECT id, estado = 'expirado' AND user_id IS NULL AS solto FROM pedido_titular WHERE id IN (${lote.map((_x, k) => `?${k + 1}`).join(", ")})`)
      .bind(...lote).all<{ id: string; solto: number }>();
    semPedido -= achados.filter((a) => !(a.solto && comecados.has(a.id))).length;
  }
  if (semPedido) console.error("titular_diario_sem_pedido", semPedido); // pedido feito depois do ponto restaurado: avisar pelo canal
  if (modo !== "desligado") for (const e of entradas) {
    if (cancelados.has(e.id)) {
      if (e.estado === "cancelado") await concluirCancelamento(env, e.id, now);
      continue;
    }
    // o ponto restaurado é anterior à execução: o pedido ainda tem a pessoa. `verificacao = 'sobrou'` = há o que apagar (não expira)
    await env.DB.prepare(`UPDATE pedido_titular SET estado = 'executando', confirmado_em = COALESCE(confirmado_em, ?2), executar_em = MIN(COALESCE(executar_em, ?2), ?2),
        reservado_ate = NULL, encerrado_em = NULL, contagens = NULL, verificacao = 'sobrou'
      WHERE id = ?1 AND user_id IS NOT NULL AND (estado IN ('aguardando_confirmacao', 'em_carencia') OR (estado = 'expirado' AND tentativas = 0))`).bind(e.id, now).run();
    if (modo === "restauracao") await env.DB.prepare(`UPDATE pedido_titular SET verificacao = 'sobrou', reservado_ate = NULL
      WHERE id = ?1 AND contagens IS NULL AND estado IN ('executando', 'falhou')`).bind(e.id).run();
  }
  const corte = hojeCadastro(now - RETENCAO_DIARIO_MS), velhas = entradas.filter((e) => e.dia < corte).map((e) => e.chave);
  if (velhas.length) await apagarDoR2(env, velhas);
  const { results } = await env.DB.prepare("SELECT id, tipo, categoria, encerrado_em FROM pedido_titular WHERE estado = 'cancelado' AND encerrado_em > ?1")
    .bind(now - RETENCAO_DIARIO_MS).all<{ id: string; tipo: TipoPedido; categoria: Categoria | null; encerrado_em: number }>();
  for (const p of results) if (!cancelados.has(p.id)) await anotarNoDiario(env, p, "cancelado", p.encerrado_em);
}

/** O desfazer parou depois do diário (ou o banco voltou a um ponto anterior): a rotina termina. #621 A data que valia fica na conta e o
 *  pedido do contato deixa registro, para a espera valer do mesmo jeito; os dois vão antes de o pedido soltar a pessoa. */
async function concluirCancelamento(env: Env, id: string, now: number) {
  const vivo = "p.id = ?1 AND p.contagens IS NULL AND p.estado IN ('aguardando_confirmacao', 'em_carencia', 'executando', 'falhou')";
  await env.DB.batch([
    env.DB.prepare(`UPDATE user SET exclusao_nao_antes = MAX(COALESCE(exclusao_nao_antes, 0), (SELECT p.executar_em FROM pedido_titular p WHERE ${vivo}))
      WHERE id = (SELECT p.user_id FROM pedido_titular p WHERE ${vivo} AND p.tipo = 'eliminar_conta' AND p.executar_em > ?2)`).bind(id, now),
    env.DB.prepare(`INSERT INTO admin_log (user_id, acao, alvo, created_at, pedido)
      SELECT o.id, CASE WHEN p.desfazendo = 'administracao' THEN 'canal_cancelado' ELSE 'canal_encerrado' END, p.user_id, ?2, 'exclusao' FROM pedido_titular p JOIN user o ON o.role = 'owner' WHERE ${vivo} AND p.origem = 'canal' AND p.user_id IS NOT NULL LIMIT 1`).bind(id, now),
    env.DB.prepare(`UPDATE pedido_titular AS p SET estado = 'cancelado', user_id = NULL, reservado_ate = NULL, desfazendo = NULL, ${datas()}, encerrado_em = ${diaSql("?2")} WHERE ${vivo}`).bind(id, now),
  ]);
}

/** §6.2 Modo `restauracao`: quem estava em carência no ponto restaurado ganha a carência inteira de novo, UMA vez, contada da
 *  primeira rodada; quem confirmou depois não muda. A marca sai quando o modo sai. */
async function estenderCarencia(env: Env, now: number) {
  const marca = env.MEDIA ? (await listarR2(env, PREFIXO_RESTAURACAO))[0] : undefined;
  const desde = marca ? Number(marca.key.slice(PREFIXO_RESTAURACAO.length)) : now;
  if (env.MEDIA && !marca) await env.MEDIA.put(PREFIXO_RESTAURACAO + desde, "");
  await env.DB.prepare("UPDATE pedido_titular SET executar_em = ?1 WHERE estado = 'em_carencia' AND confirmado_em <= ?2 AND executar_em < ?1").bind(desde + CARENCIA_MS, desde).run();
  if (now - desde > ALERTA_RESTAURACAO_MS) console.error("titular_restauracao_ha_mais_de_24h");
}

/** Execução que morreu antes de anotar a falha (limite do Worker): esgotadas as tentativas, `falhou`, alerta e uma vez por dia. */
async function marcarEsgotados(env: Env, now: number) {
  const { results } = await env.DB.prepare(`UPDATE pedido_titular SET estado = 'falhou', reservado_ate = ?3
    WHERE estado IN ('executando', 'executado') AND tentativas >= ?2 AND (reservado_ate IS NULL OR reservado_ate <= ?1) RETURNING id`)
    .bind(now, TENTATIVAS_MAX, now + NOVA_TENTATIVA_FALHA_MS).all<{ id: string }>();
  for (const r of results) console.error("titular_falhou", r.id);
}

/** Categoria que não apagou nada e passou 2 h: expira e pede nova confirmação. Sempre com alerta (e 7 dias na contagem da
 *  administração): a pessoa confirmou e nada saiu. */
async function expirarCategoriasAtrasadas(env: Env, now: number) {
  const { results } = await env.DB.prepare(`UPDATE pedido_titular SET estado = 'expirado', reservado_ate = NULL, ${datas()}, encerrado_em = ${diaSql("?1")}
    WHERE tipo = 'eliminar_categoria' AND estado IN ('executando', 'falhou') AND contagens IS NULL AND verificacao IS NULL AND executar_em < ?2
    RETURNING id`).bind(now, now - PRAZO_CATEGORIA_MS).all<{ id: string }>();
  for (const r of results) console.error("titular_falhou", r.id);
}

/** #54 A dona não sai enquanto houver outras contas: vencida a carência assim, e sem nada apagado ainda (`contagens` nula), o
 *  pedido é cancelado (senão ela ficaria presa, bloqueada e já sem poder desfazer). */
async function cancelarDonaComContas(env: Env, now: number) {
  await env.DB.prepare(`UPDATE pedido_titular SET estado = 'cancelado', user_id = NULL, reservado_ate = NULL, ${datas()}, encerrado_em = ${diaSql("?1")}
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
 *  o perfil com cada linha do histórico. Fica o que veio depois: datado após `corte` (a confirmação) e até `teto`; o que não tem
 *  data só no 1º lote. `alvos` conta o que há em cada lugar: antes é a contagem, depois é a verificação. */
/** O teto no parâmetro `n`. Nulo (1º lote) = o relógio do banco, lido por cada comando dentro do próprio lote, mais a folga: o
 *  que foi salvo antes de o lote começar nunca é "do futuro", por mais que as consultas de antes demorem. */
const tetoSql = (n: number) => `COALESCE(?${n}, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) + ${FOLGA_DO_LOTE_MS})`;
/** `corte`/`teto` valem no que se apaga; o que conta como sobra é outra regra (`condicaoDeSobra`): o que o DELETE pulou e pode ser antigo. */
function planoDaCategoria(env: Env, uid: string, categoria: Categoria, corte: number, teto: number | null, zerarSemData: boolean) {
  const apagar: D1PreparedStatement[] = [marcarCorte(env, uid, categoria, corte)], alvos: { nome: string; stmt: D1PreparedStatement }[] = [];
  const q = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a);
  /** A condição (constante do core) com `corte` no parâmetro `n` e o teto no `n + 1`; null = sem data. */
  const ligar = (c: string | null | undefined, n: number) => c?.replaceAll("?corte", `?${n}`).replaceAll("?teto", tetoSql(n + 1)) ?? null;
  const data = (tabela: string, n: number) => ligar(ANTERIOR_AO_PEDIDO[tabela], n);
  /** A contagem do que sobrou em `tabela`, dentro do escopo (que só usa `?1`). */
  const contarSobra = (tabela: string, escopo: string) => {
    const s = ligar(condicaoDeSobra(tabela), 2);
    return s ? q(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${escopo} AND ${s}`, uid, corte, teto) : q(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${escopo}`, uid);
  };
  // nomes de tabela, colunas e condições são constantes do core, nunca do usuário
  for (const c of COPIAS_DA_CATEGORIA[categoria] ?? []) {
    const escopo = `user_id = ?1 AND (${c.onde})`;
    apagar.push(q(`DELETE FROM ${c.tabela} WHERE ${escopo} AND ${data(c.tabela, 2)}`, uid, corte, teto));
    alvos.push({ nome: c.tabela, stmt: contarSobra(c.tabela, escopo) });
  }
  if (categoria === "midia") apagar.push(q(`UPDATE uso_dia SET r2_bytes = MAX(0, r2_bytes - COALESCE((SELECT SUM(bytes) FROM media WHERE user_id = ?2 AND ${data("media", 3)}), 0)) WHERE dia = ?1`, DIA_R2_TOTAL, uid, corte, teto));
  const ordem = (t: string) => (USER_TABLES as readonly string[]).indexOf(t); // a ordem de USER_TABLES respeita as chaves estrangeiras
  for (const t of [...TABELAS_DA_CATEGORIA[categoria]].sort((a, b) => ordem(a) - ordem(b))) {
    apagar.push(q(`DELETE FROM ${t} WHERE user_id = ?1 AND ${data(t, 2)}`, uid, corte, teto));
    alvos.push({ nome: t, stmt: contarSobra(t, "user_id = ?1") });
  }
  for (const c of CAMPOS_DA_CATEGORIA[categoria] ?? []) {
    const cols = Object.keys(c.vazio), valores = cols.map((k) => c.vazio[k]), temData = data(c.tabela, 2) != null;
    const fixos = temData ? [uid, corte, teto] : [uid], n = fixos.length + 1;
    const escopo = `${c.dono ?? "user_id"} = ?1${c.onde ? ` AND (${c.onde})` : ""}`;
    if (temData || zerarSemData) apagar.push(q(`UPDATE ${c.tabela} SET ${cols.map((k, i) => `${k} = ?${i + n}`).join(", ")} WHERE ${escopo}${temData ? ` AND ${data(c.tabela, 2)}` : ""}`, ...fixos, ...valores));
    const sobra = ligar(condicaoDeSobra(c.tabela), 2), antes = sobra ? [uid, corte, teto] : [uid], m = antes.length + 1;
    alvos.push({ nome: c.tabela, stmt: q(`SELECT COUNT(*) AS n FROM ${c.tabela} WHERE ${escopo}${sobra ? ` AND ${sobra}` : ""} AND NOT (${cols.map((k, i) => `${k} IS ?${i + m}`).join(" AND ")})`, ...antes, ...valores) });
  }
  for (const c of CHAVES_DA_CATEGORIA[categoria] ?? []) {
    const escopo = `user_id = ?1 AND ${temChaveSql(c)} AND ${ligar(c.antes, 2)}`;
    apagar.push(q(`UPDATE ${c.tabela} SET ${c.coluna} = json_remove(${c.coluna}, '$.${c.chave}') WHERE ${escopo}`, uid, corte, teto));
    alvos.push({ nome: c.tabela, stmt: q(`SELECT COUNT(*) AS n FROM ${c.tabela} WHERE ${escopo}`, uid, corte, teto) });
  }
  // o `perfilSemCategoria` do core feito no próprio banco: não há leitura antes da escrita para um salvamento passar no meio.
  // Perfil salvo depois da confirmação não é mexido, mas a verificação conta o que houver (não dá para saber se é novo)
  // #630 campo apagado conta como corrigido na hora da confirmação: a escrita que já esperava na fila de um aparelho não o traz de volta
  const copiados = categoria === "diario" ? chavesDoPerfil(categoria) : Object.values(CAMPO_DO_PERFIL).filter((k) => chavesDoPerfil(categoria).includes(k));
  if (copiados.length) apagar.push(q(`UPDATE profile SET corrigido = json_set(COALESCE(corrigido, '{}'), ${copiados.map((k) => `'$.${k}', MAX(?2, COALESCE(json_extract(corrigido, '$.${k}'), 0))`).join(", ")}) WHERE user_id = ?1`, uid, corte));
  const chaves = chavesDoPerfil(categoria).map((k) => `'$.${k}'`);
  if (chaves.length) for (const t of ["profile", "profile_history"]) {
    const temChave = `(${chaves.map((k) => `json_type(data, ${k}) IS NOT NULL`).join(" OR ")})`;
    apagar.push(q(`UPDATE ${t} SET data = json_remove(data, ${chaves.join(", ")}) WHERE user_id = ?1 AND ${data(t, 2)}`, uid, corte, teto));
    alvos.push({ nome: t, stmt: contarSobra(t, `user_id = ?1 AND ${temChave}`) });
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

/** `doD1` = sobrou linha no banco (a próxima tentativa refaz o lote); sem ela, a sobra é só de arquivo (refaz só a limpeza). */
interface Sobras { lugares: string[]; doD1: boolean }

/** `primeiroLote` = o lote que roda dentro do próprio pedido de confirmação (só quem confirma passa). */
async function apagarCategoria(env: Env, p: Pedido, primeiroLote: boolean): Promise<Sobras> {
  const uid = p.user_id, categoria = p.categoria!;
  // no 1º lote só fica o que outro aparelho salvou enquanto ele rodava (data mais à frente não faz linha escapar); na retomada,
  // tudo o que veio depois da confirmação
  const corte = p.executar_em, teto = primeiroLote ? null : SEM_TETO;
  // o que não tem data (peso e altura do cadastro) só é zerado no 1º lote ou refazendo depois de uma restauração do banco
  // (`sobrou` sem contagens): numa retomada comum a pessoa pode ter digitado de novo, e então conta como sobra, à vista
  const zerarSemData = primeiroLote || (p.contagens == null && p.verificacao === "sobrou");
  // lote já feito e sem sobra no D1 (falhou só o R2): não apaga de novo
  if (p.contagens == null || p.verificacao === "sobrou") {
    const chaves = categoria === "midia" && env.MEDIA
      ? (await env.DB.prepare(`SELECT r2_key FROM media WHERE user_id = ?1 AND (created_at <= ?2 OR created_at > ${tetoSql(3)})`).bind(uid, corte, teto).all<{ r2_key: string }>()).results.map((r) => r.r2_key) : [];
    if (chaves.length) await marcarOrfaos(env, chaves);
    const { apagar, alvos } = planoDaCategoria(env, uid, categoria, corte, teto, zerarSemData);
    const contagens = await contarAlvos(env, alvos);
    if (chaves.length) contagens.r2 = chaves.length;
    // um lote só: apaga, conta o que sobrou e marca `executado` na mesma transação. A contagem que vale é a primeira. Sai `sobrou`
    // até a conferência dizer o contrário: se o Worker parar aqui, a retomada confere o D1 de novo
    const res = await env.DB.batch([
      ...apagar,
      ...alvos.map((a) => a.stmt),
      env.DB.prepare("UPDATE pedido_titular SET estado = 'executado', contagens = COALESCE(contagens, ?3), verificacao = 'sobrou' WHERE id = ?1 AND user_id = ?2 AND estado IN ('executando', 'executado', 'falhou')")
        .bind(p.id, uid, JSON.stringify(contagens)),
    ]);
    const sobras = Object.keys(await contarAlvos(env, alvos, res.slice(apagar.length, apagar.length + alvos.length)));
    await subirVersao(env, uid); // o app aberto recarrega
    if (sobras.length) return { lugares: sobras, doD1: true };
    await env.DB.prepare("UPDATE pedido_titular SET verificacao = NULL WHERE id = ?1 AND user_id = ?2 AND estado = 'executado'").bind(p.id, uid).run();
    if (chaves.length) await marcarOrfaos(env, chaves); // a limpeza de órfãos pode ter tirado o marcador enquanto a linha existia
  }
  return { lugares: categoria === "midia" ? await limparMidia(env, uid, p.executar_em) : [], doD1: false };
}

/** Verificou e não sobrou nada: `comprovado`, datas só no dia. Na conta apagada o registro deixa de ser de alguém. */
async function comprovar(env: Env, p: Pedido, now: number) {
  await env.DB.batch([
    env.DB.prepare("UPDATE pedido_titular SET estado = 'executado' WHERE id = ?1 AND user_id = ?2 AND estado = 'falhou'").bind(p.id, p.user_id),
    env.DB.prepare(`UPDATE pedido_titular SET estado = 'comprovado', verificacao = 'ok', reservado_ate = NULL, ${datas()}, encerrado_em = ${diaSql("?3")},
      user_id = CASE WHEN tipo = 'eliminar_categoria' AND EXISTS (SELECT 1 FROM user u WHERE u.id = ?2) THEN user_id END
      WHERE id = ?1 AND user_id = ?2 AND estado = 'executado'`).bind(p.id, p.user_id, now),
    ...(p.tipo === "eliminar_categoria" ? encerrarFalhosAnteriores(env, p, now) : []),
  ]);
}

/** A categoria foi apagada e conferida: um pedido anterior dela que ficou `falhou` está cumprido e não segue aberto com a pessoa.
 *  Os dois passos do estado (§4.4) e só se o novo virou mesmo `comprovado`. */
function encerrarFalhosAnteriores(env: Env, p: Pedido, now: number) {
  const q = (set: string, estado: EstadoPedido) => env.DB.prepare(`UPDATE pedido_titular SET ${set}
    WHERE user_id = ?2 AND tipo = 'eliminar_categoria' AND categoria = ?3 AND estado = '${estado}' AND id <> ?1 AND executar_em <= ?4
      AND EXISTS (SELECT 1 FROM pedido_titular n WHERE n.id = ?1 AND n.estado = 'comprovado')`);
  return [
    q("estado = 'executado'", "falhou").bind(p.id, p.user_id, p.categoria, p.executar_em),
    q(`estado = 'comprovado', verificacao = 'ok', reservado_ate = NULL, ${datas()}, encerrado_em = ${diaSql("?5")}`, "executado").bind(p.id, p.user_id, p.categoria, p.executar_em, now),
  ];
}

/** Erro ou sobra. Sobra, 5 tentativas ou 24 h = `falhou`: alerta uma vez. De hora em hora nas 5 primeiras, depois 1x por dia. */
async function registrarFalha(env: Env, p: Pedido, now: number, sobrou: boolean, sobrouNoD1 = false) {
  const falhou = sobrou || p.estado === "falhou" || execucaoFalhou(p.tentativas, p.executar_em, now);
  await env.DB.prepare(`UPDATE pedido_titular SET estado = CASE WHEN ?3 THEN 'falhou' ELSE estado END, verificacao = CASE WHEN ?4 THEN 'sobrou' ELSE verificacao END, reservado_ate = ?5
    WHERE id = ?1 AND user_id = ?2 AND estado IN ('executando', 'executado', 'falhou')`)
    .bind(p.id, p.user_id, falhou ? 1 : 0, sobrouNoD1 ? 1 : 0, now + esperaDaTentativa(p.tentativas)).run();
  if (falhou && p.estado !== "falhou") console.error("titular_falhou", p.id); // alerta ao dono: só o id do pedido
}

/** #621 O pedido do contato só sai 48 h depois de a administração responder à pessoa (o do app não depende disto). `ate` = placeholder. */
const respondido = (ate: string) => `(origem = 'app' OR respondido_em <= ${ate})`;

/** Executa UM pedido, se for a vez dele e ninguém o estiver fazendo. Devolve false se não reivindicou. */
export async function executarPedido(env: Env, id: string, now = Date.now(), primeiroLote = false): Promise<boolean> {
  if (modoExecutor(env) !== "ligado") return false;
  // reivindicação atômica: dois crons não fazem o mesmo, e o desfazer (que exige `em_carencia`) perde depois daqui
  // passadas as 5 primeiras, a reserva já vale um dia: quem morre no meio não volta na hora seguinte
  const p = await env.DB.prepare(`UPDATE pedido_titular SET reservado_ate = CASE WHEN tentativas >= ?5 THEN ?6 ELSE ?3 END, tentativas = tentativas + 1,
      estado = CASE WHEN estado = 'em_carencia' THEN 'executando' ELSE estado END
    WHERE id = ?1 AND user_id IS NOT NULL AND (reservado_ate IS NULL OR reservado_ate <= ?2)
      AND NOT (tipo = 'eliminar_categoria' AND contagens IS NULL AND verificacao IS NULL AND executar_em < ?4)
      AND (estado IN ('executando', 'executado', 'falhou') OR (estado = 'em_carencia' AND executar_em <= ?2 AND ${respondido("?7")} AND NOT ${donaComOutras("pedido_titular.user_id")}))
    RETURNING id, user_id, tipo, categoria, estado, executar_em, tentativas, contagens, verificacao`)
    .bind(id, now, now + RESERVA_MS, now - PRAZO_CATEGORIA_MS, TENTATIVAS_MAX, now + NOVA_TENTATIVA_FALHA_MS, now - CARENCIA_MINIMA_CANAL_MS).first<Pedido>();
  if (!p) return false;
  try {
    await anotarNoDiario(env, p, "executando", now); // antes de apagar: sem diário, não apaga
    const sobras = p.tipo === "eliminar_conta" ? { lugares: await apagarConta(env, p.user_id), doD1: true } : await apagarCategoria(env, p, primeiroLote);
    if (sobras.lugares.length) await registrarFalha(env, p, now, true, sobras.doD1);
    else await comprovar(env, p, now);
  } catch (e) {
    console.error("titular_executor", p.id, e instanceof Error ? e.name : "erro");
    await registrarFalha(env, p, now, false);
  }
  return true;
}

/** `executarPedido` sem lançar: quem chama (confirmação e cron) segue, e o cron seguinte retoma. */
export const tentarPedido = (env: Env, id: string, now: number, primeiroLote = false) => executarPedido(env, id, now, primeiroLote).catch((e) => {
  console.error("titular_executor", id, e instanceof Error ? e.name : "erro");
  return false;
});

const ATIVOS = ESTADOS_ATIVOS.map((e) => `'${e}'`).join(", "); // constantes do core, nunca do usuário

/** O pedido que a administração abre (ou antecipa) para a conta em revisão que ela apagou agora (`deleted_at = now`). Entra no
 *  MESMO lote que grava o `deleted_at`: se o Worker parar depois, o cron termina sozinho. */
export const pedidoDaAdministracao = (env: Env, uid: string, now: number) => {
  const marcada = (u: number, t: number) => `EXISTS (SELECT 1 FROM user WHERE id = ?${u} AND em_revisao = 1 AND deleted_at = ?${t})`;
  return [
    expiracao(env, uid, now), // o que a pessoa não confirmou a tempo encerra como `expirado`, não vira o pedido da administração
    env.DB.prepare(`UPDATE pedido_titular SET estado = 'em_carencia', confirmado_em = COALESCE(confirmado_em, ?2), executar_em = MIN(COALESCE(executar_em, ?2), ?2)
      WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND estado IN ('aguardando_confirmacao', 'em_carencia') AND ${marcada(1, 2)}`).bind(uid, now),
    env.DB.prepare(`INSERT INTO pedido_titular (id, user_id, tipo, estado, criado_em, expira_em, confirmado_em, executar_em)
      SELECT ?1, ?2, 'eliminar_conta', 'em_carencia', ?3, ?3, ?3, ?3
      WHERE ${marcada(2, 3)} AND NOT EXISTS (SELECT 1 FROM pedido_titular WHERE user_id = ?2 AND tipo = 'eliminar_conta' AND estado IN (${ATIVOS}))`)
      .bind(crypto.randomUUID().replaceAll("-", ""), uid, now),
  ];
};

/** #565 + #618 Conta em revisão apagada pela administração: o mesmo pedido, a mesma execução e a mesma verificação da eliminação
 *  que a pessoa pede, sem carência (o prazo da revisão já passou). O pedido já nasceu com o `deleted_at` (`pedidoDaAdministracao`);
 *  aqui ele roda. true = `comprovado`; false = ficou na fila, e o cron (ou o botão de novo) termina. */
export async function eliminarPelaAdministracao(env: Env, uid: string, now = Date.now()): Promise<boolean> {
  // o botão tenta agora: a espera depois de uma falha não vale. A reserva de quem está rodando vale: a curta (até RESERVA_MS) e a
  // de um dia feita há menos de RESERVA_MS (da 6ª tentativa em diante o executor reivindica por um dia)
  await env.DB.prepare("UPDATE pedido_titular SET reservado_ate = NULL WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND reservado_ate > ?2 AND reservado_ate <= ?3")
    .bind(uid, now + RESERVA_MS, now + NOVA_TENTATIVA_FALHA_MS - RESERVA_MS).run();
  const p = await env.DB.prepare(`SELECT id FROM pedido_titular WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND estado IN (${ATIVOS})`).bind(uid).first<{ id: string }>();
  if (!p) return false;
  await tentarPedido(env, p.id, now);
  return !!(await env.DB.prepare("SELECT 1 AS x FROM pedido_titular WHERE id = ?1 AND estado = 'comprovado'").bind(p.id).first());
}

/** Cron horário. Expirar, purgar, o diário e o alerta de esgotados valem sempre; apagar, só com o executor ligado. Devolve
 *  quantos pedidos rodaram. */
export async function rodarTitular(env: Env, now = Date.now()): Promise<number> {
  await purgarRegistros(env, now);
  await env.DB.prepare("UPDATE user SET exclusao_nao_antes = NULL WHERE exclusao_nao_antes <= ?1").bind(now).run(); // #621 já passou
  const modo = modoExecutor(env);
  if (!env.MEDIA && modoConfigurado(env, true) !== "desligado") console.error("titular_sem_media");
  if (modo !== "restauracao" && env.MEDIA) {
    const marcas = await listarR2(env, PREFIXO_RESTAURACAO);
    if (marcas.length) await apagarDoR2(env, marcas.map((o) => o.key));
  }
  await cuidarDoDiario(env, now, modo); // antes de expirar: o diário reaplica o que o ponto restaurado ainda via como aguardando
  await expirarVencidos(env, null, now);
  await marcarEsgotados(env, now);
  if (modo === "desligado") return 0;
  if (modo === "restauracao") {
    await estenderCarencia(env, now);
    return 0;
  }
  await expirarCategoriasAtrasadas(env, now);
  await cancelarDonaComContas(env, now);
  const { results } = await env.DB.prepare(`SELECT id FROM pedido_titular WHERE user_id IS NOT NULL AND (reservado_ate IS NULL OR reservado_ate <= ?1)
    AND (estado IN ('executando', 'executado', 'falhou') OR (estado = 'em_carencia' AND executar_em <= ?1 AND ${respondido("?3")})) ORDER BY reservado_ate, executar_em LIMIT ?2`).bind(now, POR_VEZ, now - CARENCIA_MINIMA_CANAL_MS).all<{ id: string }>();
  let n = 0;
  for (const r of results) if (await tentarPedido(env, r.id, now)) n++; // um pedido com problema não segura os outros
  return n;
}
