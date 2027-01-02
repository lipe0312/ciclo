// API JSON do app (sessão própria, #54/#62). Rotas pequenas, um estado agregado por chamada (/api/state)
// para o celular fazer 1 requisição ao abrir. Toda rota recebe o usuário autenticado (u) e filtra por u.id.
import { CAMPO_DO_PERFIL, acaoDoPedido, categoriasAntes, ROTAS_ADMIN_POR_CODIGO, ROTAS_ADMIN_SEM_PASSKEY, TROCA_EMAIL_MS, lerPedidoDeCorrecao, motivoRotaRecusada, rotaPermitida, sessaoAdminPorPasskey } from "@ciclo/core";
import { SESSOES_PARA_SUBIR, historicoPorLocal, MIDIA_APARELHO_ATIVA, MIDIA_APARELHO_PAUSADA_MSG, MAX_MCP_TOKENS, MAX_SESSION_MS, estadoToken, tokensAtivos, CARDIO_BY_ID, COTA_MSG, EQUIPMENT_BY_ID, EXERCISE_BY_ID, ehIdPersonalizado, INTENSITIES, MAX_PLACES, MEDIA_MAX_BYTES, MUSCLE_IDS, MUSCULOS_DO_PLANO, PROMPTS, pumpValido, SEGUNDOS_MAX, SEGUNDOS_MIN, applyManualEdit, limparPares, checkCardio, erroSerie, classify, planDay, tipoConfere, validatePlace } from "@ciclo/core";
import type { DayPlan, ExercicioPersonalizado, Intensity, ManualEdit, Mode, MuscleId, SessaoLugar, SetLog, Tier } from "@ciclo/core";
import { FEITA_HEADER, horaDaEscrita, lerFeita } from "@ciclo/core/envio-unico";
import { campoPii } from "@ciclo/core/pii";
import { planoDaSessao } from "@ciclo/core/sessao-dia";
import type { AuthUser, Env } from "./env.ts";
import { GYM_ID, HttpError, date, id, int, isDate, json, lerBytesLimitado, num, oneOf, readJson, str, tamanhoDeclarado } from "./http.ts";
import { erroInterno, logarErro } from "./erro-log.ts";
import { imprimirArquivo, jaEnviado, lerEnvio, marcarEnvio } from "./envio-unico.ts";
import type { Envio } from "./envio-unico.ts";
import { apagadaNoMeio, comApagadas, cortesDaConta, semApagadas } from "./categoria-corte.ts";
import { responderNaCaixa } from "./cerebro.ts";
import { EMPTY_MSG, buildDayInput, cardioOut, closeStaleSessions, countGyms, exerciseHistory, historicoUltimas, porLocalDe, exportAccount, getGymRow, gymDays, rawProfile, gymView, hitRateLimit, listGyms, mediaPrefix, ORFAOS, parse, planProfileFingerprint, saveProfile, sessoesDeCarga, setGymWeekdays, summarizeSession, takeGeocodeSlot, trashGym, upsertPain, weekState } from "./db.ts";
import { buscarTerceiro, exigirEnvio, situacaoDosEnvios } from "./terceiros.ts";
import { pushEnabled, validEndpoint } from "./push.ts";
import { newMcpToken } from "./auth.ts";
import { registrarEvento } from "./conta-eventos.ts";
import { exigirCotaConta, exigirCotaGlobal, inserirMidiaReservada, lerReserva, somarBytesR2, somarEscritaDoUpload } from "./limites.ts";
import { dayAction, empurrar, getWeek, lerTreinoDoDia, regenerate } from "./semana.ts";
import { gerarTreinoDoDia, outroTreinoDoDia } from "./treino-gerado.ts";
import { cancelarSessao, removerExercicio, resumirSeTerminada } from "./treino-corrigir.ts";
import { validarPatchGerador } from "./gerador.ts";
import { registerComida } from "./comida.ts";
import { lerPersonalizado, listarPersonalizados, mapaPersonalizados, registerPersonalizados } from "./exercicio-personalizado.ts";
import { registerHome } from "./home.ts";
import { registerEvolucao } from "./evolucao.ts";
import { registerAparencia } from "./aparencia.ts";
import { registerMidiaCatalogo } from "./midia-catalogo.ts";
import { servirDoR2 } from "./midia-r2.ts";
import { registerUso } from "./uso.ts";
import { registerClaude } from "./mcp-chat.ts";
import { subirVersaoDepois, versaoDaConta } from "./versao.ts";
import { exigirFaceId, exigirFaceIdAdmin, exigirFaceIdDoPapel, exigirMesmaConta, perfilConta, registerConta, contaSeparada, ultimaTrocaEmail } from "./auth-conta.ts";
import { registerChaves, temChaveAtiva } from "./chaves.ts";
import { corpo, eliminarConta, registerTitular } from "./titular.ts";
import { registerTitularDados } from "./titular-dados.ts";
import { registerCanal } from "./titular-canal.ts";
import { registerConversas } from "./conversas.ts";
import { registerEspelhoSemanal } from "./espelho-semanal.ts";
import { contaPii, limpador, createExam, deleteExam, getDiary, openDiary, putCheckout, somarAguaCheckout, saveDaysSummary, saveRecap, setReminder, textoLivre } from "./diario.ts";
import { barrarPerfilDeMenor, revisaoAte } from "./conta-revisao.ts";

type Handler = (req: Request, env: Env, p: Record<string, string>, u: AuthUser, ctx?: ExecutionContext) => Promise<Response>;
const routes: { method: string; path: string; re: RegExp; h: Handler }[] = [];
const on = (method: string, path: string, h: Handler) =>
  routes.push({ method, path, re: new RegExp("^" + path.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), h });

const MODES = ["normal", "compensatorio", "expresso"] as const;
const TIERS = ["haiku", "sonnet", "opus"] as const;
const MEDIA_MIME: Record<string, "foto" | "video"> = { "image/jpeg": "foto", "image/png": "foto", "image/webp": "foto", "video/mp4": "video", "video/webm": "video", "video/quicktime": "video" };
const MAX_MEDIA = MEDIA_MAX_BYTES;

type TokenRow = { id: string; label: string; kind?: "manual" | "oauth"; createdAt: number; lastUsedAt: number | null; revokedAt: number | null };
// #62: + sobrenome, sexo, nascimento, altura e peso (Conta → Perfil, avatar e o perfil de treino vazio da conta nova)
const account = async (env: Env, u: AuthUser) => {
  const p = await perfilConta(env, u.id);
  return { id: u.id, email: u.email.endsWith("@passkey.invalid") ? null : u.email, name: u.name, sobrenome: p.sobrenome, sexo: p.sexo, nascimento: p.nascimento, alturaCm: p.alturaCm, pesoKg: p.pesoKg, ...(p.bloqueioFim ? { bloqueioFim: p.bloqueioFim } : {}), // #621 o bloqueio a pedido acabou e a pessoa ainda não foi avisada
   
    role: u.role, via: u.via ?? null, createdAt: u.createdAt, onboardingDoneAt: u.onboardingDoneAt };
};
const onboarding = (u: AuthUser) => (u.onboardingDoneAt ? "concluido" : "pendente");

/** #248/#249 Histórico do boot: `history` = a sessão mais recente de cada exercício (qualquer academia); `historyGym` = as últimas
 *  SESSOES_PARA_SUBIR de cada academia, só nos exercícios por academia (máquina e polia), para o app escolher pela academia do
 *  treino; `historyRecent` = as últimas SESSOES_PARA_SUBIR dos demais (halter, barra, peso do corpo: um histórico só). Cada
 *  sessão traz o RIR das séries e se foi em semana de deload, para a regra "topo seguido" do core. */
function historicoDoBoot(sessoes: Map<string, SessaoLugar[]>, personalizados: ExercicioPersonalizado[]) {
  const meus = Object.fromEntries(personalizados.map((p) => [p.id, p]));
  const history: Record<string, SetLog[]> = {}, historyGym: Record<string, SessaoLugar[]> = {}, historyRecent: Record<string, SessaoLugar[]> = {};
  for (const [ex, todas] of sessoes) {
    history[ex] = todas[0].sets;
    if (historicoPorLocal(ex, meus)) historyGym[ex] = todas; else historyRecent[ex] = todas.slice(0, SESSOES_PARA_SUBIR);
  }
  return { history, historyGym, historyRecent };
}

on("GET", "/api/version", async (_req, env, _p, u) => json({ version: await versaoDaConta(env, u.id) })); // #114 barato: uma linha por conta

on("GET", "/api/state", async (req, env, _p, u) => {
  const url = new URL(req.url);
  const today = date(url.searchParams.get("date"));
  const lidoEm = Date.now(); // #646 o app devolve esta hora com o perfil inteiro: diz de quando é a cópia
  const contaVersao = await versaoDaConta(env, u.id); // #114 lida ANTES dos dados: escrita no meio só gera uma recarga a mais, nunca perde mudança
  await closeStaleSessions(env, u.id);
  const [profile, gyms, week, dayPlan, hist, media, meas, personalizados] = await Promise.all([
    rawProfile(env, u.id), listGyms(env, u.id), weekState(env, u.id, today), // #71 sem DEFAULTS: o app não pode ver level/minutos do padrão como resposta
    lerTreinoDoDia(env, u.id, today, today), // #121 o treino de hoje sai da semana (fonte única): o mesmo do Hoje, da Semana e do MCP
    // últimas sessões de cada exercício (para a dupla progressão sugerir a carga). #248 por exercício E por academia: o app escolhe
    // pela academia do treino (máquina e polia); os demais ficam com as mais recentes de qualquer lugar. #249 as últimas N, não só a última
    sessoesDeCarga(env, u.id, null, today),
    env.DB.prepare("SELECT id, kind, exercise_id, equipment_id, gym_id, note FROM media WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200").bind(u.id).all(),
    env.DB.prepare("SELECT date, arm_cm AS braco, waist_cm AS cintura FROM measurement WHERE user_id = ?1 ORDER BY date DESC LIMIT 12").bind(u.id).all(),
    listarPersonalizados(env, u.id), // #107 exercícios personalizados da conta (selo, descrição e vídeo no treino)
  ]);
  const { history, historyGym, historyRecent } = historicoDoBoot(hist, personalizados);
  // Treino desatualizado: impressão do perfil na hora em que o treino foi gerado (o app compara com o perfil de hoje).
  const profileFp = dayPlan?.plan ? await planProfileFingerprint(env, u.id, dayPlan.createdAt) : null;
  return json({
    contaVersao, lidoEm, account: await account(env, u), onboarding: onboarding(u),
    profile: profile ?? {}, gyms, week, history, historyGym, historyRecent, media: media.results, measures: meas.results.reverse(), personalizados,
    features: { ai: !!env.AI, media: !!env.MEDIA },
    dayPlan: dayPlan?.plan ? { plan: dayPlan.plan, source: dayPlan.source, gym_id: dayPlan.gymId, created_at: dayPlan.createdAt, profileFp } : null, version: env.APP_VERSION,
  });
});

