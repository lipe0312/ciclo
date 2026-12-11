// #206 Faixa de cota do dono (70%) e agenda da conferência de versão com relógio falso.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarGeracao, pctDaFaixa, textoAlertaCota } from "../src/screens/conta/alerta-cota.ts";
import { INTERVALO_MS, criarAgenda } from "../src/lib/atualizar/regras.ts";

test("faixa: 69% não mostra, 70% mostra, null/lixo não mostra", () => {
  assert.equal(textoAlertaCota(69), null);
  assert.match(textoAlertaCota(70)!, /70%/);
  assert.match(textoAlertaCota(95)!, /chegaram a 95%.*fotos, vídeos e convites novos.*o treino continua salvando/);
  for (const v of [null, undefined, "80", NaN]) assert.equal(textoAlertaCota(v), null);
});

function relogio() {
  let t = 0; const tarefas: { f: () => void; ms: number; prox: number; id: number }[] = []; let n = 0;
  const est = { oculta: false, chamadas: 0, resultado: undefined as unknown };
  const ag = criarAgenda({
    conferir: () => { est.chamadas++; return est.resultado; }, oculta: () => est.oculta, agora: () => t,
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

test("1ª conferência ao voltar falha sem rede e o online chega em < 1 s: confere de novo", async () => {
  const r = relogio(); r.est.resultado = "falhou"; r.ag.ligar(); r.est.oculta = true; r.ag.aoVisibilidade(); r.est.oculta = false;
  r.avancar(INTERVALO_MS);
  r.ag.aoVisibilidade(); assert.equal(r.est.chamadas, 2);
  await new Promise((ok) => setTimeout(ok, 0));
  r.avancar(500); r.ag.aoOnline(); assert.equal(r.est.chamadas, 3);
});

// #284 escrita passa pela janela da agenda; falha ≠ "sem mudança"
test("escrita + focus em < 1 s: uma conferência só; passada a janela, confere de novo", () => {
  const r = relogio(); r.ag.ligar(); r.avancar(2000);
  r.ag.aoEscrita(); assert.equal(r.est.chamadas, 2);
  r.avancar(400); r.ag.aoFocus(); assert.equal(r.est.chamadas, 2);
  r.avancar(700); r.ag.aoEscrita(); assert.equal(r.est.chamadas, 3);
});

test("aba oculta: escrita não confere", () => {
  const r = relogio(); r.ag.ligar(); r.est.oculta = true; r.ag.aoEscrita(); assert.equal(r.est.chamadas, 1);
});

test("falha libera a repetição na hora; 'igual' mantém a janela", async () => {
  for (const [res, esperado] of [["falhou", 2], ["igual", 1], ["mudou", 1]] as const) {
    let n = 0;
    const ag = criarAgenda({ conferir: async () => { n++; return res; }, oculta: () => false, agora: () => 0, setIntervalo: () => 1, limparIntervalo: () => {} });
    ag.ligar(); await Promise.resolve(); await Promise.resolve();
    ag.aoFocus(); assert.equal(n, esperado, res);
  }
});

// #284 revisão: online só fura a janela depois de falha; escrita depois da conferência não se perde; "parar"; sem intervalo
const vazio = () => new Promise((r) => setTimeout(r, 0));
function agenda(resp: () => unknown) {
  let t = 0; let n = 0; let timers = 0;
  const ag = criarAgenda({ conferir: () => { n++; return resp(); }, oculta: () => false, agora: () => t, setIntervalo: () => { timers++; return 1; }, limparIntervalo: () => {} });
  return { ag, n: () => n, timers: () => timers, avancar: (ms: number) => { t += ms; } };
}

test("online 400 ms depois de uma conferência que deu certo não repete; depois de falha repete", async () => {
  const ok = agenda(() => "igual"); ok.ag.aoFocus(); await vazio(); ok.avancar(400); ok.ag.aoOnline(); assert.equal(ok.n(), 1);
  const ruim = agenda(() => "falhou"); ruim.ag.aoFocus(); await vazio(); ruim.avancar(400); ruim.ag.aoOnline(); assert.equal(ruim.n(), 2);
});

test("escrita aceita depois do início da conferência: o debounce confere de novo, mesmo dentro da janela", async () => {
  const r = agenda(() => "igual"); r.ag.aoFocus(); await vazio(); assert.equal(r.n(), 1);
  r.avancar(100); r.ag.escreveu(); r.avancar(600); r.ag.aoEscrita(); await vazio(); assert.equal(r.n(), 2);
  r.avancar(100); r.ag.aoEscrita(); assert.equal(r.n(), 2); // já coberta pela conferência 2
});

test("escrita com a conferência ainda em voo: refaz uma vez quando ela termina", async () => {
  let solta!: () => void;
  const r = agenda(() => new Promise((ok) => { solta = () => ok("igual"); }));
  r.ag.aoFocus(); r.avancar(100); r.ag.escreveu(); r.avancar(600); r.ag.aoEscrita(); r.ag.aoEscrita();
  assert.equal(r.n(), 1); solta(); await vazio(); assert.equal(r.n(), 2);
});

test("'parar' (401/403 reauth) encerra a agenda: nada mais é chamado; sem ligar() não há intervalo", async () => {
  const r = agenda(() => "parar"); r.ag.aoFocus(); await vazio();
  r.avancar(5000); r.ag.aoFocus(); r.ag.aoOnline(); r.ag.escreveu(); r.ag.aoEscrita();
  assert.equal(r.n(), 1); assert.equal(r.timers(), 0); assert.equal(r.ag.encerrada(), true);
});

test("geração: leitura iniciada antes de um load() novo é descartada; faixa viva só troca o percentual", () => {
  const g = criarGeracao(); const vale = g.iniciar(); assert.equal(vale(), true);
  g.nova(); assert.equal(vale(), false); assert.equal(g.iniciar()(), true);
  assert.equal(pctDaFaixa(72, 69), 72); assert.equal(pctDaFaixa(null, 80), null); assert.equal(pctDaFaixa(undefined, 69), 69);
});
