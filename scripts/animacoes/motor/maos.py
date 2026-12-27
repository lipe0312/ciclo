# SPDX-License-Identifier: GPL-3.0-or-later
"""Maos: como cada braco segura ou apoia. Peca nova = uma funcao aqui + o nome em MAOS.
Cada funcao recebe (cena, angulos, raiz, preso) e devolve (braco, dedos): braco(T, S, H, R) da o braco; em preso fica onde a mao segura, para o implemento acompanhar."""
from boneco import *; from bases import palma

def polo(q, T): p = q["polo"]; return T @ np.array([p[0], -p[1], p[2]])
def livre(s, q, raiz, preso):
    """mao solta: tudo pelos angulos do ombro, cotovelo e punho"""
    return lambda T, S, H, R: s.c.braco_fk(T, S, q), "garra"
def barra(s, q, raiz, preso):
    """mao presa a um pegador; a direcao do pegador vem de pegada.eixo (do indicador ao minimo)"""
    G = q["G"] if "G" in q else s.alvo_mao(q["u"]); return lambda T, S, H, R: s.ik_mao(T, S, G, q), "garra"
def no_tronco(s, q, preso, apoio, cotovelo):
    """barra que descansa no tronco (apoio = ponto dela no boneco parado) e anda com ele; cotovelo(T) = para onde ele aponta"""
    def braco(T, S, H, R): preso["barra"] = H["spine01"] + T @ (apoio - s.c.c("spine01")); return s.c.braco_ik(S, preso["barra"] + np.array([s.meia, 0, 0]), X, cotovelo(T), q["punho"])
    return braco, "garra"
def barra_costas(s, q, raiz, preso): return no_tronco(s, q, preso, s.trap, lambda T: T @ np.array([.10, .30, -1]))
def barra_frente(s, q, raiz, preso):
    """barra na frente dos ombros (claviculas); o cotovelo aponta para "polo" (os altos)"""
    return no_tronco(s, q, preso, s.clav, lambda T: polo(q, T))
def barra_quadril(s, q, raiz, preso):
    """barra deitada na dobra do quadril (elevacao pelvica), encostada pela protecao; as maos a seguram dos lados, com o cotovelo na direcao de "polo" """
    c = s.c; v = c.v; alto = c.qua[2] + .08; frente = v[(np.abs(v[:, 0]) < .09) & (np.abs(v[:, 2] - alto) < .015), 1].min()
    def braco(T, S, H, R): preso["barra"] = H["root"] + R["root"] @ (np.array([0, frente - .030, alto]) - c.c("root")); return c.braco_ik(S, preso["barra"] + np.array([s.meia, 0, 0]), X, polo(q, T), q["punho"])
    return braco, "garra"
def chao(s, q, raiz, preso):
    """palma aberta apoiada (no chao ou na parede): no ponto que a base achou ou em mao_ponto (banco)"""
    G = s.cache["mao"] if "mao" in s.cache else np.array(s.m["mao_ponto"], float); dh, n = palma(s)
    return lambda T, S, H, R: s.c.braco_ik(S, G, np.cross(dh, n), polo(q, T), 0, dh, s.c.palma), "aberta"
def antebraco(s, q, raiz, preso):
    """antebraco apoiado no chao, cotovelo embaixo do ombro"""
    def braco(T, S, H, R): E = S - Z * s.c.L1; return dict(d=-Z, f=FR, d2=FR, f2=Z, E=E, W=E + FR * s.c.L2, dh=FR, nh=-Z)
    return braco, "aberta"
def alca(s, q, raiz, preso):
    def braco(T, S, H, R): preso["alca"] = raiz + T @ np.array([.285, -.045, -.035]); return s.c.braco_ik(S, preso["alca"], T @ Y, T @ np.array([.55, 1, -.2]), 0)
    return braco, "garra"
def alca_ombro(s, q, raiz, preso):
    """pegador na frente do ombro. Sem pegada.eixo ele fica em pe; com, anda com o tronco (deitado num encosto)"""
    def braco(T, S, H, R): preso["alca"] = S + T @ np.array([.015, -.255, .035]); eixo = s.pegada.get("eixo"); return s.c.braco_ik(S, preso["alca"], -Z if eixo is None else T @ nrm(eixo), T @ np.array([.45, .1, -1]), 0)
    return braco, "garra"

def neutro(s, q, raiz, preso):
    """o mesmo pegador, com a palma para dentro e o cotovelo na direcao de "polo" (ver ik_mao em cena.py)"""
    return barra(s, q, raiz, preso)

MAOS = {f.__name__: f for f in (livre, barra, neutro, barra_costas, barra_frente, barra_quadril, chao, antebraco, alca, alca_ombro)}