// ---- conta (LGPD + token do Claude) ----
on("GET", "/api/account", async (_req, env, _p, u) => json({
  account: await account(env, u), onboarding: onboarding(u), aceitePendente: !!u.aceitePendente, emRevisao: !!u.emRevisao,
  ...(!u.carencia ? {} : u.carencia.estado === "bloqueada" ? { bloqueadoAte: u.carencia.ate } : { carenciaAte: u.carencia.ate, carenciaEstado: u.carencia.estado, ...(u.carencia.semData ? { carenciaSemData: true } : {}) }), // #617 em exclusão; #621 bloqueada a pedido
  ...(u.emRevisao ? { revisaoAte: await revisaoAte(env, u.id) } : {}), // #565 o prazo da decisão, na tela da revisão
  // #62: só para o dono, enquanto o secret do 1º acesso existir: a tela Conta avisa para apagá-lo (sem revelar o valor)
  // #288: e a data da troca do e-mail da administração nos últimos 7 dias (a faixa "E-mail da administração trocado em…")
  // #311 `separada`: o aviso "entre com a conta de treino" só vale quando ela existe
  ...(u.role === "owner" ? { setupPendente: !!env.OWNER_SETUP_CODE, emailTrocadoEm: await trocaRecente(env, u.id), separada: await contaSeparada(env, u.id) } : {}),
}));
const trocaRecente = async (env: Env, uid: string) => { const t = await ultimaTrocaEmail(env, uid); return t != null && Date.now() - t < TROCA_EMAIL_MS ? t : null; };

on("PATCH", "/api/account", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req, 4 * 1024);
  // #630 não se volta a "pendente": o que se grava pendente é rascunho, e conta concluída já tem histórico de verdade
  const st = oneOf(b.onboarding, "onboarding", ["concluido"] as const);
  const at = u.onboardingDoneAt ?? Date.now();
  await env.DB.prepare("UPDATE user SET onboarding_done_at = ?2 WHERE id = ?1").bind(u.id, at).run();
  return json({ ok: true, account: { ...(await account(env, u)), onboardingDoneAt: at }, onboarding: st });
});

on("GET", "/api/account/export", async (req, env, _p, u) => {
  if (u.role === "owner") exigirFaceIdAdmin(u); // #234 o export da administração traz convites e log: Face ID (passkey) recente
  const copia = await exportAccount(env, u.id);
  await registrarEvento(req, env, u.id, { tipo: "exportacao" });
  return json(copia, 200, { "Content-Disposition": `attachment; filename="ciclo-export-${new Date().toISOString().slice(0, 10)}.json"` });
});

// #616 a rota antiga não apaga mais na hora: pede e confirma a eliminação da conta (carência de 7 dias, titular.ts)
on("DELETE", "/api/account", async (req, env, _p, u) => {
  const b = await corpo(req);
  if (b.confirm !== "APAGAR") throw new HttpError(400, 'confirme com {"confirm":"APAGAR"}');
  return eliminarConta(req, env, u);
});

on("GET", "/api/account/tokens", async (_req, env, _p, u) => {
  const { results } = await env.DB.prepare("SELECT id, label, kind, created_at AS createdAt, last_used_at AS lastUsedAt, revoked_at AS revokedAt FROM mcp_token WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 50").bind(u.id).all<TokenRow>();
  // #55: estado (ativo, expirando, expirado, revogado) e o teto vêm do core; a tela usa lastUsedAt para o ✅ do teste
  const now = Date.now();
  return json({ tokens: results.map((t) => ({ ...t, ...estadoToken(t, now) })), max: MAX_MCP_TOKENS, ativos: tokensAtivos(results.filter((t) => t.kind !== "oauth"), now) });
});

on("POST", "/api/account/tokens", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
  const label = str(b.label, "label", 60, false) ?? "Claude";
  exigirFaceId(u); // #62: gerar chave do Chat pede Face ID
  const now = Date.now();
  // #66: o teto de 5 é das chaves manuais; as conexões OAuth têm teto próprio (core/oauth.ts)
  const { results } = await env.DB.prepare("SELECT created_at AS createdAt, last_used_at AS lastUsedAt, revoked_at AS revokedAt FROM mcp_token WHERE user_id = ?1 AND kind = 'manual' AND revoked_at IS NULL").bind(u.id).all<TokenRow>();
  if (tokensAtivos(results, now) >= MAX_MCP_TOKENS) throw new HttpError(409, `máximo de ${MAX_MCP_TOKENS} chaves ativas; revogue uma`, "max_tokens");
  // #81 escopo da chave: "ler" (só leitura) ou o padrão "ler escrever"
  const escopo = b.escopo == null ? "ler escrever" : oneOf(b.escopo, "escopo", ["ler", "ler escrever"] as const);
  const t = await newMcpToken();
  await env.DB.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(t.id, u.id, t.hash, label, now, escopo).run();
  await registrarEvento(req, env, u.id, { tipo: "conector_ligado" }, now);
  return json({ id: t.id, label, createdAt: now, escopo, token: t.token, aviso: "copie agora: o token não aparece de novo" }, 201);
});

on("DELETE", "/api/account/tokens/:id", async (req, env, p, u) => {
  const r = await env.DB.prepare("UPDATE mcp_token SET revoked_at = ?3 WHERE id = ?1 AND user_id = ?2 AND revoked_at IS NULL").bind(p.id, u.id, Date.now()).run();
  if (!r.meta.changes) throw new HttpError(404, "token não encontrado");
  await registrarEvento(req, env, u.id, { tipo: "conector_desligado" });
  return json({ ok: true });
});

// ---- dados ----
on("PUT", "/api/measurements/:date", async (req, env, p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  await env.DB.prepare("INSERT INTO measurement (user_id, date, arm_cm, waist_cm, shoulder_cm, updated_at) VALUES (?6, ?1, ?2, ?3, ?4, ?5) ON CONFLICT(user_id, date) DO UPDATE SET arm_cm=?2, waist_cm=?3, shoulder_cm=?4, updated_at=?5")
    .bind(date(p.date), num(b.armCm, "armCm", 15, 70, false), num(b.waistCm, "waistCm", 40, 200, false), num(b.shoulderCm, "shoulderCm", 60, 200, false), Date.now(), u.id).run();
  return json({ ok: true });
});

/** #630 `de`: objeto com peso, altura e idade como o aparelho os tinha (número ou null). */
function lerDe(v: unknown) {
  if (v === undefined) return undefined;
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.values(CAMPO_DO_PERFIL).some((k) => { const x = (v as Record<string, unknown>)[k]; return x != null && !Number.isFinite(x); }))
    throw new HttpError(400, "de inválido", undefined, undefined, false);
  return v;
}

// O app manda o perfil inteiro (Perfil); a mesma validação do core vale para o Claude (ciclo_salvar_perfil).
// #71: rascunho vale (campo vazio = não respondido) e o erro volta com texto humano.
const profileBody = async (req: Request, env: Env, uid: string) => {
  const esperado = req.headers.get("X-Ciclo-Conta");
  const b = await readJson<{ data: Record<string, unknown>; contaEsperada?: unknown; confirmado?: unknown; eraErro?: unknown; valorErrado?: unknown; de?: unknown; espera?: unknown; lido?: unknown }>(req, 32 * 1024);
  // O item offline leva a precondição no envelope, inclusive se uma aba com JS anterior esvaziar a fila.
  if ((esperado !== null && esperado !== uid) || (b.contaEsperada !== undefined && b.contaEsperada !== uid))
    throw new HttpError(409, "A conta mudou. Reabra o perfil.", "conta_mudou");
  if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) throw new HttpError(400, "Não deu para salvar agora. Tente de novo.");
  await barrarPerfilDeMenor(env, uid, b.data, b.confirmado === true); // #565 idade de menor marca a conta antes de qualquer recusa de outro campo; `confirmado` não é gravado
  validarPatchGerador(b.data, true); // #105 campos do gerador (nível, minutos, dias, saúde) conferidos com http.ts: fora → 400
  // #622 "era um erro" nos Dados básicos: os campos cujo valor antigo estava errado (e qual era)
  const c = lerPedidoDeCorrecao({ eraErro: b.eraErro, valorErrado: b.valorErrado }, "perfil");
  if (!c.ok) throw new HttpError(400, c.erro, undefined, undefined, false);
  // #630 o que o aparelho tinha antes de mudar peso, altura e idade; sem isto é app antigo (só preenche campo vazio). `espera`: há
  // quantos ms os valores esperavam antes de a escrita nascer (rascunho) ou, no app antigo, antes de sair da fila. #772 `feita`: quando
  // a pessoa fez a mudança, no relógio daqui (null = app antigo, na hora). #646 `lido`: quando o app leu o perfil que está mandando. Sem `de` nem `contaEsperada` é a aba de um app antigo, que não sabe perguntar.
  const de = lerDe(b.de), espera = num(b.espera, "espera", 0, Number.MAX_SAFE_INTEGER, false) ?? undefined, lido = num(b.lido, "lido", 0, Number.MAX_SAFE_INTEGER, false) ?? undefined;
  const cabecalho = lerFeita(req.headers.get(FEITA_HEADER)), feita = cabecalho || espera !== undefined ? horaDaEscrita(cabecalho, Date.now()) - (espera ?? 0) : undefined;
  return { data: b.data, pedido: c.pedido, como: { de, feita, lido, tela: true, recusar: de === undefined && b.contaEsperada === undefined } };
};
const salvarPerfilDaTela = async (req: Request, env: Env, uid: string, modo: "replace" | "merge") => {
  const { data, pedido, como } = await profileBody(req, env, uid);
  const r = await saveProfile(env, uid, data, modo, {}, true, pedido, undefined, como);
  return comApagadas(json({ ok: true, ...(r.reler ? { reler: true } : {}), ...(r.conflitos.length ? { conflitos: r.conflitos } : {}), ...(pedido.erro.length ? { copiasCorrigidas: r.copiasCorrigidas, perfilTreino: r.perfilTreino } : {}) }), r.tiradas, r.telaVelha);
};
on("PUT", "/api/profile", async (req, env, _p, u) => salvarPerfilDaTela(req, env, u.id, "replace"));
// #71 Primeiros passos: cada Continuar manda só os campos daquele passo; mescla no que já está salvo.
on("PATCH", "/api/profile", async (req, env, _p, u) => salvarPerfilDaTela(req, env, u.id, "merge"));

