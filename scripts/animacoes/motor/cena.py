# SPDX-License-Identifier: GPL-3.0-or-later
"""Ficha -> pose em cada instante, implementos e conferencia. So numpy. Nenhum exercicio aparece pelo nome aqui."""
import json, os, numpy as np
from boneco import *; from bases import BASES; from implementos import IMPLEMENTOS
FPS = 24
# punho: ativo ate -70; com a mao apoiada no chao a extensao passiva chega a 95
FAIXA = dict(ombro_elevacao=(0, 180), cotovelo=(0, 150), punho=(-70, 80), quadril=(-20, 130), joelho=(0, 145), tornozelo=(-50, 32), lombar=(-25, 45))
def suave5(x): return x * x * x * (x * (x * 6 - 15) + 10)
def abre(id):
    """ficha = molde + diferencas. Um nivel so: objeto junta com objeto, o resto a ficha troca."""
    le = lambda pasta, nome: json.load(open(os.path.join(os.path.dirname(AQUI), pasta, nome + ".json"), encoding="utf-8"))
    f = le("fichas", id); m = le("moldes", f["molde"])
    return {**m, **{k: {**m[k], **v} if isinstance(v, dict) and k in m else v for k, v in f.items()}}

class Cena:
    def __init__(s, ficha, corpo):
        s.f, s.c = ficha, corpo; s.m = ficha["montagem"]; s.us = np.array(ficha["quadros"], float); s.dur = round(sum(f["segundos"] for f in ficha["fases"]), 2)
        # angulo: uma lista tem um valor por quadro-chave; um numero sozinho vale em todos
        s.ang = {k: np.array(v if isinstance(v, list) else [v] * len(s.us), float) for k, v in ficha["angulos"].items()}
        pegada = ficha.get("pegada", {}); s.meia = pegada.get("meia_largura"); corpo.garra = corpo.pegar(pegada.get("fundo_na_palma", .86)); s.raiz_z = None; s.cache = {}; s.prepara()
    # ---------- tempo ----------
    def quadros(s): return int(round(s.dur * FPS))
    def instante(s, i):
        """quadro i -> (u, intensidade 0..1). O ultimo quadro cai exatamente no fim do ciclo = primeiro quadro."""
        t = i / (s.quadros() - 1) * s.dur; a = 0; fs = s.f["fases"]
        for k, f in enumerate(fs):
            if t <= a + f["segundos"] + 1e-9 or k == len(fs) - 1:
                x = min(max((t - a) / f["segundos"], 0), 1); u = f["de"] + (f["ate"] - f["de"]) * suave5(x); break
            a += f["segundos"]
        alvo = lambda k: 1. if fs[k % len(fs)]["esforco"] else 0.  # sobe no esforco, volta na outra fase, sem degrau (e fecha o ciclo)
        ini, fim = alvo(k - 1), alvo(k); r = min(.35, f["segundos"]) ; y = suave5(min((t - a) / r, 1)); return float(u), float(ini + (fim - ini) * y)
    def q(s, u):
        out = {}
        for k, v in s.ang.items():
            n = len(s.us)
            if n == 2: out[k] = v[0] + (v[1] - v[0]) * u
            else:  # cubica monotona por partes (passa pelos quadros-chave sem ultrapassar)
                h = np.diff(s.us); d = np.diff(v, axis=0) / h.reshape((-1,) + (1,) * (v.ndim - 1)); m = np.zeros_like(v); m[0], m[-1] = d[0], d[-1]
                for i in range(1, n - 1): m[i] = np.where(d[i-1] * d[i] > 0, 2 * d[i-1] * d[i] / np.where(d[i-1] + d[i] == 0, 1, d[i-1] + d[i]), 0)
                i = int(np.clip(np.searchsorted(s.us, u) - 1, 0, n - 2)); t = (u - s.us[i]) / h[i]
                out[k] = (2*t**3 - 3*t**2 + 1) * v[i] + (t**3 - 2*t**2 + t) * h[i] * m[i] + (-2*t**3 + 3*t**2) * v[i+1] + (t**3 - t**2) * h[i] * m[i+1]
            out[k] = float(out[k]) if np.ndim(out[k]) == 0 else out[k]
        return out
    # ---------- base (bacia e pes) ----------
    def dist(s, joelho): k = np.radians(joelho); return np.sqrt(s.c.L3**2 + s.c.L4**2 + 2 * s.c.L3 * s.c.L4 * np.cos(k))
    def base(s, q): return BASES[s.m["base"]](s, q)
    # ---------- pose completa ----------
    def _ik_mao(s, T, S, G, q):
        c = s.c
        if s.m["maos"] == "neutro": return c.braco_ik(S, G, nrm(-Z - .15 * FR), T @ np.array([q["polo"][0], -q["polo"][1], q["polo"][2]]), q["punho"])
        b = c.braco_fk(T, S, dict(q, pronacao=180)); return c.braco_ik(S, G, X, b["E"] - (S + G) / 2, q["punho"])
    def alvo_mao(s, u):
        """centro do pegador no caminho reto entre os quadros-chave. A largura da pegada e fixa; a distancia ate o ombro
        e buscada para o cotovelo sair igual ao da ficha; a direcao vem dos angulos do ombro."""
        if "G" not in s.cache:
            Gs = []
            for k in s.us:
                q = s.q(k); raiz, pe, po = s.base(q); _, _, T, S, _ = s.c.tronco(q, raiz); b = s.c.braco_fk(T, S, dict(q, pronacao=180 if s.m["maos"] == "barra" else 90)); G = b["W"] + fr(b["dh"], b["nh"]) @ s.c.garra; r = nrm((G - S) * [0, 1, 1]); lo, hi = .05, .75
                for _ in range(36):  # mais longe = cotovelo mais estendido
                    md = (lo + hi) / 2; g = np.array([s.meia, *(S + r * md)[1:]]); e = s._ik_mao(T, S, g, q); lo, hi = (md, hi) if ang(e["d"], e["d2"]) > q["cotovelo"] else (lo, md)
                Gs.append(np.array([s.meia, *(S + r * lo)[1:]]))
            s.cache["G"] = Gs
        Gs = s.cache["G"]; i = int(np.clip(np.searchsorted(s.us, u) - 1, 0, len(Gs) - 2)); t = (u - s.us[i]) / (s.us[i+1] - s.us[i]); return Gs[i] + (Gs[i+1] - Gs[i]) * t
    def pose(s, u):
        q = s.q(u); c = s.c; raiz, pe, polo = s.base(q); m = s.m["maos"]; ded = "garra"; preso = {}  # preso: onde a mao segura, para o implemento acompanhar
        if m == "livre": braco = lambda T, S, H, R: c.braco_fk(T, S, q)
        elif m in ("barra", "neutro"): G = s.alvo_mao(u); braco = lambda T, S, H, R: s._ik_mao(T, S, G, q)
        elif m == "barra_costas":
            def braco(T, S, H, R): preso["barra"] = H["spine01"] + T @ (s.trap - c.c("spine01")); return c.braco_ik(S, preso["barra"] + np.array([s.meia, 0, 0]), X, T @ np.array([.10, .30, -1]), q["punho"])
        elif m == "chao":
            ded = "aberta"; G = s.cache["mao"]; g = np.radians(s.m["mao_giro"]); dh = np.array([np.sin(g), -np.cos(g), 0])
            braco = lambda T, S, H, R: c.braco_ik(S, G, np.cross(dh, -Z), T @ np.array([q["polo"][0], -q["polo"][1], q["polo"][2]]), 0, dh, c.palma)
        elif m == "alca":
            def braco(T, S, H, R): preso["alca"] = raiz + T @ np.array([.285, -.045, -.035]); return c.braco_ik(S, preso["alca"], T @ Y, T @ np.array([.55, 1, -.2]), 0)
        elif m == "alca_ombro":
            def braco(T, S, H, R): preso["alca"] = S + T @ np.array([.015, -.255, .035]); return c.braco_ik(S, preso["alca"], -Z, T @ np.array([.45, .1, -1]), 0)
        P = c.pose(q, raiz, braco, pe, polo, ded); P.update(q=q, pe=pe, raiz=raiz, **preso); return P
    def prepara(s):
        c = s.c; b = s.m["base"]; tr = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("spine", "pelvis", "root", "clavicle"))]].sum(1) > .8
        v = c.v; sel = tr & (np.abs(v[:, 0]) < .10) & (v[:, 2] > 1.425) & (v[:, 2] < 1.455); s.trap = np.array([0, v[sel, 1].max() + .013, 1.446])
        if b == "leg_press": s.raiz_z = .42
        elif "assento_altura" in s.m:  # desce o corpo ate encostar no assento
            s.raiz_z = 0; w = c.malha(s.pose(0)); bac = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("pelvis", "root", "upperleg01"))]].sum(1) > .7
            s.raiz_z = s.m["assento_altura"] - w[(bac | tr) & (np.abs(w[:, 0]) < .2), 2].min() - .010; s.cache = {}
        s.P0 = s.pose(0); s.v0 = c.malha(s.P0)
        if b == "leg_press":  # encosto encosta nas costas
            T = s.P0["T"]; costas = tr & (np.abs(v[:, 0]) < .12); s.enc = ((s.v0[costas] - s.P0["raiz"]) @ (T @ Y)).max()
            bac = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("pelvis", "root"))]].sum(1) > .5; s.ass = ((s.v0[bac] - s.P0["raiz"]) @ (T @ -Z)).max()
    def implementos(s, P): return IMPLEMENTOS[s.f["implemento"]["tipo"]](s, P)
    # ---------- conferencia ----------
    def invasao(s, P, v, prims):
        """maior profundidade (m) de cada implemento dentro do corpo; mao que segura nao conta no pegador"""
        c = s.c; mao = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("wrist", "metacarpal", "finger"))]].sum(1) > .25; mx = (0., None)
        for p in prims:
            if p["t"] == "cabo": continue
            if p["t"] == "cil": d = p["b"] - p["a"]; L = np.linalg.norm(d); d = d / L; r = v - p["a"]; h = r @ d; q = np.linalg.norm(r - h[:, None] * d, axis=1); sd = np.maximum(np.abs(h - L/2) - L/2, q - p["r"])
            else: sd = np.max(np.abs((v - p["c"]) @ p["R"]) - p["h"], axis=1)
            if p.get("mao"): sd = np.where(mao, 1, sd)
            f = float(-sd.min()) - (.022 if p.get("apoio") else 0)
            if f > mx[0]: mx = (f, "%s/%s" % (p["t"], p["mat"]))
        return mx
    def confere(s):
        """olha os mesmos quadros que viram video, mais os quadros-chave: angulos e contato em todos; invasao, que e lenta, em um a cada dois"""
        r = dict(faixas={}, fora=[], invasao_mm=0, onde=None, desvio_ficha={}, erro_contato_mm=0); equil = 0; us = sorted({s.instante(i)[0] for i in range(s.quadros())} | set(s.us))
        for k, u in enumerate(us):
            P = s.pose(u)
            if k % 2 == 0 or u in s.us:
                inv, on = s.invasao(P, s.c.malha(P), s.implementos(P))
                if inv * 1000 > r["invasao_mm"]: r["invasao_mm"], r["onde"] = round(inv * 1000, 1), "%s em u=%.2f" % (on, u)
            r["erro_contato_mm"] = max(r["erro_contato_mm"], round(P["erro"] * 1000, 2))
            for k, x in P["med"].items(): a = r["faixas"].setdefault(k, [x, x]); a[0], a[1] = min(a[0], x), max(a[1], x)
            for k in ("cotovelo", "joelho", "tornozelo"):
                if k in P["q"] and any(abs(u - x) < 1e-9 for x in s.us): r["desvio_ficha"][k] = max(r["desvio_ficha"].get(k, 0), round(abs(P["q"][k] - P["med"][k]), 1))
            if s.m["maos"] == "barra_costas": equil = max(equil, abs(P["barra"][1] - (P["A"][1] - .06)))
        r["faixas"] = {k: [round(a, 1), round(b, 1)] for k, (a, b) in r["faixas"].items()}
        for k, (a, b) in dict(FAIXA, **({"punho": (-95, 80)} if s.m["maos"] == "chao" else {})).items():
            if k in r["faixas"] and (r["faixas"][k][0] < a - .5 or r["faixas"][k][1] > b + .5): r["fora"].append(k)
        if equil: r["barra_fora_do_meio_do_pe_mm"] = round(equil * 1000, 1)
        r["ok"] = not r["fora"] and r["invasao_mm"] <= 12 and r["erro_contato_mm"] <= 5; return r
