// #316 Conta → Perfil (nascimento) e aviso de navegador de app no iPad, com render de verdade (Preact + DOM mínimo). Dados fictícios.
// (1) Data pela metade (value "" com validity.badInput) avisa e NÃO manda nascimento:null (não apaga a data salva).
// (2) A recusa diz o motivo certo: menor de 18 → "Só maiores de 18…"; mais de 110 anos → "Confira a data de nascimento.".
// (3) Nascimento antigo de menor (regra de antes da #204) não trava a correção de outro campo.
// (4) No iPad (UA de Mac com toque) o aviso não fala em iPhone.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { hojeCadastro, nascimentoMaximo } from "../../../packages/core/src/index.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#conta/perfil");
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] }); // a folha do #622
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] }); // a folha do #622
const chamadas: { path: string; method?: string; body: any }[] = [];
(globalThis as any).fetch = async (path: string, init?: { method?: string; body?: string }) => {
  const body = init?.body ? JSON.parse(init.body) : null;
  chamadas.push({ path: String(path), method: init?.method, body });
  return Response.json({ perfil: { nome: "Ana", sobrenome: "Teste", sexo: "f", nascimento: body?.nascimento ?? null, alturaCm: body?.alturaCm ?? null, pesoKg: null } });
};
let UA = "", TOQUES = 0;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { onLine: true, serviceWorker: undefined, get userAgent() { return UA; }, get maxTouchPoints() { return TOQUES; }, clipboard: { writeText: async () => {} } },
});

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-perfil-316-"));
  const out = join(dir, "p.mjs");
  await build({
    stdin: { contents: `export { Perfil } from "./src/screens/conta/perfil.tsx"; export { AvisoApp } from "./src/screens/entrar/aviso-app.tsx"; export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 30));
const montados: No[] = [];
after(() => { for (const r of montados) M.render(null, r); });
const montar = async (tela: unknown, props: object) => { const raiz = document.createElement("div") as unknown as No; montados.push(raiz); M.render(M.h(tela, props), raiz); await new Promise((r) => setTimeout(r, 150)); return raiz; }; // o useEffect([acc]) roda depois do quadro (~100 ms sem rAF)
const ACC = { name: "Ana", sobrenome: "Teste", email: "ana@exemplo.com", role: "user", via: null, sexo: "f", nascimento: "1990-05-10", alturaCm: null, pesoKg: null };
const campo = (raiz: No, id: string) => raiz.todos().find((e) => e.attrs.id === id)! as No & { validity: { badInput: boolean } };
/** O que o navegador faz ao digitar no campo de data: value (vazio se a data está pela metade) e validity.badInput. */
const digitar = async (inp: No & { validity: { badInput: boolean } }, value: string, badInput = false) => {
  inp.value = value; inp.validity = { badInput }; inp.dispatch("input"); await tick();
};
const sair = async (inp: No) => { inp.dispatch("Blur"); await tick(); };
const enviar = async (raiz: No) => { raiz.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick(); await tick(); };
const anosAntes = (n: number) => { const [a, m, d] = hojeCadastro(Date.now()).split("-"); return `${+a - n}-${m}-${d}`; };
const diaDepois = (iso: string) => { const t = new Date(`${iso}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };

test("data pela metade: avisa ao sair do campo e o Salvar não envia nascimento:null", async () => {
  chamadas.length = 0;
  const raiz = await montar(M.Perfil, { acc: ACC, onSalvo: () => {} });
  const nasc = campo(raiz, "pf-nasc");
  await digitar(nasc, "", true); await sair(nasc);
  assert.match(texto(raiz), /Complete a data de nascimento ou apague o campo todo/);
  await enviar(raiz);
  assert.equal(chamadas.filter((c) => c.method === "PATCH").length, 0, "nada vai ao servidor");
  // apagar o campo todo (value "" sem badInput) é tirar o nascimento, e aí vai null
  // #622 antes de apagar, a folha pergunta pelas cópias: aqui, só o cadastro
  const folha = document.createElement("div") as unknown as No;
  let n = 0;
  M.setSheetRerender(() => M.render(M.h(M.Folha, { tick: n++ }), folha));
  await digitar(nasc, "", false); await sair(nasc); await enviar(raiz);
  folha.todos().find((e) => e.localName === "button" && texto(e) === "Apagar só do cadastro")!.click();
  await tick(); await tick();
  assert.deepEqual(chamadas.find((c) => c.method === "PATCH")?.body, { nascimento: null, de: { nascimento: ACC.nascimento } }); // #630 com o valor de onde partiu
});

test("recusa com o motivo certo: menor de 18 e mais de 110 anos", async () => {
  chamadas.length = 0;
  const raiz = await montar(M.Perfil, { acc: ACC, onSalvo: () => {} });
  const nasc = campo(raiz, "pf-nasc");
  assert.equal(nasc.attrs.max, nascimentoMaximo(hojeCadastro(Date.now())));
  await digitar(nasc, diaDepois(nascimentoMaximo(hojeCadastro(Date.now())))); await sair(nasc);
  assert.match(texto(raiz), /Só maiores de 18 anos usam o Ciclo\. Confira a data de nascimento\./, "faz 18 amanhã");
  await digitar(nasc, anosAntes(111)); await sair(nasc);
  assert.doesNotMatch(texto(raiz), /Só maiores/, "111 anos não é recusa de idade mínima");
  assert.match(texto(raiz), /Confira a data de nascimento\./);
  await enviar(raiz);
  assert.doesNotMatch(texto(raiz), /nascimento: idade/, "nada do texto técnico");
  assert.equal(chamadas.filter((c) => c.method === "PATCH").length, 0);
  await digitar(nasc, anosAntes(18)); await sair(nasc);
  assert.equal(campo(raiz, "pf-nasc-e"), undefined, "18 anos hoje vale: some o aviso do campo");
});

test("nascimento antigo de menor não trava a correção de outro campo (#204)", async () => {
  chamadas.length = 0;
  const raiz = await montar(M.Perfil, { acc: { ...ACC, nascimento: anosAntes(16) }, onSalvo: () => {} });
  const alt = campo(raiz, "pf-alt");
  alt.value = "172"; alt.dispatch("input"); await tick();
  await enviar(raiz);
  assert.deepEqual(chamadas.find((c) => c.method === "PATCH")?.body, { alturaCm: 172, de: { alturaCm: null } });
});

test("aviso de app no iPad (UA de Mac com toque): sem falar em iPhone", async () => {
  UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)"; TOQUES = 5;
  const ipad = texto(await montar(M.AvisoApp, { info: { app: true, nome: "webview", so: "ios" }, link: "http://localhost/#convite/X" }));
  assert.doesNotMatch(ipad, /iPhone/);
  assert.match(ipad, /No iPad, toque em/);
  assert.match(ipad, /dentro de um app/);
  UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0"; TOQUES = 5;
  const iphone = texto(await montar(M.AvisoApp, { info: { app: true, nome: "instagram", so: "ios" }, link: "http://localhost/#convite/X" }));
  assert.match(iphone, /dentro do Instagram/);
  assert.match(iphone, /No iPhone, toque em/);
});

test("#565 + #622: nascimento de menor pede a confirmação da idade antes de qualquer \"Era um erro?\", sem enviar nada", async () => {
  chamadas.length = 0;
  const folha = document.createElement("div") as unknown as No; let n = 0;
  M.setSheetRerender(() => M.render(M.h(M.Folha, { tick: n++ }), folha)); montados.push(folha);
  const raiz = await montar(M.Perfil, { acc: { ...ACC, pesoKg: 70 }, onSalvo: () => {} });
  const nasc = campo(raiz, "pf-nasc"), pesoKg = campo(raiz, "pf-peso");
  await digitar(nasc, anosAntes(16)); await sair(nasc);
  pesoKg.value = "68"; pesoKg.dispatch("input"); await tick(); // peso que já existia mudou: sem a idade, perguntaria
  await enviar(raiz); await enviar(raiz);
  assert.match(texto(raiz), /Sim, tenho 16/);
  assert.equal(texto(folha), "", "a folha da correção não abre por cima");
  assert.equal(chamadas.filter((c) => c.method === "PATCH").length, 0);
});
