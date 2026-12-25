import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG, SUB_MUSCLE_IDS } from "../../packages/core/src/index.ts";
import { CABECA, INFO } from "../../packages/core/src/catalog-info.ts";
// @ts-expect-error módulo .mjs sem tipos
import { porcoes } from "./porcoes.mjs";

type Dados = Record<string, any>;
const aqui = import.meta.dirname;
const le = (pasta: string): Record<string, Dados> => Object.fromEntries(readdirSync(join(aqui, pasta)).filter((f) => f.endsWith(".json"))
  .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(aqui, pasta, f), "utf8"))]));
const FICHAS = le("fichas"), MOLDES = le("moldes");
const IDS = new Set(CATALOG.map((e) => e.id));
/** As peças que o motor tem, lidas do próprio código: a lista mora num lugar só. */
const motor = (f: string) => readFileSync(join(aqui, "motor", f), "utf8");
const registro = (f: string) => new Set(motor(f).match(/ = \{f\.__name__: f for f in \(([^)]+)\)\}/)![1]!.split(", "));
const BASES = registro("bases.py"), IMPLEMENTOS = registro("implementos.py"), MAOS = registro("maos.py");
const REGIOES = new Set([...motor("boneco.py").matchAll(/\br\["(\w+)"\] = /g)].map((m) => m[1]!));
/** Os nomes que o código lê de um objeto: x["nome"], x.get("nome") e "nome" in x. */
const lidos = (codigo: string, x: string) => new Set([...codigo.matchAll(new RegExp(`(?<![\\w.])(?:${x})(?:\\["(\\w+)"\\]|\\.get\\("(\\w+)")|"(\\w+)" (?:not )?in (?:${x})(?![\\w.])`, "g"))].map((m) => (m[1] ?? m[2] ?? m[3])!));
const CODIGO = readdirSync(join(aqui, "motor")).filter((f) => f.endsWith(".py")).map(motor).join("\n");
const PERNA = CODIGO.match(/for x in \(("quadril"[^)]*)\)/)![1]!.replaceAll('"', "").split(", ");
const CHAVES: Record<string, Set<string>> = {
  angulos: new Set([...lidos(CODIGO, "q|ang"), ...PERNA].filter((k) => k !== "u" && k !== "G")), // u e G são contas do motor
  montagem: lidos(CODIGO, "s\\.m|s\\.guia\\.m|m|cena\\.m|ficha\\[\"montagem\"\\]"), pegada: lidos(CODIGO, "s\\.pegada|pegada"), camera: lidos(CODIGO, "ficha\\[\"camera\"\\]"),
};
/** As opções de cada implemento: o que a função dele lê de "op" (e de "b", o braço da máquina). */
const OPCOES = Object.fromEntries([...IMPLEMENTOS].map((n) => { const c = motor("implementos.py").split(`\ndef ${n}(`)[1]!.split(/\n(?:def |IMPLEMENTOS)/)[0]!; return [n, { op: lidos(c, "op"), braco: lidos(c, "b") }]; }));
const CAMPOS = new Set(["molde", "implemento", "pegada", "montagem", "quadros", "angulos", "fases", "camera", "encosta", "outro_lado", "porcoes", "adaptacao", "fontes"]);
const DEDOS = new Set([...motor("boneco.py").match(/cur = \{(.*?)\}\[dedos\]/)![1]!.matchAll(/"(\w+)":/g)].map((m) => m[1]!));
const PARTES = new Set([...motor("cena.py").match(/PARTES = dict\((.*)\)\n/)![1]!.matchAll(/(\w+)=/g)].map((m) => m[1]!));
const objeto = (v: unknown): v is Dados => typeof v === "object" && v !== null && !Array.isArray(v);
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** O mesmo merge de motor/cena.py: um nível só. */
const junta = (molde: Dados, ficha: Dados): Dados => ({ ...molde, ...Object.fromEntries(Object.entries(ficha).map(([k, v]) => [k, objeto(v) && k in molde ? { ...molde[k], ...v } : v])) });

