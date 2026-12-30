# SPDX-License-Identifier: GPL-3.0-or-later
"""Implementos: formas simples (cilindro, caixa, cabo) em volta do boneco. Peca nova = uma funcao aqui + o nome em IMPLEMENTOS.
Cada funcao recebe (cena, pose, opcoes da ficha) e devolve Pecas. cena.P0 e a pose inicial: o que e fixo no chao sai dela.
A ficha pode juntar varios: "implemento": {"halteres": {}, "banco": {"encosto": 45}}. As opcoes de cada um estao no texto da funcao.
mao=1: a mao pode encostar. apoio=1: o corpo se apoia, afunda ate 22 mm. t="cabo" estica entre dois pontos. fundo=1: a camera nao enquadra."""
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
    def liga(o, a, b, r, mat, **k): o.append(dict(t="cabo", a=np.asarray(a, float), b=np.asarray(b, float), r=r, mat=mat, **k))
    def suporte(o, g):
        """as duas colunas que guardam a barra, atras das maos g"""
        yr = g[1] + .125; zr = g[2] - .10
        for sg in (-1, 1): o.cx([sg * .50, yr, zr / 2], I, [.026, .026, zr / 2], "estrutura"); o.cx([sg * .50, yr, .018], I, [.03, .20, .018], "estrutura"); o.cx([sg * .50, yr - .035, zr - .045], I, [.022, .055, .012], "estrutura")
    def poste(o, x, y, z, l=.03):
        """coluna do chao ate z, com pe"""
        o.cx([x, y, z / 2], I, [l, l, z / 2], "estrutura"); o.cx([x, y, .016], I, [.16, .04, .016], "estrutura")
    def tronco(o, s, face, comp=.38, sobe=.28):
        """almofada encostada no tronco parado. face: "costas", "peito" ou "lado" (o flanco direito, deitado de lado). Devolve o centro."""
        T = s.P0["T"]; flanco = face == "lado"; d = T @ {"costas": Y, "peito": -Y, "lado": -X}[face]; r0 = s.P0["raiz"]; meio_ = s.tr if flanco else s.tr & (np.abs(s.c.v[:, 0]) < .12)
        e = ((s.v0[meio_] - r0) @ d).max(); c = r0 + d * (e + .022) + T @ Z * sobe; o.cx(c, np.stack([T @ Y, d, T @ Z], 1) if flanco else T, [.15, .034, comp], "estofado", apoio=1); return c + d * .05
    def cabo(o, a, b, top):
        """cabo e roldana"""
        o.liga(a, b, .0045, "cabo"); o.cil(top - X * .012, top + X * .012, .048, "borracha")
    def torre(o, x, yb, top, alta):
        """coluna da polia com o braco que segura a roldana"""
        zt = top[2]; h, base, braco, z = ((zt + .10) / 2, .10, (.028, .035, .022), zt + .065) if alta else ((zt + .35) / 2, .06, (.02, 0, .02), zt)
        o.cx([x, yb, h], I, [.045, .035, h], "estrutura"); o.cx([x, yb, .016], I, [.26 if alta else .24, base, .016], "estrutura"); o.cx([x, (yb + top[1]) / 2, z], I, [braco[0], abs(yb - top[1]) / 2 + braco[1], braco[2]], "estrutura")

def meio(P): return P["G"] * [0, 1, 1]  # pegador no plano do meio do corpo
def lados(P): return ((P, LADOS[0]), (P["D"], LADOS[1]))  # cada mao ou pe com o seu espelho

def halteres(s, P, op):
    """um em cada mao. so: 1 = so na mao que trabalha. centro: 1 = um so, em pe, nas duas maos"""
    o = Pecas(); pega = [(P["G"] * k, P["eixo_mao"] * k) for P, k in lados(P)[:op.get("so", 2)]]
    if op.get("centro"): pega = [(meio(P) - Z * .036, Z)]
    for g, e in pega:
        o.cil(g - e * .068, g + e * .068, .0145, "metal", mao=1)
        for sg in (-1, 1): o.cil(g + sg * e * .066, g + sg * e * .098, .050, "borracha", **(dict(mao=1) if op.get("centro") else {})); o.cil(g + sg * e * .098, g + sg * e * .122, .042, "borracha")
    return o
def barra(s, P, op):
    """meia: metade do comprimento. anilhas: [raio, espessura] de cada. w: 1 = barra W. guiada: 1 = trilhos do Smith, com 2,05 m; acima de 1, a altura deles
    protecao: 1 = almofada no meio da barra (elevacao pelvica)"""
    o = Pecas(); C = P["barra"] if "barra" in P else meio(P); L, an = op["meia"], op["anilhas"]
    if op.get("w"):
        n = len(o); o.barra(C, L, an); g = P["G"]; e = P["eixo_mao"]; e = e * np.sign(e[0]); a, b = g - e * .05, g + e * .05; c = np.array([b[0] + .05, C[1], C[2]]); o[n] = dict(o[n], a=a * LADOS[1], b=a)
        for k in LADOS: o.cil(a * k, b * k, .0135, "metal", mao=1); o.cil(b * k, c * k, .0135, "metal", mao=1); o.cil(c * k, (C + X * L) * k, .0135, "metal")
    else: o.barra(C, L, an)
    if op.get("protecao"): o.cil(C - X * .17, C + X * .17, .044, "estofado", apoio=1)
    if op.get("guiada"):
        y = (s.P0["barra"] if "barra" in P else s.P0["G"])[1]; h = op["guiada"] if op["guiada"] > 1 else 2.05
        for x in (-.66, .66): o.cil([x, y, .03], [x, y, h], .016, "metal"); o.cil([x, y, C[2] - .05], [x, y, C[2] + .05], .034, "borracha"); o.poste(x, y + .10, h); o.cx([x, y + .05, h], I, [.03, .08, .02], "estrutura"); o.cx([x, y, .02], I, [.03, .30, .02], "estrutura")
        o.cx([0, y + .10, h], I, [.66, .02, .02], "estrutura")
    return o
