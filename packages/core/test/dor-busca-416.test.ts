// #416 Porções de dor: 26 porções com lado + 16 articulações, nomes com lado e busca por nome popular. Só dados e regra (sem tela).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, GRUPOS_DOR, JOINTS_DOR, PAIN_ARTICULACOES, PAIN_PORCOES, PAIN_REGIONS, REGION_BY_ID, buscarDor, nomeDor, painBlocks } from "../src/index.ts";

// Os 16 ids que já podem estar gravados em `pain.region`: continuam valendo, com a mesma articulação e o mesmo nome.
const ANTIGOS: [string, string, string][] = [
  ["cervical", "Pescoço / cervical", "cervical"], ["ombro_e", "Ombro · lado esquerdo", "ombro"], ["ombro_d", "Ombro · lado direito", "ombro"],
  ["escapula_e", "Escápula · lado esquerdo", "escapula"], ["escapula_d", "Escápula · lado direito", "escapula"], ["cotovelo_e", "Cotovelo · lado esquerdo", "cotovelo"],
  ["cotovelo_d", "Cotovelo · lado direito", "cotovelo"], ["punho_e", "Punho · lado esquerdo", "punho"], ["punho_d", "Punho · lado direito", "punho"],
  ["lombar", "Lombar", "lombar"], ["quadril_e", "Quadril · lado esquerdo", "quadril"], ["quadril_d", "Quadril · lado direito", "quadril"],
  ["joelho_e", "Joelho · lado esquerdo", "joelho"], ["joelho_d", "Joelho · lado direito", "joelho"], ["tornozelo_e", "Tornozelo · lado esquerdo", "tornozelo"], ["tornozelo_d", "Tornozelo · lado direito", "tornozelo"],
];

test("16 ids antigos intactos: mesma articulação e o nome escrito com lado (#443); as 16 vêm primeiro e a lista de articulações é só elas", () => {
  assert.equal(PAIN_ARTICULACOES.length, 16);
  assert.deepEqual(PAIN_REGIONS.slice(0, 16).map((r) => [r.id, r.nm, r.joint]), ANTIGOS);
  assert.deepEqual(PAIN_ARTICULACOES.map((r) => r.id), ANTIGOS.map((a) => a[0]));
});

test("26 porções × 2 lados = 52 ids novos, sem id repetido, todos com articulação válida, grupo, vistas e sinônimos", () => {
  assert.equal(PAIN_PORCOES.length, 52);
  assert.equal(PAIN_REGIONS.length, 68);
  const ids = PAIN_REGIONS.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "id repetido");
  const prefixos = new Set(PAIN_PORCOES.map((r) => r.id.slice(0, -2)));
  assert.equal(prefixos.size, 26);
  for (const b of prefixos) assert.deepEqual(PAIN_PORCOES.filter((r) => r.id.slice(0, -2) === b).map((r) => r.id).sort(), [`${b}-d`, `${b}-e`]);
  // a articulação `lombar` e a porção `lombar-e/-d` (músculo) têm bases diferentes
  assert.equal(REGION_BY_ID.lombar.base, "lombar");
  assert.equal(REGION_BY_ID["lombar-e"].base, "lombar-musculo");
  assert.deepEqual(buscarDor("eretores").map((r) => [r.base, r.ids]), [["lombar-musculo", ["lombar-e", "lombar-d"]]]);
  for (const r of PAIN_REGIONS) {
    assert.ok(JOINTS_DOR.includes(r.joint), `${r.id} articulação`);
    assert.ok(GRUPOS_DOR.includes(r.grupo), `${r.id} grupo`);
    assert.ok(r.vistas.length >= 1 && r.vistas.every((v) => v === "frente" || v === "costas"), `${r.id} vistas`);
    assert.ok(r.vistas.includes(r.view), `${r.id} view`);
    assert.ok(Array.isArray(r.sinonimos), `${r.id} sinônimos`);
    assert.equal(REGION_BY_ID[r.id], r);
  }
  for (const r of PAIN_PORCOES) assert.ok(r.sinonimos.length > 0, `${r.id} sem "também acha por"`);
});

