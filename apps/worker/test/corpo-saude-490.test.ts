// #490 O que do corpo chega à IA (ciclo_estado, ciclo_diario, o Chat do app) está listado aqui. Campo novo do corpo nesses caminhos faz o teste
// falhar: quem acrescentar tem de decidir se é dado de saúde, atualizar CAMPOS_CORPO_SAUDE, a frase (core) e a Política (seção 2). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
const ler = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");
/** Nomes de campo do corpo (perfil, check-in, metas) que o código pode escrever. */
const CORPO = /weightKg|weight_kg|heightCm|altura_cm|alturaCm|peso_kg|pesoKg|bodyType|fatWhere|\bpeso:|cinturaCm|bracoCm|ombroCm/g;
const achados = (rel: string) => [...new Set(ler(rel).match(CORPO) ?? [])].sort();

// Caminhos que levam dado à IA. O Chat do app só lê pelas ferramentas do MCP (mcp.ts e mcp-treino.ts): os dois cerebro-chat não citam campo do corpo.
const CAMINHOS: Record<string, string[]> = {
  "apps/worker/src/mcp.ts": ["bodyType", "heightCm", "peso:", "weightKg", "weight_kg"], // contextSummary (perfil) e o peso dos check-ins
  "apps/worker/src/mcp-treino.ts": ["weight_kg"], // peso dos check-ins
  "packages/core/src/contexto.ts": ["bracoCm", "cinturaCm", "pesoKg"], // metas do objetivo (alvo, não medida)
  "apps/worker/src/cerebro-chat.ts": [],
  "packages/core/src/cerebro-chat.ts": [],
  "packages/core/src/cerebro.ts": [],
};
const COLUNAS_CHECKIN = ["date", "energy", "food", "sleep_h", "soreness", "stress", "weight_kg"];

test("cada caminho que leva dado à IA cita só os campos do corpo já revistos (peso, altura e como você se vê)", () => {
  for (const [rel, esperado] of Object.entries(CAMINHOS)) assert.deepEqual(achados(rel), [...esperado].sort(), `${rel}: campo do corpo novo ou removido; revise o consentimento e a Política`);
});

test("os check-ins que vão à IA (ciclo_estado e ciclo_diario) leem só as colunas já revistas: nenhuma medida nova do corpo", () => {
  for (const rel of ["apps/worker/src/mcp.ts", "apps/worker/src/mcp-treino.ts"]) {
    const selects = [...ler(rel).matchAll(/SELECT\s+([^"`]*?)\s+FROM checkin/g)].map((m) => m[1]);
    assert.ok(selects.length > 0, `${rel}: lê os check-ins`);
    for (const lista of selects) {
      const colunas = lista.split(",").map((c) => c.trim().split(/\s+AS\s+/i)[0]);
      for (const c of colunas) assert.ok(COLUNAS_CHECKIN.includes(c), `${rel}: coluna "${c}" do check-in vai à IA sem revisão`);
    }
  }
});

test("o detector pega um campo novo do corpo (cintura, altura em outro nome)", () => {
  for (const t of ["x.cinturaCm", "heightCm", "o.weightKg", "bodyType"]) assert.ok(t.match(CORPO), t);
});
