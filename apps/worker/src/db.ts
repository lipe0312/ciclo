// Repositório: todo SQL fica aqui (ou nas rotas), sempre com parâmetros (bind) e SEMPRE filtrado por user_id.
// O uid vem da autenticação (auth.ts), nunca do corpo da requisição.
import { DEFAULT_PROFILE, MUSCULOS_DO_PLANO, SESSOES_PARA_SUBIR, escolherHistorico, maisRecente, historicoPorLocal, EQUIPAMENTO_SEM_ACADEMIA, equipamentoSemAcademia, semBaseParaGerar, divisoesDe, ehIdPersonalizado, DOWS, MAX_SESSION_MS, entradaTreinoAtual, formatoDe, manterOpcionais, assignWeekdays, reassignDays, MUSCLE_IDS, PAIN_REGIONS, applyProfilePatch, completarObjetivo, mensagemPerfil, mondayOf, normalizeProfile, planFingerprint, sessionSummary, weekDates, weeklyTargets, CAMPO_DO_PERFIL, conferirCampos, correcoesDaConta, correcoesDoPerfil, planoDeCorrecao, semApagadosDepois, hojeCadastro, IDADE_MINIMA, mudancasDoPerfil } from "@ciclo/core";
import { HttpError, int, oneOf, str } from "./http.ts";
import { foraDaCarencia } from "./conta-carencia.ts";
import { sha256Hex } from "./auth.ts";
import { limpador } from "./texto-livre.ts";
import type { CampoCopiado, Categoria, Conflito, Cortes, DayInput, Group, LinhaCopia, Mode, MuscleId, Pain, PedidoErro, PerfilConta, PlanoCopias, SessaoLugar, SetLog } from "@ciclo/core";
import type { Env } from "./env.ts";
import { marcarEnvio } from "./envio-unico.ts";
import type { Envio } from "./envio-unico.ts";
import { DIA_R2_TOTAL, descontarBytesR2, lerCotasConta, somarEscrita } from "./limites.ts";
import { idsPersonalizados, listarPersonalizados, mapaPersonalizados } from "./exercicio-personalizado.ts";
import { marcasDaConta, pseudonimosDaConta } from "./uso.ts";
import { COTA_ESCRITAS_DIA, COTA_MSG, EXERCISES, MAX_PLACES, dorDaLinha, exerciciosApontados } from "@ciclo/core";
import { barrarPerfilDeMenor } from "./conta-revisao.ts";
import { categoriasAntes, naoGravados, perfilSemApagadas, textoApagadas } from "@ciclo/core";
import { appAntigo, cortesDaConta } from "./categoria-corte.ts";

export interface Profile {
  level: 0 | 1 | 2 | 3; priorities: MuscleId[]; minutes: number; daysTarget: number;
  prefs: DayInput["prefs"]; pinned: DayInput["pinned"]; avoid: string[];
  dayGym?: Record<string, string>; [k: string]: unknown;
}

export const parse = <T>(s: unknown, fallback: T): T => { try { return s ? (JSON.parse(String(s)) as T) : fallback; } catch { return fallback; } };
const DEFAULTS: Profile = { level: 1, priorities: [], minutes: 60, daysTarget: 4, prefs: {}, pinned: {}, avoid: [] };

/** Perfil salvo da conta ou null (conta nova, antes dos Primeiros passos). */
export async function getProfile(env: Env, uid: string): Promise<Profile | null> {
  const perfil = await rawProfile(env, uid);
  return perfil ? { ...DEFAULTS, ...(perfil as Partial<Profile>) } : null;
}

const lerJsonPerfil = (env: Env, uid: string) =>
  env.DB.prepare("SELECT data FROM profile WHERE user_id = ?1").bind(uid).first<string>("data");
const perfilDoJson = (json: string | null) => json === null ? null : normalizeProfile(parse<unknown>(json, {}));
/** #605 O mesmo que getProfile, a partir do JSON já lido (a leitura entra num DB.batch de quem chama). */
export const profileFromJson = (json: string | null | undefined): Profile | null => {
  const perfil = perfilDoJson(json ?? null);
  return perfil ? { ...DEFAULTS, ...(perfil as Partial<Profile>) } : null;
};

/** Perfil bruto da conta (sem preencher padrões) ou null. #71: é o que o app recebe em /api/state. */
export async function rawProfile(env: Env, uid: string): Promise<Record<string, unknown> | null> {
  return perfilDoJson(await lerJsonPerfil(env, uid));
}

/** Perfil e histórico no mesmo batch. Com uma base esperada, só grava se a conta ainda tem exatamente aquele JSON.
 *  #630 `ultima`: e se nenhuma versão entrou no histórico desde a leitura (a correção troca por id). `rascunho`: escrita do app; com
 *  os Primeiros passos pendentes a versão fica marcada. */
function profileStmts(env: Env, uid: string, data: unknown, now = Date.now(), esperado?: string | null, ultima: number | null = null, rascunho = false) {
  const s = JSON.stringify(data);
  return [
    env.DB.prepare(`INSERT INTO profile (user_id, data, updated_at)
      SELECT ?1, ?2, ?3 WHERE (?4 OR (SELECT data FROM profile WHERE user_id = ?1) IS ?5)
        AND (?6 IS NULL OR (SELECT COALESCE(MAX(id), 0) FROM profile_history WHERE user_id = ?1) = ?6)
      ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`)
      .bind(uid, s, now, esperado === undefined ? 1 : 0, esperado ?? null, ultima),
    env.DB.prepare(`INSERT INTO profile_history (user_id, data, created_at, rascunho)
      SELECT ?1, ?2, ?3, ?4 AND (SELECT onboarding_done_at IS NULL FROM user WHERE id = ?1) WHERE changes() > 0`).bind(uid, s, now, rascunho ? 1 : 0),
  ];
}

// ---- #622 correção de erro: o que muda em qual cópia é do core (correcao.ts); aqui, a gravação (só a própria conta) ----
type Arg = (v: string | number | null) => string;
/** Monta um comando com os binds numerados na ordem em que aparecem (?1 é sempre a conta). Os valores vão só por bind. */
function preparar(env: Env, uid: string, sql: (arg: Arg) => string) {
  const args: (string | number | null)[] = [uid];
  const texto = sql((v) => `?${args.push(v)}`);
  return env.DB.prepare(texto).bind(...args);
}
const copiasDoHistorico = (env: Env, uid: string) => env.DB.prepare(`SELECT id, date(created_at / 1000, 'unixepoch', '-3 hours') AS dia,
    json_extract(data, '$.weightKg') AS weightKg, json_extract(data, '$.heightCm') AS heightCm, json_extract(data, '$.age') AS age
  FROM profile_history WHERE user_id = ?1 ORDER BY created_at, id`).bind(uid);
/** Um comando por campo e valor novo (o campo é constante do core); as versões vão por id, numa lista. */
const historicoStmts = (env: Env, uid: string, plano: PlanoCopias, guarda: (arg: Arg) => string) => plano.linhas.map((g) => preparar(env, uid, (arg) => {
  const caminho = `'$.${g.campo}'`;
  const data = g.para === null ? `json_remove(data, ${caminho})` : `json_set(data, ${caminho}, ${arg(g.para)})`;
  return `UPDATE profile_history SET data = ${data} WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(${arg(JSON.stringify(g.ids))})) AND ${guarda(arg)}`;
}));
/** O que o aparelho precisa para não mandar o valor errado de volta: os três campos como ficaram no perfil de treino. */
const camposDoTreino = (p: Record<string, unknown>) => ({ weightKg: (p.weightKg ?? null) as number | null, heightCm: (p.heightCm ?? null) as number | null, age: (p.age ?? null) as number | null });

interface ContaAntes { nascimento: string | null; altura_cm: number | null; peso_kg: number | null }
/** Conta → Perfil: grava só os campos que vieram. `guarda`: só se nada mudou desde a leitura. */
export function gravarContaStmt(env: Env, uid: string, v: PerfilConta, guarda?: (arg: Arg) => string) {
  return preparar(env, uid, (arg) => {
    const col = (nome: string, k: keyof PerfilConta) => `${nome} = CASE WHEN ${arg(Object.prototype.hasOwnProperty.call(v, k) ? 1 : 0)} THEN ${arg(v[k] ?? null)} ELSE ${nome} END`;
    return `UPDATE user SET ${[col("name", "nome"), col("sobrenome", "sobrenome"), col("sexo", "sexo"), col("nascimento", "nascimento"), col("altura_cm", "alturaCm"), col("peso_kg", "pesoKg")].join(", ")}
      WHERE id = ?1${guarda ? ` AND ${guarda(arg)}` : ""}`;
  });
}

const MUDOU = "Seus dados mudaram em outro lugar. Confira e tente de novo.";
/** #630 `de`: o cadastro que a tela tinha. Se o salvo é outro (e não é o novo), a correção não vale. */
function conferirCadastro(c: ContaAntes, v: PerfilConta, de: unknown) {
  const d = typeof de === "object" && de !== null ? de as Record<string, unknown> : {};
  for (const [k, coluna] of [["pesoKg", "peso_kg"], ["alturaCm", "altura_cm"], ["nascimento", "nascimento"]] as const)
    if (Object.hasOwn(d, k) && c[coluna] !== d[k] && c[coluna] !== v[k]) throw new HttpError(409, MUDOU, "mudou");
}

/** #630 Conta → Perfil sem correção: os três campos também só gravam sobre o que a tela tinha (`de`; sem ele, app antigo). */
export async function salvarCadastro(env: Env, uid: string, v: PerfilConta, de: unknown) {
  if (de === undefined) return void await gravarContaStmt(env, uid, v).run();
  const c = (await env.DB.prepare("SELECT nascimento, altura_cm, peso_kg FROM user WHERE id = ?1").bind(uid).first<ContaAntes>())!;
  conferirCadastro(c, v, de);
  const r = await gravarContaStmt(env, uid, v, (arg) => `nascimento IS ${arg(c.nascimento)} AND altura_cm IS ${arg(c.altura_cm)} AND peso_kg IS ${arg(c.peso_kg)}`).run();
  if (!r.meta.changes) throw new HttpError(409, MUDOU, "mudou");
}

// ---- #630 quando cada campo foi corrigido: a escrita que já esperava na fila antes disso não passa, mesmo com o `de` igual ----
function marcarCorrigidos(env: Env, uid: string, campos: CampoCopiado[], guarda: (arg: Arg) => string, quando = Date.now()) {
  if (!campos.length) return [];
  return [preparar(env, uid, (arg) => {
    const agora = arg(quando);
    return `UPDATE profile SET corrigido = json_set(COALESCE(corrigido, '{}'), ${campos.map((c) => `'$.${c}', ${agora}`).join(", ")})
      WHERE user_id = ?1 AND ${guarda(arg)}`;
  })];
}
/** Quando cada campo foi corrigido, ou apagado com a categoria dele (titular-executor.ts). */
async function marcasDoPerfil(env: Env, uid: string): Promise<Partial<Record<string, number>>> {
  return parse<Partial<Record<string, number>>>((await env.DB.prepare("SELECT corrigido FROM profile WHERE user_id = ?1").bind(uid).first<string>("corrigido")) ?? "", {});
}

/** Conta → Perfil com correção: lê o que há, calcula o plano e grava tudo num batch, condicionado à leitura (cadastro, perfil e
 *  última versão do histórico). Perdeu a corrida: se o cadastro mudou, 409; se só o perfil, refaz sobre o novo. */
