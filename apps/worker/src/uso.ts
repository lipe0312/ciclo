// #377 Medição de uso no servidor (L-07): POST /api/uso, o apagar do detalhado ao revogar ou apagar a conta, e o cron.
// A regra (allowlist, normalização de rota, canário de PII, agrupamento, quando o detalhado liga) é do core (uso.ts).
// Nível A: contagem por (dia, evento, chave) SEM identidade: quem mandou é descartado antes de gravar.
// Nível B: só com o item `medicao_detalhada` em vigor e aceito; a conta vira HMAC(ANALYTICS_SALT, conta), que fica só aqui.
// Sem salt em produção (ou com valor de dev), o detalhado não grava nada (falha fechada); o agregado segue.
// SQL só com bind; nada de dado pessoal em log; nenhum cookie novo; nenhum serviço de terceiro.
import { EVENTO_ATIVOS, USO_CORPO_MAX, agruparLote, corteDetalhado, detalhadoLigado, diaDoUso, inicioDoDiaUso, validarLoteUso } from "@ciclo/core/uso";
import type { Env } from "./env.ts";
import type { Handler } from "./comida.ts";
import { HttpError, json, readJson } from "./http.ts";
import { catalogoDe, eventosDe } from "./consent.ts";
import { ehProducao, hmacHex, usoGlobal } from "./limites.ts";
import { valorDeDev } from "./ambiente.ts";

/** Salt do pseudônimo. Produção (ou staging): só o secret, e nunca valor de dev; sem ele = null (o detalhado não grava). Local e teste: fixo. */
export function saltDe(env: Env, producao: boolean): string | null {
  const s = env.ANALYTICS_SALT?.trim();
  if (s && !(producao && valorDeDev(s))) return s;
  return producao ? null : "ciclo-uso-dev";
}
/** Pseudônimo da conta no detalhado: HMAC-SHA-256 (64 hex). O id puro nunca é gravado. */
export const pseudonimoDe = (salt: string, uid: string) => hmacHex(salt, `uso:${uid}`);

/** Os pseudônimos possíveis da conta (o do salt atual e o fixo do local), para apagar tudo dela. */
export async function pseudonimosDaConta(env: Env, uid: string): Promise<string[]> {
  const salts = new Set([env.ANALYTICS_SALT?.trim(), "ciclo-uso-dev"].filter((s): s is string => !!s));
  return Promise.all([...salts].map((s) => pseudonimoDe(s, uid)));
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
    const stmts = g.agregado.map((l) => env.DB.prepare(`INSERT INTO uso_agregado (dia, evento, chave, contagem) VALUES (?1, ?2, ?3, ?4)
      ON CONFLICT(dia, evento, chave) DO UPDATE SET contagem = contagem + excluded.contagem`).bind(dia, l.evento, l.chave, l.contagem));
    let detalhado = false;
    if (g.detalhado.length && detalhadoLigado(await eventosDe(env, u.id), catalogoDe(env))) {
      const salt = saltDe(env, ehProducao(env, req));
      if (salt) {
        const p = await pseudonimoDe(salt, u.id);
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
    return json({ ok: true, gravado: true, detalhado }, 202);
  });
}

/** Cron de hora em hora: apaga o detalhado com mais de 90 dias e grava o número de pessoas ativas de hoje e de ontem (só o número,
 *  das contas de treino, pelo último acesso que já existe; quem não é guardado). O último acesso só anda para frente, então a
 *  contagem de um dia só cresce: fica o maior valor visto (quem voltou no dia seguinte já foi contado na hora anterior). */
export async function rodarUso(env: Env, now = Date.now()) {
  const ativos = (dia: string) => {
    const ini = inicioDoDiaUso(dia);
    return env.DB.prepare(`INSERT INTO uso_agregado (dia, evento, chave, contagem)
      SELECT ?1, ?2, 'total', COUNT(*) FROM user WHERE role = 'user' AND last_seen_at >= ?3 AND last_seen_at < ?4
      ON CONFLICT(dia, evento, chave) DO UPDATE SET contagem = max(contagem, excluded.contagem)`).bind(dia, EVENTO_ATIVOS, ini, ini + 86_400_000);
  };
  await env.DB.batch([
    env.DB.prepare("DELETE FROM uso_detalhado WHERE dia < ?1").bind(corteDetalhado(now)),
    ativos(diaDoUso(now - 86_400_000)), ativos(diaDoUso(now)),
  ]);
}
