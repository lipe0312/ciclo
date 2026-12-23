// #377 Medição de uso no servidor (L-07): POST /api/uso, o apagar do detalhado ao revogar ou apagar a conta, e o cron.
// A regra (allowlist, normalização de rota, canário de PII, agrupamento, quando o detalhado liga) é do core (uso.ts).
// Nível A: por (dia, evento, chave), pessoas distintas e eventos. No dia corrente, a marca = HMAC(sal do dia, conta), com o sal do dia
// = HMAC(ANALYTICS_SALT, "dia:" + data), fora do D1: um despejo do banco sozinho não religa marca a conta. Ela só serve para não contar
// a mesma pessoa duas vezes; o cron fecha o dia (só os números, grupo com menos de 5 pessoas vira "outros" ou some) e apaga as marcas.
// Sem salt em produção, nada por pessoa é gravado.
// Nível B: só com o item `medicao_detalhada` em vigor e aceito; a conta vira HMAC(ANALYTICS_SALT, conta), que fica só aqui.
// Sem salt em produção (ou com valor de dev), o detalhado não grava nada (falha fechada); o agregado segue.
// #378 Trava: com o texto da medição ou o da privacidade em rascunho (core medicaoPublicada), nada é gravado nem contado.
// SQL só com bind; nada de dado pessoal em log; nenhum cookie novo; nenhum serviço de terceiro.
import { medicaoDesde, medicaoPublicada } from "@ciclo/core/medicao-publicada";
import { EVENTO_ATIVOS, USO_CORPO_MAX, USO_MIN_GRUPO, agruparLote, corteDetalhado, detalhadoLigado, diaDoUso, inicioDoDiaUso, pesoDoLoteUso, validarLoteUso } from "@ciclo/core/uso";
import type { Env } from "./env.ts";
import type { Handler } from "./comida.ts";
import { HttpError, json, readJson } from "./http.ts";
import { aceitesVigentesSql, catalogoDe, eventosDe } from "./consent.ts";
import { ehProducao, hmacHex, somarEscrita, usoGlobal } from "./limites.ts";
import { valorDeDev } from "./ambiente.ts";
import { exigirFaceIdAdmin } from "./auth-conta.ts";
import { contaLiberada } from "./conta-revisao.ts";
import { conformidade, painelUso, periodoUso, semanasFechadas } from "@ciclo/core/uso-painel";
import type { AceitesPorVersao, LinhaUso } from "@ciclo/core/uso-painel";

/** Salt do pseudônimo. Produção (ou staging): só o secret, e nunca valor de dev; sem ele = null (o detalhado não grava). Local e teste: fixo. */
export function saltDe(env: Env, producao: boolean): string | null {
  const s = env.ANALYTICS_SALT?.trim();
  if (s && !(producao && valorDeDev(s))) return s;
  return producao ? null : "ciclo-uso-dev";
}
/** Cron (sem requisição): produção = ENVIRONMENT que não é de dev nem teste, fora do túnel. */
const producaoNoCron = (env: Env) => !["development", "local", "test"].includes(env.ENVIRONMENT ?? "") && env.DEV_TUNNEL !== "1";
/** Pseudônimo da conta no detalhado: HMAC-SHA-256 (64 hex). O id puro nunca é gravado. */
export const pseudonimoDe = (salt: string, uid: string) => hmacHex(salt, `uso:${uid}`);

/** Os pseudônimos possíveis da conta (o do salt atual e o fixo do local), para apagar tudo dela. */
export async function pseudonimosDaConta(env: Env, uid: string): Promise<string[]> {
  const salts = new Set([env.ANALYTICS_SALT?.trim(), "ciclo-uso-dev"].filter((s): s is string => !!s));
  return Promise.all([...salts].map((s) => pseudonimoDe(s, uid)));
}
/** Impressão do salt (HMAC dele mesmo; não revela o salt). */
const impressaoDoSalt = (salt: string) => hmacHex(salt, "ciclo-uso-salt-v1");
/** Troca do ANALYTICS_SALT: os pseudônimos velhos deixariam de ser apagáveis pelo revogar e pelo apagar conta. Se a impressão gravada
 *  não é a do salt em uso (ou não existe), TODO o detalhado é apagado e a impressão nova é gravada, no mesmo lote de quem chama. */