export async function corrigirPerfilDaConta(env: Env, uid: string, v: PerfilConta, pedido: PedidoErro, hoje: string, de?: unknown) {
  let primeiro: string | undefined;
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const [conta, perfil, historico, ultima] = await env.DB.batch([
      env.DB.prepare("SELECT nascimento, altura_cm, peso_kg FROM user WHERE id = ?1").bind(uid),
      env.DB.prepare("SELECT data FROM profile WHERE user_id = ?1").bind(uid),
      copiasDoHistorico(env, uid),
      env.DB.prepare("SELECT MAX(id) AS id FROM profile_history WHERE user_id = ?1").bind(uid),
    ]);
    const c = conta!.results[0] as unknown as ContaAntes;
    conferirCadastro(c, v, de);
    const lido = JSON.stringify([c.nascimento, c.altura_cm, c.peso_kg]);
    if (primeiro !== undefined && lido !== primeiro) break;
    primeiro = lido;
    const json = (perfil!.results[0] as { data: string } | undefined)?.data ?? null;
    const atual = parse<Record<string, unknown>>(json, {});
    const plano = planoDeCorrecao(historico!.results as unknown as LinhaCopia[], atual,
      correcoesDaConta({ nascimento: c.nascimento, alturaCm: c.altura_cm, pesoKg: c.peso_kg }, v, pedido), hoje);
    const novo = { ...atual };
    for (const t of plano.atual) { if (t.para === null) delete novo[t.campo]; else novo[t.campo] = t.para; }
    const novoJson = plano.atual.length ? JSON.stringify(novo) : json;
    const maxId = (ultima!.results[0] as { id: number | null }).id;
    const semMudanca = (perfilEsperado: string | null) => (arg: Arg) => `(SELECT data FROM profile WHERE user_id = ?1) IS ${arg(perfilEsperado)}
      AND (SELECT MAX(id) FROM profile_history WHERE user_id = ?1) IS ${arg(maxId)}`;
    const contaIgual = (arg: Arg) => `(SELECT nascimento FROM user WHERE id = ?1) IS ${arg(c.nascimento)}
      AND (SELECT altura_cm FROM user WHERE id = ?1) IS ${arg(c.altura_cm)} AND (SELECT peso_kg FROM user WHERE id = ?1) IS ${arg(c.peso_kg)}`;
    const antes = (arg: Arg) => `${contaIgual(arg)} AND ${semMudanca(json)(arg)}`;
    const lote = await env.DB.batch([
      ...marcarCorrigidos(env, uid, [...pedido.erro, ...pedido.apagar].map((e) => CAMPO_DO_PERFIL[e]), antes),
      ...historicoStmts(env, uid, plano, antes),
      ...(plano.atual.length ? [preparar(env, uid, (arg) => `UPDATE profile SET data = ${arg(novoJson)}, updated_at = ${arg(Date.now())} WHERE user_id = ?1 AND ${antes(arg)}`)] : []),
      // por último: o cadastro (a condição dele espera o perfil já como o comando de cima deixou)
      gravarContaStmt(env, uid, v, (arg) => `nascimento IS ${arg(c.nascimento)} AND altura_cm IS ${arg(c.altura_cm)} AND peso_kg IS ${arg(c.peso_kg)} AND ${semMudanca(novoJson)(arg)}`),
    ]);
    if ((lote.at(-1)!.meta?.changes ?? 0) > 0) return { copiasCorrigidas: plano.copias, perfilTreino: camposDoTreino(novo) };
  }
  throw new HttpError(409, MUDOU, "mudou");
}

/** #622 O cadastro que tem o MESMO valor errado corrigido no perfil de treino (idade não deduz nascimento). */
function cadastroComMesmoErro(env: Env, uid: string, correcoes: ReturnType<typeof correcoesDoPerfil>, vigente: string) {
  return correcoes.flatMap((c) => {
    const coluna = c.campo === "weightKg" ? "peso_kg" : c.campo === "heightCm" ? "altura_cm" : null;
    if (!coluna || c.de === undefined) return [];
    const novo = c.para === null ? null : coluna === "peso_kg" ? Math.round(c.para * 10) / 10 : Math.round(c.para);
    return [preparar(env, uid, (arg) => `UPDATE user SET ${coluna} = ${arg(novo)} WHERE id = ?1 AND ${coluna} = ${arg(c.de!)}
      AND (SELECT data FROM profile WHERE user_id = ?1) IS ${arg(vigente)}`)];
  });
}

/** O espelho é refeito a partir da linha vigente, na mesma transação da gravação. */
function espelharPerfilSalvo(env: Env, uid: string) {
  return [
    env.DB.prepare("DELETE FROM gym_weekday WHERE user_id = ?1").bind(uid),
    env.DB.prepare(`INSERT INTO gym_weekday (user_id, gym_id, weekday)
      SELECT p.user_id, dia.value, dia.key FROM profile p, json_each(p.data, '$.dayGym') dia
      WHERE p.user_id = ?1`).bind(uid),
  ];
}

/** O perfil depois do patch, validado (sem gravar). */
async function perfilComPatch(env: Env, uid: string, esperado: Awaited<ReturnType<typeof lerJsonPerfil>>, input: unknown, mode: "replace" | "merge", extra: Record<string, unknown>, humano: boolean) {
  const atual = perfilDoJson(esperado);
  const base = mode === "merge" ? (atual ?? {}) : {};
  const corpo = mode === "replace" && input && typeof input === "object" && !Array.isArray(input) ? manterOpcionais(atual, input as Record<string, unknown>) : input;
  const r = applyProfilePatch(base, corpo, { personalizados: await personalizadosDoTreino(env, uid, corpo, atual) });
  if (!r.ok) throw new HttpError(400, humano ? mensagemPerfil(r.campos) : r.errors.join("; "), humano ? "perfil_invalido" : undefined);
  const perfil = completarObjetivo(r.profile);
  // #781 o selo do Claude entra no `meta` sem apagar o resto dele (telas já vistas, avisos dispensados)
  const data = { ...perfil, ...extra, ...(extra.meta ? { meta: { ...(perfil.meta as object | undefined), ...(extra.meta as object) } } : {}) };
  return { atual, data };
}

/** #622 Tudo o que a correção do perfil de treino lê, e a assinatura disso (a confirmação recusa se algo mudou desde a prévia). */
async function estadoParaCorrigir(env: Env, uid: string, perfil: Awaited<ReturnType<typeof lerJsonPerfil>>) {
  const linhas = (await copiasDoHistorico(env, uid).all<LinhaCopia>()).results;
  const conta = (await env.DB.prepare("SELECT peso_kg, altura_cm FROM user WHERE id = ?1").bind(uid).first<{ peso_kg: number | null; altura_cm: number | null }>())!;
  return { linhas, conta, assinatura: await sha256Hex(JSON.stringify([perfil, linhas, conta.peso_kg, conta.altura_cm])) };
}

/** #635 idade de menor que ficou numa conta antiga conta como vazia (a mesma regra do conferirCampos). */
const semIdadeDeMenor = (p: Record<string, unknown> | null) => (typeof p?.age === "number" && p.age < IDADE_MINIMA ? { ...p, age: null } : p);

/** #781 Prévia do perfil pelo MCP (nada é gravado): o que muda, antes → depois, e o `patch` que o confirmar grava (só ele). Peso, altura
 *  e idade sem o valor lido (`de`, #630) saem do patch e voltam em `conflitos`. #622 os campos de "era um erro" não pedem `de`: trazem o
 *  errado, o certo e quantas cópias mudam, como na gravação. A `assinatura` fixa o estado que a prévia leu. */
export async function previaDoPerfil(env: Env, uid: string, input: unknown, extra: Record<string, unknown>, pedido: PedidoErro, de: unknown) {
  const esperado = await lerJsonPerfil(env, uid);
  const { linhas, conta, assinatura } = await estadoParaCorrigir(env, uid, esperado);
  let patch = input, conflitos: Conflito[] = [];
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const errados = pedido.erro.map((e) => CAMPO_DO_PERFIL[e] as string), corrige = ([k]: [string, unknown]) => errados.includes(k);
    const r = conferirCampos(Object.fromEntries(Object.entries(input).filter((x) => !corrige(x))), perfilDoJson(esperado), de, false);
    conflitos = r.conflitos;
    patch = { ...(r.patch as object), ...Object.fromEntries(Object.entries(input).filter(corrige)) };
  }
  const { atual, data } = await perfilComPatch(env, uid, esperado, patch, "merge", extra, false);
  const depois = data as unknown as Record<string, unknown>, hoje = hojeCadastro(Date.now());
  const correcoes = correcoesDoPerfil(atual, depois, pedido).map((c) => {
    const noCadastro = (c.campo === "weightKg" && conta.peso_kg === c.de) || (c.campo === "heightCm" && conta.altura_cm === c.de) ? 1 : 0;
    const campo = pedido.erro.find((e) => CAMPO_DO_PERFIL[e] === c.campo)!;
    return { campo, errado: c.de!, certo: c.para, copias: planoDeCorrecao(linhas, null, [c], hoje).copias + noCadastro };
  });
  // nomes que só a conta conhece: a prévia mostra o nome, não o id
  const { dayGym, treinoAtual } = patch as { dayGym?: unknown; treinoAtual?: unknown };
  const [lugares, meus] = await Promise.all([dayGym ? listGyms(env, uid) : [], treinoAtual ? listarPersonalizados(env, uid) : []]);
  const nomes = { lugares: Object.fromEntries(lugares.map((g) => [g.id, g.name])), personalizados: Object.fromEntries(meus.map((x) => [x.id, x])) };
  return { mudancas: mudancasDoPerfil(atual, depois, nomes), correcoes, conflitos, patch, assinatura };
}

/** #630 Primeiros passos pendentes: nas versões que o app gravou neste cadastro, vale o peso, a altura e a idade de agora. */
function substituirRascunho(env: Env, uid: string, data: Record<string, unknown>, guarda: (arg: Arg) => string) {
  return Object.values(CAMPO_DO_PERFIL).map((campo) => preparar(env, uid, (arg) => {
    const caminho = `'$.${campo}'`, valor = data[campo];
    const novo = typeof valor === "number" ? `json_set(data, ${caminho}, ${arg(valor)})` : `json_remove(data, ${caminho})`;
    return `UPDATE profile_history SET data = ${novo} WHERE user_id = ?1 AND rascunho = 1 AND json_type(data, ${caminho}) IS NOT NULL
      AND (SELECT onboarding_done_at FROM user WHERE id = ?1) IS NULL AND ${guarda(arg)}`;
  }));
}

/**
 * Valida e grava. `replace`: o corpo é o perfil inteiro (app); `merge`: parcial, mescla no que já existe (passos do app e Claude).
 * #71: nada de DEFAULT_PROFILE por baixo (rascunho guarda só o que a pessoa respondeu). Erro de validação → 400: com `humano`,
 * a mensagem é a da tela (`mensagemPerfil`, nunca "goal.id deve ser …"); sem, é a lista técnica (o Chat corrige com ela).
 * #622 `pedido.erro`: o valor antigo desses campos estava errado; sai do histórico e, se for o mesmo, do cadastro.
 * #630 peso, altura e idade só gravam se o salvo ainda é o `de` (conferirCampos); o que não gravou volta em `conflitos`, e a
 * correção daquele campo também não roda. `tela`: rotas do app; aí a escrita sem `de` ou que diz quando foi feita (`feita`, #772) não
 * grava campo corrigido depois dela. `recusar`: aba de um app antigo, que não sabe perguntar: com conflito, nada é salvo.
 * #646 `tela`: campo de categoria apagada depois da escrita não volta (`tiradas`). No perfil inteiro, que é uma cópia, vale a hora em que
 * o app leu o servidor (`lido`). `reler`: o aparelho mandou um valor velho que não valeu e não há o que perguntar.
 */
