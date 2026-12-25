// #108 "Gerar treino" num dia sem treino e a revisão assíncrona pela IA (caixa `revisar_treino` ou MCP ciclo_revisar_treino).
// A regra fica no core (treino-gerado.ts). Todo SQL com bind e filtrado por user_id; o uid vem da autenticação.
// Sem chave de API: a revisão roda pela rotina/vigia ou pelo Claude conectado. Com a chave própria (#88/#89), pode rodar na hora.
import {
  ACAO_REVISAR_TREINO, DOWS, LIMITE_LINHAS, JANELA_HISTORICO_DIAS, MUSCLE_IDS, MUSCULOS_DO_PLANO, dataDoPedidoRevisao, entradaTreinoAtual, equipamentoSemAcademia, gerarTreinoProfundo, recusaSemTreino,
  mondayOf, pedidoRevisaoTreino, planoDoDiaGerado, revisarTreinoDia, semBaseParaGerar, weekDates,
} from "@ciclo/core";
import type { DadosHistorico, DayOpts, DayPlan, Dow, EtapaProfunda, MuscleId, PerfilGerador, PlanoCru, PresencaCrua, PuloCru, SerieCrua, SessaoCrua } from "@ciclo/core";
import type { Env } from "./env.ts";
import { EMPTY_MSG, parse, profileFromJson, soForaSql } from "./db.ts";
import { HttpError, date, id } from "./http.ts";
import { today as hojeSP } from "./mcp-tipos.ts";
import { aplicarNaSemana, dayAction, getWeek } from "./semana.ts";
import { entradaGeradorSalva } from "./gerador.ts";
import { limpador } from "./texto-livre.ts";

const dowDe = (d: string) => DOWS[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7] as Dow;

const salvar = (env: Env, uid: string, d: string, gymId: string | null, plan: DayPlan) =>
  env.DB.prepare("INSERT INTO day_plan (user_id, date, gym_id, plan, source, created_at) VALUES (?1, ?2, ?3, ?4, 'claude', ?5) ON CONFLICT(user_id, date) DO UPDATE SET gym_id = ?3, plan = ?4, source = 'claude', created_at = ?5")
    .bind(uid, d, gymId, JSON.stringify(plan), Date.now());

// ---------- #605 geração profunda: tudo numa leitura ----------
const addDias = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
type GymRow = { id: string; equipment: string };

/** Tudo o que o gerador profundo usa, num único DB.batch (número fixo de consultas, não cresce com o histórico).
 *  Todas com bind e filtradas pelo user_id da sessão; janela de 28 dias e teto de linhas por tabela. */
async function lerDados(env: Env, uid: string, d: string, t: string) {
  const desde = addDias(t, -(JANELA_HISTORICO_DIAS - 1)), fimSemana = weekDates(mondayOf(t))[6];
  const q = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(uid, ...a);
  const L = LIMITE_LINHAS;
  const [pf, gy, dor, sl, se, dp, sk, at] = await env.DB.batch([
    q("SELECT data FROM profile WHERE user_id = ?1"),
    q("SELECT id, equipment FROM gym WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY sort, created_at"),
    q("SELECT region, intensity, context, exercicios FROM pain WHERE user_id = ?1 AND resolved_at IS NULL ORDER BY created_at DESC LIMIT 100"),
    q(`SELECT s.date, l.exercise_id, l.muscle, l.kg, l.reps, l.rir, l.created_at FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id
      WHERE l.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 ORDER BY l.created_at DESC LIMIT ?4`, desde, t, L.series),
    q(`SELECT s.date, s.started_at, s.finished_at, s.closed_by, ${soForaSql("?5")} AS so_fora FROM session s WHERE s.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 ORDER BY s.started_at DESC LIMIT ?4`, desde, t, L.sessoes, JSON.stringify(MUSCULOS_DO_PLANO)),
    q("SELECT date, source, plan FROM day_plan WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND date <> ?4 AND source IN ('claude', 'manual') ORDER BY date DESC LIMIT ?5", desde, fimSemana, d, L.planos),
    q(`SELECT s.date, k.exercise_id FROM exercise_skip k JOIN session s ON s.user_id = k.user_id AND s.id = k.session_id
      WHERE k.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 ORDER BY k.created_at DESC LIMIT ?4`, desde, t, L.pulos),
    q("SELECT date, status FROM attendance WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 ORDER BY date DESC LIMIT ?4", desde, t, L.presenca),
  ]);
  const rows = <T>(r: { results?: unknown[] }) => (r.results ?? []) as T[];
  const dados: DadosHistorico = {
    series: rows<SerieCrua>(sl), sessoes: rows<SessaoCrua>(se), planos: rows<PlanoCru>(dp), pulos: rows<PuloCru>(sk), presenca: rows<PresencaCrua>(at),
  };
  return { json: rows<{ data: string }>(pf)[0]?.data ?? null, gyms: rows<GymRow>(gy), dores: rows<{ region: string; intensity: number; context: string | null; exercicios: string | null }>(dor), dados };
}

