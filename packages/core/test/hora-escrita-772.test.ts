// #772 e #646: uma regra só para a hora que vale numa escrita da fila. Ela decide a ordem entre duas mudanças (#772), quem vence entre
// dois aparelhos (#630) e se a escrita é de antes de a pessoa apagar a categoria (#646).
import { test } from "node:test";
import assert from "node:assert/strict";
import { acertarDesvio, escreverFeita, horaDaEscrita, lerFeita, relogioPulou } from "../src/envio-unico.ts";
import { naoGravados } from "../src/correcao.ts";
import { PROMPTS, acaoDoPedido } from "../src/prompts.ts";
import { CATEGORIAS, categoriasAntes, escritaSemApagadas, perfilSemApagadas, textoApagadas, tocaCategoria } from "../src/titular.ts";

const H = 3600_000, T = Date.UTC(2027, 0, 2, 12, 0);

test("desvio do relógio: a resposta diz a hora do servidor; a rede lenta nunca adianta o relógio, e uma resposta rápida o acerta", () => {
  assert.equal(acertarDesvio(null, T, T - H, 40), H, "aparelho uma hora atrasado");
  assert.equal(acertarDesvio(H - 300, T, T - H, 10), H, "a resposta mais rápida chega mais perto");
  assert.equal(acertarDesvio(H, T, T - H + 200, 250), H, "a resposta demorou: o desvio de antes ainda cabe na demora");
  assert.equal(acertarDesvio(H, T, T, 40), 0, "a pessoa acertou o relógio: o desvio antigo não cabe mais");
  assert.equal(acertarDesvio(0, T, T - 1000.5, 1), 1000, "inteiro, sem passar da hora certa");
});

test("relógio do aparelho contra o que só anda para a frente: diz se ele pulou no meio, e para que lado", () => {
  assert.deepEqual([relogioPulou(5000, 5000), relogioPulou(5040, 5000), relogioPulou(4960, 5000)], [0, 0, 0], "a folga da medida não é pulo");
  assert.equal(relogioPulou(2 * H, 20), 1, "o celular dormiu, ou o relógio foi adiantado");
  assert.equal(relogioPulou(-30_000, 20), -1, "o relógio voltou");
});

test("hora da escrita: vale a de quando foi feita, não a de quando chegou", () => {
  const a = T - 60_000, b = a + 5; // duas mudanças com 5 ms entre elas
  const de = (feita: number, chegou: number, atraso: number) => horaDaEscrita({ hora: feita, espera: chegou - atraso - feita }, chegou);
  for (const [x, y] of [[0, 0], [30, 0], [300, 0], [0, 300]]) assert.ok(de(a, T + x!, x!) < de(b, T + y!, y!), `${x}/${y}`);
  assert.equal(de(a, T, 0), a);
});

test("hora da escrita: o relógio do aparelho errado não faz a escrita parecer mais nova", () => {
  const feita = T - 2 * H;
  // sempre errado do mesmo jeito: o desvio já o corrigiu e a espera é só uma diferença
  assert.equal(horaDaEscrita({ hora: feita, espera: 2 * H }, T), feita);
  // acertado no meio da espera, para frente ou para trás: vale a mais antiga das duas contas
  assert.equal(horaDaEscrita({ hora: feita + 5 * H, espera: 2 * H }, T), feita, "feita com o relógio adiantado sem sinal");
  assert.equal(horaDaEscrita({ hora: feita, espera: 0 }, T), feita, "o relógio voltou depois");
  assert.equal(horaDaEscrita({ hora: T + H }, T), T, "nunca no futuro");
  // só um dos dois
  assert.equal(horaDaEscrita({ espera: H }, T), T - H);
  assert.equal(horaDaEscrita({ hora: 0 }, T), 0, "item sem hora conhecida é o mais velho de todos");
  assert.equal(horaDaEscrita(null, T), T, "app antigo: vale a chegada");
});

test("cabeçalho da hora: ida e volta, e valor estranho é como não ter", () => {
  for (const f of [{ hora: T, espera: 15 }, { hora: 0 }, { espera: 0 }, { hora: T, espera: 0 }]) assert.deepEqual(lerFeita(escreverFeita(f)), f);
  assert.equal(escreverFeita({ hora: 1.6, espera: -3 }), "1.0", "inteiro e nunca negativo");
  for (const v of [null, undefined, "", ".", "abc", "1", "-1.2", "1.2.3", "9".repeat(20) + ".1", "1e3.1"]) assert.equal(lerFeita(v), null, String(v));
});

test("categorias apagadas depois da escrita: a hora igual conta como antes, a de depois vale", () => {
  const cortes = { comida: T, dores: T - H };
  assert.deepEqual(categoriasAntes(cortes, T - 2 * H), ["comida", "dores"]);
  assert.deepEqual(categoriasAntes(cortes, T - 1), ["comida"]);
  assert.deepEqual(categoriasAntes(cortes, T), ["comida"]);
  assert.deepEqual(categoriasAntes(cortes, T + 1), []);
  assert.deepEqual(categoriasAntes({}, 0), []);
});