export async function saveProfile(env: Env, uid: string, input: unknown, mode: "replace" | "merge", extra: Record<string, unknown> = {}, humano = false, pedido?: PedidoErro, assinatura?: string,
  { de, tela = false, feita, lido, recusar = false }: { de?: unknown; tela?: boolean; feita?: number; lido?: number; recusar?: boolean } = {}) {
  await barrarPerfilDeMenor(env, uid, input); // #565 todo caminho que grava perfil passa aqui
  const erro = pedido?.erro ?? [], hora = feita ?? Date.now(), inteiro = mode === "replace";
  const cortes: Cortes = tela ? await cortesDaConta(env, uid) : {}, apagadas = tela ? categoriasAntes(cortes, inteiro ? Math.min(hora, lido ?? 0) : hora) : [];
  // #185 Dois aparelhos podem ler a mesma base. Se outro ganhou, refaz a operação original sobre o perfil mais recente.
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const esperado = await lerJsonPerfil(env, uid);
    // #622 confirmação de prévia: o que ela mostrou precisa ser o que está aí agora
    if (assinatura !== undefined && assinatura !== (await estadoParaCorrigir(env, uid, esperado)).assinatura) throw new HttpError(409, "Os dados mudaram desde a prévia: nada foi salvo. Faça uma nova prévia.", "mudou");
    const salvo = perfilDoJson(esperado);
    // a comparação vale para este `esperado`, e a gravação abaixo só acontece se ele ainda estiver lá. A prévia confirmada já o fixa.
    const marcas = tela && (de === undefined || feita !== undefined) ? await marcasDoPerfil(env, uid) : {};
    const corrigidos = Object.values(CAMPO_DO_PERFIL).filter((c) => (marcas[c] ?? -Infinity) >= (de === undefined ? 0 : hora)); // sem `de`: corrigidos alguma vez
    const semCortes = apagadas.length && input && typeof input === "object" && !Array.isArray(input) ? perfilSemApagadas(input as Record<string, unknown>, salvo, apagadas, inteiro) : { data: input, tiradas: [] as Categoria[] };
    if (semCortes.tiradas.length && inteiro && (feita === undefined || lido === undefined)) throw appAntigo(); // não diz de quando é a cópia: salvar o resto e calar perderia o dado novo
    const conferido = conferirCampos(feita === undefined ? semCortes.data : semApagadosDepois(semCortes.data, marcas, hora), salvo, assinatura === undefined ? de : semIdadeDeMenor(salvo) ?? {}, inteiro, erro.map((c) => CAMPO_DO_PERFIL[c]), corrigidos);
    const { conflitos } = conferido;
    if (recusar && conflitos.length) throw new HttpError(409, "O perfil mudou em outro lugar. Recarregue a página.", "mudou");
    if (semCortes.tiradas.length && !inteiro && !conflitos.length && !Object.keys(conferido.patch as object).length) throw new HttpError(409, textoApagadas(semCortes.tiradas), "categoria_apagada");
    const { atual, data } = await perfilComPatch(env, uid, esperado, conferido.patch, mode, extra, humano);
    const json = JSON.stringify(data), novo = data as unknown as Record<string, unknown>;
    // #630 pendentes: o que os Primeiros passos gravaram é rascunho também quando quem corrige (e conclui) é o Claude
    const pendente = !!(await env.DB.prepare("SELECT onboarding_done_at IS NULL AS p FROM user WHERE id = ?1").bind(uid).first<number>("p"));
    let correcoes: ReturnType<typeof correcoesDoPerfil> = [], plano: PlanoCopias = { linhas: [], atual: [], copias: 0 }, ultima: number | null = null;
    let corrige: CampoCopiado[] = [];
    if (erro.length) {
      const linhas = (await copiasDoHistorico(env, uid).all<LinhaCopia>()).results;
      ultima = linhas.reduce((n, l) => Math.max(n, l.id), 0);
      const valem = erro.filter((c) => !conflitos.some((x) => x.campo === CAMPO_DO_PERFIL[c]));
      corrige = valem.map((c) => CAMPO_DO_PERFIL[c]);
      correcoes = correcoesDoPerfil(atual, novo, { ...pedido!, erro: valem });
      // o perfil atual é o que este patch grava: aqui o plano é só o histórico
      plano = planoDeCorrecao(linhas, null, correcoes, hojeCadastro(Date.now()));
    }
    const gravado = (arg: Arg) => `(SELECT data FROM profile WHERE user_id = ?1) IS ${arg(json)}`;
    const cadastro = cadastroComMesmoErro(env, uid, correcoes, json);
    // #630 pendentes não há "era um erro": toda mudança vale como correção, na hora em que foi feita (a da fila, antes de esperar;
    // assim duas mudanças sem sinal chegam em ordem)
    if (pendente) corrige.push(...Object.values(CAMPO_DO_PERFIL).filter((k) => ((salvo as Record<string, unknown> | null)?.[k] ?? null) !== (novo[k] ?? null)));
    const depois = [...marcarCorrigidos(env, uid, corrige, gravado, hora), ...historicoStmts(env, uid, plano, gravado), ...(pendente ? substituirRascunho(env, uid, novo, gravado) : []), ...cadastro];
    const lote = await env.DB.batch([
      ...profileStmts(env, uid, data, Date.now(), esperado, ultima, tela),
      env.DB.prepare("SELECT COUNT(*) AS n FROM profile_history WHERE user_id = ?1 HAVING changes() > 0").bind(uid),
      ...espelharPerfilSalvo(env, uid),
      ...depois,
    ]);
    const versao = (lote[2].results as { n: number }[])[0]?.n;
    if (versao !== undefined) {
      const noCadastro = cadastro.length ? lote.slice(-cadastro.length).filter((x) => (x.meta?.changes ?? 0) > 0).length : 0;
      return { data, versao, conflitos, tiradas: semCortes.tiradas, telaVelha: !categoriasAntes(cortes, hora).some((c) => semCortes.tiradas.includes(c)), reler: naoGravados(semCortes.data, novo, conflitos).length > 0, copiasCorrigidas: plano.copias + noCadastro, perfilTreino: camposDoTreino(novo) };
    }
  }
  throw new HttpError(409, "O perfil mudou em outro aparelho. Tente de novo.", "mudou");
}
const cusDo = (t: unknown) => divisoesDe(t).flatMap((d) => (Array.isArray(d.exercicios) ? d.exercicios : []))
  .map((x) => (x as { id?: unknown })?.id).filter(ehIdPersonalizado);
/** #112 cus_ aceitos no "Meu treino atual": os desta conta + os já salvos nele (apagar o personalizado não trava salvar o perfil). */
async function personalizadosDoTreino(env: Env, uid: string, corpo: unknown, atual: Record<string, unknown> | null): Promise<Set<string>> {
  const novo = corpo && typeof corpo === "object" ? (corpo as { treinoAtual?: unknown }).treinoAtual : undefined;
  if (!cusDo(novo).length) return new Set();
  return new Set([...(await idsPersonalizados(env, uid)), ...cusDo(atual?.treinoAtual)]);
}
/** Impressão do perfil vigente quando o treino foi gerado (a última versão gravada até `at`). Sem histórico → null (não alarma). */
export async function planProfileFingerprint(env: Env, uid: string, at: number): Promise<string | null> {
  const r = await env.DB.prepare("SELECT data FROM profile_history WHERE user_id = ?1 AND created_at <= ?2 ORDER BY created_at DESC, id DESC LIMIT 1").bind(uid, at).first<{ data: string }>();
  return r ? planFingerprint(normalizeProfile(parse<unknown>(r.data, {}))) : null;
}

export interface GymOut { id: string; name: string; equipment: string[]; busyHours: string[]; kind: string; lat: number | null; lng: number | null; address: string | null; weekdays: string[] }
interface GymRow { id: string; name: string; equipment: string; busy_hours: string; kind: string; lat: number | null; lng: number | null; address: string | null; sort: number; deleted_at: number | null }
const GYM_COLS = "id, name, equipment, busy_hours, kind, lat, lng, address, sort, deleted_at";
const gymOut = (g: GymRow, days: Record<string, string[]>): GymOut => ({
  id: g.id, name: g.name, equipment: parse<string[]>(g.equipment, []), busyHours: parse<string[]>(g.busy_hours, []),
  kind: g.kind, lat: g.lat, lng: g.lng, address: g.address, weekdays: days[g.id] ?? [],
});
async function weekdaysByGym(env: Env, uid: string): Promise<Record<string, string[]>> {
  const { results } = await env.DB.prepare("SELECT gym_id, weekday FROM gym_weekday WHERE user_id = ?1").bind(uid).all<{ gym_id: string; weekday: string }>();
  const out: Record<string, string[]> = {};
  for (const r of results) (out[r.gym_id] ??= []).push(r.weekday);
  for (const k of Object.keys(out)) out[k] = DOWS.filter((d) => out[k].includes(d));
  return out;
}
/** Lugares da conta (sem os apagados). */
export async function listGyms(env: Env, uid: string): Promise<GymOut[]> {
  const [{ results }, days] = await Promise.all([
    env.DB.prepare(`SELECT ${GYM_COLS} FROM gym WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY sort, created_at`).bind(uid).all<GymRow>(),
    weekdaysByGym(env, uid),
  ]);
  return results.map((g) => gymOut(g, days));
}
/** Um lugar da conta, apagado ou não (null = não existe NESTA conta). */
export async function getGymRow(env: Env, uid: string, gid: string): Promise<GymRow | null> {
  return env.DB.prepare(`SELECT ${GYM_COLS} FROM gym WHERE user_id = ?1 AND id = ?2`).bind(uid, gid).first<GymRow>();
}
export const gymView = async (env: Env, uid: string, g: GymRow) => gymOut(g, await weekdaysByGym(env, uid));
export async function countGyms(env: Env, uid: string): Promise<number> {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM gym WHERE user_id = ?1 AND deleted_at IS NULL").bind(uid).first<{ n: number }>())?.n ?? 0;
}

/** Comandos que refazem o espelho de profile.dayGym em gym_weekday (1 lugar por dia). */
function weekdayStmts(env: Env, uid: string, dayGym: Record<string, string | undefined>) {
  return [
    env.DB.prepare("DELETE FROM gym_weekday WHERE user_id = ?1").bind(uid),
    ...DOWS.filter((d) => typeof dayGym[d] === "string").map((d) => env.DB.prepare("INSERT INTO gym_weekday (user_id, gym_id, weekday) VALUES (?1, ?2, ?3)").bind(uid, dayGym[d], d)),
  ];
}
/** Espelho de profile.dayGym em gym_weekday. Refeito inteiro a cada gravação do perfil. */
export async function syncGymWeekdays(env: Env, uid: string, dayGym: Record<string, string>) {
  await env.DB.batch(weekdayStmts(env, uid, dayGym));
}
/** Padrão por dia da conta: o do perfil (o que o planejador lê) por cima do espelho. */
async function currentDayGym(env: Env, uid: string): Promise<{ dayGym: Record<string, string>; hasProfile: boolean }> {
  const [p, { results }] = await Promise.all([
    getProfile(env, uid),
    env.DB.prepare("SELECT gym_id, weekday FROM gym_weekday WHERE user_id = ?1").bind(uid).all<{ gym_id: string; weekday: string }>(),
  ]);
  const dayGym: Record<string, string> = Object.fromEntries(results.map((r) => [r.weekday, r.gym_id]));
  return { dayGym: p ? { ...dayGym, ...((p.dayGym ?? {}) as Record<string, string>) } : dayGym, hasProfile: !!p };
}
/** Aplica uma mudança de dias no perfil (se a conta já tem) e no espelho. Perfil não é criado só por causa disto. */
async function applyDaysChange(env: Env, uid: string, ch: { dayGym: Record<string, string>; patch: Record<string, string | null> }, hasProfile: boolean) {
  if (!Object.keys(ch.patch).length) return;
  // também refaz o espelho; #630 é o app (tela de lugares): nos Primeiros passos pendentes a versão é rascunho como as outras
  if (hasProfile) await saveProfile(env, uid, { dayGym: ch.patch }, "merge", {}, false, undefined, undefined, { tela: true });
  else await syncGymWeekdays(env, uid, ch.dayGym);
}
/** O lugar passa a ser o padrão exatamente nos dias dados. */
export async function setGymWeekdays(env: Env, uid: string, gid: string, weekdays: string[]) {
  const { dayGym, hasProfile } = await currentDayGym(env, uid);
  await applyDaysChange(env, uid, assignWeekdays(dayGym, gid, weekdays), hasProfile);
}
/** Dias que o lugar tem hoje (para a API pedir a reatribuição antes de apagar). */
export async function gymDays(env: Env, uid: string, gid: string): Promise<string[]> {
  const { dayGym } = await currentDayGym(env, uid);
  return DOWS.filter((d) => dayGym[d] === gid);
}
/** Apagar o lugar: dias vão para `to` (ou ficam sem padrão); lugar e mídia vão para a lixeira (30 dias).
 *  Tudo num batch só (perfil + histórico + espelho dos dias + lugar + mídia): ou muda tudo, ou nada. */
export async function trashGym(env: Env, uid: string, gid: string, to: string | null, now = Date.now()) {
  // #630 o perfil só é gravado se ainda for o lido; perdeu a corrida, relê (senão voltaria o valor corrigido no meio)
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const esperado = await lerJsonPerfil(env, uid);
    const { dayGym, hasProfile } = await currentDayGym(env, uid);
    const ch = reassignDays(dayGym, gid, to);
    let perfil: unknown;
    if (Object.keys(ch.patch).length && hasProfile) {
      const r = applyProfilePatch(perfilDoJson(esperado) ?? {}, { dayGym: ch.patch }); // #71 sem padrão por baixo
      if (!r.ok) throw new HttpError(400, r.errors.join("; "));
      perfil = r.profile;
    }
    const lixo = (tabela: string, coluna: string) => preparar(env, uid, (arg) => `UPDATE ${tabela} SET deleted_at = ${arg(now)} WHERE user_id = ?1 AND ${coluna} = ${arg(gid)} AND deleted_at IS NULL${
      perfil ? ` AND (SELECT data FROM profile WHERE user_id = ?1) IS ${arg(JSON.stringify(perfil))}` : ""}`);
    const trash = [lixo("gym", "id"), lixo("media", "gym_id")];
    if (perfil) {
      const lote = await env.DB.batch([...profileStmts(env, uid, perfil, now, esperado, null, true), ...espelharPerfilSalvo(env, uid), ...trash]);
      if (lote[0]!.meta.changes) return;
    } else return void await env.DB.batch([...(Object.keys(ch.patch).length ? weekdayStmts(env, uid, ch.dayGym) : []), ...trash]);
  }
  throw new HttpError(409, "O perfil mudou em outro aparelho. Tente de novo.", "mudou");
}

