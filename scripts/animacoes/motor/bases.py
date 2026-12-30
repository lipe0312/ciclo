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
def na_ponta(s, bola, sobe):
    """pe apoiado na bola do pe, com o calcanhar levantado em graus (90 = pe em pe, como na prancha)"""
    c = s.c; p = np.radians(sobe); fr2 = np.array([0, -np.cos(p), -np.sin(p)]); ci = np.array([0, -np.sin(p), np.cos(p)]); return dict(tor=bola - fr(fr2, ci) @ c.Fpe.T @ (c.dedo - c.tor), frente=fr2, cima=ci, dedo_R=fr(FR, Z))
def perna_livre(s, q, raiz):
    """perna no ar, toda por angulos (quadril, quadril_abducao, joelho, tornozelo). Vale em qualquer base quando a ficha traz "quadril"."""
    Rb, o = coxa(s, q); a, h, k, t = (np.radians(q.get(x, 0)) for x in ("quadril", "quadril_abducao", "joelho", "tornozelo")); f = np.cos(a) * FR + np.sin(a) * Z; d = np.cos(h) * (np.sin(a) * FR - np.cos(a) * Z) + np.sin(h) * X
    d4 = np.cos(k) * d - np.sin(k) * f; p = np.cos(k) * f + np.sin(k) * d; pe = dict(tor=raiz + o + Rb @ (s.c.L3 * d + s.c.L4 * d4), frente=Rb @ (np.cos(t) * p - np.sin(t) * d4), cima=Rb @ (-np.cos(t) * d4 - np.sin(t) * p))
    return pe, Rb @ f

def em_pe(s, q):
    """pe_y e pe_z deslocam o pe (passada, degrau); pe_x o afasta para o lado (positivo = pernas abertas); calcanhar o levanta.
    Salto: pe_z tira os pes do chao e a bacia sobe junto"""
    c = s.c; w, fre = pes(s); Rb, o = coxa(s, q); tor = np.array([w + q.get("pe_x", 0), .03 + q.get("pe_y", 0), c.tor[2] + q.get("pe_z", 0)]); pe = dict(tor=tor, frente=fre, cima=Z)
    if "calcanhar" in q: pe = na_ponta(s, tor + (c.dedo - c.tor) * [0, 1, 1], q["calcanhar"]); tor = pe["tor"]
    a, k = np.radians(q.get("tornozelo", q["joelho"] * .5)), np.radians(q["joelho"]); avanca = c.L4 * np.sin(a) - c.L3 * np.sin(k - a)
    Q = np.array([o[0], tor[1] + avanca * fre[1] + q.get("quadril_recuo", 0), 0]); Q[2] = altura(s.dist(q["joelho"]), Q, tor)
    return Q - o, pe, fre
def supino(s, q):
    w, fre = pes(s); return no_assento(s), dict(tor=np.array([w, -.44, s.c.tor[2]]), frente=fre, cima=Z), nrm(fre + .9 * Z)
def sentado(s, q):
    """tambem deitado no chao ou no banco: muda so o tronco. calcanhar levanta o pe na ponta, em pe_z de altura.
    sobe: metros que a bacia sobe (sentando, ela passa a apoiar no osso do assento, que fica abaixo da junta).
    joelhos: graus que os joelhos dobrados tombam para um lado (+ = esquerda), com o pe parado rolando na borda"""
    w, fre = pes(s); raiz = no_assento(s) + Z * q.get("sobe", 0)
    if "calcanhar" in q: return raiz, na_ponta(s, np.array([w, -s.m["tornozelo_frente"] - .14, s.c.dedo[2] + q.get("pe_z", 0)]), q["calcanhar"]), nrm(FR + Z)
    lado = rot(Y, q.get("joelhos", 0)); borda = rot(Y, q.get("joelhos", 0) * .5)
    return raiz, dict(tor=np.array([w, -s.m.get("tornozelo_frente", .36), s.c.tor[2]]), frente=fre, cima=borda @ Z), lado @ nrm(fre + Z)
