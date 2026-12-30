import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerRegrasMedias, regrasMediasDe, mostrarNoResumo } from "../src/comida-medias.ts";
import { proteinaDaMeta } from "../src/comida-metas.ts";
import { TEMAS, VIDRO_ALFA, medirContraste, sobre, tomVidro } from "../src/temas.ts";

// #652 o passo e os limites viraram tipos do campo único (campo-numero-652.test.ts); aqui fica a conta de g/kg para gramas
test("proteína: g/kg vira gramas por dia, dentro do que o servidor aceita", () => {
  assert.equal(proteinaDaMeta(2.1, 70), 147);
  assert.equal(proteinaDaMeta(1, 70), 70);
  assert.equal(proteinaDaMeta(3, 200), 500);
  assert.equal(proteinaDaMeta(1, 10), 20);
});

test("contraste dos steppers, interruptores, segmentos e foco nos 5 temas", () => {
  const css = readFileSync(new URL("../../../apps/web/src/app.css", import.meta.url), "utf8");
  for (const { id, claro, escuro } of TEMAS) for (const [modo, v] of [["claro", claro], ["escuro", escuro]] as const) {
    const seletor = `:root[data-tema="${id}"]${modo === "claro" ? '[data-modo="claro"]' : ""}{`;
    const linha = css.split("\n").find((l) => l.includes(seletor));
    assert.ok(linha, seletor);
    const token = (nome: string) => {
      const valor = new RegExp(`--${nome}:\\s*(#[0-9a-f]{6})`, "i").exec(linha)?.[1];
      assert.ok(valor, `${id}/${modo}: ${nome}`);
      return valor;
    };
    const ctrl = token("borda-ctrl"), foco = token("foco"), preenchimento = token("acc-bg");
    const superf2 = token("sup-2"), textoDestaque = token("acc-txt");
    const exigir = (frente: string, fundo: string, minimo: number, par: string) => {
      assert.ok(medirContraste(frente, fundo) >= minimo, `${id}/${modo}: ${par} (${medirContraste(frente, fundo).toFixed(2)})`);
    };
    for (const fundo of [v.sup, sobre(tomVidro(v, modo), VIDRO_ALFA[modo], v.bg), sobre(tomVidro(v, modo), VIDRO_ALFA[modo], v.sup)]) {
      exigir(v.txt, fundo, 4.5, "texto na folha");
      exigir(v.sub, fundo, 4.5, "texto auxiliar na folha");
      exigir(v.acc, fundo, 4.5, "link do Perfil");
      exigir(ctrl, fundo, 3, "contorno do interruptor");
      exigir(preenchimento, fundo, 3, "interruptor ligado");
      exigir(foco, fundo, 3, "anel de foco");
    }
    exigir(v.txt, superf2, 4.5, "texto no segmento selecionado e nos chips");
    exigir(v.sub, superf2, 3, "indicador do interruptor desligado");
    exigir(textoDestaque, preenchimento, 3, "indicador do interruptor ligado");
    exigir(ctrl, v.sup, 3, "borda do stepper e seleção no segmento");
  }
});

test("mostrar no resumo lê dados anteriores e grava mudanças parciais sem tocar nas médias", () => {
  const inicial = regrasMediasDe(null);
  assert.deepEqual(mostrarNoResumo(inicial), { kcal: true, porRef: true, agua: false, macros: true });
  const primeira = lerRegrasMedias({ mostrar: { kcal: false, agua: true } }, inicial);
  assert.ok(primeira.ok);
  const segunda = lerRegrasMedias({ completar: { lanche: true }, diaVazio: "zero", mostrar: { porRef: false } }, primeira.regras);
  assert.ok(segunda.ok);
  assert.deepEqual(mostrarNoResumo(regrasMediasDe(JSON.parse(JSON.stringify(segunda.regras)))), { kcal: false, porRef: false, agua: true, macros: true });
  assert.equal(segunda.regras.completar.lanche, true);
  assert.equal(segunda.regras.diaVazio, "zero");
  for (const mostrar of [null, [], { kcal: 1 }, { prot: false }, { carboidrato: true }, { gordura: true }]) {
    assert.equal(lerRegrasMedias({ mostrar }, inicial).ok, false);
  }
});

test("proteína: mesma conta de antes do campo único, em toda a tabela de pesos (85 kg × 2,3 = 196)", () => {
  assert.equal(proteinaDaMeta(2.3, 85), 196);
  assert.equal(proteinaDaMeta(2.5, 64.6), 161);
  for (let dk = 300; dk <= 2500; dk++) for (let decimos = 10; decimos <= 30; decimos++) {
    const kg = dk / 10, antiga = Math.max(20, Math.min(500, Math.round(kg * decimos / 10)));
    assert.equal(proteinaDaMeta(decimos / 10, kg), antiga, `${kg} kg × ${decimos / 10}`);
  }
});