// ---- lugares (academia, casa, hotel) ----
const gymId = (v: unknown) => { const g = str(v, "id", 40)!; if (!GYM_ID.test(g)) throw new HttpError(400, "id inválido"); return g; };
/** Corpo opcional (DELETE pode vir sem corpo). */
async function optJson(req: Request, max = 2 * 1024): Promise<Record<string, unknown>> {
  if (!req.headers.get("Content-Type") && !Number(req.headers.get("Content-Length") ?? "0")) return {};
  const b = await readJson<unknown>(req, max);
  if (typeof b !== "object" || b === null || Array.isArray(b)) throw new HttpError(400, "corpo inválido");
  return b as Record<string, unknown>;
}

on("GET", "/api/gyms", async (_req, env, _p, u) => json({ gyms: await listGyms(env, u.id) }));

// Cria ou edita. Edição é parcial: o que não veio fica como está. `weekdays` (opcional) troca os dias em que o lugar é o padrão.
on("PUT", "/api/gyms/:id", async (req, env, p, u) => {
  const gid = gymId(p.id);
  const row = await getGymRow(env, u.id, gid);
  const live = row && row.deleted_at == null ? row : null; // id de um lugar apagado pode ser usado de novo
  const v = validatePlace(await readJson(req, 16 * 1024), { partial: !!live });
  if (!v.ok) throw new HttpError(400, v.errors.join("; "));
  const n = v.value;
  if (!live && (await countGyms(env, u.id)) >= MAX_PLACES) throw new HttpError(409, `até ${MAX_PLACES} lugares`);
  const cur = live ?? { name: "", equipment: "[]", busy_hours: "[]", kind: "academia", lat: null, lng: null, address: null, sort: await countGyms(env, u.id) };
  await env.DB.prepare(`INSERT INTO gym (user_id, id, name, equipment, busy_hours, kind, lat, lng, address, sort, created_at, deleted_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NULL)
      ON CONFLICT(user_id, id) DO UPDATE SET name = ?3, equipment = ?4, busy_hours = ?5, kind = ?6, lat = ?7, lng = ?8, address = ?9, sort = ?10, deleted_at = NULL,
        created_at = CASE WHEN gym.deleted_at IS NULL THEN gym.created_at ELSE ?11 END`)
    .bind(u.id, gid, n.name ?? cur.name, n.equipment ? JSON.stringify(n.equipment) : cur.equipment, n.busyHours ? JSON.stringify(n.busyHours) : cur.busy_hours,
      n.kind ?? cur.kind, n.lat !== undefined ? n.lat : cur.lat, n.lng !== undefined ? n.lng : cur.lng, n.address !== undefined ? n.address : cur.address,
      n.sort ?? cur.sort, Date.now()).run();
  if (n.weekdays) await setGymWeekdays(env, u.id, gid, n.weekdays);
  const saved = await getGymRow(env, u.id, gid);
  return json({ ok: true, gym: await gymView(env, u.id, saved!) });
});

// Apagar: o lugar e a mídia dele vão para a lixeira por 30 dias. Se o lugar tem dias da semana, `reassignTo` diz para qual lugar eles vão.
on("DELETE", "/api/gyms/:id", async (req, env, p, u) => {
  const gid = gymId(p.id);
  const b = await optJson(req);
  const row = await getGymRow(env, u.id, gid);
  if (!row || row.deleted_at != null) throw new HttpError(404, "lugar não encontrado");
  const others = (await listGyms(env, u.id)).filter((g) => g.id !== gid);
  const days = await gymDays(env, u.id, gid);
  let to: string | null = null;
  if (b.reassignTo != null) {
    to = gymId(b.reassignTo);
    if (to === gid || !others.some((g) => g.id === to)) throw new HttpError(404, "lugar de destino não encontrado");
  } else if (days.length && others.length) {
    return json({ error: "este lugar tem dias da semana: informe para qual lugar mudar (reassignTo)", days, options: others.map((g) => g.id) }, 409);
  }
  await trashGym(env, u.id, gid, to);
  return json({ ok: true, reassignedTo: to, days });
});

// #625 O que a tela pede na hora de usar um recurso que manda dado a um terceiro: situação e aviso (o quê, para quem, país).
on("GET", "/api/terceiros", async (_req, env, _p, u) => json(await situacaoDosEnvios(env, u.id, await temChaveAtiva(env, u.id, "openai"))));