def remada(s, q):
    w, _ = pes(s); raiz = no_assento(s); Q = raiz + coxa(s, q)[1]; D = s.dist(q["joelho"]); z = s.m["assento_altura"] - .02; tor = np.array([w, Q[1] - np.sqrt(D*D - (z-Q[2])**2 - (w-Q[0])**2), z])
    return raiz, dict(tor=tor, frente=nrm([.10, -.30, 1]), cima=nrm([0, 1, .30])), nrm([.12, -.2, 1])
def leg_press(s, q):
    """com "tornozelo" nos angulos (panturrilha no leg): a bola do pe fica na placa e o calcanhar, solto; o pe gira e empurra a placa pelo trilho"""
    m = s.m; w, _ = pes(s); raiz = no_assento(s); Q = raiz + coxa(s, q)[1]; t = np.radians(m["trilho"]); dr = np.array([0, -np.cos(t), np.sin(t)]); tr = np.array([0, np.sin(t), np.cos(t)])
    D = s.dist(q["joelho"]); placa = Q + tr * m["pes_altura"]; placa[0] = w; r = placa - Q; bb = r @ dr; x = -bb + np.sqrt(bb*bb - r @ r + D*D)
    Ri = rot(X, m["placa_inclina"]); joelho = nrm(tr * 1. + .16 * X)
    if "tornozelo" not in q: return raiz, dict(tor=placa + dr * x, frente=nrm(Ri @ tr + .12 * X), cima=Ri @ -dr), joelho
    t = np.radians(q["tornozelo"]); alto, sola, canela = Ri @ tr, Ri @ -dr, dr
    for _ in range(4):  # o tornozelo conta a partir da canela, que inclina um pouco com o pe
        f = nrm(alto - canela * (alto @ canela)); frente = np.cos(t) * f - np.sin(t) * canela; cima = -np.cos(t) * canela - np.sin(t) * f
        off = fr(frente, cima) @ s.c.Fpe.T @ (s.c.dedo - s.c.tor); r = placa - off - Q; bb = r @ dr; tor = placa - off + dr * (-bb + np.sqrt(bb*bb - r @ r + D*D))
        canela = nrm(tor - s.c.ik(Q, tor, s.c.L3, s.c.L4, joelho)[0])
    return raiz, dict(tor=tor, frente=frente, cima=cima, dedo_R=fr(alto, sola), bola=tor + off), joelho
def carrinho(s, q):
    """pes parados numa plataforma e bacia que corre num trilho inclinado (hack). montagem: trilho (graus a partir do chao; o tronco, deitado no encosto, segue a mesma reta), pes_altura (quanto o tornozelo fica a frente do quadril, em esquadro com o trilho), bloco_altura (altura da sola) e plataforma (graus da ponta do pe para cima)"""
    m = s.m; w, fre = pes(s); t = np.radians(m["trilho"]); corre = np.array([0, np.cos(t), np.sin(t)]); fora = np.array([0, -np.sin(t), np.cos(t)]); Ri = rot(X, -m["plataforma"]); cima = Ri @ Z; o = coxa(s, q)[1]
    tor = np.array([w, 0, m["bloco_altura"]]) + cima * s.c.tor[2]; Q = tor - fora * m["pes_altura"]; Q[0] = o[0]; D = s.dist(q["joelho"]); Q = Q + corre * np.sqrt(D*D - m["pes_altura"]**2 - (w - o[0])**2)
    reta = nrm(tor - Q); polo = fora + .16 * X  # o joelho aponta em esquadro com a linha quadril-tornozelo: a coxa nao torce quando passa da reta do trilho
    return Q - o, dict(tor=tor, frente=Ri @ fre, cima=cima), nrm(polo - reta * (polo @ reta))
