# SPDX-License-Identifier: GPL-3.0-or-later
"""Boneco parametrico, so numpy (sem bpy): angulos anatomicos -> pose -> malha, regioes de musculo e medidas.
Convencoes: X = esquerda do boneco, -Y = frente, Z = cima; metros e graus. Calcula o lado esquerdo e espelha."""
import os, numpy as np
AQUI = os.path.dirname(os.path.abspath(__file__)); SAIDA = os.path.join(os.path.dirname(AQUI), ".saida")
X, Y, Z = np.eye(3); FR = -Y; M = np.diag([-1., 1, 1])

def nrm(v): return np.asarray(v, float) / max(np.linalg.norm(v), 1e-12)
def fr(d, f): d = nrm(d); f = nrm(f - d * (f @ d)); return np.stack([d, f, np.cross(d, f)], 1)
def rot(ax, g):
    a = nrm(ax); t = np.radians(g); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
def rmin(a, b):
    a, b = nrm(a), nrm(b); c = np.cross(a, b); s = np.linalg.norm(c)
    return np.eye(3) if s < 1e-9 else rot(c, np.degrees(np.arctan2(s, a @ b)))
def ang(a, b): return float(np.degrees(np.arccos(np.clip(nrm(a) @ nrm(b), -1, 1))))
def torcao(Q, d):
    """angulo de giro de Q em torno de d, tirado o balanco"""
    u = nrm(np.cross(d, X if abs(d @ X) < .8 else Z)); w = rmin(Q @ d, d) @ Q @ u
    return float(np.degrees(np.arctan2(np.cross(u, w) @ d, u @ w)))
def quat(R):
    K = np.array([[R[0,0]-R[1,1]-R[2,2],0,0,0],[R[0,1]+R[1,0],R[1,1]-R[0,0]-R[2,2],0,0],[R[0,2]+R[2,0],R[1,2]+R[2,1],R[2,2]-R[0,0]-R[1,1],0],
                  [R[2,1]-R[1,2],R[0,2]-R[2,0],R[1,0]-R[0,1],R[0,0]+R[1,1]+R[2,2]]]) / 3
    w, v = np.linalg.eigh(K); q = v[[3,0,1,2], np.argmax(w)]; return q if q[0] >= 0 else -q
def meio(Ra, Rb, k):
    Q = Rb @ Ra.T; c = np.clip((np.trace(Q) - 1) / 2, -1, 1); t = np.degrees(np.arccos(c))
    ax = np.array([Q[2,1]-Q[1,2], Q[0,2]-Q[2,0], Q[1,0]-Q[0,1]])
    return Ra if t < 1e-6 else rot(ax, t * k) @ Ra