export const TRASH_MS = 30 * 864e5;
/** Cron (a cada hora, todas as contas): o que está na lixeira há mais de 30 dias some do R2 e do banco. */
export async function purgeTrash(env: Env, now = Date.now()): Promise<{ media: number; gyms: number }> {
  const cutoff = now - TRASH_MS;
  let media = 0;
  if (env.MEDIA) {
    const { results } = await env.DB.prepare("SELECT user_id, id, r2_key FROM media WHERE deleted_at IS NOT NULL AND deleted_at < ?1 LIMIT 200").bind(cutoff).all<{ user_id: string; id: string; r2_key: string }>();
    for (const m of results) {
      await env.MEDIA.delete(m.r2_key);
      await env.DB.batch([descontarBytesR2(env, m.user_id, m.id), env.DB.prepare("DELETE FROM media WHERE user_id = ?1 AND id = ?2").bind(m.user_id, m.id)]); // #358 o total cai na hora
      media++;
    }
  }
  const g = await env.DB.prepare("DELETE FROM gym WHERE deleted_at IS NOT NULL AND deleted_at < ?1").bind(cutoff).run();
  return { media, gyms: Number(g.meta?.changes ?? 0) };
}

/** Sessões abertas há mais de 2 h fecham sozinhas (iniciou = foi). Cron: todas as contas; leitura de estado: só a conta. */
export async function closeStaleSessions(env: Env, uid: string | null = null, now = Date.now()) {
  return env.DB.prepare("UPDATE session SET finished_at = started_at + ?1, closed_by = 'auto' WHERE finished_at IS NULL AND started_at <= ?2 AND (?3 IS NULL OR user_id = ?3) AND " + foraDaCarencia("session.user_id"))
    .bind(MAX_SESSION_MS, now - MAX_SESSION_MS, uid).run();
}

export interface InboxRow { id: string; created_at: number; text: string; action: string; tier: string; status: string; response: string | null; change: unknown; cerebro?: string | null; read_at?: number | null }

/** #692 A sessão `s` só tem séries de músculo fora do plano (rosca de punho)? `plano` = parâmetro ("?4") com o JSON dos músculos do plano; sempre dentro da conta da sessão. */
export const soForaSql = (plano: "?3" | "?4" | "?5") => `(EXISTS (SELECT 1 FROM set_log l WHERE l.user_id = s.user_id AND l.session_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM set_log l WHERE l.user_id = s.user_id AND l.session_id = s.id AND l.muscle IN (SELECT value FROM json_each(${plano}))))`;

export async function weekState(env: Env, uid: string, anyDate: string) {
  const monday = mondayOf(anyDate);
  const dates = weekDates(monday);
  const [from, to] = [dates[0], dates[6]];
  const [att, chk, ses, vol, pains, inbox, cardio] = await env.DB.batch([
    env.DB.prepare("SELECT date, status, reason, source FROM attendance WHERE user_id = ?3 AND date BETWEEN ?1 AND ?2").bind(from, to, uid),
    env.DB.prepare("SELECT date, sleep_h, energy, soreness, stress, food, weight_kg, note FROM checkin WHERE user_id = ?3 AND date BETWEEN ?1 AND ?2").bind(from, to, uid),
    env.DB.prepare(`SELECT id, date, gym_id, started_at, finished_at, closed_by, json_extract(plan, '$.name') AS name, json_extract(plan, '$.groups') AS groups, ${soForaSql("?4")} AS so_fora FROM session s WHERE user_id = ?3 AND date BETWEEN ?1 AND ?2 ORDER BY started_at`).bind(from, to, uid, JSON.stringify(MUSCULOS_DO_PLANO)),
    env.DB.prepare("SELECT l.muscle, COUNT(*) AS sets, COUNT(DISTINCT l.session_id) AS freq FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id WHERE l.user_id = ?3 AND s.date BETWEEN ?1 AND ?2 GROUP BY l.muscle").bind(from, to, uid),
    env.DB.prepare("SELECT id, region, intensity, kind, context, exercicios, created_at FROM pain WHERE user_id = ?1 AND resolved_at IS NULL ORDER BY created_at DESC").bind(uid),
    env.DB.prepare("SELECT id, created_at, text, action, tier, status, response, change, cerebro, read_at FROM inbox WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 20").bind(uid),
    env.DB.prepare("SELECT id, date, type, minutes, intensity, distance_km FROM cardio_log WHERE user_id = ?3 AND date BETWEEN ?1 AND ?2 ORDER BY date, created_at").bind(from, to, uid),
  ]);
  const done: Partial<Record<MuscleId, number>> = {}, freq: Partial<Record<MuscleId, number>> = {};
  for (const r of vol.results as { muscle: MuscleId; sets: number; freq: number }[]) { done[r.muscle] = r.sets; freq[r.muscle] = r.freq; }
  const sessions = ses.results as { id: string; date: string; gym_id: string; started_at: number; finished_at: number | null; closed_by: string | null; name: string; groups: string; so_fora: number }[];
  return {
    monday, dates, done, freq,
    attendance: att.results, checkins: chk.results,
    sessions: sessions.map(({ so_fora, ...s }) => ({ ...s, groups: parse<Group[]>(s.groups, []), ...(so_fora ? { foraDoPlano: true } : {}) })), // #692 o app pula essas ao escolher o grupo do dia
    pains: pains.results as (Omit<Pain, "exercicios"> & { id: string; kind: string; context: string; exercicios: string | null })[],
    inbox: (inbox.results as InboxRow[]).map((i) => ({ ...i, change: parse<unknown>(i.change, null) })),
    // cardio da semana: o app/Claude resumem com cardioWeekSummary (core)
    cardio: (cardio.results as CardioRow[]).map(cardioOut),
  };
}

export interface CardioRow { id: string; date: string; type: string; minutes: number; intensity: string; distance_km: number | null }
export const cardioOut = (r: CardioRow) => ({ id: r.id, date: r.date, type: r.type, minutes: r.minutes, intensity: r.intensity, distanceKm: r.distance_km });

export interface ExerciseSession { sessionId: string; date: string; startedAt: number; gymId: string | null; sets: { setNo: number; kg: number; reps: number; segundos?: number }[] }
/** #248 Lugar do histórico: gym_id da sessão atual (null = sem academia). `undefined` = sem filtro (todas as academias). */
export type Lugar = { gymId: string | null } | undefined;

/** #248 Quais destes exercícios têm histórico por academia (máquina e polia). Os `cus_` pedem o aparelho da conta (uma consulta, só se houver). */
export async function porLocalDe(env: Env, uid: string, ids: readonly string[]): Promise<{ locais: Set<string>; meus: Record<string, { aparelho: string | null }> }> {
  const meus = await mapaPersonalizados(env, uid, ids);
  return { locais: new Set(ids.filter((i) => historicoPorLocal(i, meus))), meus };
}

/** Histórico de UM exercício, sessões da mais recente para trás (paginado por `before` = started_at da última recebida).
 *  #248 `lugar`: só as sessões feitas nessa academia (o chamador só passa quando o exercício é por academia). */
export async function exerciseHistory(env: Env, uid: string, exerciseId: string, before: number | null, limit: number, lugar?: Lugar): Promise<ExerciseSession[]> {
  const filtra = lugar ? 1 : 0, gym = lugar?.gymId ?? null;
  const { results } = await env.DB.prepare(`SELECT s.id AS session_id, s.date, s.started_at, s.gym_id, l.set_no, l.kg, l.reps, l.segundos
    FROM session s JOIN set_log l ON l.user_id = s.user_id AND l.session_id = s.id
    WHERE s.user_id = ?1 AND l.exercise_id = ?2 AND (?3 IS NULL OR s.started_at < ?3) AND (?5 = 0 OR s.gym_id IS ?6)
      AND s.id IN (SELECT s2.id FROM session s2 JOIN set_log l2 ON l2.user_id = s2.user_id AND l2.session_id = s2.id
        WHERE s2.user_id = ?1 AND l2.exercise_id = ?2 AND (?3 IS NULL OR s2.started_at < ?3) AND (?5 = 0 OR s2.gym_id IS ?6) GROUP BY s2.id ORDER BY s2.started_at DESC LIMIT ?4)
    ORDER BY s.started_at DESC, l.set_no`).bind(uid, exerciseId, before, limit, filtra, gym)
    .all<{ session_id: string; date: string; started_at: number; gym_id: string | null; set_no: number; kg: number | null; reps: number | null; segundos: number | null }>();
  const out: ExerciseSession[] = [];
  for (const r of results) {
    let cur = out[out.length - 1];
    if (!cur || cur.sessionId !== r.session_id) { cur = { sessionId: r.session_id, date: r.date, startedAt: r.started_at, gymId: r.gym_id, sets: [] }; out.push(cur); }
    cur.sets.push({ setNo: r.set_no, kg: r.kg ?? 0, reps: r.reps ?? 0, ...(r.segundos ? { segundos: r.segundos } : {}) });
  }
  return out;
}

/** #314 O corte é por exercício E academia (`rn <= n` na janela), nunca por linhas: cada exercício traz as suas n sessões em cada
 *  academia que pediu (a academia pedida nunca é excluída por outra). O LIMIT de linhas é só a conta do pior caso e não corta:
 *  20 exercícios (teto do /api/history/last) × (MAX_PLACES + 1 grupos) × n ≤ 10 sessões × 12 séries. */
const TETO_LINHAS_ULTIMAS = 20 * (MAX_PLACES + 1) * 10 * 12;

/** #248 As últimas `n` sessões de VÁRIOS exercícios numa consulta só (sem N+1). Com `lugar`, os de máquina e polia trazem só as da
 *  academia; sem nenhuma lá, `outra` traz a mais recente de outra academia (só para estimar a carga). */
export async function historicoUltimas(env: Env, uid: string, ids: string[], before: number | null, n: number, lugar: Lugar): Promise<{ history: Record<string, SetLog[][]>; outra: Record<string, { gymId: string | null; sets: SetLog[] }> }> {
  const { locais, meus } = await porLocalDe(env, uid, ids);
  const { results } = await env.DB.prepare(`WITH ss AS (
      SELECT DISTINCT l.exercise_id AS ex, s.id AS sid, s.gym_id AS gym, s.started_at AS st FROM session s JOIN set_log l ON l.user_id = s.user_id AND l.session_id = s.id
      WHERE s.user_id = ?1 AND l.exercise_id IN (SELECT value FROM json_each(?2)) AND (?3 IS NULL OR s.started_at < ?3)),
    rk AS (SELECT ex, sid, gym, st, ROW_NUMBER() OVER (PARTITION BY ex, CASE WHEN ex IN (SELECT value FROM json_each(?4)) THEN gym END ORDER BY st DESC) AS rn FROM ss)
    SELECT rk.ex, rk.sid, rk.gym, rk.st, l.set_no, l.kg, l.reps, l.segundos FROM rk
    JOIN set_log l ON l.user_id = ?1 AND l.session_id = rk.sid AND l.exercise_id = rk.ex
    WHERE rk.rn <= ?5 ORDER BY rk.ex, rk.st DESC, l.set_no LIMIT ${TETO_LINHAS_ULTIMAS}`)
    .bind(uid, JSON.stringify(ids), before, JSON.stringify(lugar ? [...locais] : []), n)
    .all<{ ex: string; sid: string; gym: string | null; st: number; set_no: number; kg: number | null; reps: number | null; segundos: number | null }>();
  const porEx = new Map<string, Map<string, SessaoLugarDb>>();
  for (const r of results) {
    const m = porEx.get(r.ex) ?? porEx.set(r.ex, new Map()).get(r.ex)!;
    const s = m.get(r.sid) ?? m.set(r.sid, { gymId: r.gym, startedAt: r.st, sets: [] }).get(r.sid)!;
    s.sets.push({ n: r.set_no, kg: r.kg ?? 0, reps: r.reps ?? 0, ...(r.segundos ? { segundos: r.segundos } : {}) });
  }
  const history: Record<string, SetLog[][]> = {}, outra: Record<string, { gymId: string | null; sets: SetLog[] }> = {};
  for (const id of ids) {
    const sess = [...(porEx.get(id)?.values() ?? [])];
    if (!sess.length) { history[id] = []; continue; }
    if (!lugar) { history[id] = sess.sort((a, b) => b.startedAt - a.startedAt).slice(0, n).map((x) => x.sets); continue; } // sem lugar pedido: todas as academias
    const e = escolherHistorico(id, sess, lugar.gymId, meus);
    history[id] = e.sessoes.slice(0, n).map((x) => x.sets);
    if (e.outra) outra[id] = { gymId: e.outra.gymId, sets: e.outra.sets };
  }
  return { history, outra };
}
type SessaoLugarDb = { gymId: string | null; startedAt: number; sets: SetLog[] };

