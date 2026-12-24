# SPDX-License-Identifier: GPL-3.0-or-later
"""Bases: onde ficam bacia e pes em cada posicao do corpo. Peca nova = uma funcao aqui + o nome em BASES.
Cada funcao recebe (cena, angulos) e devolve (raiz, pe, para onde o joelho aponta). Medidas vem de "montagem"."""
from boneco import *

def pes(s):
    """meia distancia entre os pes e a direcao das pontas"""
    g = np.radians(s.m.get("pes_giro", 8)); return s.m.get("pes_meia_largura", .12), np.array([np.sin(g), -np.cos(g), 0])
def coxa(s, q):
    """tronco girado e vetor da raiz ate o quadril"""
    Rb = rot(X, q["tronco"]); return Rb, Rb @ (s.c.qua - s.c.c("root"))
def altura(D, Q, tor): return tor[2] + np.sqrt(D*D - (Q[0]-tor[0])**2 - (Q[1]-tor[1])**2)
def no_assento(s): return np.array([0, 0, s.raiz_z])

def em_pe(s, q):
    c = s.c; w, fre = pes(s); Rb, o = coxa(s, q); tor = np.array([w, .03, c.tor[2]]); a, k = np.radians(q.get("tornozelo", q["joelho"] * .5)), np.radians(q["joelho"]); avanca = c.L4 * np.sin(a) - c.L3 * np.sin(k - a)
    Q = np.array([o[0], tor[1] + avanca * fre[1] + q.get("quadril_recuo", 0), 0]); Q[2] = altura(s.dist(q["joelho"]), Q, tor)
    return Q - o, dict(tor=tor, frente=fre, cima=Z), fre
def supino(s, q):
    w, fre = pes(s); return no_assento(s), dict(tor=np.array([w, -.44, s.c.tor[2]]), frente=fre, cima=Z), nrm(fre + .9 * Z)
def sentado(s, q):
    w, fre = pes(s); return no_assento(s), dict(tor=np.array([w, -s.m["tornozelo_frente"], s.c.tor[2]]), frente=fre, cima=Z), nrm(fre + Z)
def remada(s, q):
    w, _ = pes(s); raiz = no_assento(s); Q = raiz + coxa(s, q)[1]; D = s.dist(q["joelho"]); z = s.m["assento_altura"] - .02; tor = np.array([w, Q[1] - np.sqrt(D*D - (z-Q[2])**2 - (w-Q[0])**2), z])
    return raiz, dict(tor=tor, frente=nrm([.10, -.30, 1]), cima=nrm([0, 1, .30])), nrm([.12, -.2, 1])
def leg_press(s, q):
    m = s.m; w, _ = pes(s); raiz = no_assento(s); Q = raiz + coxa(s, q)[1]; t = np.radians(m["trilho"]); dr = np.array([0, -np.cos(t), np.sin(t)]); tr = np.array([0, np.sin(t), np.cos(t)])
    D = s.dist(q["joelho"]); placa = Q + tr * m["pes_altura"]; placa[0] = w; r = placa - Q; bb = r @ dr; x = -bb + np.sqrt(bb*bb - r @ r + D*D)
    Ri = rot(X, m["placa_inclina"]); return raiz, dict(tor=placa + dr * x, frente=nrm(Ri @ tr + .12 * X), cima=Ri @ -dr), nrm(tr * 1. + .16 * X)
def panturrilha(s, q):
    c = s.c; w, _ = pes(s); o = coxa(s, q)[1]; p = np.radians(-q["tornozelo"]); fr2 = np.array([0, -np.cos(p), -np.sin(p)]); ci = np.array([0, -np.sin(p), np.cos(p)]); Rf = fr(fr2, ci) @ c.Fpe.T; bola = np.array([w, 0, s.m["bloco_altura"] + c.dedo[2]]); tor = bola - Rf @ (c.dedo - c.tor)
    Q = tor + np.array([0, .012, 0]); Q[0] = o[0]; Q[2] = altura(s.dist(q["joelho"]), Q, tor)
    return Q - o, dict(tor=tor, frente=fr2, cima=ci, dedo_R=fr(FR, Z)), FR

def prancha(s, q):
    """corpo rigido girando nas pontas dos pes; a inclinacao sai do cotovelo da ficha"""
    c = s.c; w, _ = pes(s); bola = np.array([w, 0, c.dedo[2]]); D = s.dist(2)
    def monta(inc):
        th = 90 - inc; Rb, o = coxa(s, dict(tronco=th)); up = Rb @ Z; fd = Rb @ FR; de = np.radians(q["tornozelo"]); f2 = np.cos(de) * fd + np.sin(de) * up; ci = np.cross(X, f2); ci = -ci if ci @ up < 0 else ci
        Rf = fr(f2, ci) @ c.Fpe.T; tor = bola - Rf @ (c.dedo - c.tor); Q = tor + up * D; Q[0] = o[0]; return Q - o, dict(tor=tor, frente=f2, cima=ci, dedo_R=fr(FR, Z)), fd, th
    def busca(ang, lo, mao):
        """inclinacao em que ombro e punho ficam a distancia que o cotovelo pede; mao(ombro) da o ponto no chao"""
        alvo = np.sqrt(c.L1**2 + c.L2**2 + 2*c.L1*c.L2*np.cos(np.radians(ang["cotovelo"]))); hi = 45.
        for _ in range(40):
            md = (lo + hi) / 2; raiz, _, _, th = monta(md); S = c.tronco(dict(ang, tronco=th), raiz)[3]; G = mao(S); lo, hi = (lo, md) if np.linalg.norm(S - punho_chao(s, G)) > alvo else (md, hi)
        return (lo + hi) / 2, G
    if "mao" not in s.cache: s.cache["mao"] = busca(s.q(0), 0., lambda S: np.array([s.meia, S[1] + s.m["mao_recuo"], 0]))[1]
    raiz, pe, fd, th = monta(busca(q, -6., lambda S: s.cache["mao"])[0]); q["tronco"] = th; return raiz, pe, fd
def punho_chao(s, G): g = np.radians(s.m["mao_giro"]); dh = np.array([np.sin(g), -np.cos(g), 0]); return G - fr(dh, -Z) @ s.c.palma

BASES = {f.__name__: f for f in (em_pe, supino, sentado, remada, leg_press, panturrilha, prancha)}
