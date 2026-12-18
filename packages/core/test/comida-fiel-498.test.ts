// #498 O que a pessoa aprovou é a fonte da verdade: com valores informados, a refeição é exatamente os itens da IA (o texto
// é só rótulo); o que o app leu diferente vira `divergencia`, nunca escolha silenciosa; teto de sanidade vira "⚠ conferir";
// a assinatura da prévia e a do gravado batem campo a campo. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretarComida, itemGravadoDePrevia } from "../src/index.ts";
import type { ItemInformado } from "../src/index.ts";
import { aplicarTeto, assinaturaGravacao, divergenciasMisto, interpretacaoInformada, linhasDaPrevia, precisaConferir as temConferir } from "../src/comida-fiel.ts";

const HOJE = "2026-11-16";
const TEXTO = "almoço: 2 fatias de pizza de calabresa, 300 g de lasanha à bolonhesa e 1 croissant de frango";
const LEV: ItemInformado[] = [
  { nome: "Pizza de calabresa", quantidade: "2 fatias", g: 220, kcal: 560, proteina: 24, fonte: "estimativa", refeicao: "almoco" },
  { nome: "Lasanha à bolonhesa", quantidade: "300 g", g: 300, kcal: 480, proteina: 27, fonte: "estimativa", refeicao: "almoco" },
  { nome: "Croissant de frango", quantidade: "1 unidade", g: 120, kcal: 380, proteina: 16, fonte: "estimativa", refeicao: "almoco" },
];
const lido = () => interpretarComida({ texto: TEXTO, hoje: HOJE, hora: 13 });

test("valores informados: a refeição é exatamente os itens enviados (nome, quantidade, g, kcal, proteína, fonte); o app não reinterpreta", () => {
  const i = interpretacaoInformada(lido(), LEV, null);
  assert.equal(i.data, HOJE);
  assert.equal(i.refeicoes.length, 1);
  const r = i.refeicoes[0];
  assert.equal(r.refeicao, "almoco"); assert.equal(r.hora, "12:30");
  assert.deepEqual(r.itens.map((x) => [x.nome, x.g, x.kcal, x.prot, (x as { fonte?: string }).fonte]), LEV.map((x) => [x.nome, x.g, x.kcal, x.proteina, x.fonte]));
  assert.equal(r.kcal, 1420); assert.equal(r.prot, 67);
  assert.deepEqual(i.total, { kcal: 1420, prot: 67 });
  // nada do que o app leu (fatias, frango puro) entra nos itens
  assert.ok(!r.itens.some((x) => /fil[eé]|^2 fatias/i.test(x.texto)));
  assert.ok(!temConferir(i), "1420 kcal está dentro do teto");
});

test("valores informados: itens de várias refeições ficam cada um na sua; refeição citada no texto sem item vira divergência (não sobe)", () => {
  const l = interpretarComida({ texto: "café: 2 ovos; almoço: arroz e feijão; jantar: sopa", hoje: HOJE, hora: 21 });
  const i = interpretacaoInformada(l, [
    { nome: "Ovo cozido", quantidade: "2 un", g: 100, kcal: 155, proteina: 13, fonte: "estimativa", refeicao: "cafe" },
    { nome: "Arroz branco", g: 150, kcal: 190, proteina: 4, fonte: "estimativa", refeicao: "almoco" },
  ], null);
  assert.deepEqual(i.refeicoes.map((r) => [r.refeicao, r.kcal]), [["cafe", 155], ["almoco", 190]]);
  const jantar = i.divergencias.find((d) => d.refeicao === "jantar");
  assert.ok(jantar, "o jantar lido pelo app aparece como divergência");
  assert.equal(jantar.informado, null);
  assert.match(jantar.motivo, /não sobe/);
  assert.ok(jantar.lidoPeloApp.itens.every((x) => x.tipo === "dado_do_usuario"));
});

