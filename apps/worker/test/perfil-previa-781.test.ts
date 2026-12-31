// #781 Perfil pelo conector: nada grava sem a prévia (antes → depois) e o confirmar. Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const FORCA = { goal: { id: "forca", statement: "Ficar mais forte" }, subPriorities: ["peito_sup", "dorsal"] };
async function conta(env: any, user: string, perfil: Record<string, unknown> | null = { minutes: 60, weightKg: 80, subPriorities: ["biceps"], goal: { id: "bracos_ombros", statement: `Objetivo de ${user}`, horizonWeeks: 12 } }) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  if (perfil) assert.equal((await c("PUT", "/api/profile", { data: perfil })).status, 200);
  const novoToken = async (label: string) => (await c("POST", "/api/account/tokens", { label })).data.token as string;
  const tk = await novoToken("t");
  const uid = (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?1").get(`${user}@dev.localhost`) as { id: string }).id;
  const usar = (t: string, nome = "ciclo_perfil_atualizar") => async (args: Record<string, unknown>) => {
    const r = await mcp(env, t, nome, args), txt = r.data.result.content[0].text as string;
    return r.data.result.isError ? { erro: txt } : JSON.parse(txt);
  };
  /** Tudo o que a gravação do perfil toca. */
  const foto = () => JSON.stringify([
    env.DB.raw.prepare("SELECT data, updated_at FROM profile WHERE user_id = ?").all(uid), env.DB.raw.prepare("SELECT id, data FROM profile_history WHERE user_id = ?").all(uid),
    env.DB.raw.prepare("SELECT onboarding_done_at, peso_kg, altura_cm FROM user WHERE id = ?").all(uid), env.DB.raw.prepare("SELECT versao FROM conta_versao WHERE user_id = ?").all(uid)]);
  const perfilDe = () => JSON.parse((env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = ?").get(uid) as { data: string }).data);
  return { c, uid, tool: usar(tk), alias: usar(tk, "ciclo_salvar_perfil"), outraConexao: async () => usar(await novoToken("outra")), foto, perfil: perfilDe, tk };
}

test("objetivo e prioridades: volta a prévia antes → depois com token e a instrução; nada grava antes do confirmar, que grava o mostrado", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  for (const chamar of [a.tool, a.alias]) { // o nome antigo não é atalho
    const antes = a.foto(), pv = await chamar({ perfil: FORCA });
    assert.equal(a.foto(), antes, "nada gravado, nem a versão da conta");
    assert.equal(pv.previa, true); assert.equal(pv.salvo, undefined); assert.match(pv.token, /^prv_[0-9a-f]{32}$/); assert.equal(pv.expiraEmMin, 15);
    assert.deepEqual(pv.mudancas.find((m: any) => m.campo === "objetivo"), { campo: "objetivo", antes: "Braços e ombros maiores", depois: "Ficar mais forte" });
    assert.deepEqual(pv.mudancas.find((m: any) => m.campo === "frase do objetivo"), { campo: "frase do objetivo", antes: { tipo: "dado_do_usuario", texto: "“Objetivo de ana”" }, depois: { tipo: "dado_do_usuario", texto: "“Ficar mais forte”" } });
    assert.ok(pv.mudancas.some((m: any) => m.campo === "músculos que mais importam" && m.antes === "Bíceps"));
    assert.match(pv.proximoPasso, /[Nn]ada foi gravado.*confirmar:<token>/s);
  }
  const pv = await a.tool({ perfil: FORCA });
  // o que vier junto do confirmar não vale: grava só o que a prévia mostrou
  const ok = await a.tool({ confirmar: pv.token, perfil: { minutes: 20, goal: { id: "definir" } }, concluirPrimeirosPassos: true });
  assert.equal(ok.salvo, true); assert.match(ok.contexto.texto, /Ficar mais forte/);
  const p = a.perfil();
  assert.deepEqual([p.goal.id, p.goal.statement, p.subPriorities, p.minutes, p.weightKg], ["forca", "Ficar mais forte", ["peito_sup", "dorsal"], 60, 80]);
  assert.deepEqual(p.meta, { filledBy: "claude", confirmed: false }, "o app pede para conferir");
  assert.equal((env.DB.raw.prepare("SELECT onboarding_done_at AS o FROM user WHERE id = ?").get(a.uid) as any).o, null);
  // uso único: repetir devolve o mesmo resultado e não grava
  const depois = a.foto(), de2 = await a.tool({ confirmar: pv.token });
  assert.equal(de2.jaConfirmado, true); assert.equal(a.foto(), depois);
});

test("todo campo pede prévia, qualquer que seja a preferência da comida; concluir os Primeiros passos também aparece", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  for (const v of ["so_duvidas", "nunca"]) {
    assert.equal((await a.c("PATCH", "/api/home/preferencias", { comidaAprovacao: v })).status, 200);
    for (const perfil of [{ minutes: 45 }, { tone: "tecnico" }, { avoid: ["Pullups"] }, { diet: { kcal: 2200 } }, { heightCm: 175 }, { meta: { checkup: "feito" } }]) {
      const antes = a.foto(), pv = await a.tool({ perfil });
      assert.equal(pv.previa, true, JSON.stringify(pv)); assert.equal(pv.mudancas.length, 1); assert.equal(a.foto(), antes);
    }
  }
  const antes = a.foto(), pv = await a.tool({ perfil: {}, concluirPrimeirosPassos: true });
  assert.deepEqual(pv.mudancas, [{ campo: "Primeiros passos", antes: "em aberto", depois: "concluídos" }]);
  assert.equal(a.foto(), antes);
  assert.equal((await a.tool({ confirmar: pv.token })).salvo, true);
  assert.equal((await a.c("GET", "/api/account")).data.onboarding, "concluido");
});

