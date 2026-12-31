// #779 Registro de segurança da conta: o que se guarda, o prazo, os limites contra força bruta e o texto que a pessoa lê.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APARELHOS_EVENTO, EVENTOS_NA_TELA, FICHA_SO_DA_CONTA, GUARDA_EVENTOS_DIAS, MEIOS_ENTRADA, ROTAS_LIVRES_CARENCIA, ROTAS_SO_ADMIN, TETO_FALHAS_CONTA, TETO_FALHAS_SEM_CONTA, TETO_SOMA_IGUAIS,
  TIPOS_EVENTO, aparelhoDoEvento, categoriaDaTabela, diaDoEvento, eventosVencemEm, rotaPermitida, textoDoEvento, type EventoConta,
} from "../src/index.ts";

const DIA = 86_400_000, QUANDO = Date.UTC(2026, 11, 31, 17, 32); // 31/12 às 14:32 em São Paulo
const ev = (o: Partial<EventoConta> = {}): EventoConta => ({ tipo: "entrada", meio: "passkey", resultado: "ok", aparelho: "iPhone", por: null, vezes: 1, em: QUANDO, ...o });

test("guarda de 180 dias, um número só: o corte da limpeza e a ficha da tela usam o mesmo", () => {
  assert.equal(GUARDA_EVENTOS_DIAS, 180);
  assert.equal(eventosVencemEm(QUANDO), QUANDO - 180 * DIA);
  const f = FICHA_SO_DA_CONTA.dados.find((d) => /registro de segurança/i.test(d.nome));
  assert.ok(f, "a ficha diz que o registro existe");
  assert.match(f.nome, /180 dias/);
  assert.match(f.base, /art\. 7º, IX/);
});

test("aparelho vira categoria curta: nunca o user-agent nem o navegador", () => {
  assert.equal(aparelhoDoEvento("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Safari/604.1"), "iPhone");
  assert.equal(aparelhoDoEvento("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Edg/140"), "Windows");
  for (const ua of [null, "", "curl/8", "ana@exemplo.test", "x".repeat(5000)]) assert.equal(aparelhoDoEvento(ua), "Outro");
  for (const ua of ["iPad", "Android", "Macintosh", "Linux", "nada"]) assert.ok((APARELHOS_EVENTO as readonly string[]).includes(aparelhoDoEvento(ua)));
});

test("falhas se juntam por dia de São Paulo, com teto por conta e teto geral", () => {
  assert.equal(diaDoEvento(Date.UTC(2027, 0, 1, 2, 59)), "2026-12-31");
  assert.equal(diaDoEvento(Date.UTC(2027, 0, 1, 3, 0)), "2027-01-01");
  assert.ok(TETO_FALHAS_CONTA <= 50 && TETO_FALHAS_SEM_CONTA <= 1000, "muito abaixo das 100 mil escritas do dia");
});

test("cada evento tem texto próprio em pt-BR, com hora; a falha chama atenção", () => {
  const textos = new Set<string>();
  for (const tipo of TIPOS_EVENTO) for (const meio of tipo === "entrada" ? MEIOS_ENTRADA : [null]) {
    const t = textoDoEvento(ev({ tipo, meio }));
    assert.ok(t.titulo.length > 5 && !/undefined|null|_/.test(t.titulo + t.sub), `${tipo} ${meio}`);
    assert.equal(t.alerta, ["acesso_resetado", "exclusao_pedida", "bloqueio_pedido"].includes(tipo));
    textos.add(t.titulo);
  }
  assert.equal(textos.size, TIPOS_EVENTO.length - 1 + MEIOS_ENTRADA.length, "nenhum texto repetido");
  assert.deepEqual(textoDoEvento(ev()), { titulo: "Entrada com Face ID ou passkey", sub: "31/12 às 14:32 · iPhone", alerta: false });
  assert.equal(textoDoEvento(ev({ aparelho: "Outro" })).sub, "31/12 às 14:32 · outro aparelho");
  assert.equal(textoDoEvento(ev({ tipo: "conector_ligado", meio: null, aparelho: null })).sub, "31/12 às 14:32");
});

