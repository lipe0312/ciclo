// #621 Pedido do titular pelo contato: prova, dia do recebimento, 48 h no mínimo, bloqueio e o alerta de atrasados. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLOQUEIO_MS, CARENCIA_MINIMA_CANAL_MS, CARENCIA_MS, ESPERA_CANAL_MS, PROVAS_CANAL, ROTAS_LIVRES_BLOQUEIO, ROTAS_LIVRES_CARENCIA, ROTULO_PROVA,
  diaHora, esperaAte, executarPeloCanal, executarRespondido, googleDesfaz, livreEmBloqueio, mensagemBloqueio, mensagemCarencia, mensagemEspera, passaDoPrazo, recusaRecebido, respostaDoPedido, textoDaFaixa, textoPedidosAtrasados,
  validarConferir, validarDesfazerCanal, validarPedidoCanal, validarRespondido,
} from "../src/index.ts";

const H = 3600_000, DIA = 24 * H;
const AGORA = Date.UTC(2026, 11, 22, 15, 0); // 22/12/2026 12:00 em São Paulo
const ok = { tipo: "eliminar_conta", prova: "segundo_canal", email: " Ana@Exemplo.test ", recebidoEm: "2026-12-20" };
const erro = (b: unknown) => { const r = validarPedidoCanal(b, AGORA); assert.equal(r.ok, false, JSON.stringify(b)); return (r as { erro: string }).erro; };

test("o pedido exige prova forte: só e-mail, vazio ou outra coisa não valem", () => {
  assert.deepEqual(validarPedidoCanal(ok, AGORA), { ok: true, valor: { tipo: "eliminar_conta", prova: "segundo_canal", email: "ana@exemplo.test", recebidoEm: Date.UTC(2026, 11, 20, 3) } });
  for (const prova of [undefined, null, "", "email", "so_email", "passkey", ["procuracao"], { a: 1 }]) assert.match(erro({ ...ok, prova }), /só o e-mail não basta/);
  assert.deepEqual([...PROVAS_CANAL], ["segundo_canal", "procuracao", "representante_legal"]);
  for (const p of PROVAS_CANAL) { assert.ok(ROTULO_PROVA[p]); assert.equal(validarPedidoCanal({ ...ok, prova: p }, AGORA).ok, true); }
});

test("a conta certa: sem o e-mail do cadastro (ou com um que não é e-mail) não abre nem desfaz", () => {
  for (const email of [undefined, null, "", "ana", "ana@", ["ana@exemplo.test"], 1]) {
    assert.match(erro({ ...ok, email }), /digite o e-mail do cadastro/);
    assert.equal(validarDesfazerCanal({ tipo: "eliminar_conta", prova: "procuracao", email }).ok, false);
  }
});

test("não há texto livre nem documento: campo a mais é recusado; categoria não vai pelo contato", () => {
  for (const extra of [{ obs: "texto" }, { documento: "x" }, { nome: "Ana" }, { categoria: "comida" }]) assert.match(erro({ ...ok, ...extra }), /mande só/);
  for (const b of [null, [], "x", 1]) erro(b);
  for (const tipo of ["eliminar_categoria", "x", undefined, ["eliminar_conta"]]) assert.match(erro({ ...ok, tipo }), /apagar a conta, bloquear/);
});

test("dia do recebimento: hoje vale (também tarde da noite em São Paulo), futuro e data que não existe não", () => {
  assert.equal(validarPedidoCanal({ ...ok, recebidoEm: "2026-12-22" }, AGORA).ok, true);
  assert.equal(validarPedidoCanal({ ...ok, recebidoEm: "2026-12-22" }, Date.UTC(2026, 11, 23, 2, 59)).ok, true);
  for (const d of ["2026-12-23", "2027-01-01", "9999-12-31"]) assert.match(erro({ ...ok, recebidoEm: d }), /futuro/);
  assert.match(erro({ ...ok, recebidoEm: "2026-12-23" }), /futuro/, "às 23h59 de São Paulo já é dia 23 em UTC");
  for (const d of ["2026-02-30", "22/12/2026", "", undefined, 20261220, AGORA]) assert.match(erro({ ...ok, recebidoEm: d }), /informe o dia/);
});

