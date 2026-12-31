// #616 Direitos do titular (LGPD, art. 18): pedir, confirmar, desfazer e consultar o pedido que apaga (docs/18 §4).
// As regras estão em packages/core/src/titular.ts; quem apaga é titular-executor.ts (#618) e quem bloqueia a conta é conta-carencia.ts (#617).
// Todo SQL leva o user_id da sessão (a exceção é a consulta pública pelo código, §4.4) e todo UPDATE exige o estado anterior.
import {
  CATEGORIAS, ESTADOS_ATIVOS, PRAZO_CONFIRMAR_MS, RESERVA_MS, TIPOS_PEDIDO, confirmacaoExpirada, estadoAoConfirmar, executarEm,
  googleDesfaz, hojeCadastro, palavraConfere, podeConfirmarApagar, podeDesfazer, podeTransitar, registroVencido, soDia,
  type AssuntoCanal, type Categoria, type EstadoPedido, type TipoPedido,
} from "@ciclo/core";
import { AUTH_LIMIT, CLEAR_SESSION, exigirFaceIdDoPapel, exigirMesmaConta, hex, rnd } from "./auth-conta.ts";
import { carenciaDe, erroCarencia } from "./conta-carencia.ts";
import { registrarEvento } from "./conta-eventos.ts";
import { contaLiberada, erroRevisao } from "./conta-revisao.ts";
import { diaSql, donaComOutras } from "./db.ts";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json, oneOf, readJson } from "./http.ts";
import { chaveIp, contarJanela } from "./limites.ts";
import { anotarNoDiario, expirarVencidos, modoExecutor, tentarPedido } from "./titular-executor.ts";

type Handler = (req: Request, env: Env, params: Record<string, string>, u: AuthUser) => Promise<Response>;
interface Linha {
  id: string; codigo: string | null; tipo: TipoPedido; categoria: Categoria | null; estado: EstadoPedido; criado_em: number; expira_em: number;
  confirmado_em: number | null; executar_em: number | null; encerrado_em: number | null; contagens: string | null;
  origem: "app" | "canal"; recebido_em: number | null; respondido_em: number | null; // #621
}
const COLUNAS = "id, codigo, tipo, categoria, estado, criado_em, expira_em, confirmado_em, executar_em, encerrado_em, contagens, origem, recebido_em, respondido_em";
const ATIVOS = ESTADOS_ATIVOS.map((e) => `'${e}'`).join(", "); // constantes do core, nunca do usuário
const MARCA_DESFEITO_MS = 60_000;
// #618 categoria que `falhou` não prende um pedido novo: é a saída para o que não dá para apagar de novo sem data
const ATIVOS_CATEGORIA = ESTADOS_ATIVOS.filter((e) => e !== "falhou").map((e) => `'${e}'`).join(", ");

/** O estado como está agora: quem passou dos 10 min sem confirmar já é `expirado`, mesmo antes de a linha ser marcada. */
const estadoAgora = (p: Linha, now: number): EstadoPedido =>
  p.estado === "aguardando_confirmacao" && confirmacaoExpirada(p.expira_em, now) ? "expirado" : p.estado;
/** #621 Chegou pelo contato e a pessoa ainda não foi respondida: não há data para prometer. */
const semData = (p: Linha) => p.origem === "canal" && p.estado === "em_carencia" && p.respondido_em == null;
const saida = (p: Linha, now: number) => ({
  id: p.id, tipo: p.tipo, categoria: p.categoria, estado: estadoAgora(p, now), codigo: p.codigo, criadoEm: p.criado_em, expiraEm: p.expira_em,
  confirmadoEm: p.confirmado_em, ...(semData(p) ? { executarEm: null, semData: true } : { executarEm: p.executar_em }), encerradoEm: p.encerrado_em, contagens: p.contagens ? JSON.parse(p.contagens) as Record<string, number> : null,
  origem: p.origem, recebidoEm: p.recebido_em, // #621 `canal` = chegou pelo contato, em nome da pessoa
});

/** Corpo sempre objeto JSON: `null`, lista ou valor solto = 400. */
export async function corpo(req: Request): Promise<Record<string, unknown>> {
  const b = await readJson<unknown>(req, 1024);
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "corpo inválido", undefined, undefined, false);
  return b as Record<string, unknown>;
}

