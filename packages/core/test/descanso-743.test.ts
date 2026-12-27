import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDoDescanso, avisoEhDoDescanso, chaveDoAviso, restLeftMs, descansoAcabou } from "../src/index.ts";

test("#743 o fim do descanso avisa por um canal só", () => {
  assert.equal(avisoDoDescanso({ oculta: false, podeNotificar: true, jaNoSistema: false }), "som", "na tela: apita");
  assert.equal(avisoDoDescanso({ oculta: true, podeNotificar: true, jaNoSistema: false }), "sistema", "fora da tela: notifica, sem apito por cima");
  assert.equal(avisoDoDescanso({ oculta: true, podeNotificar: false, jaNoSistema: false }), "som", "sem permissão: o apito é o que há");
  assert.equal(avisoDoDescanso({ oculta: false, podeNotificar: true, jaNoSistema: true }), "nada", "o push já avisou: a volta não repete");
  assert.equal(avisoDoDescanso({ oculta: true, podeNotificar: true, jaNoSistema: true }), "nada");
});

test("#743 a chave do aviso muda com o descanso, não com o tempo que passa", () => {
  assert.equal(chaveDoAviso("s1", 1000), chaveDoAviso("s1", 1000));
  assert.notEqual(chaveDoAviso("s1", 1000), chaveDoAviso("s1", 16_000), "+15 s é outro fim");
  assert.notEqual(chaveDoAviso("s1", 1000), chaveDoAviso("s2", 1000));
});

test("#743 bloquear e voltar: o que falta sai da hora de término", () => {
  const t0 = 1_000_000, r = { until: t0 + 90_000, fired: false, total: 90_000 };
  assert.equal(restLeftMs(r, t0 + 60_000), 30_000);
  assert.equal(restLeftMs(r, t0 + 600_000), 0);
  assert.equal(descansoAcabou(r, t0 + 600_000), true);
});

test("#743 aviso da bandeja só vale para o descanso que já devia ter acabado quando ele apareceu", () => {
  const until = 500_000;
  assert.equal(avisoEhDoDescanso(until + 30_000, until), true);
  assert.equal(avisoEhDoDescanso(until - 1000, until), true, "folga de relógio");
  assert.equal(avisoEhDoDescanso(until - 60_000, until), false, "push do descanso anterior");
  assert.equal(avisoEhDoDescanso(undefined, until), false, "sem carimbo não se sabe de qual é: avisa");
});