test("dia do recebimento: mais de 15 dias ou antes de a conta existir não vale", () => {
  const dia = (d: number) => Date.UTC(2026, 11, d, 3);
  assert.equal(validarPedidoCanal({ ...ok, recebidoEm: "2026-12-07" }, AGORA).ok, true, "15 dias ainda vale");
  for (const d of ["2026-12-06", "2026-01-02", "2020-01-01"]) assert.match(erro({ ...ok, recebidoEm: d }), /mais de 15 dias.*nova resposta.*explique o atraso do primeiro pedido/);
  assert.ok(erro({ ...ok, recebidoEm: "2026-12-06" }).length <= 200, "o app só mostra até 200");
  assert.equal(recusaRecebido(dia(20), AGORA, dia(20) + 20 * H), null, "a conta nasceu no mesmo dia, mais tarde");
  assert.match(recusaRecebido(dia(19), AGORA, dia(20) + H)!, /anterior à criação desta conta/);
});

test("bloqueio não guarda o dia em que o pedido chegou: nem aceita", () => {
  for (const tipo of ["bloquear_conta", "renovar_bloqueio"]) {
    assert.match(erro({ ...ok, tipo }), /não é guardado/);
    const r = validarPedidoCanal({ tipo, prova: "procuracao", email: "ana@exemplo.test" }, AGORA);
    assert.deepEqual(r, { ok: true, valor: { tipo, prova: "procuracao", email: "ana@exemplo.test", recebidoEm: null } });
  }
});

test("a data não encurta: a de uma exclusão desfeita é o mínimo; e a tela sabe quando o prazo passa de 15 dias", () => {
  const dia = (d: number) => Date.UTC(2026, 11, d, 3);
  assert.equal(executarPeloCanal(dia(15), AGORA, AGORA + 6 * DIA), AGORA + 6 * DIA);
  assert.equal(executarPeloCanal(dia(22), AGORA, AGORA + 3 * DIA), AGORA + CARENCIA_MS, "a regra normal, quando é maior");
  assert.equal(executarPeloCanal(dia(15), AGORA, AGORA - DIA), AGORA + 48 * H);
});

test("os 15 dias vão do fim do dia do recebimento até sair a última cópia, com a hora da rotina", () => {
  const dia = (d: number) => Date.UTC(2026, 11, d, 3), limite = dia(16) + 15 * DIA - 7 * DIA - H;
  assert.equal(passaDoPrazo(dia(15), limite), false);
  assert.equal(passaDoPrazo(dia(15), limite + 1), true);
  for (const h of [0, 12, 24]) assert.equal(passaDoPrazo(dia(22), executarPeloCanal(dia(22), dia(22) + h * H)), false, "aberto no dia em que chegou: cabe");
  assert.equal(passaDoPrazo(dia(16), executarPeloCanal(dia(16), AGORA)), false);
  assert.equal(passaDoPrazo(dia(15), executarPeloCanal(dia(15), AGORA)), true, "9 dias e meio até apagar, mais 7 de cópia");
});

test("as 48 h contam da resposta: a data marcada só anda para a frente; sem data, o texto não promete uma", () => {
  assert.equal(executarRespondido(AGORA + 7 * DIA, AGORA), AGORA + 7 * DIA);
  assert.equal(executarRespondido(AGORA + 48 * H, AGORA + 5 * DIA), AGORA + 5 * DIA + 48 * H);
  const t = mensagemCarencia(null, "em_carencia", AGORA);
  assert.match(t, /pelo contato.*ainda sem data.*desfazer/); assert.doesNotMatch(t, /\d/); assert.ok(t.length <= 200, String(t.length));
});