const naoAchado = () => new HttpError(404, "pedido não encontrado");
const ler = (env: Env, uid: string, id: string) => env.DB.prepare(`SELECT ${COLUNAS} FROM pedido_titular WHERE id = ?1 AND user_id = ?2`).bind(id, uid).first<Linha>();
/** #54 A dona não sai enquanto houver outras contas. */
async function recusarDonaComContas(env: Env, uid: string) {
  if (await env.DB.prepare(`SELECT 1 AS x FROM user WHERE id = ?1 AND ${donaComOutras("?1")}`).bind(uid).first())
    throw new HttpError(409, "apague ou passe as outras contas antes: a dona não sai enquanto houver outras pessoas", "dona_com_contas");
}

/** Cria o pedido sem mudar nada da conta. Já havendo um ativo igual (de conta: no máximo 1 por pessoa), devolve o existente. */
async function pedir(env: Env, uid: string, tipo: TipoPedido, categoria: Categoria | null, now: number) {
  if (tipo === "eliminar_conta") await recusarDonaComContas(env, uid);
  await expirarVencidos(env, uid, now);
  const ativos = tipo === "eliminar_conta" ? ATIVOS : ATIVOS_CATEGORIA;
  // o ativo pode deixar de ser ativo entre o INSERT e o SELECT (desfazer ou conta apagada em outra aba): aí cria de novo
  for (let vez = 0; vez < 3; vez++) {
    const r = await env.DB.prepare(`INSERT INTO pedido_titular (id, user_id, tipo, categoria, estado, criado_em, expira_em)
      SELECT ?1, ?2, ?3, ?4, 'aguardando_confirmacao', ?5, ?6
      WHERE NOT EXISTS (SELECT 1 FROM pedido_titular WHERE user_id = ?2 AND tipo = ?3 AND categoria IS ?4 AND estado IN (${ativos}))`)
      .bind(hex(rnd(16)), uid, tipo, categoria, now, now + PRAZO_CONFIRMAR_MS).run();
    const p = await env.DB.prepare(`SELECT ${COLUNAS} FROM pedido_titular WHERE user_id = ?1 AND tipo = ?2 AND categoria IS ?3 AND estado IN (${ativos})`)
      .bind(uid, tipo, categoria).first<Linha>();
    if (p) return { pedido: p, novo: r.meta.changes > 0 };
  }
  throw new HttpError(409, "o pedido mudou agora há pouco: tente de novo", "tente_de_novo");
}

/** #621 O contato não apaga categoria (é na hora e sem volta): ele devolve o acesso, e a pessoa apaga aqui. */
const CATEGORIA_NO_APP = "O contato em Privacidade só devolve o acesso: a categoria você apaga no app";
/** §4.3 Apagar pede a passkey dos últimos 60 s, para todos. Google e código de recuperação não confirmam. */
async function exigirPasskeyParaApagar(env: Env, u: AuthUser, now: number, tipo: () => Promise<TipoPedido>) {
  exigirMesmaConta(u.contaEsperada, u.id);
  if (u.via === "dev" || (u.via === "sessao" && podeConfirmarApagar(u, now))) return; // dev: só localhost com DEV_NO_AUTH (não há passkey)
  if (await env.DB.prepare("SELECT 1 AS x FROM passkeys WHERE user_id = ?1 LIMIT 1").bind(u.id).first())
    throw new HttpError(403, "confirme com o Face ID (passkey) para continuar", "reauth");
  throw new HttpError(403, (await tipo()) === "eliminar_conta"
    ? "para apagar é preciso uma passkey: cadastre em Conta → Segurança ou peça pelo contato que está em Privacidade"
    : `para apagar é preciso uma passkey: cadastre em Conta → Segurança. ${CATEGORIA_NO_APP}`, "sem_passkey");
}

