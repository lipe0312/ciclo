// #400 Níveis gráficos Alto e Econômico: detecção em 4 passos (D-01 §3.4h) e escolha manual que vence a automática.
import test from "node:test";
import assert from "node:assert/strict";
import {
  FPS_MINIMO, JANELA_FPS_MS, fpsDosQuadros, nivelDoAparelho, nivelFinal, ondaPermitida, plataformaDoUA, razaoDoAutomatico,
} from "../src/graficos.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const MAC = IPAD_DESKTOP;

test("limites da decisão: 28 fps e janela de 2 s (28 e não 30: o modo de pouca energia do iPhone limita a 30)", () => {
  assert.equal(FPS_MINIMO, 28);
  assert.equal(JANELA_FPS_MS, 2000);
});

test("plataforma pelo user agent: Android, iPhone, iPad (inclusive o que se apresenta como Mac) e o resto", () => {
  assert.equal(plataformaDoUA(ANDROID, 5), "android");
  assert.equal(plataformaDoUA(IPHONE, 5), "iphone");
  assert.equal(plataformaDoUA(IPAD_DESKTOP, 5), "ipad"); // iPadOS pede o site de computador: Mac com toque
  assert.equal(plataformaDoUA(MAC, 0), "outro");
  assert.equal(plataformaDoUA("", 0), "outro");
});

test("passo 1: Android vira Econômico, mesmo com muitos núcleos e memória", () => {
  assert.equal(nivelDoAparelho({ plataforma: "android", nucleos: 8, memoria: 8 }), "eco");
});

test("passo 2: até 2 núcleos ou até 2 GB de memória viram Econômico; 3 ou mais e 4 GB ficam em Alto", () => {
  assert.equal(nivelDoAparelho({ plataforma: "iphone", nucleos: 2, memoria: 8 }), "eco");
  assert.equal(nivelDoAparelho({ plataforma: "outro", nucleos: 1, memoria: undefined }), "eco");
  assert.equal(nivelDoAparelho({ plataforma: "outro", nucleos: 8, memoria: 2 }), "eco");
  assert.equal(nivelDoAparelho({ plataforma: "outro", nucleos: 8, memoria: 0.5 }), "eco");
  assert.equal(nivelDoAparelho({ plataforma: "outro", nucleos: 3, memoria: 4 }), "alto");
});

test("passo 3: iPhone, iPad e o resto ficam em Alto; sinal que o navegador não dá (Safari não tem deviceMemory) não rebaixa", () => {
  assert.equal(nivelDoAparelho({ plataforma: "iphone", nucleos: 6, memoria: undefined }), "alto");
  assert.equal(nivelDoAparelho({ plataforma: "ipad", nucleos: 8, memoria: undefined }), "alto");
  assert.equal(nivelDoAparelho({ plataforma: "outro", nucleos: undefined, memoria: undefined }), "alto");
  assert.equal(nivelDoAparelho({ plataforma: "outro", nucleos: 0, memoria: undefined }), "alto"); // 0 = valor inválido, não é "poucos núcleos"
});

test("passo 4: teste de fps no automático: abaixo de 28 cai para Econômico; 28 ou mais mantém", () => {
  assert.equal(nivelFinal({ escolha: "auto", aparelho: "alto", fps: 27.9 }), "eco");
  assert.equal(nivelFinal({ escolha: "auto", aparelho: "alto", fps: 28 }), "alto");
  assert.equal(nivelFinal({ escolha: "auto", aparelho: "alto", fps: 30 }), "alto"); // pouca energia do iPhone: 30 não dispara
  assert.equal(nivelFinal({ escolha: "auto", aparelho: "alto", fps: undefined }), "alto"); // teste ainda não rodou
  assert.equal(nivelFinal({ escolha: "auto", aparelho: "eco", fps: 60 }), "eco"); // o fps nunca sobe de Econômico
});

test("a escolha manual vence sempre: a detecção e o fps não mexem", () => {
  assert.equal(nivelFinal({ escolha: "alto", aparelho: "eco", fps: 10 }), "alto");
  assert.equal(nivelFinal({ escolha: "eco", aparelho: "alto", fps: 60 }), "eco");
  assert.equal(nivelFinal({ escolha: "alto", aparelho: "alto", fps: undefined }), "alto");
});

test("fps dos quadros do requestAnimationFrame: média na janela; menos de 2 quadros não mede", () => {
  const a60 = Array.from({ length: 121 }, (_, i) => i * (1000 / 60)); // 2 s a 60 quadros por segundo
  assert.equal(Math.round(fpsDosQuadros(a60)!), 60);
  const a30 = Array.from({ length: 61 }, (_, i) => i * (1000 / 30));
  assert.equal(Math.round(fpsDosQuadros(a30)!), 30);
  assert.equal(fpsDosQuadros([5]), undefined);
  assert.equal(fpsDosQuadros([]), undefined);
  assert.equal(fpsDosQuadros([10, 10]), undefined); // sem tempo decorrido
});

test("razão do automático escrita (D-01 §3.4h): 'Automático: Alto (iPhone)' e as outras", () => {
  const base = { escolha: "auto" as const, plataforma: "iphone" as const, nucleos: 6 as number | undefined, memoria: undefined as number | undefined, fps: undefined as number | undefined };
  assert.equal(razaoDoAutomatico(base), "Automático: Alto (iPhone)");
  assert.equal(razaoDoAutomatico({ ...base, plataforma: "ipad" }), "Automático: Alto (iPad)");
  assert.equal(razaoDoAutomatico({ ...base, plataforma: "outro" }), "Automático: Alto");
  assert.equal(razaoDoAutomatico({ ...base, plataforma: "android" }), "Automático: Econômico (Android)");
  assert.equal(razaoDoAutomatico({ ...base, plataforma: "outro", nucleos: 2 }), "Automático: Econômico (aparelho com pouca memória ou poucos núcleos)");
  assert.equal(razaoDoAutomatico({ ...base, memoria: 2 }), "Automático: Econômico (aparelho com pouca memória ou poucos núcleos)");
  assert.equal(razaoDoAutomatico({ ...base, fps: 24 }), "Automático: Econômico (a animação rodou abaixo de 28 quadros por segundo)");
});

test("razão na escolha manual: diz que foi a pessoa e o que o automático faria", () => {
  const base = { plataforma: "iphone" as const, nucleos: 6 as number | undefined, memoria: undefined as number | undefined, fps: undefined as number | undefined };
  assert.equal(razaoDoAutomatico({ ...base, escolha: "eco" }), "Você escolheu Econômico. O automático seria Alto (iPhone).");
  assert.equal(razaoDoAutomatico({ ...base, escolha: "alto", plataforma: "android" }), "Você escolheu Alto. O automático seria Econômico (Android).");
});

// Só a regra do core: a Onda (WebGL2, onda.js) ainda não existe no app (#401). Esta função é o que a #401 vai consultar antes de baixar o onda.js; a integração
// (carregar ou não o arquivo) é critério da #401, não afirmada aqui.
test("regra da Onda (só o core, sem integração): permitida apenas no Alto e sem 'reduzir movimento'", () => {
  assert.equal(ondaPermitida("alto", false), true);
  assert.equal(ondaPermitida("alto", true), false, "reduzir movimento desliga a Onda");
  assert.equal(ondaPermitida("eco", false), false, "no Econômico a regra nega");
  assert.equal(ondaPermitida("eco", true), false);
});