test("conferir a conta: só o e-mail do cadastro", () => {
  assert.deepEqual(validarConferir({ email: " Ana@Exemplo.test " }), { ok: true, valor: "ana@exemplo.test" });
  for (const b of [null, {}, { email: "" }, { email: "ana" }, { email: "ana@exemplo.test", nota: "x" }]) assert.equal(validarConferir(b).ok, false, JSON.stringify(b));
});

test("espera: 30 dias do último desfeito, com a data e o caminho para voltar a entrar", () => {
  assert.equal(esperaAte(null, AGORA), null);
  assert.equal(esperaAte(AGORA - ESPERA_CANAL_MS, AGORA), null);
  assert.equal(esperaAte(AGORA - DIA, AGORA), AGORA + 29 * DIA);
  for (const a of ["exclusao", "bloqueio"] as const) {
    const t = mensagemEspera(a, AGORA);
    assert.match(t, /22\/12 às 12:00\./); assert.doesNotMatch(t, /prova/); assert.match(t, /Resetar acesso/); assert.ok(t.length <= 200, "o app só mostra até 200");
  }
});

test("Google: só a sessão que acabou de nascer da volta dele, e só no que chegou pelo contato", () => {
  const g = { loginVia: "google", sessaoEm: AGORA - 60_000 } as const;
  assert.equal(googleDesfaz(g, "canal", AGORA), true);
  assert.equal(googleDesfaz(g, "app", AGORA), false, "o que a pessoa confirmou no app");
  assert.equal(googleDesfaz({ ...g, sessaoEm: AGORA - 6 * 60_000 }, "canal", AGORA), false);
  assert.equal(googleDesfaz({ ...g, sessaoEm: null }, "canal", AGORA), false);
  for (const loginVia of ["passkey", null] as const) assert.equal(googleDesfaz({ ...g, loginVia }, "canal", AGORA), false);
});

test("resposta pronta: data, código e como desfazer; por representante, a pessoa fica sabendo; atraso pede explicação", () => {
  const S = "https://app.exemplo.test", ate = Date.UTC(2026, 11, 28, 3), codigo = "ab".repeat(16);
  const t = respostaDoPedido({ assunto: "exclusao", prova: "segundo_canal", ate, codigo, recebidoEm: Date.UTC(2026, 11, 20, 3) }, S);
  for (const x of ["em 20/12/2026", "48 horas ou mais depois desta resposta, e nunca antes de 28/12 às 00:00", codigo, `${S}/#pedido`, "Desfazer a exclusão", "código de recuperação", "Google", "responda a este e-mail"]) assert.ok(t.includes(x), x);
  assert.doesNotMatch(t, /representante|atraso/);
  assert.match(respostaDoPedido({ assunto: "exclusao", prova: "procuracao", ate, codigo }, S), /representante com procuração/);
  assert.match(respostaDoPedido({ assunto: "exclusao", prova: "representante_legal", ate, codigo, recebidoEm: ate - 16 * DIA }, S), /representante legal[\s\S]*Passamos do prazo de 15 dias[\s\S]*\[explique o atraso\]/);
  const b = respostaDoPedido({ assunto: "bloqueio", prova: "representante_legal", ate }, S);
  assert.match(b, /bloqueada até 28\/12 às 00:00[\s\S]*Nada é apagado[\s\S]*Liberar minha conta/); assert.doesNotMatch(b, /Código do pedido/);
});

test("respondido: só o assunto", () => {
  assert.deepEqual(validarRespondido({ assunto: "exclusao" }), { ok: true, valor: "exclusao" });
  for (const b of [null, {}, { assunto: "x" }, { assunto: "bloqueio", texto: "oi" }]) assert.equal(validarRespondido(b).ok, false);
});