/** Confirma (quem chama já conferiu Face ID e palavra): conta → carência de 7 dias e sai de todo aparelho; categoria → executando. */
async function confirmar(req: Request, env: Env, u: AuthUser, id: string, now: number): Promise<Response> {
  const p = await ler(env, u.id, id);
  if (!p) throw naoAchado();
  const destino = estadoAoConfirmar(p.tipo), atual = estadoAgora(p, now);
  if (atual === "expirado") {
    await expirarVencidos(env, u.id, now);
    throw new HttpError(410, "o tempo para confirmar acabou: peça de novo", "pedido_expirado");
  }
  if (u.emRevisao && p.tipo !== "eliminar_conta") throw erroRevisao(); // #565 em revisão, do titular só a eliminação da conta
  const jaConfirmado = () => new HttpError(409, "este pedido já foi confirmado", "pedido_ja_confirmado");
  if (!podeTransitar(atual, destino, p.tipo)) throw jaConfirmado();
  const conta = p.tipo === "eliminar_conta";
  // §4.3 passkey nova vinda do Google não confirma eliminação por 24 h: nem de conta nem de categoria (que não tem volta)
  if (u.via !== "dev" && u.apagarApos != null && u.apagarApos > now) {
    const [dia, hora] = [hojeCadastro(u.apagarApos).slice(5).split("-").reverse().join("/"), new Date(u.apagarApos - 3 * 3600e3).toISOString().slice(11, 16)];
    throw new HttpError(403, `esta passkey é nova (veio do Google): poderá apagar ${conta ? "a conta" : "dados"} a partir de ${dia} às ${hora}. ${conta ? "Antes disso, use uma passkey antiga ou peça pelo contato que está em Privacidade" : `Antes, use uma passkey antiga. ${CATEGORIA_NO_APP}`}`, "passkey_nova");
  }
  // #618 executor desligado: recusa em vez de aceitar o que não vai acontecer. A categoria também na restauração do banco (apagaria
  // depois o que ainda vai ser registrado); a conta, não: é passageira, o pedido fica e só vence em 7 dias (§6.2)
  const modo = modoExecutor(env);
  if (modo === "desligado" || (!conta && modo !== "ligado"))
    throw new HttpError(503, conta ? "não dá para apagar agora: nada foi apagado e a conta segue como está. Tente mais tarde ou peça pelo contato que está em Privacidade"
      : "não dá para apagar agora: nada foi apagado. Tente mais tarde, aqui mesmo: o contato que está em Privacidade não apaga categoria", "exclusao_indisponivel", undefined, true); // a tela mostra a frase
  const novo: Linha = { ...p, estado: destino, codigo: conta ? hex(rnd(16)) : null, confirmado_em: now, executar_em: conta ? executarEm(now) : now };
  const res = await env.DB.batch([
    env.DB.prepare(`UPDATE pedido_titular SET estado = ?3, codigo = ?4, confirmado_em = ?5, executar_em = ?6
      WHERE id = ?1 AND user_id = ?2 AND estado = 'aguardando_confirmacao' AND expira_em > ?5
        AND CASE WHEN tipo = 'eliminar_conta' THEN NOT ${donaComOutras("?2")} ELSE ${contaLiberada("?2")} END`)
      .bind(id, u.id, destino, novo.codigo, now, novo.executar_em),
    // só quem ganhou a transição derruba as sessões: o código é desta chamada
    ...(conta ? [env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM pedido_titular WHERE id = ?2 AND user_id = ?1 AND codigo = ?3)")
      .bind(u.id, id, novo.codigo)] : []),
  ]);
  if (!res[0]!.meta.changes) {
    const ate = conta ? null : await carenciaDe(env, u.id); // #617 a conta foi marcada para sair em outra aba
    if (ate) throw erroCarencia(ate);
    if (conta) await recusarDonaComContas(env, u.id);
    throw jaConfirmado();
  }
  // #618 categoria não tem carência: apaga já (se falhar no meio, o cron retoma)
  if (!conta && await tentarPedido(env, id, now, true)) return json({ ok: true, pedido: saida((await ler(env, u.id, id)) ?? novo, now) });
  if (conta) await registrarEvento(req, env, u.id, { tipo: "exclusao_pedida" }, now);
  return json({ ok: true, pedido: saida(novo, now) }, 200, conta && u.via === "sessao" ? { "Set-Cookie": CLEAR_SESSION } : {});
}

/** #621 A própria pessoa desfez: vai no lote, logo depois da escrita que desfaz (`changes()`). Só a ação, o assunto, a conta e a data. */
export const registroDesfeito = (env: Env, uid: string, now: number, assunto: AssuntoCanal) => env.DB.prepare(`INSERT INTO admin_log (user_id, acao, alvo, created_at, pedido)
  SELECT o.id, 'canal_desfeito', ?1, ?2, ?3 FROM user o WHERE o.role = 'owner' AND changes() > 0 LIMIT 1`).bind(uid, now, assunto);
