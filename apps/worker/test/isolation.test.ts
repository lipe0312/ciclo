// Prova de isolamento: a conta A tenta ler/alterar dados da B em TODAS as rotas /api/* e ferramentas MCP.
// Falha se qualquer query perder o filtro user_id (vazamento de MARCA_B ou mudança no export da B).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT } from "@ciclo/core";
import { ORFAOS, reconciliarOrfaos, routeSignatures } from "../src/api.ts";
import { newMcpToken } from "../src/auth.ts";
import { toolNames } from "../src/mcp.ts";
import { autorizarEnvios, call, executarPedidos, makeEnv, mcp } from "./fakes.ts";
/** #572 Open Food Facts falso durante uma chamada: "não achado", sem rede. */
async function semRede<T>(f: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ status: 0 }), { status: 404 })) as typeof fetch;
  try { return await f(); } finally { globalThis.fetch = real; }
}
import { ORIGEM, contaPorConvite, dono, entrar, envConta } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";
import { ROTAS_ADMIN, ROTAS_SO_ADMIN } from "@ciclo/core";
import { midiaAparelho } from "../src/api.ts";
import { CATALOGO } from "@ciclo/core/consentimento";
midiaAparelho.ativa = true; // F-11 (#252): religada aqui; o stand-by é testado em midia-aparelho-252.test.ts

const D = "2026-11-05", ALL = EQUIPMENT.map((e) => e.id), PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
// uma sessão por conta; a B guarda cargas marcadas (77.5 kg) que NUNCA podem aparecer em respostas da A
const SID_A = "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c5d", SID_B = "9f1e2d3c-4b5a-4c6d-8e7f-0a1b2c3d4e5f", MARK_KG = 77.5;
const profile = (tag: string) => ({ data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 4, prefs: {}, pinned: {}, avoid: [], goal: { statement: `${tag} objetivo` },
  // #95: "Meu treino atual" com a marca no nome da divisão e no exercício livre (o MCP lê; nunca o da outra conta)
  treinoAtual: { divisoes: [{ nome: `${tag} div`, grupos: ["biceps"], exercicios: [{ nome: `${tag} rosca`, grupo: "biceps" }] }] } } });

async function seed(env: any, user: string, tag: string, SID: string, kg: number) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  const ok = async (p: Promise<{ status: number; text: string }>) => { const r = await p; assert.ok(r.status < 300, r.text); return r as any; };
  await ok(c("PUT", "/api/profile", profile(tag)));
  await ok(c("PUT", "/api/gyms/acad1", { name: `${tag} academia`, equipment: ALL }));
  await ok(c("PUT", `/api/checkin/${D}`, { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, note: `${tag} nota` }));
  await ok(c("PUT", `/api/attendance/${D}`, { status: "folga", reason: `${tag} motivo` }));
  await ok(c("PUT", `/api/measurements/${D}`, { armCm: 33 }));
  const plan = (await ok(c("POST", "/api/plan-day", { date: D, daysLeft: 3 }))).data.plan;
  await ok(c("PUT", `/api/day-plan/${D}`, { plan: { ...plan, name: `${tag} plano` }, gymId: "acad1" }));
  await ok(c("POST", "/api/plan-edits", { date: D, edit: { index: 0, sets: 2 } }));
  await ok(c("POST", "/api/sessions", { id: SID, date: D, plan }));
  await ok(c("POST", `/api/sessions/${SID}/sets`, { exerciseId: plan.items[0].exerciseId, setNo: 1, kg, reps: 9 }));
  const ex = plan.items[0].exerciseId as string;
  const exSkip = plan.items[1].exerciseId as string;
  await ok(c("POST", `/api/sessions/${SID}/skip`, { exerciseId: exSkip, reason: "ocupado" }));
  await ok(c("PUT", `/api/sessions/${SID}/rest`, { seconds: 60 }));
  const cardio = (await ok(c("POST", "/api/cardio", { date: D, type: "Running_Treadmill", minutes: 30, intensity: "zona2", distanceKm: 4 }))).data.id;
  const endpoint = `https://fcm.googleapis.com/fcm/send/${tag}`;
  await ok(c("POST", "/api/push/subscribe", { endpoint, p256dh: "BPk_abc", auth: "xyz" }));
  const pain = (await ok(c("POST", "/api/pains", { region: "ombro_e", intensity: 2, context: `${tag} dor` }))).data.id;
  const inbox = (await ok(c("POST", "/api/inbox", { text: `${tag} pedido` }))).data.id;
  const food = (await ok(c("POST", "/api/food", { date: D, text: `${tag} comida`, meal: "cafe" }))).data.id;
  const tpl = (await ok(c("POST", "/api/meal-templates", { name: `${tag} marmita`, text: `${tag} arroz` }))).data.id;
  // #43: base de alimentos pessoal (o ovo ajustado com a marca no nome)
  await ok(c("PUT", "/api/food-items/ovo", { nome: `${tag} ovo`, kcal: 150, prot: 13, carb: 1, gord: 10, unidades: [{ nome: "ovo", g: 55 }] }));
  // #80 porção pessoal (só B tem a concha de feijão)
  await ok(c("PUT", "/api/porcao-pessoal", tag === "MARCA_B" ? { alimento: "feijao", medida: "concha", gramas: 140 } : { alimento: "arroz", medida: "prato", gramas: 210 }));
  const media = (await ok(call(env, "POST", `/api/media?note=${tag}`, { user, raw: PNG, ct: "image/png" }))).data.id;
  // #26: lugar só desta conta (nome, endereço e ponto no mapa com a marca) e mídia de aparelho dentro dele
  const lug = `lug_${tag.slice(-1).toLowerCase()}`;
  await ok(c("PUT", `/api/gyms/${lug}`, { name: `${tag} lugar`, kind: "hotel", address: `${tag} rua`, lat: tag === "MARCA_B" ? -10.123 : -30.5, lng: tag === "MARCA_B" ? -20.456 : -50.5, equipment: ["halteres"], weekdays: ["sab"] }));
  const mediaLug = (await ok(call(env, "POST", `/api/media?gymId=${lug}&equipmentId=halteres&note=${tag}`, { user, raw: PNG, ct: "image/png" }))).data.id;
  await ok(c("GET", `/api/week?date=${D}`));
  await ok(c("POST", "/api/week/day/2026-11-07", { action: "gerar", today: D, opts: { focus: ["ombro"] } }));
  // #108 "Gerar treino" num dia sem treino: plano com revisão pendente + pedido revisar_treino na caixa
  const livre = ((await ok(c("GET", `/api/week?date=${D}`))).data.week.days as { date: string; status: string }[]).find((x) => x.date >= D && (x.status === "livre" || x.status === "folga"))!.date;
  await ok(c("POST", `/api/week/day/${livre}/gerar-treino`, { today: D }));
  // #27 diário: checkout, lembrete, resumo dos dias e exame (texto bruto marcado)
  await ok(c("PUT", `/api/checkout/${D}`, { trained: false, alcohol: 2, smoke: true, note: `${tag} checkout`, cardio: { type: "Rope_Jumping", minutes: 10 } }));
  await ok(c("POST", "/api/diario/abrir", { today: D }));
  await ok(c("PUT", "/api/diario/lembrete", { snoozedOn: D }));
  await ok(c("POST", "/api/diario/resumo", { dias: [{ date: "2026-11-04", alcohol: 1, note: `${tag} resumo` }] }));
  // #42 recap: bebida e refeição viram registros na Comida, texto livre na nota
  await ok(c("POST", "/api/diario/recap", { from: "2026-10-30", to: "2026-11-01", dias: [{ date: "2026-10-31", alcool: { cerveja: 2 }, sleptWell: true }], refeicoes: [{ date: "2026-10-31", meal: "almoco", text: `${tag} almoço` }], texto: `${tag} recap` }));
  const exam = (await ok(c("POST", "/api/exames", { label: `${tag} exame`, text: `${tag} laudo Glicose 92 mg/dL` }))).data.id;
  const tok = (await ok(c("POST", "/api/account/tokens", { label: `${tag} token` }))).data;
  // #30 memória do Claude (pelo app e pelo connector) e uma nota com "joelho" para a busca
  const mem = (await ok(c("POST", "/api/claude/memoria", { fato: `${tag} prefere halteres` }))).data.id;
  await ok(mcp(env, tok.token, "ciclo_memoria_salvar", { fato: `${tag} joelho dói no agachamento` }));
  await ok(c("PUT", "/api/checkin/2026-09-10", { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, note: `${tag} joelho estalou` }));
  await ok(mcp(env, tok.token, "ciclo_chat_pendentes", { origem: "vigia" }));
  // #81 comida por conversa: um lote confirmado (para o desfazer) e uma prévia aberta (token que a outra conta tenta usar)
  const pv1 = JSON.parse((await ok(mcp(env, tok.token, "ciclo_comida_registrar", { texto: `almocei 2 ovos ${tag}`, simular: true }))).data.result.content[0].text);
  await ok(mcp(env, tok.token, "ciclo_comida_registrar", { confirmar: pv1.token }));
  const previa = JSON.parse((await ok(mcp(env, tok.token, "ciclo_comida_registrar", { texto: `jantei 150 g de frango ${tag}`, simular: true }))).data.result.content[0].text).token as string;
  // #115 "não comi" (lanche de D, só na B) e as regras das médias
  // (só na B: a A tenta desmarcar, e a matriz fica dentro do limite de escritas por minuto)
  if (tag === "MARCA_B") { await ok(c("PUT", "/api/food-nao-comi", { date: D, meal: "lanche" })); await ok(c("PUT", "/api/food-metricas", { completar: { ceia: true }, diaVazio: "zero" })); }
  // #107 exercício personalizado criado pela IA (nome e descrição com a marca)
  // (só na B: a matriz fica dentro do limite de escritas por minuto)
  const cus = tag !== "MARCA_B" ? "" : JSON.parse((await ok(mcp(env, tok.token, "ciclo_exercicio_criar", { jaBusqueiNoCatalogo: true, nome: `${tag} elevação`, musculo: "ombro", descricao: `${tag} execução` }))).data.result.content[0].text).exercicio.id as string;
  // #134 histórico do Chat: uma conversa com a marca no texto (e no título)
  const conversa = (await ok(c("POST", "/api/conversas/mensagens", { texto: `${tag} conversa sobre ombro`, pedidoId: inbox }))).data.conversa.id as string;
  const exp = (await c("GET", "/api/account/export")).data;
  const revisao = (exp.inbox as { id: string; action: string }[]).find((i) => i.action === "revisar_treino")!.id;
  const dev = (await c("GET", "/api/account/devices")).data; // #54: sessão e passkey (só existem nas contas criadas por convite)
  // #88 chave de API (só metadados e um envelope fictício: o cofre tem teste próprio em chaves-88.test.ts)
  const chave = `chv_${tag.slice(-1).toLowerCase()}_${SID.slice(0, 8)}`;
  env.DB.raw.prepare(`INSERT INTO chave_ia (id, user_id, provedor, apelido, ultimos4, impressao, ciphertext, iv, dek_cifrada, kek_versao, modelos_json, teto_dia, teto_mes, criado_em)
    VALUES (?1, ?2, 'openai', ?3, 'ABCD', 'abcdef012345', 'Y3Q=', 'aXY=', 'ZGVr', 1, '["gpt-6-luna"]', 100, 500, 1)`).run(chave, exp.user.id, `${tag} chave`);
  // #89 uma proposta pendente da IA do Chat (com a marca na prévia) e uma rotina ligada
  const prop = `prop_${tag.slice(-1).toLowerCase()}_${SID.slice(0, 8)}`;
  env.DB.raw.prepare(`INSERT INTO chat_proposta (user_id, id, conversa_id, ferramenta, args, previa, status, criado_em) VALUES (?1, ?2, ?3, 'ciclo_comida_registrar', ?4, ?5, 'pendente', 1)`)
    .run(exp.user.id, prop, conversa, JSON.stringify({ texto: `${tag} 2 ovos` }), JSON.stringify({ tipo: "comida", data: "2026-11-04", refeicoes: [{ refeicao: "cafe", resumo: `${tag} ovos`, kcal: 140, proteina: 12 }] }));
  env.DB.raw.prepare("INSERT INTO rotina_chat (user_id, rotina, ligada, hora, provedor, atualizado_em) VALUES (?1, 'comida', 1, 20, 'openai', 1)").run(exp.user.id);
  return { exSkip, prop, chave, sessao: dev.sessions[0]?.id ?? "x1", passkey: dev.passkeys[0]?.id ?? "x1", mem, sid: SID, ex, cardio, food, tpl, endpoint, pain, inbox, media, lug, mediaLug, exam, tokenId: tok.id, token: tok.token, edit: exp.plan_edit[0].id, uid: exp.user.id, previa, livre, revisao, cus, conversa };
}
const snap = async (env: any, user: string) => {
  const e = (await call(env, "GET", "/api/account/export", { user })).data;
  delete e.exportadoEm; delete e.user.last_seen_at; delete e.rate_limit;
  e.conta_evento = e.conta_evento.filter((x: any) => x.tipo !== "exportacao"); // #779 a própria foto exporta; os outros eventos contam
  return JSON.stringify(e); // #622 os contadores saem no export; a matriz os zera
};

