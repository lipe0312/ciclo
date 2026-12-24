# SPDX-License-Identifier: GPL-3.0-or-later
"""Ficha -> pose em cada instante, implementos e conferencia. So numpy. Nenhum exercicio aparece pelo nome aqui."""
import json, os, numpy as np
from boneco import *; from bases import BASES, perna_livre; from maos import MAOS, polo; from implementos import IMPLEMENTOS
FPS = 24
# punho: ativo ate -70; com a mao apoiada no chao a extensao passiva chega a 95
FAIXA = dict(ombro_elevacao=(0, 180), cotovelo=(0, 150), punho=(-70, 80), quadril=(-20, 130), joelho=(0, 145), tornozelo=(-50, 32), lombar=(-25, 45))
def suave5(x): return x * x * x * (x * (x * 6 - 15) + 10)
def junta(m, f):
    """um nivel so: objeto junta com objeto, o resto f troca"""
    return {**m, **{k: {**m[k], **v} if isinstance(v, dict) and k in m else v for k, v in f.items()}}
def abre(id):
    """ficha = molde + diferencas"""
    le = lambda pasta, nome: json.load(open(os.path.join(os.path.dirname(AQUI), pasta, nome + ".json"), encoding="utf-8"))
    f = le("fichas", id); return junta(le("moldes", f["molde"]), f)

