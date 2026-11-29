// #185 Campos de perfis fictícios que o app recebe, inclusive os que uma tela antiga omite no PUT.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/index.ts";

const OPCIONAIS = {
  ia: { usa: [{ provedor: "claude", acesso: ["assinatura"] }, { provedor: "gemini", acesso: ["gratis"] }], principal: "claude" },
  iaPedidos: { gerar_semana: { esforco: "alto" } },
  iaGuia: { claude_conector: { passos: [0, 1] } },
  saude: ["red_s"],
  treinoAtual: { divisoes: [] },
  divisaoEscolha: { escolha: "manter", assinatura: "peito" },
  equipamentos: ["halteres"],
};

test("#185 recarregar preserva cada opcional, em uma cópia, e ignora tipos incompatíveis", () => {
  const app = C.montarPerfilApp(OPCIONAIS);
  for (const k of Object.keys(OPCIONAIS) as (keyof typeof OPCIONAIS)[]) {
    assert.deepEqual(app[k], OPCIONAIS[k], k);
    assert.notEqual(app[k], OPCIONAIS[k], k);
    for (const invalido of [Array.isArray(OPCIONAIS[k]) ? {} : [], "x", 0, null]) {
      assert.ok(!Object.hasOwn(C.montarPerfilApp({ [k]: invalido }), k), k);
    }
  }
});

test("#185 PUT mantém só os opcionais omitidos, aceita troca e limpeza e conserva o nulo legado do treino", () => {
  const salvo = { ...OPCIONAIS, level: 2 };
  assert.deepEqual(C.manterOpcionais(salvo, { minutes: 45 }), { ...OPCIONAIS, minutes: 45 });
  const explicitos = { ia: { usa: [], testarGratis: false }, iaPedidos: {}, iaGuia: {}, saude: [], equipamentos: [] };
  assert.deepEqual(C.manterOpcionais(salvo, explicitos), { ...OPCIONAIS, ...explicitos });
  const troca = { ia: null, saude: ["gestacao"], treinoAtual: null, divisaoEscolha: null };
  assert.deepEqual(C.manterOpcionais(salvo, troca), { ...OPCIONAIS, ia: null, saude: ["gestacao"] });
  assert.deepEqual(C.manterOpcionais(null, { minutes: 45 }), { minutes: 45 });
});