const B_ESPELHO = "b16b16b16b16b16b"; // #216 id público (fictício) do token do espelho da B
// Roda a matriz inteira com dois tipos de conta: usuário de dev (localhost) e conta criada por convite + passkey (#54, cookie).
async function matriz(env: any, ana: string, bia: string) {
  const B = await seed(env, bia, "MARCA_B", SID_B, MARK_KG);
  // #170 a B tem um Google conectado (fictício): a A não vê nem desconecta
  env.DB.raw.prepare("INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, ?, ?, ?)").run(B.uid, "sub-MARCA_B", "bia@google.exemplo.com", 1);
  // #216 a B tem um token do espelho (fictício): a A não vê nem revoga
  env.DB.raw.prepare("INSERT INTO espelho_token (id, user_id, hash, created_at, expires_at) VALUES (?, ?, ?, 1, ?)").run(B_ESPELHO, B.uid, "e".repeat(64), Date.parse("2099-01-01"));
  // #279 a B tem pump gravado no treino: o pump do MCP da A (estado, histórico, revisão) não pode trazer nada dele
  env.DB.raw.prepare("UPDATE session SET feedback = ? WHERE id = ? AND user_id = ?").run(JSON.stringify({ pump: { peito: 2, quad: 0 } }), B.sid, B.uid);
  // #397 a B escolheu Musgo com vidro sólido: o GET da A segue no padrão (Reishi, vidro padrão)
  assert.equal((await call(env, "PUT", "/api/preferencias", { user: bia, body: { tema: "musgo", vidro: "solido" } })).status, 200);
  const A = await seed(env, ana, "MARCA_A", SID_A, 10);
  // #616 a B tem um pedido de eliminação aberto (ainda sem confirmar): a A não vê, não confirma nem desfaz
  const pedB = (await call(env, "POST", "/api/titular/pedidos", { user: bia, body: { tipo: "eliminar_conta" } })).data.pedido.id as string;
  const pedidoB = () => JSON.stringify(env.DB.raw.prepare("SELECT * FROM pedido_titular WHERE id = ?").get(pedB));
  const pedidoBAntes = pedidoB();
  const before = await snap(env, bia);
  env.DB.raw.exec("DELETE FROM rate_limit"); // #115 a semeadura das duas contas já gasta boa parte da janela de escritas: as rotas começam do zero
  // #350 marcadores de órfão (fictícios) das duas contas: apagar a conta A leva só o dela
  const marcaB = `${ORFAOS}u/${B.uid}/media/2026-11/orfao-b`, marcaA = `${ORFAOS}u/${A.uid}/media/2026-11/orfao-a`;
  await env.MEDIA.put(marcaB, new Uint8Array(0)); await env.MEDIA.put(marcaA, new Uint8Array(0));
  const r2Before = [...env.MEDIA.m.keys()].filter((k: string) => k.includes(B.uid)).length;
  const secrets = [pedB, B.prop, B.chave, B.mem, "MARCA_B", B.food, B.tpl, B.uid, B.pain, B.inbox, B.media, B.mediaLug, B.lug, "-10.123", "-20.456", B.tokenId, B.edit, B.cardio, B.exam, B.revisao, B.cus, B.conversa, String(MARK_KG), "bia@", B_ESPELHO];
  const subsB = () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM push_subscription WHERE endpoint = ?1").get(B.endpoint).n;
  const restB = () => JSON.stringify(env.DB.raw.prepare("SELECT fire_at, sent_at FROM rest_timer WHERE user_id = ?1").get(B.uid));
  const restBefore = restB();
  const noLeak = (label: string, text: string) => { for (const s of secrets) assert.ok(!text.includes(s), `${label} vazou ${s}`); };

  const a = (m: string, p: string, body?: unknown) => call(env, m, p, { user: ana, body });
  const cases: [string, () => Promise<{ status: number; text: string }>, number?][] = [
    ["GET /api/state", () => a("GET", `/api/state?date=${D}`)],
    ["GET /api/version", () => a("GET", "/api/version")],
    ["GET /api/account", () => a("GET", "/api/account")],
    ["PATCH /api/account", () => a("PATCH", "/api/account", { onboarding: "concluido" })],
    // #397 aparência por conta: a A grava a dela; o snapshot da B (export, ui_pref) não muda
    ["GET /api/preferencias", async () => {
      const r = await a("GET", "/api/preferencias");
      assert.deepEqual([r.data?.preferencias?.tema, r.data?.preferencias?.vidro], ["reishi", "padrao"], `a A leu a aparência da B: ${r.text}`);
      return r;
    }],
    ["PUT /api/preferencias", () => a("PUT", "/api/preferencias", { tema: "lume", modo: "claro" })],
    ["GET /api/account/export", () => a("GET", "/api/account/export")],
    ["GET /api/account/eventos", async () => {
      // de quem é cada linha: a B ganha a mais nova de todas e um tipo que a A não tem; o que volta tem de ser, linha a linha, o que é da A
      const db = env.DB.raw, uid = (id: string) => db.prepare("SELECT user_id FROM mcp_token WHERE id = ?").get(id).user_id as string, [daA, daB] = [uid(A.tokenId), uid(B.tokenId)];
      assert.notEqual(daA, daB);
      const T = Date.now() + 60_000, por = db.prepare("INSERT INTO conta_evento (user_id, tipo, resultado, created_at) VALUES (?, ?, 'ok', ?)");
      const novas = [por.run(daA, "codigos_novos", T), por.run(daB, "email_trocado", T + 1), por.run(daB, "codigos_novos", T + 2)].map((x) => x.lastInsertRowid);
      const doBanco = db.prepare("SELECT tipo, created_at AS em FROM conta_evento WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(daA).map((e: any) => [e.tipo, e.em]);
      const r = await a("GET", `/api/account/eventos?user_id=${daB}`);
      for (const id of novas) db.prepare("DELETE FROM conta_evento WHERE id = ?").run(id);
      assert.deepEqual(r.data.eventos.map((e: any) => [e.tipo, e.em]), doBanco, "só as linhas da A");
      assert.deepEqual(r.data.eventos[0], { tipo: "codigos_novos", meio: null, resultado: "ok", aparelho: null, por: null, vezes: 1, em: T });
      return r;
    }],
    ["GET /api/titular/pedidos", () => a("GET", "/api/titular/pedidos")],
    ["GET /api/titular/dados", () => a("GET", "/api/titular/dados")],
    ["POST /api/titular/pedidos", () => a("POST", "/api/titular/pedidos", { tipo: "eliminar_categoria", categoria: "treinos" }), 201],
    ["POST /api/titular/pedidos/:id/confirmar", () => a("POST", `/api/titular/pedidos/${pedB}/confirmar`, { palavra: "apagar" }), 404],
    ["POST /api/titular/pedidos/:id/desfazer", () => a("POST", `/api/titular/pedidos/${pedB}/desfazer`, {}), 404],
    ["GET /api/account/tokens", () => a("GET", "/api/account/tokens")],
    ["POST /api/account/tokens", () => a("POST", "/api/account/tokens", { label: "x" })],
    ["DELETE /api/account/tokens/:id", () => a("DELETE", `/api/account/tokens/${B.tokenId}`), 404],
    // #54 conta própria: a A só vê e mexe nas próprias sessões/passkeys; rotas de dono → 403 (nenhuma das duas é dona)
    ["GET /api/account/devices", () => a("GET", "/api/account/devices")],
    ["DELETE /api/account/sessions/:id", () => a("DELETE", `/api/account/sessions/${B.sessao}`), 404],
    ["DELETE /api/account/passkeys/:id", () => a("DELETE", `/api/account/passkeys/${B.passkey}`), 404],
    ["DELETE /api/account/google", () => a("DELETE", "/api/account/google"), 404], // #170: a A não tem Google; o da B fica (export igual)
    // #62: "Fui eu" de uma sessão da B não existe para a A; perfil e aceite só mexem na própria conta
    ["POST /api/account/sessions/:id/ok", () => a("POST", `/api/account/sessions/${B.sessao}/ok`, {}), 404],
    ["PATCH /api/account/perfil", () => a("PATCH", "/api/account/perfil", { alturaCm: 170 })],
    ["POST /api/account/consent", () => a("POST", "/api/account/consent", { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao })],
    // #375: a lista e a revogação dos consentimentos são só da A (a matriz com o catálogo ligado e as duas contas: consentimentos-375.test.ts)
    ["GET /api/account/consents", () => a("GET", "/api/account/consents")],
    ["POST /api/account/consent/revogar", () => a("POST", "/api/account/consent/revogar", { itens: { saude_dados: true } }), 400],
    ["POST /api/account/recovery-codes", () => a("POST", "/api/account/recovery-codes", {}), 201],
    ["GET /api/account/people", () => a("GET", "/api/account/people"), 403],
    ["GET /api/account/cota", () => a("GET", "/api/account/cota"), 403],
    ["POST /api/account/invites", () => a("POST", "/api/account/invites", {}), 403],
    ["DELETE /api/account/invites/:id", () => a("DELETE", "/api/account/invites/x1"), 403],
    ["POST /api/account/people/:id/reset", () => a("POST", `/api/account/people/${B.uid}/reset`, {}), 403],
    // #165 fases: só o dono (nenhuma das duas é dona) → 403 antes de ler ou mudar qualquer coisa
    ["GET /api/account/fases", () => a("GET", "/api/account/fases"), 403],
    ["POST /api/account/fases", () => a("POST", "/api/account/fases", { nome: "Invasão", teto: 500 }), 403],
    ["PATCH /api/account/fases/:id", () => a("PATCH", "/api/account/fases/piloto-2027", { teto: 500, aberta: true }), 403],
    // #234 convite da conta de administração e a marca do espelho: só a administração → 403 (a B não ganha a marca)
    ["POST /api/account/invites/admin", () => a("POST", "/api/account/invites/admin", { email: "invasora@exemplo.com", nome: "Invasora" }), 403],
    ["PUT /api/account/people/:id/espelho", () => a("PUT", `/api/account/people/${B.uid}/espelho`, { autorizado: true }), 403],
    ["PUT /api/account/people/:id/revisao", () => a("PUT", `/api/account/people/${B.uid}/revisao`, { decisao: "liberar" }), 403], // #565
    ["DELETE /api/account/people/:id/revisao", () => a("DELETE", `/api/account/people/${B.uid}/revisao`, { confirm: "APAGAR" }), 403], // #565
    ["POST /api/account/people/:id/pedido/conferir", () => a("POST", `/api/account/people/${B.uid}/pedido/conferir`, { email: "b@exemplo.com" }), 403], // #621
    ["POST /api/account/people/:id/pedido/respondido", () => a("POST", `/api/account/people/${B.uid}/pedido/respondido`, { assunto: "exclusao" }), 403],
    ["POST /api/account/people/:id/pedido", () => a("POST", `/api/account/people/${B.uid}/pedido`, { tipo: "eliminar_conta", prova: "segundo_canal", email: "b@exemplo.com", recebidoEm: "2026-12-01" }), 403], // #621
    ["POST /api/account/people/:id/pedido/desfazer", () => a("POST", `/api/account/people/${B.uid}/pedido/desfazer`, { tipo: "eliminar_conta", prova: "segundo_canal", email: "b@exemplo.com" }), 403],
    ["POST /api/titular/bloqueio/liberar", () => a("POST", "/api/titular/bloqueio/liberar", {}), 200], // só a própria conta (sem :id)
    // #288 troca do e-mail da administração: só ela → 403 (o e-mail da B não muda, a sessão dela não cai)
    ["POST /api/account/email/opcoes", () => a("POST", "/api/account/email/opcoes", {}), 403],
    ["POST /api/account/email", () => a("POST", "/api/account/email", { challengeId: "0".repeat(32), credential: {}, email: "invasora@exemplo.com", confirmacao: "invasora@exemplo.com" }), 403],
    // #379 painel "Uso e conformidade": só a administração → 403 antes de ler qualquer número
    ["GET /api/admin/uso", () => a("GET", "/api/admin/uso?dias=7"), 403],
    ["PUT /api/measurements/:date", () => a("PUT", `/api/measurements/${D}`, { armCm: 40 })],
    ["PUT /api/profile", () => a("PUT", "/api/profile", profile("A2"))],
    ["PATCH /api/profile", () => a("PATCH", "/api/profile", profile("A3"))], // #71 passo dos Primeiros passos
    ["GET /api/gyms", () => a("GET", "/api/gyms")],
    ["PUT /api/gyms/:id", () => a("PUT", "/api/gyms/acad1", { name: "A2", equipment: ["halteres"] })],
    ["DELETE /api/gyms/:id", () => a("DELETE", `/api/gyms/${B.lug}`), 404],
    ["GET /api/terceiros", () => a("GET", "/api/terceiros")], // #625
    ["GET /api/geocode", () => a("GET", "/api/geocode?q=Avenida%20Paulista")],
    ["PUT /api/checkin/:date", () => a("PUT", `/api/checkin/${D}`, { sleepH: 5, energy: 1, soreness: 0, stress: 1, food: 1 })],
    ["PUT /api/attendance/:date", () => a("PUT", `/api/attendance/${D}`, { status: "fui" })],
    ["GET /api/diario", () => a("GET", `/api/diario?from=2026-10-20&to=${D}`)],
    ["PUT /api/checkout/:date", () => a("PUT", `/api/checkout/${D}`, { alcohol: 0, cardio: { type: "HIIT", minutes: 5 } })],
    ["POST /api/checkout/:date/agua", () => a("POST", `/api/checkout/${D}/agua`, { deltaMl: 250 })],
    ["POST /api/diario/abrir", () => a("POST", "/api/diario/abrir", { today: "2026-11-09" })],
    ["PUT /api/diario/lembrete", () => a("PUT", "/api/diario/lembrete", { absenceDays: 3, dismissAbsence: true })],
    ["POST /api/diario/resumo", () => a("POST", "/api/diario/resumo", { dias: [{ date: "2026-11-04", trained: true, note: "A" }, { date: D, alcohol: 5 }] })],
    ["POST /api/diario/recap", () => a("POST", "/api/diario/recap", { from: "2026-10-30", to: "2026-11-01", dias: [{ date: "2026-10-31", alcool: {}, sleptWell: false, trained: true }], refeicoes: [{ date: "2026-10-31", meal: "almoco", naoLembro: true }], texto: "A" })],
    ["POST /api/exames", () => a("POST", "/api/exames", { text: "A laudo 2 Glicose 92 mg/dL" }), 201],
    ["DELETE /api/exames/:id", () => a("DELETE", `/api/exames/${B.exam}`), 404],
    ["POST /api/plan-day", () => a("POST", "/api/plan-day", { date: D, daysLeft: 2, gymId: "acad1" })],
    ["PUT /api/day-plan/:date", () => a("PUT", `/api/day-plan/${D}`, { plan: { items: [] } })],
    ["POST /api/plan-edits", () => a("POST", "/api/plan-edits", { date: D, edit: { index: 0, sets: 3 } }), 422],
    ["GET /api/week", () => a("GET", `/api/week?date=${D}`)],
    ["POST /api/week/regenerate", () => a("POST", "/api/week/regenerate", { date: D, apply: true, reset: true })],
    ["POST /api/week/empurrar", () => a("POST", "/api/week/empurrar", { today: "2026-11-30" }), 400], // #113 today do aparelho fora do dia atual
    ["POST /api/week/day/:date", () => a("POST", "/api/week/day/2026-11-08", { action: "folga", today: D })],
    // #108 o dia da B não conta nem muda; #121 o regenerar da A (acima) substituiu o treino que ela tinha gerado, então gerar de novo vale
    ["POST /api/week/day/:date/gerar-treino", () => a("POST", `/api/week/day/${B.livre}/gerar-treino`, { today: D })],
    ["POST /api/sessions/:id/sets", () => a("POST", `/api/sessions/${B.sid}/sets`, { exerciseId: B.ex, muscle: "ombro", setNo: 1, kg: 1, reps: 1 })],
    ["POST /api/sessions/:id/skip", () => a("POST", `/api/sessions/${B.sid}/skip`, { exerciseId: B.ex, reason: "dor" })],
    ["DELETE /api/sessions/:id/skip/:exerciseId", () => a("DELETE", `/api/sessions/${B.sid}/skip/${B.exSkip}`)], // #429 desfazer o "não fiz" da B: nada muda
    ["GET /api/sessions/:id", () => a("GET", `/api/sessions/${B.sid}`), 404],
    ["GET /api/sessions", () => a("GET", "/api/sessions")],
    ["DELETE /api/sessions/:id/sets/:exerciseId/:setNo", () => a("DELETE", `/api/sessions/${B.sid}/sets/${B.ex}/1`)],
    ["PUT /api/sessions/:id/rest", () => a("PUT", `/api/sessions/${B.sid}/rest`, { seconds: 30 })],
    ["PUT /api/sessions/:id/plan", () => a("PUT", `/api/sessions/${B.sid}/plan`, { plan: { name: "x", items: [] } })],
    ["DELETE /api/sessions/:id/rest", () => a("DELETE", `/api/sessions/${B.sid}/rest`)],
    // #123 tirar exercício (mesmo de sessão terminada) e cancelar o treino: a sessão da B é inalcançável
    ["DELETE /api/sessions/:id/exercises/:exerciseId", () => a("DELETE", `/api/sessions/${B.sid}/exercises/${B.ex}`)],
    ["DELETE /api/sessions/:id", () => a("DELETE", `/api/sessions/${B.sid}`)],
    ["GET /api/exercises/:id/history", () => a("GET", `/api/exercises/${B.ex}/history`)],
    ["GET /api/history/last", () => a("GET", `/api/history/last?ids=${B.ex}`)],
    ["GET /api/push/key", () => a("GET", "/api/push/key")],
    ["POST /api/push/subscribe", () => a("POST", "/api/push/subscribe", { endpoint: "https://fcm.googleapis.com/fcm/send/MARCA_A", p256dh: "BPk_abc", auth: "xyz" }), 201],
    ["DELETE /api/push/subscribe", () => a("DELETE", "/api/push/subscribe", { endpoint: B.endpoint })],
    ["POST /api/cardio", () => a("POST", "/api/cardio", { date: D, type: "Bicycling_Stationary", minutes: 15, intensity: "moderado" }), 201],
    ["GET /api/cardio", () => a("GET", "/api/cardio")],
    ["DELETE /api/cardio/:id", () => a("DELETE", `/api/cardio/${B.cardio}`), 404],
    ["POST /api/sessions/:id/finish", () => a("POST", `/api/sessions/${B.sid}/finish`, { feedback: {} })],
    // #122 a A já tem sessão aberta no dia: retoma a DELA (200), nunca a da B nem uma 2ª
    ["POST /api/sessions", () => a("POST", "/api/sessions", { id: B.sid, date: D, plan: {} }), 200],
    ["POST /api/pains", () => a("POST", "/api/pains", { region: "ombro_e", intensity: 3 })],
    ["POST /api/pains/:id/resolve", () => a("POST", `/api/pains/${B.pain}/resolve`), 404],
    ["POST /api/inbox", () => a("POST", "/api/inbox", { text: "oi" })],
    ["POST /api/inbox/:id/status", () => a("POST", `/api/inbox/${B.inbox}/status`, { status: "descartado" }), 404],
    ["POST /api/food", () => a("POST", "/api/food", { date: D, text: "arroz" }), 201],
    ["GET /api/food", () => a("GET", `/api/food?from=${D}&to=${D}`)],
    ["PUT /api/food/:id", () => a("PUT", `/api/food/${B.food}`, { text: "hackeado", kcal: 1 }), 404],
    ["DELETE /api/food/:id", () => a("DELETE", `/api/food/${B.food}`), 404],
    ["GET /api/food-items", () => a("GET", "/api/food-items")],
    // #572 produto por código: dado público (cache global, sem conta); o OFF falso responde "não achado" (nada sai para a rede)
    ["GET /api/food-codigo/:codigo", () => semRede(() => a("GET", "/api/food-codigo/96385074"))],
    // #115 a A marca o dela; desmarcar o "não comi" da B = não encontrado; regras só da própria conta
    ["PUT /api/food-nao-comi", () => a("PUT", "/api/food-nao-comi", { date: D, meal: "cafe" })],
    ["DELETE /api/food-nao-comi/:date/:meal", () => a("DELETE", `/api/food-nao-comi/${D}/lanche`), 404],
    ["GET /api/food-metricas", () => a("GET", "/api/food-metricas")],
    ["PUT /api/food-metricas", () => a("PUT", "/api/food-metricas", { completar: { cafe: false } })],
    ["GET /api/porcao-pessoal", () => a("GET", "/api/porcao-pessoal")],
    ["PUT /api/porcao-pessoal", () => a("PUT", "/api/porcao-pessoal", { alimento: "feijao", medida: "prato", gramas: 300 })],
    ["DELETE /api/porcao-pessoal/:alimento/:medida", () => a("DELETE", "/api/porcao-pessoal/feijao/concha"), 404],
    ["PUT /api/food-items/:key", () => a("PUT", "/api/food-items/ovo", { nome: "A ovo", kcal: 140, prot: 12, carb: 1, gord: 9, unidades: [{ nome: "ovo", g: 50 }] })],
    ["DELETE /api/food-items/:key", () => a("DELETE", "/api/food-items/ovo")],
    ["DELETE /api/food-items/:key (já apagado)", () => a("DELETE", "/api/food-items/ovo"), 404],
    ["POST /api/meal-templates", () => a("POST", "/api/meal-templates", { name: "A", text: "pão" }), 201],
    ["DELETE /api/meal-templates/:id", () => a("DELETE", `/api/meal-templates/${B.tpl}`), 404],
    ["GET /api/home", () => a("GET", `/api/home?date=${D}`)],
    ["GET /api/evolucao", () => a("GET", "/api/evolucao?de=2026-06&ate=2026-11")], // #147
    ["PATCH /api/home/preferencias", () => a("PATCH", "/api/home/preferencias", { boasVindas: "dispensar", perfil: "adiar" })], // #73
    ["GET /api/diet", () => a("GET", `/api/diet?date=${D}`)],
    ["POST /api/diet/adapt", () => a("POST", "/api/diet/adapt", { date: D })],
    ["POST /api/transcribe", () => call(env, "POST", "/api/transcribe", { user: ana, raw: PNG, ct: "audio/webm" })],
    ["POST /api/media", () => call(env, "POST", "/api/media", { user: ana, raw: PNG, ct: "image/png" })],
    ["GET /api/media", () => a("GET", "/api/media")],
    ["GET /api/media (lugar da B)", () => a("GET", `/api/media?gymId=${B.lug}&equipmentId=halteres`)],
    ["POST /api/media (lugar da B)", () => call(env, "POST", `/api/media?gymId=${B.lug}&equipmentId=halteres`, { user: ana, raw: PNG, ct: "image/png" }), 404],
    ["POST /api/media (tipo errado)", () => call(env, "POST", "/api/media?gymId=acad1&equipmentId=halteres", { user: ana, raw: PNG, ct: "text/html" }), 415],
    ["GET /api/catalogo/midia", () => a("GET", "/api/catalogo/midia")], // #678 conteúdo do catálogo, igual para todas as contas (ADR-0023)
    ["GET /api/catalogo/midia/:exercicio/:arquivo (chave da B)", () => a("GET", `/api/catalogo/midia/u/${B.media}`), 404],
    ["GET /api/media/:id", () => a("GET", `/api/media/${B.media}`), 404],
    ["GET /api/media/:id (mídia do lugar da B)", () => a("GET", `/api/media/${B.mediaLug}`), 404],
    ["GET /api/claude", () => a("GET", "/api/claude")],
    ["POST /api/claude/memoria", () => a("POST", "/api/claude/memoria", { fato: "A outro fato" }), 201],
    ["PUT /api/claude/memoria/:id", () => a("PUT", `/api/claude/memoria/${B.mem}`, { fato: "hackeado" }), 404],
    ["DELETE /api/claude/memoria/:id", () => a("DELETE", `/api/claude/memoria/${B.mem}`), 404],
    // #107 o personalizado da B não aparece nem muda pela A
    ["GET /api/exercicios-personalizados", () => a("GET", "/api/exercicios-personalizados")],
    // #88 chaves de API: a A não lista, não troca, não muda e não apaga a da B (sem KEK aqui: cadastrar → 503)
    ["GET /api/account/chaves", () => a("GET", "/api/account/chaves")],
    // #133 Sua IA: a A vê só a própria conexão e os próprios provedores (a resposta passa pela varredura dos segredos da B)
    ["GET /api/account/ia", () => a("GET", "/api/account/ia")],
    ["POST /api/account/chaves", () => a("POST", "/api/account/chaves", { provedor: "openai", apelido: "x", chave: "sk-" + "y".repeat(30), tetoDia: 1, tetoMes: 1 }), 503],
    ["PUT /api/account/chaves/:id/segredo", () => a("PUT", `/api/account/chaves/${B.chave}/segredo`, { chave: "sk-" + "y".repeat(30) }), 404],
    ["POST /api/account/chaves/:id/modelos", () => a("POST", `/api/account/chaves/${B.chave}/modelos`), 404],
    ["PATCH /api/account/chaves/:id", () => a("PATCH", `/api/account/chaves/${B.chave}`, { ativo: false }), 404],
    ["DELETE /api/account/chaves/:id", () => a("DELETE", `/api/account/chaves/${B.chave}`), 404],
    ["DELETE /api/account/chaves/:id/subida", () => a("DELETE", `/api/account/chaves/${B.chave}/subida`), 404], // #138 cancelar a subida da B
    // #134 histórico do Chat: a A não lista, não abre, não escreve nem apaga a conversa da B (nem liga ao pedido da B)
    ["GET /api/conversas", () => a("GET", "/api/conversas")],
    ["GET /api/conversas/:id", () => a("GET", `/api/conversas/${B.conversa}`), 404],
    ["POST /api/conversas/mensagens", () => a("POST", "/api/conversas/mensagens", { conversaId: B.conversa, texto: "hackeado" }), 404],
    ["POST /api/conversas/mensagens (pedido da B)", () => a("POST", "/api/conversas/mensagens", { texto: "A oi", pedidoId: B.inbox }), 404],
    ["DELETE /api/conversas/:id", () => a("DELETE", `/api/conversas/${B.conversa}`), 404],
    // #89 Chat com a chave: a A não responde na conversa da B, não vê nem aprova/descarta/altera a proposta da B e só mexe nas próprias rotinas
    ["POST /api/chat/responder", () => a("POST", "/api/chat/responder", { conversaId: B.conversa, provedor: "openai" }), 404],
    ["GET /api/chat/propostas", () => a("GET", `/api/chat/propostas?conversaId=${B.conversa}`)],
    ["POST /api/chat/propostas/:id/aprovar", () => a("POST", `/api/chat/propostas/${B.prop}/aprovar`, {}), 404],
    ["POST /api/chat/propostas/:id/descartar", () => a("POST", `/api/chat/propostas/${B.prop}/descartar`, {}), 404],
    ["POST /api/chat/propostas/:id/alterar", () => a("POST", `/api/chat/propostas/${B.prop}/alterar`, { texto: "hackeado", provedor: "openai" }), 404],
    ["GET /api/chat/rotinas", () => a("GET", "/api/chat/rotinas")],
    ["PUT /api/chat/rotinas/:rotina", () => a("PUT", "/api/chat/rotinas/comida", { ligada: false, hora: 7, provedor: "gemini" })],
    ["PATCH /api/exercicios-personalizados/:id", () => a("PATCH", `/api/exercicios-personalizados/${B.cus}`, { nome: "hackeado" }), 404],
    ["DELETE /api/exercicios-personalizados/:id", () => a("DELETE", `/api/exercicios-personalizados/${B.cus}`), 404],
    // #169 espelho: só existe no staging (fora dele, 404); lá a A não é dona → 403 antes de ler o corpo ou apagar qualquer coisa
    ["POST /api/dev/espelho", () => a("POST", "/api/dev/espelho", { formato: "ciclo-export-1", set_log: [] }), env.ENVIRONMENT === "staging" ? 403 : 404],
    ["DELETE /api/dev/espelho", () => a("DELETE", "/api/dev/espelho"), env.ENVIRONMENT === "staging" ? 403 : 404],
    // #216 token do espelho: a A vê só os dela, não gera (sem espelho autorizado) e não revoga o da B; faixa e aviso do push só dela
    ["GET /api/account/espelho-token", () => a("GET", "/api/account/espelho-token")],
    ["POST /api/account/espelho-token", () => a("POST", "/api/account/espelho-token", {}), env.ENVIRONMENT === "staging" || env.DEV_NO_AUTH === "1" ? 404 : 403], // só produção
    ["DELETE /api/account/espelho-token/:id", () => a("DELETE", `/api/account/espelho-token/${B_ESPELHO}`), 404],
    ["GET /api/espelho/status", () => a("GET", "/api/espelho/status"), env.ENVIRONMENT === "staging" ? 200 : 404],
    ["POST /api/push/aviso", () => a("POST", "/api/push/aviso", {})],
    // #377 medição: a A só conta tela/botão; nada vai para a conta da B (o export da B segue igual) e a A não lê nada de volta
    ["POST /api/uso", () => a("POST", "/api/uso", { eventos: [{ evento: "tela_vista", tela: "#treino/123" }] }), 202],
  ];
  const tools: [string, Record<string, unknown>, boolean?][] = [
    ["ciclo_estado", { date: D }], ["ciclo_contexto", { pedido: "revisao", date: D }], ["ciclo_catalogo", { muscle: "ombro", gymId: "acad1" }], ["ciclo_planejar_dia", { date: D, daysLeft: 2 }],
    ["ciclo_salvar_treino_do_dia", { date: D, itens: [{ id: "x_inexistente", sets: 2 }], motivo: "t" }],
    ["ciclo_responder_pedido", { id: B.inbox, resposta: "oi" }, true], ["ciclo_marcar_presenca", { date: D, status: "nao_fui" }],
    ["ciclo_registrar_dor", { region: "ombro_e", intensity: 1 }], ["ciclo_registrar_comida", { texto: "pão", date: D }],
    ["ciclo_comida_dia", { date: D }], ["ciclo_comida_corrigir", { id: B.food, kcal: 1, proteina: 1, confianca: "alta" }, true],
    ["ciclo_perfil_atualizar", { perfil: { minutes: 45 } }], ["ciclo_perfil_atualizar", { confirmar: B.previa }, true], ["ciclo_revisar_edicoes", {}], ["ciclo_concluir_revisao", { id: B.edit, review: "ok" }, true],
    ["ciclo_diario", { from: "2026-11-01", to: D }], ["ciclo_registrar_resumo_dias", { dias: [{ date: D, alcohol: 3, sleptWell: false }] }],
    ["ciclo_chat_pendentes", { origem: "rotina" }], ["ciclo_buscar", { query: "joelho", de: "2026-01-01", ate: D }],
    ["ciclo_memoria_salvar", { fato: "A fato" }], ["ciclo_memoria_listar", {}],
    // #81: o token da prévia da B não serve para a A (busca filtrada por user_id); corrigir/desfazer não alcançam a B
    ["ciclo_comida_registrar", { confirmar: B.previa }, true], ["ciclo_comida_corrigir", { id: B.food, fator: 0.5 }, true], ["ciclo_comida_desfazer", {}], ["ciclo_comida_pendentes", {}],
    // #87: editar um registro da B (direto ou no meio de um lote) = não encontrado; os vagos da A não trazem os da B
    ["ciclo_comida_editar", { edicoes: [{ id: B.food, itens: [{ nome: "hackeado", kcal: 1, proteina: 1, fonte: "estimativa" }] }], simular: true }, true], ["ciclo_comida_vagos", { de: "2026-11-01", ate: D }],
    ["ciclo_alimento_buscar", { codigo: "96385074" }], // #572 cache do "não achado" da rota acima: nada sai
    ["ciclo_semana_ver", { date: D }], ["ciclo_semana_gerar", { date: D, simular: true }], ["ciclo_semana_empurrar", {}], ["ciclo_semana_empurrar", { confirmar: B.previa }, true], ["ciclo_treino_registrar", { exercicioId: B.ex, series: [{ kg: 1, reps: 1 }] }], ["ciclo_treino_corrigir", { date: D, descartarSessao: B.sid }, true], ["ciclo_treino_corrigir", { confirmar: B.previa }, true], ["ciclo_treino_corrigir", { date: D }],
    ["ciclo_treino_trocar", { exercicioId: B.ex, date: D }], ["ciclo_treino_atual_salvar", { treinoAtual: { divisoes: [{ nome: "A", grupos: ["biceps"], exercicios: [{ nome: "Rosca livre", grupo: "biceps" }] }] } }],
    // #95: o treino atual e as academias lidos pelo MCP são só da A; academia da B no gymId = não encontrada
    ["ciclo_treino_atual", {}], ["ciclo_planejar_dia", { date: D, daysLeft: 2, gymId: B.lug }, true], ["ciclo_salvar_treino_do_dia", { date: D, gymId: B.lug, itens: [{ id: B.ex, sets: 2 }], motivo: "t" }, true],
    ["ciclo_treino_atual_salvar", { confirmar: B.previa }, true], ["ciclo_preferencias", { comida_aprovacao: "so_duvidas" }], ["ciclo_preferencias", { confirmar: B.previa }, true], ["ciclo_historico", { tipo: "series", de: "2026-11-01", ate: D }], ["ciclo_historico", { tipo: "pump", de: "2026-11-01", ate: D }],
    // #108 o pedido revisar_treino da B não serve para a A; a revisão da A só vê e muda o dia dela
    ["ciclo_responder_pedido", { id: B.revisao, resposta: "oi", itens: [{ id: B.ex, sets: 2 }] }, true], ["ciclo_revisar_treino", {}], ["ciclo_revisar_treino", { date: B.livre, aplicar: true }],
    // #107 a A cria o dela; o cus_ da B no treino do dia da A = id desconhecido (não salva)
    ["ciclo_exercicio_criar", { jaBusqueiNoCatalogo: true, nome: "A remada", musculo: "costas", descricao: "A" }],
    ["ciclo_salvar_treino_do_dia", { date: D, itens: [{ id: B.cus, sets: 2, nm: "x", muscle: "ombro" }], motivo: "t" }],
    ["ciclo_exame_pendente", {}], ["ciclo_exame_concluir", { id: B.exam, resumo: { marcadores: [{ nome: "TSH", valor: 1, status: "dentro" }] } }, true],
  ];
  assert.deepEqual([...new Set(cases.filter((c) => !c[0].includes(" /api/dev/")).map((c) => c[0].replace(/ \(.*\)$/, "")))].concat("DELETE /api/account", "POST /api/account/logout-all").sort(), routeSignatures().sort(), "toda rota precisa de caso de isolamento");
  assert.deepEqual([...new Set(tools.map((t) => t[0]))].sort(), [...toolNames].sort(), "toda ferramenta MCP precisa de caso");

  for (const [sig, run, status] of cases) {
    const r = await run();
    if (status) assert.equal(r.status, status, `${sig}: ${r.text}`); else assert.ok(r.status < 300, `${sig}: ${r.status} ${r.text}`);
    noLeak(sig, r.text);
  }
  // a matriz passa de 120 escritas/min (limite por pessoa, não é o que se testa aqui): zera a janela antes das ferramentas
  env.DB.raw.exec("DELETE FROM rate_limit");
  for (const [name, args, isErr] of tools) {
    const r = await mcp(env, A.token, name, args);
    assert.equal(r.status, 200, `${name}: ${r.text}`); assert.equal(!!r.data.result.isError, !!isErr, `${name}: ${r.text}`);
    noLeak(name, r.text);
  }
  // #279 a A não tem pump: nenhum dos 3 caminhos do MCP mostra o da B
  const lerA = async (name: string, args: Record<string, unknown>) => JSON.parse((await mcp(env, A.token, name, args)).data.result.content[0].text);
  assert.deepEqual((await lerA("ciclo_historico", { tipo: "pump", de: "2026-11-01", ate: D })).itens, [], "histórico de pump da A trouxe o da B");
  assert.deepEqual((await lerA("ciclo_estado", { date: D })).pump, { porMusculo: {}, baixo: [] }, "ciclo_estado da A trouxe o pump da B");
  assert.equal("pump" in (await lerA("ciclo_contexto", { pedido: "revisao", date: D })), false, "revisão da A trouxe o pump da B");
  // #113 empurrar válido da A: o day_plan dela muda de data; o da B fica intacto (linha a linha)
  const planosB = () => JSON.stringify(env.DB.raw.prepare("SELECT date, gym_id, plan, source, created_at FROM day_plan WHERE user_id = ? ORDER BY date").all(B.uid));
  const antesB = planosB();
  const emp = await a("POST", "/api/week/empurrar", { today: D, apply: true });
  assert.ok(emp.status < 300, `POST /api/week/empurrar (A): ${emp.status} ${emp.text}`); noLeak("POST /api/week/empurrar (A)", emp.text);
  assert.equal(planosB(), antesB, "day_plan da B mudou com o empurrar da A");
  // #30: resumo geral e resource ciclo://contexto da A não trazem nada da B (memória, nota, dor, objetivo)
  const res = await call(env, "POST", "/mcp", { bearer: A.token, body: { jsonrpc: "2.0", id: 2, method: "resources/read", params: { uri: "ciclo://contexto" } } });
  assert.equal(res.status, 200); assert.ok(res.data.result.contents[0].text.includes("MARCA_A")); noLeak("resources/read", res.text);
  const resumo = await mcp(env, A.token, "ciclo_contexto", {});
  assert.ok(resumo.text.includes("MARCA_A")); noLeak("ciclo_contexto resumo", resumo.text);
  const achou = await mcp(env, A.token, "ciclo_buscar", { query: "joelho", de: "2026-01-01", ate: D });
  assert.ok(achou.text.includes("MARCA_A"), "a busca da A acha a nota da A"); noLeak("ciclo_buscar", achou.text);
  const up = await call(env, "POST", "/mcp/media", { bearer: A.token, raw: PNG, ct: "image/png" });
  assert.equal(up.status, 201);
  noLeak("export A", (await a("GET", "/api/account/export")).text);

  assert.equal((await a("DELETE", "/api/account", { confirm: "APAGAR" })).status, 200);
  await executarPedidos(env); // #616 quem apaga é o executor (#618), depois da carência
  assert.equal(await snap(env, bia), before, "dados da B mudaram");
  assert.equal(pedidoB(), pedidoBAntes, "o pedido da B mudou");
  assert.equal(subsB(), 1, "assinatura de push da B apagada pela A");
  assert.equal(restB(), restBefore, "descanso da B alterado pela A");
  assert.equal([...env.MEDIA.m.keys()].filter((k: string) => k.includes(B.uid)).length, r2Before);
  assert.ok(env.MEDIA.m.has(marcaB) && !env.MEDIA.m.has(marcaA), "#350 só o marcador de órfão da A sai com a conta dela");
  assert.equal((await mcp(env, B.token, "ciclo_estado")).status, 200);
}

test("#350 reconciliar o órfão de uma conta não apaga o arquivo com linha de outra, mesmo marcado", async () => {
  const env = envConta(), d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Lia Fictícia"), b = await contaPorConvite(env, d.cookie, "Téo Fictício");
  const ok = await call(env, "POST", "/api/media", { user: b.cookie, raw: PNG, ct: "image/png" });
  assert.equal(ok.status, 201);
  const daB = env.DB.raw.prepare("SELECT r2_key FROM media WHERE id = ?").get(ok.data.id).r2_key as string;
  const uidA = env.DB.raw.prepare("SELECT id FROM user WHERE name = ?").get("Lia Fictícia").id as string;
  assert.ok(a.cookie && !daB.includes(uidA));
  // órfão da A (sem linha) e um marcador indevido no arquivo da B (com linha da B)
  const orfaoA = `u/${uidA}/media/2026-12/orfao-ficticio`;
  await env.MEDIA.put(orfaoA, PNG); await env.MEDIA.put(ORFAOS + orfaoA, new Uint8Array(0));
  await env.MEDIA.put(ORFAOS + daB, new Uint8Array(0));
  assert.equal(await reconciliarOrfaos(env as any), 1, "só o órfão da A");
  assert.ok(env.MEDIA.m.has(daB), "o arquivo da B (com linha da B) fica");
  assert.ok(!env.MEDIA.m.has(orfaoA));
  assert.deepEqual([...env.MEDIA.m.keys()].filter((k: string) => k.startsWith(ORFAOS)), [], "todos os marcadores saem");
});

test("conta A não lê nem altera dados da conta B (usuários de dev, todas as rotas e ferramentas)", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${D}T15:00:00Z`)); // #108 o `today` do aparelho tem de bater com o relógio
  t.mock.method(globalThis, "fetch", async () => new Response("[]", { status: 200 })); // Nominatim (busca de endereço) não sai da máquina
  await matriz(autorizarEnvios(makeEnv()), "ana", "bia");
});

// "Sair de todos" fica fora da matriz (derrubaria a A no meio); o isolamento dele está em conta.test.ts.
test("#54 duas contas criadas por convite (passkey + cookie) não veem nem alteram os dados uma da outra (rotas e MCP)", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${D}T15:00:00Z`));
  t.mock.method(globalThis, "fetch", async () => new Response("[]", { status: 200 }));
  const env = autorizarEnvios(envConta());
  const d = await dono(env);
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia", "RS256");
  await matriz(env, ana.cookie, bia.cookie);
});