// Busca de endereço (Nominatim/OpenStreetMap) pelo servidor: o Worker é quem se identifica (User-Agent do app, sem dado pessoal) e o limite é 1 req/s.
on("GET", "/api/geocode", async (req, env, _p, u) => {
  const q = (str(new URL(req.url).searchParams.get("q"), "q", 120) ?? "").replace(/\s+/g, " ").trim();
  if (q.length < 3) throw new HttpError(400, "digite ao menos 3 letras");
  const osm = { recurso: "mapa", operador: "openstreetmap" } as const;
  await exigirEnvio(env, u.id, osm); // #625 antes de gastar a vaga de 1 req/s
  const wait = await hitRateLimit(env, u.id, "geocode");
  if (wait) return json({ error: "muitas buscas; espere um instante" }, 429, { "Retry-After": String(wait) });
  const global = await takeGeocodeSlot(env); // 1 req/s do app inteiro (política do Nominatim)
  if (global) return json({ error: "o serviço de endereços está ocupado; tente de novo em instantes" }, 429, { "Retry-After": String(global) });
  let rows: unknown;
  try {
    const r = await buscarTerceiro(env, u.id, osm, "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "jsonv2", limit: "5", "accept-language": "pt-BR" }),
      { headers: { "User-Agent": "Ciclo-app/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error("status");
    rows = await r.json();
  } catch { throw new HttpError(502, "a busca de endereço está indisponível; marque o ponto no mapa"); }
  const results = (Array.isArray(rows) ? rows : []).flatMap((x: any) => {
    const lat = Number(x?.lat), lng = Number(x?.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && typeof x?.display_name === "string"
      ? [{ label: x.display_name.slice(0, 160), lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 }] : [];
  }).slice(0, 5);
  return json({ results });
});

on("PUT", "/api/checkin/:date", async (req, env, p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  const notaF = textoLivre(str(b.note, "note", 500, false), 500, await contaPii(env, u.id)); // #166 #231 dado pessoal sai antes de gravar
  await env.DB.prepare(`INSERT INTO checkin (user_id, date, sleep_h, energy, soreness, stress, food, weight_kg, note, updated_at)
    VALUES (?10, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
    ON CONFLICT(user_id, date) DO UPDATE SET sleep_h=?2, energy=?3, soreness=?4, stress=?5, food=?6, weight_kg=CASE WHEN ?11 THEN ?7 ELSE weight_kg END, note=?8, updated_at=?9`) // #646 sem o campo (saiu com a categoria apagada), fica o salvo
    .bind(date(p.date), int(b.sleepH, "sleepH", 5, 9), int(b.energy, "energy", 1, 3), int(b.soreness, "soreness", 0, 2),
      int(b.stress, "stress", 1, 3), int(b.food, "food", -1, 1), num(b.weightKg, "weightKg", 30, 250, false), notaF ? notaF.texto : null, Date.now(), u.id, b.weightKg === undefined ? 0 : 1).run();
  return json({ ok: true, ...(notaF ? campoPii(notaF) : {}) });
});

on("PUT", "/api/attendance/:date", async (req, env, p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  await env.DB.prepare("INSERT INTO attendance (user_id, date, status, reason, source, updated_at) VALUES (?5, ?1, ?2, ?3, 'app', ?4) ON CONFLICT(user_id, date) DO UPDATE SET status=?2, reason=?3, source='app', updated_at=?4")
    .bind(date(p.date), oneOf(b.status, "status", ["fui", "nao_fui", "folga"] as const), str(b.reason, "reason", 200, false), Date.now(), u.id).run();
  return json({ ok: true });
});

// ---- diário (#27): checkout da noite, resumo dos dias sem abrir, lembrete sem modal e exames ----
on("GET", "/api/diario", async (req, env, _p, u) => {
  const q = new URL(req.url).searchParams;
  return json(await getDiary(env, u.id, date(q.get("from"), "from"), date(q.get("to"), "to")));
});
on("PUT", "/api/checkout/:date", async (req, env, p, u) => json(await putCheckout(env, u.id, date(p.date), await readJson(req, 8 * 1024))));
on("POST", "/api/checkout/:date/agua", async (req, env, p, u) => json(await somarAguaCheckout(env, u.id, date(p.date), await readJson(req, 1024), u.envio)));
// #42: o dia do diário vem do relógio do servidor (vira às 07:00); o corpo ({ today }) é aceito e ignorado
on("POST", "/api/diario/abrir", async (_req, env, _p, u) => json(await openDiary(env, u.id)));
on("PUT", "/api/diario/lembrete", async (req, env, _p, u) => json(await setReminder(env, u.id, await readJson(req, 1024))));
on("POST", "/api/diario/resumo", async (req, env, _p, u) => json(await saveDaysSummary(env, u.id, (await readJson(req, 16 * 1024)).dias, "resumo")));
on("POST", "/api/diario/recap", async (req, env, _p, u) => json(await saveRecap(env, u.id, await readJson(req, 64 * 1024))));
// Exame: chega só o TEXTO (o PDF é lido no aparelho, até 5 MB); o arquivo nunca vai ao servidor nem ao R2.
on("POST", "/api/exames", async (req, env, _p, u) => json(await createExam(env, u.id, await readJson(req, 256 * 1024), u.hora), 201));
on("DELETE", "/api/exames/:id", async (_req, env, p, u) => json(await deleteExam(env, u.id, p.id)));

// Gera (não salva) o treino do dia com o core — o mesmo cálculo que o app faz localmente.
// Conta sem perfil → { plan: null, empty: "sem_perfil", message }. #79 sem academia: gymId null e equipamento "sem_academia".
on("POST", "/api/plan-day", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  const r = await buildDayInput(env, u.id, {
    date: date(b.date), daysLeft: int(b.daysLeft, "daysLeft", 1, 7)!, minutes: int(b.minutes, "minutes", 15, 150, false) ?? undefined,
    mode: b.mode ? oneOf(b.mode, "mode", MODES) as Mode : "normal", gymId: str(b.gymId, "gymId", 40, false) ?? undefined,
    focus: Array.isArray(b.focus) ? (b.focus.filter((m) => MUSCULOS_DO_PLANO.includes(m as MuscleId)) as MuscleId[]) : undefined, crowded: !!b.crowded,
  });
  if (r.empty) return json({ gymId: null, input: null, plan: null, empty: r.empty, message: EMPTY_MSG[r.empty] });
  return json({ gymId: r.gymId, equipamento: r.equipamento, input: r.input, plan: planDay(r.input) });
});

on("PUT", "/api/day-plan/:date", async (req, env, p, u) => {
  const b = await readJson<{ plan: DayPlan; gymId?: string; source?: string }>(req, 48 * 1024);
  if (!b.plan || !Array.isArray(b.plan.items) || b.plan.items.length > 20) throw new HttpError(400, "plan inválido");
  // #125 par (supersérie) vindo do app: o servidor confere com a academia do dia; par inválido é solto, nunca gravado
  if (b.plan.items.some((i) => i && typeof i === "object" && "par" in i)) {
    const gyms = await listGyms(env, u.id), gid = str(b.gymId, "gymId", 40, false);
    b.plan = { ...b.plan, items: limparPares(b.plan.items, (gyms.find((g) => g.id === gid) ?? gyms[0])?.equipment ?? []) };
  }
  await env.DB.prepare("INSERT INTO day_plan (user_id, date, gym_id, plan, source, created_at) VALUES (?6, ?1, ?2, ?3, ?4, ?5) ON CONFLICT(user_id, date) DO UPDATE SET gym_id=?2, plan=?3, source=?4, created_at=?5")
    .bind(date(p.date), str(b.gymId, "gymId", 40, false), JSON.stringify(b.plan), oneOf(b.source ?? "core", "source", ["core", "claude", "manual"] as const), Date.now(), u.id).run();
  return json({ ok: true });
});

// Edição manual: aplica no plano salvo do dia e registra para revisão do Claude.
on("POST", "/api/plan-edits", async (req, env, _p, u) => {
  const b = await readJson<{ date: string; edit: ManualEdit; daysLeft?: number }>(req);
  const d = date(b.date);
  const row = await env.DB.prepare("SELECT plan, gym_id FROM day_plan WHERE user_id = ?2 AND date = ?1").bind(d, u.id).first<{ plan: string; gym_id: string }>();
  if (!row) throw new HttpError(404, "sem treino salvo para o dia");
  const bi = await buildDayInput(env, u.id, { date: d, daysLeft: int(b.daysLeft, "daysLeft", 1, 7, false) ?? 1, gymId: row.gym_id ?? undefined });
  if (bi.empty) throw new HttpError(409, EMPTY_MSG[bi.empty]);
  const r = applyManualEdit(JSON.parse(row.plan), b.edit, bi.input);
  if (r.issues.some((i) => i.severity === "erro")) return json({ ok: false, issues: r.issues }, 422);
  await env.DB.batch([
    env.DB.prepare("UPDATE day_plan SET plan = ?2, source = 'manual' WHERE user_id = ?3 AND date = ?1").bind(d, JSON.stringify(r.plan), u.id),
    env.DB.prepare("INSERT INTO plan_edit (user_id, id, date, edit, issues, created_at) VALUES (?6, ?1, ?2, ?3, ?4, ?5)").bind(id(), d, JSON.stringify(b.edit), JSON.stringify(r.issues), Date.now(), u.id),
    ...marcarEnvio(env, u.id, u.envio),
  ]);
  return json({ ok: true, plan: r.plan, issues: r.issues });
});

// ---- semana completa planejada (#24) ----
on("GET", "/api/week", async (req, env, _p, u) => json(await getWeek(env, u.id, date(new URL(req.url).searchParams.get("date")))));
on("POST", "/api/week/regenerate", async (req, env, _p, u) => json(await regenerate(env, u.id, await readJson(req, 2 * 1024))));
// #113 empurrar treino: sem apply devolve a prévia; com apply grava (hoje vira folga, o resto anda um dia)
on("POST", "/api/week/empurrar", async (req, env, _p, u) => json(await empurrar(env, u.id, await readJson(req, 1024))));
// #605 "Gerar outro" (action outro) vai pelo gerador profundo: mesma leitura única, waitUntil e gravação; a resposta traz etapas
on("POST", "/api/week/day/:date", async (req, env, p, u, ctx) => {
  const b = await readJson<Record<string, unknown>>(req, 4 * 1024);
  return json(b?.action === "outro" ? await outroTreinoDoDia(env, u.id, p.date, b, ctx) : await dayAction(env, u.id, p.date, b));
});
// #108 "Gerar treino" num dia sem treino: só por toque; gera, valida e abre o pedido de revisão da IA
// #605 a geração roda no ctx.waitUntil (sair do app no meio não perde o treino); a resposta traz { week, etapas }
on("POST", "/api/week/day/:date/gerar-treino", async (req, env, p, u, ctx) => json(await gerarTreinoDoDia(env, u.id, p.date, date((await readJson<{ today?: unknown }>(req, 1024)).today, "today"), ctx)));

// #122 Plano da sessão (Começar e mudança no meio do treino): cada item com id conhecido (catálogo, cus_ ou o "meu" da
// edição manual), séries e nomes com limite. Inválido → 400. Campos fora da lista não são guardados.
const PROPRIO_RE = /^proprio_[a-z0-9_]{1,60}$/;
function planoSessao(v: unknown): Record<string, unknown> {
  if (v == null) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "plan: objeto");
  const p = v as Record<string, unknown>, out: Record<string, unknown> = { ...p };
  if (p.name != null) out.name = str(p.name, "plan.name", 120);
  if (p.doDia != null) out.doDia = str(p.doDia, "plan.doDia", 8000);
  if (p.versao != null) out.versao = str(p.versao, "plan.versao", 40); // #638
  if (p.items == null) return out;
  if (!Array.isArray(p.items) || p.items.length > 40) throw new HttpError(400, "plan.items: lista de até 40");
  out.items = p.items.map((x, i) => {
    if (!x || typeof x !== "object" || Array.isArray(x)) throw new HttpError(400, `plan.items[${i}]: objeto`);
    const it = x as Record<string, unknown>, f = `plan.items[${i}]`;
    const ex = str(it.exerciseId, `${f}.exerciseId`, 80)!;
    if (!EXERCISE_BY_ID[ex] && !ehIdPersonalizado(ex) && !PROPRIO_RE.test(ex)) throw new HttpError(400, `${f}.exerciseId: use um ID do catálogo`);
    const reps = it.reps == null ? undefined : Array.isArray(it.reps) && it.reps.length === 2
      ? [int(it.reps[0], `${f}.reps`, 1, 3600)!, int(it.reps[1], `${f}.reps`, 1, 3600)!] : (() => { throw new HttpError(400, `${f}.reps: [mín, máx]`); })();
    return {
      exerciseId: ex, nm: str(it.nm, `${f}.nm`, 120, false) ?? undefined, muscle: it.muscle == null ? undefined : oneOf(it.muscle, `${f}.muscle`, MUSCLE_IDS),
      kind: str(it.kind, `${f}.kind`, 20, false) ?? undefined, sets: int(it.sets, `${f}.sets`, 1, 12)!, reps, rest: int(it.rest, `${f}.rest`, 0, 900, false) ?? undefined,
      alts: Array.isArray(it.alts) ? it.alts.slice(0, 20).map((a, k) => str(a, `${f}.alts[${k}]`, 80)) : undefined,
      prehab: it.prehab === true || undefined, manual: it.manual === true || undefined, personalizado: it.personalizado === true || undefined,
      rir: int(it.rir, `${f}.rir`, 0, 6, false) ?? undefined, par: str(it.par, `${f}.par`, 4, false) ?? undefined, trocado: it.trocado === true || undefined,
    };
  });
  return out;
}

// #123 Começar NÃO marca o dia como feito: a presença é gravada no Terminar (finish).
on("POST", "/api/sessions", async (req, env, _p, u) => {
  const b = await readJson<{ id?: string; date: string; gymId?: string; plan: DayPlan; startedAt?: number }>(req, 48 * 1024);
  // id gerado no aparelho permite registrar séries offline antes de a sessão chegar ao servidor (chave = user_id + id)
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const d = date(b.date), sid = b.id && UUID.test(b.id) ? b.id.toLowerCase() : id(), now = Date.now();
  // aceita início offline recente; relógio do aparelho adiantado vale agora (data no futuro escaparia da eliminação, docs/18 §5)
  const startedAt = typeof b.startedAt === "number" && now - b.startedAt < 6 * 3600e3 ? Math.min(b.startedAt, now) : now;
  // #122 uma sessão aberta por dia: outro aparelho, recarregar ou o "Começar" repetido retomam a que está aberta (nunca uma 2ª).
  // A 2ª sessão do dia só nasce depois que a 1ª terminou ("Treinar de novo").
  const aberta = "SELECT id, started_at FROM session WHERE user_id = ?1 AND date = ?2 AND finished_at IS NULL AND started_at > ?3 ORDER BY started_at DESC LIMIT 1";
  await env.DB.prepare(`INSERT OR IGNORE INTO session (user_id, id, date, gym_id, plan, started_at) SELECT ?6, ?1, ?2, ?3, ?4, ?5
      WHERE NOT EXISTS (SELECT 1 FROM session WHERE user_id = ?6 AND date = ?2 AND id <> ?1 AND finished_at IS NULL AND started_at > ?7)`)
    .bind(sid, d, str(b.gymId, "gymId", 40, false), JSON.stringify(planoSessao(b.plan)), startedAt, u.id, now - MAX_SESSION_MS).run();
  const s = await env.DB.prepare(aberta).bind(u.id, d, now - MAX_SESSION_MS).first<{ id: string; started_at: number }>();
  if (s && s.id !== sid) return json({ id: s.id, startedAt: s.started_at, retomada: true });
  return json({ id: sid, startedAt }, 201);
});

// #122 o treino do dia mudou com a sessão aberta: o app aplica na mesma sessão (core) e guarda o plano dela aqui,
// para outro aparelho retomar igual. Só a sessão aberta da própria conta.
// #638 só grava sobre a versão em que a edição se baseou (`base`) ou no reenvio da mesma versão (fila): a cópia velha de outro
// aparelho não sobrescreve a troca feita lá (409, o app volta ao plano do servidor com aviso: `planoQueVence` no core).
on("PUT", "/api/sessions/:id/plan", async (req, env, p, u) => {
  const b = await readJson<{ plan?: unknown; base?: unknown }>(req, 48 * 1024);
  if (!b.plan || !Array.isArray((b.plan as { items?: unknown }).items)) throw new HttpError(400, "plan: objeto com items");
  const plan = planoSessao(b.plan), base = str(b.base, "base", 40, false), versao = (plan.versao as string | undefined) ?? null;
  const r = await env.DB.prepare(`UPDATE session SET plan = ?3 WHERE user_id = ?1 AND id = ?2 AND finished_at IS NULL
      AND (json_extract(plan, '$.versao') IS ?4 OR json_extract(plan, '$.versao') = ?5)`).bind(u.id, p.id, JSON.stringify(plan), base, versao).run();
  if (!r.meta.changes && await env.DB.prepare("SELECT 1 AS x FROM session WHERE user_id = ?1 AND id = ?2 AND finished_at IS NULL").bind(u.id, p.id).first())
    throw new HttpError(409, "O treino foi alterado em outro aparelho.", "plano_mudou");
  return json({ ok: true, saved: r.meta.changes > 0 });
});

on("POST", "/api/sessions/:id/sets", async (req, env, p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  const ex = str(b.exerciseId, "exerciseId", 80)!;
  // #112 cus_: só o desta conta, e o volume conta no músculo cadastrado nele (nunca no que o corpo mandar)
  const meu = ehIdPersonalizado(ex) ? await lerPersonalizado(env, u.id, ex) : null;
  if (ehIdPersonalizado(ex) && !meu) throw new HttpError(400, "exerciseId: exercício personalizado não existe nesta conta");
  const muscle = EXERCISE_BY_ID[ex]?.m ?? meu?.musculo ?? oneOf(b.muscle, "muscle", MUSCLE_IDS);
  // #106 série por tempo: `segundos` (1–3600) no lugar de `reps`, conforme a medida do exercício (core)
  const segundos = int(b.segundos, "segundos", SEGUNDOS_MIN, SEGUNDOS_MAX, false), reps = int(b.reps, "reps", 0, 100, false);
  const erro = erroSerie(ex, { reps, segundos });
  if (erro) throw new HttpError(400, erro);
  const r = await env.DB.prepare(`INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, rir, created_at, segundos)
    SELECT ?9, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?10 WHERE EXISTS (SELECT 1 FROM session WHERE user_id = ?9 AND id = ?1 AND (finished_at IS NULL OR closed_by = 'auto' OR ?11 = 1))
    ON CONFLICT(user_id, session_id, exercise_id, set_no) DO UPDATE SET kg=?5, reps=?6, rir=?7, segundos=?10`)
    .bind(p.id, ex, muscle, int(b.setNo, "setNo", 1, 12), num(b.kg, "kg", 0, 600, false), reps, int(b.rir, "rir", 0, 6, false), Date.now(), u.id, segundos, b.corrigir === true ? 1 : 0).run();
  // #123 sessão terminada pelo Terminar só aceita série da tela Corrigir (corrigir: true): uma série velha da fila offline
  // chegando depois da correção não a desfaz (saved: false).
  // #123 dia feito não trava correção: série corrigida numa sessão terminada refaz o resumo dela
  const summary = r.meta.changes > 0 ? await resumirSeTerminada(env, u.id, p.id) : null;
  return json({ ok: true, saved: r.meta.changes > 0, ...(summary ? { summary } : {}) });
});

on("POST", "/api/sessions/:id/skip", async (req, env, p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  const r = await env.DB.prepare(`INSERT INTO exercise_skip (user_id, session_id, exercise_id, reason, created_at)
    SELECT ?5, ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM session WHERE user_id = ?5 AND id = ?1)
    ON CONFLICT(user_id, session_id, exercise_id) DO UPDATE SET reason = ?3, created_at = ?4`)
    .bind(p.id, str(b.exerciseId, "exerciseId", 80), oneOf(b.reason, "reason", ["ocupado", "dor", "sem_tempo", "nao_quis", "outro"] as const), Date.now(), u.id).run();
  return json({ ok: true, saved: r.meta.changes > 0 });
});

// #429 "Desfazer" do "não fiz": tira o motivo (e refaz o resumo se a sessão já terminou). Sem motivo gravado, não há o que tirar.
on("DELETE", "/api/sessions/:id/skip/:exerciseId", async (_req, env, p, u) => {
  const r = await env.DB.prepare("DELETE FROM exercise_skip WHERE user_id = ?1 AND session_id = ?2 AND exercise_id = ?3").bind(u.id, p.id, exId(p.exerciseId)).run();
  const summary = r.meta.changes > 0 ? await resumirSeTerminada(env, u.id, p.id) : null;
  return json({ ok: true, removed: r.meta.changes > 0, ...(summary ? { summary } : {}) });
});

on("POST", "/api/sessions/:id/finish", async (req, env, p, u) => {
  const b = await readJson<{ feedback: unknown }>(req, 16 * 1024);
  const pump = (b.feedback as { pump?: unknown } | null | undefined)?.pump;
  if (pump !== undefined && (pump === null || typeof pump !== "object" || Array.isArray(pump) || Object.entries(pump).some(([m, v]) => !(MUSCLE_IDS as readonly string[]).includes(m) || !pumpValido(v)))) throw new HttpError(400, "pump: use muito fraco, fraco, normal, forte ou muito forte");
  const now = Date.now();
  const r = await env.DB.prepare("UPDATE session SET finished_at = ?2, closed_by = 'usuario', feedback = ?3 WHERE user_id = ?4 AND id = ?1 AND finished_at IS NULL")
    .bind(p.id, now, JSON.stringify(b.feedback ?? {}), u.id).run();
  // #123 só Terminar marca o dia como feito (presença "fim"); "Treinei" já marcado pela pessoa fica com a fonte dela
  if (r.meta.changes) await env.DB.prepare(`INSERT INTO attendance (user_id, date, status, source, updated_at) SELECT user_id, date, 'fui', 'fim', ?3 FROM session WHERE user_id = ?1 AND id = ?2
    ON CONFLICT(user_id, date) DO UPDATE SET source = CASE WHEN status = 'fui' THEN source ELSE 'fim' END, status = 'fui', updated_at = ?3`).bind(u.id, p.id, now).run();
  // terminou: não há mais descanso para avisar
  await env.DB.prepare("DELETE FROM rest_timer WHERE user_id = ?1 AND session_id = ?2").bind(u.id, p.id).run();
  return json({ ok: true, summary: r.meta.changes ? await summarizeSession(env, u.id, p.id) : null });
});

// ---- modo treino (#25): restaurar sessão, desfazer série, descanso agendado, histórico, push e cardio ----
const EX_RE = /^[A-Za-z0-9_.-]{1,80}$/;
const exId = (v: unknown) => { if (typeof v !== "string" || !EX_RE.test(v)) throw new HttpError(400, "exerciseId inválido"); return v; };

// Sessão completa para recarregar/trocar de aparelho: plano, séries, "não fiz" e o descanso em curso.
on("GET", "/api/sessions/:id", async (_req, env, p, u) => {
  const s = await env.DB.prepare("SELECT id, date, gym_id, plan, started_at, finished_at, closed_by, summary FROM session WHERE user_id = ?1 AND id = ?2").bind(u.id, p.id)
    .first<{ id: string; date: string; gym_id: string | null; plan: string; started_at: number; finished_at: number | null; closed_by: string | null; summary: string | null }>();
  if (!s) throw new HttpError(404, "sessão não encontrada");
  const [sets, skips, rest] = await Promise.all([
    env.DB.prepare("SELECT exercise_id, muscle, set_no, kg, reps, rir, segundos, created_at FROM set_log WHERE user_id = ?1 AND session_id = ?2 ORDER BY exercise_id, set_no").bind(u.id, p.id).all<{ exercise_id: string; muscle: string; set_no: number; kg: number | null; reps: number | null; rir: number | null; segundos: number | null; created_at: number }>(),
    env.DB.prepare("SELECT exercise_id, reason FROM exercise_skip WHERE user_id = ?1 AND session_id = ?2").bind(u.id, p.id).all<{ exercise_id: string; reason: string }>(),
    env.DB.prepare("SELECT fire_at FROM rest_timer WHERE user_id = ?1 AND session_id = ?2 AND sent_at IS NULL").bind(u.id, p.id).first<{ fire_at: number }>(),
  ]);
  // #706 sessão sem plano (série pelo Chat num dia sem treino): o app recebe um plano válido com o que foi registrado
  const series = [...sets.results].sort((a, b) => a.created_at - b.created_at).map((x) => ({ exerciseId: x.exercise_id, setNo: x.set_no, muscle: x.muscle }));
  const plan = planoDaSessao(parse(s.plan, {}), series, await mapaPersonalizados(env, u.id, series.map((x) => x.exerciseId)));
  return json({
    id: s.id, date: s.date, gymId: s.gym_id, plan, startedAt: s.started_at, finishedAt: s.finished_at, closedBy: s.closed_by, summary: parse(s.summary, null),
    sets: sets.results.map((x) => ({ exerciseId: x.exercise_id, setNo: x.set_no, kg: x.kg, reps: x.reps, rir: x.rir, segundos: x.segundos })),
    skips: skips.results.map((x) => ({ exerciseId: x.exercise_id, reason: x.reason })),
    rest: rest ? { until: rest.fire_at } : null,
  });
});

// Histórico de sessões (aba Histórico), paginado por `before` = started_at da última recebida.
on("GET", "/api/sessions", async (req, env, _p, u) => {
  const q = new URL(req.url).searchParams;
  const before = q.get("before") ? Number(q.get("before")) : null;
  if (before != null && !Number.isFinite(before)) throw new HttpError(400, "before inválido");
  const limit = Math.min(Math.max(Number(q.get("limit") ?? 20) || 20, 1), 50);
  const { results } = await env.DB.prepare(`SELECT s.id, s.date, s.started_at, s.finished_at, s.closed_by, json_extract(s.plan, '$.name') AS name, s.summary,
      (SELECT COUNT(*) FROM set_log l WHERE l.user_id = s.user_id AND l.session_id = s.id) AS sets,
      (SELECT COALESCE(SUM(l.kg * l.reps), 0) FROM set_log l WHERE l.user_id = s.user_id AND l.session_id = s.id) AS volume
    FROM session s WHERE s.user_id = ?1 AND (?2 IS NULL OR s.started_at < ?2) ORDER BY s.started_at DESC LIMIT ?3`).bind(u.id, before, limit)
    .all<{ id: string; date: string; started_at: number; finished_at: number | null; closed_by: string | null; name: string | null; summary: string | null; sets: number; volume: number }>();
  const sessions = results.map((r) => ({ id: r.id, date: r.date, startedAt: r.started_at, finishedAt: r.finished_at, closedBy: r.closed_by, name: r.name, sets: r.sets, volume: Math.round(r.volume),
    prs: parse<{ prs?: unknown[] } | null>(r.summary, null)?.prs ?? [] }));
  return json({ sessions, next: results.length === limit ? results[results.length - 1].started_at : null });
});

on("DELETE", "/api/sessions/:id/sets/:exerciseId/:setNo", async (_req, env, p, u) => {
  const n = Number(p.setNo);
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new HttpError(400, "setNo fora de 1..12");
  // #123 dia feito não trava correção: apaga também em sessão terminada (e refaz o resumo dela)
  const r = await env.DB.prepare("DELETE FROM set_log WHERE user_id = ?1 AND session_id = ?2 AND exercise_id = ?3 AND set_no = ?4").bind(u.id, p.id, exId(p.exerciseId), n).run();
  const summary = r.meta.changes > 0 ? await resumirSeTerminada(env, u.id, p.id) : null;
  return json({ ok: true, removed: r.meta.changes > 0, ...(summary ? { summary } : {}) });
});
// #123 tirar um exercício registrado da sessão (mesmo terminada): séries, "não fiz" e o item do plano dela
on("DELETE", "/api/sessions/:id/exercises/:exerciseId", async (_req, env, p, u) => json(await removerExercicio(env, u.id, p.id, exId(p.exerciseId))));
// #123 cancelar o treino começado: descarta sessão, séries, cronômetro e push de descanso; o dia volta a pendente
on("DELETE", "/api/sessions/:id", async (_req, env, p, u) => json(await cancelarSessao(env, u.id, p.id)));

// Descanso: o app avisa "acaba em N s" e o cron de 1 min manda o Web Push se a tela estiver bloqueada.
on("PUT", "/api/sessions/:id/rest", async (req, env, p, u) => {
  const b = await readJson<Record<string, unknown>>(req, 1024);
  const seconds = int(b.seconds, "seconds", 1, 900)!, fireAt = Date.now() + seconds * 1000;
  const r = await env.DB.prepare(`INSERT INTO rest_timer (user_id, session_id, fire_at, sent_at)
    SELECT ?1, ?2, ?3, NULL WHERE EXISTS (SELECT 1 FROM session WHERE user_id = ?1 AND id = ?2 AND finished_at IS NULL)
    ON CONFLICT(user_id) DO UPDATE SET session_id = ?2, fire_at = ?3, sent_at = NULL`).bind(u.id, p.id, fireAt).run();
  return json({ ok: true, scheduled: r.meta.changes > 0, push: pushEnabled(env) });
});
on("DELETE", "/api/sessions/:id/rest", async (_req, env, p, u) => {
  await env.DB.prepare("DELETE FROM rest_timer WHERE user_id = ?1 AND session_id = ?2").bind(u.id, p.id).run();
  return json({ ok: true });
});

// Histórico de um exercício (séries por sessão, da mais recente para trás) e as últimas sessões de vários de uma vez.
// #248 Academia: `gymId=<id>` ou `semAcademia=1` filtra por lugar (só vale em máquina e polia; halter, barra e peso do corpo
// têm um histórico só). Sem nenhum dos dois: todas as academias, cada sessão com o seu gymId.
const lugarDe = (q: URLSearchParams): { gymId: string | null } | undefined => {
  const g = q.get("gymId");
  if (g) return { gymId: gymId(g) };
  return q.get("semAcademia") === "1" ? { gymId: null } : undefined;
};
on("GET", "/api/exercises/:id/history", async (req, env, p, u) => {
  const q = new URL(req.url).searchParams;
  const before = q.get("before") ? Number(q.get("before")) : null;
  if (before != null && !Number.isFinite(before)) throw new HttpError(400, "before inválido");
  const limit = Math.min(Math.max(Number(q.get("limit") ?? 10) || 10, 1), 30);
  const ex = exId(p.id), lugar = lugarDe(q), { locais } = await porLocalDe(env, u.id, [ex]), porLocal = locais.has(ex);
  const sessions = await exerciseHistory(env, u.id, ex, before, limit, porLocal ? lugar : undefined);
  return json({ exerciseId: p.id, porLocal, sessions, next: sessions.length === limit ? sessions[sessions.length - 1].startedAt : null });
});
on("GET", "/api/history/last", async (req, env, _p, u) => {
  const q = new URL(req.url).searchParams;
  const ids = [...new Set((q.get("ids") ?? "").split(",").filter(Boolean))];
  if (!ids.length || ids.length > 20) throw new HttpError(400, "ids: de 1 a 20 exercícios");
  const n = Math.min(Math.max(Number(q.get("n") ?? 5) || 5, 1), 10);
  const before = q.get("before") ? Number(q.get("before")) : null;
  if (before != null && !Number.isFinite(before)) throw new HttpError(400, "before inválido");
  const { history, outra } = await historicoUltimas(env, u.id, ids.map(exId), before, n, lugarDe(q)); // uma consulta para todos os exercícios
  return json({ history, outra });
});

// Web Push: chave pública (null = push desligado no servidor) e assinatura do aparelho.
on("GET", "/api/push/key", async (_req, env) => json({ publicKey: pushEnabled(env) ? env.VAPID_PUBLIC_KEY : null }));
on("POST", "/api/push/subscribe", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req, 4 * 1024);
  if (!validEndpoint(b.endpoint)) throw new HttpError(400, "endpoint de push não aceito");
  const p256dh = str(b.p256dh, "p256dh", 200)!, auth = str(b.auth, "auth", 100)!;
  if (!/^[A-Za-z0-9_-]+$/.test(p256dh) || !/^[A-Za-z0-9_-]+$/.test(auth)) throw new HttpError(400, "chaves inválidas");
  // Limite de 5 aparelhos por conta, atômico: o INSERT só entra se o endpoint já é da conta (atualiza) ou se há vaga.
  const ins = await env.DB.prepare(`INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5
    WHERE EXISTS (SELECT 1 FROM push_subscription WHERE user_id = ?1 AND endpoint = ?2)
       OR (SELECT COUNT(*) FROM push_subscription WHERE user_id = ?1) < 5
    ON CONFLICT(user_id, endpoint) DO UPDATE SET p256dh = ?3, auth = ?4`)
    .bind(u.id, b.endpoint, p256dh, auth, Date.now()).run();
  if (!ins.meta.changes) throw new HttpError(409, "até 5 aparelhos com aviso; remova um");
  // aparelho compartilhado: o endpoint passa a ser desta conta; some das outras (não recebem push do aparelho alheio)
  await env.DB.prepare("DELETE FROM push_subscription WHERE endpoint = ?2 AND user_id <> ?1").bind(u.id, b.endpoint).run();
  return json({ ok: true }, 201);
});
on("DELETE", "/api/push/subscribe", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
  const r = await env.DB.prepare("DELETE FROM push_subscription WHERE user_id = ?1 AND endpoint = ?2").bind(u.id, str(b.endpoint, "endpoint", 700)).run();
  return json({ ok: true, removed: r.meta.changes > 0 });
});