test("o aparelho não engana: na entrada e na saída é o que entrou ou saiu; no resto, de onde a ação foi feita", () => {
  const sub = (tipo: EventoConta["tipo"], aparelho: EventoConta["aparelho"] = "iPhone") => textoDoEvento(ev({ tipo, meio: tipo === "entrada" ? "passkey" : null, aparelho })).sub;
  for (const t of ["entrada", "sessao_encerrada"] as const) assert.equal(sub(t), "31/12 às 14:32 · iPhone");
  for (const t of ["sessoes_encerradas", "passkey_criada", "passkey_removida", "exportacao", "codigos_novos"] as const) assert.equal(sub(t), "31/12 às 14:32 · feito no iPhone");
  assert.equal(sub("passkey_removida", "Outro"), "31/12 às 14:32 · feito em outro aparelho");
});

test("o que a administração fez diz 'administração', com título próprio e sem mais nada sobre quem foi", () => {
  const t = (tipo: EventoConta["tipo"]) => textoDoEvento(ev({ tipo, meio: null, aparelho: null, por: "administracao" }));
  assert.deepEqual(t("acesso_resetado"), { titulo: "Acesso resetado pela administração", sub: "31/12 às 14:32", alerta: true });
  assert.deepEqual(t("passkey_removida"), { titulo: "Passkeys antigas apagadas", sub: "31/12 às 14:32 · no reset feito pela administração", alerta: false });
  assert.equal(t("conector_desligado").titulo, "Conectores de IA desligados");
  assert.match(t("google_desligado").sub, /reset feito pela administração/);
  for (const x of ["exclusao_pedida", "bloqueio_pedido"] as const) { assert.match(t(x).sub, /pelo contato, com a administração/); assert.equal(t(x).alerta, true); }
});

test("iguais demais no dia: a contagem aparece, com teto; e o último de cada tipo sempre cabe na tela", () => {
  assert.deepEqual(textoDoEvento(ev({ vezes: 7 })), { titulo: "Entrada com Face ID ou passkey", sub: "7 vezes no mesmo dia, a partir de 31/12 às 14:32 · iPhone", alerta: false });
  assert.match(textoDoEvento(ev({ vezes: TETO_SOMA_IGUAIS })).sub, new RegExp(`^${TETO_SOMA_IGUAIS} ou mais vezes no mesmo dia`));
  const grupos = MEIOS_ENTRADA.length * APARELHOS_EVENTO.length + MEIOS_ENTRADA.length + TIPOS_EVENTO.length - 1;
  assert.ok(grupos <= EVENTOS_NA_TELA, `${grupos} grupos em ${EVENTOS_NA_TELA} linhas`);
});

test("tentativas sem sucesso: uma, várias (desde a primeira) e o teto", () => {
  const f = (vezes: number, meio: EventoConta["meio"] = "passkey") => textoDoEvento(ev({ resultado: "falha", aparelho: null, vezes, meio }));
  assert.deepEqual(f(1), { titulo: "Tentativa de entrada sem sucesso", sub: "31/12 às 14:32 · com passkey · pode ter sido você", alerta: true });
  assert.deepEqual(f(3, "codigo"), { titulo: "3 tentativas de entrada sem sucesso", sub: "no mesmo dia, a partir de 31/12 às 14:32 · com código de recuperação · pode ter sido você", alerta: true });
  assert.equal(f(TETO_FALHAS_CONTA).titulo, `${TETO_FALHAS_CONTA} ou mais tentativas de entrada sem sucesso`);
});

test("a rota é da própria conta (treino e administração), some com a conta e fica fechada na conta em exclusão", () => {
  const R = "GET /api/account/eventos";
  assert.equal(rotaPermitida("user", R), true);
  assert.equal(rotaPermitida("owner", R), true);
  assert.ok(!ROTAS_SO_ADMIN.includes(R) && !ROTAS_LIVRES_CARENCIA.includes(R));
  assert.equal(categoriaDaTabela("conta_evento"), "conta");
});