test("divergência: o app leu diferente do informado → `divergencia` com os dois lados; grava o informado (nunca o app em silêncio)", () => {
  const l = lido();
  const i = interpretacaoInformada(l, LEV, null);
  const d = i.divergencias.find((x) => x.refeicao === "almoco");
  assert.ok(d, "a leitura do app (pizza 5 fatias / lasanha / frango puro) diverge do levantamento");
  assert.equal(d.informado!.kcal, 1420);
  assert.equal(d.lidoPeloApp.kcal, l.refeicoes[0].kcal);
  assert.ok(d.informado!.itens.some((x) => x.tipo === "dado_do_usuario" && x.texto === "Pizza de calabresa (2 fatias)"));
  assert.ok(!/Pizza|lasanha|frango/i.test(d.motivo), "motivo sem texto da pessoa");
  assert.equal(i.refeicoes[0].kcal, 1420, "o valor que fica é o informado");
  // sem divergência quando o app leu o mesmo
  const igual = interpretacaoInformada(l, l.refeicoes[0].itens.map((x) => ({ nome: x.nome, g: x.g, kcal: x.kcal, proteina: x.prot, fonte: "estimativa" as const, refeicao: "almoco" as const })), null);
  assert.deepEqual(igual.divergencias, []);
});

test("modo do app (#87): item informado com outro nome do mesmo alimento que o app leu vira divergência (os dois somariam)", () => {
  const l = lido();
  const ds = divergenciasMisto(l, LEV);
  assert.ok(ds.some((d) => d.informado!.itens.some((t) => t.tipo === "dado_do_usuario" && /Croissant de frango/.test(t.texto)) && d.lidoPeloApp.itens.some((t) => t.tipo === "dado_do_usuario" && /frango/i.test(t.texto))), JSON.stringify(ds));
  assert.ok(ds.every((d) => /valores:"informados"/.test(d.motivo) && !/Croissant|frango|pizza/i.test(d.motivo)), "motivo só com constantes");
  // mesmo nome substitui (já era a regra): não é divergência
  const mesmo = divergenciasMisto(l, [{ nome: l.refeicoes[0].itens[0].nome, kcal: 1, proteina: 0, fonte: "estimativa" }]);
  assert.deepEqual(mesmo, []);
});

test("teto de sanidade: valor informado absurdo não passa calado: vira ⚠ conferir com o valor preservado", () => {
  const i = aplicarTeto(interpretacaoInformada(lido(), [{ nome: "Feijoada", g: 1500, kcal: 2400, proteina: 160, fonte: "estimativa", refeicao: "almoco" }], null));
  assert.ok(temConferir(i));
  assert.equal(i.refeicoes[0].itens[0].kcal, 2400, "o valor informado fica na prévia");
  assert.ok(i.duvidas[0].startsWith("⚠ conferir"), i.duvidas.join(" | "));
  assert.equal(i.confianca, "baixa");
  // item dentro do teto mas refeição inteira acima também pergunta
  const j = aplicarTeto(interpretacaoInformada(lido(), [
    { nome: "Pizza", kcal: 1200, proteina: 50, fonte: "estimativa" }, { nome: "Refrigerante", kcal: 900, proteina: 0, fonte: "rotulo" },
  ], "jantar"));
  assert.equal(j.refeicoes[0].refeicao, "jantar");
  assert.ok(temConferir(j)); assert.ok(j.duvidas.some((x) => /refeição/.test(x)));
  // modo do app: item informado acima do teto também marca (antes passava sem conferir)
  const k = aplicarTeto(interpretarComida({ texto: "jantar: salada", hoje: HOJE, hora: 20 }));
  assert.ok(!temConferir(k));
});

