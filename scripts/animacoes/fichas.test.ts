import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG, SUB_MUSCLE_IDS } from "../../packages/core/src/index.ts";
import { INFO } from "../../packages/core/src/catalog-info.ts";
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
  const r = junta(molde, f);
  // o outro lado é a mesma ficha com as diferenças dele
  for (const l of r.outro_lado ? [r, junta(r, r.outro_lado)] : [r]) {
    for (const [k, v] of Object.entries(l.angulos)) if (Array.isArray(v) && v.length !== r.quadros.length) p.push(`ângulo ${k} precisa de ${r.quadros.length} valores`);
    if (!BASES.has(l.montagem.base)) p.push(`base ${l.montagem.base} não existe no motor`);
    if (!MAOS.has(l.montagem.maos)) p.push(`mãos ${l.montagem.maos} não existe no motor`);
  }
  if (!r.fases.every((x: Dados) => x.segundos > 0)) p.push("fase sem duração");
  for (const [nome, op] of Object.entries(r.implemento)) if (op && !IMPLEMENTOS.has(nome)) p.push(`implemento ${nome} não existe no motor`);
  if (!Object.values(r.implemento).some(Boolean)) p.push("sem implemento");
  return p;
}

test("#675 toda ficha de animação bate com o catálogo e com o molde", () => {
  assert.ok(Object.keys(FICHAS).length >= 10);
  for (const [id, f] of Object.entries(FICHAS)) assert.deepEqual(problemas(id, f), [], id);
});

test("#675 a conferência pega ID, porção, molde, fonte e repetição errados", () => {
  const id = "Side_Lateral_Raise", f = FICHAS[id]!;
  assert.deepEqual(problemas("Nao_Existe", f), ["ID fora do catálogo"]);
  const fases = [{ ...MOLDES[f.molde]!.fases[0], segundos: 0 }];
  for (const [troca, erro] of [[{ porcoes: ["nada"] }, /porção sem região/], [{ porcoes: porcoes(id, {}) }, /repete o catálogo/], [{ molde: "nada" }, /molde inexistente/],
    [{ fontes: [] }, /sem fonte/], [{ fontes: [...f.fontes, { ...f.fontes[0], url: "http://a.b" }] }, /sem https/], [{ camera: MOLDES[f.molde]!.camera }, /repete o molde/],
    [{ angulos: { cotovelo: [1, 2, 3] } }, /precisa de 2/], [{ fases }, /fase sem duração/], [{ montagem: { base: "nada" } }, /base nada/], [{ montagem: { maos: "nada" } }, /mãos nada/], [{ implemento: { nada: {} } }, /implemento nada/],
    [{ outro_lado: { angulos: { cotovelo: [1, 2, 3] } } }, /precisa de 2/], [{ cabeca: "nada" }, /porção sem região/]] as const)
    assert.match(problemas(id, { ...f, ...troca }).join("; "), erro);
});

test("#675 o motor pinta todas as porções do catálogo", () => {
  assert.deepEqual(SUB_MUSCLE_IDS.filter((p) => !REGIOES.has(p)), []);
});

test("#676 a cabeça do músculo vira a principal e o resto dele fica como secundário", () => {
  const id = "Dumbbell_Bicep_Curl", base = porcoes(id, {});
  assert.deepEqual(porcoes(id, { cabeca: "longa" }), ["biceps_longa", ...base]);
  assert.deepEqual(porcoes("Triceps_Pushdown", { cabeca: "lateral" }), porcoes("Triceps_Pushdown", {}));
  for (const r of ["biceps_longa", "biceps_curta", "triceps_longa", "triceps_lateral", "triceps_medial", "antebraco_frente", "antebraco_tras"]) assert.ok(REGIOES.has(r), r);
});

test("#676 toda peça do motor é usada por alguma ficha", () => {
  const usa = Object.values(FICHAS).map((f) => junta(MOLDES[f.molde]!, f)), lados = usa.flatMap((r) => (r.outro_lado ? [r, junta(r, r.outro_lado)] : [r]));
  const sobra = (tem: Set<string>, usados: string[]) => [...tem].filter((x) => !usados.includes(x));
  assert.deepEqual(sobra(BASES, lados.map((r) => r.montagem.base)), []);
  assert.deepEqual(sobra(MAOS, lados.map((r) => r.montagem.maos)), []);
  assert.deepEqual(sobra(IMPLEMENTOS, usa.flatMap((r) => Object.keys(r.implemento).filter((k) => r.implemento[k]))), []);
  assert.deepEqual(sobra(new Set(Object.keys(MOLDES)), Object.values(FICHAS).map((f) => f.molde)), []);
});

test("#675 nenhum ID de exercício no código do motor", () => {
  const codigo = ["motor", "."].flatMap((d) => readdirSync(join(aqui, d)).filter((f) => /\.(py|mjs)$/.test(f)).map((f) => readFileSync(join(aqui, d, f), "utf8"))).join("\n");
  assert.deepEqual([...IDS].filter((id) => new RegExp(`\\b${id}\\b`).test(codigo)), []);
});

test("#675 todo arquivo do motor diz a licença (GPL, por usar a API do Blender)", () => {
  for (const f of readdirSync(join(aqui, "motor")).filter((x) => x.endsWith(".py"))) assert.match(motor(f), /^# SPDX-License-Identifier: GPL-3\.0-or-later\n/, f);
});