def banco(s, P, op):
    """encosto: "costas", "peito" ou "lado" = almofada inclinada encostada no tronco; sem ele, banco reto. atravessado: y = banco reto de lado a lado, na frente do corpo. assento: 0 tira. suporte: 1 = apoio da barra, no banco reto ou inclinado. y: [de, ate] = banco reto nessa posicao
    rolos: 1 = prende as pernas no banco declinado, um rolo atras do joelho e outro na frente do tornozelo
    vao: com encosto, a almofada fica em duas colunas, a essa distancia do meio, para uma alavanca passar entre elas"""
    o = Pecas(); hb = op.get("altura") or s.m.get("assento_altura", .45)
    if "encosto" in op:
        c = o.tronco(s, op["encosto"], op.get("comp", .38), op.get("sobe", .28)); r0 = s.P0["raiz"]
        for x in ((-op["vao"], op["vao"]) if op.get("vao") else (c[0],)): o.poste(x, c[1], c[2] - .02)
        if op.get("rolos"):
            Q, K, A = (s.P0[n] for n in "QKA"); d3, d4 = nrm(K - Q), nrm(A - K); atras = nrm(d4 - d3 * (d3 @ d4)); peito = s.P0["pe"]["frente"]; peito = nrm(peito - d4 * (peito @ d4))
            a, b = K - d3 * .125 + atras * .107, A - d4 * .07 + peito * .09
            for p in (a, b): o.cil([-.23, p[1], p[2]], [.23, p[1], p[2]], .045, "estofado", apoio=1)
            m_ = (a + b) / 2 * [0, 1, 1]; v = (b - a) * [0, 1, 1]; z = nrm(v); o.cx(m_, np.stack([X, np.cross(z, X), z], 1), [.018, .018, np.linalg.norm(v) / 2], "estrutura")
            o.poste(0, a[1], a[2] - .02); o.poste(0, c[1], c[2] + .02); o.cx([0, (a[1] + c[1]) / 2, .02], I, [.03, abs(a[1] - c[1]) / 2, .02], "estrutura")
        if op.get("assento", 1): o.cx([0, r0[1] - .10, hb - .035], I, [.16, .19, .035], "estofado", apoio=1); o.cx([0, (r0[1] - .10 + c[1]) / 2, hb - .09], I, [.03, abs(c[1] - r0[1] + .10) / 2 + .1, .02], "estrutura"); o.poste(0, r0[1] - .18, hb - .07)
        if op.get("suporte"): o.suporte(s.P0["G"])
        return o
    if "atravessado" in op:
        y = op["atravessado"]; o.cx([0, y, hb - .035], I, [.45, .145, .035], "estofado", apoio=1); o.cx([0, y, hb - .09], I, [.39, .035, .020], "estrutura")
        for x in (-.31, .31): o.cx([x, y, (hb - .10) / 2], I, [.03, .03, (hb - .10) / 2], "estrutura"); o.cx([x, y, .018], I, [.03, .21, .018], "estrutura")
        return o
    y0, y1 = op.get("y") or (-.10, s.P0["Hn"]["head"][1] + .20); yc = (y1 + y0) / 2; m = (y1 - y0) / 2
    o.cx([0, yc, hb - .035], I, [.145, m, .035], "estofado", apoio=1); o.cx([0, yc, hb - .09], I, [.035, m - .06, .020], "estrutura")
    for y in (y0 + .14, y1 - .14): o.cx([0, y, (hb - .10) / 2], I, [.03, .03, (hb - .10) / 2], "estrutura"); o.cx([0, y, .018], I, [.21, .03, .018], "estrutura")
    if op.get("suporte"): o.suporte(s.P0["G"])
    return o
def scott(s, P, op):
    """almofada embaixo do braco, com coluna. comp: meio comprimento ao longo do braco. centro: onde fica, de 0 (ombro) a 1 (cotovelo). coluna: y dela quando precisa ficar longe das pernas; uma travessa liga a almofada"""
    o = Pecas(); S, E = s.P0["S"], s.P0["E"]; d = nrm((E - S) * [0, 1, 1]); n = np.cross(X, d); n = n if n[2] < 0 else -n; k = op.get("centro", .70); c = (S * (1 - k) + E * k) * [0, 1, 1] + n * .088; o.cx(c, np.stack([X, d, n], 1), [.27, op.get("comp", .15), .03], "estofado", apoio=1); z = c[2] + min((.03 - n[1] * y) / n[2] for y in (-.08, -.02)); y = op.get("coluna", c[1] - .05); o.poste(0, y, z)  # a coluna para na face de baixo
    if "coluna" in op: f = c[1] - .09; o.cx([0, (y + f) / 2, z - .022], I, [.03, abs(f - y) / 2 + .02, .022], "estrutura")
    return o
