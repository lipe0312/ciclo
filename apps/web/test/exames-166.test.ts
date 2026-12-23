// #166 Prévia do exame (Preact + DOM mínimo, renderizado de verdade): o filtro de dado pessoal roda no aparelho, a tela
// mostra quantos e quais saíram, o texto filtrado com os marcadores destacados (como texto, sem HTML), Cancelar não envia
// e Enviar manda só o texto filtrado. Também: o aviso de `pii` que o servidor devolve vira toast. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#diario");
const chamadas: { method: string; path: string; body: any }[] = [];
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  chamadas.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
  return Response.json(path.startsWith("/api/diario") ? { checkins: [], checkouts: [], exams: [], reminder: null } : { id: "e1", piiRemovidos: 0 });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-166-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { Exames, FormExame } from "./src/screens/diario/exames.tsx";
        export { api, setHttpErrorHandler } from "./src/lib/api/index.ts";
        export { Faixa, hideFaixa } from "./src/lib/faixa/index.tsx";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet", "./pdf.ts"], // pdf.js só carrega num toque (import dinâmico), fora do teste,
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

function cpfDe(base9: string): string {
  const d = base9.split("").map(Number);
  const dv = (arr: number[]) => { const p0 = arr.length + 1; const s = arr.reduce((a, x, i) => a + x * (p0 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(d), d2 = dv([...d, d1]);
  return base9 + d1 + d2;
}
const CPF = cpfDe("390533447");
const LAUDO = `Paciente: Fulano de Tal  Hemoglobina 13,5 g/dL\nCPF ${CPF} Tel: (71) 99999-0001\n<b>Glicose</b> 92 mg/dL`;
const tick = () => new Promise((ok) => setTimeout(ok, 5));
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e).includes(t));
function digitar(el: No, v: string) { el.value = v; el.dispatch("input"); }

test("prévia: filtra no aparelho, mostra o que saiu, Cancelar não envia, Enviar manda só o texto filtrado", async () => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.FormExame, { inicial: "" }), r);
  const area = r.todos().find((e) => e.localName === "textarea")!;
  const nome = r.todos().find((e) => e.localName === "input" && e.getAttribute("id") === "exLabel")!;
  digitar(area, LAUDO); digitar(nome, "Sangue fulano@exemplo.com"); await tick();
  botao(r, "Conferir antes de enviar")!.click(); await tick();

  const t = texto(r);
  assert.match(t, /Removemos 4 dados pessoais do seu exame \(CPF, telefone, e-mail, nome\)\. Confira\./);
  assert.match(t, /O filtro automático pode deixar passar algo\. Não envie documento de identidade\./);
  assert.ok(!t.includes(CPF) && !t.includes("Fulano") && !t.includes("99999-0001") && !t.includes("fulano@"), t);
  assert.ok(t.includes("Hemoglobina 13,5 g/dL") && t.includes("92 mg/dL"));
  const marcas = r.todos().filter((e) => e.localName === "mark").map(texto);
  // #231 só a linha de resultado vai: a do CPF/telefone fica de fora inteira (a contagem de cima segue valendo)
  assert.deepEqual(marcas, ["[dado pessoal removido]"]);
  assert.match(t, /1 linha ficou de fora/);
  assert.ok(!r.todos().some((e) => e.localName === "b"), "texto do laudo nunca vira HTML");
  assert.ok(t.includes("<b>Glicose</b>"), "aparece como texto");
  assert.ok(!botao(r, "sem filtro"), "não existe enviar sem filtro");

  botao(r, "Cancelar")!.click(); await tick();
  assert.equal(chamadas.filter((c) => c.method === "POST").length, 0, "Cancelar não envia");
  assert.match(texto(r), /Nada foi enviado/);
  assert.equal(r.todos().find((e) => e.localName === "textarea")!.value, LAUDO, "volta para editar");

  botao(r, "Conferir antes de enviar")!.click(); await tick();
  botao(r, "Enviar")!.click(); await tick(); await tick();
  const post = chamadas.filter((c) => c.method === "POST");
  assert.equal(post.length, 1); assert.equal(post[0].path, "/api/exames");
  assert.equal(post[0].body.label, "Sangue [e-mail removido]");
  assert.ok(!JSON.stringify(post[0].body).includes(CPF) && !JSON.stringify(post[0].body).includes("Fulano"));
  assert.equal(post[0].body.text, "Paciente: [dado pessoal removido]  Hemoglobina 13,5 g/dL\n<b>Glicose</b> 92 mg/dL");
});

test("sem dado pessoal: a prévia diz que não encontrou nada e pede para conferir", async () => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.FormExame, { inicial: "" }), r);
  digitar(r.todos().find((e) => e.localName === "textarea")!, "Vitamina D 32,4 ng/mL (ref. 30 a 100)"); await tick();
  botao(r, "Conferir antes de enviar")!.click(); await tick();
  assert.match(texto(r), /Não encontramos dado pessoal\. Confira antes de enviar\./);
  assert.equal(r.todos().filter((e) => e.localName === "mark").length, 0);
});