/** #620 O que ainda para a conta depois de desfazer ou liberar: sem isto a tela diria "o uso volta" quando não volta. */
export async function restaParada(env: Env, uid: string): Promise<"revisao" | "bloqueio" | "exclusao" | null> {
  const c = await carenciaDe(env, uid);
  if (c && c.estado !== "bloqueada") return "exclusao";
  if ((await env.DB.prepare("SELECT em_revisao AS r FROM user WHERE id = ?1").bind(uid).first<{ r: number }>())?.r) return "revisao";
  return c ? "bloqueio" : null;
}

/** Desfazer na carência: perde a corrida para o executor = 409. O registro sai da pessoa e fica só com o dia (§4.4). `u` = a conta do
 *  pedido (a da sessão; ou, #621, a que a administração atende, com a linha do registro em `registro`). `lido` = o pedido, se quem chama já leu. */
export async function desfazer(env: Env, u: { id: string }, id: string, now: number, registro?: D1PreparedStatement, lido?: Linha | null): Promise<Response> {
  const marca = `titular:${id}`, feito = async (p: Linha) => json({ ok: true, pedido: saida(p, now), resta: await restaParada(env, u.id) });
  // toque repetido: o registro já não é de ninguém; a marca de 60 s desta pessoa prova que foi ela (mesmo padrão do giro, #237)
  const jaDesfeito = async () => {
    const p = await env.DB.prepare(`SELECT ${COLUNAS} FROM pedido_titular WHERE id = ?1 AND estado = 'cancelado'
      AND EXISTS (SELECT 1 FROM auth_challenge WHERE id = ?2 AND user_id = ?3 AND expires_at > ?4)`).bind(id, marca, u.id, now).first<Linha>();
    return p ? feito(p) : null;
  };
  const p = lido === undefined ? await ler(env, u.id, id) : lido;
  if (!p) {
    const r = await jaDesfeito();
    if (r) return r;
    throw naoAchado();
  }
  // §4.2 vale enquanto for `em_carencia`, mesmo com o prazo vencido: o UPDATE atômico decide a corrida com o executor
  const semVolta = () => new HttpError(409, "a exclusão já começou, sem volta", "sem_volta");
  // o estado LIDO decide antes do UPDATE: quem leu "aguardando" não cancela o pedido confirmado no meio
  const atual = estadoAgora(p, now);
  if (atual === "aguardando_confirmacao" || atual === "expirado") throw new HttpError(409, "não há o que desfazer neste pedido", "nada_a_desfazer");
  if (!podeTransitar(atual, "cancelado", p.tipo)) throw semVolta();
  const dia = (ms: number | null) => (ms == null ? null : soDia(ms));
  const novo: Linha = { ...p, estado: "cancelado", criado_em: soDia(p.criado_em), expira_em: soDia(p.expira_em),
    confirmado_em: dia(p.confirmado_em), executar_em: dia(p.executar_em), encerrado_em: soDia(now) };
  // §6.2 "desfeito" só sai com o diário externo gravado. A reserva curta segura o executor enquanto ele é escrito: sem ela, o
  // diário poderia dizer `cancelado` de uma exclusão que começou no meio
  const reserva = now + RESERVA_MS;
  const segurar = await env.DB.prepare("UPDATE pedido_titular SET reservado_ate = ?3, desfazendo = ?4 WHERE id = ?1 AND user_id = ?2 AND estado = 'em_carencia'")
    .bind(id, u.id, reserva, registro ? "administracao" : "pessoa").run();
  if (segurar.meta.changes) {
    try {
      await anotarNoDiario(env, novo, "cancelado", now);
    } catch (e) {
      console.error("titular_diario", e instanceof Error ? e.name : "erro");
      await env.DB.prepare("UPDATE pedido_titular SET reservado_ate = NULL WHERE id = ?1 AND user_id = ?2 AND estado = 'em_carencia' AND reservado_ate = ?3").bind(id, u.id, reserva).run();
      throw new HttpError(503, "não deu para desfazer agora: tente de novo em instantes", "tente_de_novo", undefined, true);
    }
  }
  const [r] = await env.DB.batch([
    env.DB.prepare(`UPDATE pedido_titular SET estado = 'cancelado', user_id = NULL, reservado_ate = NULL, desfazendo = NULL, criado_em = ?3, expira_em = ?4, confirmado_em = ?5,
      executar_em = ?6, encerrado_em = ?7 WHERE id = ?1 AND user_id = ?2 AND estado = 'em_carencia'`)
      .bind(id, u.id, novo.criado_em, novo.expira_em, novo.confirmado_em, novo.executar_em, novo.encerrado_em),
    // #621 a data que valia fica na conta até passar: abrir outro pedido pelo contato não a adianta. Os dois seguintes contam com o
    // `changes()` do desfeito; a marca do toque vem por último (ela também é gravada quando foi o cron que concluiu)
    env.DB.prepare("UPDATE user SET exclusao_nao_antes = MAX(COALESCE(exclusao_nao_antes, 0), ?2) WHERE id = ?1 AND changes() > 0").bind(u.id, p.executar_em ?? now),
    // #621 desfez o que chegou pelo contato: a administração vê (pode ter sido pedido falso) e o contato espera 30 dias
    ...(registro ? [registro] : p.origem === "canal" ? [registroDesfeito(env, u.id, now, "exclusao")] : []),
    env.DB.prepare(`INSERT OR REPLACE INTO auth_challenge (id, challenge, kind, user_id, data, expires_at)
      SELECT ?1, '', 'login', ?2, '{"mode":"desfeito"}', ?3 WHERE changes() > 0
        OR (?4 AND EXISTS (SELECT 1 FROM pedido_titular WHERE id = ?5 AND estado = 'cancelado'))`)
      // ?4: foi este toque que segurou o pedido e gravou o diário. Se o cron o aplicou antes desta escrita, o desfeito é dele
      .bind(marca, u.id, now + MARCA_DESFEITO_MS, segurar.meta.changes ? 1 : 0, id),
  ]);
  if (r!.meta.changes) return feito(novo);
  const repetido = await jaDesfeito();
  if (repetido) return repetido;
  throw semVolta();
}