def elastico(s, P, op):
    """pisado: passa por baixo da sola e sobe por fora do pe
    entre: 1 = esticado de uma mao a outra; quando encosta no tronco, contorna o peito
    preso: [x, y, z] = uma ponta na mao que trabalha e a outra num poste parado nesse ponto"""
    o = Pecas(); v = s.v0
    if op.get("preso"):
        g, e, a = P["G"], P["eixo_mao"], np.array(op["preso"], float); o.liga(g, a, .007, "borracha"); o.cil(g - e * .055, g + e * .055, .0145, "metal", mao=1); o.poste(a[0], a[1], a[2] + .03, .025); o.cil(a - Z * .02, a + Z * .02, .034, "borracha"); return o
    if op.get("entre"):
        g, e = P["G"], P["eixo_mao"]; r = .007; tr = s.c.w[:, [k for k, n in enumerate(s.c.ossos) if n.startswith(("spine", "breast", "clavicle"))]].sum(1) > .6; t = v[tr & (np.abs(v[:, 2] - g[2]) < .015) & (np.abs(v[:, 0]) < .17)]
        pts = [(-g[0], g[1]), (g[0], g[1])] + [(x, y - r - .002) for x, y in t[:, :2] if abs(x) < g[0]]; casco = []  # o elastico visto de cima: a linha reta, empurrada para a frente pelo que ela pegaria
        for p in sorted(pts):
            while len(casco) > 1 and (casco[-1][0] - casco[-2][0]) * (p[1] - casco[-2][1]) - (casco[-1][1] - casco[-2][1]) * (p[0] - casco[-2][0]) <= 0: casco.pop()
            casco.append(p)
        xs = np.array([-1, -.6, -.34, -.22, -.11, 0, .11, .22, .34, .6, 1.]) * g[0]; no = [np.array([x, y, g[2]]) for x, y in zip(xs, np.interp(xs, *np.array(casco).T))]; no[0], no[-1] = g * LADOS[1], g
        for a, b in zip(no, no[1:]): o.liga(a, b, r, "borracha")
        for k in LADOS: o.cil((g - e * .05) * k, (g + e * .05) * k, .0155, "borracha", mao=1)
        return o
    A = s.P0["A"] + FR * .05; fora = v[(v[:, 0] > 0) & (v[:, 2] < .03) & (np.abs(v[:, 1] - A[1]) < .03), 0].max() + .006
    for p, k in lados(P): b = np.array([fora, A[1], .007]); o.liga(p["G"] * k, b * k, .007, "borracha", solto=1); o.cil(b * k, b * [0, 1, 1], .007, "borracha", solto=1); g, e = p["G"], p["eixo_mao"]; o.cil((g - e * .06) * k, (g + e * .06) * k, .0145, "metal", mao=1)
    return o
def degrau(s, P, op):
    """caixa ou step. y: centro; comp: metade da profundidade"""
    o = Pecas(); h = op["altura"]; o.cx([0, op["y"], h / 2 - .004], I, [.28, op["comp"], h / 2 - .004], "estrutura"); o.cx([0, op["y"], h - .004], I, [.275, op["comp"] - .005, .004], "borracha", apoio=1); return o
def barra_fixa(s, P, op):
    """paralela: 1 = duas barras para a frente (paralelas); senao, uma atravessada"""
    o = Pecas(); g = s.P0["G"]; h = g[2]
    if op.get("paralela"):
        for x in (-g[0], g[0]):
            o.cil([x, g[1] - .32, h], [x, g[1] + .32, h], .018, "metal", mao=1)
            for y in (-.28, .28): o.poste(x, g[1] + y, h - .01, .02)
        return o
    o.cil([-.64, g[1], h], [.64, g[1], h], .015, "metal", mao=1)
    for x in (-.64, .64): o.poste(x, g[1], h + .04)
    return o
def roda(s, P, op):
    o = Pecas(); C = meio(P); o.cil(C - X * .20, C + X * .20, .0135, "metal", mao=1); o.cil(C - X * .028, C + X * .028, op["raio"], "borracha"); return o