test("os 6 grupos da Lista, nesta ordem, e todos têm porção", () => {
  assert.deepEqual([...GRUPOS_DOR], ["Pescoço e coluna", "Ombros e escápulas", "Braços", "Tronco", "Quadril e coxas", "Pernas e pés"]);
  for (const g of GRUPOS_DOR) assert.ok(PAIN_REGIONS.some((r) => r.grupo === g), g);
  const porGrupo = (g: string) => new Set(PAIN_PORCOES.filter((r) => r.grupo === g).map((r) => r.id.slice(0, -2))).size;
  assert.deepEqual(GRUPOS_DOR.map(porGrupo), [3, 5, 3, 6, 7, 2]); // §4.2: 3 + 5 + 3 + 6 + 7 + 2 = 26
});

test("mão, pé e fáscia plantar ficam de fora", () => {
  for (const r of PAIN_REGIONS) assert.doesNotMatch(r.id, /^(mao|pe-|fascia)/);
  assert.deepEqual(buscarDor("fascia plantar"), []);
  assert.deepEqual(buscarDor("mao"), []);
});

test("nomeDor: 'Nome · lado direito' (e esquerdo); sem lado, o nome; id desconhecido, null", () => {
  assert.equal(nomeDor("panturrilha-d"), "Panturrilha · lado direito");
  assert.equal(nomeDor("manguito-e"), "Manguito rotador · lado esquerdo");
  assert.equal(nomeDor("posterior-d"), "Posterior de coxa · lado direito");
  assert.equal(nomeDor("ombro_d"), "Ombro · lado direito");
  assert.equal(nomeDor("escapula_e"), "Escápula · lado esquerdo");
  assert.equal(nomeDor("cervical"), "Pescoço / cervical");
  assert.equal(nomeDor("lombar"), "Lombar");
  assert.equal(nomeDor("ombro_esq"), null);
  assert.equal(nomeDor("__proto__"), null);
  for (const r of PAIN_REGIONS) assert.equal(r.nm, nomeDor(r.id), r.id); // #443 uma fonte só: `nm` e `nomeDor` não divergem em nenhum dos 68 ids
});

const nomes = (q: string) => buscarDor(q).map((r) => r.nome);

test("busca §4.1: batata, isquio, omoplata, TFL", () => {
  assert.deepEqual(nomes("batata"), ["Panturrilha"]);
  assert.deepEqual(nomes("isquio"), ["Posterior de coxa"]);
  assert.deepEqual(nomes("omoplata"), ["Escápula"]);
  assert.deepEqual(nomes("TFL"), ["Lateral da coxa"]);
});

test("busca §4.2: pulso → Punho, patela e menisco → Joelho, tendão de aquiles → Tornozelo", () => {
  assert.deepEqual(nomes("pulso"), ["Punho"]);
  assert.deepEqual(nomes("patela"), ["Joelho"]);
  assert.deepEqual(nomes("menisco"), ["Joelho"]);
  assert.deepEqual(nomes("tendão de aquiles"), ["Tornozelo"]);
  assert.deepEqual(nomes("tendao de aquiles"), ["Tornozelo"]);
});

test("busca: resultado traz id base, se tem lado, os ids gravados, grupo e vistas", () => {
  const [pant] = buscarDor("batata");
  assert.deepEqual({ base: pant.base, lado: pant.lado, ids: pant.ids, grupo: pant.grupo, vistas: pant.vistas, tipo: pant.tipo },
    { base: "panturrilha", lado: true, ids: ["panturrilha-e", "panturrilha-d"], grupo: "Pernas e pés", vistas: ["costas"], tipo: "porcao" });
  const [joelho] = buscarDor("menisco");
  assert.deepEqual({ base: joelho.base, lado: joelho.lado, ids: joelho.ids, tipo: joelho.tipo }, { base: "joelho", lado: true, ids: ["joelho_e", "joelho_d"], tipo: "articulacao" });
  const [lombar] = buscarDor("coluna");
  assert.deepEqual({ lado: lombar.lado, ids: lombar.ids }, { lado: false, ids: ["lombar"] }); // sem lado: "Marcar"
  assert.deepEqual(buscarDor("deltoide lateral")[0].vistas, ["frente", "costas"]);
  for (const r of buscarDor("coxa")) for (const id of r.ids) assert.ok(REGION_BY_ID[id], id);
});