// Cardio: tipo, minutos, intensidade, distância opcional. Conta no resumo da semana e no histórico.
on("POST", "/api/cardio", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req, 4 * 1024);
  const type = str(b.type, "type", 60)!, minutes = int(b.minutes, "minutes", 1, 300)!, intensity = oneOf(b.intensity, "intensity", Object.keys(INTENSITIES) as Intensity[]);
  const km = num(b.distanceKm, "distanceKm", 0.1, 200, false);
  const bad = checkCardio({ type, minutes, intensity, distanceKm: km });
  if (bad) throw new HttpError(400, bad);
  const cid = id();
  await env.DB.batch([env.DB.prepare("INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, distance_km, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")
    .bind(u.id, cid, date(b.date), type, minutes, intensity, km, Date.now()), ...marcarEnvio(env, u.id, u.envio, cid)]);
  return json({ id: cid, name: CARDIO_BY_ID[type].nm }, 201);
});
on("GET", "/api/cardio", async (req, env, _p, u) => {
  const q = new URL(req.url).searchParams;
  const from = q.get("from") ? date(q.get("from"), "from") : null, to = q.get("to") ? date(q.get("to"), "to") : null;
  const limit = Math.min(Math.max(Number(q.get("limit") ?? 60) || 60, 1), 200);
  const { results } = await env.DB.prepare("SELECT id, date, type, minutes, intensity, distance_km FROM cardio_log WHERE user_id = ?1 AND (?2 IS NULL OR date >= ?2) AND (?3 IS NULL OR date <= ?3) ORDER BY date DESC, created_at DESC LIMIT ?4")
    .bind(u.id, from, to, limit).all<{ id: string; date: string; type: string; minutes: number; intensity: string; distance_km: number | null }>();
  return json({ cardio: results.map(cardioOut) });
});
on("DELETE", "/api/cardio/:id", async (_req, env, p, u) => {
  const r = await env.DB.prepare("DELETE FROM cardio_log WHERE user_id = ?1 AND id = ?2").bind(u.id, p.id).run();
  if (!r.meta.changes) throw new HttpError(404, "registro não encontrado");
  return json({ ok: true });
});