/** #605 respostas do "Gerar outro" que viram restrição extra do gerador profundo */
type Restricoes = Pick<DayOpts, "ocupados" | "estilo" | "leve" | "adiantar">;

/** Entrada do gerador profundo a partir da leitura única (sem novas consultas). `x` = respostas do "Gerar outro". */
function entradaProfunda(l: Awaited<ReturnType<typeof lerDados>>, d: string, x: Restricoes = {}): { perfil: PerfilGerador; gymId: string | null } {
  const profile = profileFromJson(l.json);
  if (!profile || semBaseParaGerar(profile, l.gyms.length)) throw new HttpError(409, EMPTY_MSG.sem_perfil);
  const wanted = profile.dayGym?.[dowDe(d)];
  const gym = l.gyms.find((g) => g.id === wanted) ?? l.gyms[0] ?? null;
  // #105 o que já está salvo é saneado (nunca 400); #604 a saúde (gestação etc.) entra: avisos e o cuidado na etapa
  const e = entradaGeradorSalva({ sex: profile.sex, level: profile.level, minutes: profile.minutes, daysUsual: profile.daysUsual, daysTarget: profile.daysTarget, pains: l.dores, saude: profile.saude });
  const equip = gym ? parse<string[]>(gym.equipment, []) : equipamentoSemAcademia(profile as { equipamentos?: unknown });
  const ta = entradaTreinoAtual(profile);
  const goal = (profile as { goal?: { id?: unknown } }).goal;
  return {
    gymId: gym?.id ?? null,
    perfil: {
      sexo: e.sexo, nivel: e.nivel, prioridades: profile.priorities, equipamentos: equip.filter((q) => !x.ocupados?.includes(q)),
      dias: e.dias, diasMeta: e.diasMeta, minutos: e.minutos, dores: e.dores, saude: e.saude, evitar: profile.avoid, pinned: profile.pinned, familiar: ta.familiar,
      prefs: x.estilo ? (Object.fromEntries(MUSCLE_IDS.map((m) => [m, x.estilo])) as Record<MuscleId, "livre" | "maquina">) : profile.prefs,
      objetivo: typeof goal?.id === "string" ? goal.id : null, adiantar: x.adiantar ?? null,
    },
  };
}

/** Lê, gera e grava. "Gerar treino" é pedido explícito: substitui o plano do dia de qualquer source. Idempotente por
 *  user_id + date no que importa: o pedido de revisão só entra se a gravação aconteceu e não há outro pendente do mesmo dia.
 *  Sem gravação confirmada, erro (nunca devolve etapas de um treino que não ficou salvo). */
async function gerarEGravar(env: Env, uid: string, d: string, t: string, x: Restricoes = {}, aplicar = true): Promise<{ etapas: EtapaProfunda[]; plan: DayPlan }> {
  const l = await lerDados(env, uid, d, t);
  const { perfil, gymId } = entradaProfunda(l, d, x);
  const r = gerarTreinoProfundo({ perfil, dia: d, hoje: t, usuario: uid, dados: l.dados }, { leve: x.leve });
  if (!r.treino) throw new HttpError(409, recusaSemTreino(perfil.dores));
  const pedido = pedidoRevisaoTreino(d, r.treino);
  const prefixo = `[${ACAO_REVISAR_TREINO} ${d}]`;
  const plan: DayPlan = { ...planoDoDiaGerado(r.treino.dia, "pendente"), ...(r.leve || x.leve ? { leve: true } : {}) };
  const [gravou] = await env.DB.batch([
    salvar(env, uid, d, gymId, plan),
    env.DB.prepare(`INSERT INTO inbox (user_id, id, created_at, text, action, tier) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() > 0
      AND NOT EXISTS (SELECT 1 FROM inbox WHERE user_id = ?1 AND action = ?5 AND status = 'pendente' AND substr(text, 1, ?7) = ?8)`)
      .bind(uid, id(), Date.now(), pedido.texto, ACAO_REVISAR_TREINO, pedido.tier, prefixo.length, prefixo),
  ]);
  if (!(gravou as { meta?: { changes?: number } } | undefined)?.meta?.changes) throw new Error("day_plan sem gravação");
  if (aplicar) await aplicarNaSemana(env, uid, t);
  return { etapas: r.etapas, plan };
}