test("busca: minúsculas, sem acento, cada palavra precisa aparecer (ordem livre), no máximo 6", () => {
  assert.deepEqual(nomes("PANTURRILHA"), nomes("panturrilha"));
  assert.deepEqual(nomes("tríceps"), nomes("triceps"));
  assert.ok(nomes("triceps").includes("Tríceps"));
  assert.deepEqual(nomes("coxa posterior"), ["Posterior de coxa"]);
  assert.deepEqual(nomes("coxa batata"), [], "uma palavra sem casar derruba o resultado");
  assert.ok(buscarDor("a").length === 6, "busca larga corta em 6");
  assert.ok(buscarDor("coxa").length <= 6);
  assert.deepEqual(buscarDor(""), []);
  assert.deepEqual(buscarDor("   "), []);
  assert.deepEqual(buscarDor("xyzzy"), []);
});

test("busca: nome que começa com o texto vem antes de quem só tem o texto em sinônimo", () => {
  // "can" está no nome de Canela e no sinônimo "cangote" de Trapézio, que vem antes na lista
  const todos = buscarDor("can").map((r) => r.nome);
  assert.ok(todos.indexOf("Canela") >= 0 && todos.indexOf("Trapézio") >= 0, todos.join());
  assert.ok(todos.indexOf("Canela") < todos.indexOf("Trapézio"), todos.join());
  assert.equal(buscarDor("peito")[0].nome.startsWith("Peito"), true);
});

test("porção aponta a articulação mais próxima: os efeitos no treino de hoje se reaproveitam", () => {
  const j = (id: string) => REGION_BY_ID[id].joint;
  assert.equal(j("manguito-d"), "ombro");
  assert.equal(j("deltoide-lateral-e"), "ombro");
  assert.equal(j("biceps-e"), "cotovelo");
  assert.equal(j("triceps-d"), "cotovelo");
  assert.equal(j("antebraco-d"), "punho");
  assert.equal(j("lombar-e"), "lombar");
  assert.equal(j("quadriceps-d"), "joelho");
  assert.equal(j("panturrilha-e"), "tornozelo");
});

// Efeito no treino: o `joint` não pega o músculo em si (stiff para dor no posterior de coxa), então a porção também tira os exercícios dele.
const EX = (id: string) => EXERCISES.find((e) => e.id === id)!;

test("painBlocks: posterior-d 2 tira o terra romeno e o stiff; panturrilha-d 3 tira a panturrilha em pé", () => {
  assert.equal(painBlocks(EX("Romanian_Deadlift"), [{ region: "posterior-d", intensity: 2 }]), true);
  assert.equal(painBlocks(EX("Stiff-Legged_Dumbbell_Deadlift"), [{ region: "posterior-e", intensity: 2 }]), true);
  assert.equal(painBlocks(EX("Standing_Calf_Raises"), [{ region: "panturrilha-d", intensity: 3 }]), true);
  assert.equal(painBlocks(EX("Romanian_Deadlift"), [{ region: "posterior-d", intensity: 1 }]), false, "leve não tira o músculo");
});

test("painBlocks: com dor 3 em cada porção que tem músculo, nenhum exercício do músculo fica liberado", () => {
  const comMusculo = PAIN_PORCOES.filter((r) => r.musculo);
  assert.ok(comMusculo.length >= 20);
  for (const r of comMusculo) {
    const doMusculo = EXERCISES.filter((e) => e.m === r.musculo);
    assert.ok(doMusculo.length > 0, r.id);
    for (const e of doMusculo) {
      assert.equal(painBlocks(e, [{ region: r.id, intensity: 3 }]), true, `${r.id} libera ${e.id}`);
      assert.equal(painBlocks(e, [{ region: r.id, intensity: 2 }]), true, `${r.id} (2) libera ${e.id}`);
    }
  }
});

test("painBlocks: as articulações antigas não mudam (sem músculo) e dor num músculo não bloqueia o de outro", () => {
  assert.ok(PAIN_ARTICULACOES.every((r) => r.musculo === null));
  assert.equal(painBlocks(EX("Barbell_Hip_Thrust"), [{ region: "joelho_d", intensity: 2 }]), false);
  assert.equal(painBlocks(EX("Leg_Extensions"), [{ region: "panturrilha-d", intensity: 3 }]), false);
});