on("POST", "/api/pains", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  return json(await upsertPain(env, u.id, b, u.envio), 201);
});
on("POST", "/api/pains/:id/resolve", async (_req, env, p, u) => {
  const r = await env.DB.prepare("UPDATE pain SET resolved_at = ?2 WHERE id = ?1 AND user_id = ?3").bind(p.id, Date.now(), u.id).run();
  if (!r.meta.changes) throw new HttpError(404, "dor não encontrada");
  return json({ ok: true });
});

on("POST", "/api/inbox", async (req, env, _p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  const textF = textoLivre(str(b.text, "text", 2000)!, 2000, await contaPii(env, u.id))!, text = textF.texto; // #166 #231 dado pessoal sai antes de gravar e da IA
  const auto = classify(text), acao = acaoDoPedido(text, b.promptId);
  const preset = PROMPTS.find((x) => x.id === b.promptId);
  const tier = (b.tier ? oneOf(b.tier, "tier", TIERS) : preset?.tier ?? auto.tier) as Tier;
  const iid = id();
  await env.DB.batch([env.DB.prepare("INSERT INTO inbox (user_id, id, created_at, text, action, tier) VALUES (?6, ?1, ?2, ?3, ?4, ?5)")
    .bind(iid, Date.now(), text, acao, tier, u.id), ...marcarEnvio(env, u.id, u.envio, iid)]);
  // #66 Cerebro: a regra responde na hora quando dá (ex.: "qual meu treino de hoje"); a API paga, se ligada, só gera/ajusta
  // treino; senão o pedido fica na fila para o Claude (rotina na nuvem ou conector). Sem `date`, vale o dia de São Paulo.
  const hoje = isDate(b.date) ? b.date : new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const r = await responderNaCaixa(env, u.id, { id: iid, texto: text, acao, hoje });
  return json({ id: iid, tier, action: acao, ...(r ? { status: "respondido", response: r.response, change: r.change, cerebro: r.cerebro } : { status: "pendente" }), ...campoPii(textF) }, 201);
});
on("POST", "/api/inbox/:id/status", async (req, env, p, u) => {
  const b = await readJson<Record<string, unknown>>(req);
  const r = await env.DB.prepare("UPDATE inbox SET status = ?2 WHERE id = ?1 AND user_id = ?3").bind(p.id, oneOf(b.status, "status", ["aplicado", "descartado"] as const), u.id).run();
  if (!r.meta.changes) throw new HttpError(404, "pedido não encontrado");
  return json({ ok: true });
});