test("o selo do Claude não apaga o que o app guarda no meta (telas vistas, avisos): só muda o que a prévia mostrou", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  await a.c("PATCH", "/api/profile", { data: { meta: { assistentes: { treino: true }, checkup: "pulado" } } });
  const pv = await a.tool({ perfil: { minutes: 45 } });
  assert.deepEqual(pv.mudancas, [{ campo: "duração do treino", antes: "60 min", depois: "45 min" }]);
  await a.tool({ confirmar: pv.token });
  assert.deepEqual(a.perfil().meta, { assistentes: { treino: true }, checkup: "pulado", filledBy: "claude", confirmed: false });
});

test("nada a mudar: diz isso, sem token e sem versão nova", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), antes = a.foto();
  const r = await a.tool({ perfil: { minutes: 60 } });
  assert.deepEqual([r.salvo, r.token, r.previa], [false, undefined, undefined]); assert.match(r.aviso, /já está assim/);
  assert.equal(a.foto(), antes);
  assert.equal((env.DB.raw.prepare("SELECT COUNT(*) AS n FROM mcp_previa").get() as any).n, 0);
});

test("o perfil mudou no meio → recusa sem gravar; token de outra conta, de outra conexão, vencido ou de outra ferramenta não vale", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const nada = async (tool: typeof a.tool, token: string, motivo: RegExp) => {
    const antes = [a.foto(), b.foto()], r = await tool({ confirmar: token });
    assert.match(r.erro ?? JSON.stringify(r), motivo); assert.deepEqual([a.foto(), b.foto()], antes);
  };
  const p1 = await a.tool({ perfil: FORCA });
  await nada(b.tool, p1.token, /não encontrada/);
  await nada(await a.outraConexao(), p1.token, /não encontrada/);
  const comida = JSON.parse((await mcp(env, a.tk, "ciclo_comida_registrar", { texto: "2 ovos", refeicao: "cafe", simular: true })).data.result.content[0].text);
  await nada(a.tool, comida.token, /não encontrada/);
  // a pessoa mexe no app depois da prévia, num campo que nem está nela
  assert.equal((await a.c("PATCH", "/api/profile", { data: { minutes: 50 } })).status, 200);
  await nada(a.tool, p1.token, /mudaram desde a prévia/);
  const p2 = await a.tool({ perfil: FORCA });
  env.DB.raw.prepare("UPDATE mcp_previa SET expires_at = 1").run();
  await nada(a.tool, p2.token, /expirou/);
  assert.equal(a.perfil().goal.id, "bracos_ombros");
});

