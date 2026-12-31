// #62 Cadastro por convite: dados da conta (nome, sobrenome, sexo, nascimento), conta nova vazia, aceite LGPD
// versionado, Face ID de novo (ausência e ações sensíveis), sessão deslizante de 30 dias com teto de 180 e iniciais.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONSENT_CADASTRO, CONSENT_DOCS, CONSENT_VERSAO, DEFAULT_PROFILE, MAIOR18_VERSAO, VERSAO_DOC, REAUTH_AUSENCIA_MS, REAUTH_SENSIVEL_MS, SESSION_MAX_MS, SESSION_MS, SEXOS, TABELAS_CONTA_NOVA,
  cadastroAindaValido, consentPendente, contaNovaVazia, hojeCadastro, perfilAlterado, emailMascarado, emailValido, faceIdRecente, iniciais, mesmoEmail, nascimentoValido, perfilContaNova, precisaFaceId,
  sessionAlive, sessionExpiry, sessionRenewal, sexoValido, sobrenomeValido, validarCadastro, validarPerfilConta,
} from "../src/index.ts";

const DIA = 86_400_000;
const NOW = Date.UTC(2026, 10, 14, 12);
const HOJE = "2026-11-14";

test("sessão deslizante de 30 dias, renovada no uso (no máx. 1×/dia), com teto absoluto de 180 dias", () => {
  assert.equal(SESSION_MS, 30 * DIA); assert.equal(SESSION_MAX_MS, 180 * DIA);
  const s = { createdAt: NOW, expiresAt: NOW + SESSION_MS };
  assert.ok(sessionAlive(s, NOW)); assert.ok(!sessionAlive({ ...s, expiresAt: NOW }, NOW), "venceu");
  assert.equal(sessionRenewal(s, NOW + 3_600_000), null, "menos de 1 dia");
  assert.equal(sessionRenewal(s, NOW + DIA), NOW + DIA + SESSION_MS, "cada uso renova 30 dias");
  assert.ok(!sessionAlive(s, NOW + 31 * DIA), "30 dias sem abrir: encerrada sozinha");
  // usando sempre, a sessão nunca passa de 180 dias desde o login
  const velha = { createdAt: NOW - 170 * DIA, expiresAt: NOW + 5 * DIA };
  assert.equal(sessionRenewal(velha, NOW), NOW + 10 * DIA, "renova só até o teto");
  assert.equal(sessionExpiry(velha.createdAt, NOW), NOW + 10 * DIA);
  assert.ok(!sessionAlive({ createdAt: NOW - 180 * DIA, expiresAt: NOW + DIA }, NOW), "passou de 180 dias: entra de novo com Face ID");
  assert.equal(sessionRenewal({ createdAt: NOW - 181 * DIA, expiresAt: NOW + DIA }, NOW), null);
});

test("Face ID de novo: depois de 7 dias com o app fechado (sem deslogar) e antes de ação sensível (5 min)", () => {
  assert.equal(REAUTH_AUSENCIA_MS, 7 * DIA); assert.equal(REAUTH_SENSIVEL_MS, 5 * 60_000);
  assert.equal(precisaFaceId({ lastSeenAt: NOW - 6 * DIA, createdAt: NOW - 20 * DIA }, NOW), false);
  assert.equal(precisaFaceId({ lastSeenAt: NOW - 8 * DIA, createdAt: NOW - 20 * DIA }, NOW), true);
  assert.equal(precisaFaceId({ lastSeenAt: null, createdAt: NOW - 8 * DIA }, NOW), true, "sem uso: conta da criação");
  assert.equal(faceIdRecente(NOW - 60_000, NOW), true);
  assert.equal(faceIdRecente(NOW - 6 * 60_000, NOW), false);
  assert.equal(faceIdRecente(null, NOW), false);
  assert.equal(faceIdRecente(NOW + 10 * 60_000, NOW), false, "data no futuro não vale");
});

test("sexo obrigatório: feminino, masculino ou prefiro não dizer", () => {
  assert.deepEqual([...SEXOS], ["feminino", "masculino", "nao_informado"]);
  assert.equal(sexoValido("feminino"), "feminino"); assert.equal(sexoValido("nao_informado"), "nao_informado");
  assert.equal(sexoValido("m"), null); assert.equal(sexoValido(""), null); assert.equal(sexoValido(undefined), null);
});

