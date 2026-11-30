// #175 Instalar o app: qual tutorial mostrar por aparelho (pelo User-Agent) e quando o app já está instalado (standalone):
// no app instalado nunca aparece o tutorial nem o cadastro, só o "Bem-vindo de volta".
import { test } from "node:test";
import assert from "node:assert/strict";
import { aparelhoParaInstalar, entradaNoApp, mostrarTutorialInstalar } from "../src/index.ts";

const UA = {
  iphoneSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1",
  iphoneFirefox: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/124.0 Mobile/15E148 Safari/605.1.15",
  iphoneEdge: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/123.0.2420.97 Mobile/15E148 Safari/605.1.15",
  ipadSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  androidChrome: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.99 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:124.0) Gecko/124.0 Firefox/124.0",
  androidEdge: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.99 Mobile Safari/537.36 EdgA/123.0.2420.89",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  macChrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0",
};

test("iPhone: Safari tem o passo a passo do Compartilhar; Chrome e outros mandam pelo menu ou pelo Safari", () => {
  assert.equal(aparelhoParaInstalar(UA.iphoneSafari), "ios-safari");
  assert.equal(aparelhoParaInstalar(UA.iphoneChrome), "ios-outro");
  assert.equal(aparelhoParaInstalar(UA.iphoneFirefox), "ios-outro");
  assert.equal(aparelhoParaInstalar(UA.iphoneEdge), "ios-outro");
});
test("iPad novo se apresenta como Mac: com toque, é iOS; o Mac de verdade continua computador", () => {
  assert.equal(aparelhoParaInstalar(UA.ipadSafari, 5), "ios-safari");
  assert.equal(aparelhoParaInstalar(UA.mac, 0), "computador");
});
test("Android: Chrome tem o botão Instalar app; Samsung Internet e os outros têm texto próprio", () => {
  assert.equal(aparelhoParaInstalar(UA.androidChrome), "android-chrome");
  assert.equal(aparelhoParaInstalar(UA.samsung), "android-samsung");
  assert.equal(aparelhoParaInstalar(UA.androidFirefox), "android-outro");
  assert.equal(aparelhoParaInstalar(UA.androidEdge), "android-outro");
});
test("Mac e Windows: computador, discreto", () => {
  assert.equal(aparelhoParaInstalar(UA.mac), "computador");
  assert.equal(aparelhoParaInstalar(UA.macChrome), "computador");
  assert.equal(aparelhoParaInstalar(UA.windows), "computador");
});
test("User-Agent ausente ou estranho cai em computador (nunca quebra)", () => {
  for (const x of [undefined, null, 42, "", {}]) assert.equal(aparelhoParaInstalar(x), "computador");
});

test("app instalado (standalone): sem sessão vira 'Bem-vindo de volta'; o convite com código continua abrindo o cadastro", () => {
  assert.equal(entradaNoApp({ instalado: true, comConvite: false }), "bem-vindo");
  assert.equal(entradaNoApp({ instalado: false, comConvite: false }), "padrao");
  assert.equal(entradaNoApp({ instalado: true, comConvite: true }), "padrao");
  assert.equal(entradaNoApp({ instalado: false, comConvite: true }), "padrao");
});
test("o tutorial nunca aparece dentro do app instalado", () => {
  assert.equal(mostrarTutorialInstalar(true), false);
  assert.equal(mostrarTutorialInstalar(false), true);
});

import { voltarDe } from "../src/index.ts";
test("Mais → Instalar o app: o voltar leva ao Mais; o Mais continua voltando à Home", () => {
  assert.deepEqual(voltarDe("mais", ["instalar"])?.screen, "mais");
  assert.deepEqual(voltarDe("mais", [])?.screen, "hoje");
});
