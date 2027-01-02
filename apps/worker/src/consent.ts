// #375 Aceites como prova: SQL do histórico `consent` (só inserção: aceitar e revogar são linhas novas; nada de UPDATE/DELETE
// aqui — só o apagar conta, em db.ts, remove linhas). Sempre com bind e `user_id` da sessão. A regra (itens, pendentes, validação)
// é do core (consentimento.ts). Nada de dado pessoal em log: o IP só entra como HMAC (chaveIp) e nunca sai no export nem na API.
import { CATALOGO, ITENS_CONSENT, TEXTOS_LEGAIS, consequenciaDeRevogar, estadoConsent, hashDoItem, itensDeReaceite, itensPendentes, resumoDoQueMudou, rotuloDaCaixa, versaoDoTextoAtual } from "@ciclo/core/consentimento";
import type { Catalogo, ControleAceite, EventoAceite, ItemConsent, EstadoItem } from "@ciclo/core/consentimento";
import { fraseAceita, hashDoAceite, versaoDoTexto } from "@ciclo/core/frases-aceitas";
import type { Env } from "./env.ts";

/** Catálogo vigente. Só os testes trocam (`env.catalogoConsent`): em produção é sempre o do core. */
export const catalogoDe = (env: Env): Catalogo => env.catalogoConsent ?? CATALOGO;

/** O último evento de um item (`conds` sobre `c`) é um aceite. */
const aceitosSql = (uidSql: string, conds: string) =>
  `(SELECT COUNT(*) FROM consent c WHERE c.user_id = ${uidSql} AND c.acao = 'aceito' AND c.id = (SELECT MAX(z.id) FROM consent z WHERE z.user_id = c.user_id AND z.doc = c.doc) AND (${conds}))`;
/** #642 O envio ao Google está aceito nesta versão? `v` = número do `?` da versão. */
export const googleAceitoSql = (uidSql: string, v: number) => `${aceitosSql(uidSql, `c.doc = 'transferencia_google' AND c.versao = ?${v}`)} = 1`;
const temGoogleSql = (uidSql: string) => `EXISTS (SELECT 1 FROM user_google vg WHERE vg.user_id = ${uidSql})`;

/** Parte da consulta de sessão/MCP: quantos itens de re-aceite estão aceitos AGORA (último evento = aceito, na versão vigente).
 *  `de` = número do primeiro `?` livre. Bloqueado = contagem < `exigidos`. #642 o do Google, em vigor, conta como cumprido para quem não
 *  tem o Google conectado. */
export function aceitesVigentesSql(cat: Catalogo, uidSql: string, de: number): { sql: string; args: string[]; exigidos: number } {
  const itens = itensDeReaceite(cat);
  const args: string[] = [], conds = itens.map((i, k) => { args.push(i, cat[i].versao); return `(c.doc = ?${de + 2 * k} AND c.versao = ?${de + 2 * k + 1})`; });
  const sql = itens.length ? aceitosSql(uidSql, conds.join(" OR ")) : "0";
  if (!cat.transferencia_google.vigente) return { sql, args, exigidos: itens.length };
  args.push(cat.transferencia_google.versao);
  return { sql: `(${sql} + (CASE WHEN NOT ${temGoogleSql(uidSql)} OR ${googleAceitoSql(uidSql, de + args.length - 1)} THEN 1 ELSE 0 END))`, args, exigidos: itens.length + 1 };
}

/** MCP: o aceite vigente da conta (mesma regra da sessão do app). */
export async function aceitePendenteDe(env: Env, uid: string): Promise<boolean> {
  const a = aceitesVigentesSql(catalogoDe(env), "?1", 2);
  if (!a.exigidos) return false;
  const r = await env.DB.prepare(`SELECT ${a.sql} AS n`).bind(uid, ...a.args).first<{ n: number }>();
  return (r?.n ?? 0) < a.exigidos;
}

/** Histórico da conta em ordem de gravação (o último evento de cada item é o estado). */
export async function eventosDe(env: Env, uid: string): Promise<EventoAceite[]> {
  const { results } = await env.DB.prepare("SELECT doc AS item, acao, versao, aceito_em AS em, hash FROM consent WHERE user_id = ?1 ORDER BY id").bind(uid).all<EventoAceite>();
  return results;
}

const AGORA_UTC = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

const aceitoDe = (eventos: EventoAceite[], i: ItemConsent, e: EstadoItem, cat: Catalogo) => (e.estado === "aceito" && e.versao
  ? { fraseAceita: fraseAceita(i, e.versao, hashDoAceite(eventos, i), cat), versaoDoTexto: versaoDoTexto(i, e.versao, cat) }
  : { fraseAceita: null, versaoDoTexto: cat[i].doc ? versaoDoTextoAtual(i, cat) : null });