const q = (method: string, path: string, body?: unknown) => ({ method, path, body });
test("escrita de antes do corte: sai inteira, perde só o campo apagado ou passa; campo vazio não conta como perda", () => {
  assert.deepEqual(escritaSemApagadas(q("POST", "/api/food", { text: "x" }), ["comida", "dores"]), { item: null, tiradas: ["comida"] });
  assert.deepEqual(escritaSemApagadas(q("POST", "/api/food", { text: "x" }), ["dores"]), { item: q("POST", "/api/food", { text: "x" }), tiradas: [] });
  const ck = (weightKg: number | null) => q("PUT", "/api/checkin/2027-01-01", { sleepH: 7, weightKg });
  assert.deepEqual(escritaSemApagadas(ck(71), ["medidas"]), { item: q("PUT", "/api/checkin/2027-01-01", { sleepH: 7 }), tiradas: ["medidas"] });
  assert.deepEqual(escritaSemApagadas(ck(null), ["medidas"]), { item: q("PUT", "/api/checkin/2027-01-01", { sleepH: 7 }), tiradas: [] }, "o campo sai mesmo vazio: nulo apagaria o valor de depois");
  assert.deepEqual(escritaSemApagadas(q("POST", "/api/diario/recap", { dias: [{ date: "d", trained: true, smoke: false }], refeicoes: [] }), ["treinos", "comida"]),
    { item: q("POST", "/api/diario/recap", { dias: [{ date: "d", smoke: false }] }), tiradas: ["treinos"] });
  const pulo = q("POST", "/api/sessions/s/skip", { exerciseId: "x", reason: "dor" });
  assert.deepEqual(escritaSemApagadas(pulo, ["dores"]), { item: q("POST", "/api/sessions/s/skip", { exerciseId: "x", reason: "outro" }), tiradas: ["dores"] });
  assert.deepEqual(escritaSemApagadas(q("POST", "/api/media"), ["midia"]), { item: null, tiradas: ["midia"] });
  // apagar não traz nada de volta
  assert.deepEqual(escritaSemApagadas(q("DELETE", "/api/exames/1"), ["exames"]), { item: q("DELETE", "/api/exames/1"), tiradas: [] });
});

test("pedido do Chat: a ação dele diz de que categoria ele é, pelo atalho tocado ou pelo texto", () => {
  const pedido = (text: string, promptId?: string) => q("POST", "/api/inbox", { text, promptId });
  for (const [texto, categoria] of [["dor forte no ombro esquerdo", "dores"], ["almocei arroz e frango", "comida"], ["troca o supino", "treinos"]] as const) {
    assert.deepEqual(escritaSemApagadas(pedido(texto), [categoria]), { item: null, tiradas: [categoria] }, texto);
    assert.ok(escritaSemApagadas(pedido(texto), ["medidas"]).item, texto);
  }
  const atalho = PROMPTS.find((p) => p.action === "dor")!;
  assert.equal(acaoDoPedido("oi", atalho.id), "dor", "o atalho vence o texto");
  assert.equal(escritaSemApagadas(pedido("oi", atalho.id), ["dores"]).item, null);
  const livre = pedido("bom dia");
  assert.deepEqual(escritaSemApagadas(livre, ["dores", "comida", "treinos"]), { item: livre, tiradas: [] }, "assunto misturado só sai em Conversas");
  const status = q("POST", "/api/inbox/p1/status", { status: "aplicado" });
  assert.deepEqual(escritaSemApagadas(status, ["dores"]), { item: status, tiradas: [] });
});

test("bebida em doses é Comida: sai a quantidade e fica a resposta sim ou não do Diário", () => {
  const co = (body: object) => q("PUT", "/api/checkout/2027-01-01", body);
  assert.deepEqual(escritaSemApagadas(co({ alcohol: 3, mood: 4 }), ["comida"]), { item: co({ alcohol: true, mood: 4 }), tiradas: ["comida"] });
  assert.deepEqual(escritaSemApagadas(co({ alcohol: 0, mood: 4 }), ["comida"]), { item: co({ alcohol: false, mood: 4 }), tiradas: [] }, "zero dose não é perda, mas apagaria as bebidas de depois");
  assert.deepEqual(escritaSemApagadas(co({ alcohol: true, mood: 4 }), ["comida"]), { item: co({ alcohol: true, mood: 4 }), tiradas: [] });
  const recap = (dia: object) => q("POST", "/api/diario/recap", { from: "2027-01-01", to: "2027-01-01", dias: [{ date: "2027-01-01", ...dia }] });
  assert.deepEqual(escritaSemApagadas(recap({ alcool: { cerveja: 2 } }), ["comida"]), { item: recap({ alcohol: true }), tiradas: ["comida"] });
  assert.deepEqual(escritaSemApagadas(recap({ alcool: {}, smoke: false }), ["comida"]).item, recap({ alcohol: false, smoke: false }));
});