class Cena:
    """Calcula o lado esquerdo, que e o que trabalha, e espelha. Com "outro_lado" na ficha, o direito e outra Cena
    com as diferencas dele; tronco e bacia sao os mesmos. montagem.apoio = "outro" diz que e a perna do outro lado que sustenta a bacia."""
    def __init__(s, ficha, corpo, dona=None):
        s.f, s.c = ficha, corpo; s.m = ficha["montagem"]; s.us = np.array(ficha["quadros"], float); s.dur = round(sum(f["segundos"] for f in ficha["fases"]), 2)
        # angulo: uma lista tem um valor por quadro-chave; um numero sozinho vale em todos
        s.ang = {k: np.array(v if isinstance(v, list) else [v] * len(s.us), float) for k, v in ficha["angulos"].items() if v is not None}
        pegada = s.pegada = ficha.get("pegada", {}); s.meia = pegada.get("meia_largura"); corpo.garra = corpo.pegar(pegada.get("fundo_na_palma", .86)); s.raiz_z = None; s.cache = {}; s.outro = None; s.guia = s
        if dona: return
        if "outro_lado" in ficha: s.outro = Cena(junta({k: v for k, v in ficha.items() if k != "outro_lado"}, ficha["outro_lado"]), corpo, s); s.guia = s.outro.guia = s.outro if s.m.get("apoio") == "outro" else s
        s.prepara()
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
        out = dict(u=u)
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
    def raiz(s, u): return s.guia.base(s.guia.q(u))[0]
    # ---------- pose completa ----------
    def ik_mao(s, T, S, G, q):
        c = s.c; eixo = q["eixo"] if "eixo" in q else s.pegada.get("eixo")  # nos angulos, muda ao longo do movimento
        if s.m["maos"] == "neutro": return c.braco_ik(S, G, nrm(-Z - .15 * FR if eixo is None else eixo), polo(q, T), q["punho"])
        b = c.braco_fk(T, S, dict(q, pronacao=180)); return c.braco_ik(S, G, X if eixo is None else eixo, b["E"] - (S + G) / 2, q["punho"])
    def ponto_mao(s, u):
        """centro do pegador em u. A largura da pegada e fixa; a distancia ate o ombro e buscada para o cotovelo sair igual
        ao da ficha; a direcao vem dos angulos do ombro. Pendurado: conta a partir da bacia. pegada.altura: pegador que rola no chao, nessa altura."""
        q = s.q(u); raiz = s.raiz(u) if s.guia.m["base"] != "pendurado" else np.zeros(3); _, _, T, S, _ = s.c.tronco(q, raiz); b = s.c.braco_fk(T, S, dict(q, pronacao=s.pegada.get("pronacao", 180 if s.m["maos"] == "barra" else 90))); G = b["W"] + fr(b["dh"], b["nh"]) @ s.c.garra; r = nrm((G - S) * [0, 1, 1]); lo, hi = .05, .75; h = s.pegada.get("altura")
        ponto = (lambda d: np.array([s.meia, *(S + r * d)[1:]])) if h is None else lambda d: np.array([s.meia, S[1] - d, h])
        for _ in range(36):  # mais longe = cotovelo mais estendido
            md = (lo + hi) / 2; g = ponto(md); e = s.ik_mao(T, S, g, q); lo, hi = (md, hi) if ang(e["d"], e["d2"]) > q["cotovelo"] else (lo, md)
        return ponto(lo)
    def alvo_mao(s, u):
        """caminho reto entre os quadros-chave; com pegada.caminho = "angulos", segue os angulos o tempo todo"""
        if s.pegada.get("caminho") == "angulos": return s.ponto_mao(u)
        if "G" not in s.cache: s.cache["G"] = [s.ponto_mao(k) for k in s.us]
        Gs = s.cache["G"]; i = int(np.clip(np.searchsorted(s.us, u) - 1, 0, len(Gs) - 2)); t = (u - s.us[i]) / (s.us[i+1] - s.us[i]); return Gs[i] + (Gs[i+1] - Gs[i]) * t
    def meia_pose(s, u, raiz):
        q = s.q(u); r, pe, joelho = s.base(q); raiz = r if raiz is None else raiz; preso = {}
        if "quadril" in q and s.m["base"] != "ajoelhado": pe, joelho = perna_livre(s, q, raiz)
        braco, dedos = MAOS[s.m["maos"]](s, q, raiz, preso); P = s.c.pose(q, raiz, braco, pe, joelho, dedos); P.update(q=q, pe=pe, raiz=raiz, **preso); return P
    def pose(s, u):
        """P e o lado esquerdo; P["D"], o direito ainda sem espelhar (o mesmo P quando os lados sao iguais)"""
        P = s.meia_pose(u, None if s.guia is s else s.raiz(u)); P["D"] = P
        if s.outro:
            D = P["D"] = s.outro.meia_pose(u, P["raiz"]); P["erro"] = max(P["erro"], D["erro"])
            for k, nome in enumerate(s.c.ossos):
                if nome.endswith(".R"): j = s.c.i[nome[:-2] + ".L"]; P["R"][k] = M @ D["R"][j] @ M; P["H"][k] = M @ D["H"][j]
        if "rola" in s.m:  # deitado de lado: gira o corpo pronto em torno do comprimento
            G = rot(Y, s.m["rola"]); P["R"] = G @ P["R"]; P["H"] = P["H"] @ G.T + Z * s.sobe
        return P
    def zera(s):
        for x in (s, s.outro):
            if x: x.raiz_z = s.raiz_z; x.cache = {}
    def prepara(s):
        c = s.c; b = s.m["base"]; tr = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("spine", "pelvis", "root", "clavicle"))]].sum(1) > .8
        v = c.v; sel = tr & (np.abs(v[:, 0]) < .10) & (v[:, 2] > 1.425) & (v[:, 2] < 1.455); s.trap = np.array([0, v[sel, 1].max() + .013, 1.446])
        s.tr = tr; s.sobe = 0; s.raiz_z = 0
        if b == "leg_press": s.raiz_z = .42
        elif "rola" in s.m: s.sobe = s.m["assento_altura"] - c.malha(s.pose(0))[:, 2].min() - .010
        elif "assento_altura" in s.m:  # desce o corpo ate encostar no assento; repete porque a coxa muda de inclinacao quando o corpo desce
            bac = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("pelvis", "root", "upperleg01"))]].sum(1) > .7
            for _ in range(s.m.get("assento_passadas", 6)):
                w = c.malha(s.pose(0)); falta = s.m["assento_altura"] - w[(bac | tr) & (np.abs(w[:, 0]) < .2), 2].min() - .010
                if abs(falta) < .001: break
                s.raiz_z += falta; s.zera()
        s.zera()
        s.P0 = s.pose(0); s.v0 = c.malha(s.P0)
        if b == "leg_press":  # encosto encosta nas costas
            T = s.P0["T"]; costas = tr & (np.abs(v[:, 0]) < .12); s.enc = ((s.v0[costas] - s.P0["raiz"]) @ (T @ Y)).max()
            bac = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("pelvis", "root"))]].sum(1) > .5; s.ass = ((s.v0[bac] - s.P0["raiz"]) @ (T @ -Z)).max()
    def implementos(s, P): return [p for nome, o in s.f["implemento"].items() if o is not None for p in IMPLEMENTOS[nome](s, P, o)]
    # ---------- conferencia ----------
    def invasao(s, P, v, prims):
        """maior profundidade (m) de cada implemento dentro do corpo; mao que segura nao conta no pegador"""
        c = s.c; mao = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("wrist", "metacarpal", "finger"))]].sum(1) > .25; mx = (0., None)
        for p in prims:
            if p["mat"] == "cabo" or p.get("solto"): continue
            if p["t"] != "cx": d = p["b"] - p["a"]; L = np.linalg.norm(d); d = d / L; r = v - p["a"]; h = r @ d; q = np.linalg.norm(r - h[:, None] * d, axis=1); sd = np.maximum(np.abs(h - L/2) - L/2, q - p["r"])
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
            lados = [(s, P)] + [(s.outro, P["D"])] * bool(s.outro)
            for k, x in (y for _, p in lados for y in p["med"].items()): a = r["faixas"].setdefault(k, [x, x]); a[0], a[1] = min(a[0], x), max(a[1], x)
            for k in ("cotovelo", "joelho", "tornozelo"):
                for x, p in lados:
                    if k in p["q"] and u in x.us: r["desvio_ficha"][k] = max(r["desvio_ficha"].get(k, 0), round(abs(p["q"][k] - p["med"][k]), 1))
            if s.m["maos"] == "barra_costas": equil = max(equil, abs(P["barra"][1] - (P["A"][1] - .06)))
        r["faixas"] = {k: [round(a, 1), round(b, 1)] for k, (a, b) in r["faixas"].items()}
        for k, (a, b) in dict(FAIXA, **({"punho": (-95, 80)} if "chao" in [x.m["maos"] for x, _ in lados] else {})).items():
            if k in r["faixas"] and (r["faixas"][k][0] < a - .5 or r["faixas"][k][1] > b + .5): r["fora"].append(k)
        if equil: r["barra_fora_do_meio_do_pe_mm"] = round(equil * 1000, 1)
        r["ok"] = not r["fora"] and r["invasao_mm"] <= 12 and r["erro_contato_mm"] <= 5; return r