/** GET /api/account/consents: estado, versão e data de cada item, os pendentes e o "o que mudou" dos pendentes. Sem IP, sem hash do IP. */
export async function estadoDosConsentimentos(env: Env, uid: string) {
  const cat = catalogoDe(env), eventos = await eventosDe(env, uid);
  const tem = await env.DB.prepare(`SELECT ${temGoogleSql("?1")} AS g, EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1) AS p`).bind(uid).first<{ g: number; p: number }>(); // #642
  const google = !!tem?.g;
  const est = estadoConsent(eventos, cat), pend = itensPendentes(eventos, cat, { google });
  return {
    itens: ITENS_CONSENT.map((i) => ({
      item: i, rotulo: cat[i].rotulo, doc: cat[i].doc, vigente: cat[i].vigente, obrigatorio: cat[i].obrigatorio, revogavel: cat[i].revogavel,
      efeitoRevogar: cat[i].efeitoRevogar,
      // o que acontece ao revogar (efeito, prazo de eliminação e como apagar a conta), mostrado ANTES de a pessoa decidir
      ...(cat[i].revogavel ? { consequencia: consequenciaDeRevogar(i, cat) } : {}),
      ...(cat[i].aoLigar ? { aoLigar: cat[i].aoLigar } : {}),
      versaoVigente: cat[i].versao, hashVigente: hashDoItem(i, cat),
      // #376 o texto EXATO da caixa na versão vigente (o que o selo cobre): o re-aceite mostra este, não o do pacote do app
      caixa: rotuloDaCaixa(i, cat), ...(cat[i].pedido ? { vai: cat[i].pedido.vai } : {}), // #642 "O que vai", que o selo também cobre
      // #633 a frase marcada (só se o hash do registro for o dela) e a versão do texto que aquele aceite mostrava (sem aceite: a da caixa de agora)
      ...aceitoDe(eventos, i, est[i], cat),
      estado: est[i].estado, versaoAceita: est[i].versao, aceitoEm: AGORA_UTC(est[i].aceitoEm), revogadoEm: AGORA_UTC(est[i].revogadoEm),
      pendente: pend.includes(i), mudou: pend.includes(i) ? resumoDoQueMudou(i, cat) : [],
      ...(cat[i].operadores ? { operadores: cat[i].operadores } : {}),
    })),
    pendentes: pend, aceitePendente: pend.length > 0,
    soGoogle: google && !tem?.p, // #642 desconectar e apagar a conta pedem passkey: a tela oferece criar uma antes
  };
}

/** Versão e hash do texto que o aceite mostra agora (o hash só existe para texto publicado). */
export const provaDoItem = (cat: Catalogo, item: ItemConsent) => ({ versao: cat[item].versao, hash: hashDoItem(item, cat) });

/** INSERT dos aceites de `itens` (só inserção). Idempotente: não repete se o último evento do item já é o aceite desta versão.
 *  `cond`/`condArgs`: condição SQL do batch do cadastro (os `?n` dela são renumerados). Grava também a versão do texto publicado em
 *  `texto_legal` (INSERT OR IGNORE; sem dado pessoal). `novo`: grava um ato a mais, mesmo já aceito nesta versão (#642 conectar de novo). */
export function aceiteStmts(env: Env, ipHash: string | null, uid: string, now: number, itens: readonly ItemConsent[], controle: ControleAceite, cond = "1", condArgs: unknown[] = [], novo = false) {
  const cat = catalogoDe(env);
  const stmts: D1PreparedStatement[] = [];
  for (const item of itens) {
    const { versao, hash } = provaDoItem(cat, item);
    const vt = versaoDoTextoAtual(item, cat); // #633 o texto tem versão própria (a caixa dos Termos tem número à parte)
    const t = hash ? TEXTOS_LEGAIS.find((x) => x.doc === cat[item].doc && x.versao === vt && x.publicadoEm != null) : undefined;
    if (t) stmts.push(env.DB.prepare("INSERT OR IGNORE INTO texto_legal (doc, versao, sha256, publicado_em) VALUES (?1, ?2, ?3, ?4)").bind(t.doc, t.versao, t.sha256, t.publicadoEm!));
    stmts.push(env.DB.prepare(
      `INSERT INTO consent (user_id, doc, versao, aceito_em, ip_hash, hash, acao, controle)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'aceito', ?7
       WHERE ${cond.replace(/\?(\d+)/g, (_m, n) => `?${Number(n) + 7}`)}
         ${novo ? "" : `AND NOT EXISTS (SELECT 1 FROM consent c WHERE c.user_id = ?1 AND c.doc = ?2 AND c.acao = 'aceito' AND c.versao = ?3
                         AND c.id = (SELECT MAX(z.id) FROM consent z WHERE z.user_id = ?1 AND z.doc = ?2))`}`)
      .bind(uid, item, versao, now, ipHash, hash, controle, ...condArgs));
  }
  return stmts;
}

/** INSERT da revogação (linha nova 'revogado', com a versão e o hash do aceite que ela revoga). Só insere se o último evento do item é um aceite.
 *  `cond`/`condArgs`: condição SQL do lote (os `?n` dela são renumerados). */
export function revogarStmts(env: Env, ipHash: string | null, uid: string, now: number, itens: readonly ItemConsent[], controle: ControleAceite, cond = "1", condArgs: unknown[] = []) {
  return itens.map((item) => env.DB.prepare(
    `INSERT INTO consent (user_id, doc, versao, aceito_em, ip_hash, hash, acao, controle)
     SELECT ?1, ?2, c.versao, ?3, ?4, c.hash, 'revogado', ?5 FROM consent c
     WHERE c.user_id = ?1 AND c.doc = ?2 AND c.acao = 'aceito' AND c.id = (SELECT MAX(z.id) FROM consent z WHERE z.user_id = ?1 AND z.doc = ?2) AND ${cond.replace(/\?(\d+)/g, (_m, n) => `?${Number(n) + 5}`)}`)
    .bind(uid, item, now, ipHash, controle, ...condArgs));
}