/** A rota antiga (`DELETE /api/account`): pede e confirma a eliminação da conta, com as mesmas regras das rotas novas. */
export async function eliminarConta(req: Request, env: Env, u: AuthUser, now = Date.now()): Promise<Response> {
  await exigirPasskeyParaApagar(env, u, now, async () => "eliminar_conta");
  const { pedido } = await pedir(env, u.id, "eliminar_conta", null, now);
  return confirmar(req, env, u, pedido.id, now);
}

const temProvaParaDesfazer = (u: AuthUser, now: number) => u.via === "dev" || (u.via === "sessao" && podeDesfazer(u, now));
const temPasskey = async (env: Env, uid: string) => !!await env.DB.prepare("SELECT 1 AS x FROM passkeys WHERE user_id = ?1 LIMIT 1").bind(uid).first();
/** §4.2 Desfazer e #621 liberar antes: passkey recente ou sessão aberta por código de recuperação, também na administração. No que
 *  chegou pelo CONTATO, entrar de novo com o Google também desfaz (quem perdeu a passkey ficaria barrado); no que a pessoa confirmou no app, não. */
export async function exigirPodeDesfazer(env: Env, u: AuthUser, now: number, origem: "app" | "canal") {
  exigirMesmaConta(u.contaEsperada, u.id);
  if (temProvaParaDesfazer(u, now)) return;
  if (u.via === "sessao" && googleDesfaz(u, origem, now)) return;
  throw new HttpError(403, "confirme com o Face ID para continuar", "reauth");
}
/** #620 O que falta a ESTA sessão para desfazer: nada, a passkey (a conta tem uma), entrar de novo com o Google ou escrever para o
 *  contato. `comGoogle` = o Google também serve, além da passkey: só no que chegou pelo contato. */
async function desfazerCom(env: Env, u: AuthUser, now: number, origem: "app" | "canal"): Promise<{ desfazerCom: "agora" | "agora_google" | "passkey" | "google" | "canal"; comGoogle?: true }> {
  if (temProvaParaDesfazer(u, now)) return { desfazerCom: "agora" };
  if (u.via === "sessao" && googleDesfaz(u, origem, now)) return { desfazerCom: "agora_google" }; // por poucos minutos: depois disso é entrar de novo
  const google = origem === "canal" && !!await env.DB.prepare("SELECT 1 AS x FROM user_google WHERE user_id = ?1").bind(u.id).first();
  if (await temPasskey(env, u.id)) return { desfazerCom: "passkey", ...(google ? { comGoogle: true } : {}) };
  return { desfazerCom: google ? "google" : "canal" };
}