export async function trocaDeSaltStmts(env: Env, salt: string): Promise<D1PreparedStatement[]> {
  const fp = await impressaoDoSalt(salt);
  const atual = await env.DB.prepare("SELECT valor FROM uso_config WHERE chave = 'salt_detalhado'").first<{ valor: string }>();
  if (atual?.valor === fp) return [];
  return [
    env.DB.prepare("DELETE FROM uso_detalhado"),
    env.DB.prepare("INSERT INTO uso_config (chave, valor) VALUES ('salt_detalhado', ?1) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").bind(fp),
  ];
}

/** Marca da conta no dia: HMAC(HMAC(salt, "dia:" + data), conta). O sal do dia nunca é gravado. */
export const marcaDoDia = async (salt: string, dia: string, uid: string) => hmacHex(await hmacHex(salt, `dia:${dia}`), uid);
/** Dia já fechado pelo cron: lote que chega para ele é descartado (não reabre a contagem de pessoas). */
const NAO_FECHADO = "?1 > COALESCE((SELECT valor FROM uso_config WHERE chave = 'fechado_ate'), '')";
/** Marcas possíveis da conta (salt atual e o fixo do local) em TODOS os dias ainda não fechados pelo cron (acima de `fechado_ate`; se o
 *  cron parou, há mais de dois), para o apagar a conta. */
export async function marcasDaConta(env: Env, uid: string): Promise<{ dia: string; marca: string }[]> {
  const salts = [...new Set([env.ANALYTICS_SALT?.trim(), "ciclo-uso-dev"].filter((s): s is string => !!s))];
  const { results } = await env.DB.prepare(`SELECT DISTINCT dia FROM uso_marca_dia WHERE ${NAO_FECHADO.replace("?1", "dia")}`).all<{ dia: string }>();
  const dias = results.map((r) => r.dia);
  return Promise.all(salts.flatMap((s) => dias.map(async (dia) => ({ dia, marca: await marcaDoDia(s, dia, uid) }))));
}

/** DELETE do detalhado da conta (revogar o item ou apagar a conta). Entra no batch de quem chama. */
export async function apagarDetalhadoStmts(env: Env, uid: string): Promise<D1PreparedStatement[]> {
  return (await pseudonimosDaConta(env, uid)).map((p) => env.DB.prepare("DELETE FROM uso_detalhado WHERE pseudonimo = ?1").bind(p));
}