// #169 a mesma matriz no staging (onde a rota do espelho existe): contas por convite, nenhuma dona → 403 no espelho, nada da B muda
test("#169 matriz no staging (ENVIRONMENT=staging): a rota do espelho entra e a A não-dona recebe 403", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${D}T15:00:00Z`));
  t.mock.method(globalThis, "fetch", async () => new Response("[]", { status: 200 }));
  const env = autorizarEnvios(envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "p".repeat(32) }));
  const d = await dono(env);
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  await matriz(env, ana.cookie, bia.cookie);
});

// #234 a matriz cobre a conta de administração: em toda rota de treino ela recebe 403 (nada da B sai nem muda); nas de
// administração, a lista de pessoas traz só nome, papel, marca e datas da B, nunca dado de treino; sem MCP.
test("#234 conta de administração: toda rota de treino → 403 sem vazar a B; administração só vê nome e datas; B intacta", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${D}T15:00:00Z`));
  t.mock.method(globalThis, "fetch", async () => new Response("[]", { status: 200 }));
  const env = envConta();
  const d = await dono(env);
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const B = await seed(env, bia.cookie, "MARCA_B", SID_B, MARK_KG);
  env.DB.raw.exec("DELETE FROM rate_limit");
  const before = await snap(env, bia.cookie);
  const secrets = [B.prop, B.chave, B.mem, "MARCA_B", B.food, B.tpl, B.pain, B.inbox, B.media, B.lug, B.tokenId, B.edit, B.cardio, B.exam, B.cus, B.conversa, String(MARK_KG)];
  const noLeak = (label: string, text: string) => { for (const s of secrets) assert.ok(!text.includes(s), `${label} vazou ${s}`); };
  const livres = new Set([...ROTAS_ADMIN, ...ROTAS_SO_ADMIN]);
  const amostra = (p: string) => p.replace(/:(\w+)/g, (_m, k) => (k === "date" ? D : k === "setNo" ? "1" : k === "id" ? B.tokenId : k === "sid" ? SID_B : "x1"));
  for (const sig of routeSignatures().filter((s) => !livres.has(s))) {
    const [m, p] = sig.split(" ");
    const r = await call(env, m, amostra(p), { user: d.cookie, body: m === "GET" ? undefined : { date: D, text: "x", id: B.tokenId } });
    assert.equal(r.status, 403, `${sig}: ${r.status}`); noLeak(sig, r.text);
  }
  const pp = await call(env, "GET", "/api/account/people", { user: d.cookie });
  assert.equal(pp.status, 200); noLeak("people", pp.text);
  assert.equal((await mcp(env, B.token, "ciclo_estado")).status, 200, "o token da B segue só dela");
  assert.equal(await snap(env, bia.cookie), before, "dados da B mudaram");
});

