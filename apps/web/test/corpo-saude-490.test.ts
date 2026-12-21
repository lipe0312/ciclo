// #490 A Política nomeia peso, altura e "como você se vê" como dado de saúde e diz que vão ao resumo da IA; as telas que pedem esses
// campos usam a mesma frase do core. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CAMPOS_CORPO_SAUDE, FRASE_CORPO_SAUDE, PERFIL_ROTULO } from "@ciclo/core";

const WEB = join(import.meta.dirname, "..");
const lerPolitica = () => readFileSync(join(WEB, "..", "..", "docs/legal/privacidade.md"), "utf8");
const tela = (arq: string) => readFileSync(join(WEB, "src/screens", arq), "utf8");

test("Política seção 2: item próprio do corpo, nomeando os três campos, o consentimento de saúde e o resumo da IA", () => {
  const sec2 = lerPolitica().split(/^## 2\./m)[1].split(/^## 3\./m)[0];
  const item = sec2.split("\n").find((l) => l.startsWith("- **Seu corpo"));
  assert.ok(item, "item 'Seu corpo' na seção 2");
  for (const k of [...CAMPOS_CORPO_SAUDE, "fatWhere"]) assert.ok(item.includes(PERFIL_ROTULO[k]), `nomeia "${PERFIL_ROTULO[k]}"`);
  assert.match(item, /dado sensível/);
  assert.match(item, /consentimento específico de saúde/);
  assert.match(item, /resumo de contexto que a IA que você conectar ou o Chat do app lê/);
  assert.match(item, /"onde acumula gordura" não vai para a IA/);
  assert.match(item, /Sem IA, esses dados não vão para nenhum provedor de IA\./);
  assert.ok(item.includes("parte de saúde e treino"), "não parece uma 2ª categoria");
  assert.match(sec2, /- \*\*Saúde e treino[^\n]*item "Seu corpo"/, "o item Saúde e treino aponta para Seu corpo");
});

test("Perfil e Primeiros passos mostram a frase do core onde a pessoa informa peso, altura e como se vê", () => {
  assert.match(tela("perfil/index.tsx"), /FRASE_CORPO_SAUDE/);
  assert.match(tela("primeiros-passos/index.tsx"), /FRASE_CORPO_SAUDE/);
  assert.ok(FRASE_CORPO_SAUDE.length < 260, "frase curta, cabe sob o título em 390 px");
});