test("sobrou só a data: não há o que gravar", () => {
  const dia = "2027-01-01", recap = (d: object, resto = {}) => q("POST", "/api/diario/recap", { from: dia, to: dia, dias: [{ date: dia, ...d }], texto: null, ...resto });
  assert.deepEqual(escritaSemApagadas(recap({ trained: true }), ["treinos"]), { item: null, tiradas: ["treinos"] });
  assert.deepEqual(escritaSemApagadas(q("PUT", `/api/checkout/${dia}`, { cardio: { minutes: 20 }, trained: null, note: null }), ["treinos"]), { item: null, tiradas: ["treinos"] });
  assert.deepEqual(escritaSemApagadas(recap({ trained: true }, { refeicoes: [{ date: dia, text: "x" }] }), ["treinos", "comida"]), { item: null, tiradas: ["treinos", "comida"] });
  assert.deepEqual(escritaSemApagadas(recap({ trained: true, smoke: false }), ["treinos"]), { item: recap({ smoke: false }), tiradas: ["treinos"] }, "a resposta \"não\" é dado");
});

test("dor articular do fim do treino sai com Dores; o resto do fim fica, e o \"não\" não conta como perda", () => {
  const fim = (feedback: object) => q("POST", "/api/sessions/s/finish", { feedback });
  assert.deepEqual(escritaSemApagadas(fim({ joint: true, pump: { biceps: 2 } }), ["dores"]), { item: fim({ pump: { biceps: 2 } }), tiradas: ["dores"] });
  assert.deepEqual(escritaSemApagadas(fim({ joint: false }), ["dores"]), { item: fim({}), tiradas: [] });
  assert.deepEqual(escritaSemApagadas(fim({ joint: true }), ["comida"]), { item: fim({ joint: true }), tiradas: [] });
});

test("só a escrita que pode tocar numa categoria precisa da conferência", () => {
  for (const p of ["/api/food", "/api/checkin/2027-01-01", "/api/diario/recap", "/api/sessions/s/skip", "/api/gyms/g", "/api/media"]) assert.equal(tocaCategoria("POST", p), true, p);
  for (const p of ["/api/account", "/api/preferencias", "/api/titular/pedidos", "/api/uso"]) assert.equal(tocaCategoria("POST", p), false, p);
  assert.equal(tocaCategoria("DELETE", "/api/food/1"), false);
});

test("perfil de antes do corte: o campo apagado não volta; no perfil inteiro fica o que o servidor tem agora", () => {
  const salvo = { minutes: 45, mobility: "nova" };
  const velho = { minutes: 60, mobility: "velha", saude: { x: 1 }, bodyType: null, weightKg: 80 };
  assert.deepEqual(perfilSemApagadas(velho, salvo, ["dores", "medidas"], true), { data: { minutes: 60, mobility: "nova", weightKg: 80 }, tiradas: ["dores"] }, "o peso tem regra própria (#630)");
  assert.deepEqual(perfilSemApagadas(velho, salvo, ["dores"], false), { data: { minutes: 60, bodyType: null, weightKg: 80 }, tiradas: ["dores"] });
  assert.deepEqual(perfilSemApagadas({ mobility: "nova" }, salvo, ["dores"], true), { data: { mobility: "nova" }, tiradas: [] }, "igual ao salvo não é perda");
  assert.deepEqual(perfilSemApagadas(velho, null, [], true), { data: velho, tiradas: [] });
});

test("campo que não valeu e não pede escolha: o aparelho precisa reler", () => {
  assert.deepEqual(naoGravados({ weightKg: 90, heightCm: 170, minutes: 30 }, { weightKg: 72, heightCm: 170, minutes: 30 }, []), ["weightKg"]);
  assert.deepEqual(naoGravados({ weightKg: 90 }, { weightKg: 72 }, [{ campo: "weightKg", digitado: 90, salvo: 72 }]), [], "já virou pergunta");
  assert.deepEqual(naoGravados({ weightKg: null }, {}, []), []);
  assert.deepEqual(naoGravados(null, { weightKg: 72 }, []), []);
});

test("aviso do que não foi salvo: diz a categoria e cabe no limite do app", () => {
  assert.equal(textoApagadas(["comida"]), "Você apagou Comida depois deste registro, e essa parte não foi salva. Se ainda vale, registre de novo.");
  assert.match(textoApagadas(["comida", "exames"]), /Comida e Exames/);
  // a edição é de agora, mas a tela foi lida antes do apagar: dizer "depois deste registro" seria falso
  assert.equal(textoApagadas(["comida"], true), "Esta tela estava desatualizada. Confira Comida.");
  for (let i = 0; i < CATEGORIAS.length; i++) for (let n = 1; n <= CATEGORIAS.length - i; n++) assert.ok(textoApagadas(CATEGORIAS.slice(i, i + n)).length <= 200);
  for (let n = 1; n <= CATEGORIAS.length; n++) assert.ok(textoApagadas(CATEGORIAS.slice(0, n), true).length <= 200);
});
