// #401 Onda: motor WebGL2 leve, sem dependência (D-01 §3.4c, §4.4). Baixa sob demanda (≤ 4 KB gzip) só quando ./index.ts decide
// ligar (Alto, sem reduzir movimento, sem Vidro sólido). Dois canvas: "fundo" (aurora lenta em resolução reduzida, ampliada pelo CSS)
// e "barra" (brilho líquido na borda da pílula e em volta da lente). Para sozinho com a aba oculta e com o canvas fora da tela.
// Sem WebGL2: um gradiente em CSS (.onda-fb) faz o papel. Só o canvas desenha: nada no DOM anima por quadro.
const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
const FS_FUNDO = `#version 300 es
precision mediump float;uniform vec2 r;uniform float t;uniform vec3 c1;uniform vec3 c2;uniform vec3 c3;uniform float a;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/r;float y=1.-uv.y;
float w1=sin(uv.x*3.2+t*.35+sin(y*2.4+t*.27)*1.6)*.5+.5;float w2=sin(y*4.1-t*.31+sin(uv.x*2.2-t*.22)*1.9)*.5+.5;
vec3 c=mix(mix(c1,c2,w1),c3,w2*.6);float m=smoothstep(1.,.15,y)*(.55+.45*w1*w2);o=vec4(c*a*m,a*m);}`;
const FS_BARRA = `#version 300 es
precision mediump float;uniform vec2 r;uniform float t;uniform vec3 c1;uniform vec3 c2;uniform vec3 c3;uniform float a;uniform float miolo;uniform float lx;uniform float lw;out vec4 o;
float caixa(vec2 q,vec2 b,float rr){vec2 d=abs(q)-b+rr;return length(max(d,0.))+min(max(d.x,d.y),0.)-rr;}
void main(){vec2 px=gl_FragCoord.xy;vec2 uv=px/r;float d=-caixa(px-r*.5,r*.5,r.y*.5);float borda=smoothstep(9.,0.,d);
float onda=sin(uv.x*9.-t*1.6+sin(uv.y*6.+t)*1.2)*.5+.5;float lente=exp(-pow((uv.x-lx)/lw,2.)*3.)*smoothstep(6.,0.,abs(d-6.));
vec3 c=mix(mix(c1,c2,onda),c3,uv.x);float al=max(borda*a*(.45+.55*onda),miolo*onda)+lente*a*.8;o=vec4(c*al,al);}`;

export type TipoOnda = "fundo" | "barra";
export interface Peca { el: Element; parar(): void; cores(): void; fb?: boolean }
interface Viva { tipo: TipoOnda; desenhar(t: number): void }

const vivas = new Set<Viva>();
let laco = 0, quadro = 0, ultimo = -1e9;
/** Alto: o fundo a 60 fps e 1/2 da resolução; senão 30 fps e 1/3 (a barra sempre a 60 fps). */
let alto = true;
export const definirAlto = (v: boolean) => { alto = v; };

const hex3 = (h: string) => { const n = (h.trim() || "#888888").replace("#", ""); return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255 || 0); };
const escuro = () => document.documentElement.getAttribute("data-modo") !== "claro";

function rodar(t: number) {
  laco = 0;
  if (!vivas.size) return;
  laco = requestAnimationFrame(rodar);
  if (t - ultimo < 15) return; // no máximo 60 fps também em telas de 120 Hz (pula um quadro sim, outro não)
  ultimo = t; quadro++;
  if (!document.hidden) for (const v of vivas) if (v.tipo === "barra" || alto || quadro % 2 === 0) v.desenhar(t);
}

/** Cria a peça dentro de `host` (a pílula ou o body). `lente` = onde ler a posição da lente (--i) para o brilho da barra. */
export function criar(host: HTMLElement, tipo: TipoOnda, lente?: HTMLElement | null): Peca {
  const cv = document.createElement("canvas");
  cv.setAttribute("class", `onda onda-${tipo}`); cv.setAttribute("aria-hidden", "true");
  const gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true }); // renderizador por software (SwiftShader, aparelho fraco): sem contexto, cai no gradiente
  const prog = gl && programa(gl, tipo === "fundo" ? FS_FUNDO : FS_BARRA);
  if (!gl || !prog) {
    const fb = document.createElement("div");
    fb.setAttribute("class", `onda onda-${tipo} onda-fb`); fb.setAttribute("aria-hidden", "true"); host.appendChild(fb);
    return { el: fb, fb: true, parar() { fb.remove(); }, cores() {} };
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.useProgram(prog);
  const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const n of ["r", "t", "c1", "c2", "c3", "a", "miolo", "lx", "lw"]) U[n] = gl.getUniformLocation(prog, n);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  host.appendChild(cv);
  let k = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], a = 0, miolo = 0, visivel = true;
  // alfa: fundo 14% no escuro e 20% no claro; barra 22% na borda e 4% no miolo (D-01 §4.4)
  const cores = () => { const cs = getComputedStyle(host); k = ["--c1", "--c2", "--c3"].map((v) => hex3(cs.getPropertyValue(v))); a = tipo === "fundo" ? (escuro() ? 0.14 : 0.2) : 0.22; miolo = tipo === "barra" ? 0.04 : 0; };
  const viva: Viva = {
    tipo,
    desenhar(t) {
      if (!visivel) return;
      const esc = tipo === "fundo" ? (alto ? 1 / 2 : 1 / 3) : Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width * esc)), h = Math.max(1, Math.round(r.height * esc));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.r, w, h); gl.uniform1f(U.t, t / 1000); gl.uniform1f(U.a, a); gl.uniform1f(U.miolo, miolo);
      gl.uniform3fv(U.c1, k[0]); gl.uniform3fv(U.c2, k[1]); gl.uniform3fv(U.c3, k[2]);
      if (U.lx) { gl.uniform1f(U.lx, (Number(lente?.style.getPropertyValue("--i")) + 0.5) / 5 || 0.1); gl.uniform1f(U.lw, 0.12); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
  const io = new IntersectionObserver((es) => { visivel = es[0].isIntersecting; }); io.observe(cv);
  cores(); vivas.add(viva);
  if (!laco) laco = requestAnimationFrame(rodar);
  return {
    el: cv, cores,
    parar() { io.disconnect(); vivas.delete(viva); cv.remove(); gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}

function programa(gl: WebGL2RenderingContext, fs: string): WebGLProgram | null {
  const p = gl.createProgram();
  for (const [tipo, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(tipo); if (!s) return null;
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}