// #288 regressão da #234 depois do endurecimento: a administração com passkey, Face ID recente e o e-mail trocado continua sem
// treino, Chat, MCP e chaves de API; a troca do e-mail dela não toca a B (dados, e-mail e sessão).
test("#288 administração endurecida: com e-mail trocado segue 403 em todo treino, Chat, MCP e chaves; a B fica intacta", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${D}T15:00:00Z`));
  t.mock.method(globalThis, "fetch", async () => new Response("[]", { status: 200 }));
  const env = envConta();
  const d = await dono(env);
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const B = await seed(env, bia.cookie, "MARCA_B", SID_B, MARK_KG);
  env.DB.raw.exec("DELETE FROM rate_limit");
  const emailB = env.DB.raw.prepare("SELECT email FROM user WHERE id = ?").get(B.uid).email;
  const before = await snap(env, bia.cookie);
  const noLeakB = (text: string) => { for (const x of [B.prop, B.mem, "MARCA_B", B.food, B.uid, emailB]) assert.ok(!text.includes(x), `vazou ${x}`); };
  // troca do e-mail da administração com a passkey na hora; todas as sessões dela caem e ela entra de novo com a passkey
  const op = await call(env, "POST", "/api/account/email/opcoes", { user: d.cookie, body: {} });
  assert.equal(op.status, 200, op.text);
  const credential = await assinar(d.auth, { ...ORIGEM, challenge: op.data.options.challenge });
  const tr = await call(env, "POST", "/api/account/email", { user: d.cookie, body: { challengeId: op.data.challengeId, credential, email: "gestao@exemplo.org", confirmacao: "gestao@exemplo.org" } });
  assert.equal(tr.status, 200, tr.text);
  const adm = (await entrar(env, d.auth)).cookie;
  const livres = new Set([...ROTAS_ADMIN, ...ROTAS_SO_ADMIN]);
  const amostra = (p: string) => p.replace(/:(\w+)/g, (_m, k) => (k === "date" ? D : k === "setNo" ? "1" : k === "id" ? B.tokenId : k === "sid" ? SID_B : "x1"));
  for (const sig of routeSignatures().filter((s) => !livres.has(s))) {
    const [m, p] = sig.split(" ");
    const r = await call(env, m, amostra(p), { user: adm, body: m === "GET" ? undefined : { date: D, text: "x", id: B.tokenId } });
    assert.equal(r.status, 403, `${sig}: ${r.status}`); assert.equal(r.data.code, "conta_admin", sig);
  }
  // um token do MCP da ADMINISTRAÇÃO (criado à mão, como se viesse de antes da #234) é recusado no /mcp e no /mcp/media
  const admId = (await call(env, "GET", "/api/account", { user: adm })).data.account.id as string;
  const tok = await newMcpToken();
  env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(tok.id, admId, tok.hash, Date.now());
  const ra = await mcp(env, tok.token, "ciclo_estado");
  assert.equal(ra.status, 403, ra.text); assert.equal(ra.data.error.data.code, "conta_admin"); noLeakB(ra.text);
  assert.equal((await call(env, "POST", "/mcp/media", { bearer: tok.token, raw: new Uint8Array([137, 80, 78, 71, 1]), ct: "image/png" })).status, 403);
  assert.equal((await mcp(env, B.token, "ciclo_estado")).status, 200, "o token da B segue só dela");
  assert.equal(env.DB.raw.prepare("SELECT email FROM user WHERE id = ?").get(B.uid).email, emailB, "o e-mail da B não muda");
  assert.equal((await call(env, "GET", "/api/account", { user: bia.cookie })).status, 200, "a sessão da B não cai");
  assert.equal(await snap(env, bia.cookie), before, "dados da B mudaram");
});

// #377 isolamento da medição detalhada (opt-in ligado só aqui): o lote da A grava só o pseudônimo da A; revogar na A apaga só os
// detalhes da A; os da B ficam. Falha se o pseudônimo ou o DELETE deixarem de usar a conta da SESSÃO.
test("#377 medição detalhada: a A não grava nem apaga detalhe da B", async () => {
  const { CATALOGO, ITENS_CONSENT } = await import("@ciclo/core/consentimento");
  const { pseudonimoDe, saltDe } = await import("../src/uso.ts");
  const LIGADO = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: i === "medicao_detalhada" || CATALOGO[i].vigente }])) as any;
  const env = makeEnv({ catalogoConsent: LIGADO, textosLegais: (await import("./fakes.ts")).PUBLICADOS });
  const aceitar = (u: string) => call(env, "POST", "/api/account/consent", { user: u, body: { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: CATALOGO.medicao_detalhada.versao } } });
  for (const u of ["ana", "bia"]) assert.equal((await aceitar(u)).status, 200);
  const uid = async (u: string) => (await call(env, "GET", "/api/account", { user: u })).data.account.id as string;
  const pa = await pseudonimoDe(saltDe(env, false)!, await uid("ana")), pb = await pseudonimoDe(saltDe(env, false)!, await uid("bia"));
  const lote = { eventos: [{ evento: "tela_vista", tela: "treino", segundos: 10 }] };
  assert.equal((await call(env, "POST", "/api/uso", { user: "bia", body: lote })).status, 202);
  assert.equal((await call(env, "POST", "/api/uso", { user: "ana", body: lote })).status, 202);
  const donos = () => env.DB.raw.prepare("SELECT pseudonimo, contagem FROM uso_detalhado ORDER BY pseudonimo").all().map((r: any) => `${r.pseudonimo}:${r.contagem}`).sort();
  assert.deepEqual(donos(), [`${pa}:1`, `${pb}:1`].sort(), "cada lote só no pseudônimo da própria sessão");
  assert.equal((await call(env, "POST", "/api/account/consent/revogar", { user: "ana", body: { itens: { medicao_detalhada: true } } })).status, 200);
  assert.deepEqual(donos(), [`${pb}:1`], "revogar na A não apaga o da B");
});

// #377 apagar a conta A (com detalhado) não leva o detalhado da B: o DELETE é pelo pseudônimo da conta da SESSÃO.
test("#377 medição detalhada: apagar a conta A deixa o detalhado da B", async () => {
  const { CATALOGO, ITENS_CONSENT } = await import("@ciclo/core/consentimento");
  const { pseudonimoDe, saltDe } = await import("../src/uso.ts");
  const LIGADO = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: i === "medicao_detalhada" || CATALOGO[i].vigente }])) as any;
  const env = makeEnv({ catalogoConsent: LIGADO, textosLegais: (await import("./fakes.ts")).PUBLICADOS });
  const aceitar = (u: string) => call(env, "POST", "/api/account/consent", { user: u, body: { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: CATALOGO.medicao_detalhada.versao } } });
  for (const u of ["ana", "bia"]) assert.equal((await aceitar(u)).status, 200);
  const pb = await pseudonimoDe(saltDe(env, false)!, (await call(env, "GET", "/api/account", { user: "bia" })).data.account.id);
  const lote = { eventos: [{ evento: "tela_vista", tela: "semana", segundos: 3 }] };
  for (const u of ["bia", "ana"]) assert.equal((await call(env, "POST", "/api/uso", { user: u, body: lote })).status, 202);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM uso_detalhado").get().n, 2);
  assert.equal((await call(env, "DELETE", "/api/account", { user: "ana", body: { confirm: "APAGAR" } })).status, 200);
  await executarPedidos(env); // #616 quem apaga é o executor (#618), depois da carência
  assert.deepEqual(env.DB.raw.prepare("SELECT pseudonimo FROM uso_detalhado").all().map((r: any) => r.pseudonimo), [pb], "o detalhado da B fica");
});

test("#443 recorde por academia na Evolução: a conta A não vê academia, e1RM, 'antes' nem personalizado da conta B", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-20T15:00:00Z"));
  const env = makeEnv(), c = (u: string, p: string, body?: unknown, m = "GET") => call(env, m, p, { user: u, body });
  const EX = "Cable_Seated_Lateral_Raise", MAQ = EQUIPMENT.find((e) => e.cat === "maquinas")!.id;
  const sessao = async (user: string, n: number, date: string, gym: string, kg: number) => {
    const id = `7e3f4051-6c7d-4e8f-9081-b2c3d4e5f6${String(n).padStart(2, "0")}`;
    const r = await c(user, "/api/sessions", { id, date, plan: { name: "t", items: [] } }, "POST");
    assert.ok(r.status >= 200 && r.status < 300, r.text);
    const uid = env.DB.raw.prepare("SELECT user_id FROM session WHERE id = ?").get(id).user_id;
    env.DB.raw.prepare("INSERT OR IGNORE INTO gym (id, user_id, name, kind, created_at) VALUES (?, ?, ?, 'academia', 1)").run(gym, uid, `Academia ${gym}`);
    env.DB.raw.prepare("UPDATE session SET gym_id = ? WHERE id = ? AND user_id = ?").run(gym, id, uid);
    env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, 'ombro', 1, ?, 10, 1)").run(uid, id, EX, kg);
    return uid as string;
  };
  const ua = await sessao("ana", 1, "2026-10-05", "gym-ana-443", 20);
  await sessao("ana", 2, "2026-11-10", "gym-ana-443", 30);
  const ub = await sessao("bia", 3, "2026-10-06", "gym-bia-443", 150);
  await sessao("bia", 4, "2026-11-11", "gym-bia-443", 160);
  assert.notEqual(ua, ub);
  env.DB.raw.prepare("INSERT INTO exercicio_personalizado (user_id, id, nome, musculo, aparelho, descricao, criado_por, created_at, updated_at) VALUES (?, 'cus_da_bia000000443', 'Da Bia', 'ombro', ?, 'descrição fictícia', 'usuario', 1, 1)").run(ub, MAQ);
  const a = (await c("ana", "/api/evolucao?de=2026-11&ate=2026-11")).data.evolucao, b = (await c("bia", "/api/evolucao?de=2026-11&ate=2026-11")).data.evolucao;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  assert.deepEqual(a.e1rm.map((x: any) => [x.gymId, r1(x.e1rm)]), [["gym-ana-443", 40]]);
  assert.deepEqual(a.recordeAntes.map((x: any) => [x.gymId, r1(x.e1rm)]), [["gym-ana-443", 26.7]]);
  assert.deepEqual(a.porLocal, []);
  assert.ok(!JSON.stringify(a).includes("bia") && !JSON.stringify(a).includes(ub));
  assert.deepEqual(b.recordeAntes.map((x: any) => [x.gymId, r1(x.e1rm)]), [["gym-bia-443", 200]]);
  assert.deepEqual(b.porLocal, ["cus_da_bia000000443"]);
  assert.ok(!JSON.stringify(b).includes("gym-ana-443"));
});
