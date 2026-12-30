// #66 Interface Cerebro: o mesmo cérebro para as duas interfaces (o conector no Claude e a aba Chat do app).
// Provedores: regra (grátis, padrão), claude-assinatura (conector + rotina na nuvem; o pedido fica na fila) e
// openai-api (OPCIONAL: só com OPENAI_API_KEY + OPENAI_MAX_USD, só gerar/ajustar treino, teto mensal reservado no D1
// antes de cada chamada, 10 chamadas por conta por dia; com ela ligada, dados de treino e saúde vão para a OpenAI,
// `fetch` direto, sem SDK). Toda saída de IA passa pelo validador do core (hydrate + validateItems via saveCompact);
// fora das regras, é descartada e o pedido segue para o Claude. Todo SQL com bind e por user_id; nada de dado em log.
import {
  OPENAI_COTA_DIA, OPENAI_MAX_SAIDA, ORCAMENTO_RACIOCINIO, configOpenai, custoIaUsd, custoUsd, escolherCerebro, estimarTokens, estimativaPiorUsd, fonteOpenai,
  intencaoRegra, lerSaidaOpenai, mensagensOpenai, mesUtc, parametrosModelo, parametrosOpenaiServidor, recusouModelo, parsePlanoSalvo, planDay, respostaTreinoHoje,
} from "@ciclo/core";
import type { Action, ProvedorId } from "@ciclo/core";
import type { Env } from "./env.ts";
import { buildDayInput, getProfile, weekState } from "./db.ts";
import { ciclo_contexto } from "./mcp-contexto.ts";
import { sha256Hex } from "./auth.ts";
import { contarJanela } from "./limites.ts";
import { saveCompact } from "./mcp.ts";
import { lerTreinoDoDia } from "./semana.ts";
import { RECUSOU, chamarProvedor, comChaveDoUsuario, temChaveAtiva } from "./chaves.ts";
import { limpador } from "./texto-livre.ts";
import { EnvioNegado, buscarTerceiro, podeEnviar } from "./terceiros.ts";

export interface PedidoCaixa { id: string; texto: string; acao: Action; hoje: string }
export interface RespostaCerebro { response: string; change: unknown; cerebro: ProvedorId }
export interface Cerebro { id: ProvedorId; responder(env: Env, uid: string, p: PedidoCaixa): Promise<RespostaCerebro | null> }

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_TIMEOUT_MS = 20_000;

/** Dias que faltam na semana (meta de dias − treinos já feitos), de 1 a 7. */
async function diasRestantes(env: Env, uid: string, hoje: string) {
  const [profile, week] = await Promise.all([getProfile(env, uid), weekState(env, uid, hoje)]);
  const meta = Number((profile as { daysTarget?: number } | null)?.daysTarget) || 4;
  return Math.max(1, Math.min(7, meta - week.sessions.length));
}

/** Treino do dia: o da semana (#121 fonte única: o mesmo do Hoje, da Semana e do Começar); folga/livre = sem exercícios.
 *  Sem semana (conta sem perfil/academia): o calculado na hora, que também fica vazio sem perfil. */
async function treinoDoDia(env: Env, uid: string, hoje: string) {
  const t = await lerTreinoDoDia(env, uid, hoje, hoje);
  if (t) return t.plan ? parsePlanoSalvo(JSON.stringify(t.plan)) : { name: "Folga", estMinutes: 0, items: [] };
  const bi = await buildDayInput(env, uid, { date: hoje, daysLeft: await diasRestantes(env, uid, hoje) });
  return bi.empty ? null : planDay(bi.input);
}

export const regra: Cerebro = {
  id: "regra",
  async responder(env, uid, p) {
    if (intencaoRegra(p.texto) !== "treino_hoje") return null;
    return { response: respostaTreinoHoje(await treinoDoDia(env, uid, p.hoje)), change: null, cerebro: "regra" };
  },
};