class Corpo:
    def __init__(s):
        z = np.load(os.path.join(SAIDA, "corpo.npz")); s.ossos = [str(b) for b in z["ossos"]]; s.i = {b: k for k, b in enumerate(s.ossos)}
        s.pai = z["pai"]; s.cab = z["cab"].copy(); s.v = z["v"]; s.f = z["f"]; s.w = z["w"]
        for b, k in s.i.items():  # juntas perfeitamente simetricas
            if b.endswith(".R"): s.cab[k] = M @ s.cab[s.i[b[:-2] + ".L"]]
        s.ordem = []  # do pai para o filho (o arquivo nao garante essa ordem)
        while len(s.ordem) < len(s.ossos): s.ordem += [k for k in range(len(s.ossos)) if k not in s.ordem and (s.pai[k] < 0 or s.pai[k] in s.ordem)]
        s._cabeca(); s.n = len(s.v)
        c = s.c = lambda b: s.cab[s.i[b]]
        s.omb, s.cot, s.pul = c("upperarm01.L"), c("lowerarm01.L"), c("wrist.L")
        s.L1, s.L2 = np.linalg.norm(s.cot - s.omb), np.linalg.norm(s.pul - s.cot)
        d1, d2 = nrm(s.cot - s.omb), nrm(s.pul - s.cot); el0 = np.radians(ang(d1, d2)); f1 = nrm(d2 - d1 * (d1 @ d2))
        s.d1r = d1; s.Fua = fr(d1, f1); s.Ffa = fr(d2, -np.sin(el0) * d1 + np.cos(el0) * f1)
        k3 = c("finger3-1.L"); dh = nrm(k3 - s.pul); a = c("finger5-1.L") - c("finger2-1.L"); a = nrm(a - dh * (a @ dh)); s.nr = np.cross(a, dh); s.Fh = fr(dh, s.nr)
        s.pegar = lambda fundo=.86: s.Fh.T @ ((k3 - s.pul) * fundo + s.nr * .030); s.garra = s.pegar()  # centro do pegador, no referencial da mao
        s.palma = s.Fh.T @ ((k3 - s.pul) * .55 + s.nr * .024)      # apoio da palma no chao
        # polegar fechado em volta do pegador: para onde aponta cada falange, no referencial da mao (dh, palma, indicador->minimo)
        s.polegar = [nrm(np.stack([dh, s.nr, a], 1) @ v) for v in np.array([(18, 28, -15), (26, 19, 10), (22, 1, 8)], float)]
        s.qua, s.joe, s.tor = c("upperleg01.L"), c("lowerleg01.L"), c("foot.L"); s.L3, s.L4 = np.linalg.norm(s.joe - s.qua), np.linalg.norm(s.tor - s.joe)
        tb = np.mean([c("toe%d-1.L" % k) for k in (1, 2, 3, 4)], 0); s.dedo = tb; pf = tb - s.tor; pf[2] = 0; s.pfr = nrm(pf)
        s.d3r = nrm(s.joe - s.qua); s.Fco = fr(s.d3r, s.pfr); s.Fca = fr(s.tor - s.joe, s.pfr); s.Fpe = fr(s.pfr, Z)
        # vizinhanca para a suavizacao que preserva volume (delta mush)
        ar = np.concatenate([s.f[:, [0, 1]], s.f[:, [1, 2]], s.f[:, [2, 3]], s.f[:, [3, 0]]]); ar = np.unique(np.sort(ar, 1), axis=0); ar = ar[ar[:, 0] != ar[:, 1]]
        e = np.concatenate([ar, ar[:, ::-1]]); e = e[np.lexsort((e[:, 1], e[:, 0]))]; cnt = np.bincount(e[:, 0], minlength=s.n); mx = cnt.max()
        s.nb = np.zeros((s.n, mx), int); s.nm = np.zeros((s.n, mx, 1)); ini = np.concatenate([[0], np.cumsum(cnt)[:-1]]); p = np.arange(len(e)) - ini[e[:, 0]]
        s.nb[e[:, 0], p] = e[:, 1]; s.nm[e[:, 0], p, 0] = 1; s.nc = np.maximum(cnt, 1)[:, None]
        s.livre = (np.arange(s.n) < s.n0)[:, None]; s.delta = s.v - s.suave(s.v); s.nor = s.normais(s.v)
        # axila: quanto cada vertice que tambem e do tronco pode largar o braco (0..1, alisado para nao serrilhar)
        s.tronco_w = s.w * np.array([o.startswith(("spine", "breast")) for o in s.ossos]); k = np.clip(s.tronco_w.sum(1) / .15, 0, 1)
        s.axila = s.suave((k * k * (3 - 2 * k))[:, None], 20)[:, 0]
    def _cabeca(s):
        """cabeca lisa, sem rosto: ovoide com queixo levemente mais estreito, presa ao osso 'head'"""
        s.n0 = len(s.v); nu, nv = 48, 32; c = np.array([0, -.050, 1.620]); r = np.array([.0745, .0955, .1165]) * .985; pts = []  # preenche por dentro o que a projecao deixou aberto
        for j in range(nv + 1):
            t = np.pi * j / nv
            for k in range(nu):
                p = 2 * np.pi * k / nu; x, y, z = np.sin(t) * np.cos(p), np.sin(t) * np.sin(p), np.cos(t); q = max(0, -z)
                pts.append(c + r * [x * (1 - .30 * q ** 1.5), y * (1 - .18 * q) - .20 * q ** 1.6, z])
        b = s.n0; F = [[b + j*nu + k, b + (j+1)*nu + k, b + (j+1)*nu + (k+1) % nu, b + j*nu + (k+1) % nu] for j in range(nv) for k in range(nu)]
        s.v = np.vstack([s.v, pts]); s.f = np.vstack([s.f, F]); w = np.zeros((len(pts), s.w.shape[1]), s.w.dtype); w[:, s.i["head"]] = 1; s.w = np.vstack([s.w, w])
    def suave(s, v, n=6):
        for _ in range(n): v = np.where(s.livre, .5 * v + .5 * (v[s.nb] * s.nm).sum(1) / s.nc, v)
        return v
    def normais(s, v):
        a, b, c, d = (v[s.f[:, k]] for k in range(4)); n = np.cross(c - a, d - b); o = np.zeros_like(v)
        for k in range(4): np.add.at(o, s.f[:, k], n)
        return o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-12)

    # ---------- pose ----------
    def braco_fk(s, T, S, q):
        up, la, fre = T @ Z, T @ X, T @ FR; a, p = np.radians(q["ombro_abducao"]), np.radians(q["ombro_plano"])
        d = -np.cos(a) * up + np.sin(a) * (np.cos(p) * la + np.sin(p) * fre); f = rot(d, q.get("ombro_rotacao", 0)) @ rmin(-up, d) @ fre
        e = np.radians(q["cotovelo"]); d2 = np.cos(e) * d + np.sin(e) * f; f2 = -np.sin(e) * d + np.cos(e) * f; E = S + s.L1 * d
        pr = np.radians(q.get("pronacao", 90)); n = np.cos(pr) * f2 + np.sin(pr) * np.cross(d2, f2); w = np.radians(q.get("punho", 0))
        return dict(d=d, f=f, d2=d2, f2=f2, E=E, W=E + s.L2 * d2, dh=np.cos(w) * d2 + np.sin(w) * n, nh=-np.sin(w) * d2 + np.cos(w) * n)
    @staticmethod
    def ik(A, B, l1, l2, polo):
        v = B - A; D = min(np.linalg.norm(v), (l1 + l2) * .9995); u = nrm(v); p = nrm(polo - u * (polo @ u)); x = (l1*l1 - l2*l2 + D*D) / (2 * D)
        E = A + u * x + p * np.sqrt(max(l1*l1 - x*x, 0)); return E, A + u * D
    def braco_ik(s, S, G, eixo, polo, punho=0, dmao=None, ponto=None):
        """mao presa: G = centro do pegador; eixo = indicador->minimo; punho>0 flete, <0 estende"""
        g = s.garra if ponto is None else ponto; A = nrm(eixo); d2 = nrm(G - S)
        for _ in range(12):
            dh = d2 - A * (d2 @ A); dh = nrm(dh) if dmao is None else nrm(dmao - A * (dmao @ A)); n = np.cross(A, dh)
            if dmao is None and punho: w = np.radians(punho); dh, n = np.cos(w) * dh + np.sin(w) * n, -np.sin(w) * dh + np.cos(w) * n
            W = G - fr(dh, n) @ g; E, W2 = s.ik(S, W, s.L1, s.L2, polo); d2 = nrm(W2 - E)
        d = nrm(E - S); pp = nrm(polo - d * (polo @ d)); e = np.radians(ang(d, d2)); f = -pp
        if e > .02: f = nrm(d2 - d * (d @ d2))
        return dict(d=d, f=f, d2=d2, f2=-np.sin(e) * d + np.cos(e) * f, E=E, W=W2, dh=dh, nh=n, erro=float(np.linalg.norm(W2 - W)))
    def tronco(s, q, raiz):
        """R e posicao das juntas do tronco; raiz = posicao da junta da bacia"""
        R, H = {}, {}; R["root"] = rot(X, q["tronco"]); H["root"] = np.asarray(raiz, float); lo, to, pe = q.get("lombar", 0), q.get("toracica", 0), q.get("pescoco", 0)
        inc = {"spine05": .35*lo, "spine04": .35*lo, "spine03": .3*lo, "spine02": .5*to, "spine01": .5*to, "neck01": .3*pe, "neck02": .25*pe, "neck03": .25*pe, "head": .2*pe}
        gi, la = q.get("giro", 0), q.get("lateral", 0)  # giro no eixo da coluna e dobra para o lado (+ = esquerda), mais no alto que na lombar
        parte = {"spine05": (.12, .2), "spine04": (.16, .2), "spine03": (.2, .2), "spine02": (.26, .2), "spine01": (.26, .2)}
        for b in ("spine05","spine04","spine03","spine02","spine01","neck01","neck02","neck03","head"):
            p = s.ossos[s.pai[s.i[b]]]; H[b] = H[p] + R[p] @ (s.c(b) - s.c(p)); R[b] = rot(X, inc[b]) @ R[p]
            if gi or la: t, l = parte.get(b, (0, 0)); R[b] = R[p] @ rot(Y, la * l) @ rot(Z, gi * t) @ rot(X, inc[b])  # torto, a coluna dobra no eixo dela
        T = R["spine01"]; R["clavicle.L"] = rot(T @ FR, q.get("escapula_elevacao", 0)) @ rot(T @ Z, q.get("escapula_retracao", 0)) @ T
        H["clavicle.L"] = H["spine01"] + T @ (s.c("clavicle.L") - s.c("spine01")); S = H["clavicle.L"] + R["clavicle.L"] @ (s.omb - s.c("clavicle.L"))
        Q = H["root"] + R["root"] @ (s.qua - s.c("root")); return R, H, T, S, Q
    def pose(s, q, raiz, braco, pe, joelho_polo, dedos="garra"):
        """braco: funcao(T,S,H,R)->dict do braco; pe: dict(tor=tornozelo, frente, cima, dedo_R opcional)"""
        R, H, T, S, Q = s.tronco(q, raiz); b = braco(T, S, H, R); C = R["clavicle.L"]
        Rua = fr(b["d"], b["f"]) @ s.Fua.T; Rsw = rmin(T @ s.d1r, b["d"]) @ T; tu = torcao(Rua @ Rsw.T, b["d"])
        R["upperarm01.L"] = rot(b["d"], .45 * tu) @ Rsw; R["upperarm02.L"] = Rua; H["upperarm01.L"] = S; H["upperarm02.L"] = S + b["d"] * np.linalg.norm(s.c("upperarm02.L") - s.omb)
        R["shoulder01.L"] = meio(C, R["upperarm01.L"], .38); H["shoulder01.L"] = H["clavicle.L"] + C @ (s.c("shoulder01.L") - s.c("clavicle.L"))
        Rfa = fr(b["d2"], b["f2"]) @ s.Ffa.T; Rh = fr(b["dh"], b["nh"]) @ s.Fh.T; tf = torcao(Rh @ Rfa.T, b["d2"])
        R["lowerarm01.L"] = rot(b["d2"], .3 * tf) @ Rfa; R["lowerarm02.L"] = rot(b["d2"], .78 * tf) @ Rfa; R["wrist.L"] = Rh
        H["lowerarm01.L"] = b["E"]; H["lowerarm02.L"] = b["E"] + b["d2"] * np.linalg.norm(s.c("lowerarm02.L") - s.cot); H["wrist.L"] = b["W"]
        K, A = s.ik(Q, pe["tor"], s.L3, s.L4, joelho_polo); d3, d4 = nrm(K - Q), nrm(A - K); eixo = np.cross(A - Q, joelho_polo)  # eixo do joelho: a frente da coxa e da canela gira em volta dele e nunca vira para tras
        Rco = fr(d3, np.cross(eixo, d3)) @ s.Fco.T; Rsw = rmin(R["root"] @ s.d3r, d3) @ R["root"]; tc = torcao(Rco @ Rsw.T, d3)
        R["upperleg01.L"] = rot(d3, .5 * tc) @ Rsw; R["upperleg02.L"] = Rco; H["upperleg01.L"] = Q; H["upperleg02.L"] = Q + Rco @ (s.c("upperleg02.L") - s.qua)
        Rca = fr(d4, np.cross(eixo, d4)) @ s.Fca.T; Rpe = fr(pe["frente"], pe["cima"]) @ s.Fpe.T; tp = torcao(Rpe @ Rca.T, d4)
        giro = max(abs(tc), abs(torcao(Rca @ Rco.T, d4)))  # quanto a coxa torce na bacia, ou a canela na coxa
        R["lowerleg01.L"] = Rca; R["lowerleg02.L"] = rot(d4, .5 * tp) @ Rca; H["lowerleg01.L"] = K; H["lowerleg02.L"] = K + d4 * np.linalg.norm(s.c("lowerleg02.L") - s.joe); R["foot.L"] = Rpe; H["foot.L"] = A
        cur = {"garra": (62, 88, 50), "fechada": (62, 88, 50), "aberta": (4, 4, 2), "leve": (28, 34, 20)}[dedos]; tr = np.zeros((len(s.ossos), 3, 3)); th = np.zeros((len(s.ossos), 3))
        for k in s.ordem:
            nome = s.ossos[k]
            if nome.endswith(".R"): continue
            p = s.pai[k]
            if nome not in H: H[nome] = th[p] + tr[p] @ (s.cab[k] - s.cab[p])
            if nome not in R:
                R[nome] = tr[p]
                if nome.startswith("finger"):
                    dd, ph = int(nome[6]), int(nome[8]); fil = nome[:8] + str(ph + 1) + ".L"; v = s.c(fil) - s.c(nome) if fil in s.i else s.cab[k] - s.cab[p]
                    if dd > 1: R[nome] = rot(tr[p] @ np.cross(v, s.nr), cur[ph - 1]) @ tr[p]
                    elif dedos == "fechada": R[nome] = rmin(tr[p] @ v, Rh @ s.polegar[ph - 1]) @ tr[p]
                    elif dedos != "aberta": R[nome] = rot(tr[p] @ np.cross(v, s.nr + .35 * nrm(s.c("finger5-1.L") - s.c("finger2-1.L"))), (24, 34, 38)[ph - 1]) @ tr[p]
                if nome.startswith("toe") and "dedo_R" in pe: R[nome] = pe["dedo_R"] @ s.Fpe.T
            tr[k], th[k] = R[nome], H[nome]
        for k, nome in enumerate(s.ossos):
            if nome.endswith(".R"): j = s.i[nome[:-2] + ".L"]; tr[k] = M @ tr[j] @ M; th[k] = M @ th[j]
        fl = R["root"].T @ d3  # coxa no referencial da bacia
        med = dict(ombro_elevacao=ang(b["d"], -(T @ Z)), cotovelo=ang(b["d"], b["d2"]), punho=ang(b["d2"], b["dh"]) * (-1 if b["d2"] @ b["nh"] > 0 else 1),
                   pronacao=float(np.degrees(np.arctan2(b["nh"] @ np.cross(b["d2"], b["f2"]), b["nh"] @ b["f2"])) % 360),
                   quadril=float(np.degrees(np.arctan2(-fl[1], -fl[2]))), joelho=ang(d3, d4), torcao_perna=giro, tornozelo=90 - ang(-d4, pe["frente"]), tronco=q["tronco"], lombar=q.get("lombar", 0))
        return dict(R=tr, H=th, med=med, S=S, E=b["E"], W=b["W"], G=b["W"] + fr(b["dh"], b["nh"]) @ s.garra, eixo_mao=np.cross(b["dh"], b["nh"]), Fmao=fr(b["dh"], b["nh"]), K=K, A=A, Q=Q, T=T, Rn=R, Hn=H, erro=max(b.get("erro", 0), float(np.linalg.norm(A - pe["tor"]))))
    def pesos(s, P):
        """braco no alto (de 90 a 160 graus): a axila fica com o tronco em vez de estufar para o lado; o peso tirado do braco vai para os ossos do tronco"""
        w = s.w.copy(); total = s.tronco_w.sum(1); sai = np.zeros(s.n)
        for sinal, fim, lado in ((1, ".L", P), (-1, ".R", P["D"])):
            k = np.clip((lado["med"]["ombro_elevacao"] - 90) / 70, 0, 1); f = s.axila * (k * k * (3 - 2 * k)) * (s.v[:, 0] * sinal > 0) * (total > 1e-6)
            for j, o in enumerate(s.ossos):
                if o.startswith(("upperarm", "shoulder01")) and o.endswith(fim): sai += w[:, j] * f; w[:, j] *= 1 - f
        return w + s.tronco_w * (sai / np.maximum(total, 1e-6))[:, None]
    def malha(s, P):
        R, H = P["R"], P["H"]; w = s.pesos(P) if P.get("axila") else s.w; q = np.array([quat(r) for r in R]); t = H - np.einsum("bij,bj->bi", R, s.cab)
        qd = .5 * np.stack([-(t * q[:, 1:]).sum(1), *(q[:, :1] * t + np.cross(t, q[:, 1:])).T], 1)
        ref = q[np.argmax(w, 1)]; sg = np.where(ref @ q.T < 0, -1., 1.) * w; b0, be = sg @ q, sg @ qd; nn = np.linalg.norm(b0, axis=1, keepdims=True); b0 /= nn; be /= nn
        be -= b0 * (b0 * be).sum(1, keepdims=True)
        def gira(v): u = b0[:, 1:]; c = np.cross(u, v); return v + 2 * (b0[:, :1] * c + np.cross(u, c))
        tr = 2 * (b0[:, :1] * be[:, 1:] - be[:, :1] * b0[:, 1:] + np.cross(b0[:, 1:], be[:, 1:])); return s.suave(gira(s.v) + tr) + gira(s.delta)

    # ---------- regioes de musculo (mascaras 0..1 no corpo em repouso) ----------
    def regioes(s):
        v = s.v.copy(); lado = v[:, 0] >= 0; vm = v.copy(); vm[:, 0] = np.abs(v[:, 0]); n = s.nor.copy(); n[~lado, 0] *= -1; sm = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
        def peso(*p): return sum(s.w[:, k] for k, b in enumerate(s.ossos) if any(b.startswith(q) for q in p))
        wb = peso("upperarm", "lowerarm", "shoulder01"); wa = peso("upperarm"); wfa = peso("lowerarm"); wt = peso("spine", "breast", "clavicle", "shoulder01", "root", "pelvis"); wc = peso("upperleg"); wp = peso("lowerleg"); wm = peso("wrist", "metacarpal", "finger")
        def cil(A, B, f):  # coordenadas ao redor do osso: t ao longo, ang em volta (0 = f, + = para f x d)
            d = nrm(B - A); F = fr(d, f); r = vm - A; t = r @ d / np.linalg.norm(B - A); return t, np.degrees(np.arctan2(r @ F[:, 2], r @ F[:, 1])), np.linalg.norm(r - np.outer(r @ d, d), axis=1)
        def arco(a, c, l, b=9): x = np.abs((a - c + 180) % 360 - 180); return 1 - sm(x, l - b, l + b)
        def faixa(t, a, b, e=.05): return sm(t, a - e, a + e) * (1 - sm(t, b - e, b + e))
        def poli(pts, e=.010):  # distancia com sinal a um poligono em (|x|, z)
            q = vm[:, [0, 2]]; P = np.array(pts, float); d = np.full(len(q), 9.); ins = np.zeros(len(q), bool)
            for i in range(len(P)):
                a, b = P[i], P[(i + 1) % len(P)]; ab = b - a; h = np.clip(((q - a) @ ab) / (ab @ ab), 0, 1); d = np.minimum(d, np.linalg.norm(q - a - h[:, None] * ab, axis=1))
                c = (a[1] > q[:, 1]) != (b[1] > q[:, 1]); xi = a[0] + (q[:, 1] - a[1]) / (b[1] - a[1] if b[1] != a[1] else 1e-9) * (b[0] - a[0]); ins ^= c & (q[:, 0] < xi)
            return 1 - sm(np.where(ins, -d, d), -e, e)
        r = {}; so = lambda x: np.clip(x, 0, 1)
        # braco: referencia = para a frente; angulo + = lateral (lado esquerdo)
        fb = FR - s.d1r * (FR @ s.d1r); t, a, _ = cil(s.omb, s.cot, fb); sinal = 1 if fr(s.d1r, fb)[:, 2] @ X > 0 else -1; a = a * sinal; naoT = sm(wa, .35, .65) * (1 - sm(wm, .1, .3))
        larg = lambda t0, l0, t1, l1: np.interp(t, [t0, t1], [l0, l1])
        ombro = sm(wb, .30, .62) * (1 - sm(wfa, .2, .5))
        r["ombro_lat"] = ombro * faixa(t, -.60, .54, .05) * arco(a, 84, larg(-.05, 52, .60, 11), 7)
        r["ombro_ant"] = ombro * faixa(t, -.45, .44, .06) * arco(a, 14, larg(-.05, 30, .52, 8), 8) * (1 - r["ombro_lat"])
        r["ombro_post"] = ombro * faixa(t, -.45, .44, .06) * arco(a, 165, larg(-.05, 32, .52, 8), 8) * (1 - r["ombro_lat"])
        fus = np.sqrt(np.clip(np.sin(np.pi * np.clip((t - .20) / .78, 0, 1)), 0, 1))
        r["biceps"] = naoT * faixa(t, .25, .93, .05) * arco(a, -2, 20 + 34 * fus, 8)
        r["braquial"] = naoT * faixa(t, .52, .93, .05) * arco(a, 66, 15, 8) * (1 - r["biceps"])
        r["triceps_lateral"] = naoT * faixa(t, .20, .86, .06) * arco(a, 128, 12 + 30 * fus, 7)
        r["triceps_longa"] = naoT * faixa(t, .20, .88, .05) * arco(a, 207, 18 + 24 * fus, 8) * (1 - r["triceps_lateral"])
        tf, af, _ = cil(s.cot, s.pul, FR); r["antebraco"] = sm(wfa, .4, .7) * faixa(tf, .06, .62, .06)
        # cabecas: a longa do biceps fica por fora e a curta por dentro; no antebraco, frente = lado da palma
        r["biceps_longa"] = r["biceps"] * sm(a, -7, 3); r["biceps_curta"] = r["biceps"] * (1 - sm(a, -7, 3))
        r["triceps_medial"] = naoT * faixa(t, .56, .95, .04) * arco(a, 232, 30, 8)
        _, ap, _ = cil(s.cot, s.pul, s.nr); r["antebraco_frente"] = r["antebraco"] * arco(ap, 0, 82); r["antebraco_tras"] = r["antebraco"] * arco(ap, 180, 82)
        # tronco: poligonos vistos de frente e de costas
        fte, cst = sm(-n[:, 1], .02, .30), sm(n[:, 1], .02, .30); tr = sm(wt - wb * .0, .35, .6); semb = 1 - sm(wa, .30, .60)
        r["peito_medio"] = tr * semb * fte * poli([(.010, 1.352), (.085, 1.372), (.150, 1.362), (.196, 1.335), (.180, 1.272), (.145, 1.222), (.085, 1.200), (.012, 1.222)])
        r["peito_sup"] = tr * semb * fte * poli([(.012, 1.405), (.070, 1.412), (.165, 1.385), (.196, 1.340), (.150, 1.366), (.085, 1.376), (.010, 1.356)])
        lado2 = sm(n[:, 1], -.35, .05)
        r["dorsal"] = tr * semb * lado2 * poli([(.028, 1.215), (.090, 1.268), (.150, 1.300), (.215, 1.315), (.205, 1.230), (.175, 1.130), (.120, 1.045), (.055, .985), (.016, .985), (.016, 1.200)])
        r["costas_meio"] = tr * semb * cst * poli([(.004, 1.418), (.060, 1.410), (.120, 1.376), (.128, 1.318), (.086, 1.272), (.004, 1.190)])
        r["trapezio"] = tr * semb * sm(n[:, 1] + .8 * n[:, 2], .25, .6) * poli([(.004, 1.500), (.045, 1.500), (.075, 1.452), (.165, 1.420), (.120, 1.378), (.060, 1.412), (.004, 1.420)])
        r["lombar"] = tr * cst * poli([(.006, 1.170), (.052, 1.150), (.058, 1.020), (.040, .965), (.006, .965)])
        r["abdomen"] = tr * fte * poli([(.004, 1.205), (.070, 1.195), (.078, 1.080), (.055, .945), (.004, .915)])
        r["obliquos"] = tr * semb * (1 - sm(n[:, 1], .20, .55)) * (1 - r["dorsal"]) * poli([(.084, 1.195), (.180, 1.170), (.180, .985), (.120, .955), (.070, .965), (.090, 1.080)])
        g = vm - np.array([.088, .075, .885]); r["gluteo"] = sm(n[:, 1], -.10, .25) * (1 - sm(np.sqrt((g[:, 0] / .098)**2 + (g[:, 2] / .104)**2), .86, 1.08)) * sm(vm[:, 0], .004, .016)
        # perna: referencia = frente; angulo + = lateral
        d = nrm(s.joe - s.qua); t, a, _ = cil(s.qua, s.joe, FR); a = a * (1 if fr(d, FR)[:, 2] @ X > 0 else -1); pc = sm(wc, .35, .65)
        r["quad"] = pc * sm(t, .10, .26) * (1 - sm(t, .86, .94)) * arco(a, 14, np.interp(t, [.1, .35, .8, .95], [30, 72, 68, 44]), 9)
        r["isquio"] = pc * faixa(t, .26, .94, .05) * arco(a, 180, 52, 9); r["adutores"] = pc * faixa(t, .10, .60, .05) * arco(a, -92, np.interp(t, [.1, .6], [34, 14]), 9)
        d = nrm(s.tor - s.joe); t, a, _ = cil(s.joe, s.tor, FR); a = a * (1 if fr(d, FR)[:, 2] @ X > 0 else -1); fusp = np.sqrt(np.clip(np.sin(np.pi * np.clip((t + .02) / .66, 0, 1)), 0, 1))
        r["pant"] = sm(wp, .4, .7) * faixa(t, .06, .56, .05) * arco(a, 180, 24 + 58 * fusp, 9)
        for k in r: r[k] = so(r[k]); r[k][s.n0:] = 0
        return r
