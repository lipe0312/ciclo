# SPDX-License-Identifier: GPL-3.0-or-later
"""blender -b --factory-startup --python motor/render.py -- <id> <pasta> <porcoes> [--prova]   (quem chama e o anima.py)
Confere a ficha e grava <pasta>/<tema>/NNN.png com fundo transparente. Mesma ficha -> mesmos quadros. --prova: so 4 quadros.
<porcoes>: a principal e as secundarias, separadas por virgula."""
import bpy, sys, os, json, time, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from boneco import *; from cena import *
ID, SAI, PORCOES, *resto = sys.argv[sys.argv.index("--") + 1:]; PROVA = "--prova" in resto; TAM = 480
hexa = lambda h: [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]; lin = lambda c: [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]
# o tema e so esta tabela. vermelho = token --bad; cinzas partem de --sub/--borda-ctrl/--sup-3 (apps/web/src/app.css, tema Reishi)
COR = json.load(open(os.path.join(os.path.dirname(AQUI), "temas.json")))
ficha = abre(ID); corpo = Corpo(); cena = Cena(ficha, corpo); conf = cena.confere()
if not conf["ok"]: sys.exit("CONFERENCIA " + json.dumps(conf, ensure_ascii=False))
N = cena.quadros(); reg = corpo.regioes(); sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def no(nt, tipo, **k):
    n = nt.nodes.new(tipo)
    for a, b in k.items(): setattr(n, a, b)
    return n
def material(nome, rug, metal=0):
    m = bpy.data.materials.new(nome); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = rug; b.inputs["Metallic"].default_value = metal; b.inputs["Specular IOR Level"].default_value = .35; return m, b
MAT = {k: material(k, r, me) for k, r, me in (("metal", .34, .35), ("borracha", .62, 0), ("estofado", .70, 0), ("estrutura", .5, .1), ("cabo", .5, 0), ("parede", .7, 0), ("pele", .60, 0))}
mv, bv_ = MAT["parede"]; mv.surface_render_method = "BLENDED"; bv_.inputs["Alpha"].default_value = .30  # ve-se o corpo atraves da parede
mp, bp = MAT["pele"]; nt = mp.node_tree; at = no(nt, "ShaderNodeAttribute", attribute_name="musculo"); sp = no(nt, "ShaderNodeSeparateColor"); nt.links.new(at.outputs["Color"], sp.inputs[0]); mix = no(nt, "ShaderNodeMix", data_type="RGBA"); nt.links.new(sp.outputs[0], mix.inputs["Factor"]); nt.links.new(mix.outputs["Result"], bp.inputs["Base Color"])
cinza, verm = [s for s in mix.inputs if s.name == "A" and s.type == "RGBA"][0], [s for s in mix.inputs if s.name == "B" and s.type == "RGBA"][0]
principal, *secundarias = PORCOES.split(","); pri = reg[principal]; sec = np.zeros(corpo.n)
for k in secundarias: sec = np.maximum(sec, reg[k])
if "outro_lado" in ficha and not ficha["outro_lado"].get("trabalha"): esq = np.clip(corpo.v[:, 0] / .02 + .5, 0, 1); pri, sec = pri * esq, sec * esq  # pinta so o lado que trabalha
me = bpy.data.meshes.new("corpo"); me.from_pydata(cena.v0.tolist(), [], corpo.f.tolist()); me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool)); atr = me.color_attributes.new("musculo", "FLOAT_COLOR", "POINT"); ob = bpy.data.objects.new("corpo", me); sc.collection.objects.link(ob); me.materials.append(mp)
def base_z(d): z = nrm(d); a = nrm(np.cross(X if abs(z @ X) < .9 else Y, z)); return np.stack([a, np.cross(z, a), z], 1)
def forma(p):
    import bmesh; bm = bmesh.new()
    if p["t"] == "cx": bmesh.ops.create_cube(bm, size=2); bmesh.ops.scale(bm, vec=[float(x) for x in p["h"]], verts=bm.verts); bv = min(.014, .45 * float(min(p["h"])) * 1.6)
    else: L = 1. if p["t"] == "cabo" else float(np.linalg.norm(p["b"] - p["a"])); bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=p["r"], radius2=p["r"], depth=L); bv = 0 if p["t"] == "cabo" else min(.007, L * .3, p["r"] * .35)
    if bv: ed = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .6]; bmesh.ops.bevel(bm, geom=ed, offset=bv, segments=3, profile=.5, affect="EDGES")
    m = bpy.data.meshes.new("p"); bm.to_mesh(m); bm.free(); m.materials.append(MAT[p["mat"]][0]); m.shade_smooth() if p["t"] != "cx" else None
    if p["t"] != "cabo": m.set_sharp_from_angle(angle=math.radians(38))
    o = bpy.data.objects.new("p", m); sc.collection.objects.link(o); o.visible_shadow = p["mat"] != "parede"; return o
