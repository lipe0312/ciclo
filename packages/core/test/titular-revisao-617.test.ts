// #617/#618 Revisões de segurança e LGPD: textos do 423, ritmo das tentativas, data de corte das categorias, passkey nova vinda
// do Google e o que faz o staging apagar a cópia. docs/18 §4.2, §4.3 e §6.2.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANTERIOR_AO_PEDIDO, CAMPOS_DA_CATEGORIA, COPIAS_DA_CATEGORIA, ESPELHO_CODIGOS, ESPELHO_COPIA_VENCE_MS, NOVA_TENTATIVA_FALHA_MS,
  NOVA_TENTATIVA_MS, PASSKEY_NOVA_MS, PRAZO_CATEGORIA_MS, TABELAS_DA_CATEGORIA, TENTATIVAS_MAX, codigoDaResposta, esperaDaTentativa,
  SEM_TETO, condicaoDeSobra, mensagemCarencia, podeMarcarEspelho, travaDaCredencialNova,
} from "../src/index.ts";

const H = 3600_000, T = Date.parse("2026-12-30T15:00:00Z");

test("423: cada situação tem um texto verdadeiro (prazo correndo, prazo vencido, já começou, não terminou)", () => {
  assert.match(mensagemCarencia(T, "em_carencia", T - H), /30\/12.*desfazer/i);
  const vencido = mensagemCarencia(T, "em_carencia", T + H);
  assert.match(vencido, /ainda não começou/i);
  assert.match(vencido, /desfazer/i);
  assert.doesNotMatch(vencido, /30\/12/);
  for (const e of ["executando", "executado"] as const) assert.match(mensagemCarencia(T, e, T + H), /já começou.*não tem volta/i, e);
  const falhou = mensagemCarencia(T, "falhou", T + H);
  assert.match(falhou, /não terminou/i);
  assert.match(falhou, /Privacidade/);
  assert.doesNotMatch(falhou, /tenta de novo|será apagada/i);
  for (const m of [vencido, falhou, mensagemCarencia(T, "executando", T)]) assert.doesNotMatch(m, /export/i, "nada de prometer o que já não há");
});

test("tentativas: de hora em hora nas 5 primeiras, depois uma vez por dia", () => {
  for (let n = 1; n < TENTATIVAS_MAX; n++) assert.equal(esperaDaTentativa(n), NOVA_TENTATIVA_MS, `${n}`);
  for (const n of [TENTATIVAS_MAX, 40]) assert.equal(esperaDaTentativa(n), NOVA_TENTATIVA_FALHA_MS, `${n}`);
  assert.equal(PRAZO_CATEGORIA_MS, 2 * H);
});

test("data de corte: toda tabela que uma categoria toca tem decisão (condição com ?corte, ou sem data)", () => {
  const tocadas = new Set([...Object.values(TABELAS_DA_CATEGORIA).flat(), ...Object.values(COPIAS_DA_CATEGORIA).flat().map((c) => c!.tabela),
    ...Object.values(CAMPOS_DA_CATEGORIA).flat().map((c) => c!.tabela), "profile", "profile_history"]);
  for (const t of tocadas) assert.ok(Object.hasOwn(ANTERIOR_AO_PEDIDO, t), t);
  for (const [t, c] of Object.entries(ANTERIOR_AO_PEDIDO)) assert.ok(c === null || (c.includes("?corte") && c.includes("?teto")), t); // linha nova = depois da confirmação e até o teto do lote
  assert.equal(ANTERIOR_AO_PEDIDO.user, null, "peso e altura da conta não têm data");
});

test("passkey nova: a criada em sessão do Google espera 24 h para confirmar a eliminação, e a trava passa adiante", () => {
  assert.equal(PASSKEY_NOVA_MS, 24 * H);
  assert.equal(travaDaCredencialNova({ reauthVia: "google" }, T), T + 24 * H);
  assert.equal(travaDaCredencialNova({ reauthVia: "passkey" }, T), null);
  assert.equal(travaDaCredencialNova({ reauthVia: "recuperacao" }, T), null);
  assert.equal(travaDaCredencialNova({ reauthVia: "passkey", apagarApos: T + H }, T), T + H, "a criada com uma travada herda o prazo");
  assert.equal(travaDaCredencialNova({ reauthVia: "passkey", apagarApos: T - H }, T), null);
});

test("espelho: só 'conta apagada' e 'não autorizada' mandam apagar a cópia; token trocado e erro passageiro, não", () => {
  assert.equal(ESPELHO_COPIA_VENCE_MS, 14 * 24 * H);
  assert.equal(codigoDaResposta(410, "espelho_conta_apagada"), "conta_apagada");
  assert.equal(codigoDaResposta(403, "espelho_nao_autorizado"), "nao_autorizado");
  for (const [s, c, r] of [[410, undefined, "http_outro"], [403, undefined, "http_403"], [403, "escopo_espelho", "http_403"], [401, undefined, "http_401"],
    [423, "conta_em_carencia", "http_outro"], [429, undefined, "http_429"], [503, undefined, "http_5xx"], [404, undefined, "http_404"]] as const) assert.equal(codigoDaResposta(s, c), r, `${s} ${c}`);
  for (const c of ["conta_apagada", "nao_autorizado"]) assert.ok((ESPELHO_CODIGOS as readonly string[]).includes(c) && c.length <= 20, c);
});

test("sobra: onde a linha pulada pode ter conteúdo antigo, a verificação não confia no corte", () => {
  // a data muda na edição (ou não há data de criação): conta tudo o que ficou
  for (const t of ["checkin", "checkout", "reminder_state", "measurement", "day_override", "attendance", "day_plan", "exercise_skip",
    "food_item", "porcao_pessoal", "porcao_cache", "rotina_chat", "busca", "profile", "user"]) assert.equal(condicaoDeSobra(t), null, t);
  // o DELETE olha a edição; a sobra olha a criação
  for (const t of ["food_log", "exercicio_personalizado", "claude_memory", "conversa"]) assert.equal(condicaoDeSobra(t), "(created_at <= ?corte OR created_at > ?teto)", t);
  // o pai antigo com filho novo não sai no DELETE e conta como sobra
  assert.equal(condicaoDeSobra("session"), "(started_at <= ?corte OR started_at > ?teto)");
  assert.ok(Object.keys(ANTERIOR_AO_PEDIDO).length > 30);
  assert.equal(new Date(SEM_TETO).getUTCFullYear(), 9999);
});

test("profile_history: a linha nova pode copiar o valor antigo, então a sobra conta todas; medidas leva a prévia da correção", () => {
  assert.equal(condicaoDeSobra("profile_history"), null);
  assert.deepEqual(COPIAS_DA_CATEGORIA.medidas, [{ tabela: "mcp_previa", onde: "kind IN ('treino_corrigir')" }]);
});

test("espelho: só o e-mail do dono do app; sem ele configurado, ninguém", () => {
  assert.equal(podeMarcarEspelho("Dono@Exemplo.com ", "dono@exemplo.com"), true);
  for (const [a, b] of [["outra@exemplo.com", "dono@exemplo.com"], ["dono@exemplo.com", undefined], [null, "dono@exemplo.com"], ["", ""]] as const)
    assert.equal(podeMarcarEspelho(a, b), false, `${a} ${b}`);
});