def polia(s, P, op):
    """acessorio: barra, barra_larga, corda, triangulo, alca (uma por mao; so: 1 = so a mao que trabalha) ou tornozeleira (no tornozelo da perna que trabalha).
    apoio_maos: 1 = com a tornozeleira, a barra da maquina em que as maos se apoiam, presa numa coluna que sobe ate elas.
    batente: "polegar" = na corda, a ponta solta sai do lado do polegar (corda que vem de baixo); sem ele, do lado do minimo.
    ponta: comprimento de cada lado da corda (17 cm sem ele; mais comprida quando a cabeca fica entre as maos).
    centro: 1 = com alca, um pegador so nas duas maos e a roldana onde "topo" disser, inclusive de lado.
    lado: 1 = com alca, a coluna fica por fora da roldana (quem puxa de lado). No triangulo, os punhos seguem "pegada.eixo" quando a ficha tem.
    topo: [x, y, z] da roldana; x so para a alca; y conta da mao parada (ou do pe, com de: "pe"); z e a altura, ou [dz] contando da mao. coluna: y da coluna."""
    o = Pecas(); tipo = op["acessorio"]; g0 = s.P0["G"]; x, y, z = op["topo"]; y += s.P0["pe"]["tor"][1] if op.get("de") == "pe" else g0[1]; z = g0[2] + z[0] if isinstance(z, list) else z
    top = np.array([x, y, z]); d = top - g0; alta = abs(d[2]) > abs(d[1]) and d[2] > 0; u = (Z * np.sign(d[2])) if abs(d[2]) > abs(d[1]) else Y * np.sign(d[1]); yb = op.get("coluna", y - (.19 if alta else .10)); C = meio(P)
    if op.get("centro"):
        v = nrm(top - C); an = C + v * .24; h = nrm((top - meio(s.P0)) * [1, 1, 0] + Y * 1e-6); R = np.stack([h, np.cross(Z, h), Z], 1); zt = top[2] + .065
        o.cil(C - Z * .095, C + Z * .095, .0145, "metal", mao=1)
        for sg in (-1, 1): o.liga(C + sg * Z * .09, an, .006, "borracha", mao=1)
        o.liga(an, top - v * .045, .0045, "cabo"); o.cil(top - R[:, 1] * .012, top + R[:, 1] * .012, .048, "borracha")
        col = top * [1, 1, 0] + h * .19; o.cx(col + Z * (zt + .035) / 2, R, [.035, .045, (zt + .035) / 2], "estrutura"); o.cx(col + Z * .016, R, [.10, .26, .016], "estrutura"); o.cx(top * [1, 1, 0] + h * .095 + Z * zt, R, [.11, .028, .022], "estrutura")
        return o
    if tipo == "tornozeleira":
        A = P["A"]; d = nrm(P["K"] - A); c = A + d * .045; o.cil(c - d * .028, c + d * .028, .047, "borracha", apoio=1); a = c + nrm(top - c) * .05
        o.liga(c, a, .007, "metal", solto=1); o.cabo(a, top - u * .045, top); o.torre(x, yb, top, alta)
        if op.get("apoio_maos"):
            g = g0; L = g[0] + .09; o.cil([-L, g[1], g[2]], [L, g[1], g[2]], .0145, "metal", mao=1); o.cx([x, yb, g[2] / 2], I, [.03, .025, g[2] / 2], "estrutura"); o.cx([x, (yb + g[1]) / 2, g[2]], I, [.022, abs(g[1] - yb) / 2, .018], "estrutura")
        return o
    if tipo == "alca":
        for p, k in lados(P)[:op.get("so", 2)]:
            g, e = p["G"], p["eixo_mao"]; v = nrm(top - g); an = g + v * .10; o.cil((g - e * .055) * k, (g + e * .055) * k, .0145, "metal", mao=1)
            for sg in (-1, 1): o.liga((g + sg * e * .05) * k, an * k, .006, "borracha", mao=1)
            if not op.get("lado"): o.cabo(an * k, (top - u * .045) * k, top * k); o.torre(x * k[0], yb, top, alta); continue
            t_, zt = top * k, top[2] + .065; col = t_ + X * .19 * k[0]; o.liga(an * k, (top - u * .045) * k, .0045, "cabo"); o.cil(t_ - Y * .012, t_ + Y * .012, .048, "borracha")
            o.cx([col[0], col[1], (zt + .035) / 2], I, [.035, .045, (zt + .035) / 2], "estrutura"); o.cx([col[0], col[1], .016], I, [.06, .26, .016], "estrutura"); o.cx([(col[0] + t_[0]) / 2, col[1], zt], I, [.11, .028, .022], "estrutura")
        return o
    if tipo == "corda":
        G, e = P["G"], P["eixo_mao"] * (-1 if op.get("batente") == "polegar" else 1); a = G - e * .05; fim = a * [0, 1, 1] + u * np.sqrt(max(op.get("ponta", .17) ** 2 - a[0] ** 2, .03 ** 2))  # cada ponta tem comprimento fixo: abrir a mao desce o no
        for k in LADOS: o.liga(fim, a * k, .011, "estofado", mao=1); o.liga(a * k, (G + e * .075) * k, .011, "estofado", mao=1); o.cil((G + e * .07) * k, (G + e * .095) * k, .021, "borracha", mao=1)
    elif tipo == "triangulo":
        G = P["G"]; e, v = Z, u
        if "eixo" in s.pegada or "eixo" in s.ang: e = nrm(P["eixo_mao"] * [0, 1, 1]); v = nrm(u - e * (u @ e))  # punhos no eixo da mao; o gancho fica a mesma distancia
        fim = C + v * .075
        for k in LADOS: o.cil((G + e * .062) * k, (G - e * .062) * k, .0135, "metal", mao=1); o.cil((G + e * .055) * k, fim, .007, "metal", mao=1); o.cil((G - e * .055) * k, fim, .007, "metal", mao=1)
    else:
        L, fim = (.37, C + u * .06) if tipo == "barra_larga" else (.235, C + u * .05); o.cil(C - X * L, C + X * L, .0135, "metal", mao=1); o.cil(C, fim, .012, "metal")
        if tipo == "barra_larga":
            for k in LADOS: o.cil((C + X * L) * k, (C + X * L + np.array([.10, 0, -.055])) * k, .0135, "metal", mao=1)
    o.cabo(fim, top - u * .045, top); o.torre(0, yb, top, alta); return o
def rolo_coxas(o, s, onde):
    """rolo encostado em cima das coxas; onde: de 0 (quadril) a 1 (joelho)"""
    H0 = s.P0["Q"]; m0 = H0 + (s.P0["K"] - H0) * onde; v = s.v0; co = (np.abs(v[:, 1] - m0[1]) < .03) & (np.abs(np.abs(v[:, 0]) - m0[0]) < .07) & (v[:, 2] < .9) & (v[:, 2] > .4); zc = v[co, 2].max() + .046
    o.cil([-.24, m0[1], zc], [.24, m0[1], zc], .050, "estofado", apoio=1); return m0, zc
def assento_puxada(s, P, op):
    """assento com o rolo que prende as coxas"""
    o = Pecas(); yb = -.74
    h = s.m["assento_altura"]; o.cx([0, 0, h - .03], I, [.17, .17, .03], "estofado", apoio=1); o.cx([0, 0, (h - .06) / 2], I, [.035, .035, (h - .06) / 2], "estrutura"); o.cx([0, yb / 2, .016], I, [.035, abs(yb) / 2, .016], "estrutura")
    m0, zc = rolo_coxas(o, s, .74); o.cx([0, (m0[1] + yb) / 2, zc], I, [.018, abs(m0[1] - yb) / 2, .018], "estrutura"); return o
