// #316 O iPadOS manda UA de Mac ("Macintosh") no lugar de "iPad". O webview do Gmail no iPad só se distingue do Mac pelo toque
// (navigator.maxTouchPoints > 1): Mac sem toque nunca é marcado, mesmo num app sem "Safari/".
import { test } from "node:test";
import assert from "node:assert/strict";
import { ehIpad, navegadorDeApp } from "../src/index.ts";

const MAC_WEBVIEW = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36";
const IPAD_INSTAGRAM = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Instagram 307.0.0.34.111";

test("iPad com UA de Mac: webview (Gmail) sem Safari/ e com toque é marcado como iOS", () => {
  assert.deepEqual(navegadorDeApp(MAC_WEBVIEW, false, 5), { app: true, nome: "webview", so: "ios" });
  assert.deepEqual(navegadorDeApp(IPAD_INSTAGRAM, false, 5), { app: true, nome: "instagram", so: "ios" }, "app conhecido no iPad ganha a dica do iOS");
});

test("iPad com UA de Mac: Safari e Chrome de verdade não são marcados", () => {
  assert.deepEqual(navegadorDeApp(MAC_SAFARI, false, 5), { app: false });
  assert.deepEqual(navegadorDeApp(MAC_CHROME, false, 5), { app: false });
});

test("Mac sem toque: nunca marcado como webview (sem falso positivo)", () => {
  for (const toques of [undefined, 0, 1]) {
    assert.deepEqual(navegadorDeApp(MAC_WEBVIEW, false, toques), { app: false }, `toques ${toques}`);
    assert.deepEqual(navegadorDeApp(MAC_SAFARI, false, toques), { app: false });
  }
  assert.deepEqual(navegadorDeApp(IPAD_INSTAGRAM, false, 0), { app: true, nome: "instagram", so: null }, "sem toque o sistema segue desconhecido");
});

test("instalado (Tela de Início) vale mais que o toque", () => {
  assert.deepEqual(navegadorDeApp(MAC_WEBVIEW, true, 5), { app: false });
});

test("ehIpad: iPad pelo nome ou Mac com toque; iPhone e Mac sem toque não", () => {
  assert.equal(ehIpad("Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", 0), true);
  assert.equal(ehIpad(MAC_WEBVIEW, 5), true);
  assert.equal(ehIpad(MAC_WEBVIEW, 0), false);
  assert.equal(ehIpad("Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", 5), false);
  assert.equal(ehIpad(undefined, 5), false);
});
