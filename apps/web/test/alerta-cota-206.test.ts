// #206 Faixa de cota do dono (70%) e agenda da conferência de versão com relógio falso.
import { test } from "node:test";
import assert from "node:assert/strict";
import { textoAlertaCota } from "../src/screens/conta/alerta-cota.ts";
import { INTERVALO_MS, criarAgenda } from "../src/lib/atualizar/regras.ts";

test("faixa: 69% não mostra, 70% mostra, null/lixo não mostra", () => {
  assert.equal(textoAlertaCota(69), null);
  assert.match(textoAlertaCota(70)!, /70%/);
  assert.match(textoAlertaCota(95)!, /chegaram a 95%.*fotos, vídeos e convites novos.*o treino continua salvando/);
  for (const v of [null, undefined, "80", NaN]) assert.equal(textoAlertaCota(v), null);
});

function relogio() {
  let t = 0; const tarefas: { f: () => void; ms: number; prox: number; id: number }[] = []; let n = 0;
  const est = { oculta: false, chamadas: 0 };
  const ag = criarAgenda({
    conferir: () => { est.chamadas++; }, oculta: () => est.oculta, agora: () => t,
    setIntervalo: (f, ms) => { const id = ++n; tarefas.push({ f, ms, prox: t + ms, id }); return id; },
    limparIntervalo: (id) => { const i = tarefas.findIndex((x) => x.id === id); if (i >= 0) tarefas.splice(i, 1); },
  });
  const avancar = (ms: number) => { const fim = t + ms; for (;;) { const x = tarefas.filter((k) => k.prox <= fim).sort((a, b) => a.prox - b.prox)[0]; if (!x) break; t = x.prox; x.prox += x.ms; x.f(); } t = fim; };
  return { ag, est, avancar, tarefas };
}

test("visível: confere ao ligar e a cada 30 s", () => {
  const r = relogio(); r.ag.ligar();
  assert.equal(r.est.chamadas, 1);
  r.avancar(INTERVALO_MS - 1); assert.equal(r.est.chamadas, 1);
  r.avancar(1); assert.equal(r.est.chamadas, 2);
  r.avancar(INTERVALO_MS * 2); assert.equal(r.est.chamadas, 4);
});

test("oculta: zero chamadas e sem timer; ao voltar retoma uma vez só (visibilitychange + focus + online juntos)", () => {
  const r = relogio(); r.ag.ligar();
  r.est.oculta = true; r.ag.aoVisibilidade();
  assert.equal(r.tarefas.length, 0);
  r.avancar(INTERVALO_MS * 5); assert.equal(r.est.chamadas, 1);
  r.ag.aoFocus(); r.ag.aoOnline(); assert.equal(r.est.chamadas, 1); // oculta: focus/online não chamam
  r.est.oculta = false; r.ag.aoVisibilidade(); r.ag.aoFocus();
  assert.equal(r.est.chamadas, 2); assert.equal(r.tarefas.length, 1);
  r.avancar(INTERVALO_MS); assert.equal(r.est.chamadas, 3);
});

test("focus e online com a aba visível conferem; visibilitychange repetido não duplica o timer", () => {
  const r = relogio(); r.ag.ligar(); r.avancar(5000);
  r.ag.aoFocus(); assert.equal(r.est.chamadas, 2);
  r.avancar(5000); r.ag.aoOnline(); assert.equal(r.est.chamadas, 3);
  r.ag.aoVisibilidade(); r.ag.aoVisibilidade(); assert.equal(r.tarefas.length, 1);
});

test("1ª conferência ao voltar falha sem rede e o online chega em < 1 s: confere de novo", () => {
  const r = relogio(); r.ag.ligar(); r.est.oculta = true; r.ag.aoVisibilidade(); r.est.oculta = false;
  r.avancar(INTERVALO_MS);
  r.ag.aoVisibilidade(); assert.equal(r.est.chamadas, 2);
  r.avancar(500); r.ag.aoOnline(); assert.equal(r.est.chamadas, 3);
});