test("sobrenome, e-mail e nascimento (opcional, idade de 18 a 110 anos)", () => {
  assert.equal(sobrenomeValido("  da   Silva "), "da Silva"); assert.equal(sobrenomeValido(""), null); assert.equal(sobrenomeValido("x".repeat(61)), null);
  assert.equal(emailValido(" Ana@Exemplo.COM "), "ana@exemplo.com"); assert.equal(emailValido("sem-arroba"), null); assert.equal(emailValido(3), null);
  assert.ok(mesmoEmail("Ana@Exemplo.com", "ana@exemplo.com ")); assert.ok(!mesmoEmail("ana@exemplo.com", "bia@exemplo.com")); assert.ok(!mesmoEmail(null, null));
  assert.deepEqual(nascimentoValido(null, HOJE), { ok: true, valor: null });
  assert.deepEqual(nascimentoValido("", HOJE), { ok: true, valor: null });
  assert.deepEqual(nascimentoValido("1995-03-20", HOJE), { ok: true, valor: "1995-03-20" });
  assert.equal(nascimentoValido("2020-01-01", HOJE).ok, false, "menos de 13 anos");
  // #204: quem informa o nascimento tem 18+ (o mesmo da caixa do cadastro); 17 anos e um dia antes dos 18 = recusado
  assert.equal(nascimentoValido("2009-11-14", HOJE).ok, false, "17 anos (faz 18 só no ano que vem)");
  assert.equal(nascimentoValido("2008-11-15", HOJE).ok, false, "faz 18 amanhã");
  assert.deepEqual(nascimentoValido("2008-11-14", HOJE), { ok: true, valor: "2008-11-14" }, "faz 18 hoje");
  assert.equal(nascimentoValido("1900-01-01", HOJE).ok, false);
  assert.equal(nascimentoValido("1995-02-30", HOJE).ok, false, "data inexistente");
  assert.equal(nascimentoValido("20/03/1995", HOJE).ok, false);
});

test("a dica do convite revela só o domínio, mesmo com nome de uma letra", () => {
  for (const email of ["a@exemplo.com", " Ana+piloto@EXEMPLO.COM ", "…@exemplo.com"]) {
    assert.equal(emailMascarado(email), "… @exemplo.com");
  }
  assert.equal(emailMascarado(null), null);
  assert.equal(emailMascarado("registro antigo inválido"), null);
});

test("cadastro enxuto (#173): nome, sobrenome e 18+ obrigatórios; sexo e nascimento saem (vão para os Primeiros passos)", () => {
  const ok = validarCadastro({ nome: "Ana", sobrenome: "Fictícia", maior18: true }, HOJE);
  assert.deepEqual(ok, { ok: true, valor: { nome: "Ana", sobrenome: "Fictícia", sexo: null, nascimento: null }, erros: [] }, "sem sexo e sem nascimento: aceito");
  const sem18 = validarCadastro({ nome: "Ana", sobrenome: "Fictícia" }, HOJE);
  assert.equal(sem18.ok, false); assert.deepEqual(sem18.erros, ["confirme que você tem 18 anos ou mais"]);
  for (const v of [false, "true", 1, "sim", null]) assert.equal(validarCadastro({ nome: "Ana", sobrenome: "Fictícia", maior18: v }, HOJE).ok, false, `maior18 = ${JSON.stringify(v)}`);
  // quem ainda manda sexo e nascimento (app antigo) continua aceito, com a mesma validação de antes
  const antigo = validarCadastro({ nome: "Ana", sobrenome: "Fictícia", sexo: "feminino", nascimento: "", maior18: true }, HOJE);
  assert.deepEqual(antigo.valor, { nome: "Ana", sobrenome: "Fictícia", sexo: "feminino", nascimento: null });
  assert.equal(validarCadastro({ nome: "Ana", sobrenome: "Fictícia", sexo: "", maior18: true }, HOJE).valor?.sexo, null, "vazio = não informado");
  const ruim = validarCadastro({ nome: "", sobrenome: "", sexo: "x", nascimento: "2030-01-01" }, HOJE);
  assert.equal(ruim.ok, false); assert.equal(ruim.erros.length, 5, "nome, sobrenome, sexo inválido, nascimento inválido e 18+");
});

test("#204 nascimento de 17 anos com maior18: true é recusado no cadastro e no Conta → Perfil", () => {
  const cad = validarCadastro({ nome: "Ana", sobrenome: "Fictícia", nascimento: "2009-06-01", maior18: true }, HOJE);
  assert.equal(cad.ok, false); assert.deepEqual(cad.erros, ["nascimento: idade de 18 a 110 anos"]);
  assert.equal(validarCadastro({ nome: "Ana", sobrenome: "Fictícia", nascimento: "1995-06-01", maior18: true }, HOJE).ok, true, "18+ com nascimento: aceito");
  const perfil = validarPerfilConta({ nascimento: "2009-06-01" }, HOJE);
  assert.equal(perfil.ok, false); assert.deepEqual(perfil.valor, {}, "não grava o nascimento de menor");
  assert.equal(validarPerfilConta({ nascimento: "2008-11-14" }, HOJE).ok, true);
  assert.deepEqual(perfilContaNova({ nascimento: "2010-01-01" }, HOJE), {}, "nascimento antigo de menor não vira sugestão de idade");
});

