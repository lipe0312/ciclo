// #615 Direitos do titular: transições da tabela 4.2, bordas de prazo (6.1) e mapa de categorias (5). docs/18.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CARENCIA_MS, CATEGORIAS, ESTADOS_ATIVOS, ESTADOS_PEDIDO, JANELA_APAGAR_MS, PRAZO_CONFIRMAR_MS, PRAZO_FALHA_MS, RETENCAO_PEDIDO_MS,
  TENTATIVAS_MAX, TIPOS_PEDIDO, carenciaVenceu, categoriaDaTabela, confirmacaoExpirada, estadoAoConfirmar, execucaoFalhou, executarEm,
  faceIdRecente, palavraConfere, AVISOS_DA_CATEGORIA, CAMPOS_DA_CATEGORIA, CAMPOS_DO_PERFIL, CARENCIA_MINIMA_CANAL_MS, CHAVES_DO_PERFIL, COPIAS_DA_CATEGORIA,
  DEFAULT_PROFILE, PREVIA_TIPOS, PROMPTS, ACAO_REVISAR_TREINO, ACOES_DA_CAIXA, ACOES_MISTURADAS, camposSemDecisao, chavesDoPerfil, perfilSemCategoria, podeConfirmarApagar, podeDesfazer, podeTransitar, registroVencido, soDia, tabelasSemCategoria,
} from "../src/index.ts";
import { FERRAMENTAS_PROPOSTA } from "../src/cerebro-chat.ts";

const T = Date.parse("2026-12-22T15:00:00Z"), DIA = 86_400_000;

// A tabela 4.2 inteira (+ "tipo"): o que não está aqui é recusado.
const TABELA: [string, string, string[]][] = [
  ["aguardando_confirmacao", "expirado", ["eliminar_conta", "eliminar_categoria"]],
  ["aguardando_confirmacao", "em_carencia", ["eliminar_conta"]],
  ["aguardando_confirmacao", "executando", ["eliminar_categoria"]],
  ["em_carencia", "cancelado", ["eliminar_conta"]],
  ["em_carencia", "executando", ["eliminar_conta"]],
  ["executando", "executado", ["eliminar_conta", "eliminar_categoria"]],
  ["executado", "comprovado", ["eliminar_conta", "eliminar_categoria"]],
  ["executando", "falhou", ["eliminar_conta", "eliminar_categoria"]],
  ["executado", "falhou", ["eliminar_conta", "eliminar_categoria"]],
  ["falhou", "executado", ["eliminar_conta", "eliminar_categoria"]], // #618 a rotina refaz
    ["executando", "expirado", ["eliminar_categoria"]], ["falhou", "expirado", ["eliminar_categoria"]],
];

test("§4.2 toda transição válida passa e toda outra é recusada (8 × 8 estados × 2 tipos)", () => {
  assert.deepEqual([...ESTADOS_PEDIDO], ["aguardando_confirmacao", "expirado", "em_carencia", "cancelado", "executando", "executado", "comprovado", "falhou"]);
  let validas = 0;
  for (const tipo of TIPOS_PEDIDO) for (const de of ESTADOS_PEDIDO) for (const para of ESTADOS_PEDIDO) {
    const quer = TABELA.some(([d, p, ts]) => d === de && p === para && ts.includes(tipo));
    assert.equal(podeTransitar(de, para, tipo), quer, `${tipo}: ${de} → ${para}`);
    if (quer) validas++;
  }
  assert.equal(validas, TABELA.reduce((n, [, , ts]) => n + ts.length, 0));
});

test("confirmar: conta entra em carência; categoria vai direto a executando", () => {
  assert.equal(estadoAoConfirmar("eliminar_conta"), "em_carencia");
  assert.equal(estadoAoConfirmar("eliminar_categoria"), "executando");
});

test("ativos = os que ainda não terminaram (um pedido de conta ativo por pessoa)", () => {
  assert.deepEqual([...ESTADOS_ATIVOS], ["aguardando_confirmacao", "em_carencia", "executando", "executado", "falhou"]);
});

test("10 min para confirmar: a borda já expirou", () => {
  assert.equal(PRAZO_CONFIRMAR_MS, 10 * 60_000);
  assert.equal(confirmacaoExpirada(T + PRAZO_CONFIRMAR_MS, T + PRAZO_CONFIRMAR_MS - 1), false);
  assert.equal(confirmacaoExpirada(T + PRAZO_CONFIRMAR_MS, T + PRAZO_CONFIRMAR_MS), true);
});

