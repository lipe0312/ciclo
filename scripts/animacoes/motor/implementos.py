# SPDX-License-Identifier: GPL-3.0-or-later
"""Implementos: formas simples (cilindro, caixa, cabo) em volta do boneco. Peca nova = uma funcao aqui + o nome em IMPLEMENTOS.
Cada funcao recebe (cena, pose) e devolve Pecas. cena.P0 e a pose inicial: o que e fixo no chao sai dela.
mao=1: a mao pode encostar. apoio=1: o corpo se apoia, afunda ate 22 mm."""
from boneco import *
I = np.eye(3); LADOS = (np.array([1, 1, 1]), np.array([-1, 1, 1]))

class Pecas(list):
    def cil(o, a, b, r, mat, **k): o.append(dict(t="cil", a=np.asarray(a, float), b=np.asarray(b, float), r=r, mat=mat, **k))
    def cx(o, c, R, h, mat, **k): o.append(dict(t="cx", c=np.asarray(c, float), R=np.asarray(R, float), h=np.asarray(h, float), mat=mat, **k))
    def barra(o, C, L, an):
        """barra longa com anilhas: L = meia barra, an = (raio, espessura) de cada anilha"""
        o.cil(C - X * L, C + X * L, .0135, "metal", mao=1)
        for sg in (-1, 1):
            x = L - .19; o.cil(C + sg * X * (x - .014), C + sg * X * x, .026, "metal")
            for R, e in an: o.cil(C + sg * X * (x + .002), C + sg * X * (x + e), R, "borracha"); x += e + .002
            o.cil(C + sg * X * x, C + sg * X * L, .023, "metal")
    def cabo(o, a, b, top):
        """cabo e roldana"""
        o.append(dict(t="cabo", a=a, b=b, r=.0045, mat="cabo")); o.cil(top - X * .012, top + X * .012, .048, "borracha")
    def torre(o, yb, top):
        """coluna da polia alta com o braco que segura a roldana"""
        zt = top[2]; o.cx([0, yb, (zt + .10) / 2], I, [.045, .035, (zt + .10) / 2], "estrutura"); o.cx([0, yb, .016], I, [.26, .10, .016], "estrutura"); o.cx([0, (yb + top[1]) / 2, zt + .065], I, [.028, abs(yb - top[1]) / 2 + .035, .022], "estrutura")

def meio(P): return P["G"] * [0, 1, 1]  # pegador no plano do meio do corpo

def halteres(s, P):
    o = Pecas()
    for k in LADOS:
        g, e = P["G"] * k, P["eixo_mao"] * k; o.cil(g - e * .068, g + e * .068, .0145, "metal", mao=1)
        for sg in (-1, 1): o.cil(g + sg * e * .066, g + sg * e * .098, .050, "borracha"); o.cil(g + sg * e * .098, g + sg * e * .122, .042, "borracha")
    return o
def barra_banco(s, P):
    o = Pecas(); o.barra(meio(P), .78, ((.175, .032), (.13, .022))); hb = s.m["assento_altura"]; cab = s.P0["Hn"]["head"][1] + .20; pes = .10; yc = (cab - pes) / 2
    o.cx([0, yc, hb - .035], I, [.145, (cab + pes) / 2, .035], "estofado", apoio=1); o.cx([0, yc, hb - .09], I, [.035, (cab + pes) / 2 - .06, .020], "estrutura")
    for y in (-pes + .14, cab - .14): o.cx([0, y, (hb - .10) / 2], I, [.03, .03, (hb - .10) / 2], "estrutura"); o.cx([0, y, .018], I, [.21, .03, .018], "estrutura")
    yr = s.P0["G"][1] + .125; zr = s.P0["G"][2] - .10
    for sg in (-1, 1): o.cx([sg * .50, yr, zr / 2], I, [.026, .026, zr / 2], "estrutura"); o.cx([sg * .50, yr, .018], I, [.03, .20, .018], "estrutura"); o.cx([sg * .50, yr - .035, zr - .045], I, [.022, .055, .012], "estrutura")
    return o
def barra_costas(s, P): o = Pecas(); o.barra(P["barra"], .80, ((.19, .034), (.15, .026))); return o
def polia_alta(s, P):
    o = Pecas(); C = meio(P); y = s.P0["G"][1] - .20; top = np.array([0, y + .13, 2.02]); cabo = C + Z * .05
    o.cil(C - X * .235, C + X * .235, .0135, "metal", mao=1); o.cil(C, cabo, .012, "metal"); o.cabo(cabo, top - Z * .045, top); o.torre(y - .06, top); return o
