// #498 Comida pelo Chat/MCP: o que a pessoa aprovou é a fonte da verdade. Prévia = gravado (kcal, proteína, gramas, hora,
// data, refeição, nome e fonte de cada item) para uma refeição, várias refeições e vários dias; valores informados não são
// reinterpretados; divergência e teto voltam como pergunta; confirmar devolve o gravado e repetir não duplica nem altera;
// o que mudou entre prévia e gravação → 409 sem gravar. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MCP_ORCAMENTO_BYTES } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";
import { RESULTADO_MAX, resultadoParaGuardar } from "../src/mcp-previa.ts";

const SP = 3 * 3600e3;
const dia = (n: number) => new Date(Date.now() - SP + n * 864e5).toISOString().slice(0, 10);

async function tool(env: unknown, token: string, name: string, args: Record<string, unknown> = {}) {
  const r = await mcp(env, token, name, args);
  assert.equal(r.status, 200, r.text);
  const txt = r.data.result.content[0].text as string;
  return r.data.result.isError ? { erro: txt } : JSON.parse(txt);
}
async function conta(env: any, user: string) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  const t = await c("POST", "/api/account/tokens", { label: "teste" });
  assert.equal(t.status, 201, t.text);
  return { token: t.data.token as string, c };
}
const linhasDoLote = (env: any, lote: string) =>
  env.DB.raw.prepare("SELECT user_id, date, meal, items, kcal, protein, via FROM food_log WHERE lote = ?1 ORDER BY date, created_at").all(lote) as Record<string, any>[];
const todas = (env: any) => env.DB.raw.prepare("SELECT id, date, meal, items, kcal, protein, manual FROM food_log ORDER BY id").all() as Record<string, any>[];

type ItemPrevia = { item: string; g: number | null; kcal: number; proteina: number; fonte?: string };
type RefPrevia = { refeicao: string; hora: string; kcal: number; proteina: number; itens: ItemPrevia[] };
/** Prévia = banco = retorno do confirmar, refeição a refeição, em todos os campos. */
function provaPreviaIgualGravado(dias: { data: string; refeicoes: RefPrevia[] }[], linhas: Record<string, any>[], conf: { data: string; refeicoes: (RefPrevia & { acao: string })[] }[]) {
  const previstas = dias.flatMap((d) => d.refeicoes.map((r) => ({ data: d.data, ...r })));
  assert.equal(linhas.length, previstas.length, "uma linha por refeição aprovada");
  for (const p of previstas) {
    const l = linhas.find((x) => x.date === p.data && x.meal === p.refeicao);
    assert.ok(l, `${p.data} ${p.refeicao} gravado na data e refeição da prévia`);
    assert.equal(l.kcal, p.kcal, `${p.refeicao}: kcal`); assert.equal(l.protein, p.proteina, `${p.refeicao}: proteína`);
    const itens = JSON.parse(l.items);
    assert.deepEqual(itens.map((x: any) => [x.qtd ? `${x.nome} (${x.qtd})` : x.nome, x.g, x.kcal, x.prot, x.fonte]),
      p.itens.map((x) => [x.item, x.g, x.kcal, x.proteina, x.fonte ?? "parser"]), `${p.refeicao}: itens (nome, g, kcal, proteína, fonte)`);
    const c = conf.find((x) => x.data === p.data)!.refeicoes.find((x) => x.refeicao === p.refeicao)!;
    assert.equal(c.hora, p.hora, `${p.refeicao}: hora`); assert.equal(c.kcal, p.kcal); assert.equal(c.proteina, p.proteina);
    assert.deepEqual(c.itens!.map((x) => [x.item, x.g, x.kcal, x.proteina]), p.itens.map((x) => [x.item, x.g, x.kcal, x.proteina]), `${p.refeicao}: o confirmar devolve o gravado`);
  }
}

const TEXTO = "almoço: 2 fatias de pizza de calabresa, 300 g de lasanha à bolonhesa e 1 croissant de frango";
const LEV = [
  { nome: "Pizza de calabresa", quantidade: "2 fatias", g: 220, kcal: 560, proteina: 24, fonte: "estimativa", refeicao: "almoco" },
  { nome: "Lasanha à bolonhesa", quantidade: "300 g", g: 300, kcal: 480, proteina: 27, fonte: "estimativa", refeicao: "almoco" },
  { nome: "Croissant de frango", quantidade: "1 unidade", g: 120, kcal: 380, proteina: 16, fonte: "estimativa", refeicao: "almoco" },
];

