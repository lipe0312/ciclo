# SPDX-License-Identifier: GPL-3.0-or-later
"""Ficha -> pose em cada instante, implementos e conferencia. So numpy. Nenhum exercicio aparece pelo nome aqui."""
import json, os, numpy as np
from boneco import *; from bases import BASES, perna_livre; from maos import MAOS, polo; from implementos import IMPLEMENTOS
FPS = 24
# punho: ativo ate -70; com a mao apoiada no chao a extensao passiva chega a 95
FAIXA = dict(ombro_elevacao=(0, 180), cotovelo=(0, 150), punho=(-70, 80), quadril=(-20, 130), joelho=(0, 145), tornozelo=(-50, 32), lombar=(-25, 45))
# corpo que tem de encostar num implemento (campo "encosta" da ficha), pelo comeco do nome dos ossos
PARTES = dict(cabeca=("head",), mao=("wrist", "metacarpal", "finger"), braco=("upperarm",), antebraco=("lowerarm",), ombro=("shoulder01", "upperarm01", "clavicle", "spine01", "spine02"), quadril=("pelvis", "root", "upperleg01"), perna=("upperleg", "lowerleg"), pe=("foot", "toe"), tronco=("root", "pelvis", "spine", "breast", "clavicle", "upperleg"))
LIMITE_GRAUS, LIMITE_ALAVANCA = 8, .005
DE_UM_LADO = ("giro", "lateral", "joelhos")  # tronco ou joelhos para um lado: os bracos deixam de ser espelho um do outro e o sinal troca no lado direito
def dentro(p, v):
    """distancia com sinal de cada ponto do corpo ate a peca: negativa = dentro"""
    if p["t"] != "cx": d = p["b"] - p["a"]; L = np.linalg.norm(d); d = d / L; r = v - p["a"]; h = r @ d; q = np.linalg.norm(r - h[:, None] * d, axis=1); return np.maximum(np.abs(h - L/2) - L/2, q - p["r"])
    return np.max(np.abs((v - p["c"]) @ p["R"]) - p["h"], axis=1)