// Comida (registros, refeições salvas, metas adaptativas) e transcrição de voz: ver comida.ts
registerComida(on);
registerPersonalizados(on);
// Home de evolução (#29): ver home.ts
registerHome(on);
// #147 Evolução por período (até 12 meses por consulta): ver evolucao.ts
registerEvolucao(on);
// #397 Preferência de aparência por conta (tema, modo, vidro, gráficos): ver aparencia.ts
registerAparencia(on);
// #678 Clipes do catálogo, iguais para todas as contas (ADR-0023): ver midia-catalogo.ts
registerMidiaCatalogo(on);
// #377 Medição de uso (contagem agregada sem id; detalhado só com opt-in): ver uso.ts
registerUso(on);
// Claude no app (#30): status da fila e memória do Claude: ver mcp-chat.ts
registerClaude(on);
// Conta própria (#54): aparelhos, sair de todos, passkeys, códigos de recuperação, pessoas e convites: ver auth-conta.ts
registerConta(on);
// #616 direitos do titular: o pedido que apaga (pedir, confirmar, desfazer): ver titular.ts
registerTitular(on);
registerTitularDados(on); // #619
registerCanal(on); // #621
// #88 chaves de API próprias (cofre cifrado, step-up, teto e rate limit): ver chaves.ts
registerChaves(on);
// #134 histórico do Chat (conversas por conta): ver conversas.ts
registerConversas(on);
registerEspelhoSemanal(on); // #216 token do espelho (Conta), faixa e aviso do push no staging

// Mídia do SEU aparelho → R2 privado, sob o prefixo da conta. Upload passa pelo Worker (simples, valida tipo e tamanho).
// Mídia de aparelho (equipmentId) exige o lugar (gymId) e o lugar tem que ser desta conta.
/** F-11 (#252): interruptor da mídia de aparelho. Começa na constante do core; o objeto existe só para os testes religarem. */
export const midiaAparelho = { ativa: MIDIA_APARELHO_ATIVA };
export async function uploadMedia(req: Request, env: Env, uid: string, envio?: Envio, hora = Date.now()): Promise<Response> {
  if (!env.MEDIA) throw new HttpError(501, "R2 não configurado");
  const url = new URL(req.url);
  const mime = (req.headers.get("Content-Type") ?? "").split(";")[0];
  const kind = MEDIA_MIME[mime];
  if (!kind) throw new HttpError(415, "use jpeg/png/webp/mp4/webm/mov");
  const len = tamanhoDeclarado(req, MAX_MEDIA);
  if (!len) throw new HttpError(413, "até 20 MB (vídeo de 10–15 s)");
  const q = (k: string, max = 80) => str(url.searchParams.get(k), k, max, false);
  const equipmentId = q("equipmentId"), exerciseId = q("exerciseId"), gid = q("gymId", 40), note = (await limpador(env, uid)).texto(q("note", 300), 300); // #231
  // Stand-by até a F-12 (#253): recusa envio NOVO de mídia de aparelho; o que já foi enviado continua guardado e legível.
  if (equipmentId && !midiaAparelho.ativa) throw new HttpError(403, MIDIA_APARELHO_PAUSADA_MSG, "midia_aparelho_pausada");
  if (equipmentId && !Object.prototype.hasOwnProperty.call(EQUIPMENT_BY_ID, equipmentId)) throw new HttpError(400, "equipmentId inválido");
  if (equipmentId && !gid) throw new HttpError(400, "gymId obrigatório para mídia de aparelho");
  if (gid) {
    const g = await getGymRow(env, uid, gid);
    if (!g || g.deleted_at != null) throw new HttpError(404, "lugar não encontrado");
  }
  // #56: cota do app inteiro (95% do grátis para uploads) antes de ler o corpo (o Content-Length grande já saiu com 413 acima)
  await exigirCotaGlobal(env);
  // Corpo inteiro na memória (≤ 20 MB): tamanho real, tipo real (magic bytes) e cota da conta pelo que chegou de fato.
  const body = await lerBytesLimitado(req, len); // #740 passou do declarado: 413 sem ler o resto
  if (!body.length) throw new HttpError(413, "arquivo grande demais");
  if (!tipoConfere(mime, body)) throw new HttpError(415, COTA_MSG.tipo, "tipo_falso");
  const limite = await exigirCotaConta(env, uid, body.length);
  await imprimirArquivo(envio, body); // #740
  const mid = id(), key = `${mediaPrefix(uid)}media/${new Date().toISOString().slice(0, 7)}/${mid}`;
  const obj = await env.MEDIA.put(key, body, { httpMetadata: { contentType: mime } });
  if (!obj) throw new HttpError(500, "não deu para guardar o arquivo");
  try {
    // A condição no INSERT reserva atomicamente o espaço da conta e a vaga antes da trava global se dois envios couberam na
    // leitura inicial (#285: 9.499 → 9.500, nunca 9.501). Bytes e a escrita contada entram no mesmo batch: tudo ou nada.
    const now = Date.now();
    const [reserva, inserida] = await env.DB.batch([
      lerReserva(env, uid, body.length, limite, now),
      inserirMidiaReservada(env, uid, body.length, limite, now, { id: mid, kind, key, mime, equipmentId, exerciseId, gymId: gid, note, hora }),
      ...somarBytesR2(env, uid, mid, now),
      somarEscritaDoUpload(env, uid, mid, now),
      ...marcarEnvio(env, uid, envio, mid, "media"),
    ]);
    if (!inserida.results.length) {
      if (categoriasAntes(await cortesDaConta(env, uid), hora).includes("midia")) throw apagadaNoMeio("midia"); // #646 apagou enquanto a foto subia: o arquivo sai abaixo
      const r = reserva.results[0] as { cabe_conta: number; fora_trava: number } | undefined;
      if (!r?.fora_trava || limite === null) throw new HttpError(429, COTA_MSG.global, "cota_global");
      throw new HttpError(429, COTA_MSG.conta(limite), "cota_conta");
    }
  } catch (e) {
    // #350 batch comitado e resposta perdida: a linha existe, então o arquivo fica e o envio valeu (sem duplicar no reenvio)
    if (await descartarEnvio(env, uid, mid, key)) return json({ id: mid, kind }, 201);
    throw e; // o erro original segue (falhar ao apagar o arquivo não o troca)
  }
  return json({ id: mid, kind }, 201);
}
export { ORFAOS }; // #350 marcadores de órfão (definido em db.ts, junto do prefixo da conta)
/** Depois de um batch do upload que falhou: confere a linha antes de apagar o arquivo. Devolve true se a mídia está guardada.
 *  Linha ausente → apaga do R2; se apagar falhar ou não der para conferir a linha, deixa um marcador para o cron reconciliar.
 *  Log só com o nome do erro (nada de chave, conta ou conteúdo). */
