// #490 Peso, altura e "como você se vê" juntos podem ser dado de saúde (LGPD art. 11). Esses três vão para o resumo que a IA da pessoa
// lê (`contextSummary`); o consentimento de saúde e a Política têm de nomear os três e o envio. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/index.ts";
import { ITENS_PARA_IA } from "../src/consentimento.ts";

const base = { ...C.DEFAULT_PROFILE, sex: "m", age: 30, heightCm: 170, weightKg: 70, bodyType: "normal" } as Record<string, unknown>;
const texto = (p: Record<string, unknown>) => C.contextSummary(p, 1).texto;

test("todo campo do corpo que muda o resumo da IA está na lista de saúde (nada vai à IA sem estar nomeado)", () => {
  const variacoes: Record<string, unknown> = { sex: "f", age: 31, heightCm: 171, weightKg: 71, bodyType: "acima" };
  const noResumo = Object.keys(variacoes).filter((k) => texto({ ...base, [k]: variacoes[k] }) !== texto(base));
  assert.deepEqual([...noResumo].sort(), Object.keys(variacoes).sort(), "o resumo ainda usa todos os cinco campos do corpo");
  for (const k of ["heightCm", "weightKg", "bodyType"]) assert.ok(C.CAMPOS_CORPO_SAUDE.includes(k as never), `${k} é dado de saúde no resumo`);
  assert.deepEqual([...C.CAMPOS_CORPO_SAUDE].sort(), ["bodyType", "heightCm", "weightKg"]);
});

test("a frase do corpo nomeia os três campos como a pessoa os conhece, diz que é saúde e que vai ao resumo da IA", () => {
  const f = C.FRASE_CORPO_SAUDE;
  for (const k of C.CAMPOS_CORPO_SAUDE) assert.ok(f.includes(C.PERFIL_ROTULO[k]), `a frase nomeia "${C.PERFIL_ROTULO[k]}"`);
  assert.match(f, /saúde/);
  assert.match(f, /consentimento/);
  assert.match(f, /resumo que a sua IA lê/);
  assert.match(f, /se você usar uma/);
});

test("a frase não promete o que o app não faz nem usa palavra proibida", () => {
  assert.doesNotMatch(C.FRASE_CORPO_SAUDE, /diagn[óo]stic|prescri|corrig|proteg|fortalec|previn|recuper|reabilit|cintura/i);
});

test("peso, altura e corpo não têm item de consentimento próprio: entram em saude_dados, que o envio à IA já exige", () => {
  assert.ok(ITENS_PARA_IA.includes("saude_dados"));
});