test("relato do dono: no modo do app, pizza/lasanha/croissant lidos de outro jeito aparecem como `divergencia` (nada some em silêncio)", async () => {
  const env = makeEnv();
  const a = await conta(env, "ana");
  const p = await tool(env, a.token, "ciclo_comida_registrar", { texto: TEXTO, itens: LEV, simular: true });
  assert.equal(p.previa, true);
  assert.ok(p.divergencia?.length, JSON.stringify(p).slice(0, 400));
  assert.ok(p.divergencia.some((d: any) => d.informado.itens.some((x: any) => x.tipo === "dado_do_usuario" && /Croissant/.test(x.texto)) && d.lidoPeloApp.itens.length), "croissant × frango puro");
  assert.ok(p.divergencia.every((d: any) => !/Croissant|pizza|lasanha|frango/i.test(d.motivo)), "motivo sem texto da pessoa");
  assert.match(p.proximoPasso, /divergencia/);
  assert.match(p.proximoPasso, /cada item/);
});

test("valores informados, uma refeição: prévia = os itens da IA (sem reinterpretar) e o gravado = a prévia em todos os campos", async () => {
  const env = makeEnv();
  const a = await conta(env, "ana");
  const p = await tool(env, a.token, "ciclo_comida_registrar", { texto: TEXTO, itens: LEV, valores: "informados", simular: true });
  assert.equal(p.refeicoes.length, 1);
  const r = p.refeicoes[0];
  assert.deepEqual(r.itens.map((x: ItemPrevia) => [x.item, x.g, x.kcal, x.proteina, x.fonte]), LEV.map((x) => [`${x.nome} (${x.quantidade})`, x.g, x.kcal, x.proteina, x.fonte]));
  assert.equal(r.kcal, 1420); assert.equal(r.proteina, 67); assert.equal(r.hora, "~12:30");
  assert.equal(p.totalDaPrevia.kcal, 1420);
  // o que o app leu diferente vem como divergência, com o informado mantido
  const d = p.divergencia?.find((x: any) => x.refeicao === "almoco");
  assert.ok(d, "o app leu outra coisa: aparece, não some"); assert.equal(d.informado.kcal, 1420); assert.match(d.motivo, /informado/);
  assert.equal(todas(env).length, 0, "simular não grava");
  const ok = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(ok.gravado, true); assert.equal(ok.gravadoIgualAPrevia, true);
  assert.match(ok.proximoPasso, /Não corrija nada por conta própria/);
  const linhas = linhasDoLote(env, ok.lote);
  provaPreviaIgualGravado([{ data: p.data, refeicoes: p.refeicoes }], linhas, [{ data: ok.data, refeicoes: ok.refeicoes }]);
  assert.ok(linhas.every((l) => l.user_id === linhas[0].user_id && l.via === "mcp"));
  // repetir o confirmar: mesmo resultado, nada duplica nem muda
  const antes = JSON.stringify(todas(env));
  const de2 = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(de2.jaConfirmado, true);
  assert.deepEqual(de2.refeicoes, ok.refeicoes);
  assert.equal(JSON.stringify(todas(env)), antes, "repetir não duplica nem altera");
});

test("valores informados, várias refeições no dia: cada refeição gravada exatamente como na prévia", async () => {
  const env = makeEnv();
  const a = await conta(env, "ana");
  const itens = [
    { nome: "Ovo mexido", quantidade: "2 un", g: 110, kcal: 180, proteina: 13, fonte: "estimativa", refeicao: "cafe" },
    { nome: "Pão francês", quantidade: "1 un", g: 50, kcal: 150, proteina: 4.5, fonte: "rotulo", refeicao: "cafe" },
    { nome: "Arroz branco", g: 150, kcal: 190, proteina: 3.8, fonte: "estimativa", refeicao: "almoco" },
    { nome: "Frango grelhado", g: 130, kcal: 210, proteina: 41.6, fonte: "estimativa", refeicao: "almoco" },
    { nome: "Iogurte natural", quantidade: "170 g", g: 170, kcal: 110, proteina: 7, fonte: "rotulo", refeicao: "lanche" },
    { nome: "Sopa de legumes", quantidade: "1 prato", kcal: 160, proteina: 6, fonte: "estimativa", refeicao: "jantar" },
  ];
  const p = await tool(env, a.token, "ciclo_comida_registrar", { texto: "hoje: café ovo e pão, almoço arroz e frango, lanche iogurte, jantar sopa", data: dia(0), itens, valores: "informados", simular: true });
  assert.deepEqual(p.refeicoes.map((r: RefPrevia) => r.refeicao), ["cafe", "almoco", "lanche", "jantar"]);
  assert.deepEqual(p.refeicoes.map((r: RefPrevia) => r.hora), ["~08:00", "~12:30", "~16:00", "~20:00"]);
  const ok = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p.token, naoComi: [] });
  assert.equal(ok.gravadoIgualAPrevia, true);
  provaPreviaIgualGravado([{ data: p.data, refeicoes: p.refeicoes }], linhasDoLote(env, ok.lote), [{ data: ok.data, refeicoes: ok.refeicoes }]);
});