test("#204 a idade conta pelo dia de São Paulo, não pelo UTC: às 21h30 de 10/12 em SP, quem nasceu em 11/12/2008 ainda tem 17", () => {
  const noite = Date.UTC(2026, 11, 11, 0, 30); // 10/12/2026 21h30 em São Paulo (UTC−3) = 11/12 00h30 UTC
  assert.equal(hojeCadastro(noite), "2026-12-10");
  assert.equal(hojeCadastro(Date.UTC(2026, 11, 11, 3, 0)), "2026-12-11", "meia-noite em SP");
  assert.equal(nascimentoValido("2008-12-11", hojeCadastro(noite)).ok, false, "faz 18 só amanhã em SP");
  assert.equal(nascimentoValido("2008-12-10", hojeCadastro(noite)).ok, true, "faz 18 hoje em SP");
});

test("#204 o fim da cerimônia (passkey ou Google) confere de novo a idade do cadastro guardado no início", () => {
  assert.equal(cadastroAindaValido({ nome: "Ana", sobrenome: "Fictícia", sexo: null, nascimento: null }, HOJE), true, "sem nascimento");
  assert.equal(cadastroAindaValido({ nome: "Ana", sobrenome: "Fictícia", sexo: null, nascimento: "1995-03-20" }, HOJE), true);
  // começado antes do deploy (a regra antiga aceitava 13+) e concluído depois: recusado
  assert.equal(cadastroAindaValido({ nome: "Ana", sobrenome: "Fictícia", sexo: null, nascimento: "2010-01-01" }, HOJE), false);
  assert.equal(cadastroAindaValido(undefined, HOJE), false, "sem cadastro guardado");
});

test("#204 Conta → Perfil manda só o que mudou: conta antiga com nascimento de 17 anos ainda troca o nome", () => {
  const salvo: { nome: string; sobrenome: string; sexo: "feminino"; nascimento: string | null; alturaCm: number | null; pesoKg: number | null } =
    { nome: "Ana", sobrenome: "Fictícia", sexo: "feminino", nascimento: "2010-01-01", alturaCm: 165, pesoKg: null };
  assert.deepEqual(perfilAlterado(salvo, { ...salvo, nome: "Ana Maria" }), { nome: "Ana Maria" });
  assert.equal(validarPerfilConta(perfilAlterado(salvo, { ...salvo, nome: "Ana Maria" }), HOJE).ok, true, "o nascimento salvo não volta a ser validado");
  assert.deepEqual(perfilAlterado(salvo, { ...salvo }), {}, "nada mudou");
  assert.deepEqual(perfilAlterado(salvo, { ...salvo, nascimento: null, pesoKg: 60 }), { nascimento: null, pesoKg: 60 }, "apagar e preencher contam");
  assert.equal(validarPerfilConta(perfilAlterado(salvo, { ...salvo, nascimento: "2009-12-31" }), HOJE).ok, false, "trocar por outra data de menor: recusado");
});

test("conta sem sexo e nascimento (#173) não quebra: perfil de treino sem sugestão e Conta → Perfil salva o resto", () => {
  assert.deepEqual(perfilContaNova({ sexo: null, nascimento: null }, HOJE), {}, "nada sugerido");
  // a tela Conta → Perfil manda sexo "" quando a conta não tem: é "não mexer", não erro (e nunca apaga um sexo salvo)
  assert.deepEqual(validarPerfilConta({ sexo: "", alturaCm: 170 }, HOJE), { ok: true, valor: { alturaCm: 170 }, erros: [] });
});

test("Conta → Perfil: patch parcial (nome, sobrenome, sexo, nascimento, altura e peso opcionais)", () => {
  assert.deepEqual(validarPerfilConta({ alturaCm: 178, pesoKg: 74.5 }, HOJE), { ok: true, valor: { alturaCm: 178, pesoKg: 74.5 }, erros: [] });
  assert.deepEqual(validarPerfilConta({ alturaCm: null, nascimento: null }, HOJE).valor, { alturaCm: null, nascimento: null }, "null apaga");
  assert.equal(validarPerfilConta({ alturaCm: 20 }, HOJE).ok, false);
  assert.equal(validarPerfilConta({ sexo: null }, HOJE).ok, false, "sexo é obrigatório");
  assert.equal(validarPerfilConta({ nome: "" }, HOJE).ok, false);
  assert.deepEqual(validarPerfilConta({ outro: 1 }, HOJE).valor, {}, "campo desconhecido é ignorado");
});