def panturrilha(s, q):
    """montagem.ombro_parado: tronco inclinado e apoiado nos antebracos (burrinho). O ombro fica onde comecou e o tronco gira para o quadril ir aonde as pernas levam"""
    c = s.c; w, _ = pes(s); o = coxa(s, q)[1]; pe = na_ponta(s, np.array([w, 0, s.m["bloco_altura"] + c.dedo[2]]), -q["tornozelo"]); tor = pe["tor"]
    Q = tor + np.array([0, .012, 0]); Q[0] = o[0]; D = s.dist(q["joelho"]); Q[2] = altura(D, Q, tor)
    if s.m.get("ombro_parado"):
        S = c.tronco(q, np.zeros(3))[3]
        if "S" not in s.cache: s.cache["S"] = Q - o + S  # o primeiro quadro e quem diz onde o ombro fica
        v = (o - S)[1:]; a = (tor - s.cache["S"])[1:]; r, d = np.linalg.norm(v), np.linalg.norm(a); plano = D*D - (o[0] - tor[0])**2
        gira = np.arctan2(a[1], a[0]) + np.arccos((r*r + d*d - plano) / (2*r*d)) - np.arctan2(v[1], v[0]); gira = np.degrees((gira + np.pi) % (2*np.pi) - np.pi)
        q["tronco"] += gira; return s.cache["S"] - c.tronco(q, np.zeros(3))[3], pe, FR
    return Q - o, pe, FR

def prancha(s, q):
    """corpo rigido girando nas pontas dos pes; a inclinacao sai do cotovelo da ficha.
    dobra: flexao do quadril em graus, com as pernas na mesma reta e o tronco caido para as maos (corpo em V)
    montagem.joelhos_no_chao: o corpo gira nos joelhos, com a canela deitada atras e a ponta do pe no chao
    montagem.parede: y de uma parede; as maos vao nela, na altura do ombro + mao_recuo, e o corpo gira nos tornozelos, com o pe inteiro no chao"""
    c = s.c; w, fre = pes(s); parede = s.m.get("parede"); joelhos = s.m.get("joelhos_no_chao"); bola = np.array([w, 0, .048 if joelhos else c.dedo[2]]); D = c.L3 if joelhos else s.dist(2)  # joelhos: o pivo e a junta do joelho
    def atras():  # pe na ponta, a uma canela exata do joelho
        pe = na_ponta(s, np.array([w, 0, c.dedo[2]]), 82); d = pe["tor"] - bola; return dict(pe, tor=pe["tor"] + Y * (np.sqrt(c.L4**2 - d[2]**2) - d[1]))
    def monta(inc, dobra):
        th = 90 - inc; Rl = rot(X, th); Rb, o = coxa(s, dict(tronco=th + dobra)); up = Rl @ Z; fd = Rl @ FR; de = np.radians(q.get("tornozelo", 0)); f2 = np.cos(de) * fd + np.sin(de) * up; ci = np.cross(X, f2); ci = -ci if ci @ up < 0 else ci
        Rf = fr(f2, ci) @ c.Fpe.T; tor = bola - Rf @ (c.dedo - c.tor); tor = bola if joelhos else tor
        if parede is not None: tor, f2, ci = np.array([w, 0, c.tor[2]]), fre, Z
        Q = tor + up * D; Q[0] = o[0]; return Q - o, atras() if joelhos else dict(tor=tor, frente=f2, cima=ci, **({} if parede is not None else {"dedo_R": fr(FR, Z)})), fd, th + dobra
    def busca(ang, lo, mao):
        """inclinacao em que ombro e punho ficam a distancia que o cotovelo pede; mao(ombro) da o ponto no chao"""
        alvo = np.sqrt(c.L1**2 + c.L2**2 + 2*c.L1*c.L2*np.cos(np.radians(ang["cotovelo"]))); dobra = ang.get("dobra", 0); hi = 45. + dobra / 3
        if parede is not None: lo, hi = 50., 90.
        for _ in range(40):
            md = (lo + hi) / 2; raiz, _, _, th = monta(md, dobra); S = c.tronco(dict(ang, tronco=th), raiz)[3]; G = mao(S); lo, hi = (lo, md) if np.linalg.norm(S - punho_chao(s, G)) > alvo else (md, hi)
        return (lo + hi) / 2, G
    mao = lambda S: np.array([s.meia, S[1] + s.m["mao_recuo"], 0] if parede is None else [s.meia, parede, S[2] + s.m["mao_recuo"]])
    if "mao" not in s.cache: s.cache["mao"] = busca(s.q(0), 0., mao)[1]
    raiz, pe, fd, th = monta(busca(q, -6., lambda S: s.cache["mao"])[0], q.get("dobra", 0)); q["tronco"] = th; return raiz, pe, fd