test("resposta do servidor com `pii` vira aviso curto (toast), sem o valor", async () => {
  const avisos: string[] = [];
  M.setHttpErrorHandler((m: string) => avisos.push(m));
  (globalThis as any).fetch = async () => Response.json({ ok: true, pii: { total: 1, tipos: ["telefone"] } });
  await M.api("PUT", "/api/checkin/2026-11-10", { note: "x" });
  (globalThis as any).fetch = async () => Response.json({ ok: true });
  await M.api("PUT", "/api/checkin/2026-11-10", { note: "y" });
  assert.deepEqual(avisos, ["Removemos 1 dado pessoal: telefone"]);
});

test("#231 prévia: diz quantas linhas ficaram de fora; nome depois de Dr/paciente bloqueia o Enviar; sem resultado não envia", async () => {
  (globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
    chamadas.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    return Response.json(path.startsWith("/api/diario") ? { checkins: [], checkouts: [], exams: [], reminder: null } : { id: "e2", piiRemovidos: 0 });
  };
  const antes = chamadas.filter((c) => c.method === "POST").length;
  const abrir = async (laudo: string) => {
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.FormExame, { inicial: "" }), r);
    digitar(r.todos().find((e) => e.localName === "textarea")!, laudo); await tick();
    botao(r, "Conferir antes de enviar")!.click(); await tick();
    return r;
  };
  const r1 = await abrir("Laboratório Modelo\nObservação: jejum de 8 horas\nJosé Carlos Pereira Glicose 92 mg/dL 70 a 99\nData da coleta: 20/11/2026");
  const t1 = texto(r1);
  assert.match(t1, /2 linhas ficaram de fora/); assert.ok(!t1.includes("José") && !t1.includes("Pereira") && !t1.includes("Laboratório Modelo"), t1);
  assert.ok(t1.includes("Glicose 92 mg/dL 70 a 99") && t1.includes("Data da coleta: 20/11/2026"));
  assert.equal(botao(r1, "Enviar")!.getAttribute("disabled"), null);

  const r2 = await abrir("Glicose 92 mg/dL paciente Odete");
  assert.match(texto(r2), /Sobrou o que parece o nome de uma pessoa \(após Dr\., .*“Nome:”.*\)\. Cancele, tire o nome/); // #355 cita os formatos
  assert.equal((texto(r2).match(/nome de uma pessoa/g) ?? []).length, 1, "#313 um aviso só, não dois repetidos");
  assert.notEqual(botao(r2, "Enviar")!.getAttribute("disabled"), null, "suspeito não envia");
  assert.ok(!/Não encontramos dado pessoal/.test(texto(r2)), "suspeito: sem o título contraditório");
  assert.equal(botao(r2, "Enviar")!.getAttribute("aria-describedby"), "exBloqueio");
  assert.ok(r2.todos().some((e) => e.getAttribute("id") === "exBloqueio" && /nome de uma pessoa/.test(texto(e))));
  const r3 = await abrir("Laboratório Modelo\nObservação: jejum");
  assert.match(texto(r3), /Não achamos linhas de resultado/);
  assert.notEqual(botao(r3, "Enviar")!.getAttribute("disabled"), null);
  // só a data da coleta (sem resultado): a data aparece, mas o Enviar fica bloqueado e explica por quê
  const r4 = await abrir("Paciente\nColeta em jejum\nData da coleta: 12/10/2026");
  assert.match(texto(r4), /Data da coleta: 12\/10\/2026/); assert.match(texto(r4), /Não achamos linhas de resultado/);
  assert.notEqual(botao(r4, "Enviar")!.getAttribute("disabled"), null, "data sozinha não libera o Enviar");
  assert.equal(botao(r4, "Enviar")!.getAttribute("aria-describedby"), "exBloqueio");
  assert.equal(chamadas.filter((c) => c.method === "POST").length, antes, "nada enviado");
});

test("#239 prévia suspeita com algo removido: o título conta o que saiu e avisa do nome, nunca \"não encontramos\"", async () => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.FormExame, { inicial: "" }), r);
  digitar(r.todos().find((e) => e.localName === "textarea")!, "CPF 529.982.247-25\nGlicose 92 mg/dL Sr. joão"); await tick();
  botao(r, "Conferir antes de enviar")!.click(); await tick();
  const t = texto(r);
  assert.match(t, /Removemos 1 dado pessoal do seu exame \(CPF\), mas sobrou o que parece o nome de uma pessoa \(.*“Nome:”.*\)\./);
  assert.equal((t.match(/nome de uma pessoa/g) ?? []).length, 1, "#313 um aviso só");
  assert.ok(!/Não encontramos dado pessoal/.test(t), t);
  assert.notEqual(botao(r, "Enviar")!.getAttribute("disabled"), null, "suspeito não envia");
});