export function registerUso(on: (method: string, path: string, h: Handler) => void) {
  // O limite de 1 lote por minuto por conta é o balde "uso" do handleApi (não gasta a cota diária de escritas da pessoa).
  on("POST", "/api/uso", async (req, env, _p, u) => {
    const v = validarLoteUso(await readJson(req, USO_CORPO_MAX));
    if (!v.ok) throw new HttpError(400, v.erro, v.pii ? "uso_pii" : "uso_invalido");
    // #378 texto em rascunho: o lote é aceito e descartado
    if (!medicaoPublicada(env.textosLegais)) return json({ ok: true, gravado: false }, 202);
    // medição nunca disputa a cota grátis com o app: perto do limite do dia, o lote é aceito e descartado
    if ((await usoGlobal(env)).nivel !== "ok") return json({ ok: true, gravado: false }, 202);
    const agora = Date.now(), dia = diaDoUso(agora), g = agruparLote(v.eventos);
    const salt = saltDe(env, ehProducao(env, req));
    // sem salt em produção (ou lote só com telas de saúde): nada por pessoa é gravado
    if (!salt || !g.agregado.length) return json({ ok: true, gravado: false }, 202);
    // nível A: a marca do dia (não o id) evita contar a mesma pessoa duas vezes; o número de pessoas só existe depois do fechamento.
    // Dia já fechado (lote atrasado na virada): descartado dentro da própria escrita.
    const marca = await marcaDoDia(salt, dia, u.id);
    const stmts = g.agregado.map((l) => env.DB.prepare(`INSERT INTO uso_marca_dia (dia, evento, chave, marca, eventos) SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${NAO_FECHADO}
      ON CONFLICT(dia, evento, chave, marca) DO UPDATE SET eventos = eventos + excluded.eventos`).bind(dia, l.evento, l.chave, marca, l.contagem));
    let detalhado = false;
    if (g.detalhado.length && detalhadoLigado(await eventosDe(env, u.id), catalogoDe(env))) {
      {
        const p = await pseudonimoDe(salt, u.id);
        stmts.unshift(...await trocaDeSaltStmts(env, salt));
        // o aceite é conferido de novo DENTRO da escrita: uma revogação no meio não deixa linha para trás
        const aceito = `(SELECT acao FROM consent WHERE user_id = ?6 AND doc = 'medicao_detalhada' ORDER BY id DESC LIMIT 1) = 'aceito'`;
        for (const d of g.detalhado) stmts.push(env.DB.prepare(`INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos)
          SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${aceito}
          ON CONFLICT(pseudonimo, dia, tela) DO UPDATE SET contagem = contagem + excluded.contagem, segundos = min(86400, segundos + excluded.segundos)`)
          .bind(p, dia, d.tela, d.contagem, d.segundos, u.id));
        detalhado = true;
      }
    }
    await env.DB.batch(stmts);
    // cota global: o peso real do lote (linhas escritas), não 1 por lote
    await somarEscrita(env, agora, pesoDoLoteUso(stmts.length)).run();
    return json({ ok: true, gravado: true, detalhado }, 202);
  });

  // #379 Painel "Uso e conformidade" (só a conta de administração, com Face ID recente, como Pessoas). Só números da turma: o
  // agregado do nível A já fechado (telas e botões; nunca uso_marca_dia nem uso_detalhado), em semanas inteiras, e os aceites
  // como FOTO do fim da mesma semana fechada (contas criadas e eventos gravados antes do corte): ler ao vivo deixaria cruzar duas
  // leituras com as datas de Pessoas.
  // Nenhuma coluna de conta sai daqui; a regra do que aparece (piso de 5, "< 5", sem botões nem funil) é do core (uso-painel.ts).
  on("GET", "/api/admin/uso", async (req, env, _p, u) => {
    if (u.role !== "owner") throw new HttpError(403, "só a conta de administração");
    exigirFaceIdAdmin(u);
    const dias = periodoUso(new URL(req.url).searchParams.get("dias"));
    if (!dias) throw new HttpError(400, "período: 7 ou 30 dias");
    const hoje = diaDoUso(Date.now()), sem = semanasFechadas(hoje, dias);
    const foto = semanasFechadas(hoje, 7)[0]!.ate, corte = inicioDoDiaUso(foto) + 86_400_000;
    const [ag, ac, ct] = await env.DB.batch([
      env.DB.prepare(`SELECT dia, evento, chave, pessoas, eventos FROM uso_agregado
        WHERE dia >= ?1 AND dia <= ?2 AND evento IN ('tela_vista', 'acao', 'ia_conectada', 'semana_gerada', ?3) AND pessoas >= ?4`)
        .bind(sem.at(-1)!.de, sem[0]!.ate, EVENTO_ATIVOS, USO_MIN_GRUPO),
      // o último evento ATÉ O CORTE de cada (conta de treino que já existia, item) decide: aceito em qual versão
      env.DB.prepare(`SELECT c.doc AS doc, c.versao AS versao, COUNT(*) AS n FROM consent c JOIN user u ON u.id = c.user_id
        WHERE u.role = 'user' AND u.deleted_at IS NULL AND u.created_at < ?1 AND c.acao = 'aceito' AND c.aceito_em < ?1
          AND c.id = (SELECT MAX(z.id) FROM consent z WHERE z.user_id = c.user_id AND z.doc = c.doc AND z.aceito_em < ?1)
        GROUP BY c.doc, c.versao`).bind(corte),
      env.DB.prepare("SELECT COUNT(*) AS n FROM user WHERE role = 'user' AND deleted_at IS NULL AND created_at < ?1").bind(corte),
    ]);
    const contas = (ct!.results[0] as { n: number } | undefined)?.n ?? 0;
    return json({
      uso: painelUso(ag!.results as LinhaUso[], hoje, dias),
      conformidade: conformidade(ac!.results as AceitesPorVersao[], contas, catalogoDe(env), foto),
    });
  });
}

