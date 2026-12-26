// #572 Câmera e leitura do código de barras (ADR-0025). A câmera só é pedida quando a folha do leitor abre (o toque em "Ler código de
// barras"); cada quadro é lido no aparelho e nenhuma imagem sai dele. Leitor: `BarcodeDetector` quando existe e lê EAN-13; senão o
// zxing-wasm, baixado só aqui (chunk próprio + .wasm servido pelo app, `locateFile` local, nunca CDN). Sem câmera: fica a digitação.
// O .wasm entra como asset do Vite por glob (não por `import ...?url`): os testes empacotam a tela com esbuild, que não carrega .wasm;
// o glob só é lido aqui, no build do Vite, e a função que o usa nunca roda nos testes. Se o pacote mudar de lugar, o glob volta vazio:
// scripts/orcamento-js.mjs (no `npm run build`) falha sem o .wasm em dist/assets ou sem o chunk do leitor apontando para ele.
const urlDoWasm = () => Object.values(import.meta.glob<string>("../../../../../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm", { query: "?url", import: "default", eager: true }))[0];

/** Lê um quadro do vídeo: o texto do código ou null. */
export type Leitor = (video: HTMLVideoElement) => Promise<string | null>;

interface DetectorNativo { detect(fonte: CanvasImageSource): Promise<{ rawValue: string }[]> }
interface ClasseDetector { new (o: { formats: string[] }): DetectorNativo; getSupportedFormats?: () => Promise<string[]> }

const FORMATOS_NATIVOS = ["ean_13", "ean_8", "upc_a"];
/** Faixa do meio do quadro (onde fica a moldura), no máximo 720 px de largura: menos pixels, leitura mais rápida no iPhone. */
const LARGURA_MAX = 720;

async function nativo(): Promise<Leitor | null> {
  const C = (globalThis as { BarcodeDetector?: ClasseDetector }).BarcodeDetector;
  if (!C) return null;
  try {
    const suportados = (await C.getSupportedFormats?.()) ?? [];
    const formats = FORMATOS_NATIVOS.filter((f) => suportados.includes(f));
    if (!formats.includes("ean_13")) return null;
    const d = new C({ formats });
    return async (video) => (await d.detect(video))[0]?.rawValue ?? null;
  } catch { return null; }
}

async function wasm(): Promise<Leitor> {
  const urlWasm = urlDoWasm();
  if (!urlWasm) throw new Error("sem o .wasm local"); // nunca o CDN
  const z = await import("zxing-wasm/reader");
  // sem isto a biblioteca baixaria o .wasm do jsDelivr: aqui ele vem do próprio app (/assets/…)
  await z.prepareZXingModule({ overrides: { locateFile: (arq: string, prefixo: string) => (arq.endsWith(".wasm") ? urlWasm : prefixo + arq) }, fireImmediately: true });
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("sem canvas");
  return async (video) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    const sh = Math.round(vh * 0.5), sy = Math.round((vh - sh) / 2), esc = Math.min(1, LARGURA_MAX / vw);
    canvas.width = Math.round(vw * esc); canvas.height = Math.round(sh * esc);
    ctx.drawImage(video, 0, sy, vw, sh, 0, 0, canvas.width, canvas.height);
    const r = await z.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), { formats: ["EAN13", "EAN8", "UPCA"], tryHarder: true, maxNumberOfSymbols: 1 });
    return r.find((x) => x.isValid)?.text ?? null;
  };
}

/** O leitor do aparelho; null = nenhum (navegador sem WebAssembly ou a CSP recusou compilar): fica a digitação. */
export async function criarLeitor(): Promise<Leitor | null> {
  return (await nativo()) ?? (typeof WebAssembly === "object" ? wasm().catch(() => null) : null);
}

export type FalhaCamera = "sem_camera" | "negada" | "inseguro";
/** Câmera traseira. Recusa e falta de câmera viram motivo para a tela (nunca erro solto). */
export async function abrirCamera(): Promise<{ ok: true; stream: MediaStream } | { ok: false; motivo: FalhaCamera }> {
  if (!window.isSecureContext) return { ok: false, motivo: "inseguro" };
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, motivo: "sem_camera" };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    return { ok: true, stream };
  } catch (e) {
    const n = (e as { name?: string })?.name;
    return { ok: false, motivo: n === "NotAllowedError" || n === "SecurityError" ? "negada" : "sem_camera" };
  }
}

export const pararCamera = (s: MediaStream | null | undefined) => s?.getTracks().forEach((t) => t.stop());
