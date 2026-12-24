# SPDX-License-Identifier: GPL-3.0-or-later
"""Maos: como cada braco segura ou apoia. Peca nova = uma funcao aqui + o nome em MAOS.
Cada funcao recebe (cena, angulos, raiz, preso) e devolve (braco, dedos): braco(T, S, H, R) da o braco; em preso fica onde a mao segura, para o implemento acompanhar."""
from boneco import *

def polo(q, T): p = q["polo"]; return T @ np.array([p[0], -p[1], p[2]])
def livre(s, q, raiz, preso):
    """mao solta: tudo pelos angulos do ombro, cotovelo e punho"""
    return lambda T, S, H, R: s.c.braco_fk(T, S, q), "garra"
def barra(s, q, raiz, preso):
    """mao presa a um pegador; a direcao do pegador vem de pegada.eixo (do indicador ao minimo)"""
    G = q["G"] if "G" in q else s.alvo_mao(q["u"]); return lambda T, S, H, R: s.ik_mao(T, S, G, q), "garra"
def barra_costas(s, q, raiz, preso):
    def braco(T, S, H, R): preso["barra"] = H["spine01"] + T @ (s.trap - s.c.c("spine01")); return s.c.braco_ik(S, preso["barra"] + np.array([s.meia, 0, 0]), X, T @ np.array([.10, .30, -1]), q["punho"])
    return braco, "garra"
def chao(s, q, raiz, preso):
    """palma aberta apoiada: no ponto que a base achou ou em mao_ponto (banco)"""
    G = s.cache["mao"] if "mao" in s.cache else np.array(s.m["mao_ponto"], float); g = np.radians(s.m["mao_giro"]); dh = np.array([np.sin(g), -np.cos(g), 0])
    return lambda T, S, H, R: s.c.braco_ik(S, G, np.cross(dh, -Z), polo(q, T), 0, dh, s.c.palma), "aberta"
def antebraco(s, q, raiz, preso):
    """antebraco apoiado no chao, cotovelo embaixo do ombro"""
    def braco(T, S, H, R): E = S - Z * s.c.L1; return dict(d=-Z, f=FR, d2=FR, f2=Z, E=E, W=E + FR * s.c.L2, dh=FR, nh=-Z)
    return braco, "aberta"
def alca(s, q, raiz, preso):
    def braco(T, S, H, R): preso["alca"] = raiz + T @ np.array([.285, -.045, -.035]); return s.c.braco_ik(S, preso["alca"], T @ Y, T @ np.array([.55, 1, -.2]), 0)
    return braco, "garra"
def alca_ombro(s, q, raiz, preso):
    def braco(T, S, H, R): preso["alca"] = S + T @ np.array([.015, -.255, .035]); return s.c.braco_ik(S, preso["alca"], -Z, T @ np.array([.45, .1, -1]), 0)
    return braco, "garra"

def neutro(s, q, raiz, preso):
    """o mesmo pegador, com a palma para dentro e o cotovelo na direcao de "polo" (ver ik_mao em cena.py)"""
    return barra(s, q, raiz, preso)

MAOS = {f.__name__: f for f in (livre, barra, neutro, barra_costas, chao, antebraco, alca, alca_ombro)}