def palma(s):
    """para onde vao os dedos e a normal da palma: no chao, dedos para a frente; na parede, para cima. mao_giro abre os dedos para fora.
    parede_eixo: "x" = parede de lado; a palma vai para fora e mao_giro leva os dedos para a frente"""
    g = np.radians(s.m["mao_giro"]); lado = s.m.get("parede_eixo") == "x"; dedos, n = ((Z, X) if lado else (Z, FR)) if s.m.get("parede") is not None else (FR, -Z); return np.cos(g) * dedos + np.sin(g) * (FR if lado else X), n
def punho_chao(s, G): return G - fr(*palma(s)) @ s.c.palma

def pendurado(s, q):
    """maos presas em pega_altura (barra fixa, paralelas); o corpo sobe e desce. As pernas vem dos angulos; sem "quadril", os pes ficam no chao."""
    q["G"] = np.array([s.meia, 0, s.m["pega_altura"]]); return (q["G"] - s.alvo_mao(q["u"])) * [0, 1, 1], *sentado(s, q)[1:]
def ajoelhado(s, q):
    """joelho fixo em joelho_altura; a coxa vem do quadril. Com "tornozelo" na ficha o pe fica solto (fora do banco); sem, na ponta."""
    c = s.c; w, _ = pes(s); h = s.m.get("joelho_altura", 0); Rb, o = coxa(s, q); a = np.radians(q["quadril"]); K = np.array([w, s.m.get("joelho_y", 0), h + .058]); d = Rb @ np.array([0, -np.sin(a), -np.cos(a)]); raiz = (K - c.L3 * d - o) * [0, 1, 1]; d[0] = (w - o[0]) / c.L3; d = nrm(d); Q = raiz + o; K = Q + c.L3 * d
    if "tornozelo" in q: t = np.radians(q["tornozelo"]); pe = dict(tor=K + c.L4 * Y, frente=-np.sin(t) * Y - np.cos(t) * Z, cima=-np.cos(t) * Y + np.sin(t) * Z)
    else: pe = na_ponta(s, np.array([w, K[1] + c.L4 * .97 + .04, h + c.dedo[2]]), 82)
    return raiz, pe, -Z + .2 * FR
def ponte(s, q):
    """ombros e pes fixos, quadril sobe e desce (ponte, elevacao pelvica, prancha no antebraco). O pe fica onde o joelho da ficha pede em u = pes_em.
    montagem.ponta_alta: graus que a ponta do pe sai do chao, girando no calcanhar (so o calcanhar apoia)"""
    c = s.c; w, fre = pes(s); m = s.m; solto = lambda x: c.tronco(x, np.zeros(3))[3]
    if "S" not in s.cache: s.cache["S"] = np.array([0, 0, m["ombro_altura"]]) if "ombro_altura" in m else no_assento(s) + solto(s.q(0)) * [0, 1, 1]
    raiz_ = lambda x: s.cache["S"] - solto(x) * [0, 1, 1]
    if "pe" not in s.cache:
        x = s.q(m.get("pes_em", 0)); Rb, o = coxa(s, x); Q = raiz_(x) + o; pe = na_ponta(s, np.array([w, 0, c.dedo[2]]), m["calcanhar"]) if "calcanhar" in m else dict(tor=np.array([w, 0, c.tor[2]]), frente=fre, cima=Z)
        if "ponta_alta" in m:  # o pe gira em volta do calcanhar e desce ate o ponto mais baixo dele voltar ao chao
            R = rot(X, -m["ponta_alta"]); baixo = ((c.v[(c.v[:, 0] > 0) & (c.v[:, 2] < c.tor[2])] - c.tor) @ R.T)[:, 2].min(); pe = dict(tor=np.array([w, 0, -baixo]), frente=R @ fre, cima=R @ Z)
        D = s.dist(x["joelho"]); pe["tor"] = pe["tor"] * [1, 0, 1] + Y * (Q[1] - np.sign((Rb @ Z)[1]) * np.sqrt(D*D - (pe["tor"][2] - Q[2])**2 - (w - Q[0])**2)); s.cache["pe"] = pe
    return raiz_(q), s.cache["pe"], coxa(s, q)[0] @ FR + (0 if "calcanhar" in m else .5) * FR