def assento_remada(s, P, op):
    """banco comprido com a placa dos pes"""
    o = Pecas(); A = s.P0["pe"]["tor"]
    h = s.m["assento_altura"]; o.cx([0, .02, h - .03], I, [.15, .22, .03], "estofado", apoio=1); o.cx([0, (A[1] + .1) / 2, h - .10], I, [.035, abs(A[1]) / 2 + .16, .03], "estrutura"); o.cx([0, .14, (h - .1) / 2], I, [.03, .03, (h - .1) / 2], "estrutura"); o.cx([0, .14, .016], I, [.2, .03, .016], "estrutura")
    fd = nrm(s.P0["pe"]["frente"] * [0, 1, 1]); n = np.cross(X, fd); n0 = n if n @ nrm(s.P0["pe"]["cima"]) > 0 else -n; cc = A - n0 * s.c.tor[2] - n0 * .012 + fd * .06; cc[0] = 0
    o.cx(cc, np.stack([X, fd, n], 1), [.21, .14, .010], "estrutura", apoio=1); return o
def leg_press(s, P, op):
    o = Pecas()
    T = P["T"]; up, tras, r0 = T @ Z, T @ Y, P["raiz"]; Re = np.stack([X, tras, up], 1); o.cx(r0 + tras * (s.enc + .028) + up * .28, Re, [.20, .035, .40], "estofado", apoio=1)
    o.cx(r0 + up * .70 + tras * (s.enc + .010), Re, [.12, .035, .11], "estofado", apoio=1); o.cx(r0 - up * (s.ass + .010) - tras * .02, Re, [.20, .15, .032], "estofado", apoio=1)
    A = P["A"]; tt = np.radians(s.m["trilho"]); dr = np.array([0, -np.cos(tt), np.sin(tt)]); tr = np.array([0, np.sin(tt), np.cos(tt)]); Ri = rot(X, s.m.get("placa_inclina", 0)); tp, np_ = Ri @ tr, Ri @ dr; Rp = np.stack([X, tp, np_], 1); bola = P["pe"].get("bola"); pl = A * [0, 1, 1] + np_ * (s.c.tor[2] + .014) + tp * .05 if bola is None else bola * [0, 1, 1] + np_ * (s.c.dedo[2] + .014) + tp * .16  # panturrilha: so a ponta do pe na borda de baixo
    o.cx(pl, Rp, [.27, .20, .014], "estrutura", apoio=1)
    for sg in (-1, 1):
        pa_ = pl if bola is None else pl + tp * .14  # pino das anilhas: na panturrilha sobe, para nao esconder o pe
        o.cil(pa_ + sg * X * .27 + dr * .03, pa_ + sg * X * .50 + dr * .03, .022, "metal"); o.cil(pa_ + sg * X * .34 + dr * .03, pa_ + sg * X * .40 + dr * .03, .15, "borracha")
        p0 = s.P0["A"] * [0, 1, 1] + dr * (s.c.tor[2] + .20) - tr * (.10 if bola is None else .24) + sg * X * .235; e = p0 - dr * p0[2] / dr[2]; e = p0 - dr * min((p0[2] - .03) / dr[2], .98); o.cil(e, p0, .020, "metal"); o.cil([p0[0], p0[1], .0], p0, .020, "estrutura"); o.cil([e[0], e[1], .0], e, .020, "estrutura")
        if bola is not None: a = pl + sg * X * .235 + dr * .08; o.cil(a, a - tp * ((a - p0) @ tr / (tp @ tr)), .022, "estrutura"); o.cil(a, a - dr * .08, .022, "estrutura")  # os pes do carrinho ate o trilho, por tras da placa
        al = P["alca"] * [sg, 1, 1]; o.cil(al - tras * .075, al + tras * .10, .0135, "metal", mao=1); o.cx(al * [0, 1, 1] + sg * X * .2425 + tras * .10, Re, [.055, .012, .012], "estrutura"); pb = r0 + tras * (s.enc + .075) + up * .30; o.cx([sg * .15, pb[1], pb[2] / 2], I, [.022, .022, pb[2] / 2], "estrutura"); pa = r0 - up * (s.ass + .05); o.cx([sg * .15, pa[1], pa[2] / 2], I, [.022, .022, pa[2] / 2], "estrutura")
    pb = r0 + tras * (s.enc + .075) + up * .30; pf = s.P0["A"][1] - .16; o.cx([0, (pb[1] + pf) / 2, .018], I, [.05, abs(pb[1] - pf) / 2 + .06, .018], "estrutura"); o.cx([0, pb[1], .018], I, [.24, .05, .018], "estrutura"); o.cx([0, pf, .018], I, [.27, .05, .018], "estrutura")
    return o