def polia_puxada(s, P):
    o = Pecas(); C = meio(P); top = np.array([0, s.P0["G"][1] - .01, s.P0["G"][2] + .30]); cabo = C + Z * .06; yb = -.74
    o.cil(C - X * .37, C + X * .37, .0135, "metal", mao=1)
    for k in LADOS: o.cil((C + X * .37) * k, (C + X * .37 + np.array([.10, 0, -.055])) * k, .0135, "metal", mao=1)
    o.cil(C, cabo, .012, "metal"); o.cabo(cabo, top - Z * .045, top); o.torre(yb, top)
    h = s.m["assento_altura"]; o.cx([0, 0, h - .03], I, [.17, .17, .03], "estofado", apoio=1); o.cx([0, 0, (h - .06) / 2], I, [.035, .035, (h - .06) / 2], "estrutura"); o.cx([0, yb / 2, .016], I, [.035, abs(yb) / 2, .016], "estrutura")
    # rolo encostado em cima das coxas
    H0 = s.P0["Q"]; m0 = H0 + (s.P0["K"] - H0) * .74; v = s.v0; co = (np.abs(v[:, 1] - m0[1]) < .03) & (np.abs(np.abs(v[:, 0]) - m0[0]) < .07) & (v[:, 2] < .9) & (v[:, 2] > .4); zc = v[co, 2].max() + .046
    o.cil([-.24, m0[1], zc], [.24, m0[1], zc], .050, "estofado", apoio=1); o.cx([0, (m0[1] + yb) / 2, zc], I, [.018, abs(m0[1] - yb) / 2, .018], "estrutura"); return o
def polia_baixa(s, P):
    o = Pecas(); G = P["G"]; A = s.P0["pe"]["tor"]; zt = s.P0["G"][2] - .02; top = np.array([0, A[1] - .19, zt]); cabo = meio(P) - Y * .075; yb = top[1] - .10; o.cabo(cabo, top + Y * .045, top)
    for k in LADOS: o.cil((G + Z * .062) * k, (G - Z * .062) * k, .0135, "metal", mao=1); o.cil((G + Z * .055) * k, cabo, .007, "metal", mao=1); o.cil((G - Z * .055) * k, cabo, .007, "metal", mao=1)
    h = s.m["assento_altura"]; o.cx([0, .02, h - .03], I, [.15, .22, .03], "estofado", apoio=1); o.cx([0, (A[1] + .1) / 2, h - .10], I, [.035, abs(A[1]) / 2 + .16, .03], "estrutura"); o.cx([0, .14, (h - .1) / 2], I, [.03, .03, (h - .1) / 2], "estrutura"); o.cx([0, .14, .016], I, [.2, .03, .016], "estrutura")
    fd = nrm(s.P0["pe"]["frente"] * [0, 1, 1]); n = np.cross(X, fd); n0 = n if n @ nrm(s.P0["pe"]["cima"]) > 0 else -n; cc = A - n0 * s.c.tor[2] - n0 * .012 + fd * .06; cc[0] = 0
    o.cx(cc, np.stack([X, fd, n], 1), [.21, .14, .010], "estrutura", apoio=1); o.cx([0, yb, (zt + .35) / 2], I, [.045, .035, (zt + .35) / 2], "estrutura"); o.cx([0, yb, .016], I, [.24, .06, .016], "estrutura"); o.cx([0, (yb + top[1]) / 2, zt], I, [.02, abs(yb - top[1]) / 2, .02], "estrutura"); return o