test("valores informados, vários dias: cada dia na sua data, gravado = prévia em todos os campos", async () => {
  const env = makeEnv();
  const a = await conta(env, "ana");
  const d1 = dia(-2), d2 = dia(-1);
  const p = await tool(env, a.token, "ciclo_comida_registrar", {
    dias: [{ data: d1, texto: "jantei pizza" }, { data: d2, texto: "almocei lasanha" }], valores: "informados", simular: true,
    itens: [
      { nome: "Pizza margherita", quantidade: "3 fatias", g: 330, kcal: 790, proteina: 33, fonte: "estimativa", refeicao: "jantar", data: d1 },
      { nome: "Lasanha à bolonhesa", quantidade: "1 prato", g: 350, kcal: 560, proteina: 31.5, fonte: "estimativa", refeicao: "almoco", data: d2 },
    ],
  });
  assert.deepEqual(p.dias.map((d: any) => [d.data, d.refeicoes.map((r: RefPrevia) => [r.refeicao, r.kcal])]), [[d1, [["jantar", 790]]], [d2, [["almoco", 560]]]]);
  assert.match(p.proximoPasso, /cada item/);
  const ok = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(ok.gravadoIgualAPrevia, true);
  provaPreviaIgualGravado(p.dias, linhasDoLote(env, ok.lote), ok.dias);
});

test("teto de sanidade: valor absurdo informado não grava sem pergunta, mesmo com aprovação 'nunca'; o valor fica na prévia", async () => {
  const env = makeEnv();
  const a = await conta(env, "ana");
  await tool(env, a.token, "ciclo_preferencias", { comida_aprovacao: "nunca" });
  const p = await tool(env, a.token, "ciclo_comida_registrar", { texto: "almoço: feijoada", valores: "informados",
    itens: [{ nome: "Feijoada", quantidade: "3 pratos", g: 1500, kcal: 2400, proteina: 160, fonte: "estimativa", refeicao: "almoco" }] });
  assert.equal(p.previa, true, "volta como pergunta");
  assert.equal(todas(env).length, 0, "não gravou");
  assert.equal(p.refeicoes[0].itens[0].kcal, 2400); assert.equal(p.refeicoes[0].itens[0].conferir, true);
  assert.ok(p.duvidas.some((d: string) => d.startsWith("⚠ conferir")));
  // divergência também força a prévia com 'nunca'
  const q = await tool(env, a.token, "ciclo_comida_registrar", { texto: TEXTO, itens: LEV });
  assert.equal(q.previa, true); assert.ok(q.divergencia.length);
  assert.equal(todas(env).length, 0);
});

test("refeição já existente segue pedindo complementar/substituir; edição manual intocada; gravado = prévia no substituir", async () => {
  const env = makeEnv();
  const a = await conta(env, "ana");
  const r1 = await tool(env, a.token, "ciclo_comida_registrar", { texto: "almoço: arroz", valores: "informados", itens: [{ nome: "Arroz", g: 100, kcal: 130, proteina: 2.5, fonte: "estimativa", refeicao: "almoco" }], simular: true });
  const g1 = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: r1.token });
  const [arroz] = linhasDoLote(env, g1.lote);
  const manual = (await a.c("POST", "/api/food", { text: "salada", date: dia(0), meal: "almoco", kcal: 40, protein: 1 })).data.id as string;
  await a.c("PUT", `/api/food/${manual}`, { kcal: 45 });
  const p = await tool(env, a.token, "ciclo_comida_registrar", { texto: TEXTO, itens: LEV, valores: "informados", simular: true });
  assert.ok(p.escolha, "pergunta complementar ou substituir");
  assert.match((await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p.token })).erro, /complementar ou substituir/);
  const ok = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p.token, modo: "substituir" });
  assert.equal(ok.gravadoIgualAPrevia, true);
  provaPreviaIgualGravado([{ data: p.data, refeicoes: p.refeicoes }], linhasDoLote(env, ok.lote), [{ data: ok.data, refeicoes: ok.refeicoes }]);
  const resto = todas(env);
  assert.ok(!resto.some((x) => x.kcal === arroz.kcal && x.meal === "almoco" && JSON.parse(x.items ?? "[]")[0]?.nome === "Arroz"), "o arroz estimado saiu no substituir");
  const m = resto.find((x) => x.id === manual)!;
  assert.equal(m.kcal, 45); assert.equal(m.manual, 1);
});