def carrinho(s, P, op):
    """aparelho de carrinho em trilho inclinado (base "carrinho"): plataforma, trilhos e estrutura parados; encosto, ombreiras e pegadores sobem e descem com o corpo"""
    o = Pecas(); t = np.radians(s.m["trilho"]); corre = np.array([0, np.cos(t), np.sin(t)]); T, T0, r0, S = P["T"], s.P0["T"], s.P0["raiz"], P["S"]; up, tras = T @ Z, T @ Y
    o.tronco(s, "costas", .32, .22); o[-1]["c"] += P["raiz"] - r0; fundo = s.enc + .085  # fundo: do quadril ate o trilho, atras do encosto
    v = s.v0 - s.P0["S"]; co = (np.abs(np.abs(s.v0[:, 0]) - .15) < .025) & (np.abs(v @ (T0 @ Y)) < .05) & (v @ (T0 @ Z) < .13); h = (v[co] @ (T0 @ Z)).max() + .024  # ombreira em cima do ombro parado
    for sg in (-1, 1):
        om = np.array([sg * .15, S[1], S[2]]) + up * h; o.cx(om + tras * .01, T, [.048, .085, .030], "estofado", apoio=1)
        tb = np.array([sg * .15, 0, 0]) + (P["raiz"] + tras * fundo) * [0, 1, 1]; alto = tb + up * ((om - tb) @ up); o.cil(om + tras * .06, alto, .018, "estrutura"); o.cil(tb - up * .06, alto, .022, "estrutura")
        al = P["alca"] * [sg, 1, 1]; e = P["eixo_mao"] * [sg, 1, 1]; o.cil(al - e * .075, al + e * .075, .0135, "metal", mao=1); o.cil(al - e * .07, om - tras * .06, .012, "metal", mao=1)
        x = sg * .29; p0 = (r0 + T0 @ Y * fundo) * [0, 1, 1] + X * x; a, b = p0 + corre * ((.04 - p0[2]) / corre[2]), p0 + corre * .66
        for k in (.02, .46):
            eixo = p0 + corre * k + P["raiz"] - r0; o.cil(eixo - X * .03, eixo + X * .03, .045, "borracha", trilho=(a, b)); o.cil(eixo - X * sg * .03, eixo - X * sg * .14, .018, "estrutura")
        o.cil(a, b, .022, "metal"); o.poste(x, b[1], b[2], .022)
        o.cx([x, (a[1] + b[1]) / 2, .022], I, [.026, abs(b[1] - a[1]) / 2 + .03, .022], "estrutura")
    a = s.P0["pe"]; cima, fre = a["cima"] * [0, 1, 1], nrm(a["frente"] * [0, 1, 1]); c = a["tor"] * [0, 1, 1] - cima * s.c.tor[2] + fre * .06 - cima * .016; o.cx(c, np.stack([X, fre, cima], 1), [.34, .21, .016], "estrutura", apoio=1)
    b = (r0 + T0 @ Y * fundo) + corre * ((.04 - (r0 + T0 @ Y * fundo)[2]) / corre[2])
    for sg in (-1, 1):
        for k in (-.15, .15): p = c + fre * k; o.cx([sg * .29, p[1], (p[2] - .012) / 2], I, [.024, .024, (p[2] - .012) / 2], "estrutura")
        o.cx([sg * .29, (c[1] + b[1]) / 2, .022], I, [.026, abs(b[1] - c[1]) / 2 + .03, .022], "estrutura")
    return o
def maquina_panturrilha(s, P, op):
    """bloco dos pes e o peso: duas almofadas nos ombros com pegadores; em = "quadril" (burrinho), um rolo na base das costas, numa alavanca que gira atras"""
    o = Pecas()
    h = s.m["bloco_altura"]; o.cx([0, -.13, h / 2], I, [.24, .155, h / 2], "estrutura", apoio=1); o.cx([0, -.13, h + .001], I, [.235, .15, .003], "borracha", apoio=1)
    if op.get("em") == "quadril":
        R0, r0 = s.P0["Rn"]["root"], s.P0["raiz"]; v = s.v0; alto = v[(np.abs(v[:, 0]) < .08) & (np.abs(v[:, 1] - r0[1] + .03) < .03), 2].max(); c = P["raiz"] + P["Rn"]["root"] @ R0.T @ (np.array([0, r0[1] - .03, alto]) - r0)
        eixo = np.array([0, r0[1] + .72, alto + .05]); z = c[2] + .05; y = eixo[1] - np.sqrt(.72**2 - (z - eixo[2])**2); o.cil([-.25, y, z], [.25, y, z], .058, "estofado", apoio=1)
        for x in (-.25, .25): o.cil([x, y, z], [x, *eixo[1:]], .022, "estrutura"); o.cil([x - .03, *eixo[1:]], [x + .03, *eixo[1:]], .042, "borracha"); o.poste(x, eixo[1], eixo[2] - .03, .025)
        o.cil([-.25, *eixo[1:]], [.25, *eixo[1:]], .016, "metal"); return o
    S, T = P["S"], P["T"]; v = s.v0; S0 = s.P0["S"]; x = .150; co = (np.abs(np.abs(v[:, 0]) - x) < .03) & (np.abs(v[:, 1] - S0[1]) < .05) & (v[:, 2] < S0[2] + .12); zc = S[2] + (v[co, 2].max() - S0[2]) + .036
    for sg in (-1, 1):
        o.cx([sg * x, S[1] - .01, zc], I, [.052, .105, .036], "estofado", apoio=1); al = P["alca"] * [sg, 1, 1]; o.cil(al + Z * .07, al - Z * .07, .0135, "metal", mao=1); o.cil(al + Z * .065, [sg * x, S[1] - .10, zc + .01], .012, "metal", mao=1)
    zz = zc + .02; o.cx([0, S[1] - .165, zz], I, [.205, .022, .022], "estrutura"); o.cx([0, -.44, 1.0], I, [.04, .04, 1.0], "estrutura"); o.cx([0, (S[1] - .165 - .44) / 2, zz], I, [.024, abs(S[1] - .165 + .44) / 2, .022], "estrutura"); o.cx([0, -.44, .016], I, [.26, .10, .016], "estrutura"); o.cx([0, -.30, .03], I, [.04, .14, .03], "estrutura")
    return o