export const ERRO_GERAR = "Não deu para gerar agora. Tente de novo.";

/** "Gerar treino" (só por toque, nunca ao abrir a tela): dia desta semana, de hoje em diante, sem treino salvo nem feito.
 *  #605 gera com o histórico real; a geração e a gravação rodam numa promessa registrada no ctx.waitUntil (e esperada): sair do
 *  app no meio não perde o treino. Devolve a semana e as 6 etapas do gerador profundo ({ week, etapas }). */
export async function gerarTreinoDoDia(env: Env, uid: string, dia: string, hoje: string, ctx?: { waitUntil(p: Promise<unknown>): void }) {
  const d = date(dia), t = date(hoje, "today");
  // o `today` vem do aparelho: aceita só ±1 dia do relógio do servidor (fuso de São Paulo)
  if (Math.abs(Date.parse(t) - Date.parse(hojeSP())) > 864e5) throw new HttpError(400, "today: data do aparelho fora do dia atual");
  if (d < t || !weekDates(mondayOf(t)).includes(d)) throw new HttpError(400, "Gerar treino só para dias desta semana, de hoje em diante");
  // sem treino = folga na semana (nem planejado, nem salvo pelo Chat/à mão, nem feito)
  const w = await getWeek(env, uid, t);
  const dw = w.week?.days.find((x) => x.date === d);
  if (!w.week) throw new HttpError(409, w.message ?? EMPTY_MSG.sem_perfil);
  if (!dw || dw.kind !== "folga" || (dw.status !== "livre" && dw.status !== "folga")) throw new HttpError(409, "Esse dia já tem treino: abra pelo Ver");
  const etapas = await rodarGeracao(env, uid, d, t, {}, ctx); // antes de ler a semana: ela tem de trazer o treino gravado
  return { ...(await getWeek(env, uid, t)), etapas };
}