def leg_press(s, P):
    o = Pecas()
    T = P["T"]; up, tras, r0 = T @ Z, T @ Y, P["raiz"]; Re = np.stack([X, tras, up], 1); o.cx(r0 + tras * (s.enc + .028) + up * .28, Re, [.20, .035, .40], "estofado", apoio=1)
    o.cx(r0 + up * .70 + tras * (s.enc + .010), Re, [.12, .035, .11], "estofado", apoio=1); o.cx(r0 - up * (s.ass + .010) - tras * .02, Re, [.20, .15, .032], "estofado", apoio=1)
    A = P["A"]; tt = np.radians(s.m["trilho"]); dr = np.array([0, -np.cos(tt), np.sin(tt)]); tr = np.array([0, np.sin(tt), np.cos(tt)]); Ri = rot(X, s.m.get("placa_inclina", 0)); tp, np_ = Ri @ tr, Ri @ dr; Rp = np.stack([X, tp, np_], 1); pl = A * [0, 1, 1] + np_ * (s.c.tor[2] + .014) + tp * .05; o.cx(pl, Rp, [.27, .20, .014], "estrutura", apoio=1)
    for sg in (-1, 1):
        o.cil(pl + sg * X * .27 + dr * .03, pl + sg * X * .50 + dr * .03, .022, "metal"); o.cil(pl + sg * X * .34 + dr * .03, pl + sg * X * .40 + dr * .03, .15, "borracha")
        p0 = s.P0["A"] * [0, 1, 1] + dr * (s.c.tor[2] + .20) - tr * .10 + sg * X * .235; e = p0 - dr * p0[2] / dr[2]; e = p0 - dr * min((p0[2] - .03) / dr[2], .98); o.cil(e, p0, .020, "metal"); o.cil([p0[0], p0[1], .0], p0, .020, "estrutura"); o.cil([e[0], e[1], .0], e, .020, "estrutura")
        al = P["alca"] * [sg, 1, 1]; o.cil(al - tras * .075, al + tras * .10, .0135, "metal", mao=1); o.cx(al * [0, 1, 1] + sg * X * .2425 + tras * .10, Re, [.055, .012, .012], "estrutura"); pb = r0 + tras * (s.enc + .075) + up * .30; o.cx([sg * .15, pb[1], pb[2] / 2], I, [.022, .022, pb[2] / 2], "estrutura"); pa = r0 - up * (s.ass + .05); o.cx([sg * .15, pa[1], pa[2] / 2], I, [.022, .022, pa[2] / 2], "estrutura")
    pb = r0 + tras * (s.enc + .075) + up * .30; pf = s.P0["A"][1] - .16; o.cx([0, (pb[1] + pf) / 2, .018], I, [.05, abs(pb[1] - pf) / 2 + .06, .018], "estrutura"); o.cx([0, pb[1], .018], I, [.24, .05, .018], "estrutura"); o.cx([0, pf, .018], I, [.27, .05, .018], "estrutura")
    return o
def maquina_panturrilha(s, P):
    o = Pecas()
    h = s.m["bloco_altura"]; o.cx([0, -.13, h / 2], I, [.24, .155, h / 2], "estrutura", apoio=1); o.cx([0, -.13, h + .001], I, [.235, .15, .003], "borracha", apoio=1); S, T = P["S"], P["T"]; v = s.v0; S0 = s.P0["S"]; x = .150; co = (np.abs(np.abs(v[:, 0]) - x) < .03) & (np.abs(v[:, 1] - S0[1]) < .05) & (v[:, 2] < S0[2] + .12); zc = S[2] + (v[co, 2].max() - S0[2]) + .036
    for sg in (-1, 1):
        o.cx([sg * x, S[1] - .01, zc], I, [.052, .105, .036], "estofado", apoio=1); al = P["alca"] * [sg, 1, 1]; o.cil(al + Z * .07, al - Z * .07, .0135, "metal", mao=1); o.cil(al + Z * .065, [sg * x, S[1] - .10, zc + .01], .012, "metal", mao=1)
    zz = zc + .02; o.cx([0, S[1] - .165, zz], I, [.205, .022, .022], "estrutura"); o.cx([0, -.44, 1.0], I, [.04, .04, 1.0], "estrutura"); o.cx([0, (S[1] - .165 - .44) / 2, zz], I, [.024, abs(S[1] - .165 + .44) / 2, .022], "estrutura"); o.cx([0, -.44, .016], I, [.26, .10, .016], "estrutura"); o.cx([0, -.30, .03], I, [.04, .14, .03], "estrutura")
    return o
def colchonete(s, P): o = Pecas(); y = s.cache["mao"][1]; o.cx([0, y / 2 - .02, -.006], I, [.42, abs(y) / 2 + .30, .006], "estofado", apoio=1); return o

IMPLEMENTOS = {f.__name__: f for f in (halteres, barra_banco, barra_costas, polia_alta, polia_puxada, polia_baixa, leg_press, maquina_panturrilha, colchonete)}