def andar(s, q):
    """passos no lugar, um ciclo por u: o pe apoiado vai para tras em velocidade constante e volta pelo ar. montagem: passo (comprimento), pe_alto, fase (0.5 no outro lado)
    A bacia e a mesma para os dois lados: mais alta com um pe embaixo dela, mais baixa com os pes afastados."""
    c = s.c; w, fre = pes(s); a = s.m["passo"] / 2; p = (q["u"] + s.m.get("fase", 0)) % 1; x = 2 * p % 1; o = coxa(s, q)[1]
    if p < .5: y, z = a * (2 * x - 1), 0.
    else: y, z = a * (1 - 6 * x*x + 4 * x**3) + 2 * a * (2 * x**3 - 3 * x*x + x), s.m["pe_alto"] * np.sin(np.pi * x)**2
    perna = s.dist(6); alta, baixa = c.tor[2] + perna, c.tor[2] + np.sqrt(perna**2 - a**2)
    Q = np.array([o[0], .03, baixa + (alta - baixa) * (1 - np.cos(4 * np.pi * q["u"])) / 2])
    return Q - o, dict(tor=np.array([w, .03 + y, c.tor[2] + z]), frente=fre, cima=Z), fre

def apoiado(s, q):
    """quadril parado no ar, em montagem.quadril_altura (banco romano, mesa). As pernas vem dos angulos: para ficarem paradas, "quadril" anda junto com "tronco"."""
    o = coxa(s, q)[1]; return np.array([o[0], 0, s.m["quadril_altura"]]) - o, None, None

def sob_barra(s, q):
    """de costas sob uma barra baixa (montagem.pega_altura): corpo reto que gira nos calcanhares, com a cabeca para +Y. A inclinacao sai do cotovelo da ficha.
    montagem.mao_recuo: quanto a barra fica do ombro, de braco esticado (negativo = para o lado dos pes)."""
    c = s.c; w, _ = pes(s)
    def monta(th):
        x = dict(q, tronco=th - 90); Rb, o = coxa(s, x); up = Rb @ Z; tor = np.array([w, 0, 0]) + Rb @ np.array([0, -.060, c.tor[2] - .012]); D = s.dist(x["joelho"])
        Q = tor + up * np.sqrt(D*D - (o[0] - w)**2); Q[0] = o[0]; return x, Q - o, dict(tor=tor, frente=Rb @ FR, cima=up), Rb @ FR
    def cotovelo(th, y):
        x, raiz = monta(th)[:2]; _, _, T, S, _ = c.tronco(x, raiz); y = S[1] + s.m["mao_recuo"] if y is None else y; e = s.ik_mao(T, S, np.array([s.meia, y, s.m["pega_altura"]]), x); return ang(e["d"], e["d2"]), y
    def busca(alvo, y):
        lo = 0.
        for hi in range(3, 61, 3):  # a primeira subida do corpo que dobra o cotovelo o bastante
            if cotovelo(hi, y)[0] >= alvo: break
            lo = hi
        for _ in range(24):
            md = (lo + hi) / 2; lo, hi = (lo, md) if cotovelo(md, y)[0] > alvo else (md, hi)
        return lo
    if "barra_y" not in s.cache: x = s.q(0); s.cache["barra_y"] = cotovelo(busca(x["cotovelo"], None), None)[1]
    x, raiz, pe, fd = monta(busca(q["cotovelo"], s.cache["barra_y"])); q["tronco"] = x["tronco"]; q["G"] = np.array([s.meia, s.cache["barra_y"], s.m["pega_altura"]]); return raiz, pe, fd

BASES = {f.__name__: f for f in (andar, em_pe, supino, sentado, remada, leg_press, carrinho, panturrilha, prancha, pendurado, ajoelhado, ponte, apoiado, sob_barra)}