/** Cron de hora em hora: fecha os dias anteriores do agregado (marcas → pessoas e eventos, só grupo com 5 pessoas ou mais; os menores
 *  juntam numa linha "outros" do evento, que também só entra com 5 ou mais; as marcas somem no mesmo lote e o dia fica marcado como
 *  fechado, para lote atrasado não reabrir), confere a
 *  troca do salt, apaga o detalhado com mais de 90 dias e grava o número de pessoas ativas de hoje e de ontem (só o número,
 *  das contas de treino com o aceite vigente, pelo último acesso que já existe; quem não é guardado; só a partir do dia em que os
 *  textos foram publicados). O último acesso só anda para frente, então a
 *  contagem de um dia só cresce: fica o maior valor visto (quem voltou no dia seguinte já foi contado na hora anterior). */
export async function rodarUso(env: Env, now = Date.now()) {
  const aceite = aceitesVigentesSql(catalogoDe(env), "user.id", 7);
  const ativos = (dia: string) => {
    const ini = inicioDoDiaUso(dia);
    return env.DB.prepare(`INSERT INTO uso_agregado (dia, evento, chave, pessoas, eventos)
      SELECT ?1, ?2, 'total', COUNT(*), COUNT(*) FROM user WHERE role = 'user' AND last_seen_at >= ?3 AND last_seen_at < ?4 AND ${contaLiberada("user.id")} AND ${aceite.sql} >= ?6 HAVING COUNT(*) >= ?5
      ON CONFLICT(dia, evento, chave) DO UPDATE SET pessoas = max(pessoas, excluded.pessoas), eventos = max(eventos, excluded.eventos)`)
      .bind(dia, EVENTO_ATIVOS, ini, ini + 86_400_000, USO_MIN_GRUPO, aceite.exigidos, ...aceite.args);
  };
  const hoje = diaDoUso(now), salt = saltDe(env, producaoNoCron(env)), desde = medicaoDesde(env.textosLegais);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO uso_agregado (dia, evento, chave, pessoas, eventos)
      SELECT dia, evento, chave, COUNT(*), SUM(eventos) FROM uso_marca_dia WHERE dia < ?1 GROUP BY dia, evento, chave HAVING COUNT(*) >= ?2
      ON CONFLICT(dia, evento, chave) DO UPDATE SET pessoas = pessoas + excluded.pessoas, eventos = eventos + excluded.eventos`).bind(hoje, USO_MIN_GRUPO),
    env.DB.prepare(`INSERT INTO uso_agregado (dia, evento, chave, pessoas, eventos)
      SELECT m.dia, m.evento, 'outros', COUNT(DISTINCT m.marca), SUM(m.eventos) FROM uso_marca_dia m
      WHERE m.dia < ?1 AND (SELECT COUNT(*) FROM uso_marca_dia g WHERE g.dia = m.dia AND g.evento = m.evento AND g.chave = m.chave) < ?2
      GROUP BY m.dia, m.evento HAVING COUNT(DISTINCT m.marca) >= ?2
      ON CONFLICT(dia, evento, chave) DO UPDATE SET pessoas = pessoas + excluded.pessoas, eventos = eventos + excluded.eventos`).bind(hoje, USO_MIN_GRUPO),
    env.DB.prepare("DELETE FROM uso_marca_dia WHERE dia < ?1").bind(hoje),
    env.DB.prepare(`INSERT INTO uso_config (chave, valor) VALUES ('fechado_ate', ?1)
      ON CONFLICT(chave) DO UPDATE SET valor = max(valor, excluded.valor)`).bind(diaDoUso(now - 86_400_000)),
    ...(salt ? await trocaDeSaltStmts(env, salt) : []),
    env.DB.prepare("DELETE FROM uso_detalhado WHERE dia < ?1").bind(corteDetalhado(now)),
    // #378 pessoas ativas também é medição: só com os textos publicados, e nenhum dia de antes da publicação (#633)
    ...(desde ? [diaDoUso(now - 86_400_000), hoje].filter((d) => d >= desde).map(ativos) : []),
  ]);
}
