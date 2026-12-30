// #569 Chaves de API na tela: apagar passa pelo comFaceId (403 reauth → Face ID → DELETE de novo), como cadastrar e trocar;
// e o campo da chave é password, é limpo logo depois de lido e a chave nunca fica no estado nem em atributo.
// Renderizado de verdade (Preact + DOM mínimo). Dados fictícios (a "chave" abaixo não é de nenhum provedor).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { avisoDoEnvio } from "@ciclo/core/envio-terceiros";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#conta/chaves");
(globalThis as { window?: unknown }).window ??= globalThis;
const chamadas: string[] = [];
const corpos: string[] = [];
let resposta: ((path: string, init?: RequestInit) => Response | undefined) | null = null;
(globalThis as any).fetch = async (path: string, init?: RequestInit) => {
  chamadas.push(`${init?.method ?? "GET"} ${path}`); if (init?.body) corpos.push(String(init.body));
  return resposta?.(path, init) ?? Response.json({ ok: true });
};
const FICT = "sk-ficticia-0000000000000000000000";

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-569-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Item, NovaChave, tirarChave } from "./src/screens/conta/chaves.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 300 && !ok(); i++) await tick(); }
const chave = { id: "k1", provedor: "openai", nomeProvedor: "OpenAI", apelido: "Pessoal", mascara: "••••abcd", impressao: "a1b2c3", modelos: [{ id: "m1", familia: "gpt" }], modelo: "m1", esforco: "medio",
  tetoDia: 1, tetoMes: 10, gastoDia: 0, gastoMes: 0, criadoEm: 1, usadoEm: null, ativo: true, pendente: null, pausada: null, alerta: null, historico: [] };

test("Apagar a chave: 2 toques, o servidor pede Face ID (403 reauth), o app abre o Face ID e repete o DELETE", async () => {
  chamadas.length = 0; let deletes = 0, mudou = 0;
  resposta = (path, init) => {
    if (init?.method === "DELETE" && path === "/api/account/chaves/k1") {
      deletes++; return deletes === 1 ? Response.json({ error: "confirme com o Face ID para continuar", code: "reauth" }, { status: 403 }) : Response.json({ ok: true });
    }
    if (path === "/auth/reauth/options") return Response.json({ challengeId: "c1", options: { challenge: "AAAA", allowCredentials: [] } });
    return undefined;
  };
  const buf = new Uint8Array([1]).buffer;
  Object.defineProperty(globalThis.navigator, "credentials", { configurable: true, value: { get: async () => ({ id: "cred", type: "public-key", response: { clientDataJSON: buf, authenticatorData: buf, signature: buf, userHandle: null } }) } });
  try {
    const r = document.createElement("div") as unknown as No;
    const act = (_id: string, f: () => Promise<void>) => { void f().catch(() => {}); };
    M.render(M.h(M.Item, { k: chave, busy: "", act, onMudou: async () => { mudou++; } }), r);
    const btn = () => r.todos().find((e) => e.localName === "button" && (e.getAttribute("aria-label") === "Apagar a chave Pessoal" || texto(e).includes("Toque de novo")))!;
    btn().click(); await new Promise((ok) => setTimeout(ok, 450));
    assert.ok(!chamadas.some((c) => c.startsWith("DELETE")), "o 1º toque só arma");
    assert.ok(texto(btn()).includes("Toque de novo"));
    btn().click();
    await ate(() => mudou === 1);
    assert.deepEqual(chamadas.filter((c) => /DELETE|reauth/.test(c)),
      ["DELETE /api/account/chaves/k1", "POST /auth/reauth/options", "POST /auth/reauth", "DELETE /api/account/chaves/k1"], "sem comFaceId o 403 pararia na tela");
  } finally { resposta = null; }
});