def poe(o, p):
    from mathutils import Matrix
    if p["t"] == "cx": R, c, e = p["R"], p["c"], 1.
    else: R, c, e = base_z(p["b"] - p["a"]), (p["a"] + p["b"]) / 2, float(np.linalg.norm(p["b"] - p["a"])) if p["t"] == "cabo" else 1.
    if np.linalg.det(R) < 0: R = R * [-1, 1, 1]
    m = np.eye(4); m[:3, :3] = R; m[:3, 2] *= e; m[:3, 3] = c; o.matrix_world = Matrix(m.tolist())
objs = [forma(p) for p in cena.implementos(cena.P0)]
# camera fixa em 3/4: enquadra o corpo inteiro e o implemento em todo o movimento
az, el = math.radians(ficha["camera"]["azimute"]), math.radians(ficha["camera"]["elevacao"]); dirc = np.array([math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)]); pts = []
for u in np.linspace(0, 1, 7):
    P = cena.pose(u); pts.append(corpo.malha(P)[::7])
    for p in cena.implementos(P):
        if p.get("fundo"): continue
        if p["t"] == "cx": pts.append(p["c"] + np.array([[a, b, c] for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]) * p["h"] @ p["R"].T)
        elif p["t"] == "cil": B = base_z(p["b"] - p["a"]); an = np.linspace(0, 2 * np.pi, 12); ci = (np.cos(an)[:, None] * B[:, 0] + np.sin(an)[:, None] * B[:, 1]) * p["r"]; pts += [p["a"] + ci, p["b"] + ci]
pts = np.concatenate(pts); alvo = (pts.min(0) + pts.max(0)) / 2; DIST = 8.; olho = alvo + dirc * DIST; zc = dirc; xc = nrm(np.cross(Z, zc)); yc = np.cross(zc, xc); r = pts - olho; pr = np.stack([r @ xc, r @ yc], 1) / -(r @ zc)[:, None]; lo, hi = pr.min(0), pr.max(0); meio_, tam = (lo + hi) / 2, (hi - lo).max() * 1.10
cam = bpy.data.cameras.new("c"); cam.sensor_width = 36; cam.lens = 36 / tam; cam.shift_x, cam.shift_y = meio_ / tam; co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); from mathutils import Matrix
m = np.eye(4); m[:3, :3] = np.stack([xc, yc, zc], 1); m[:3, 3] = olho; co.matrix_world = Matrix(m.tolist()); sc.camera = co
def luz(nome, d, tam_):
    l = bpy.data.lights.new(nome, "AREA"); l.size = tam_; o = bpy.data.objects.new(nome, l); p = alvo + nrm(d) * 4.2; b = base_z(nrm(d)); m = np.eye(4); m[:3, :3] = b; m[:3, 3] = p; o.matrix_world = Matrix(m.tolist()); sc.collection.objects.link(o); return l
