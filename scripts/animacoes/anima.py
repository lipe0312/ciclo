"""npm run animacoes -- <ids ou porcoes> [--par 3] [--prova]   (sem nada = todas as fichas)
Confere, renderiza, codifica e monta a galeria em .saida/index.html. Tudo local, custo zero. --prova: so 4 quadros de cada, sem video."""
import subprocess, sys, os, json, time, hashlib, shutil, argparse
from concurrent.futures import ThreadPoolExecutor
R = os.path.dirname(os.path.abspath(__file__)); S = os.path.join(R, ".saida"); NODE = ["node", "--no-warnings"]
le = lambda *p: json.load(open(os.path.join(*p), encoding="utf-8")); TEMAS = le(R, "temas.json")
def ff(*c): subprocess.run(["ffmpeg", "-v", "error", "-y", *c], check=True)
def md5(p): return hashlib.md5(open(p, "rb").read()).hexdigest()
def escolhe(pedidos):
    """cada pedido e um ID de ficha ou uma porcao principal (ex.: ombro_lat)"""
    porcao = {i: p[0] for i, p in sorted(PORCOES.items())}
    if not pedidos: return list(porcao)
    for p in pedidos:
        if p not in porcao and not any(v.startswith(p) for v in porcao.values()): sys.exit("Sem ficha para '%s'. IDs: %s. Porcoes: %s." % (p, ", ".join(porcao), ", ".join(sorted(set(porcao.values())))))
    return [i for i in porcao if any(i == p or porcao[i].startswith(p) for p in pedidos)]
def codifica(q, d, n):
    """quadros PNG -> WebM, MP4 e capa de cada tema, com o fundo do cartao; mesma entrada -> mesmos bytes"""
    m = dict(kb={}, md5={}); bx = ["-map_metadata", "-1", "-fflags", "+bitexact", "-flags:v", "+bitexact", "-an", "-threads", "1"]; tags = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]
    for t, cor in TEMAS.items():
        en = ["-f", "lavfi", "-i", "color=%s:s=480x480:r=24" % cor["fundo"].replace("#", "0x"), "-framerate", "24", "-i", os.path.join(q, t, "%03d.png")]; junta = "[0:v]format=gbrp[f];[f][1:v]overlay=format=gbrp"
        video = [*en, "-filter_complex", junta + ":shortest=1,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-frames:v", str(n)]; w, p, c = (os.path.join(d, t + e) for e in (".webm", ".mp4", ".webp")); png = os.path.join(q, t + "-capa.png")
        ff(*video, "-c:v", "libvpx-vp9", "-crf", "33", "-b:v", "0", "-deadline", "good", "-cpu-used", "1", "-g", "240", *tags, *bx, w)
        ff(*video, "-c:v", "libx264", "-crf", "23", "-preset", "slow", "-profile:v", "high", "-movflags", "+faststart", *tags, *bx, p)
        ff(*en, "-filter_complex", junta, "-frames:v", "1", png); subprocess.run(["cwebp", "-quiet", "-q", "82", "-m", "6", png, "-o", c], check=True)
        for k, f in (("webm", w), ("mp4", p), ("capa", c)): m["kb"]["%s_%s" % (t, k)] = round(os.path.getsize(f) / 1000, 1); m["md5"]["%s_%s" % (t, k)] = md5(f)
    return m
def um(id, prova):
    t0 = time.time(); q = os.path.join(S, "quadros", id); shutil.rmtree(q, ignore_errors=True); os.makedirs(q)
    r = subprocess.run(["blender", "-b", "--factory-startup", "--python-exit-code", "1", "--python", os.path.join(R, "motor", "render.py"), "--", id, q, ",".join(PORCOES[id])] + ["--prova"] * prova, capture_output=True, text=True)
    if r.returncode: return print(id, "ERRO", (r.stdout + r.stderr)[-900:], flush=True)
    m = le(q, "render.json")
    if not prova: d = os.path.join(S, "clipes", id); os.makedirs(d, exist_ok=True); m.update(codifica(q, d, m["quadros"]), total_s=round(time.time() - t0, 1)); json.dump(m, open(os.path.join(d, "medidas.json"), "w"), ensure_ascii=False, indent=1)
    print(id, "ok em %d s" % (time.time() - t0), flush=True); return True

a = argparse.ArgumentParser(); a.add_argument("pedidos", nargs="*"); a.add_argument("--par", type=int, default=3); a.add_argument("--prova", action="store_true"); a = a.parse_args()
falta = [x for x in ("blender", "ffmpeg", "cwebp") if not shutil.which(x)]
if falta: sys.exit("Falta instalar: " + ", ".join(falta))
if not os.path.exists(os.path.join(S, "corpo.npz")): sys.exit("Falta o boneco. Rode antes: npm run animacoes:preparo")
PORCOES = json.loads(subprocess.run([*NODE, os.path.join(R, "porcoes.mjs")], check=True, stdout=subprocess.PIPE).stdout)
with ThreadPoolExecutor(a.par) as ex: ok = list(ex.map(lambda i: um(i, a.prova), escolhe(a.pedidos)))
if not a.prova: subprocess.run([*NODE, os.path.join(R, "galeria.mjs")], check=True)
sys.exit(not all(ok))