test("carência de 7 dias exatos; pelo canal conta do recebimento", () => {
  assert.equal(CARENCIA_MS, 7 * DIA);
  assert.equal(executarEm(T), T + 7 * DIA);
  assert.equal(executarEm(T, T - 2 * DIA), T + 5 * DIA);
  assert.equal(carenciaVenceu(T + 7 * DIA, T + 7 * DIA - 1), false);
  assert.equal(carenciaVenceu(T + 7 * DIA, T + 7 * DIA), true);
});

test("falhou: 5 tentativas ou 24 h, o que vier primeiro", () => {
  assert.deepEqual([TENTATIVAS_MAX, PRAZO_FALHA_MS], [5, DIA]);
  assert.equal(execucaoFalhou(4, T, T + DIA - 1), false);
  assert.equal(execucaoFalhou(5, T, T), true);
  assert.equal(execucaoFalhou(1, T, T + DIA), true);
  assert.equal(execucaoFalhou(0, T, T + DIA), false, "sem tentativa nenhuma não há falha");
});

test("Face ID de até 60 s para apagar", () => {
  assert.equal(JANELA_APAGAR_MS, 60_000);
  assert.equal(faceIdRecente(T - 60_000, T, JANELA_APAGAR_MS), true);
  assert.equal(faceIdRecente(T - 60_001, T, JANELA_APAGAR_MS), false);
});

test("desfazer: passkey recente ou sessão aberta por código de recuperação; Google nunca", () => {
  const s = (loginVia: any, reauthVia: any, reauthAt: number | null) => podeDesfazer({ loginVia, reauthVia, reauthAt }, T);
  assert.equal(s("passkey", "passkey", T - 60_000), true);
  assert.equal(s("passkey", "passkey", T - 6 * 60_000), false, "Face ID velho");
  assert.equal(s("recuperacao", "recuperacao", T - DIA), true, "sessão do código vale enquanto viver");
  assert.equal(s("google", "google", T), false);
  assert.equal(s("google", "passkey", T), true, "entrou pelo Google e confirmou com a passkey");
});

test("palavra 'apagar' (sem diferenciar maiúsculas)", () => {
  for (const v of ["apagar", "APAGAR", " Apagar "]) assert.equal(palavraConfere(v), true, v);
  for (const v of ["", "apaga", "apagar tudo", 1, null, undefined]) assert.equal(palavraConfere(v), false, String(v));
});

test("registro guardado por 90 dias", () => {
  assert.equal(RETENCAO_PEDIDO_MS, 90 * DIA);
  assert.equal(registroVencido(T, T + 90 * DIA - 1), false);
  assert.equal(registroVencido(T, T + 90 * DIA), true);
});

test("só o dia: início do dia em America/Sao_Paulo", () => {
  assert.equal(soDia(Date.parse("2026-12-22T02:30:00Z")), Date.parse("2026-12-21T03:00:00Z"));
  assert.equal(soDia(Date.parse("2026-12-22T03:00:00Z")), Date.parse("2026-12-22T03:00:00Z"));
});

// ---- §5 mapa de categorias ----
const USER_TABLES: string[] = JSON.parse(`[${/export const USER_TABLES = \[([^\]]*)\]/.exec(readFileSync(new URL("../../../apps/worker/src/db.ts", import.meta.url), "utf8"))![1]}]`);

test("§5 toda tabela de USER_TABLES tem categoria ou é 'só com a conta'; tabela nova sem categoria quebra", () => {
  assert.ok(USER_TABLES.length > 60);
  assert.deepEqual(tabelasSemCategoria(USER_TABLES), [], "classifique a tabela nova em packages/core/src/titular.ts");
  assert.deepEqual(tabelasSemCategoria([...USER_TABLES, "tabela_nova"]), ["tabela_nova"]);
  assert.equal(categoriaDaTabela("tabela_nova"), null);
});

test("§5 o mapa não sobra: cada tabela listada existe e aparece uma vez só", async () => {
  const { TABELAS_DA_CATEGORIA, TABELAS_SO_DA_CONTA } = await import("../src/titular.ts");
  const todas = [...CATEGORIAS.flatMap((c) => TABELAS_DA_CATEGORIA[c]), ...TABELAS_SO_DA_CONTA];
  assert.equal(new Set(todas).size, todas.length, "tabela em dois lugares");
  assert.deepEqual(todas.filter((t) => t !== "user" && !USER_TABLES.includes(t)), []);
  assert.equal(categoriaDaTabela("set_log"), "treinos");
  assert.equal(categoriaDaTabela("health_exam"), "exames");
  assert.equal(categoriaDaTabela("sessions"), "conta");
});