/** A assinatura do Claude não responde na hora: o pedido fica na fila para a rotina na nuvem ou o conector (ciclo_chat_pendentes). */
export const claudeAssinatura: Cerebro = { id: "claude-assinatura", responder: async () => null };

const PEDIDO_DA_ACAO: Partial<Record<Action, "trocar" | "tempo" | "gerar">> = {
  trocar_exercicio: "trocar", academia_cheia: "trocar", trocar_academia: "trocar", pouco_tempo: "tempo", nao_gostei: "tempo",
  foco_musculo: "gerar", compensatorio: "gerar", novo_bloco: "gerar",
};

export const openaiApi: Cerebro = {
  id: "openai-api",
  async responder(env, uid, p) {
    const cfg = configOpenai(env);
    // #88: a chave da própria pessoa vence; a do dono (OPENAI_API_KEY) é só o padrão opcional do servidor
    const fonte = fonteOpenai({ chaveUsuario: await temChaveAtiva(env, uid, "openai"), servidor: cfg });
    if (!fonte) return null;
    // #625 sem autorização para este envio, nada é montado nem cobrado: o pedido fica na fila
    const destino = { recurso: fonte === "usuario" ? "ia_propria" : "ia_app", operador: "openai" } as const;
    if (!(await podeEnviar(env, uid, destino)).ok) return null;
    // cota diária por conta da chave do dono (além do teto mensal): a chave do contador é o hash do id, nunca o id
    if (fonte === "servidor" && await contarJanela(env, `cerebro:${(await sha256Hex("cerebro:" + uid)).slice(0, 32)}`, { max: OPENAI_COTA_DIA, windowMs: 86_400_000 })) return null;
    // contexto: a fatia do pedido (a mesma do conector) + o treino base calculado pela regra, com IDs e alternativas
    const daysLeft = await diasRestantes(env, uid, p.hoje);
    const bi = await buildDayInput(env, uid, { date: p.hoje, daysLeft });
    if (bi.empty) return null;
    const base = planDay(bi.input);
    const fatia = await ciclo_contexto({ pedido: PEDIDO_DA_ACAO[p.acao] ?? "gerar", date: p.hoje }, env, uid, p.hoje);
    const contexto = { fatia, base: base.items.map((i) => ({ id: i.exerciseId, nm: i.nm, sets: i.sets, reps: i.reps, alts: i.alts })) };
    const messages = mensagensOpenai({ texto: p.texto, acao: p.acao }, contexto);
    let content: unknown = null;
    if (fonte === "usuario") {
      // #88: teto e rate limit da chave da pessoa; a chave só existe dentro deste callback (vai só no Authorization)
      const tokensIn = estimarTokens(JSON.stringify(messages));
      const r = await comChaveDoUsuario(env, uid, "openai", (modelo) => custoIaUsd("openai", modelo, tokensIn, OPENAI_MAX_SAIDA + ORCAMENTO_RACIOCINIO.alto), async (k) => {
        const corpo = { ...parametrosModelo("openai", k.modelo, k.esforco, OPENAI_MAX_SAIDA), messages, response_format: { type: "json_object" } };
        const res = await chamarProvedor(env, uid, OPENAI_URL, { method: "POST", headers: { Authorization: `Bearer ${k.chave}`, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
        if (!res.ok) return recusouModelo("openai", res.status) ? RECUSOU : null;
        const j = res.json as { choices?: { message?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;
        const u = j?.usage;
        return { valor: j?.choices?.[0]?.message?.content ?? null, usdReal: u ? custoIaUsd("openai", k.modelo, u.prompt_tokens ?? 0, u.completion_tokens ?? 0) : null, tokensIn: u?.prompt_tokens, tokensOut: u?.completion_tokens };
      });
      if (!r.ok) return null; // sem cota, sem teto ou erro do provedor: o pedido segue para o Claude
      content = r.valor;
    } else {
      if (!cfg.ligado) return null;
      // reserva o pior caso ANTES de chamar, no próprio UPDATE (atômico: duas chamadas juntas não furam o teto)
      const mes = mesUtc(Date.now());
      const est = Math.ceil(estimativaPiorUsd(cfg.modelo, estimarTokens(JSON.stringify(messages)), OPENAI_MAX_SAIDA) * 1e6);
      const teto = Math.floor(cfg.maxUsd * 1e6);
      const [, reserva] = await env.DB.batch([
        env.DB.prepare("INSERT INTO cerebro_gasto (mes, usd_micro, chamadas) VALUES (?1, 0, 0) ON CONFLICT(mes) DO NOTHING").bind(mes),
        env.DB.prepare("UPDATE cerebro_gasto SET usd_micro = usd_micro + ?2, chamadas = chamadas + 1 WHERE mes = ?1 AND usd_micro + ?2 <= ?3 RETURNING usd_micro").bind(mes, est, teto),
      ]);
      if (!reserva.results?.length) return null; // teto do mês: o pedido segue para o Claude
      try {
        const r = await buscarTerceiro(env, uid, destino, OPENAI_URL, {
          method: "POST", signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
          headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ...parametrosOpenaiServidor(cfg.modelo, OPENAI_MAX_SAIDA), messages, response_format: { type: "json_object" } }),
        });
        const j = (await r.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;
        // acerta a reserva pelo uso real; sem `usage` (ou com erro/timeout) fica cobrada a estimativa de pior caso
        if (j?.usage) {
          const real = Math.ceil(custoUsd(cfg.modelo, j.usage) * 1e6);
          await env.DB.prepare("UPDATE cerebro_gasto SET usd_micro = MAX(0, usd_micro - ?2 + ?3) WHERE mes = ?1").bind(mes, est, real).run();
        }
        if (!r.ok) return null;
        content = j?.choices?.[0]?.message?.content ?? null;
      } catch (e) { // rede, tempo esgotado: a estimativa fica cobrada e o pedido segue para o Claude
        // #625 negado depois da reserva: nada foi enviado, o valor volta ao teto
        if (e instanceof EnvioNegado) await env.DB.prepare("UPDATE cerebro_gasto SET usd_micro = MAX(0, usd_micro - ?2), chamadas = MAX(0, chamadas - 1) WHERE mes = ?1").bind(mes, est).run();
        return null;
      }
    }
    const saida = lerSaidaOpenai(content);
    if (!saida.ok) return null;
    // #355 a resposta também vira o "porquê" do treino salvo (day_plan): o saveCompact filtra e corta no limite do campo
    const change = await saveCompact(env, uid, { itens: saida.value.itens, motivo: saida.value.resposta, date: p.hoje, daysLeft }) as { salvo?: boolean };
    if (!change.salvo) return null; // fora das regras do validador: descartada, fica a versão determinística
    return { response: saida.value.resposta, change, cerebro: "openai-api" };
  },
};

const POR_ID: Record<ProvedorId, Cerebro> = { regra, "claude-assinatura": claudeAssinatura, "openai-api": openaiApi };

/** Tenta os provedores na ordem do core. null = ficou na fila para o Claude (rotina/conector). */
export async function responderNaCaixa(env: Env, uid: string, p: PedidoCaixa): Promise<RespostaCerebro | null> {
  const openai = { ligado: configOpenai(env).ligado || await temChaveAtiva(env, uid, "openai") }; // #88: chave própria liga para a conta
  for (const id of escolherCerebro({ acao: p.acao, texto: p.texto, openai })) {
    const r = await POR_ID[id].responder(env, uid, p).catch(() => null);
    if (r) {
      r.response = (await limpador(env, uid)).ia(r.response); // #231 a resposta pode repetir um nome
      await env.DB.prepare("UPDATE inbox SET status = 'respondido', response = ?3, change = ?4, answered_at = ?5, cerebro = ?6 WHERE id = ?1 AND user_id = ?2 AND status = 'pendente'")
        .bind(p.id, uid, r.response, r.change ? JSON.stringify(r.change) : null, Date.now(), r.cerebro).run();
      return r;
    }
  }
  return null;
}