v3 = lambda a, b, c: xc * a + Z * b + nrm(dirc * [1, 1, 0]) * c
LUZES = luz("chave", v3(-.75, 1.05, .9), 2.2), luz("enche", v3(1.1, .35, .8), 3.5), luz("borda", v3(.7, .9, -1.1), 1.8)
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]
# sombra no chao: so a sombra vira alfa (serve para qualquer fundo)
ms = bpy.data.materials.new("sombra"); ms.use_nodes = True; nt = ms.node_tree; nt.nodes.clear(); ms.surface_render_method = "BLENDED"; di = no(nt, "ShaderNodeBsdfDiffuse"); di.inputs[0].default_value = (1, 1, 1, 1); s2 = no(nt, "ShaderNodeShaderToRGB"); nt.links.new(di.outputs[0], s2.inputs[0]); rb = no(nt, "ShaderNodeRGBToBW"); nt.links.new(s2.outputs[0], rb.inputs[0])
mr = no(nt, "ShaderNodeMapRange"); mr.inputs["From Min"].default_value = .08; mr.inputs["From Max"].default_value = .92; nt.links.new(rb.outputs[0], mr.inputs["Value"]); mr.inputs["To Max"].default_value = 0; gc = no(nt, "ShaderNodeNewGeometry"); vd = no(nt, "ShaderNodeVectorMath", operation="DISTANCE"); nt.links.new(gc.outputs["Position"], vd.inputs[0]); vd.inputs[1].default_value = (alvo[0], alvo[1], 0); fa = no(nt, "ShaderNodeMapRange"); raio = float(np.abs(pts[:, :2] - alvo[:2]).max()); fa.inputs["From Min"].default_value = raio * .75; fa.inputs["From Max"].default_value = raio * 1.35; fa.inputs["To Min"].default_value = 1; fa.inputs["To Max"].default_value = 0; nt.links.new(vd.outputs["Value"], fa.inputs["Value"])
mu = no(nt, "ShaderNodeMath", operation="MULTIPLY"); nt.links.new(mr.outputs[0], mu.inputs[0]); nt.links.new(fa.outputs[0], mu.inputs[1]); tr = no(nt, "ShaderNodeBsdfTransparent"); em = no(nt, "ShaderNodeEmission"); em.inputs[0].default_value = (0, 0, 0, 1); mx = no(nt, "ShaderNodeMixShader"); nt.links.new(mu.outputs[0], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); ou = no(nt, "ShaderNodeOutputMaterial"); nt.links.new(mx.outputs[0], ou.inputs[0])
pm = bpy.data.meshes.new("chao"); cz = cena.m.get("chao_z", 0); pm.from_pydata([(-6, -6, cz), (6, -6, cz), (6, 6, cz), (-6, 6, cz)], [], [(0, 1, 2, 3)]); pm.materials.append(ms); sc.collection.objects.link(bpy.data.objects.new("chao", pm))
sc.render.engine = "BLENDER_EEVEE"; ee = sc.eevee; ee.taa_render_samples = 32; ee.use_shadows = True; ee.shadow_ray_count = 2; ee.shadow_step_count = 6
sc.render.resolution_x = sc.render.resolution_y = TAM; sc.render.resolution_percentage = 100; sc.render.film_transparent = True; sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.compression = 15; sc.render.dither_intensity = 0; sc.render.use_stamp = False
def tema(t):
    c = COR[t]
    for k, (m, b) in MAT.items():
        if k != "pele": b.inputs["Base Color"].default_value = (*lin(hexa(c[k])), 1)
    cinza.default_value = (*lin(hexa(c["pele"])), 1); verm.default_value = (*lin(hexa(c["verm"])), 1); mr.inputs["To Min"].default_value = c["sombra"]; bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = c["ambiente"]
    for l, e in zip(LUZES, c["luzes"]): l.energy = e
qs = [0, int(N * .22), int(N * .42), int(N * .70)] if PROVA else list(range(N)); tq = []
for i in qs:
    a = time.time(); u, it = cena.instante(i); P = cena.pose(u); v = corpo.malha(P); me.vertices.foreach_set("co", v.astype(np.float32).ravel()); f = np.clip(pri * (.80 + .20 * it) + sec * (1 - pri) * (.26 + .14 * it), 0, 1); col = np.ones((corpo.n, 4), np.float32); col[:, 0] = f; atr.data.foreach_set("color", col.ravel()); me.update()
    for o, p in zip(objs, cena.implementos(P)): poe(o, p)
    for t in COR: tema(t); sc.render.filepath = os.path.join(SAI, t, "%03d.png" % i); bpy.ops.render.render(write_still=True)
    tq.append(time.time() - a)
d = dict(id=ID, quadros=len(qs), render_s=round(sum(tq), 2), conferencia=conf)
json.dump(d, open(os.path.join(SAI, "render.json"), "w"), ensure_ascii=False, indent=1)
