// #619 Telas do titular: o que cada categoria diz, o texto de cada estado do pedido, o que sai da fila sem internet e o "voltar".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CATEGORIAS, ESTADOS_PEDIDO, FICHA_DA_CATEGORIA, FICHA_SO_DA_CONTA, TABELAS_DA_CATEGORIA, codigoEmBlocos, diaHora, filaSemCategoria,
  rascunhosSemCategoria, FICA_NO_CADASTRO, chavesDoPerfil, semApagadosDepois,
  textoDaFaixa, textoDoPedido, tituloDoPedido, voltarDe, type EstadoPedido, type PedidoNaTela,
} from "../src/index.ts";

const registro = readFileSync(new URL("../../../docs/legal/registro-das-operacoes.md", import.meta.url), "utf8");

test("toda categoria tem nome, efeito, finalidade, base legal, operador e prazo; as tabelas dela estão no registro das operações", () => {
  for (const c of CATEGORIAS) {
    for (const [k, v] of Object.entries(FICHA_DA_CATEGORIA[c])) assert.ok(v.length > 3, `${c}.${k}`);
    assert.equal(Object.keys(FICHA_DA_CATEGORIA[c]).length, 6, c);
    for (const t of TABELAS_DA_CATEGORIA[c]) assert.ok(registro.includes(`\`${t}\``), `${t} fora do registro`);
  }
  assert.ok(FICHA_SO_DA_CONTA.nome && FICHA_SO_DA_CONTA.dados.length && FICHA_SO_DA_CONTA.prazo);
  for (const c of ["treinos", "comida", "dores", "exames", "medidas", "diario", "midia"] as const) assert.match(FICHA_DA_CATEGORIA[c].base, /consentimento/i, c);
});

const HORA = 3600_000, DIA = 24 * HORA;
const agora = Date.UTC(2026, 11, 10, 15, 0); // 10/12 12:00 em São Paulo
const p = (estado: EstadoPedido, o: Partial<PedidoNaTela> = {}): PedidoNaTela => ({ tipo: "eliminar_categoria", categoria: "exames", estado, criadoEm: agora - HORA, confirmadoEm: null, executarEm: null, encerradoEm: null, ...o });
const conta = (estado: EstadoPedido, o: Partial<PedidoNaTela> = {}) => p(estado, { tipo: "eliminar_conta", categoria: null, ...o });

test("cada estado tem rótulo e texto próprios, e só o comprovado diz que foi apagado e conferido", () => {
  for (const e of ESTADOS_PEDIDO) for (const x of [p(e, { confirmadoEm: agora, executarEm: agora }), conta(e, { confirmadoEm: agora, executarEm: agora + DIA })]) {
    const t = textoDoPedido(x, agora);
    assert.ok(t.rotulo && t.texto, e);
    assert.equal(t.tom === "ok", e === "comprovado" || e === "cancelado", `${x.tipo} ${e}: ${t.tom}`);
    if (e !== "comprovado") assert.doesNotMatch(`${t.rotulo} ${t.texto}`, /apagado e conferido/i, e);
  }
});

test("expirado confirmado: não foi feito, nada apagado, peça de novo; sem confirmar: faltou confirmar", () => {
  assert.match(textoDoPedido(p("expirado", { confirmadoEm: agora }), agora).texto, /não foi feito.*nada foi apagado.*peça de novo/i);
  assert.match(textoDoPedido(p("expirado"), agora).texto, /faltou confirmar.*nada foi apagado/i);
});

test("falhou diz que parte pode já ter sido apagada; executando não promete sucesso", () => {
  assert.match(textoDoPedido(p("falhou"), agora).texto, /parte .*pode já ter sido apagada/i);
  assert.match(textoDoPedido(p("executando"), agora).texto, /ainda não terminou/i);
  assert.match(textoDoPedido(p("executado"), agora).texto, /ainda/i);
  assert.match(textoDoPedido(conta("executando"), agora).texto, /não tem volta/i);
});