test("#616 canal: carência contada do recebimento nunca nasce vencida (mínimo de 48 h depois da confirmação)", () => {
  assert.equal(CARENCIA_MINIMA_CANAL_MS, 2 * DIA);
  assert.equal(executarEm(T, T - 10 * DIA), T + 2 * DIA, "recebido há mais de 7 dias");
  assert.equal(executarEm(T, T - 5 * DIA), T + 2 * DIA, "a borda");
  assert.equal(executarEm(T, T - 4 * DIA), T + 3 * DIA);
});

test("#616 confirmar o que apaga: só passkey, dos últimos 60 s", () => {
  const s = (reauthVia: any, reauthAt: number | null) => podeConfirmarApagar({ reauthVia, reauthAt }, T);
  assert.equal(s("passkey", T - 60_000), true);
  assert.equal(s("passkey", T - 60_001), false);
  for (const via of ["google", "recuperacao", null]) assert.equal(s(via, T), false, String(via));
});

test("§5 todo campo do perfil tem decisão; campo novo sem decisão quebra", () => {
  assert.ok(CHAVES_DO_PERFIL.length > 30);
  assert.deepEqual(camposSemDecisao([...CHAVES_DO_PERFIL, ...Object.keys(DEFAULT_PROFILE)]), [], "decida a categoria do campo em CAMPOS_DO_PERFIL");
  assert.deepEqual(camposSemDecisao([...CHAVES_DO_PERFIL, "campo_novo"]), ["campo_novo"]);
  assert.deepEqual(Object.keys(CAMPOS_DO_PERFIL).filter((k) => !CHAVES_DO_PERFIL.includes(k)), [], "o mapa não sobra");
  assert.deepEqual(chavesDoPerfil("medidas").sort(), ["bodyType", "fatWhere", "heightCm", "weightKg"]);
  assert.deepEqual(chavesDoPerfil("comida"), ["diet"]);
  assert.ok(chavesDoPerfil("dores").includes("saude"), "gestação, pós-parto, RED-S: dado de saúde");
});

test("§5 do perfil (e de cada cópia antiga) saem só os campos da categoria", () => {
  const data = { heightCm: 170, weightKg: 70, bodyType: "magro", fatWhere: ["barriga"], level: 2, saude: ["gestante"], diet: { kcal: 2000 } };
  assert.deepEqual(perfilSemCategoria(data, "medidas"), { level: 2, saude: ["gestante"], diet: { kcal: 2000 } });
  assert.deepEqual(perfilSemCategoria(data, "comida"), { heightCm: 170, weightKg: 70, bodyType: "magro", fatWhere: ["barriga"], level: 2, saude: ["gestante"] });
  assert.equal(data.weightKg, 70, "não muda o original");
  assert.equal(categoriaDaTabela("profile_history"), "conta", "o histórico do perfil não é apagado inteiro por categoria");
});

test("§5 medidas zera peso, altura e a tendência de peso", () => {
  const cols = Object.fromEntries((CAMPOS_DA_CATEGORIA.medidas ?? []).map((c) => [c.tabela, Object.keys(c.vazio).sort()]));
  assert.deepEqual(cols, { checkin: ["weight_kg"], user: ["altura_cm", "peso_kg"], diet_target_history: ["reason", "tdee", "trend_kg_week"] });
});

test("§5 cópias: toda ferramenta de proposta, prévia e ação da caixa tem destino", () => {
  const texto = JSON.stringify(COPIAS_DA_CATEGORIA);
  for (const t of [...FERRAMENTAS_PROPOSTA, ...PREVIA_TIPOS]) assert.ok(texto.includes(`'${t}'`), t);
  const decididas = [...Object.values(ACOES_DA_CAIXA).flat(), ...ACOES_MISTURADAS];
  assert.deepEqual([...PROMPTS.map((p) => p.action), ACAO_REVISAR_TREINO, "analisar_exame"].filter((a) => !decididas.includes(a)), []);
  assert.ok(!texto.includes("claude_memory"), "a memória não tem como ser ligada a uma categoria: vai no aviso");
});

test("§5 o que não dá para ligar com certeza é avisado antes de confirmar", () => {
  for (const c of ["treinos", "comida", "dores", "exames", "medidas", "diario"] as const) assert.match(AVISOS_DA_CATEGORIA[c].join(" "), /mem[oó]ria da IA/i, c);
  assert.match(AVISOS_DA_CATEGORIA.dores.join(" "), /Treinos/);
  assert.match(AVISOS_DA_CATEGORIA.dores.join(" "), /check-in/i);
  // peso escrito em pedido da caixa ou em conversa sai em "Conversas e memória da IA", não no Diário
  assert.match(AVISOS_DA_CATEGORIA.medidas.join(" "), /notas ficam no Diário/i);
  assert.match(AVISOS_DA_CATEGORIA.medidas.join(" "), /pedidos[^.]*"Conversas e memória da IA"/i);
});