test("assinatura: prévia = gravado campo a campo; qualquer diferença (kcal, proteína, g, nome, data, refeição) muda a assinatura", () => {
  const i = interpretacaoInformada(lido(), LEV, null);
  const prev = linhasDaPrevia(i);
  assert.equal(prev.length, 1);
  assert.deepEqual(prev[0].itens, i.refeicoes[0].itens.map(itemGravadoDePrevia));
  const a = assinaturaGravacao(prev);
  // o gravado relido do banco (mesmos valores, outra ordem de chaves e números como vêm do SQLite) dá a mesma assinatura
  const relido = [{ refeicao: "almoco" as const, data: HOJE, prot: 67.0, kcal: 1420, itens: prev[0].itens.map((x) => ({ fonte: x.fonte, prot: x.prot, kcal: x.kcal, g: x.g, qtd: x.qtd, nome: x.nome })) }];
  assert.equal(assinaturaGravacao(relido), a);
  for (const muda of [
    (r: typeof relido[0]) => { r.kcal += 1; }, (r: typeof relido[0]) => { r.prot += 0.1; }, (r: typeof relido[0]) => { r.data = "2026-11-15"; },
    (r: typeof relido[0]) => { (r as { refeicao: string }).refeicao = "jantar"; }, (r: typeof relido[0]) => { r.itens[1].g = 30; },
    (r: typeof relido[0]) => { r.itens[0].nome = "Pizza"; }, (r: typeof relido[0]) => { r.itens[2].kcal = 191; }, (r: typeof relido[0]) => { r.itens.pop(); },
  ]) {
    const c = structuredClone(relido); muda(c[0]);
    assert.notEqual(assinaturaGravacao(c), a);
  }
});

test("retorno do confirmar cabe no orçamento: itens até o limite; depois resumo por refeição (totais + nº de itens) e o aviso", async () => {
  const { caberNoOrcamento } = await import("../src/comida-fiel.ts");
  const { MCP_ORCAMENTO_BYTES, tamanhoJson } = await import("../src/index.ts");
  const item = (n: number) => ({ item: `Alimento fictício número ${n} com nome comprido (1 porção)`, g: 100, kcal: 120, proteina: 5, fonte: "parser" });
  const ref = (m: string) => ({ refeicao: m, acao: "novo", kcal: 3600, proteina: 150, hora: "~12:30", itens: Array.from({ length: 30 }, (_, k) => item(k)) });
  const out = { gravado: true, lote: "lt_x", dias: Array.from({ length: 7 }, (_, d) => ({ data: `2026-11-1${d}`, rotulo: "dia", refeicoes: ["cafe", "almoco", "lanche", "jantar", "ceia"].map(ref), totalDoDia: { kcal: 1, prot: 1 } })), mensagem: "ok" };
  assert.ok(tamanhoJson(out) > MCP_ORCAMENTO_BYTES);
  const r = caberNoOrcamento(out) as typeof out & { itensResumidos?: string };
  assert.ok(tamanhoJson(r) <= MCP_ORCAMENTO_BYTES, String(tamanhoJson(r)));
  assert.match(r.itensResumidos!, /lista completa no app/);
  const refs = r.dias.flatMap((d) => d.refeicoes) as (ReturnType<typeof ref> & { nItens?: number })[];
  assert.equal(refs.length, 35, "toda refeição continua com os totais");
  assert.ok(refs.every((x) => x.kcal === 3600 && x.proteina === 150 && (x.itens ? x.itens.length === 30 : x.nItens === 30)));
  assert.ok(refs[0].itens, "as primeiras mantêm os itens");
  // pequeno: igual
  const pequeno = { gravado: true, refeicoes: [ref("almoco")].map((x) => ({ ...x, itens: x.itens.slice(0, 2) })) };
  assert.deepEqual(caberNoOrcamento(pequeno), pequeno);
});

test("token compacto: só o que a gravação usa; as linhas a gravar (e a assinatura) não mudam", async () => {
  const { paraToken } = await import("../src/comida-fiel.ts");
  const { interpretarPorcoes } = await import("../src/porcoes.ts");
  const i = interpretarPorcoes({ texto: "café: arroz, feijão, frango grelhado; jantar: 2 ovos", hoje: HOJE, hora: 21 });
  const c = paraToken(i);
  assert.ok(JSON.stringify(c).length < JSON.stringify(i).length * 0.7, `${JSON.stringify(c).length} × ${JSON.stringify(i).length}`);
  assert.equal(assinaturaGravacao(linhasDaPrevia(c)), assinaturaGravacao(linhasDaPrevia(i)));
  assert.deepEqual(c.refeicoes.map((r) => [r.refeicao, r.hora, r.texto, r.kcal, r.prot, r.confianca]), i.refeicoes.map((r) => [r.refeicao, r.hora, r.texto, r.kcal, r.prot, r.confianca]));
});
