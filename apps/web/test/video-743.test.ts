// #743 Compressão de vídeo com o app fora da tela: escondido não toca nem conta o limite, e a nossa pausa não derruba o envio.
// Vídeo, canvas e codificador de mentira.
import { test } from "node:test";
import assert from "node:assert/strict";
import { assentar } from "./ate.ts";

const g = globalThis as any;
g.window = g;
// os limites longos do módulo (8 s e o total) não seguram o processo do teste; o total é contado
const st = g.setTimeout, limites: unknown[] = [];
g.setTimeout = (f: () => void, ms: number) => { const t = st(f, ms); if (ms === 30_000) limites.push(t); if (ms >= 8000) t.unref?.(); return t; };
const { comprimirVideo } = await import("../src/lib/video/index.ts"); // o módulo lê `window` ao carregar
const ouvintes = new Set<() => void>();
let v: any, tocadas = 0, pendente: ((e: Error) => void) | null = null, segurarPlay = false;
const novoVideo = () => {
  const ev: Record<string, (() => void)[]> = {};
  return (v = {
    duration: 10, ended: false, quadro: null as null | ((a: number, m: { mediaTime: number }) => void),
    setAttribute() {}, remove() {},
    addEventListener(t: string, f: () => void) { (ev[t] ??= []).push(f); if (t === "loadeddata") v.carregar = f; },
    dispatchEvent(e: { type: string }) { (ev[e.type] ?? []).forEach((f) => f()); },
    requestVideoFrameCallback(f: any) { v.quadro = f; },
    play() { tocadas++; return segurarPlay ? new Promise((_, rej) => { pendente = rej; }) : Promise.resolve(); },
    pause() { pendente?.(Object.assign(new Error("interrompido"), { name: "AbortError" })); pendente = null; },
    async terminar() { await v.quadro(0, { mediaTime: 0.1 }); v.ended = true; v.dispatchEvent({ type: "ended" }); },
  });
};
g.document = {
  hidden: false, body: { appendChild() {} },
  createElement: (t: string) => (t === "video" ? novoVideo() : { getContext: () => ({ drawImage() {} }) }),
  addEventListener: (_t: string, f: () => void) => ouvintes.add(f), removeEventListener: (_t: string, f: () => void) => ouvintes.delete(f),
};
g.VideoFrame = class { close() {} };
g.VideoEncoder = class {
  static isConfigSupported = async () => ({ supported: true });
  o: any; encodeQueueSize = 0;
  constructor(o: any) { this.o = o; }
  configure() {}
  encode() { this.o.output({ byteLength: 4, copyTo() {}, timestamp: 0, type: "key" }, { decoderConfig: { description: new Uint8Array([1, 0x64, 0, 0x1f, 0xff, 0xe0, 0]).buffer } }); }
  async flush() {}
  close() {}
};
const esconder = async (h: boolean) => { g.document.hidden = h; [...ouvintes].forEach((f) => f()); await assentar(10); };
const plano = { width: 1280, height: 720, videoBps: 1_000_000, fps: 30 };

test("bloqueado durante o carregamento: não toca nem conta o limite até voltar", async () => {
  limites.length = 0;
  tocadas = 0;
  const p = comprimirVideo(new Blob(["x"]), plano, () => {});
  await assentar(10);
  await esconder(true);
  v.carregar(); await assentar(10);
  assert.deepEqual([tocadas, limites.length], [0, 0]);
  await esconder(false);
  assert.deepEqual([tocadas, limites.length], [1, 1]);
  await v.terminar();
  assert.equal((await p).type, "video/mp4");
  assert.equal(ouvintes.size, 0);
});

test("esconder com o play() ainda pendente não derruba a compressão", async () => {
  tocadas = 0; segurarPlay = true;
  const p = comprimirVideo(new Blob(["x"]), plano, () => {});
  let erro: unknown; p.catch((e) => { erro = e; });
  await assentar(10); v.carregar(); await assentar(10);
  await esconder(true); await assentar(10);
  assert.equal(erro, undefined);
  segurarPlay = false; await esconder(false);
  assert.equal(tocadas, 2);
  await v.terminar();
  assert.equal((await p).type, "video/mp4");
});