test("peso sem o valor lido fica fora da prévia e do confirmar; o resto vale. Com `de` certo, entra", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const pv = await a.tool({ perfil: { weightKg: 70, minutes: 45 } });
  assert.deepEqual(pv.conflitos, [{ campo: "weightKg", digitado: 70, salvo: 80 }]); assert.match(pv.avisoConflito, /Confirme/);
  assert.deepEqual(pv.mudancas.map((m: any) => m.campo), ["duração do treino"]);
  await a.tool({ confirmar: pv.token });
  assert.deepEqual([a.perfil().weightKg, a.perfil().minutes], [80, 45]);
  // só o campo recusado: não há o que confirmar
  const so = await a.tool({ perfil: { weightKg: 70 }, de: { weightKg: 79 } });
  assert.deepEqual([so.salvo, so.token], [false, undefined]); assert.equal(so.conflitos.length, 1);
  const certo = await a.tool({ perfil: { weightKg: 70 }, de: { weightKg: 80 } });
  assert.deepEqual(certo.mudancas, [{ campo: "peso", antes: "80 kg", depois: "70 kg" }]);
  assert.equal(certo.conflitos, undefined);
  await a.tool({ confirmar: certo.token }); assert.equal(a.perfil().weightKg, 70);
  // "era um erro" num campo não leva outro campo sem o valor lido
  await a.c("PATCH", "/api/profile", { data: { heightCm: 170 }, contaEsperada: a.uid });
  const erro = await a.tool({ perfil: { weightKg: 71, heightCm: 190 }, eraErro: ["peso"] });
  assert.equal(erro.correcoes[0].campo, "peso"); assert.deepEqual(erro.conflitos.map((x: any) => x.campo), ["heightCm"]);
  await a.tool({ confirmar: erro.token });
  assert.deepEqual([a.perfil().weightKg, a.perfil().heightCm], [71, 170]);
});

test("idade de menor guardada numa conta antiga: não aparece na prévia e a idade nova grava no confirmar", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  env.DB.raw.prepare("UPDATE profile SET data = json_set(data, '$.age', 16) WHERE user_id = ?").run(a.uid);
  const pv = await a.tool({ perfil: { age: 30 } });
  assert.deepEqual(pv.mudancas, [{ campo: "idade", antes: "não informado", depois: "30 anos" }]);
  assert.equal((await a.tool({ confirmar: pv.token })).salvo, true); assert.equal(a.perfil().age, 30);
});

test("prévia grande demais para mostrar inteira é recusada: nunca mostra pela metade", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const treino = (letra: string) => ({ divisoes: Array.from({ length: 7 }, (_, i) => ({ nome: `D${i}`, grupos: ["peito"], exercicios: Array.from({ length: 24 }, (_, k) => ({ nome: `Exercício fictício ${letra.repeat(17)} ${k}`, grupo: "peito" })) })) });
  assert.equal((await a.c("PATCH", "/api/profile", { data: { treinoAtual: treino("x") } })).status, 200);
  const antes = a.foto();
  assert.match((await a.tool({ perfil: { treinoAtual: treino("y") } })).erro, /por partes/);
  assert.doesNotMatch((await a.tool({ perfil: { treinoAtual: treino("y") } })).erro, /ciclo_/, "não manda para ferramenta que grava sem prévia");
  assert.equal(a.foto(), antes);
});

test("dois campos do mesmo exercício mudam juntos: a prévia mostra os dois, e o confirmar grava o mostrado", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const treino = (reps: number, grupo: string) => ({ treinoAtual: { divisoes: [{ nome: "Push", grupos: ["peito"], exercicios: [{ id: "Pushups", sets: 3, reps }, { nome: "Voador ficticio", grupo }] }] } });
  assert.equal((await a.c("PATCH", "/api/profile", { data: treino(10, "peito") })).status, 200);
  const pv = await a.tool({ perfil: treino(12, "costas") });
  const [m] = pv.mudancas;
  assert.match(m.antes.texto, /3×10; “Voador ficticio” \(livre, Peito\)/); assert.match(m.depois.texto, /3×12; “Voador ficticio” \(livre, Costas\)/);
  await a.tool({ confirmar: pv.token });
  assert.deepEqual(a.perfil().treinoAtual, treino(12, "costas").treinoAtual);
});

test("exercício personalizado e academia aparecem pelo nome, só os desta conta", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const criar = async (x: typeof a, nome: string) => {
    const r = await mcp(env, x.tk, "ciclo_exercicio_criar", { jaBusqueiNoCatalogo: true, nome, musculo: "costas", descricao: "fictício" });
    return /cus_[a-z0-9]{12}/.exec(r.text)![0];
  };
  const meu = await criar(a, "Remada fictícia"), dela = await criar(b, "Remada da bia");
  assert.equal((await a.c("PUT", "/api/gyms/g1", { name: "Academia Fictícia", equipment: [] })).status, 200);
  const com = (id: string) => ({ perfil: { dayGym: { seg: "g1" }, treinoAtual: { divisoes: [{ nome: "A", grupos: ["costas"], exercicios: [{ id, sets: 3 }] }] } } });
  const pv = await a.tool(com(meu)), txt = JSON.stringify(pv.mudancas);
  assert.match(txt, /“Remada fictícia” \(personalizado, Costas\) 3×/); assert.match(txt, /“Academia Fictícia”/); assert.ok(!txt.includes(meu));
  assert.ok((await a.tool(com(dela))).erro, "o da B não serve"); assert.ok(!JSON.stringify(await a.tool(com(dela))).includes("Remada da bia"));
});