def maquina(s, P, op):
    """toda maquina de eixo. assento: "costas" ou "peito" = banco com encosto desse lado; "reto" = sem encosto; "deitado" = mesa de brucos; "nenhum" = so o braco.
    braco: em = canela, joelho, coxa (rolo em cima), mao ou cima; lado = 1 na frente ou por fora, -1 atras ou por dentro; eixo = joelho ou [x, y, z], onde ele gira.
    pegadas: 1 = pegadores ao lado do assento, para as maos "alca". trava: 1 = rolo parado em cima das coxas (flexora sentada).
    em = cima: braco que gira em pe, num eixo acima do ombro (voador e o inverso dele), com o pegador pendurado; eixo = a altura dele e nao ha lado.
    pegadas: 1 = pegadores ao lado do assento, para as maos "alca". estribo: 1 = apoio sob cada pe, preso no braco.
    Por dentro (lado -1), a almofada da coxa vai junto do joelho.
    anilhas: com em = mao, [raio, espessura] de cada: uma alavanca so, no meio, presa numa ponta e carregada na outra, com um punho em cada lado.
    A alavanca nao estica: com em = mao, a mao anda no arco dela (ponto_mao em cena.py); com em = joelho, o eixo fica embaixo do quadril."""
    o = Pecas(); h = s.m.get("assento_altura"); Q0 = s.P0["Q"]; K0 = s.P0["K"]; tubo = dict(r=.018, mat="estrutura")
    if op["assento"] == "deitado": y0, y1 = s.P0["Hn"]["head"][1] - .12, K0[1] - .05; o.cx([0, (y0 + y1) / 2, h - .035], I, [.19, (y1 - y0) / 2, .035], "estofado", apoio=1); o.poste(0, y0 + .2, h - .07); o.poste(0, y1 - .1, h - .07); o.cx([0, (y0 + y1) / 2, .02], I, [.04, (y1 - y0) / 2, .02], "estrutura")
    elif op["assento"] != "nenhum":
        # com trava o rolo segura a coxa, e o assento acaba antes: a parte de tras dela aparece
        y0, y1 = min(K0[1] + (.21 if op.get("trava") else .09), -.12), .13; o.cx([0, (y0 + y1) / 2, h - .035], I, [.20, (y1 - y0) / 2, .035], "estofado", apoio=1); o.poste(0, y0 + .10, h - .07)
        if op["assento"] == "costas": c = o.tronco(s, "costas", .30, .30); o.poste(0, c[1] + .04, c[2]); o.cx([0, (y0 + c[1]) / 2 + .07, h - .09], I, [.04, (c[1] - y0) / 2 - .03, .022], "estrutura")
        elif op["assento"] == "peito": c = o.tronco(s, "peito", .16, .36); o.poste(0, c[1] - .04, c[2])
    if op.get("trava"):
        m0, zc = rolo_coxas(o, s, .80)
        for x in (-.25, .25): o.cil([x, m0[1], zc], [x, m0[1] + .22, h - .09], **tubo); o.cil([x - .01, m0[1], zc], [x + .01, m0[1], zc], .030, "borracha"); o.cx([x / 2, m0[1] + .22, h - .09], I, [abs(x) / 2, .02, .02], "estrutura")
    b = op["braco"]; sg = b.get("lado"); eixo = b["eixo"]
    if b.get("anilhas"):
        E0 = np.array(eixo, float); e = P["eixo_mao"]; C = meio(P) + e * .085 * [0, 1, 1]; d = nrm(C - E0); o.cil(E0, C + d * .50, .022, "metal", mao=1)
        for p, k in lados(P): g, e = p["G"], p["eixo_mao"]; o.cil((g - e * .085) * k, (g + e * .085) * k, .0145, "metal", mao=1); o.cil((g + e * .085) * k, C, .012, "metal", mao=1)
        x = .34
        for R, ev in b["anilhas"]: o.cil(C + d * x, C + d * (x + ev), R, "borracha"); x += ev + .002
        o.cil(E0 - X * .05, E0 + X * .05, .045, "borracha"); o.cx([0, E0[1], E0[2] / 2], I, [.05, .05, E0[2] / 2], "estrutura"); o.cx([0, E0[1], .016], I, [.20, .09, .016], "estrutura"); return o
    for p, k in lados(P):
        A, K, G = p["A"], p["K"], p["G"]; E0 = K0 if eixo == "joelho" else np.array(eixo, float)
        if b["em"] == "canela": d = nrm(A - K); f = p["pe"]["frente"]; f = nrm(f - d * (f @ d)); c = K + d * s.c.L4 * .86 + f * sg * .092; o.cil(c * [0, 1, 1], c * k, .046, "estofado", apoio=1); x = .27; fim = c * [0, 1, 1] + X * x; o.cil(c * k, fim * k, .012, "metal")
        elif b["em"] == "joelho": d = nrm(K - p["Q"]); n = nrm(np.cross(Z, d)) * -1; n = n if n[0] > 0 else -n; c = K - d * (.14 if sg > 0 else .065) + n * sg * .105; o.cx(c * k, np.stack([n * k, d * k, Z], 1), [.028, .10, .075], "estofado", apoio=1); x = None; cima = c + n * sg * .045; fim = cima * [1, 1, 0] + Z * E0[2]; o.cil(fim * k, cima * k, **tubo)
        elif b["em"] == "coxa": c = K + Z * .102 + Y * .05; R = np.linalg.norm((K0 + Z * .102 + Y * .05 - E0)[1:]); c[1] = E0[1] + np.sqrt(R * R - (c[2] - E0[2]) ** 2); o.cil(c * [0, 1, 1], c * k, .046, "estofado", apoio=1); x = .27; fim = c * [0, 1, 1] + X * x; o.cil(c * k, fim * k, .012, "metal")
        elif b["em"] == "cima":
            e = p["eixo_mao"] * np.sign(p["eixo_mao"][2] or 1); S = p["S"]; topo = np.array([G[0], G[1], eixo]); pivo = np.array([S[0], S[1], eixo]); o.cil((G - e * .075) * k, (G + e * .075) * k, .0145, "metal", mao=1)
            o.cil((G + e * .07) * k, topo * k, .013, "metal", mao=1); o.cil(topo * k, pivo * k, **tubo); o.cil((pivo - Z * .045) * k, (pivo + Z * .045) * k, .040, "borracha"); yc = s.P0["S"][1] + (-.80 if op["assento"] == "peito" else .30)  # de frente para a maquina (voador inverso), a coluna fica depois das maos
            o.poste(S[0] * k[0], yc, eixo, .022); o.cx([S[0] * k[0], (S[1] + yc) / 2, eixo + .055], I, [.022, abs(yc - S[1]) / 2 + .022, .018], "estrutura"); continue
        else: e = p["eixo_mao"]; o.cil((G - e * .085) * k, (G + e * .085) * k, .0145, "metal", mao=1); G0, e0 = (s.P0 if k[0] > 0 else s.P0["D"])["G"], (s.P0 if k[0] > 0 else s.P0["D"])["eixo_mao"]; fim = G + e * (.085 if e0 @ (E0 - G0) > 0 else -.085); x = None
        ei = E0 if x is None else E0 * [0, 1, 1] + X * x; o.liga(ei * k, fim * k, **tubo); o.cil((ei - X * .02) * k, (ei + X * .02) * k, .042, "borracha"); o.poste(ei[0] * k[0], ei[1], ei[2] - .03, .02)
        if op.get("estribo"):  # apoio do pe preso no braco: acompanha a perna
            pe = p["pe"]; fre, cima = nrm(pe["frente"]), nrm(pe["cima"]); c = A + fre * .06 - cima * (s.c.tor[2] + .012); o.cx(c * k, np.stack([np.cross(fre, cima) * k, fre * k, cima * k], 1), [.055, .11, .012], "estrutura", apoio=1); o.cil((c + np.cross(fre, cima) * .062) * k, ei * k, .012, "metal")
    if op.get("pegadas"):  # pegadores dos lados do assento (maos "alca")
        tras = P["T"] @ Y
        for sg in (-1, 1): al = P["alca"] * [sg, 1, 1]; o.cil(al - tras * .075, al + tras * .085, .0135, "metal", mao=1); o.cil(al + tras * .08, [sg * .18, al[1] + .08, h - .05], .012, "metal", mao=1)
    return o