test("campo da chave: password, limpo depois de lido (tirarChave) e a chave nunca no estado nem no atributo", () => {
  const el = { value: FICT } as unknown as HTMLInputElement;
  assert.equal(M.tirarChave({ current: el }), FICT, "devolve o que foi digitado");
  assert.equal(el.value, "", "e já esvazia o campo");
  assert.equal(M.tirarChave({ current: null }), "", "sem campo, vazio");
  const src = readFileSync(join(WEB, "src/screens/conta/chaves.tsx"), "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, ""); // sem os comentários
  assert.match(src, /class="input mono" type="password"[^>]*autocomplete="off"/, "CampoChave é password sem autocomplete");
  assert.ok(!/\[\w*[Cc]have\w*,\s*set\w*[Cc]have\w*\]\s*=\s*useState/.test(src), "nenhum useState guarda a chave");
  assert.ok(!/value=\{chave\}|setChave\(|localStorage|sessionStorage|indexedDB|location\.(hash|search)/.test(src), "a chave não vai para estado, storage nem URL");
});

test("cadastrar: o campo renderiza como password sem valor controlado e é esvaziado ao enviar; a chave só vai no corpo do POST", async () => {
  chamadas.length = 0; corpos.length = 0;
  resposta = (path, init) => init?.method === "POST" && path === "/api/account/chaves" ? Response.json({ ok: true }, { status: 201 })
    : path === "/api/account/chaves" ? Response.json({ chaves: [], max: 6, cofre: true, provedores: [], padraoServidor: { openai: false } })
    : path === "/api/terceiros" ? Response.json({ ia_propria: { estado: "ok", disponivel: true, emVigor: false, aviso: avisoDoEnvio({ recurso: "ia_propria", operador: "assistente" }) } }) : undefined;
  try {
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.NovaChave, { inicial: "openai" }), r);
    const campo = r.todos().find((e) => e.localName === "input" && e.getAttribute("type") === "password")!;
    assert.ok(campo, "há um campo password");
    assert.equal(campo.getAttribute("autocomplete"), "off");
    assert.equal(campo.getAttribute("name"), null, "sem name: nada vai para a URL");
    assert.equal(campo.getAttribute("value"), null, "sem valor controlado no atributo");
    campo.value = FICT;
    const form = r.todos().find((e) => e.localName === "form")!;
    // #625 só dá para salvar depois que a tela sabe (e mostra) para onde o dado vai
    await ate(() => r.todos().some((e) => (e.getAttribute("class") ?? "").includes("chv-salvar") && texto(e) === "Validar e salvar" && !e.hasAttribute("disabled")));
    assert.match(texto(r), /OpenAI \(Estados Unidos\)/);
    form.dispatch(form.ouvintes.submit ? "submit" : "Submit"); // o DOM mínimo não tem `onsubmit`: o Preact registra como "Submit"
    await ate(() => chamadas.some((c) => c === "POST /api/account/chaves"));
    await ate(() => chamadas.includes("GET /api/account/chaves")); // #625 a releitura da lista usa esta resposta, não a do próximo teste
    assert.equal(campo.value, "", "esvaziado logo depois de lido");
    assert.ok(corpos.some((b) => b.includes(FICT)), "a chave seguiu no corpo do POST");
    assert.ok(!texto(r).includes(FICT) && !r.todos().some((e) => Object.values(e.attrs).some((v) => v.includes(FICT))), "a chave não está em nenhum texto nem atributo da tela");
    assert.ok(!chamadas.some((c) => c.includes(FICT)), "nem na URL");
  } finally { resposta = null; }
});