test("o que seria gravado mudou desde a prévia → 409 sem gravar nada (nunca troca valor); outra conta não confirma", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "ana"), b = await conta(env, "bia");
  const p = await tool(env, a.token, "ciclo_comida_registrar", { texto: TEXTO, itens: LEV, valores: "informados", simular: true });
  assert.match((await tool(env, b.token, "ciclo_comida_registrar", { confirmar: p.token })).erro, /não encontrada/);
  // simula o payload divergir do que foi mostrado (ex.: o dia mudou): a assinatura da prévia não bate com o que iria ao banco
  const row = env.DB.raw.prepare("SELECT token_hash, payload FROM mcp_previa").get();
  const pl = JSON.parse(row.payload); pl.interp.refeicoes[0].kcal += 300;
  env.DB.raw.prepare("UPDATE mcp_previa SET payload = ?1 WHERE token_hash = ?2").run(JSON.stringify(pl), row.token_hash);
  const r = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p.token });
  assert.match(r.erro, /nada foi gravado. Simule de novo/);
  assert.equal(todas(env).length, 0, "nada gravado");
});

test("valores informados sem itens é recusado", async () => {
  const env = makeEnv();
  const a = await conta(env, "ana");
  assert.match((await tool(env, a.token, "ciclo_comida_registrar", { texto: "almoço: pizza", valores: "informados", simular: true })).erro, /itens/);
});

test("7 dias com muitos itens: confirmar duas vezes sem 500; o retorno cabe no orçamento (itens até o limite, depois resumo + aviso)", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "ana");
  const comidas = "arroz, feijão, frango grelhado, ovo, pão francês";
  const texto = ["café", "almoço", "lanche", "jantar", "ceia"].map((m) => `${m}: ${comidas}`).join("; ");
  const p = await tool(env, a.token, "ciclo_comida_registrar", { dias: Array.from({ length: 7 }, (_, k) => ({ data: dia(-k - 1), texto })), simular: true });
  assert.equal(p.previa, true, JSON.stringify(p).slice(0, 200));
  const r1 = await mcp(env, a.token, "ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(r1.status, 200); assert.ok(!r1.data.result.isError, r1.data.result.content[0].text);
  const t1 = r1.data.result.content[0].text as string;
  assert.ok(Buffer.byteLength(t1) <= MCP_ORCAMENTO_BYTES, `${Buffer.byteLength(t1)} bytes`);
  const ok = JSON.parse(t1);
  assert.equal(ok.gravado, true); assert.equal(ok.gravadoIgualAPrevia, true);
  assert.match(ok.itensResumidos, /lista completa no app/);
  const refs = ok.dias.flatMap((d: any) => d.refeicoes);
  assert.equal(refs.length, 35);
  assert.ok(refs.every((r: any) => r.kcal > 0 && (Array.isArray(r.itens) ? r.itens.length === 5 : r.nItens === 5)), "toda refeição com totais; itens ou a contagem");
  assert.equal(linhasDoLote(env, ok.lote).length, 35);
  const guardado = env.DB.raw.prepare("SELECT result FROM mcp_previa WHERE result IS NOT NULL").get().result as string;
  assert.doesNotThrow(() => JSON.parse(guardado), "o guardado é JSON válido");
  const r2 = await mcp(env, a.token, "ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(r2.status, 200); assert.ok(!r2.data.result.isError, r2.data.result.content[0].text);
  const de2 = JSON.parse(r2.data.result.content[0].text);
  assert.equal(de2.jaConfirmado, true); assert.equal(de2.lote, ok.lote);
  assert.equal(linhasDoLote(env, ok.lote).length, 35, "repetir não duplica");
  // prévia antiga com o resultado cortado no meio (antes da #498): o confirmar repetido não quebra
  env.DB.raw.prepare("UPDATE mcp_previa SET result = ?1").run(guardado.slice(0, 200));
  const r3 = await mcp(env, a.token, "ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(r3.status, 200); assert.ok(!r3.data.result.isError);
  const de3 = JSON.parse(r3.data.result.content[0].text);
  assert.equal(de3.jaConfirmado, true); assert.match(de3.aviso, /confira/);
});

test("resultado grande demais para guardar: JSON válido com os campos simples e o aviso, nunca cortado no meio", () => {
  const grande = { gravado: true, lote: "lt_x", mensagem: "Subi", dias: Array.from({ length: 400 }, (_, k) => ({ data: "2026-11-16", n: k, texto: "x".repeat(100) })) };
  const g = resultadoParaGuardar(grande);
  assert.ok(g.length <= RESULTADO_MAX);
  assert.deepEqual(JSON.parse(g), { gravado: true, lote: "lt_x", mensagem: "Subi", resumido: true, aviso: JSON.parse(g).aviso });
  assert.equal(resultadoParaGuardar({ a: 1 }), '{"a":1}');
});