test("carência: 7 dias do recebimento, pelo fim do dia, e nunca menos de 48 h de agora", () => {
  const dia = (d: number) => Date.UTC(2026, 11, d, 3);
  assert.equal(executarPeloCanal(dia(22), AGORA), AGORA + CARENCIA_MS, "chegou hoje: 7 dias de agora");
  assert.equal(executarPeloCanal(dia(20), AGORA), dia(21) + CARENCIA_MS);
  assert.equal(CARENCIA_MINIMA_CANAL_MS, 48 * H);
  for (const antigo of [dia(15), dia(1), Date.UTC(2020, 0, 1, 3)]) assert.equal(executarPeloCanal(antigo, AGORA), AGORA + 48 * H);
  for (let d = 0; d < 40; d++) assert.ok(executarPeloCanal(dia(22) - d * DIA, AGORA) >= AGORA + 48 * H);
});

test("bloqueio: 30 dias, com texto próprio, e só acrescenta 'liberar' ao que a carência já deixa", () => {
  assert.equal(BLOQUEIO_MS, 30 * DIA);
  const t = mensagemBloqueio(Date.UTC(2027, 0, 21, 15));
  assert.match(t, /bloqueada a pedido até 21\/01/); assert.match(t, /nada é apagado/); assert.ok(t.length <= 200, "o app só mostra até 200");
  assert.deepEqual(ROTAS_LIVRES_BLOQUEIO.filter((r) => !ROTAS_LIVRES_CARENCIA.includes(r)), ["POST /api/titular/bloqueio/liberar"]);
  assert.equal(livreEmBloqueio("POST", "/api/titular/bloqueio/liberar"), true);
  assert.equal(livreEmBloqueio("GET", "/api/account/export"), true);
  for (const [m, p] of [["GET", "/api/state"], ["POST", "/api/titular/pedidos"], ["DELETE", "/api/account"], ["GET", "/api/rota-nova"]]) assert.equal(livreEmBloqueio(m!, p!), false, p);
});

test("desfazer pelo contato também pede a prova", () => {
  assert.deepEqual(validarDesfazerCanal({ tipo: "eliminar_conta", prova: "procuracao", email: "ana@exemplo.test" }), { ok: true, valor: { tipo: "eliminar_conta", prova: "procuracao", email: "ana@exemplo.test" } });
  for (const b of [{}, null, { tipo: "eliminar_conta" }, { tipo: "renovar_bloqueio", prova: "procuracao", email: "a@b.test" }, { tipo: "bloquear_conta", prova: "email", email: "a@b.test" }, { tipo: "bloquear_conta", prova: "procuracao", email: "a@b.test", nota: "x" }])
    assert.equal(validarDesfazerCanal(b).ok, false, JSON.stringify(b));
});

test("alerta de atrasados: singular, plural, menos de um dia e nada", () => {
  assert.equal(textoPedidosAtrasados(0, 0), null); assert.equal(textoPedidosAtrasados(undefined, undefined), null);
  assert.equal(textoPedidosAtrasados(1, 0), "1 pedido de exclusão atrasado há menos de 1 dia.");
  assert.equal(textoPedidosAtrasados(1, 1), "1 pedido de exclusão atrasado há 1 dia.");
  assert.equal(textoPedidosAtrasados(3, 9), "3 pedidos de exclusão atrasados, o mais antigo há 9 dias.");
});

test("a mesma hora em todo lugar, com o minuto cortado: nunca depois da hora real (#619)", () => {
  const ate = Date.UTC(2026, 11, 28, 3, 0, 30), S = "https://app.exemplo.test";
  assert.equal(diaHora(ate), "28/12 às 00:00");
  for (const t of [
    respostaDoPedido({ assunto: "exclusao", prova: "segundo_canal", ate, codigo: "ab".repeat(16) }, S), respostaDoPedido({ assunto: "bloqueio", prova: "procuracao", ate }, S),
    mensagemEspera("exclusao", ate), mensagemEspera("bloqueio", ate), textoDaFaixa(ate, "em_carencia", ate - DIA),
  ]) assert.match(t, /28\/12 às 00:00/);
});