test("conta em carência: data e hora; prazo vencido avisa que ainda dá para desfazer", () => {
  const ate = Date.UTC(2026, 11, 17, 17, 30);
  assert.equal(diaHora(ate), "17/12 às 14:30");
  assert.match(textoDoPedido(conta("em_carencia", { executarEm: ate }), agora).texto, /17\/12 às 14:30.*desfazer/i);
  assert.match(textoDoPedido(conta("em_carencia", { executarEm: agora - 1 }), agora).texto, /ainda não começou.*desfazer/i);
  assert.equal(textoDaFaixa(ate, "em_carencia", agora), "Sua conta será apagada em 17/12 às 14:30.");
  assert.match(textoDaFaixa(agora - 1, "em_carencia", agora), /ainda não começou/);
  assert.match(textoDaFaixa(ate, "executando", agora), /já começou/);
  assert.match(textoDaFaixa(ate, "falhou", agora), /não terminou/);
});

test("título do pedido e código em blocos de 4", () => {
  assert.equal(tituloDoPedido(p("comprovado")), "Apagar Exames");
  assert.equal(tituloDoPedido(conta("comprovado")), "Apagar a conta");
  assert.equal(codigoEmBlocos("0123456789abcdef0123456789abcdef"), "0123 4567 89ab cdef 0123 4567 89ab cdef");
});

const item = (method: string, path: string, body?: unknown) => ({ method, path, body, conta: "a" });
const fila = [
  item("POST", "/api/sessions", { id: "s" }), item("POST", "/api/sessions/s/skip", { exerciseId: "x", reason: "dor" }), item("POST", "/api/cardio", {}),
  item("POST", "/api/food", { text: "x" }), item("POST", "/api/pains", {}), item("DELETE", "/api/exames/1"), item("PUT", "/api/measurements/2026-12-01", {}),
  item("PUT", "/api/checkin/2026-12-01", { sleepH: 7, weightKg: 71 }), item("POST", "/api/checkout/2026-12-01/agua", {}), item("PUT", "/api/gyms/g", {}),
  item("POST", "/api/inbox", { text: "x" }), item("PATCH", "/api/profile", { data: { weightKg: 70, saude: {}, minutes: 45 } }), item("PATCH", "/api/profile", { data: { diet: {} } }),
  item("PUT", "/api/preferencias", { tema: "x" }),
];
const caminhos = (xs: { path: string }[]) => xs.map((q) => q.path);

test("fila sem internet: o que recriaria a categoria apagada sai, o resto fica, e a fila original não muda", () => {
  const antes = JSON.stringify(fila);
  const semExames = filaSemCategoria(fila, "exames");
  assert.equal(semExames.length, fila.length - 1);
  assert.ok(!caminhos(semExames).includes("/api/exames/1"));
  const semTreinos = filaSemCategoria(fila, "treinos");
  assert.ok(!caminhos(semTreinos).some((c) => c.startsWith("/api/sessions") || c === "/api/cardio"));
  assert.ok(caminhos(semTreinos).includes("/api/food"));
  assert.ok(!caminhos(filaSemCategoria(fila, "comida")).includes("/api/food"));
  assert.equal(filaSemCategoria(fila, "comida").filter((q) => q.path === "/api/profile").length, 1, "o perfil que só levava a dieta sai");
  assert.ok(!caminhos(filaSemCategoria(fila, "diario")).some((c) => c.startsWith("/api/check")));
  assert.ok(!caminhos(filaSemCategoria(fila, "conversas_ia")).includes("/api/inbox"));
  assert.ok(!caminhos(filaSemCategoria(fila, "academias")).includes("/api/gyms/g"));
  assert.equal(JSON.stringify(fila), antes);
});

test("fila: medidas tira o peso do check-in e do perfil; dores tira a condição do perfil e o motivo dor do pulo", () => {
  const med = filaSemCategoria(fila, "medidas");
  assert.ok(!caminhos(med).some((c) => c.startsWith("/api/measurements")));
  assert.deepEqual(med.find((q) => q.path.startsWith("/api/checkin"))!.body, { sleepH: 7 });
  assert.deepEqual(med.find((q) => q.path === "/api/profile")!.body, { data: { saude: {}, minutes: 45 } });
  const dor = filaSemCategoria(fila, "dores");
  assert.ok(!caminhos(dor).includes("/api/pains"));
  assert.deepEqual(dor.find((q) => q.path.endsWith("/skip"))!.body, { exerciseId: "x", reason: "outro" });
  assert.deepEqual(dor.find((q) => q.path === "/api/profile")!.body, { data: { weightKg: 70, minutes: 45 } });
});