/** #249 As últimas `n` sessões TERMINADAS de cada exercício, POR ACADEMIA (o core escolhe o local), numa consulta só. `ids` null = todos.
 *  - Só conta treino terminado (`finished_at`, ou aberto há mais que MAX_SESSION_MS, que o app fecha sozinho): a sessão em andamento, com 1 série, não confirma topo.
 *  - Ordem e corte pelo DIA do treino (`session.date`), depois `started_at`: lançamento retroativo (MCP) não vira a mais recente.
 *  - `ate` (YYYY-MM-DD): só sessões até esse dia (revisão e histórico "como estava naquela data"). Janela de `JANELA_CARGA_DIAS`
 *    até `ate`: limita só a CONTAGEM de estabilidade (as N sessões); a última sessão de cada exercício/academia vem sempre, mesmo
 *    antiga, porque é a referência de "última vez" e de carga.
 *  - #314 `maxEx` (150) vale em CADA uma das duas consultas (janela e "última antes da janela"): o teto real é 2 × maxEx = 300 exercícios,
 *    os de treino mais recente em cada uma; os de fora aparecem como "sem histórico", SEM erro. Documentado e coberto por teste.
 *  - Corte por sessão inteira: as N sessões por exercício/academia vêm completas (sem LIMIT em linhas) e o teto é de exercícios
 *    (`maxEx`, os de treino mais recente), nunca de linhas. Cada exercício tem ≤ 12 séries por sessão.
 *  - `deload`: a sessão não grava deload (nem há coluna). Vale a semana guardada: `week_plan` da segunda-feira do dia, última versão,
 *    `progression.deload.on`. Semana sem plano guardado = sem deload (limite conhecido; se importar, follow-up: coluna na sessão). */
export const JANELA_CARGA_DIAS = 180;
type LinhaCarga = { ex: string; sid: string; gym: string | null; st: number; dt: string; dl: number | null; set_no: number; kg: number | null; reps: number | null; rir: number | null; segundos: number | null };
// as séries das sessões escolhidas (`top`) com o deload da semana de cada uma; o fim é comum às duas consultas
const SERIES_DE_TOP = `SELECT top.ex, top.sid, top.gym, top.st, top.dt, top.dl, l.set_no, l.kg, l.reps, l.rir, l.segundos FROM top
    JOIN set_log l ON l.user_id = ?1 AND l.session_id = top.sid AND l.exercise_id = top.ex
    ORDER BY top.ex, top.dt DESC, top.st DESC, top.sid, l.set_no`;
const TOP_COM_DELOAD = (de: string) => `top AS (SELECT ex, sid, gym, st, dt, COALESCE((SELECT json_extract(w.plan_json, '$.progression.deload.on') FROM week_plan w WHERE w.user_id = ?1 AND w.week_start = date(dt, '-6 days', 'weekday 1')
        ORDER BY w.version DESC LIMIT 1), 0) AS dl FROM ${de})`;
export async function sessoesDeCarga(env: Env, uid: string, ids: readonly string[] | null, ate: string, n = SESSOES_PARA_SUBIR, maxEx = 150): Promise<Map<string, SessaoLugar[]>> {
  const desde = new Date(Date.parse(ate + "T12:00:00Z") - JANELA_CARGA_DIAS * 864e5).toISOString().slice(0, 10);
  const idsJson = ids ? JSON.stringify(ids) : null, fechadas = Date.now() - MAX_SESSION_MS;
  // 1) a janela: nunca olha antes de `desde`
  const { results } = await env.DB.prepare(`WITH ss AS (
      SELECT DISTINCT l.exercise_id AS ex, s.id AS sid, s.gym_id AS gym, s.started_at AS st, s.date AS dt FROM session s JOIN set_log l ON l.user_id = s.user_id AND l.session_id = s.id
      WHERE s.user_id = ?1 AND (s.finished_at IS NOT NULL OR s.started_at <= ?7) AND s.date BETWEEN ?5 AND ?4 AND (?3 IS NULL OR l.exercise_id IN (SELECT value FROM json_each(?3)))),
    rk AS (SELECT ex, sid, gym, st, dt, ROW_NUMBER() OVER (PARTITION BY ex, gym ORDER BY dt DESC, st DESC) AS rn FROM ss),
    exs AS (SELECT ex FROM rk GROUP BY ex ORDER BY MAX(dt) DESC, ex LIMIT ?6),
    ${TOP_COM_DELOAD("rk WHERE rn <= ?2 AND ex IN (SELECT ex FROM exs)")}
    ${SERIES_DE_TOP}`).bind(uid, n, idsJson, ate, desde, maxEx, fechadas).all<LinhaCarga>();
  const por = new Map<string, Map<string, SessaoLugar>>(), daJanela = new Set<string>();
  const juntar = (rows: LinhaCarga[], dest: Map<string, Map<string, SessaoLugar>>) => {
    for (const r of rows) {
      const m = dest.get(r.ex) ?? dest.set(r.ex, new Map()).get(r.ex)!;
      const x = m.get(r.sid) ?? m.set(r.sid, { gymId: r.gym, startedAt: r.st, dia: r.dt, sets: [], ...(r.dl ? { deload: true } : {}) }).get(r.sid)!;
      x.sets.push({ n: r.set_no, kg: r.kg ?? 0, reps: r.reps ?? 0, ...(r.rir != null ? { rir: r.rir } : {}), ...(r.segundos ? { segundos: r.segundos } : {}) });
    }
  };
  juntar(results, por);
  for (const r of results) daJanela.add(`${r.ex}|${r.gym ?? ""}`);
  // 2) só a ÚLTIMA sessão anterior à janela, para o que não tem sessão nela (por exercício e academia): é a referência de "última vez" e de
  //    carga, não entra na contagem de estabilidade. Mesma consulta enxuta: bind, user_id, só `top` com rn = 1.
  const { results: antigas } = await env.DB.prepare(`WITH ss AS (
      SELECT DISTINCT l.exercise_id AS ex, s.id AS sid, s.gym_id AS gym, s.started_at AS st, s.date AS dt FROM session s JOIN set_log l ON l.user_id = s.user_id AND l.session_id = s.id
      WHERE s.user_id = ?1 AND (s.finished_at IS NOT NULL OR s.started_at <= ?7) AND s.date < ?5 AND (?3 IS NULL OR l.exercise_id IN (SELECT value FROM json_each(?3)))),
    rk AS (SELECT ex, sid, gym, st, dt, ROW_NUMBER() OVER (PARTITION BY ex, gym ORDER BY dt DESC, st DESC) AS rn FROM ss
      WHERE (ex || '|' || COALESCE(gym, '')) NOT IN (SELECT value FROM json_each(?2))),
    exs AS (SELECT ex FROM rk GROUP BY ex ORDER BY MAX(dt) DESC, ex LIMIT ?6),
    ${TOP_COM_DELOAD("rk WHERE rn = 1 AND ex IN (SELECT ex FROM exs)")}
    ${SERIES_DE_TOP}`).bind(uid, JSON.stringify([...daJanela]), idsJson, ate, desde, maxEx, fechadas).all<LinhaCarga>();
  if (antigas.length) {
    // halter, barra e peso do corpo têm um histórico só (qualquer academia): sem sessão na janela, vale UMA antiga (a mais recente), não uma por academia
    const velhas = new Map<string, Map<string, SessaoLugar>>();
    juntar(antigas, velhas);
    const cus = [...velhas.keys()].filter((x) => ehIdPersonalizado(x)), meus: Record<string, { aparelho: string | null }> = {};
    for (let k = 0; k < cus.length; k += 20) Object.assign(meus, await mapaPersonalizados(env, uid, cus.slice(k, k + 20))); // 20 por vez
    for (const [ex, m] of velhas) {
      const sess = [...m.entries()].sort(([, a], [, b]) => maisRecente(a, b));
      const mantem = historicoPorLocal(ex, meus) ? sess : sess.slice(0, 1);
      if (!historicoPorLocal(ex, meus) && por.has(ex)) continue; // já tem sessão na janela: a referência existe
      const dest = por.get(ex) ?? por.set(ex, new Map()).get(ex)!;
      for (const [sid, x] of mantem) dest.set(sid, x);
    }
  }
  return new Map([...por].map(([ex, m]) => [ex, [...m.values()].sort(maisRecente)]));
}

/** Resumo do treino encerrado (volume, séries, PRs, médias vs última vez) a partir do que está no banco; grava em session.summary. */
export async function summarizeSession(env: Env, uid: string, sid: string) {
  const ses = await env.DB.prepare("SELECT started_at, finished_at, gym_id FROM session WHERE user_id = ?1 AND id = ?2").bind(uid, sid).first<{ started_at: number; finished_at: number | null; gym_id: string | null }>();
  if (!ses) return null;
  const cur = await env.DB.prepare("SELECT exercise_id, kg, reps, segundos FROM set_log WHERE user_id = ?1 AND session_id = ?2 ORDER BY exercise_id, set_no").bind(uid, sid).all<{ exercise_id: string; kg: number | null; reps: number | null; segundos: number | null }>();
  const current: Record<string, SetLog[]> = {};
  for (const r of cur.results) (current[r.exercise_id] ??= []).push({ kg: r.kg ?? 0, reps: r.reps ?? 0, segundos: r.segundos });
  const ids = Object.keys(current);
  const past: Record<string, SetLog[][]> = {};
  if (ids.length) {
    // #248 máquina e polia: "última vez" e recordes só contra as sessões da mesma academia
    const { locais } = await porLocalDe(env, uid, ids);
    const rows = await env.DB.prepare(`SELECT l.exercise_id, l.session_id, l.kg, l.reps, l.segundos FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id
      WHERE l.user_id = ?1 AND l.session_id <> ?2 AND s.started_at < ?3 AND l.exercise_id IN (SELECT value FROM json_each(?4))
        AND (l.exercise_id NOT IN (SELECT value FROM json_each(?5)) OR s.gym_id IS ?6)
      ORDER BY s.started_at DESC, l.set_no LIMIT 3000`).bind(uid, sid, ses.started_at, JSON.stringify(ids), JSON.stringify([...locais]), ses.gym_id).all<{ exercise_id: string; session_id: string; kg: number | null; reps: number | null; segundos: number | null }>();
    const lastSid: Record<string, string> = {};
    for (const r of rows.results) {
      const list = (past[r.exercise_id] ??= []);
      if (lastSid[r.exercise_id] !== r.session_id) { lastSid[r.exercise_id] = r.session_id; list.push([]); }
      list[list.length - 1].push({ kg: r.kg ?? 0, reps: r.reps ?? 0, segundos: r.segundos });
    }
  }
  const sum = sessionSummary(Math.max(0, (ses.finished_at ?? Date.now()) - ses.started_at), current, past);
  await env.DB.prepare("UPDATE session SET summary = ?3 WHERE user_id = ?1 AND id = ?2").bind(uid, sid, JSON.stringify(sum)).run();
  return sum;
}

export async function lastGroup(env: Env, uid: string, beforeDate: string): Promise<Group | "full" | null> {
  // #692 sessão só de músculo fora do plano (rosca de punho) não decide o grupo do dia seguinte
  const r = await env.DB.prepare(`SELECT json_extract(plan, '$.groups') AS g FROM session s WHERE user_id = ?2 AND date < ?1 AND NOT ${soForaSql("?3")}
    ORDER BY started_at DESC LIMIT 1`).bind(beforeDate, uid, JSON.stringify(MUSCULOS_DO_PLANO)).first<{ g: string }>();
  const g = parse<Group[]>(r?.g, []);
  return g.length === 2 ? "full" : g[0] ?? null;
}

/** Motivo de não dar para planejar: conta sem perfil (Primeiros passos pendentes). #79 sem academia sempre gera (peso corporal). */
export type EmptyReason = "sem_perfil";
export const EMPTY_MSG: Record<EmptyReason, string> = {
  sem_perfil: "complete os Primeiros passos: falta o perfil",
};

export interface DayArgs { date: string; daysLeft: number; minutes?: number; mode?: Mode; focus?: MuscleId[]; gymId?: string; crowded?: boolean }
/** `equipamento: "sem_academia"`: conta sem academia; o treino sai com peso corporal (#79). */
export type DayInputOk = { input: DayInput; gymId: string | null; equipamento?: typeof EQUIPAMENTO_SEM_ACADEMIA; empty?: undefined };
export async function buildDayInput(env: Env, uid: string, a: DayArgs): Promise<DayInputOk | { empty: EmptyReason }> {
  const [profile, gyms, week, lg] = await Promise.all([getProfile(env, uid), listGyms(env, uid), weekState(env, uid, a.date), lastGroup(env, uid, a.date)]);
  if (!profile || semBaseParaGerar(profile, gyms.length)) return { empty: "sem_perfil" };
  const dow = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"][new Date(a.date + "T12:00:00Z").getUTCDay()];
  const wanted = a.gymId ?? profile.dayGym?.[dow];
  const gym = gyms.find((g) => g.id === wanted) ?? gyms[0] ?? null;
  return {
    gymId: gym?.id ?? null, ...(gym ? {} : { equipamento: EQUIPAMENTO_SEM_ACADEMIA }),
    input: {
      targets: weeklyTargets(profile.level, profile.priorities), done: week.done, freq: week.freq,
      priorities: profile.priorities, daysLeft: a.daysLeft, minutes: a.minutes ?? profile.minutes, lastGroup: lg,
      mode: a.mode ?? "normal", focus: a.focus ?? null, equipment: gym ? gym.equipment : equipamentoSemAcademia(profile as { equipamentos?: unknown }), crowded: !!a.crowded,
      prefs: profile.prefs, pinned: profile.pinned, avoid: profile.avoid,
      pains: week.pains.map(dorDaLinha), // #443 com o exercício apontado
      ...entradaTreinoAtual(profile), // #74 "Meu treino atual"
      formato: formatoDe(profile.dynamics), // #125 superséries = preferir pares
    },
  };
}

