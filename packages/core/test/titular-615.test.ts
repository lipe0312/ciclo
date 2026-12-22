// #615 Direitos do titular: transições da tabela 4.2, bordas de prazo (6.1) e mapa de categorias (5). docs/18.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CARENCIA_MS, CATEGORIAS, ESTADOS_ATIVOS, ESTADOS_PEDIDO, JANELA_APAGAR_MS, PRAZO_CONFIRMAR_MS, PRAZO_FALHA_MS, RETENCAO_PEDIDO_MS,
  TENTATIVAS_MAX, TIPOS_PEDIDO, carenciaVenceu, categoriaDaTabela, confirmacaoExpirada, estadoAoConfirmar, execucaoFalhou, executarEm,
  faceIdRecente, palavraConfere, podeDesfazer, podeTransitar, registroVencido, soDia, tabelasSemCategoria,
} from "../src/index.ts";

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