test("texto com caractere de direção: a prévia mostra o caractere; o gravado é o que veio", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), statement = "forte\u202Eetrof\nfim";
  const pv = await a.tool({ perfil: { goal: { statement } } });
  assert.equal(pv.mudancas[0].depois.texto, "“forte⟨U+202E⟩etrof↵fim”");
  await a.tool({ confirmar: pv.token }); assert.equal(a.perfil().goal.statement, statement);
});

test("confirmar ignora o resto da chamada: idade de menor junto não marca a conta e o confirmado grava", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const marcada = () => (env.DB.raw.prepare("SELECT em_revisao AS m FROM user WHERE id = ?").get(a.uid) as { m: number | null }).m;
  const pv = await a.tool({ perfil: { minutes: 45 } });
  assert.equal((await a.tool({ confirmar: pv.token, perfil: { age: 17 } })).salvo, true);
  assert.equal(a.perfil().minutes, 45); assert.ok(!marcada());
  // sem confirmar, a trava da #565 é a de sempre
  assert.match((await a.tool({ perfil: { age: 17 } })).erro, /revisão/); assert.equal(marcada(), 1);
});

test("dispensar a prévia da comida (ciclo_preferencias) também pede prévia; apertar grava direto; conta, conexão e mudança no meio valem", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const pref = (tk: string) => async (args: Record<string, unknown> = {}) => { const r = (await mcp(env, tk, "ciclo_preferencias", args)).data.result, t = r.content[0].text; return r.isError ? { erro: t } : JSON.parse(t); };
  const A = pref(a.tk), vale = async () => (await A()).comida_aprovacao, noApp = (v: string) => a.c("PATCH", "/api/home/preferencias", { comidaAprovacao: v });
  for (const [de, para, nm] of [["sempre", "so_duvidas", "Só nas dúvidas"], ["sempre", "nunca", "Nunca"], ["so_duvidas", "nunca", "Nunca"]]) {
    await noApp(de);
    const antes = a.foto(), pv = await A({ comida_aprovacao: para });
    assert.equal(pv.previa, true, JSON.stringify(pv)); assert.equal(pv.salvo, undefined); assert.equal(pv.mudancas[0].depois, nm); assert.match(pv.proximoPasso, /[Nn]ada foi gravado.*confirmar:<token>/s);
    assert.equal(a.foto(), antes); assert.equal(await vale(), de);
    assert.match((await pref(b.tk)({ confirmar: pv.token })).erro, /não encontrada/);
    assert.match((await pref((await a.c("POST", "/api/account/tokens", { label: "outra" })).data.token)({ confirmar: pv.token })).erro, /não encontrada/);
    assert.match((await a.tool({ confirmar: pv.token })).erro, /não encontrada/, "não vale na outra ferramenta");
    const r = await A({ confirmar: pv.token, evitar: ["Pullups"] });
    assert.deepEqual([r.salvo, r.comida_aprovacao, r.evitar], [true, para, []]);
    assert.equal((await A({ confirmar: pv.token })).jaConfirmado, true);
  }
  for (const v of ["so_duvidas", "sempre"]) { const r = await A({ comida_aprovacao: v }); assert.deepEqual([r.salvo, r.comida_aprovacao], [true, v], "apertar é direto"); }
  // a preferência mudou entre a prévia e o sim
  const pv = await A({ comida_aprovacao: "nunca" }); await noApp("so_duvidas");
  assert.match((await A({ confirmar: pv.token })).erro, /mudou desde a prévia/); assert.equal(await vale(), "so_duvidas");
  // junto de outra mudança: nada pela metade
  const antes = a.foto(); assert.match((await A({ comida_aprovacao: "nunca", evitar: ["Pullups"] })).erro, /sozinha/); assert.equal(a.foto(), antes); assert.equal(await vale(), "so_duvidas");
  assert.equal((await pref(b.tk)()).comida_aprovacao, "sempre");
});

test("a prévia some com a categoria apagada: comida, dores, academias e diário também estão no perfil", async () => {
  const { COPIAS_DA_CATEGORIA, CATEGORIAS, chavesDoPerfil } = await import("@ciclo/core");
  for (const c of CATEGORIAS.filter((x) => chavesDoPerfil(x).length))
    assert.ok((COPIAS_DA_CATEGORIA[c] ?? []).some((x) => x.tabela === "mcp_previa" && x.onde.includes("'treino_corrigir'")), c);
});
