import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { podeRegistrarPropostaComida } from "../src/comida-proposta.ts";
import { medirContraste, TEMAS } from "../src/temas.ts";

const clara = { confianca: "alta" as const, duvidas: [], refeicoes: [{ itens: [{}] }] };
const vaga = { ...clara, confianca: "baixa" as const };
const teto = { ...clara, refeicoes: [{ itens: [{ conferir: true }] }] };
const previa = { dias: [clara], duvidas: [], escolha: false, temRegistroNovo: true };

test("registro direto segue a preferência e considera todos os dias e dúvidas", () => {
  assert.equal(podeRegistrarPropostaComida("sempre", previa), false);
  assert.equal(podeRegistrarPropostaComida("so_duvidas", previa), true);
  assert.equal(podeRegistrarPropostaComida("so_duvidas", { ...previa, dias: [clara, vaga] }), false);
  assert.equal(podeRegistrarPropostaComida("so_duvidas", { ...previa, duvidas: ["Foi frito?"] }), false);
  assert.equal(podeRegistrarPropostaComida("nunca", { ...previa, dias: [vaga] }), true);
});

test("escolha pendente, teto de porção ou ausência de registro novo impedem registro direto", () => {
  assert.equal(podeRegistrarPropostaComida("nunca", { ...previa, escolha: true }), false);
  assert.equal(podeRegistrarPropostaComida("nunca", { ...previa, dias: [clara, teto] }), false);
  assert.equal(podeRegistrarPropostaComida("nunca", { ...previa, temRegistroNovo: false }), false);
});

test("ações e foco no cartão do Chat atendem ao contraste nos cinco temas em claro e escuro", () => {
  const css = readFileSync(new URL("../../../apps/web/src/app.css", import.meta.url), "utf8");
  for (const { id } of TEMAS) for (const modo of ["claro", "escuro"]) {
    const seletor = `[data-tema="${id}"]${modo === "claro" ? '[data-modo="claro"]' : ""}{`;
    const linha = css.split("\n").find((l) => l.includes(seletor));
    assert.ok(linha, seletor);
    const cores = new Map([...linha.matchAll(/--([\w-]+):\s*(#[a-f\d]{6})/gi)].map(([, k, v]) => [k, v]));
    for (const [frente, fundo, minimo] of [
      ["acc-txt", "acc-bg", 4.5], ["acc-bg", "sup", 3], ["txt", "sup", 4.5],
      ["borda-ctrl", "sup", 3], ["bad", "sup", 4.5], ["foco", "sup", 3],
    ] as const) {
      const razao = medirContraste(cores.get(frente)!, cores.get(fundo)!);
      assert.ok(razao >= minimo, `${id} ${modo}, ${frente}/${fundo}: ${razao.toFixed(2)} < ${minimo}`);
    }
  }
});
