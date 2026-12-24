"""Prepara o boneco UMA vez: malha base CC0 do MakeHuman + alvos CC0 -> corpo.npz.
Quem chama e o prepara.mjs, depois de baixar e conferir os insumos.
Eixos do resultado: X = esquerda do boneco, -Y = frente, Z = cima, em metros, pes no chao."""
import bpy, json, os, numpy as np
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MH = os.path.join(RAIZ, ".saida", "makehuman")
N_CORPO = 13380  # vertices 0..13379 = grupo "body"; o resto sao ajudantes (juntas, roupas)

vs, faces, grupo = [], [], ""
for l in open(os.path.join(MH, "base.obj")):
    p = l.split()
    if not p: continue
    if p[0] == "v": vs.append([float(x) for x in p[1:4]])
    elif p[0] == "g": grupo = p[1]
    elif p[0] == "f" and grupo == "body": faces.append([int(q.split("/")[0]) - 1 for q in p[1:]])
V = np.array(vs)
ALVOS = [("caucasian-male-young", 1/3), ("african-male-young", 1/3), ("asian-male-young", 1/3),
         ("universal-male-young-maxmuscle-averageweight", .85), ("universal-male-young-averagemuscle-averageweight", .15),
         ("male-young-maxmuscle-averageweight-idealproportions", .85), ("male-young-averagemuscle-averageweight-idealproportions", .15)]
for nome, peso in ALVOS:
    for l in open(os.path.join(MH, nome + ".target")):
        p = l.split()
        if len(p) == 4 and p[0][0] != "#": V[int(p[0])] += peso * np.array([float(x) for x in p[1:]])
V = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1) * .1
esq = json.load(open(os.path.join(MH, "default.mhskel")))
W = json.load(open(os.path.join(MH, "default_weights.mhw")))["weights"]
J = {k: V[v].mean(0) for k, v in esq["joints"].items()}
ossos = list(esq["bones"])
cab = np.array([J[esq["bones"][b]["head"]] for b in ossos]); cau = np.array([J[esq["bones"][b]["tail"]] for b in ossos])
pai = [ossos.index(esq["bones"][b]["parent"]) if esq["bones"][b]["parent"] else -1 for b in ossos]
P = np.zeros((N_CORPO, len(ossos)))
for b, lst in W.items():
    if b in ossos:
        for i, w in lst:
            if i < N_CORPO: P[i, ossos.index(b)] = w
P /= np.maximum(P.sum(1, keepdims=True), 1e-9)
z0 = V[:N_CORPO, 2].min(); V[:, 2] -= z0; cab[:, 2] -= z0; cau[:, 2] -= z0
# cabeca: tira o rosto (tudo que e do osso "head" e descendentes) e poe um ovoide liso no lugar
def desc(i):
    while i >= 0:
        if ossos[i] == "head": return True
        i = pai[i]
    return False
hb = [i for i in range(len(ossos)) if desc(i)]
wh = P[:, hb].sum(1)
B = V[:N_CORPO]
hi = wh > .5; topo = B[hi, 2].max(); print("altura", topo, "cabeca", B[hi].min(0), B[hi].max(0))
def ovoide(D):  # raio do ovoide (com queixo mais estreito) na direcao D
    r = np.array([.0745, .0955, .1165]); D = D / np.linalg.norm(D, axis=1, keepdims=True); p = D.copy()
    for _ in range(30):  # inverte a forma por ponto fixo
        q = np.maximum(0, -p[:, 2]); alvo = np.stack([p[:, 0]*r[0]*(1-.30*q**1.5), (p[:, 1]*(1-.18*q) - .20*q**1.6)*r[1], p[:, 2]*r[2]], 1)
        t = (alvo * D).sum(1, keepdims=True); p = p + .5 * ((D * t - alvo) / r); p /= np.linalg.norm(p, axis=1, keepdims=True)
    return D * t
CC = np.array([0, -.050, 1.620]); lis = lambda x: x * x * (3 - 2 * x); k = lis(np.clip((wh - .02) / .55, 0, 1))[:, None]; Bo = B.copy(); proj = CC + ovoide(B - CC); B = B * (1 - k) + proj * k; V[:N_CORPO] = B
def fora(f):  # descarta o que era cavidade (boca, orbitas, orelha): normal virada para dentro depois da projecao
    if min(wh[i] for i in f) < .5: return True
    a, b_, c, d = (B[i] for i in (f[0], f[1], f[2], f[-1])); n = np.cross(c - a, d - b_); m = (a + c) / 2 - CC; return n @ m > 0
fica = [f for f in faces if max(f) < N_CORPO and fora(f)]
usados = np.unique(np.concatenate([np.array(f) for f in fica])); mapa = -np.ones(N_CORPO, int); mapa[usados] = np.arange(len(usados))
me = bpy.data.meshes.new("c"); me.from_pydata(B[usados].tolist(), [], [[int(mapa[i]) for i in f] for f in fica]); me.update()
ob = bpy.data.objects.new("c", me); bpy.context.collection.objects.link(ob)
for k, b in enumerate(ossos):
    w = P[usados, k]; ix = np.nonzero(w > 1e-4)[0]
    if len(ix):
        g = ob.vertex_groups.new(name=b)
        for i in ix: g.add([int(i)], float(w[i]), "REPLACE")
m = ob.modifiers.new("s", "SUBSURF"); m.levels = 1; m.subdivision_type = "CATMULL_CLARK"
ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); me2 = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
n = len(me2.vertices); co = np.empty(n * 3); me2.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
Wn = np.zeros((n, len(ossos)), np.float32); nomes = [g.name for g in ob.vertex_groups]
for v in me2.vertices:
    for g in v.groups: Wn[v.index, ossos.index(nomes[g.group])] = g.weight
Wn /= np.maximum(Wn.sum(1, keepdims=True), 1e-9)
F = np.array([list(p.vertices) for p in me2.polygons if len(p.vertices) == 4])
print("verts", n, "quads", len(F), "poligonos", len(me2.polygons))
np.savez_compressed(os.path.join(RAIZ, ".saida", "corpo.npz"), v=co, f=F, w=Wn, ossos=np.array(ossos), cab=cab, cau=cau, pai=np.array(pai), cabeca_min=B[hi].min(0), cabeca_max=B[hi].max(0))
for b in ("clavicle.L","shoulder01.L","upperarm01.L","lowerarm01.L","wrist.L","finger3-1.L","upperleg01.L","lowerleg01.L","foot.L","toe1-1.L","spine05","spine03","spine01","neck01","head"):
    if b in ossos: i = ossos.index(b); print(b, cab[i].round(3), cau[i].round(3))
