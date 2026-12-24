import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG } from "../../packages/core/src/index.ts";
import { INFO } from "../../packages/core/src/catalog-info.ts";

type Dados = Record<string, any>;
const aqui = import.meta.dirname;
const le = (pasta: string): Record<string, Dados> => Object.fromEntries(readdirSync(join(aqui, pasta)).filter((f) => f.endsWith(".json"))
  .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(aqui, pasta, f), "utf8"))]));
const FICHAS = le("fichas"), MOLDES = le("moldes");
const IDS = new Set(CATALOG.map((e) => e.id));
const objeto = (v: unknown): v is Dados => typeof v === "object" && v !== null && !Array.isArray(v);
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** O mesmo merge de motor/cena.py: um nível só. */
const junta = (molde: Dados, ficha: Dados): Dados => ({ ...molde, ...Object.fromEntries(Object.entries(ficha).map(([k, v]) => [k, objeto(v) && k in molde ? { ...molde[k], ...v } : v])) });

function problemas(id: string, f: Dados): string[] {
  const p: string[] = [], molde = MOLDES[f.molde], info = INFO[id];
  if (!IDS.has(id) || !info) return ["ID fora do catálogo"];
  if (f.porcao_principal !== info.subMuscles[0]) p.push(`porção principal é ${info.subMuscles[0]} no catálogo`);
  const outras = [...info.subMuscles.slice(1), ...info.secondary];
  if (!igual([...(f.porcoes_secundarias ?? [])].sort(), outras.sort())) p.push(`porções secundárias são ${outras} no catálogo`);
  if (!f.fontes?.some((x: Dados) => x.titulo && /^https:\/\//.test(x.url))) p.push("sem fonte");
  if (!molde) return [...p, "molde inexistente"];
  for (const [k, v] of Object.entries(f)) for (const [c, x, m] of objeto(v) ? Object.entries(v).map(([s, y]) => [`${k}.${s}`, y, molde[k]?.[s]]) : [[k, v, molde[k]]])
    if (igual(x, m)) p.push(`${c} repete o molde`);
  const r = junta(molde, f);
  for (const [k, v] of Object.entries(r.angulos)) if (Array.isArray(v) && v.length !== r.quadros.length) p.push(`ângulo ${k} precisa de ${r.quadros.length} valores`);
  if (Object.keys(r.quadros_descricao).length !== r.quadros.length) p.push("uma descrição por quadro-chave");
  return p;
}

test("#675 toda ficha de animação bate com o catálogo e com o molde", () => {
  assert.ok(Object.keys(FICHAS).length >= 10);
  for (const [id, f] of Object.entries(FICHAS)) assert.deepEqual(problemas(id, f), [], id);
});

test("#675 a conferência pega ID, porção, molde, fonte e repetição errados", () => {
  const id = "Side_Lateral_Raise", f = FICHAS[id]!;
  assert.deepEqual(problemas("Nao_Existe", f), ["ID fora do catálogo"]);
  for (const [troca, erro] of [[{ porcao_principal: "pant" }, /principal/], [{ porcoes_secundarias: ["pant"] }, /secundárias/], [{ molde: "nada" }, /molde inexistente/], [{ fontes: [] }, /sem fonte/],
    [{ camera: MOLDES[f.molde]!.camera }, /repete o molde/], [{ angulos: { cotovelo: [1, 2, 3] } }, /precisa de 2/]] as const)
    assert.match(problemas(id, { ...f, ...troca }).join("; "), erro);
});

test("#675 nenhum ID de exercício no código do motor", () => {
  const codigo = ["motor", "."].flatMap((d) => readdirSync(join(aqui, d)).filter((f) => /\.(py|mjs)$/.test(f)).map((f) => readFileSync(join(aqui, d, f), "utf8"))).join("\n");
  assert.deepEqual([...IDS].filter((id) => new RegExp(`\\b${id}\\b`).test(codigo)), []);
});