test("#313 prévia: CPF sozinho explica o bloqueio sem \"Confira\"; nome numa linha descartada ainda avisa", async () => {
  const abrir = async (laudo: string) => {
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.FormExame, { inicial: "" }), r);
    digitar(r.todos().find((e) => e.localName === "textarea")!, laudo); await tick();
    botao(r, "Conferir antes de enviar")!.click(); await tick();
    return r;
  };
  const r1 = await abrir("CPF 529.982.247-25");
  const t1 = texto(r1);
  assert.match(t1, /Removemos 1 dado pessoal do seu exame \(CPF\), mas não achamos linhas de resultado/);
  assert.ok(!/Confira\./.test(t1), t1);
  assert.equal((t1.match(/Não achamos linhas|não achamos linhas/g) ?? []).length, 1, "um aviso só");
  assert.notEqual(botao(r1, "Enviar")!.getAttribute("disabled"), null);
  assert.match(t1, /Ainda não dá para enviar/); assert.ok(!/Confira antes de enviar/.test(t1), "bloqueado: o título não manda conferir");
  assert.ok(!/Vão só as linhas/.test(t1) && !/Nome:/.test(t1), "sem resultado: some o que não se aplica");
  const r2 = await abrir("CPF 529.982.247-25 Sr. joão");
  assert.match(texto(r2), /nome de uma pessoa numa linha que ficou de fora; ela não vai/);
  const r3 = await abrir("Glicose 92 mg/dL 70 a 99\nobs: falar com Sr. joão");
  assert.match(texto(r3), /linha que ficou de fora; ela não vai\. Confira antes de enviar\./);
  assert.equal(botao(r3, "Enviar")!.getAttribute("disabled"), null, "o nome não vai: o envio continua liberado");
  assert.match(texto(r3), /Confira antes de enviar/); assert.match(texto(r3), /Vão só as linhas/);
});

test("#355 a 422 do servidor diz onde procurar o nome (com o rótulo Nome: do laudo) e volta para o texto", async () => {
  const antes = (globalThis as any).fetch;
  (globalThis as any).fetch = async (path: string, init: RequestInit = {}) => (init.method === "POST" && String(path).startsWith("/api/exames")
    ? Response.json({ error: "x", code: "dado_pessoal" }, { status: 422 })
    : Response.json(String(path).startsWith("/api/diario") ? { checkins: [], checkouts: [], exams: [], reminder: null } : {}));
  try {
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.FormExame, { inicial: "" }), r);
    digitar(r.todos().find((e) => e.localName === "textarea")!, "Glicose 92 mg/dL 70 a 99"); await tick();
    botao(r, "Conferir antes de enviar")!.click(); await tick();
    botao(r, "Enviar")!.click(); await tick(); await tick();
    const t = texto(r);
    assert.match(t, /Parece haver o nome de uma pessoa no texto \(após Dr\., Sra\., senhora, Dona, prof\., paciente ou “Nome:”, ou um sobrenome solto\)\. Tire o nome e confira de novo\./);
    assert.ok(botao(r, "Conferir antes de enviar"), "voltou para o texto");
  } finally { (globalThis as any).fetch = antes; }
});

test("#619 sem sessão, aceite pendente ou conta parada: o laudo não fica no aparelho e o aviso diz o que fazer", async () => {
  for (const [status, code] of [[401, "entrar"], [403, "aceite"], [423, "conta_em_carencia"]] as const) {
    M.hideFaixa("exame");
    (globalThis as any).fetch = async () => Response.json({ error: "x", code }, { status });
    const r = document.createElement("div") as unknown as No, topo = document.createElement("div") as unknown as No;
    M.render(M.h(M.Faixa, {}), topo);
    M.render(M.h(M.FormExame, { inicial: "" }), r);
    digitar(r.todos().find((e) => e.localName === "textarea")!, "Vitamina D 32,4 ng/mL (ref. 30 a 100)"); await tick();
    botao(r, "Conferir antes de enviar")!.click(); await tick();
    botao(r, "Enviar")!.click(); await tick(); await tick(); await tick();
    M.render(null, topo); M.render(M.h(M.Faixa, {}), topo);
    assert.match(texto(topo), /O exame não foi enviado.*[Cc]ole o texto ou escolha o PDF de novo depois/, code);
    assert.ok(!Object.values({ ...(globalThis as any).localStorage }).join("").includes("Vitamina"));
    for (const k of ["ciclo:v1:queue"]) assert.doesNotMatch((globalThis as any).localStorage.getItem(k) ?? "", /Vitamina/);
    M.render(null, topo); M.render(null, r);
  }
});