export function registerTitular(on: (method: string, path: string, h: Handler) => void) {
  on("GET", "/api/titular/pedidos", async (_req, env, _p, u) => {
    const { results } = await env.DB.prepare(`SELECT ${COLUNAS} FROM pedido_titular WHERE user_id = ?1 ORDER BY criado_em DESC LIMIT 50`).bind(u.id).all<Linha>();
    const now = Date.now();
    const bloqueada = u.carencia?.estado === "bloqueada", daVez = results.find((p) => p.tipo === "eliminar_conta" && p.estado === u.carencia?.estado);
    const parada = u.carencia ? { ...await desfazerCom(env, u, now, bloqueada ? "canal" : daVez?.origem ?? "app"), ...(bloqueada ? { bloqueadoAte: u.carencia.ate } : {}) } : {};
    return json({ pedidos: results.filter((p) => !u.emRevisao || p.tipo === "eliminar_conta").map((p) => saida(p, now)), ...parada });
  });

  on("POST", "/api/titular/pedidos", async (req, env, _p, u) => {
    const b = await corpo(req);
    if (u.role === "owner") exigirFaceIdDoPapel(u); // #288 na administração, toda escrita pede a passkey
    const tipo = oneOf(b.tipo, "tipo", TIPOS_PEDIDO);
    if (u.emRevisao && tipo !== "eliminar_conta") throw erroRevisao(); // #565
    const categoria = tipo === "eliminar_categoria" ? oneOf(b.categoria, "categoria", CATEGORIAS) : null;
    const now = Date.now(), r = await pedir(env, u.id, tipo, categoria, now);
    return json({ pedido: saida(r.pedido, now) }, r.novo ? 201 : 200);
  });

  on("POST", "/api/titular/pedidos/:id/confirmar", async (req, env, p, u) => {
    const b = await corpo(req);
    const now = Date.now();
    await exigirPasskeyParaApagar(env, u, now, async () => (await ler(env, u.id, p.id!))?.tipo ?? "eliminar_conta");
    if (!palavraConfere(b.palavra)) throw new HttpError(400, 'digite "apagar" para confirmar');
    return confirmar(req, env, u, p.id!, now);
  });

  on("POST", "/api/titular/pedidos/:id/desfazer", async (req, env, p, u) => {
    await corpo(req);
    const now = Date.now();
    // sem o pedido (já desfeito, ou de outra conta) nada muda: `desfazer` só reconhece o toque repetido desta pessoa ou responde 404
    const lido = await ler(env, u.id, p.id!);
    await exigirPodeDesfazer(env, u, now, lido?.origem ?? "canal");
    return desfazer(env, u, p.id!, now, undefined, lido);
  });
}

/** §4.4 Consulta pública pelo código (sem cookie): só o estado e o dia. Inexistente, vencido ou nunca confirmado respondem igual. */
export async function statusDoPedido(req: Request, env: Env, now = Date.now()): Promise<Response> {
  const espera = await contarJanela(env, "titular:" + (await chaveIp(env, req)), AUTH_LIMIT, now);
  if (espera) return json({ error: "muitas tentativas; tente de novo em instantes", code: "limite" }, 429, { "Retry-After": String(espera) });
  const b = await corpo(req);
  const codigo = typeof b.codigo === "string" ? b.codigo.toLowerCase().replace(/[\s-]/g, "") : "";
  const p = /^[0-9a-f]{32}$/.test(codigo)
    ? await env.DB.prepare("SELECT estado, confirmado_em, executar_em, encerrado_em FROM pedido_titular WHERE codigo = ?1").bind(codigo)
      .first<Pick<Linha, "estado" | "confirmado_em" | "executar_em" | "encerrado_em">>()
    : null;
  if (!p || (p.encerrado_em != null && registroVencido(p.encerrado_em, now))) return json({ estado: null, dia: null });
  const quando = p.encerrado_em ?? (p.estado === "em_carencia" ? p.confirmado_em : p.executar_em);
  return json({ estado: p.estado, dia: quando == null ? null : hojeCadastro(quando) });
}