test("fila: o fechamento e o resumo do Diário não recriam treino, cardio nem refeição", () => {
  const q = [item("PUT", "/api/checkout/2026-12-01", { mood: 3, trained: true, cardio: { type: "x" }, bebidas: [] }),
    item("POST", "/api/diario/recap", { from: "a", dias: [{ date: "d", trained: true, smoke: false }], refeicoes: [{ text: "x" }] })];
  assert.deepEqual(filaSemCategoria(q, "treinos").map((x) => x.body), [{ mood: 3, bebidas: [] }, { from: "a", dias: [{ date: "d", smoke: false }], refeicoes: [{ text: "x" }] }]);
  assert.deepEqual(filaSemCategoria(q, "comida").map((x) => x.body), [{ mood: 3, trained: true, cardio: { type: "x" } }, { from: "a", dias: [{ date: "d", trained: true, smoke: false }] }]);
  assert.deepEqual(filaSemCategoria(q, "diario"), []);
});

test("voltar: das subtelas de Seus dados para Seus dados; de apagar categoria para a lista das categorias", () => {
  for (const s of ["guarda", "recebe", "pedidos"]) assert.deepEqual(voltarDe("conta", ["dados", s]), { screen: "conta", parts: ["dados"], nm: "Dados" });
  assert.deepEqual(voltarDe("conta", ["dados", "guarda", "exames"]), { screen: "conta", parts: ["dados", "guarda"], nm: "Dados" });
  assert.deepEqual(voltarDe("conta", ["dados"]), { screen: "conta", parts: [], nm: "Conta" });
});

test("fichas: cada categoria diz o que o provedor de IA recebe; chaves, lembretes e espelho estão em Cadastro e acesso", () => {
  for (const c of ["treinos", "dores", "medidas", "diario", "exames"] as const) assert.match(FICHA_DA_CATEGORIA[c].operador, /provedor/, c);
  for (const c of ["conversas_ia", "academias"] as const) assert.match(FICHA_DA_CATEGORIA[c].operador, /provedor da sua IA.*IA do app/, c);
  assert.match(FICHA_DA_CATEGORIA.academias.operador, /OpenStreetMap/);
  for (const c of ["treinos", "dores", "medidas"] as const) assert.match(FICHA_DA_CATEGORIA[c].operador, /IA do app/, c);
  assert.doesNotMatch(FICHA_DA_CATEGORIA.exames.operador, /IA do app/);
  // do Diário, a IA do app só recebe as duas respostas dos Primeiros passos (registro das operações)
  assert.match(FICHA_DA_CATEGORIA.diario.operador, /; o que atrapalha o treino e o que você quer cuidar também vão ao da IA do app/);
  const conta = `${FICHA_SO_DA_CONTA.finalidade} ${FICHA_SO_DA_CONTA.operador}`;
  for (const t of [/chaves de IA/, /lembretes/, /espelho/]) assert.match(conta, t);
});

test("rascunhos do aparelho: sai o que é da categoria; check-in e checkout perdem só o campo; começo desconhecido sai sempre", () => {
  const em = 1, de = "x", r = (v: unknown) => ({ em, v });
  const itens = {
    "ck:2026-12-23": r({ pesoTxt: { de, v: "71" }, energy: { de, v: 2 } }), "co:2026-12-23": r({ cardio: { de, v: {} } }), "cardio:2026-12-23": r({}),
    "comida:texto": r({ texto: "fictício" }), "beb:diario:2026-12-23": r({}), "acad:novo": r({}), "recap:a-b": r({ txt: "fictício" }),
  };
  const ficam = (c: (typeof CATEGORIAS)[number]) => Object.keys(rascunhosSemCategoria(itens, c)).map((k) => k.split(":")[0]).sort();
  assert.deepEqual(ficam("comida"), ["acad", "cardio", "ck", "co"]);
  assert.deepEqual(ficam("treinos"), ["acad", "beb", "ck", "comida"], "o checkout que só tinha cardio sai");
  assert.deepEqual(ficam("diario"), ["acad", "beb", "cardio", "comida"]);
  assert.deepEqual(ficam("exames"), Object.keys(itens).map((k) => k.split(":")[0]).sort());
  assert.deepEqual(rascunhosSemCategoria(itens, "medidas")["ck:2026-12-23"], r({ energy: { de, v: 2 } }));
  assert.ok("pesoTxt" in (itens["ck:2026-12-23"].v as object), "não muda o que recebeu");
  for (const c of CATEGORIAS) assert.deepEqual(rascunhosSemCategoria({ "novidade:1": r({}) }, c), {}, c);
});