def afunda(p, v, nor, mao):
    """quanto o fio entra na pele (m): pontos ao longo dele contra o plano do vertice mais perto; a mao so nao conta na ponta do fio, onde ela segura"""
    a, d = p["a"], p["b"] - p["a"]; L = np.linalg.norm(d); t = np.clip((v - a) @ d / max(L * L, 1e-12), 0, 1); perto = np.linalg.norm(v - a - t[:, None] * d, axis=1) < .2
    if not perto.any(): return 0.
    V, N = v[perto], nor[perto]; x = np.linspace(0, 1, int(L / .008) + 2); q = a + d * x[:, None]; D = (q * q).sum(1)[:, None] - 2 * q @ V.T + (V * V).sum(1); i = D.argmin(1)
    m = np.sqrt(np.maximum(D[np.arange(len(q)), i], 0)); n = ((q - V[i]) * N[i]).sum(1); m = np.where(m < .03, n, np.sign(n) * m); segura = mao[perto][i] & (np.minimum(x, 1 - x) * L < .15)
    return float(max(0, np.max(np.where(segura, -1, p["r"] - m))))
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
        s.f, s.c = ficha, corpo; s.m = {k: v for k, v in ficha["montagem"].items() if v is not None}; s.us = np.array(ficha["quadros"], float); s.dur = round(sum(f["segundos"] for f in ficha["fases"]), 2)
        # angulo: uma lista tem um valor por quadro-chave; um numero sozinho vale em todos
        s.ang = {k: np.array(v if isinstance(v, list) else [v] * len(s.us), float) for k, v in ficha["angulos"].items() if v is not None}
        pegada = s.pegada = ficha.get("pegada", {}); s.meia = pegada.get("meia_largura"); b = (ficha["implemento"].get("maquina") or {}).get("braco", {}); s.giro = np.array(b["eixo"], float) if b.get("em") == "mao" else None; corpo.garra = corpo.pegar(pegada.get("fundo_na_palma", .86)); s.raiz_z = 0; s.cache = {}; s.outro = None; s.guia = s
        s.direita = bool(dona)
        if dona: return
        if "outro_lado" in ficha or any(np.any(s.ang.get(k, 0)) for k in DE_UM_LADO): s.outro = Cena(junta({k: v for k, v in ficha.items() if k != "outro_lado"}, ficha.get("outro_lado", {})), corpo, s); s.guia = s.outro.guia = s.outro if s.m.get("apoio") == "outro" else s
        s.prepara()
    # ---------- tempo ----------
    def quadros(s): return int(round(s.dur * FPS))
    def instante(s, i):
        """quadro i -> (u, intensidade 0..1). O ultimo quadro cai exatamente no fim do ciclo = primeiro quadro."""
        t = i / (s.quadros() - 1) * s.dur; a = 0; fs = s.f["fases"]
        for k, f in enumerate(fs):
            if t <= a + f["segundos"] + 1e-9 or k == len(fs) - 1:
                x = min(max((t - a) / f["segundos"], 0), 1); u = f["de"] + (f["ate"] - f["de"]) * (x if f.get("constante") else suave5(x)); break  # constante: sem acelerar nem frear (ciclo)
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
            if s.direita and k in DE_UM_LADO: out[k] = -out[k]
        return out
    # ---------- base (bacia e pes) ----------
    def dist(s, joelho): k = np.radians(joelho); return np.sqrt(s.c.L3**2 + s.c.L4**2 + 2 * s.c.L3 * s.c.L4 * np.cos(k))
    def base(s, q): return BASES[s.m["base"]](s, q)
    def raiz(s, u): return s.guia.base(s.guia.q(u))[0]
    # ---------- pose completa ----------
    def ik_mao(s, T, S, G, q):
        c = s.c; eixo = q["eixo"] if "eixo" in q else s.pegada.get("eixo")  # nos angulos, muda ao longo do movimento
        if eixo is None: eixo = nrm(-Z - .15 * FR) if s.m["maos"] == "neutro" else X
        if s.giro is not None and s.cache.get("G0") is not None: a, b = ((p - s.giro)[1:] for p in (s.cache["G0"], G)); eixo = rot(X, np.degrees(np.arctan2(b[1], b[0]) - np.arctan2(a[1], a[0]))) @ eixo  # o pegador gira junto com a alavanca
        if s.m["maos"] == "neutro": return c.braco_ik(S, G, nrm(eixo), polo(q, T), q["punho"])
        b = c.braco_fk(T, S, dict(q, pronacao=180)); return c.braco_ik(S, G, eixo, b["E"] - (S + G) / 2, q["punho"])
    def ponto_mao(s, u):
        """centro do pegador em u. A largura da pegada vem da ficha (nos angulos, muda ao longo do movimento); a distancia ate o ombro e buscada para o cotovelo sair igual
        ao da ficha; a direcao vem dos angulos do ombro. Pendurado: conta a partir da bacia. pegada.altura: pegador que rola no chao, nessa altura.
        Preso numa alavanca (maquina): o ponto do arco dela que fica a essa distancia do ombro."""
        if s.giro is not None and "G0" not in s.cache: s.cache["G0"] = None; s.cache["G0"] = s.ponto_mao(0)
        q = s.q(u); raiz = s.raiz(u) if s.guia.m["base"] != "pendurado" else np.zeros(3); _, _, T, S, _ = s.c.tronco(q, raiz); b = s.c.braco_fk(T, S, dict(q, pronacao=s.pegada.get("pronacao", 180 if s.m["maos"] == "barra" else 90))); G = b["W"] + fr(b["dh"], b["nh"]) @ s.c.garra; r = nrm((G - S) * [0, 1, 1]); lo, hi = .05, .75; h = s.pegada.get("altura"); meia = q.get("meia_largura", s.meia); G0 = s.cache.get("G0")
        ponto = (lambda d: np.array([meia, *(S + r * d)[1:]])) if h is None else lambda d: np.array([meia, S[1] - d, h])
        if G0 is not None:
            v = (s.giro - S) * [0, 1, 1]; D = np.linalg.norm(v); v = v / D; w = np.cross(X, v); w = w if w @ r > 0 else -w; R2 = ((G0 - s.giro)[1:] ** 2).sum()
            def ponto(d): a = (d * d - R2 + D * D) / (2 * D); p = S + v * a + w * np.sqrt(max(d * d - a * a, 0)); return np.array([meia, p[1], p[2]])
        for _ in range(36):  # mais longe = cotovelo mais estendido
            md = (lo + hi) / 2; g = ponto(md); e = s.ik_mao(T, S, g, q); lo, hi = (md, hi) if ang(e["d"], e["d2"]) > q["cotovelo"] else (lo, md)
        return ponto(lo)
    def alvo_mao(s, u):
        """caminho reto entre os quadros-chave; com pegada.caminho = "angulos" ou preso numa alavanca, segue os angulos o tempo todo"""
        if s.giro is not None or s.pegada.get("caminho") == "angulos": return s.ponto_mao(u)
        if "G" not in s.cache: s.cache["G"] = [s.ponto_mao(k) for k in s.us]
        Gs = s.cache["G"]; i = int(np.clip(np.searchsorted(s.us, u) - 1, 0, len(Gs) - 2)); t = (u - s.us[i]) / (s.us[i+1] - s.us[i]); return Gs[i] + (Gs[i+1] - Gs[i]) * t
    def meia_pose(s, u, raiz):
        q = s.q(u); r, pe, joelho = s.base(q); raiz = r if raiz is None else raiz; preso = {}
        if "quadril" in q and s.m["base"] != "ajoelhado": pe, joelho = perna_livre(s, q, raiz)
        braco, dedos = MAOS[s.m["maos"]](s, q, raiz, preso); dedos = "fechada" if dedos == "garra" and s.pegada.get("polegar") == "fechado" else s.pegada.get("dedos", dedos); P = s.c.pose(q, raiz, braco, pe, joelho, dedos); P.update(q=q, pe=pe, raiz=raiz, axila=s.m.get("axila"), **preso); return P
    def pose(s, u):
        """P e o lado esquerdo; P["D"], o direito ainda sem espelhar (o mesmo P quando os lados sao iguais)"""
        P = s.meia_pose(u, None if s.guia is s else s.raiz(u)); P["D"] = P
        if s.outro:
            D = P["D"] = s.outro.meia_pose(u, P["raiz"]); P["erro"] = max(P["erro"], D["erro"])
            for k, nome in enumerate(s.c.ossos):
                if nome.endswith(".R"): j = s.c.i[nome[:-2] + ".L"]; P["R"][k] = M @ D["R"][j] @ M; P["H"][k] = M @ D["H"][j]
        if "rola" in s.m:  # deitado de lado: gira o corpo pronto em torno do comprimento; inclina levanta o ombro, para o quadril tambem encostar
            q = P["q"]; G = rot(X, q.get("inclina", s.m.get("inclina", 0))) @ rot(Y, s.m["rola"]); t = Z * s.sobe
            if "inclina" in q:  # inclina nos angulos: o corpo levanta girando em volta do tornozelo de baixo, que fica onde comecou
                if "apoio" not in s.cache: n = min(("foot.L", "foot.R"), key=lambda n: (rot(Y, s.m["rola"]) @ P["H"][s.c.i[n]])[2]); s.cache["apoio"] = s.c.i[n], rot(Y, s.m["rola"]) @ P["H"][s.c.i[n]]
                k, A = s.cache["apoio"]; t = t + A - G @ P["H"][k]
            P["R"] = G @ P["R"]; P["H"] = P["H"] @ G.T + t
            def gira(p, E):  # o que os implementos leem gira junto; o direito ainda nao foi espelhado, entao gira espelhado
                g = E @ G @ E; return dict(p, T=g @ p["T"], eixo_mao=g @ p["eixo_mao"], **{k: g @ p[k] + t for k in ("S", "E", "W", "G", "K", "A", "Q", "raiz")})
            D = gira(P["D"], M); P.update(gira(P, np.eye(3))); P["D"] = D
        return P
    def zera(s):
        for x in (s, s.outro):
            if x: x.raiz_z = s.raiz_z; x.cache = {}
    def prepara(s):
        c = s.c; b = s.m["base"]; tr = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("spine", "pelvis", "root", "clavicle"))]].sum(1) > .8
        v = c.v; sel = tr & (np.abs(v[:, 0]) < .10) & (v[:, 2] > 1.425) & (v[:, 2] < 1.455); s.trap = np.array([0, v[sel, 1].max() + .013, 1.446])
        sel = tr & (np.abs(v[:, 0]) < .10) & (v[:, 2] > 1.415) & (v[:, 2] < 1.445); s.clav = np.array([0, v[sel, 1].min() - .0145, 1.430])  # na frente, em cima das claviculas
        if s.outro: s.outro.trap, s.outro.clav = s.trap, s.clav
        s.tr = tr; s.sobe = 0; s.raiz_z = 0
        if b == "leg_press": s.raiz_z = .42
        elif "rola" in s.m: s.sobe = s.m["assento_altura"] - c.malha(s.pose(0))[:, 2].min() - .010
        elif s.m.get("assento_altura") is not None:  # (null na ficha tira o assento do molde) desce o corpo ate encostar no assento; repete porque a coxa muda de inclinacao quando o corpo desce
            bac = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("pelvis", "root", "upperleg01"))]].sum(1) > .7
            for _ in range(s.m.get("assento_passadas", 6)):
                w = c.malha(s.pose(0)); falta = s.m["assento_altura"] - w[(bac | tr) & (np.abs(w[:, 0]) < .2), 2].min() - .010
                if abs(falta) < .001: break
                s.raiz_z += falta; s.zera()
        s.zera()
        s.P0 = s.pose(0); s.v0 = c.malha(s.P0)
        if b in ("leg_press", "carrinho"):  # encosto encosta nas costas
            T = s.P0["T"]; costas = tr & (np.abs(v[:, 0]) < .12); s.enc = ((s.v0[costas] - s.P0["raiz"]) @ (T @ Y)).max()
            bac = c.w[:, [k for k, o in enumerate(c.ossos) if o.startswith(("pelvis", "root"))]].sum(1) > .5; s.ass = ((s.v0[bac] - s.P0["raiz"]) @ (T @ -Z)).max()
    def implementos(s, P): return [p for nome, o in s.f["implemento"].items() if o is not None for p in IMPLEMENTOS[nome](s, P, o)]
    # ---------- conferencia ----------
    def invasao(s, P, v, prims):
        """maior profundidade (m) de cada implemento dentro do corpo; mao que segura nao conta no pegador.
        Cabo e tira sao finos demais para pegar um vertice: ali conta quanto o fio entra na pele."""
        mao = s.parte("mao", .25); mx = (0., None); nor = None
        for p in prims:
            if p["t"] == "cabo" and p["mat"] in ("cabo", "borracha"):
                if nor is None: nor = s.c.normais(v)
                f = afunda(p, v, nor, mao)
            elif p["mat"] == "cabo" or p.get("solto"): continue
            else:
                sd = dentro(p, v)
                if p.get("mao"): sd = np.where(mao, 1, sd)
                f = float(-sd.min()) - (.022 if p.get("apoio") else 0)
            if f > mx[0]: mx = (f, "%s/%s" % (p["t"], p["mat"]))
        return mx
    def parte(s, nome, corte=.5): return s.c.w[:, [k for k, o in enumerate(s.c.ossos) if o.startswith(PARTES[nome])]].sum(1) > corte
    def pelo_apoio(s, k):
        """a junta k sai do apoio (a outra perna segura a bacia, ou a mao esta apoiada), e nao do angulo da ficha"""
        if k == "cotovelo": return s.m["maos"] not in ("livre", "barra", "neutro") and s.m["base"] != "prancha"
        return s.guia is not s and "quadril" not in s.ang
    def mao_guia(s): return s.m["maos"] in ("barra", "neutro") and s.giro is None and s.pegada.get("caminho") != "angulos"
    def confere(s):
        """olha os mesmos quadros que viram video, mais os quadros-chave: angulos e contato em todos; o que usa a malha, que e lenta, em um a cada dois.
        Reprova: junta fora da faixa ou longe da ficha, implemento dentro do corpo, mao ou pe fora do lugar, corpo longe do apoio ("encosta": [[parte, implemento, mm]], dos dois lados; com "outro" no fim, so do lado de "outro_lado", e com "este", so do lado que trabalha), alavanca que estica e barra guiada fora do trilho."""
        r = dict(faixas={}, fora=[], invasao_mm=0, onde=None, desvio_ficha={}, pelo_apoio=[], longe_mm={}, estica_mm=0, trilho_mm=0, erro_contato_mm=0); equil = 0; tam = {}; us = sorted({s.instante(i)[0] for i in range(s.quadros())} | set(s.us))
        for k, u in enumerate(us):
            P = s.pose(u)
            if k % 2 == 0 or u in s.us:
                v, prims = s.c.malha(P), s.implementos(P); inv, on = s.invasao(P, v, prims)
                if not all(np.isfinite(x).all() for x in [v, *(p[n] for p in prims for n in "abcRhr" if n in p)]): r["fora"].append("posicao invalida em u=%.2f" % u)
                for parte, nome, _, *so in s.f.get("encosta", []):  # cada lado conta sozinho; o quadril e o tronco sao um so
                    k = "%s/%s" % (parte, nome); pecas = IMPLEMENTOS[nome](s, P, s.f["implemento"][nome]); x = s.c.v[:, 0]
                    for lado in [x < 0 if so == ["outro"] else x > 0] if so else [np.abs(x) >= 0] if parte in ("quadril", "tronco") else [x > 0, x < 0]: sel = v[s.parte(parte) & lado]; r["longe_mm"][k] = max(r["longe_mm"].get(k, 0), round(1000 * float(min(dentro(p, sel).min() for p in pecas)), 1))
                for k, p in enumerate(prims):
                    if "trilho" in p: a, b = p["trilho"]; d = b - a; x = (p["a"] + p["b"]) / 2 - a; r["trilho_mm"] = max(r["trilho_mm"], round(1000 * float(np.linalg.norm(x - d * np.clip(x @ d / (d @ d), 0, 1))), 1))  # roldana fora do trilho dela, ou alem da ponta
                    if p["t"] != "cx" and (p["t"], p["mat"]) not in (("cabo", "cabo"), ("cabo", "borracha")) and not p.get("solto"): L = np.linalg.norm(p["b"] - p["a"]); a = tam.setdefault(k, [L, L]); a[0], a[1] = min(a[0], L), max(a[1], L)
                if inv * 1000 > r["invasao_mm"]: r["invasao_mm"], r["onde"] = round(inv * 1000, 1), "%s em u=%.2f" % (on, u)
            r["erro_contato_mm"] = max(r["erro_contato_mm"], round(P["erro"] * 1000, 2))
            if (s.f["implemento"].get("barra") or {}).get("guiada"): r["trilho_mm"] = max(r["trilho_mm"], round(1000 * abs(float(np.subtract(*(p.get("barra", p["G"])[1] for p in (P, s.P0))))), 1))
            lados = [(s, P)] + [(s.outro, P["D"])] * bool(s.outro)
            for k, x in (y for _, p in lados for y in p["med"].items()): a = r["faixas"].setdefault(k, [x, x]); a[0], a[1] = min(a[0], x), max(a[1], x)
            for k in ("cotovelo", "joelho", "tornozelo"):
                for x, p in lados:
                    if k in p["q"] and x.pelo_apoio(k): r["pelo_apoio"] = sorted({*r["pelo_apoio"], k})
                    elif k in p["q"]:
                        med = p["med"][k] + (p["q"].get("calcanhar", 0) if k == "tornozelo" else 0); d = abs(p["q"][k] - med)  # com calcanhar, o tornozelo da ficha e a inclinacao da canela
                        if k == "cotovelo" and x.mao_guia() and u not in x.us:  # a mao anda em linha reta: entre dois quadros-chave o cotovelo so nao pode sair da faixa deles
                            r["cotovelo_guiado"] = max(r.get("cotovelo_guiado", 0), round(d, 1)); i = int(np.searchsorted(x.us, u)); a, b = sorted(x.ang[k][i-1:i+1]); d = max(a - med, med - b, 0)
                        r["desvio_ficha"][k] = max(r["desvio_ficha"].get(k, 0), round(float(d), 1))
            if s.m["maos"].startswith("barra_"): equil = max(equil, abs(P["barra"][1] - (P["A"][1] - .06)))
        r["faixas"] = {k: [round(a, 1), round(b, 1)] for k, (a, b) in r["faixas"].items()}
        for k, (a, b) in dict(FAIXA, **({"punho": (-95, 80)} if "chao" in [x.m["maos"] for x, _ in lados] else {})).items():
            if k in r["faixas"] and (r["faixas"][k][0] < a - .5 or r["faixas"][k][1] > b + .5): r["fora"].append(k)
        if equil: r["barra_fora_do_meio_do_pe_mm"] = round(equil * 1000, 1)
        r["estica_mm"] = round(1000 * max((b - a for a, b in tam.values()), default=0), 1)
        r["ok"] = not r["fora"] and r["invasao_mm"] <= 12 and r["erro_contato_mm"] <= 5 and max(r["desvio_ficha"].values(), default=0) <= LIMITE_GRAUS and max(r["estica_mm"], r["trilho_mm"]) <= LIMITE_ALAVANCA * 1000 and all(r["longe_mm"]["%s/%s" % (a, b)] <= mm for a, b, mm, *_ in s.f.get("encosta", [])); return r