def parede(s, P, op):
    """parede em montagem.parede, atras das maos; o material deixa ver atraves dela. Com montagem.parede_eixo "x", a parede fica de lado, nesse x, com o meio em y"""
    o = Pecas(); w = s.m["parede"]
    if s.m.get("parede_eixo") == "x": o.cx([w + .025 * np.sign(w), op.get("y", 0), .86], I, [.025, .40, .86], "parede", apoio=1); return o
    o.cx([0, w - .025, .86], I, [.46, .025, .86], "parede", apoio=1); return o
def banco_romano(s, P, op):
    """almofada na frente do alto da coxa, rolo atras do tornozelo e placa na sola, montados na inclinacao das pernas paradas"""
    o = Pecas(); Q, A = s.P0["Q"] * [0, 1, 1], s.P0["A"] * [0, 1, 1]; u = nrm(A - Q); f = nrm(np.cross(u, X)); f = f if f @ s.P0["pe"]["frente"] > 0 else -f; v = s.v0; comp = np.linalg.norm(A - Q); t = (v - Q) @ u; lado = np.abs(np.abs(v[:, 0]) - abs(s.P0["Q"][0])) < .05
    pele = lambda d, para: ((v[lado & (np.abs(t - d) < .02)] - Q - u * d) @ para).max()  # quanto a perna sai do eixo dela nessa altura
    R = np.stack([X, u, f], 1); c = Q + u * .17 + f * (pele(.17, f) + .037); o.cx(c, R, [.19, .085, .045], "estofado", apoio=1)
    r = comp - .06; a = Q + u * r - f * (pele(r, -f) + .040); o.cil(a - X * .26, a + X * .26, .045, "estofado", apoio=1)
    sola = A + u * (s.c.tor[2] + .012) + f * .05; o.cx(sola, R, [.22, .012, .13], "estrutura", apoio=1)
    y0 = c + f * .09; y1 = sola + f * .09 + u * .02
    o.cil(y0, y1, .028, "estrutura"); o.cil(c, y0, .028, "estrutura"); o.cil(sola, y1, .022, "estrutura"); o.cil(a * [0, 1, 1], a * [0, 1, 1] + f * .17, .014, "estrutura")
    for p in (y0, y1): o.poste(0, p[1], p[2])
    o.cx([0, (y0[1] + y1[1]) / 2, .016], I, [.04, abs(y1[1] - y0[1]) / 2, .016], "estrutura"); return o
def colchonete(s, P, op):
    o = Pecas()
    if "mao" in s.cache: y = s.cache["mao"][1]; e = max(0, s.v0[:, 1].max() - .24); o.cx([0, y / 2 - .02 + e / 2, -.006], I, [.42, abs(y) / 2 + .30 + e / 2, .006], "estofado", apoio=1)  # e: quanto os pes passam do fim dele
    else: a, b = s.v0.min(0), s.v0.max(0); o.cx([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -.006], I, [(b[0] - a[0]) / 2 + .05, (b[1] - a[1]) / 2 + .03, .006], "estofado", apoio=1, fundo=1)
    return o

IMPLEMENTOS = {f.__name__: f for f in (halteres, barra, banco, scott, elastico, degrau, barra_fixa, roda, polia, assento_puxada, assento_remada, leg_press, carrinho, maquina_panturrilha, maquina, banco_romano, colchonete, parede)}