function problemas(id: string, f: Dados): string[] {
  const p: string[] = [], molde = MOLDES[f.molde];
  if (!IDS.has(id) || !INFO[id]) return ["ID fora do catálogo"];
  const fora = porcoes(id, f).filter((x: string) => !REGIOES.has(x));
  if (fora.length) p.push(`porção sem região no motor: ${fora}`);
  if (igual(f.porcoes, porcoes(id, {}))) p.push("porcoes repete o catálogo");
  if (!f.fontes?.length) p.push("sem fonte");
  if (!f.fontes?.every((x: Dados) => x.titulo && x.usado_para && x.leitura && /^https:\/\//.test(x.url))) p.push("fonte incompleta ou sem https");
  if (!molde) return [...p, "molde inexistente"];
  for (const [k, v] of Object.entries(f)) for (const [c, x, m] of objeto(v) ? Object.entries(v).map(([s, y]) => [`${k}.${s}`, y, molde[k]?.[s]]) : [[k, v, molde[k]]])
    if (igual(x, m)) p.push(`${c} repete o molde`);
  const r = junta(molde, f), estranhas = (nome: string, o: Dados, tem: Set<string>) => { for (const k of Object.keys(o)) if (!tem.has(k)) p.push(`${nome}.${k} não existe no motor`); };
  estranhas("ficha", r, CAMPOS);
  // o outro lado é a mesma ficha com as diferenças dele
  for (const l of r.outro_lado ? [r, junta(r, r.outro_lado)] : [r]) {
    for (const [campo, tem] of Object.entries(CHAVES)) estranhas(campo, l[campo] ?? {}, tem);
    for (const [k, v] of Object.entries(l.angulos)) if (Array.isArray(v) && v.length !== r.quadros.length) p.push(`ângulo ${k} precisa de ${r.quadros.length} valores`);
    if (!BASES.has(l.montagem.base)) p.push(`base ${l.montagem.base} não existe no motor`);
    if (!MAOS.has(l.montagem.maos)) p.push(`mãos ${l.montagem.maos} não existe no motor`);
    if (l.pegada?.dedos !== undefined && !DEDOS.has(l.pegada.dedos)) p.push(`dedos ${l.pegada.dedos} não existe no motor`);
  }
  if (!r.fases.every((x: Dados) => x.segundos > 0)) p.push("fase sem duração");
  for (const [nome, op] of Object.entries<any>(r.implemento)) {
    if (!IMPLEMENTOS.has(nome)) { p.push(`implemento ${nome} não existe no motor`); continue; }
    if (op === null) continue; // null tira a peça do molde
    if (!objeto(op)) { p.push(`implemento ${nome} precisa ser objeto ou null`); continue; }
    estranhas(nome, op, OPCOES[nome]!.op); estranhas(`${nome}.braco`, op.braco ?? {}, OPCOES[nome]!.braco);
  }
  for (const [parte, nome, mm, lado] of r.encosta ?? []) if (!PARTES.has(parte) || !r.implemento[nome] || !(Number.isFinite(mm) && mm >= 0) || !(lado === undefined || (["outro", "este"].includes(lado) && r.outro_lado))) p.push(`encosta ${parte}/${nome} inválido`);
  // sem nada (salto) só quem o catálogo diz que não usa equipamento
  if (!Object.values(r.implemento).some(Boolean) && CATALOG.find((e) => e.id === id)!.eq.length) p.push("sem implemento");
  if (r.implemento.parede && !Number.isFinite(r.montagem.parede)) p.push("parede sem posição");
  return p;
}

test("#675 toda ficha de animação bate com o catálogo e com o molde", () => {
  assert.ok(Object.keys(FICHAS).length >= 10);
  for (const [id, f] of Object.entries(FICHAS)) assert.deepEqual(problemas(id, f), [], id);
});

test("#675 a conferência pega ID, porção, molde, fonte e repetição errados", () => {
  const id = "Side_Lateral_Raise", f = FICHAS[id]!;
  assert.deepEqual(problemas("Nao_Existe", f), ["ID fora do catálogo"]);
  assert.match(problemas(id, { ...f, implemento: { halteres: null } }).join("; "), /sem implemento/);
  assert.match(problemas("Pullups", { ...FICHAS.Pullups!, implemento: { barra_fixa: null } }).join("; "), /sem implemento/); // peso do corpo, mas com barra
  const fases = [{ ...MOLDES[f.molde]!.fases[0], segundos: 0 }];
  for (const [troca, erro] of [[{ porcoes: ["nada"] }, /porção sem região/], [{ porcoes: porcoes(id, {}) }, /repete o catálogo/], [{ molde: "nada" }, /molde inexistente/],
    [{ fontes: [] }, /sem fonte/], [{ fontes: [...f.fontes, { ...f.fontes[0], url: "http://a.b" }] }, /sem https/], [{ camera: MOLDES[f.molde]!.camera }, /repete o molde/],
    [{ angulos: { cotovelo: [1, 2, 3] } }, /precisa de 2/], [{ fases }, /fase sem duração/], [{ montagem: { base: "nada" } }, /base nada/], [{ montagem: { maos: "nada" } }, /mãos nada/], [{ pegada: { dedos: "abertaa" } }, /dedos abertaa/], [{ implemento: { parede: {} } }, /parede sem posição/], [{ implemento: { nada: {} } }, /implemento nada/],
    [{ outro_lado: { angulos: { cotovelo: [1, 2, 3] } } }, /precisa de 2/],
    [{ cabeca: "longa" }, /ficha\.cabeca não existe/], [{ angulos: { troncoo: 1 } }, /angulos\.troncoo/], [{ montagem: { pes: 1 } }, /montagem\.pes /], [{ camera: { zoom: 1 } }, /camera\.zoom/],
    [{ implemento: { banco: { encostoo: "peito" } } }, /banco\.encostoo/], [{ implemento: { nada: false } }, /implemento nada/], [{ implemento: { banco: false } }, /precisa ser objeto ou null/],
    [{ implemento: { maquina: { braco: { emm: "mao" } } } }, /maquina\.braco\.emm/], [{ encosta: [["nada", "halteres", 5]] }, /encosta nada/], [{ encosta: [["mao", "halteres", null]] }, /encosta mao/], [{ encosta: [["mao", "halteres", 5, "outro"]] }, /encosta mao/], [{ outro_lado: { angulos: { joelhoo: 1 } } }, /angulos\.joelhoo/]] as const)
    assert.match(problemas(id, { ...f, ...troca }).join("; "), erro);
});

test("#675 o motor pinta todas as porções do catálogo", () => {
  assert.deepEqual(SUB_MUSCLE_IDS.filter((p) => !REGIOES.has(p)), []);
});

test("#676 a cabeça do músculo vira a principal e o resto dele fica como secundário", () => {
  for (const [id, cabeca] of Object.entries(CABECA)) {
    const lista: string[] = porcoes(id, {}), nome = `${CATALOG.find((e) => e.id === id)!.m}_${cabeca}`;
    assert.equal(lista[0], nome, id); assert.ok(REGIOES.has(nome), nome);
    assert.deepEqual(new Set(lista), new Set([nome, ...INFO[id]!.subMuscles, ...INFO[id]!.secondary]), id);
  }
  for (const r of ["biceps_longa", "biceps_curta", "triceps_longa", "triceps_lateral", "triceps_medial", "antebraco_frente", "antebraco_tras"]) assert.ok(REGIOES.has(r), r);
});

test("#676 nenhuma região de músculo é vazia no boneco", { skip: !existsSync(join(aqui, ".saida/corpo.npz")) && "falta o boneco (npm run animacoes:preparo)" }, () => {
  const r = spawnSync("python3", ["-B", "-c", "import json; from boneco import Corpo; print(json.dumps({k: int((v > .5).sum()) for k, v in Corpo().regioes().items()}))"], { cwd: join(aqui, "motor"), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(Object.entries(JSON.parse(r.stdout)).filter(([, n]) => (n as number) < 50), []);
});

test("#676 toda peça do motor é usada por alguma ficha", () => {
  const usa = Object.values(FICHAS).map((f) => junta(MOLDES[f.molde]!, f)), lados = usa.flatMap((r) => (r.outro_lado ? [r, junta(r, r.outro_lado)] : [r]));
  const sobra = (tem: Set<string>, usados: string[]) => [...tem].filter((x) => !usados.includes(x));
  assert.deepEqual(sobra(BASES, lados.map((r) => r.montagem.base)), []);
  assert.deepEqual(sobra(MAOS, lados.map((r) => r.montagem.maos)), []);
  assert.deepEqual(sobra(IMPLEMENTOS, usa.flatMap((r) => Object.keys(r.implemento).filter((k) => r.implemento[k]))), []);
  for (const n of IMPLEMENTOS) assert.deepEqual(sobra(OPCOES[n]!.op, usa.flatMap((r) => Object.keys(r.implemento[n] ?? {}))), [], n);
  for (const [campo, tem] of Object.entries(CHAVES)) assert.deepEqual(sobra(tem, lados.flatMap((r) => Object.keys(r[campo] ?? {}))), [], campo);
  assert.deepEqual(sobra(new Set(Object.keys(MOLDES)), Object.values(FICHAS).map((f) => f.molde)), []);
});

test("#675 nenhum ID de exercício no código do motor", () => {
  const codigo = ["motor", "."].flatMap((d) => readdirSync(join(aqui, d)).filter((f) => /\.(py|mjs)$/.test(f)).map((f) => readFileSync(join(aqui, d, f), "utf8"))).join("\n");
  assert.deepEqual([...IDS].filter((id) => new RegExp(`\\b${id}\\b`).test(codigo)), []);
});

test("#675 todo arquivo do motor diz a licença (GPL, por usar a API do Blender)", () => {
  for (const f of readdirSync(join(aqui, "motor")).filter((x) => x.endsWith(".py"))) assert.match(motor(f), /^# SPDX-License-Identifier: GPL-3\.0-or-later\n/, f);
});
