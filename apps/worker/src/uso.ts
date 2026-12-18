// #377 Medição de uso no servidor (L-07): POST /api/uso, o apagar do detalhado ao revogar ou apagar a conta, e o cron.
// A regra (allowlist, normalização de rota, canário de PII, agrupamento, quando o detalhado liga) é do core (uso.ts).
// Nível A: por (dia, evento, chave), pessoas distintas e eventos. No dia corrente, a marca = HMAC(sal aleatório do dia, conta) só
// serve para não contar a mesma pessoa duas vezes; o cron fecha o dia (vira só os números) e apaga marcas e sal juntos.
// Nível B: só com o item `medicao_detalhada` em vigor e aceito; a conta vira HMAC(ANALYTICS_SALT, conta), que fica só aqui.
// Sem salt em produção (ou com valor de dev), o detalhado não grava nada (falha fechada); o agregado segue.
// SQL só com bind; nada de dado pessoal em log; nenhum cookie novo; nenhum serviço de terceiro.
import { EVENTO_ATIVOS, USO_CORPO_MAX, agruparLote, corteDetalhado, detalhadoLigado, diaDoUso, inicioDoDiaUso, pesoDoLoteUso, validarLoteUso } from "@ciclo/core/uso";
import type { Env } from "./env.ts";
import type { Handler } from "./comida.ts";
import { HttpError, json, readJson } from "./http.ts";
import { catalogoDe, eventosDe } from "./consent.ts";
import { ehProducao, hmacHex, somarEscrita, usoGlobal } from "./limites.ts";
import { valorDeDev } from "./ambiente.ts";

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

/** Sal aleatório do dia (sorteado no primeiro lote; o cron apaga ao fechar o dia). */
async function salDoDia(env: Env, dia: string): Promise<string> {
  const novo = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT OR IGNORE INTO uso_sal_dia (dia, sal) VALUES (?1, ?2)").bind(dia, novo).run();
  return (await env.DB.prepare("SELECT sal FROM uso_sal_dia WHERE dia = ?1").bind(dia).first<{ sal: string }>())!.sal;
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
    // medição nunca disputa a cota grátis com o app: perto do limite do dia, o lote é aceito e descartado
    if ((await usoGlobal(env)).nivel !== "ok") return json({ ok: true, gravado: false }, 202);
    const agora = Date.now(), dia = diaDoUso(agora), g = agruparLote(v.eventos);
    // nível A: a marca do dia (não o id) evita contar a mesma pessoa duas vezes; o número de pessoas só existe depois do fechamento
    const marca = await hmacHex(await salDoDia(env, dia), u.id);
    const stmts = g.agregado.map((l) => env.DB.prepare(`INSERT INTO uso_marca_dia (dia, evento, chave, marca, eventos) VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT(dia, evento, chave, marca) DO UPDATE SET eventos = eventos + excluded.eventos`).bind(dia, l.evento, l.chave, marca, l.contagem));
    let detalhado = false;
    if (g.detalhado.length && detalhadoLigado(await eventosDe(env, u.id), catalogoDe(env))) {
      const salt = saltDe(env, ehProducao(env, req));
      if (salt) {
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
}

/** Cron de hora em hora: fecha os dias anteriores do agregado (marcas → pessoas e eventos; marcas e sal somem no mesmo lote), confere a
 *  troca do salt, apaga o detalhado com mais de 90 dias e grava o número de pessoas ativas de hoje e de ontem (só o número,
 *  das contas de treino, pelo último acesso que já existe; quem não é guardado). O último acesso só anda para frente, então a
 *  contagem de um dia só cresce: fica o maior valor visto (quem voltou no dia seguinte já foi contado na hora anterior). */
export async function rodarUso(env: Env, now = Date.now()) {
  const ativos = (dia: string) => {
    const ini = inicioDoDiaUso(dia);
    return env.DB.prepare(`INSERT INTO uso_agregado (dia, evento, chave, pessoas, eventos)
      SELECT ?1, ?2, 'total', COUNT(*), COUNT(*) FROM user WHERE role = 'user' AND last_seen_at >= ?3 AND last_seen_at < ?4
      ON CONFLICT(dia, evento, chave) DO UPDATE SET pessoas = max(pessoas, excluded.pessoas), eventos = max(eventos, excluded.eventos)`)
      .bind(dia, EVENTO_ATIVOS, ini, ini + 86_400_000);
  };
  const hoje = diaDoUso(now), salt = saltDe(env, producaoNoCron(env));
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO uso_agregado (dia, evento, chave, pessoas, eventos)
      SELECT dia, evento, chave, COUNT(*), SUM(eventos) FROM uso_marca_dia WHERE dia < ?1 GROUP BY dia, evento, chave
      ON CONFLICT(dia, evento, chave) DO UPDATE SET pessoas = pessoas + excluded.pessoas, eventos = eventos + excluded.eventos`).bind(hoje),
    env.DB.prepare("DELETE FROM uso_marca_dia WHERE dia < ?1").bind(hoje),
    env.DB.prepare("DELETE FROM uso_sal_dia WHERE dia < ?1").bind(hoje),
    ...(salt ? await trocaDeSaltStmts(env, salt) : []),
    env.DB.prepare("DELETE FROM uso_detalhado WHERE dia < ?1").bind(corteDetalhado(now)),
    ativos(diaDoUso(now - 86_400_000)), ativos(hoje),
  ]);
}
