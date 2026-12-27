// Versão nova do app (service worker que assume) não recarrega em cima de quem está escrevendo nem no meio do treino: avisa quem escreve
// e recarrega sozinha na próxima volta ao app em que for seguro. Dados fictícios.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registrarSw } from "../src/lib/atualizar/sw.ts";

type F = () => void;
let toque: (e: { target: object }) => void, assume: F, voltas: F[] = [], recargas: number, avisos: number, treino: boolean;
const doc: any = { hidden: false, activeElement: null, campos: [] as object[], querySelectorAll: () => doc.campos, addEventListener: (t: string, f: F) => { if (t === "visibilitychange") voltas.push(f); if (t === "click") toque = f as typeof toque; } };
const volta = () => voltas.forEach((f) => f());
function abrir(tinhaVersao = true) {
  const sw = { controller: tinhaVersao ? {} : null, addEventListener: (_t: string, f: F) => { assume = f; }, register: async () => ({ update: async () => {} }) };
  Object.defineProperty(globalThis, "navigator", { value: { serviceWorker: sw }, configurable: true });
  Object.assign(globalThis, { document: doc, location: { reload: () => { recargas++; } } });
  registrarSw(() => treino, () => { avisos++; });
}
const textarea = (value: string) => ({ localName: "textarea", value, defaultValue: "" });
beforeEach(() => { voltas = []; doc.hidden = false; recargas = avisos = 0; treino = false; doc.activeElement = null; doc.campos = []; });

test("sem nada em andamento, recarrega uma vez só", () => {
  abrir(); assume(); assume(); volta();
  assert.deepEqual([recargas, avisos], [1, 0]);
});
test("primeira instalação não recarrega", () => {
  abrir(false); assume(); volta();
  assert.deepEqual([recargas, avisos], [0, 0]);
});
test("com o app em segundo plano e nada em andamento, recarrega na hora", () => {
  abrir(); doc.hidden = true; assume();
  assert.equal(recargas, 1);
});
test("com texto digitado: não recarrega, avisa uma vez, e atualiza na volta quando o campo ficou livre", () => {
  abrir(); doc.campos = [textarea("dor no ombro desde ontem")];
  assume(); volta();
  assert.deepEqual([recargas, avisos], [0, 1]);
  doc.campos = []; volta();
  assert.deepEqual([recargas, avisos], [1, 1]);
});
test("com o campo em foco, ainda vazio, também espera", () => {
  abrir(); doc.activeElement = textarea(""); assume();
  assert.deepEqual([recargas, avisos], [0, 1]);
});
test("no meio do treino: silêncio, e atualiza na volta depois que ele termina", () => {
  abrir(); treino = true; assume(); volta();
  assert.deepEqual([recargas, avisos], [0, 0]);
  treino = false; doc.hidden = true; volta();
  assert.equal(recargas, 0, "escondido não recarrega");
  doc.hidden = false; volta();
  assert.equal(recargas, 1);
});
test("escolhendo foto ou arquivo: a volta da câmera não recarrega antes de o arquivo chegar", () => {
  abrir(); treino = true; assume(); treino = false;
  toque({ target: { type: "file" } }); volta();
  assert.equal(recargas, 0);
  toque({ target: { type: "button" } }); volta();
  assert.equal(recargas, 1);
});