export const muscleIds = MUSCLE_IDS;

/** Uma dor aberta por região: registrar de novo atualiza intensidade/contexto (ex.: "melhorou"). #443 Os exercícios apontados se somam. */
export async function upsertPain(env: Env, uid: string, b: Record<string, unknown>, envio?: Envio): Promise<{ id: string }> {
  const region = oneOf(b.region, "region", PAIN_REGIONS.map((r) => r.id));
  const lp = await limpador(env, uid); // #231 contexto da dor é texto livre (app e MCP)
  const cru = str(b.context, "context", 300, false);
  const apontado = b.exerciseId == null ? [] : [oneOf(b.exerciseId, "exerciseId", EXERCISES.map((e) => e.id))];
  const intensity = int(b.intensity, "intensity", 1, 3), kind = lp.texto(str(b.kind, "kind", 40, false), 40), context = lp.texto(cru, 300);
  const open = await env.DB.prepare("SELECT id, context FROM pain WHERE user_id = ?1 AND region = ?2 AND resolved_at IS NULL").bind(uid, region).first<{ id: string; context: string | null }>();
  // #443 os ids saem do texto ANTES do filtro (o nome cortado não solta o exercício); do contexto já gravado, os de dor antiga sem a coluna
  const novos = JSON.stringify(exerciciosApontados({ context: open?.context }, { context: cru, exercicios: apontado }));
  if (open) {
    await env.DB.batch([env.DB.prepare(`UPDATE pain SET intensity = ?3, kind = COALESCE(?4, kind), context = COALESCE(?5, context),
      exercicios = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(COALESCE(pain.exercicios, '[]')) UNION SELECT value FROM json_each(?6)))
      WHERE id = ?1 AND user_id = ?2`).bind(open.id, uid, intensity, kind, context, novos), ...marcarEnvio(env, uid, envio, open.id)]);
    return { id: open.id };
  }
  const pid = crypto.randomUUID();
  await env.DB.batch([env.DB.prepare("INSERT INTO pain (user_id, id, region, intensity, kind, context, exercicios, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(uid, pid, region, intensity, kind, context, novos, Date.now()),
    ...marcarEnvio(env, uid, envio, pid)]); // #740
  return { id: pid };
}

// ---- limite de requisições por usuário (janela fixa no D1; ver ADR-0007) ----
export const RATE_LIMITS = {
  write: { max: 120, windowMs: 60_000 }, upload: { max: 20, windowMs: 10 * 60_000 }, geocode: { max: 1, windowMs: 1000 }, // geocode: 1 req/s (política do Nominatim)
  uso: { max: 1, windowMs: 60_000 }, // #377 medição de uso: 1 lote por minuto por conta (não gasta a cota diária de escritas da pessoa)
  dia: { max: COTA_ESCRITAS_DIA, windowMs: 86_400_000 }, // #56: escritas + uploads por pessoa por dia UTC
} as const;
export type RateBucket = Exclude<keyof typeof RATE_LIMITS, "dia">;

const contarBalde = async (env: Env, uid: string, bucket: keyof typeof RATE_LIMITS, now: number, max: number = RATE_LIMITS[bucket].max) => {
  const { windowMs } = RATE_LIMITS[bucket], w = now - (now % windowMs);
  const r = await env.DB.prepare(`INSERT INTO rate_limit (user_id, bucket, window_start, count) VALUES (?1, ?2, ?3, 1)
    ON CONFLICT(user_id, bucket) DO UPDATE SET count = CASE WHEN window_start = ?3 THEN count + 1 ELSE 1 END, window_start = ?3
    WHERE window_start != ?3 OR count < ?4
    RETURNING count`).bind(uid, bucket, w, max).first<{ count: number }>();
  return !r ? Math.ceil((w + windowMs - now) / 1000) : 0;
};

/** Conta +1 na janela atual e devolve quantos segundos esperar se passou do limite (0 = liberado).
 *  Escrita e upload também contam na cota diária da fase (exceto o dono). O total global inclui as escritas liberadas do dono. */
export async function hitRateLimit(env: Env, uid: string, bucket: RateBucket, now = Date.now(), somarGlobal = true): Promise<number> {
  const wait = await contarBalde(env, uid, bucket, now);
  if (wait || bucket === "geocode") return wait;
  if (bucket === "uso") return 0; // #377 fora da cota da pessoa; a rota soma o peso real do lote na cota global
  const cotas = await lerCotasConta(env, uid);
  if (cotas) {
    const espera = await contarBalde(env, uid, "dia", now, cotas.escritasDia);
    if (espera) throw new HttpError(429, COTA_MSG.escritas, "cota_conta", espera);
  }
  // rejeitada não soma: uma conta não esgota a cota global com 429. Upload passa somarGlobal=false e soma só se for aceito (#202).
  if (somarGlobal) await somarEscrita(env, now).run();
  return 0;
}

export const GEOCODE_GAP_MS = 1000;
/** Limite GLOBAL do Nominatim (todas as contas juntas): 1 consulta por segundo. Atômico: só uma requisição ganha a vaga.
 *  Devolve 0 se pode consultar, ou os segundos a esperar. */
export async function takeGeocodeSlot(env: Env, now = Date.now()): Promise<number> {
  const r = await env.DB.prepare("UPDATE geocode_gate SET last_at = ?1 WHERE id = 1 AND last_at <= ?2").bind(now, now - GEOCODE_GAP_MS).run();
  if (r.meta.changes) return 0;
  const row = await env.DB.prepare("SELECT last_at FROM geocode_gate WHERE id = 1").first<{ last_at: number }>();
  return Math.max(1, Math.ceil(((row?.last_at ?? now) + GEOCODE_GAP_MS - now) / 1000));
}

// ---- direitos da conta (LGPD) ----
/** Tabelas de dado pessoal (todas têm user_id). Ordem de apagar: filhas antes das mães. */
export const USER_TABLES = ["oauth_code_usado", "oauth_code", "set_log", "exercise_skip", "media", "week_plan", "day_override", "day_plan", "session", "attendance", "checkin", "pain", "inbox", "plan_edit", "food_log", "measurement", "gym_weekday", "gym", "profile_history", "profile", "mcp_token", "rate_limit", "cardio_log", "push_subscription", "rest_timer", "meal_template", "diet_target_history", "checkout", "health_exam", "reminder_state", "food_item", "porcao_pessoal", "porcao_cache", "porcao_sombra", "claude_memory", "claude_heartbeat", "busca", "auth_challenge", "recovery_codes", "sessions", "passkeys", "user_google", "invites", "consent", "ui_pref", "mcp_previa", "exercicio_personalizado", "conta_versao", "chave_ia_uso", "chave_ia_evento", "chave_ia_chamada", "chave_ia", "chat_proposta", "rotina_chat", "conversa_msg", "conversa", "food_nao_comi", "admin_log", "conta_evento", "espelho_uso", "espelho_token", "espelho_conta", "envio_unico", "categoria_corte"] as const;

type DecisaoExport = { sql: string; fora?: Record<string, string> } | { segredo: string; colunas: string[] };
/** Fora de USER_TABLES, mas da pessoa: o registro dos pedidos do titular fica depois da conta, sem ela (docs/18 §4.4). */
export const TABELAS_EXTRA_DO_EXPORT = ["pedido_titular"] as const;
const INTERNO = "número interno da linha, sem informação sua";
const HASH_DE_ACESSO = "hash de um segredo de entrada: serve para autenticar";
/** O cadastro (tabela `user`, que se acha pelo `id`): todas as colunas. */
export const EXPORT_CONTA = { sql: "SELECT id, email, name, sobrenome, sexo, nascimento, altura_cm, peso_kg, role, created_at, last_seen_at, onboarding_done_at, deleted_at, fase_id, espelho_autorizado, em_revisao, bloqueado_ate, bloqueio_renovado, bloqueio_aviso, exclusao_nao_antes FROM user WHERE id = ?1", fora: {} as Record<string, string> };
/** #622 Cada tabela de USER_TABLES tem decisão: sai no export (o SELECT, filtrado pela conta; coluna que fica vai em `fora`, com o
 *  motivo) ou é segredo. Tabela nova sem decisão não compila; tabela ou coluna nova quebra o teste (direitos-622). A chave no arquivo
 *  é o nome da tabela (docs/export.md). */
export const EXPORT_TABELAS: Record<(typeof USER_TABLES)[number] | (typeof TABELAS_EXTRA_DO_EXPORT)[number], DecisaoExport> = {
  profile: { sql: "SELECT data, updated_at FROM profile WHERE user_id = ?1", fora: { corrigido: INTERNO } },
  profile_history: { sql: "SELECT data, created_at FROM profile_history WHERE user_id = ?1 ORDER BY created_at", fora: { id: INTERNO, rascunho: INTERNO } },
  gym: { sql: "SELECT id, name, equipment, busy_hours, kind, lat, lng, address, sort, created_at, deleted_at FROM gym WHERE user_id = ?1 ORDER BY sort" },
  day_plan: { sql: "SELECT date, gym_id, input, plan, source, created_at FROM day_plan WHERE user_id = ?1 ORDER BY date" },
  session: { sql: "SELECT id, date, gym_id, plan, started_at, finished_at, closed_by, feedback, summary FROM session WHERE user_id = ?1 ORDER BY started_at" },
  set_log: { sql: "SELECT session_id, exercise_id, muscle, set_no, kg, reps, segundos, rir, created_at FROM set_log WHERE user_id = ?1 ORDER BY created_at", fora: { id: INTERNO } },
  exercise_skip: { sql: "SELECT session_id, exercise_id, reason, created_at FROM exercise_skip WHERE user_id = ?1 ORDER BY created_at" },
  attendance: { sql: "SELECT date, status, reason, source, updated_at FROM attendance WHERE user_id = ?1 ORDER BY date" },
  checkin: { sql: "SELECT date, sleep_h, energy, soreness, stress, food, weight_kg, note, updated_at FROM checkin WHERE user_id = ?1 ORDER BY date" },
  pain: { sql: "SELECT id, region, intensity, kind, context, exercicios, created_at, resolved_at FROM pain WHERE user_id = ?1 ORDER BY created_at" },
  inbox: { sql: "SELECT id, created_at, text, action, tier, status, response, change, answered_at, cerebro, read_at FROM inbox WHERE user_id = ?1 ORDER BY created_at" },
  plan_edit: { sql: "SELECT id, date, edit, issues, review, review_note, created_at FROM plan_edit WHERE user_id = ?1 ORDER BY created_at" },
  food_log: { sql: "SELECT id, date, raw_text, meal, items, kcal, protein, kcal_est, protein_est, manual, source, confidence, created_at, lote, via, raw_original, corrigido_at, antes, bebida, bebida_ml, bebida_teor, bebida_estimada, bebida_diario, carb, fat FROM food_log WHERE user_id = ?1 ORDER BY created_at" },
  measurement: { sql: "SELECT date, arm_cm, waist_cm, shoulder_cm, updated_at FROM measurement WHERE user_id = ?1 ORDER BY date" },
  media: { sql: "SELECT id, kind, mime, bytes, equipment_id, exercise_id, gym_id, note, setup, created_at, deleted_at FROM media WHERE user_id = ?1 ORDER BY created_at", fora: { r2_key: "caminho interno do arquivo no armazenamento (leva o identificador da conta)" } },
  gym_weekday: { sql: "SELECT gym_id, weekday FROM gym_weekday WHERE user_id = ?1 ORDER BY weekday" },
  mcp_token: { sql: "SELECT id, label, kind, escopo, client_id, created_at, expires_at, last_used_at, revoked_at FROM mcp_token WHERE user_id = ?1 ORDER BY created_at", fora: { hash: HASH_DE_ACESSO, refresh_hash: HASH_DE_ACESSO } },
  week_plan: { sql: "SELECT week_start, version, plan_json, source, created_at FROM week_plan WHERE user_id = ?1 ORDER BY week_start, version" },
  day_override: { sql: "SELECT date, kind, opts, updated_at FROM day_override WHERE user_id = ?1 ORDER BY date" },
  cardio_log: { sql: "SELECT id, date, type, minutes, intensity, distance_km, created_at FROM cardio_log WHERE user_id = ?1 ORDER BY date, created_at" },
  meal_template: { sql: "SELECT id, name, meal, text, kcal, protein, created_at FROM meal_template WHERE user_id = ?1 ORDER BY created_at" },
  diet_target_history: { sql: "SELECT id, date, kcal_before, kcal_after, adjust, tdee, trend_kg_week, code, reason, created_at FROM diet_target_history WHERE user_id = ?1 ORDER BY date, created_at" },
  checkout: { sql: "SELECT date, trained, cardio_json, water_ml, alcohol_yes, alcohol_units, smoke, smoke_qty, caffeine_late, mood, sleep_ok, note, motivo_falta, source, updated_at FROM checkout WHERE user_id = ?1 ORDER BY date" },
  health_exam: { sql: "SELECT id, label, created_at, raw_text, expires_at, analyzed_at, summary_json, status FROM health_exam WHERE user_id = ?1 ORDER BY created_at" },
  reminder_state: { sql: "SELECT last_open, snoozed_on, absence_days, absence_from, absence_to, updated_at FROM reminder_state WHERE user_id = ?1" },
  food_item: { sql: "SELECT key, name, kcal, protein, carb, fat, units, source, uses, last_used_at, updated_at FROM food_item WHERE user_id = ?1 ORDER BY key" },
  claude_memory: { sql: "SELECT id, fact, source, created_at, updated_at, expires_at FROM claude_memory WHERE user_id = ?1 ORDER BY created_at" },
  claude_heartbeat: { sql: "SELECT origem, at FROM claude_heartbeat WHERE user_id = ?1 ORDER BY origem" },
  // #54: credenciais sem segredo (nem hash): passkey só id/datas, sessão sem id_hash, código só a data de uso
  passkeys: { sql: "SELECT id, alg, counter, transports, synced, created_at, last_used_at, apagar_apos FROM passkeys WHERE user_id = ?1 ORDER BY created_at", fora: { public_key: "chave da passkey: material de autenticação" } },
  sessions: { sql: "SELECT id, created_at, expires_at, last_seen_at, user_agent, via, reauth_at, reauth_via, trava, aviso_ok, apagar_apos FROM sessions WHERE user_id = ?1 ORDER BY created_at", fora: { id_hash: HASH_DE_ACESSO } },
  recovery_codes: { sql: "SELECT created_at, used_at, apagar_apos FROM recovery_codes WHERE user_id = ?1 ORDER BY created_at", fora: { code_hash: HASH_DE_ACESSO } },
  // #55: o e-mail de um convite que eu criei é de outra pessoa: não sai no meu export
  // #234: convites só saem no export da conta de administração (owner); a conta de treino não leva nenhum (nem o reset que é para ela)
  invites: { sql: "SELECT id, CASE WHEN user_id = ?1 THEN email END AS email, CASE WHEN user_id = ?1 THEN nome END AS nome, fase_id, papel, created_at, expires_at, used_at, CASE WHEN user_id = ?1 THEN 'para_mim' ELSE 'criado_por_mim' END AS tipo FROM invites WHERE (created_by = ?1 OR user_id = ?1) AND (SELECT role FROM user WHERE id = ?1) = 'owner' ORDER BY created_at", fora: { code_hash: HASH_DE_ACESSO, created_by: "identificador da conta que convidou", used_by: "identificador da conta que usou o convite" } },
  // #62 + #375: histórico dos consentimentos (item, aceito/revogado, versão, hash do texto, controle e data em UTC); o HMAC do IP não sai
  consent: { sql: "SELECT doc AS item, acao, versao, hash, controle, aceito_em, strftime('%Y-%m-%dT%H:%M:%SZ', aceito_em / 1000, 'unixepoch') AS aceito_em_utc FROM consent WHERE user_id = ?1 ORDER BY id", fora: { id: INTERNO, ip_hash: "HMAC do IP: pseudônimo usado só como prova do aceite" } },
  // #73 preferências de interface (datas de "dispensar" e "lembrar depois")
  // #397 + aparência (tema, modo, vidro, graf; NULL = padrão)
  ui_pref: { sql: "SELECT boas_vindas_dispensado_em, perfil_adiado_em, comida_aprovacao, comida_medias, tema, modo, vidro, graf, updated_at FROM ui_pref WHERE user_id = ?1" },
  // #81 prévias do MCP (o token só existe como hash e não sai)
  mcp_previa: { sql: "SELECT kind, payload, result, created_at, expires_at, used_at FROM mcp_previa WHERE user_id = ?1 ORDER BY created_at", fora: { token_hash: HASH_DE_ACESSO } },
  // #80 porções: as pessoais, a comparação do modo sombra (sem texto) e o cache da IA (só o hash do texto)
  porcao_pessoal: { sql: "SELECT alimento, medida, gramas, n, origem, updated_at FROM porcao_pessoal WHERE user_id = ?1 ORDER BY alimento, medida" },
  porcao_sombra: { sql: "SELECT categoria, concordou, erro_g, comparacao, created_at FROM porcao_sombra WHERE user_id = ?1 ORDER BY created_at", fora: { id: INTERNO } },
  porcao_cache: { sql: "SELECT chave, itens, provedor, created_at FROM porcao_cache WHERE user_id = ?1 ORDER BY created_at" },
  // #107 exercícios personalizados (nome, músculo, aparelho, descrição e o link do vídeo)
  exercicio_personalizado: { sql: "SELECT id, nome, musculo, aparelho, descricao, video_url, criado_por, created_at, updated_at FROM exercicio_personalizado WHERE user_id = ?1 ORDER BY created_at" },
  // #88 chaves de API: SÓ metadados (nunca ciphertext, iv nem a DEK cifrada), o gasto por dia e a trilha de auditoria
  // #138 + subida pendente, pausa do disjuntor e o aceite do aviso grátis; as chamadas dos últimos 10 min (só valor e data)
  chave_ia: { sql: "SELECT id, provedor, apelido, ultimos4, impressao, kek_versao, modelos_json, modelo, esforco, teto_dia, teto_mes, criado_em, usado_em, ativo, teto_dia_pend, teto_mes_pend, pend_vale_em, pausada_em, pausa_motivo, aviso_gratis_em FROM chave_ia WHERE user_id = ?1 ORDER BY criado_em", fora: { ciphertext: "a sua chave de API, cifrada", iv: "parte da cifra da chave de API", dek_cifrada: "parte da cifra da chave de API" } },
  chave_ia_uso: { sql: "SELECT chave_id, dia, usd_micro, chamadas, tokens_in, tokens_out FROM chave_ia_uso WHERE user_id = ?1 ORDER BY dia" },
  chave_ia_evento: { sql: "SELECT chave_id, tipo, codigo, criado_em FROM chave_ia_evento WHERE user_id = ?1 ORDER BY id", fora: { id: INTERNO } },
  chave_ia_chamada: { sql: "SELECT chave_id, em, usd_micro FROM chave_ia_chamada WHERE user_id = ?1 ORDER BY em", fora: { id: INTERNO } },
  // #134 histórico do Chat: as conversas e as mensagens (o texto é da própria pessoa)
  conversa: { sql: "SELECT id, titulo, created_at, updated_at FROM conversa WHERE user_id = ?1 ORDER BY created_at" },
  conversa_msg: { sql: "SELECT conversa_id, id, papel, texto, pedido_id, created_at FROM conversa_msg WHERE user_id = ?1 ORDER BY conversa_id, created_at" },
  // #89 propostas da IA do Chat e as rotinas do cron
  chat_proposta: { sql: "SELECT id, conversa_id, pedido_id, ferramenta, args, previa, status, resultado, criado_em, resolvido_em FROM chat_proposta WHERE user_id = ?1 ORDER BY criado_em" },
  rotina_chat: { sql: "SELECT rotina, ligada, hora, provedor, ultima_dia, atualizado_em FROM rotina_chat WHERE user_id = ?1 ORDER BY rotina" },
  // #115 "não comi" (dia e refeição)
  food_nao_comi: { sql: "SELECT date, meal, via, created_at FROM food_nao_comi WHERE user_id = ?1 ORDER BY date, meal" },
  // #170 Google conectado: o sub (identificador do Google) e o e-mail do momento do vínculo
  user_google: { sql: "SELECT sub, email_no_vinculo, created_at, last_used_at FROM user_google WHERE user_id = ?1" },
  // #234 log de administração: só existe na conta de administração (na de treino sai vazio)
  admin_log: { sql: "SELECT acao, alvo, created_at, prova, pedido FROM admin_log WHERE user_id = ?1 ORDER BY created_at, id", fora: { id: INTERNO } },
  // #779 registro de segurança: `dia` preenchido = soma (tentativas sem sucesso, ou iguais além do teto) a partir de `created_at`; `por` = administração
  conta_evento: { sql: "SELECT tipo, meio, resultado, aparelho, por, vezes, created_at, dia FROM conta_evento WHERE user_id = ?1 ORDER BY created_at, id", fora: { id: INTERNO } },
  // #216 token do espelho (só metadados, nunca o hash) e cada uso (quando, lote e contagens)
  espelho_token: { sql: "SELECT id, created_at, expires_at, revoked_at, last_used_at FROM espelho_token WHERE user_id = ?1 ORDER BY created_at", fora: { hash: HASH_DE_ACESSO } },
  espelho_uso: { sql: "SELECT token_id, at, lote, de, contagens FROM espelho_uso WHERE user_id = ?1 ORDER BY at, id", fora: { id: INTERNO } },
  espelho_conta: { sql: "SELECT ok_at, gerado_em, aviso_em FROM espelho_conta WHERE user_id = ?1" }, // só existe no staging (a conta-espelho)
  // #616 os pedidos da pessoa (excluir conta ou categoria): sem o código de consulta e sem o controle interno da rotina
  pedido_titular: { sql: "SELECT id, tipo, categoria, estado, criado_em, expira_em, confirmado_em, executar_em, encerrado_em, contagens, verificacao, origem, prova, recebido_em, respondido_em FROM pedido_titular WHERE user_id = ?1 ORDER BY criado_em", fora: { codigo: "código de consulta do pedido: quem o tem consulta o estado sem entrar", tentativas: "controle interno da rotina que apaga", reservado_ate: "controle interno da rotina que apaga", desfazendo: "controle interno da rotina que termina um desfazer interrompido" } },
  // #622 o que ainda não saía e não é segredo
  rate_limit: { sql: "SELECT bucket, window_start, count FROM rate_limit WHERE user_id = ?1 ORDER BY bucket" },
  rest_timer: { sql: "SELECT session_id, fire_at, sent_at FROM rest_timer WHERE user_id = ?1 ORDER BY fire_at" },
  // o endereço e as chaves do aviso deixam qualquer um mandar notificação para o aparelho: ficam
  push_subscription: { sql: "SELECT created_at FROM push_subscription WHERE user_id = ?1 ORDER BY created_at", fora: { endpoint: "endereço do aviso no aparelho: quem o tem pode mandar notificação", p256dh: "chave do aviso no aparelho", auth: "chave do aviso no aparelho" } },
  // #646 quando cada categoria foi apagada (a fila antiga de um aparelho não a traz de volta)
  categoria_corte: { sql: "SELECT categoria, em FROM categoria_corte WHERE user_id = ?1 ORDER BY em, categoria" },
  envio_unico: { sql: "SELECT ref, criado_em FROM envio_unico WHERE user_id = ?1 ORDER BY criado_em", fora: { chave: "código calculado (hash) da chave do envio: só reconhece o reenvio", impressao: "código calculado (hash) do registro ou do arquivo, sem o conteúdo: só confere o reenvio" } }, // #740
  conta_versao: { sql: "SELECT versao FROM conta_versao WHERE user_id = ?1" },
  busca: { sql: "SELECT texto, fonte, ref, date FROM busca WHERE user_id = ?1 ORDER BY date, fonte, ref" }, // cópia para a busca da IA
  auth_challenge: { segredo: "desafio de passkey em andamento: vale minutos e serve para autenticar", colunas: ["id", "challenge", "kind", "user_id", "data", "expires_at"] },
  oauth_code: { segredo: "código de autorização de uso único (hash e desafio PKCE): vale minutos e vira token", colunas: ["code_hash", "user_id", "client_id", "redirect_uri", "code_challenge", "resource", "expires_at", "escopo"] },
  oauth_code_usado: { segredo: "hash de código de autorização já usado: só serve para recusar o reuso", colunas: ["code_hash", "user_id", "token_id", "expires_at"] },
};

/** Tudo da conta em JSON (mídia: só metadados; tokens: sem hash). */
export async function exportAccount(env: Env, uid: string) {
  const q = (sql: string) => env.DB.prepare(sql).bind(uid);
  const tabelas = Object.entries(EXPORT_TABELAS).flatMap(([nome, d]) => ("sql" in d ? [{ nome, sql: d.sql }] : []));
  // #377/#622 a medição não tem user_id: só a da própria conta, achada pelo HMAC; o pseudônimo, a marca e o salt não saem
  const meus = await pseudonimosDaConta(env, uid), marcas = await marcasDaConta(env, uid);
  const res = await env.DB.batch([
    q(EXPORT_CONTA.sql),
    ...tabelas.map((t) => q(t.sql)),
    env.DB.prepare(`SELECT dia, tela, contagem, segundos FROM uso_detalhado WHERE pseudonimo IN (${meus.map((_, i) => `?${i + 1}`).join(", ")}) ORDER BY dia, tela`).bind(...meus),
    env.DB.prepare(`SELECT m.dia, m.evento, m.chave, m.eventos FROM uso_marca_dia m JOIN json_each(?1) j
      ON m.dia = json_extract(j.value, '$.dia') AND m.marca = json_extract(j.value, '$.marca') ORDER BY m.dia, m.evento, m.chave`).bind(JSON.stringify(marcas)),
    // #565 as decisões de revisão sobre o titular: só ação e data, sem quem decidiu
    q("SELECT acao, created_at FROM admin_log WHERE alvo = ?1 AND acao LIKE 'revisao%' ORDER BY created_at, id"),
    // #621 o que o contato pediu em nome do titular (e quando foi desfeito): ação, data e o tipo da prova, sem quem abriu
    q("SELECT acao, pedido, prova, created_at FROM admin_log WHERE alvo = ?1 AND acao LIKE 'canal%' ORDER BY created_at, id"),
  ]);
  const out: Record<string, unknown> = { formato: "ciclo-export-1", exportadoEm: new Date().toISOString(), user: res[0]!.results[0] ?? null };
  tabelas.forEach((t, i) => { const linhas = res[i + 1]!.results; out[t.nome] = t.nome === "profile" ? linhas[0] ?? null : linhas; });
  out.medicao_detalhada = res[res.length - 4]!.results;
  out.medicao_do_dia = res[res.length - 3]!.results;
  out.revisao_decisoes = res[res.length - 2]!.results;
  out.pedidos_pelo_contato = res[res.length - 1]!.results;
  return out;
}

/** A dona com outras contas não sai (#54). Avaliada em cada DELETE do lote: como a linha do user some por último,
 *  a condição é a mesma em todo o lote, e uma conta nova criada no meio faz o lote inteiro não apagar nada. */
export const donaComOutras = (p: string) => `((SELECT role FROM user WHERE id = ${p}) IS 'owner' AND (SELECT COUNT(*) FROM user) > 1)`; // IS: conta já apagada = falso, não NULL
const DONA_COM_OUTRAS = donaComOutras("?1");

/** #616 §4.4 "depois de encerrado, só o dia": o `soDia` do core em SQL (início do dia em America/Sao_Paulo). */
export const diaSql = (x: string) => `((CAST(${x} AS INTEGER) - 10800000) / 86400000 * 86400000 + 10800000)`;
const DATAS_NO_DIA = ["criado_em", "expira_em", "confirmado_em", "executar_em"].map((c) => `${c} = ${diaSql(c)}`).join(", ");

/** Tudo o que ainda é da conta, um SELECT COUNT por lugar. Antes de apagar vira a `contagens` do pedido; depois, a verificação
 *  do executor (#618): qualquer número diferente de zero é sobra. */
export async function alvosDaConta(env: Env, uid: string): Promise<{ nome: string; stmt: D1PreparedStatement }[]> {
  const q = (nome: string, sql: string, ...a: unknown[]) => ({ nome, stmt: env.DB.prepare(sql).bind(...a) });
  // t é constante do código, não do usuário
  return [
    ...USER_TABLES.map((t) => q(t, `SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?1`, uid)),
    q("user", "SELECT COUNT(*) AS n FROM user WHERE id = ?1", uid),
    q("invites_ligados", "SELECT COUNT(*) AS n FROM invites WHERE created_by = ?1 OR used_by = ?1", uid),
    q("admin_log_alvo", "SELECT COUNT(*) AS n FROM admin_log WHERE alvo = ?1", uid),
    ...(await pseudonimosDaConta(env, uid)).map((p) => q("uso_detalhado", "SELECT COUNT(*) AS n FROM uso_detalhado WHERE pseudonimo = ?1", p)),
    ...(await marcasDaConta(env, uid)).map((m) => q("uso_marca_dia", "SELECT COUNT(*) AS n FROM uso_marca_dia WHERE dia = ?1 AND marca = ?2", m.dia, m.marca)),
  ];
}
/** Roda os SELECTs num lote e devolve só os lugares com alguma coisa ({nome: quantos}). */
export async function contarAlvos(env: Env, alvos: { nome: string; stmt: D1PreparedStatement }[], res?: D1Result[]) {
  const r = res ?? await env.DB.batch(alvos.map((a) => a.stmt)), out: Record<string, number> = {};
  alvos.forEach((a, i) => { const n = (r[i]!.results[0] as { n: number }).n; if (n) out[a.nome] = (out[a.nome] ?? 0) + n; });
  return out;
}

/** Todos os objetos do R2 sob o prefixo. */
export async function listarR2(env: Env, prefix: string) {
  const out: { key: string; uploaded?: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.MEDIA!.list({ prefix, cursor, limit: 1000 });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}
export async function apagarDoR2(env: Env, chaves: string[]) {
  for (let i = 0; i < chaves.length; i += 1000) await env.MEDIA!.delete(chaves.slice(i, i + 1000));
}
/** #350 marcadores de órfão (idempotente): se o processo morrer entre o D1 e o R2, a limpeza de órfãos termina o serviço. */
export async function marcarOrfaos(env: Env, chaves: string[]) {
  // #618 quem já tem marcador não é gravado de novo: interrompida no meio, a rodada seguinte continua de onde parou
  const marcadas = new Set<string>();
  for (const pasta of new Set(chaves.map((k) => k.slice(0, k.lastIndexOf("/") + 1)))) for (const o of await listarR2(env, ORFAOS + pasta)) marcadas.add(o.key);
  chaves = chaves.filter((k) => !marcadas.has(ORFAOS + k));
  for (let i = 0; i < chaves.length; i += 50) await Promise.all(chaves.slice(i, i + 50).map((k) => env.MEDIA!.put(ORFAOS + k, "")));
}

/** Apaga a conta inteira, D1 PRIMEIRO (#618, docs/18 §4.2): marcadores de órfão, um lote do D1 (tudo ou nada) e só então os
 *  objetos do R2. Devolve false (sem apagar nada) se a conta for a dona e houver outras: a condição vai dentro do lote.
 *  Pode rodar de novo sobre a mesma conta. O pedido do titular fica em `executado`: só o executor marca `comprovado`, depois
 *  de verificar que não sobrou nada. */
export async function deleteAccount(env: Env, uid: string): Promise<boolean> {
  let chaves: string[] = [];
  if (env.MEDIA) {
    const { results } = await env.DB.prepare("SELECT r2_key FROM media WHERE user_id = ?1").bind(uid).all<{ r2_key: string }>();
    chaves = [...new Set([...results.map((r) => r.r2_key), ...(await listarR2(env, mediaPrefix(uid))).map((o) => o.key)])];
    await marcarOrfaos(env, chaves);
  }
  const contagens = await contarAlvos(env, await alvosDaConta(env, uid));
  if (chaves.length) contagens.r2 = chaves.length;
  // #377 a medição detalhada não tem user_id (só o pseudônimo): sai pelo HMAC da conta, no mesmo lote
  const usoDet = await pseudonimosDaConta(env, uid), usoMarcas = await marcasDaConta(env, uid);
  const res = await env.DB.batch([
    // #358 os bytes de mídia da conta saem do total do R2 na hora (antes de as linhas irem embora)
    env.DB.prepare(`UPDATE uso_dia SET r2_bytes = MAX(0, r2_bytes - COALESCE((SELECT SUM(bytes) FROM media WHERE user_id = ?2), 0)) WHERE dia = ?1 AND NOT ${donaComOutras("?2")}`).bind(DIA_R2_TOTAL, uid),
    // #618 o que é de outra conta mas fala desta: o registro da administração perde o alvo (a conta e os convites dela) e o
    // convite que a trouxe (e-mail e nome) sai. Antes das tabelas: os ids saem das linhas que vão ser apagadas
    env.DB.prepare(`UPDATE admin_log SET alvo = NULL WHERE (alvo = ?1 OR alvo IN (SELECT id FROM invites WHERE used_by = ?1 OR user_id = ?1
      OR email = (SELECT email FROM user WHERE id = ?1))) AND NOT ${DONA_COM_OUTRAS}`).bind(uid),
    env.DB.prepare(`DELETE FROM invites WHERE (used_by = ?1 OR email = (SELECT email FROM user WHERE id = ?1)) AND NOT ${DONA_COM_OUTRAS}`).bind(uid),
    // #618 o hash do token do espelho fica 30 dias sem a pessoa: é como o staging fica sabendo que a conta acabou
    env.DB.prepare(`INSERT OR IGNORE INTO espelho_token_apagado (hash, apagado_em) SELECT hash, ?2 FROM espelho_token WHERE user_id = ?1 AND NOT ${DONA_COM_OUTRAS}`).bind(uid, Date.now()),
    // t e DONA_COM_OUTRAS são constantes do código, não do usuário
    // #565 #621 os registros de revisão e do contato ficam, sem apontar para a conta apagada
    env.DB.prepare(`UPDATE admin_log SET alvo = NULL WHERE alvo = ?1 AND (acao LIKE 'revisao%' OR acao LIKE 'canal%') AND NOT ${DONA_COM_OUTRAS}`).bind(uid),
    ...USER_TABLES.map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?1 AND NOT ${DONA_COM_OUTRAS}`).bind(uid)),
    ...usoDet.map((p) => env.DB.prepare(`DELETE FROM uso_detalhado WHERE pseudonimo = ?2 AND NOT ${DONA_COM_OUTRAS}`).bind(uid, p)),
    // #377 a marca do dia da conta (dias ainda não fechados): a pessoa sai também da contagem de pessoas do dia
    ...usoMarcas.map((m) => env.DB.prepare(`DELETE FROM uso_marca_dia WHERE dia = ?2 AND marca = ?3 AND NOT ${DONA_COM_OUTRAS}`).bind(uid, m.dia, m.marca)),
    env.DB.prepare(`DELETE FROM invites WHERE created_by = ?1 AND NOT ${DONA_COM_OUTRAS}`).bind(uid), // convites que a conta criou
    // #616 o que já tinha terminado (ou nem foi confirmado) fica sem a pessoa e só com o dia
    env.DB.prepare(`UPDATE pedido_titular SET user_id = NULL, reservado_ate = NULL, ${DATAS_NO_DIA},
      encerrado_em = COALESCE(encerrado_em, ${diaSql("CASE WHEN estado = 'aguardando_confirmacao' THEN MIN(expira_em, ?2) ELSE ?2 END")}),
      estado = CASE WHEN estado = 'aguardando_confirmacao' THEN 'expirado' ELSE estado END
      WHERE user_id = ?1 AND estado IN ('aguardando_confirmacao', 'expirado', 'cancelado', 'comprovado') AND NOT ${DONA_COM_OUTRAS}`).bind(uid, Date.now()),
    // o confirmado (a conta, e a categoria que estava na fila) saiu neste lote: segue vinculado até a verificação. A categoria
    // que nunca rodou fica `sobrou` = ainda há o que conferir: o executor a fecha, e ela não fica presa com a pessoa
    env.DB.prepare(`UPDATE pedido_titular SET estado = 'executado',
      verificacao = CASE WHEN tipo = 'eliminar_categoria' AND contagens IS NULL THEN 'sobrou' ELSE verificacao END,
      contagens = CASE WHEN tipo = 'eliminar_conta' THEN COALESCE(contagens, ?2) ELSE contagens END
      WHERE user_id = ?1 AND estado IN ('em_carencia', 'executando', 'executado', 'falhou') AND NOT ${DONA_COM_OUTRAS}`).bind(uid, JSON.stringify(contagens)),
    env.DB.prepare(`SELECT 1 AS x FROM user WHERE id = ?1 AND ${DONA_COM_OUTRAS}`).bind(uid),
    env.DB.prepare(`DELETE FROM user WHERE id = ?1 AND NOT ${DONA_COM_OUTRAS}`).bind(uid),
  ]);
  if (res[res.length - 2]!.results.length) return false; // os marcadores ficam: a limpeza tira só eles, as linhas existem
  if (env.MEDIA) {
    // #350 o prefixo da conta e os marcadores dela (`orfaos/u/<conta>/…`): nada da conta fica no R2
    await apagarDoR2(env, [...new Set([...chaves, ...(await listarR2(env, mediaPrefix(uid))).map((o) => o.key)])]);
    await apagarDoR2(env, (await listarR2(env, ORFAOS + mediaPrefix(uid))).map((o) => o.key));
  }
  return true;
}

export const mediaPrefix = (uid: string) => `u/${uid}/`;
/** #350 Prefixo dos marcadores de arquivo órfão no R2 (o nome do marcador é `orfaos/` + chave; corpo vazio, sem conteúdo). */
export const ORFAOS = "orfaos/";
