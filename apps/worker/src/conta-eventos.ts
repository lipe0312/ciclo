// #779 Registro de segurança da conta (conta_evento): grava em segundo plano, nunca lança e nunca segura a resposta. O que cabe numa
// linha (listas fechadas, tetos, guarda) está no core, eventos-conta.ts. No app, a pessoa lê só o dela; a administração não lê o de ninguém.
// Chame por último, depois das consultas da resposta: o D1 atende uma por vez, e o registro não pode ficar na frente delas.
import {
  EVENTOS_NA_TELA, JANELA_EVENTOS_MS, TETO_EVENTOS_IGUAIS, TETO_FALHAS_CONTA, TETO_FALHAS_SEM_CONTA, TETO_SOMA_IGUAIS, aparelhoDoEvento, diaDoEvento, eventosVencemEm,
} from "@ciclo/core";
import type { EventoConta, MeioEntrada, TipoEvento } from "@ciclo/core";
import type { Env } from "./env.ts";
import { logarErro } from "./erro-log.ts";

type Ctx = { waitUntil(p: Promise<unknown>): void };
const contextos = new WeakMap<Request, Ctx>();
/** O `ctx` da requisição, guardado na entrada do Worker: as rotas de /auth e /oauth não o recebem. */
export const guardarCtx = (req: Request, ctx?: Ctx) => { if (ctx) contextos.set(req, ctx); };

/** Com `ctx` (o Worker de verdade), a resposta não espera a gravação; sem ele (testes), espera. Falhou: só a classe do erro no log. */
async function semEsperar(req: Request, gravar: () => Promise<unknown>): Promise<void> {
  const p = (async () => { await gravar(); })().catch((e) => { logarErro("eventos", "conta-eventos", e); });
  const ctx = contextos.get(req);
  if (ctx) ctx.waitUntil(p); else await p;
}

/** `ua`: o aparelho que saiu, quando não é o que deu a ordem. `semAparelho`: quem chamou foi o servidor do conector. `por`: foi a
 *  administração (aí o aparelho nunca entra: seria o dela). */
export interface NovoEvento { tipo: TipoEvento; meio?: MeioEntrada; ua?: string | null; semAparelho?: boolean; por?: "administracao" }
// linha de soma do dia: uma por conta, tipo, resultado, meio, aparelho e autor (índice conta_evento_soma)
const SOMA = "ON CONFLICT(user_id, tipo, resultado, IFNULL(meio, ''), IFNULL(aparelho, ''), IFNULL(por, ''), dia) WHERE dia IS NOT NULL DO UPDATE SET vezes = vezes + 1 WHERE vezes <";

/** Uma linha por evento, até TETO_EVENTOS_IGUAIS do mesmo tipo e meio em 24 h; dali em diante soma na linha do dia, até TETO_SOMA_IGUAIS.
 *  O SELECT em `user` faz o registro atrasado de uma conta já apagada não gravar nada. */
export const registrarEvento = (req: Request, env: Env, uid: string, e: NovoEvento | NovoEvento[], now = Date.now()) =>
  semEsperar(req, async () => {
    for (const x of [e].flat()) {
      const aparelho = x.semAparelho || x.por ? null : aparelhoDoEvento(x.ua === undefined ? req.headers.get("User-Agent") : x.ua);
      const r = await env.DB.prepare(`INSERT INTO conta_evento (user_id, tipo, meio, resultado, aparelho, por, vezes, created_at)
        SELECT id, ?2, ?3, 'ok', ?4, ?5, 1, ?6 FROM user WHERE id = ?1
          AND (SELECT COUNT(*) FROM conta_evento WHERE user_id = ?1 AND created_at > ?7 AND tipo = ?2 AND meio IS ?3 AND resultado = 'ok' AND dia IS NULL) < ?8`)
        .bind(uid, x.tipo, x.meio ?? null, aparelho, x.por ?? null, now, now - JANELA_EVENTOS_MS, TETO_EVENTOS_IGUAIS).run();
      if (!r.meta.changes) await env.DB.prepare(`INSERT INTO conta_evento (user_id, tipo, meio, resultado, aparelho, por, vezes, created_at, dia)
        SELECT id, ?2, ?3, 'ok', ?4, ?5, 1, ?6, ?7 FROM user WHERE id = ?1 ${SOMA} ?8`)
        .bind(uid, x.tipo, x.meio ?? null, aparelho, x.por ?? null, now, diaDoEvento(now), TETO_SOMA_IGUAIS).run();
    }
  });

/** Entrada sem sucesso. Conta conhecida: soma na linha do dia dela. Desconhecida (`uid` null): soma na contagem do dia, sem pessoa.
 *  Os dois casos fazem uma escrita só, depois da resposta; no teto, nenhuma. */
export const registrarFalhaEntrada = (req: Request, env: Env, uid: string | null, meio: MeioEntrada, now = Date.now()) =>
  semEsperar(req, () => (uid
    ? env.DB.prepare(`INSERT INTO conta_evento (user_id, tipo, meio, resultado, vezes, created_at, dia) SELECT id, 'entrada', ?2, 'falha', 1, ?3, ?4 FROM user WHERE id = ?1
        ${SOMA} ?5`).bind(uid, meio, now, diaDoEvento(now), TETO_FALHAS_CONTA)
    : env.DB.prepare("INSERT INTO entrada_falha_dia (dia, vezes) VALUES (?1, 1) ON CONFLICT(dia) DO UPDATE SET vezes = vezes + 1 WHERE vezes < ?2").bind(diaDoEvento(now), TETO_FALHAS_SEM_CONTA)).run());

const contaDoErro = new WeakMap<object, string>();
/** Marca de quem era a entrada que falhou, sem mudar o erro (a resposta segue igual). */
export function erroDaConta<E>(e: E, uid: string): E {
  if (e && typeof e === "object") contaDoErro.set(e, uid);
  return e;
}
export const contaDaFalha = (e: object) => contaDoErro.get(e) ?? null;

/** Os eventos da própria conta para a tela. Entram primeiro o último de cada tipo (e meio, resultado e, nas entradas, aparelho), depois
 *  o penúltimo de cada, e assim por diante: encher de eventos iguais não tira a entrada, a passkey nem o reset da lista. Saem por data. */
export async function lerEventos(env: Env, uid: string): Promise<EventoConta[]> {
  return (await env.DB.prepare(`SELECT tipo, meio, resultado, aparelho, por, vezes, em FROM (
      SELECT * FROM (SELECT id, tipo, meio, resultado, aparelho, por, vezes, created_at AS em, ROW_NUMBER() OVER (
          PARTITION BY tipo, meio, resultado, CASE WHEN tipo = 'entrada' THEN aparelho END ORDER BY created_at DESC, id DESC) AS vez
        FROM conta_evento WHERE user_id = ?1) ORDER BY vez, em DESC, id DESC LIMIT ?2)
    ORDER BY em DESC, id DESC`).bind(uid, EVENTOS_NA_TELA).all<EventoConta>()).results;
}

/** Cron de hora em hora: passou da guarda, sai. A admin_log fica de fora: não tem prazo próprio (sai com a conta) e o app consulta linhas
 *  dela para decidir. */
export async function purgeEventos(env: Env, now = Date.now()) {
  const ate = eventosVencemEm(now);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM conta_evento WHERE created_at <= ?1").bind(ate),
    env.DB.prepare("DELETE FROM entrada_falha_dia WHERE dia < ?1").bind(diaDoEvento(ate)),
  ]);
}