async function descartarEnvio(env: Env, uid: string, mid: string, key: string): Promise<boolean> {
  let existe: boolean | null = null;
  try { existe = !!(await env.DB.prepare("SELECT 1 AS ok FROM media WHERE user_id = ?1 AND id = ?2").bind(uid, mid).first()); }
  catch (e) { console.error("media_conferir", e instanceof Error ? e.name : "erro"); }
  if (existe) return true;
  if (existe === false) {
    try { await env.MEDIA!.delete(key); return false; } catch (e) { console.error("r2_orfao", e instanceof Error ? e.name : "erro"); }
  }
  try { await env.MEDIA!.put(ORFAOS + key, new Uint8Array(0)); } catch (e) { console.error("r2_orfao_marca", e instanceof Error ? e.name : "erro"); }
  return false;
}
/** #350 Cron de hora em hora: para cada marcador, apaga o arquivo se a mídia não tem linha (conta tirada da própria chave
 *  `u/<conta>/…`, consulta filtrada por ela) e então o marcador. Se a linha existe, o arquivo fica. Até 100 por rodada. */
export async function reconciliarOrfaos(env: Env): Promise<number> {
  if (!env.MEDIA) return 0;
  const page = await env.MEDIA.list({ prefix: ORFAOS, limit: 100 });
  let apagados = 0;
  for (const o of page.objects) {
    const key = o.key.slice(ORFAOS.length), uid = /^u\/([^/]+)\//.exec(key)?.[1];
    // marcador fora do formato (não deveria existir): só ele sai, nenhum arquivo é apagado
    if (uid && !(await env.DB.prepare("SELECT 1 AS ok FROM media WHERE user_id = ?1 AND r2_key = ?2").bind(uid, key).first())) { await env.MEDIA.delete(key); apagados++; }
    await env.MEDIA.delete(o.key);
  }
  return apagados;
}
on("POST", "/api/media", (req, env, _p, u) => uploadMedia(req, env, u.id, u.envio, u.hora));
on("GET", "/api/media", async (req, env, _p, u) => {
  const url = new URL(req.url);
  const ex = str(url.searchParams.get("exerciseId"), "exerciseId", 80, false);
  const gid = str(url.searchParams.get("gymId"), "gymId", 40, false), eq = str(url.searchParams.get("equipmentId"), "equipmentId", 80, false);
  const { results } = await env.DB.prepare(`SELECT id, kind, equipment_id, exercise_id, gym_id, note, setup, bytes, created_at FROM media
    WHERE user_id = ?4 AND deleted_at IS NULL AND (?1 IS NULL OR exercise_id = ?1) AND (?2 IS NULL OR gym_id = ?2) AND (?3 IS NULL OR equipment_id = ?3)
    ORDER BY created_at DESC LIMIT 100`).bind(ex, gid, eq, u.id).all();
  return json({ media: results });
});
// Com suporte a Range (Safari só toca vídeo se o servidor responder 206).
on("GET", "/api/media/:id", async (req, env, p, u) => {
  if (!env.MEDIA) throw new HttpError(501, "R2 não configurado");
  const row = await env.DB.prepare("SELECT r2_key, mime, bytes FROM media WHERE id = ?1 AND user_id = ?2 AND deleted_at IS NULL").bind(p.id, u.id).first<{ r2_key: string; mime: string; bytes: number }>();
  if (!row) throw new HttpError(404, "não encontrado");
  return servirDoR2(req, env.MEDIA, row, { "Cache-Control": "private, max-age=3600" });
});

/** Assinaturas "MÉTODO /caminho" de todas as rotas (o teste de isolamento confere que cobre todas). */
export const routeSignatures = () => routes.map((r) => `${r.method} ${r.path}`);

const isWrite = (method: string) => method !== "GET" && method !== "HEAD";
/** #360 Conta que a tela tem aberta: o X-Ciclo-Conta; no export, também o ?conta= do link de download (navegação não manda header). */
const contaDaTela = (req: Request, u: AuthUser, path: string) =>
  u.contaEsperada ?? (path === "/api/account/export" ? new URL(req.url).searchParams.get("conta") : null);

/** #740 Com a chave do envio: o que já gravou responde de novo sem gravar. No erro, confere outra vez: um pedido igual pode ter gravado no
 *  meio (o lote deste foi desfeito pela chave repetida) ou este mesmo gravou e falhou depois. */
async function umaVez(req: Request, env: Env, u: AuthUser, rota: string, rodar: (u: AuthUser) => Promise<Response>): Promise<Response> {
  const envio = await lerEnvio(req, u.id, rota);
  if (!envio) return rodar(u);
  const antes = await jaEnviado(req, env, u.id, envio);
  if (antes) return antes;
  try { return await rodar({ ...u, envio }); }
  catch (e) {
    const gravado = await jaEnviado(req, env, u.id, envio).catch((x) => { if (x instanceof HttpError) throw x; return null; }); // outra foto com a mesma chave entrou no meio: 422
    if (gravado) return gravado;
    throw e;
  }
}

export async function handleApi(req: Request, env: Env, u: AuthUser, ctx?: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    // #234 o papel decide a rota: a conta de administração (owner) só usa a própria conta e a administração; a de treino, nada de administração
    if (!rotaPermitida(u.role, `${r.method} ${r.path}`)) return json({ error: motivoRotaRecusada(u.role), code: u.role === "owner" ? "conta_admin" : "so_admin" }, 403);
    // #288 a administração entra só por passkey: a sessão aberta por código de recuperação (ou Google, de antes) só vê a conta e os
    // aparelhos, sai e recadastra a passkey; o Face ID por passkey nesta sessão libera o resto
    if (u.role === "owner" && u.via === "sessao" && !sessaoAdminPorPasskey(u.loginVia, u.reauthVia) && !ROTAS_ADMIN_SEM_PASSKEY.includes(`${r.method} ${r.path}`)
      && !(u.loginVia === "recuperacao" && ROTAS_ADMIN_POR_CODIGO.includes(`${r.method} ${r.path}`))) // #616 ver e desfazer o próprio pedido
      return json({ error: "a conta de administração entra só com a passkey: adicione uma em Conta → Segurança e confirme com o Face ID", code: "admin_passkey" }, 403);
    const upload = r.path === "/api/media" || r.path === "/api/transcribe";
    const uso = r.path === "/api/uso"; // #377 medição: balde próprio (1 lote/min) e não sobe a versão da conta (nada para o app recarregar)
    try {
      // #360 escrita (e o export) da sessão vale só para a conta da tela: outra no cookie (login em outra aba) = 409 conta_mudou,
      // antes do limite e da rota. Sem a conta da tela (cliente antigo, dev local) = sem amarra; o token do MCP não usa /api.
      // #625 também a situação dos envios e a busca de endereço: o aceite de uma conta não libera o dado na tela de outra.
      if (u.via === "sessao" && (isWrite(req.method) || ["/api/account/export", "/api/terceiros", "/api/geocode"].includes(r.path))) exigirMesmaConta(contaDaTela(req, u, r.path), u.id);
      if (isWrite(req.method)) {
        // #202 upload só entra na estimativa global de escritas depois de aceito (recusa por cota/tipo/tamanho não escreve no D1 além do limite por conta)
        const wait = await hitRateLimit(env, u.id, upload ? "upload" : uso ? "uso" : "write", Date.now(), !upload);
        if (wait) return json({ error: "muitas requisições; tente de novo em instantes" }, 429, { "Retry-After": String(wait) });
      }
      const res = await umaVez(req, env, u, `${r.method} ${r.path}`, (quem) => semApagadas(req, env, u.id, (r2, hora) => r.h(r2, env, (m.groups ?? {}) as Record<string, string>, { ...quem, hora }, ctx)));
      // #285 a mídia soma no batch do próprio upload; #350 a transcrição reserva a escrita antes de chamar o provedor (comida.ts)
      // #114 toda escrita aceita sobe a versão da conta (o app confere e recarrega); apagar a conta leva a linha junto
      // #234 a conta de administração não tem dados no app (nada para recarregar)
      if (isWrite(req.method) && res.status < 400 && u.role !== "owner" && !uso && !r.path.startsWith("/api/titular/") && !(req.method === "DELETE" && r.path === "/api/account")) await subirVersaoDepois(env, u.id, ctx);
      return res;
    } catch (e) {
      if (e instanceof HttpError) return e.resposta(e.status >= 500 ? logarErro("api", r.path, e) : undefined); // #452 5xx também leva o id de correlação
      return erroInterno(logarErro("api", r.path, e)); // #452 rota + nome do erro + id de correlação (o id vai na resposta, "código ABC123")
    }
  }
  return json({ error: "rota não encontrada" }, 404);
}