test("#757 rascunho do Chat sai com as conversas e com qualquer categoria de texto livre; a nota de dor, com Dores", () => {
  const r = (v: unknown) => ({ em: 1, v }), itens = { chat: r({ t: "fictício" }), "dor:lombar": r({ nota: "fictício" }) };
  const ficam = (c: (typeof CATEGORIAS)[number]) => Object.keys(rascunhosSemCategoria(itens, c));
  assert.deepEqual(ficam("comida"), ["dor:lombar"], "apagar Comida mantém a nota de dor");
  assert.deepEqual(ficam("dores"), []);
  assert.deepEqual(ficam("conversas_ia"), ["dor:lombar"]);
  for (const c of ["treinos", "exames", "medidas", "diario", "academias"] as const) assert.deepEqual(ficam(c), ["dor:lombar"], c);
  assert.deepEqual(ficam("midia"), ["chat", "dor:lombar"], "arquivo não é texto");
});

test("#757 a confirmação avisa da mensagem do Chat não enviada só nas categorias que a tiram do aparelho", () => {
  for (const c of CATEGORIAS) {
    const sai = !("chat" in rascunhosSemCategoria({ chat: { v: 1 } }, c));
    assert.equal(/mensagem do Chat ainda não enviada neste aparelho também sai/.test(FICHA_DA_CATEGORIA[c].efeito), sai, c);
  }
});

test("Diário leva as respostas de saúde dos Primeiros passos, e a tela diz", () => {
  assert.deepEqual(chavesDoPerfil("diario"), ["barreira", "acompanhar"]);
  assert.match(FICHA_DA_CATEGORIA.diario.efeito, /atrapalha o treino.*quer cuidar/);
  const fila = [{ method: "PATCH", path: "/api/profile", body: { data: { barreira: "tempo", goal: { id: "x" } } } }];
  assert.deepEqual(filaSemCategoria(fila, "diario").map((q) => q.body), [{ data: { goal: { id: "x" } } }]);
  const marcas = { barreira: 10, weightKg: 10 };
  assert.deepEqual(semApagadosDepois({ barreira: "tempo", acompanhar: ["sono"], weightKg: 70 }, marcas, 10), { acompanhar: ["sono"], weightKg: 70 });
  assert.deepEqual(semApagadosDepois({ barreira: "tempo" }, marcas, 11), { barreira: "tempo" }, "escrita depois de apagar");
  for (const x of [null, "x", [1]]) assert.equal(semApagadosDepois(x, marcas, 0), x, "tipo errado é da validação");
});

test("Medidas diz que a idade fica e o caminho para tirar; Cadastro e acesso lista cada dado com a sua base", () => {
  assert.match(FICA_NO_CADASTRO.medidas!, /idade.*Conta › Nome e dados.*Apagar também as cópias/s);
  const base = (nome: RegExp) => FICHA_SO_DA_CONTA.dados.filter((d) => nome.test(d.nome)).map((d) => d.base).join("|");
  for (const n of [/sexo/, /idade/, /e-mail/]) assert.match(base(n), /Termos \(art\. 7º, V\)/, String(n));
  assert.match(base(/objetivo/i), /art\. 11, I/);
  assert.match(base(/reenvia.*30 dias/), /art\. 11, I/);
  assert.match(base(/aceites/i), /art\. 8º, § 2º/);
  assert.doesNotMatch(JSON.stringify(FICHA_SO_DA_CONTA), /atrapalha|quer cuidar/, "saem com o Diário");
});