test("#204 a confirmação 18+ do cadastro vira um aceite registrado (doc maior18, versão e data), sem virar aceite pendente", () => {
  assert.deepEqual([...CONSENT_CADASTRO], ["termos", "privacidade", "maior18"]);
  assert.deepEqual(VERSAO_DOC, { ...CONSENT_VERSAO, maior18: MAIOR18_VERSAO });
  assert.match(MAIOR18_VERSAO, /^\d{4}-\d{2}-\d{2}$/); assert.ok(MAIOR18_VERSAO.length <= 20, "cabe no CHECK de versao");
  // conta antiga sem a linha do 18+ não é barrada: o aceite que o app pede de novo continua só termos e privacidade
  const tudo = CONSENT_DOCS.map((doc) => ({ doc, versao: CONSENT_VERSAO[doc] }));
  assert.deepEqual(consentPendente(tudo), []);
  assert.deepEqual(consentPendente([{ doc: "maior18", versao: MAIOR18_VERSAO }]), ["termos", "privacidade"]);
  assert.deepEqual(contaNovaVazia({ passkeys: 1, sessions: 1, recovery_codes: 8, consent: 3 }), [], "3 linhas de aceite numa conta nova");
});

test("aceite LGPD versionado: versão nova obriga novo aceite", () => {
  assert.deepEqual([...CONSENT_DOCS], ["termos", "privacidade"]);
  const tudo = CONSENT_DOCS.map((doc) => ({ doc, versao: CONSENT_VERSAO[doc] }));
  assert.deepEqual(consentPendente(tudo), []);
  assert.deepEqual(consentPendente([]), ["termos", "privacidade"]);
  assert.deepEqual(consentPendente(tudo, { ...CONSENT_VERSAO, privacidade: "2099-01-01" }), ["privacidade"]);
  assert.deepEqual(consentPendente([{ doc: "termos", versao: "velha" }, { doc: "termos", versao: CONSENT_VERSAO.termos }, { doc: "privacidade", versao: CONSENT_VERSAO.privacidade }]), []);
});

test("conta nova = vazia: só credenciais, sessão, aceite e o registro da passkey criada podem ter linhas", () => {
  assert.deepEqual([...TABELAS_CONTA_NOVA].sort(), ["consent", "conta_evento", "passkeys", "recovery_codes", "sessions"]);
  assert.deepEqual(contaNovaVazia({ passkeys: 1, sessions: 1, recovery_codes: 8, consent: 2, gym: 0, profile: 0 }), []);
  assert.deepEqual(contaNovaVazia({ conta_evento: 1 }), [], "#779 a passkey do cadastro no registro de segurança");
  assert.deepEqual(contaNovaVazia({ passkeys: 1, gym: 1, profile: 1, day_plan: 0 }), ["gym", "profile"]);
});

test("perfil de treino da conta nova: nenhum padrão marcado (#71: só o que veio do cadastro)", () => {
  const p = perfilContaNova({ sexo: "feminino", nascimento: "1996-11-15", alturaCm: 165, pesoKg: null }, HOJE);
  assert.equal(p.goal, undefined); assert.equal(p.priorities, undefined); assert.equal(p.places, undefined); assert.equal(p.dayGym, undefined);
  assert.equal(p.sex, "f"); assert.equal(p.age, 29); assert.equal(p.heightCm, 165); assert.equal(p.weightKg, undefined, "peso não informado não vira o do dono");
  assert.deepEqual(DEFAULT_PROFILE.priorities, ["ombro", "biceps", "triceps"], "o padrão do core não muda");
  assert.equal(perfilContaNova({ sexo: "masculino" }, HOJE).sex, "m");
});

test("iniciais do avatar", () => {
  assert.equal(iniciais("Ana", "Fictícia"), "AF");
  assert.equal(iniciais("ana maria", null), "AM");
  assert.equal(iniciais("Bia", ""), "B");
  assert.equal(iniciais("  ", null), "?");
  assert.equal(iniciais("Élio", "Ávila"), "ÉÁ");
});

test("#344 hojeCadastro é o dia de São Paulo em qualquer instante (o mesmo que a tela e o servidor usam), inclusive na virada", () => {
  const sp = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
  for (const base of [Date.UTC(2026, 11, 11, 3, 0), Date.UTC(2027, 0, 1, 3, 0), Date.UTC(2028, 1, 29, 3, 0)])
    for (const delta of [-1, 0, 1, 60_000, 3 * 3600e3, 21 * 3600e3 - 1, 21 * 3600e3]) assert.equal(hojeCadastro(base + delta), sp(base + delta), `${new Date(base + delta).toISOString()}`);
});