test("#582 chave pausada oferece Reativar e Desativar; Desativar usa o mesmo PATCH {ativo:false} da chave ativa", async () => {
  const corposPatch = async (k: object) => {
    chamadas.length = 0; corpos.length = 0; let mudou = 0;
    resposta = () => undefined;
    const r = document.createElement("div") as unknown as No;
    const act = (_id: string, f: () => Promise<void>) => { void f().catch(() => {}); };
    M.render(M.h(M.Item, { k, busy: "", act, onMudou: async () => { mudou++; } }), r);
    const bot = (t: string) => r.todos().find((e) => e.localName === "button" && texto(e).trim() === t);
    return { r, bot, mudou: () => mudou };
  };
  try {
    const pausada = await corposPatch({ ...chave, pausada: { em: 1, motivo: "gasto", texto: "gasto alto" } });
    assert.ok(pausada.bot("Reativar"), "pausada mantém Reativar");
    assert.ok(texto(pausada.r).includes("reative com o Face ID"), "aviso da pausa com a chave ativa");
    const desat = await corposPatch({ ...chave, ativo: false, pausada: { em: 1, motivo: "gasto", texto: "gasto alto" } });
    assert.ok(!texto(desat.r).includes("reative com o Face ID"), "desativada: sem o aviso da pausa");
    const des = pausada.bot("Desativar")!;
    assert.ok(des, "pausada oferece Desativar");
    des.click(); await ate(() => pausada.mudou() === 1);
    assert.deepEqual(chamadas.filter((c) => c.startsWith("PATCH")), ["PATCH /api/account/chaves/k1"]);
    assert.deepEqual(corpos.map((b) => JSON.parse(b)), [{ ativo: false }]);
    const ativa = await corposPatch(chave);
    ativa.bot("Desativar")!.click(); await ate(() => ativa.mudou() === 1);
    assert.deepEqual(corpos.map((b) => JSON.parse(b)), [{ ativo: false }], "mesmo corpo da chave ativa");
  } finally { resposta = null; }
});

test("#580 modelo que sai de linha: a folha avisa o que mudou e \"Manter este\" grava o modelo novo", async () => {
  chamadas.length = 0; corpos.length = 0; resposta = null;
  const r = document.createElement("div") as unknown as No;
  const act = (_id: string, f: () => Promise<void>) => { void f().catch(() => {}); };
  const k = { ...chave, modelos: [{ id: "gpt-6-luna", familia: "GPT-6" }], modelo: "gpt-6-luna", modeloSaiu: { id: "gpt-4.1-mini", em: "2027-01-14", trocou: true, confirmado: true, maisCaro: false } };
  M.render(M.h(M.Item, { k, busy: "", act, onMudou: async () => {} }), r);
  assert.match(texto(r), /gpt-4\.1-mini na OpenAI: 14\/01\/2027\. Esta chave já usa o gpt-6-luna/);
  r.todos().find((e) => e.localName === "button" && texto(e).includes("Manter este"))!.click();
  await ate(() => corpos.length > 0);
  assert.deepEqual([chamadas[0], JSON.parse(corpos[0])], ["PATCH /api/account/chaves/k1", { modelo: "gpt-6-luna" }]);
});

test("#580 sem o substituto na lista: o aviso não diz que trocou, não há o que manter, e Atualizar lista usa a chave guardada", async () => {
  chamadas.length = 0; corpos.length = 0;
  resposta = (path) => path.endsWith("/modelos") ? Response.json({ chave: { ...chave, modelo: "gpt-6-luna" } }) : undefined;
  const r = document.createElement("div") as unknown as No;
  let mudou = 0;
  const act = (_id: string, f: () => Promise<void>) => { void f().catch(() => {}); };
  const k = { ...chave, modelos: [{ id: "gpt-4.1-mini", familia: "De saída" }], modelo: "gpt-4.1-mini", modeloSaiu: { id: "gpt-4.1-mini", em: "2027-01-14", trocou: false, confirmado: true, maisCaro: false } };
  M.render(M.h(M.Item, { k, busy: "", act, onMudou: async () => { mudou++; } }), r);
  assert.doesNotMatch(texto(r), /já usa|Manter este/); assert.match(texto(r), /gpt-4\.1-mini não tem ajuste de esforço/);
  r.todos().find((e) => e.localName === "button" && texto(e).includes("Atualizar lista de modelos"))!.click();
  await ate(() => mudou > 0);
  assert.deepEqual(chamadas, ["POST /api/account/chaves/k1/modelos"]); assert.deepEqual(corpos, [], "nenhuma chave sai do navegador");
});