/** A geração e a gravação numa promessa registrada no ctx.waitUntil (e esperada). Erro inesperado → 503 em português. */
async function rodarGeracao(env: Env, uid: string, d: string, t: string, x: Restricoes, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<EtapaProfunda[]> {
  return emSegundoPlano(gerarEGravar(env, uid, d, t, x).then((r) => r.etapas), ctx);
}
async function emSegundoPlano<T>(trabalho: Promise<T>, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<T> {
  ctx?.waitUntil(trabalho.catch(() => null));
  try { return await trabalho; } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(503, ERRO_GERAR, "gerar_falhou", undefined, true); // o erro original não vai para o log (pode ter dado da pessoa)
  }
}

/** #605 "Gerar outro treino" (action "outro"): o caminho da semana valida as 4 respostas, guarda-as no dia e substitui o
 *  treino salvo; depois o gerador profundo (mesma leitura única, waitUntil e gravação) monta o dia com elas como restrição
 *  (aparelhos ocupados fora, estilo, mais leve, músculo a adiantar). Devolve { week, etapas }. */
export async function outroTreinoDoDia(env: Env, uid: string, dia: string, b: Record<string, unknown>, ctx?: { waitUntil(p: Promise<unknown>): void }) {
  const d = date(dia), t = date(b.today, "today");
  if (d < t || !weekDates(mondayOf(t)).includes(d)) throw new HttpError(400, "Gerar outro só para dias desta semana, de hoje em diante");
  // a semana valida as respostas (400), guarda no dia e substitui o salvo; o profundo grava o dia e a versão nova nasce com ele
  let etapas: EtapaProfunda[] = [];
  const r = await emSegundoPlano(dayAction(env, uid, d, b, {
    gerarDia: async (day, today, o) => {
      const g = await gerarEGravar(env, uid, day, today, { ocupados: o.ocupados, estilo: o.estilo, leve: o.leve, adiantar: o.adiantar }, false);
      etapas = g.etapas;
      return g.plan;
    },
  }), ctx);
  return { ...r, etapas };
}

/** Dias com revisão pendente (o MCP lê antes de revisar). */
export async function revisoesPendentes(env: Env, uid: string, d?: string) {
  const rows = (await env.DB.prepare("SELECT id, text, created_at FROM inbox WHERE user_id = ?1 AND action = ?2 AND status = 'pendente' ORDER BY created_at LIMIT 20")
    .bind(uid, ACAO_REVISAR_TREINO).all<{ id: string; text: string }>()).results;
  const out = [];
  for (const r of rows) {
    const dia = dataDoPedidoRevisao(r.text);
    if (!dia || (d && dia !== d)) continue;
    const row = await env.DB.prepare("SELECT plan FROM day_plan WHERE user_id = ?1 AND date = ?2").bind(uid, dia).first<{ plan: string }>();
    const plan = parse<DayPlan | null>(row?.plan, null);
    if (plan?.revisao !== "pendente") continue;
    out.push({ pedido: r.id, date: dia, motivo: "gerado pelo app (determinístico); falta a revisão da IA", itens: plan.items.map((i) => ({ id: i.exerciseId, nm: i.nm, sets: i.sets })), regras: r.text.split("\n").slice(0, 3).join(" ") });
  }
  return out;
}

/** Aplica a revisão da IA a um dia gerado. Válida → o treino revisado; inválida ou sem itens → fica o do app.
 *  Tira o selo "revisão pendente" e resolve o pedido `revisar_treino` daquele dia. */
export async function revisarTreino(env: Env, uid: string, dia: string, itens: unknown, hoje: string, resposta = "Revisão aplicada", jaFiltrada = false) {
  const d = date(dia);
  const row = await env.DB.prepare("SELECT plan, gym_id, source FROM day_plan WHERE user_id = ?1 AND date = ?2").bind(uid, d).first<{ plan: string; gym_id: string | null; source: string }>();
  const atual = parse<DayPlan | null>(row?.plan, null);
  // editado à mão depois de gerado: vale a escolha do dono (o selo pode ter ficado no plano editado)
  if (!atual || atual.revisao !== "pendente" || row?.source === "manual") throw new HttpError(404, "nenhum treino gerado com revisão pendente nesse dia");
  // #364 a resposta da IA vai para a caixa: filtrada aqui, para todo chamador (ciclo_revisar_treino não filtrava)
  // #371 menos quando quem chama já filtrou (ciclo_responder_pedido)
  if (!jaFiltrada) resposta = (await limpador(env, uid)).ia(resposta, 1200);
  // #604 a revisão confere contra os mesmos limites do profundo (minutos do histórico, dores, desconto da semana)
  const t = date(hoje, "today");
  const l = await lerDados(env, uid, d, t);
  const g = gerarTreinoProfundo({ perfil: entradaProfunda(l, d).perfil, dia: d, hoje: t, usuario: uid, dados: l.dados }).treino;
  const r = g ? revisarTreinoDia(g, itens) : { dia: null, fonte: "deterministica" as const, violacoes: [{ codigo: "perfil", msg: "o perfil mudou: não deu para conferir a revisão" }] };
  const plan = r.fonte === "ia" && r.dia ? planoDoDiaGerado(r.dia, "revisada") : { ...atual, revisao: "mantida" as const, why: [atual.why[0], "A IA revisou e ficou a versão do app."] };
  const change = { revisao: r.fonte === "ia" ? "revisada" : "mantida", date: d, violacoes: r.violacoes.map((v) => v.msg).slice(0, 10) };
  await env.DB.batch([
    salvar(env, uid, d, row!.gym_id, plan),
    env.DB.prepare("UPDATE inbox SET status = 'respondido', response = ?3, change = ?4, answered_at = ?5, cerebro = 'claude-assinatura' WHERE user_id = ?1 AND action = ?2 AND status = 'pendente' AND substr(text, 1, ?6) = ?7")
      .bind(uid, ACAO_REVISAR_TREINO, resposta, JSON.stringify(change), Date.now(), `[${ACAO_REVISAR_TREINO} ${d}]`.length, `[${ACAO_REVISAR_TREINO} ${d}]`),
  ]);
  await aplicarNaSemana(env, uid, mondayOf(d) === mondayOf(hoje) ? hoje : d);
  return { aplicado: r.fonte === "ia", ...change };
}
