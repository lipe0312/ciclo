// #638 Quem vence entre o plano da sessão no aparelho e o do servidor: a versão (`plan.versao`). A troca feita em outro aparelho
// aparece; a troca local que ainda está sendo salva não é desfeita pelo sync; a recusada volta ao plano do servidor com aviso.
// Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlanItem } from "../src/index.ts";
import { AVISO_PLANO_OUTRO_APARELHO, AVISO_PLANO_RECUSADO, editarPlanoLocal, planoQueVence, planoRecusado, planoSalvo, trocarNaSessao } from "../src/sessao-dia.ts";
import type { PlanoSessao, SessaoViva, VersaoDoPlano } from "../src/sessao-dia.ts";

type Sessao = SessaoViva & VersaoDoPlano;
const item = (exerciseId: string, sets = 3): PlanItem => ({ exerciseId, nm: exerciseId, muscle: "ombro", kind: "cabo", sets, reps: [10, 15], rest: 60, alts: [] });
const plano = (ids: string[], extra: Partial<PlanoSessao> = {}): PlanoSessao => ({
  name: "Ombro (fictício)", mode: "normal", groups: ["sup"], items: ids.map((i) => item(i)), prehab: [], why: [], dropped: [], missing: [],
  cap: 20, setsTotal: ids.length * 3, estMinutes: 30, weekClosePct: 0, suggestCompensatory: false, perMuscle: {}, ...extra,
});
const ids = (p: unknown) => (p as PlanoSessao).items.map((i) => i.exerciseId);

/** Servidor de mentira com a mesma regra do PUT /plan do Worker: só grava sobre a versão em que a edição se baseou. */
function servidor(p: PlanoSessao) {
  let atual = structuredClone(p);
  return {
    get: () => structuredClone(atual),
    put(plan: PlanoSessao, base: string | null): boolean {
      const v = atual.versao ?? null;
      if (v !== base && v !== (plan.versao ?? null)) return false;
      atual = structuredClone(plan); return true;
    },
  };
}
/** Um aparelho que abriu a sessão do servidor (sem cópia local antes). */
const abrir = (srv: { get: () => PlanoSessao }): Sessao => {
  const r = planoQueVence(null, srv.get(), { salvando: false });
  return { plan: r.plan as PlanoSessao, logs: {}, skipped: {}, cur: 0, planVisto: r.planVisto };
};
/** Troca no aparelho: regra da #636 + nova versão. */
function trocar(s: Sessao, idx: number, para: string, versao: string) {
  const t = trocarNaSessao(s, idx, item(para))!;
  return editarPlanoLocal(t.sessao, versao);
}

test("dois aparelhos: troca no A, o B (cópia antiga) recarrega e vê a troca", () => {
  const srv = servidor(plano(["Face_Pull", "Lateral_Raise"]));
  let a = abrir(srv); const b = abrir(srv);
  const e = trocar(a, 0, "Reverse_Fly", "v1");
  a = e.sessao;
  assert.equal(srv.put(a.plan, e.base), true);
  a = planoSalvo(a, "v1", e.base);
  assert.equal(a.planVisto, "v1");
  const r = planoQueVence(b, srv.get(), { salvando: false });
  assert.equal(r.origem, "servidor");
  assert.deepEqual(ids(r.plan), ["Reverse_Fly", "Lateral_Raise"]);
  assert.equal(r.planVisto, "v1");
  assert.equal(r.aviso, null);
});

test("cópia velha não sobrescreve o servidor: a edição do B sobre a versão antiga é recusada e volta com aviso", () => {
  const srv = servidor(plano(["Face_Pull", "Lateral_Raise"]));
  let a = abrir(srv); let b = abrir(srv);
  const ea = trocar(a, 0, "Reverse_Fly", "va"); a = ea.sessao;
  assert.equal(srv.put(a.plan, ea.base), true);
  const eb = trocar(b, 1, "Upright_Row", "vb"); b = eb.sessao; // o B ainda não recarregou
  assert.equal(srv.put(b.plan, eb.base), false, "a base do B é a versão antiga");
  assert.deepEqual(ids(srv.get()), ["Reverse_Fly", "Lateral_Raise"], "a troca do A ficou");
  b = planoRecusado(b, "vb");
  const r = planoQueVence(b, srv.get(), { salvando: false });
  assert.equal(r.origem, "servidor");
  assert.deepEqual(ids(r.plan), ["Reverse_Fly", "Lateral_Raise"]);
  assert.match(r.aviso ?? "", /outro aparelho/, "o servidor mudou desde a base: o aviso diz isso");
});

test("servidor vence, mas exercício com série registrada nunca some da tela (troca offline X→Y, séries em Y, depois 409)", () => {
  const srv = servidor(plano(["Face_Pull", "Lateral_Raise"]));
  const e = trocar(abrir(srv), 0, "Reverse_Fly", "v1");
  const comLog = { ...e.sessao, logs: { Reverse_Fly: [{ done: true, kg: 8, reps: 12 }, { done: false }] } };
  const r1 = planoQueVence(planoRecusado(comLog, "v1"), srv.get(), { salvando: false });
  assert.equal(r1.origem, "servidor");
  assert.deepEqual(ids(r1.plan), ["Face_Pull", "Lateral_Raise", "Reverse_Fly"], "a série feita no aparelho segura o Y");
  const r2 = planoQueVence(planoRecusado(e.sessao, "v1"), srv.get(), { salvando: false, comSeries: ["Reverse_Fly"] });
  assert.deepEqual(ids(r2.plan), ["Face_Pull", "Lateral_Raise", "Reverse_Fly"], "a série que já chegou ao servidor também");
  assert.equal((r2.plan as PlanoSessao).setsTotal, 9);
  const r3 = planoQueVence(planoRecusado(e.sessao, "v1"), srv.get(), { salvando: false });
  assert.deepEqual(ids(r3.plan), ["Face_Pull", "Lateral_Raise"], "sem série, o Y sai");
});

test("os avisos são neutros (o conflito pode vir do treino do dia, não só da troca)", () => {
  for (const a of [AVISO_PLANO_RECUSADO, AVISO_PLANO_OUTRO_APARELHO]) assert.doesNotMatch(a, /troca/i);
  assert.equal(AVISO_PLANO_OUTRO_APARELHO, "O treino mudou em outro aparelho: vale o de lá.");
});

test("troca local ainda na fila ou em voo: o sync não a desfaz (nem em sessão montada do registro)", () => {
  for (const doRegistro of [false, true]) {
    const srv = servidor(plano(["Face_Pull", "Lateral_Raise"], doRegistro ? { doRegistro: true } : {}));
    const e = trocar(abrir(srv), 0, "Reverse_Fly", "v1");
    const r = planoQueVence(e.sessao, srv.get(), { salvando: true });
    assert.equal(r.origem, "local", `doRegistro=${doRegistro}`);
    assert.deepEqual(ids(r.plan), ["Reverse_Fly", "Lateral_Raise"]);
    assert.equal(r.planVisto, null, "segue pendente");
    assert.equal(r.aviso, null);
  }
});

test("troca local pendente + exercício registrado pelo Chat no servidor: a troca fica e o registrado entra no fim", () => {
  const srv = servidor(plano(["Face_Pull"], { doRegistro: true }));
  const e = trocar(abrir(srv), 0, "Reverse_Fly", "v1");
  const doServidor = plano(["Face_Pull", "Lateral_Raise"], { doRegistro: true }); // o GET montou com a série nova do Chat
  const r = planoQueVence(e.sessao, doServidor, { salvando: true, comSeries: ["Lateral_Raise"] });
  assert.deepEqual(ids(r.plan), ["Reverse_Fly", "Lateral_Raise"], "o Face_Pull sem série não volta");
});

test("troca recusada direto (sem rede de volta) ou perdida (não está mais salvando): volta ao servidor com aviso", () => {
  const srv = servidor(plano(["Face_Pull", "Lateral_Raise"]));
  const e = trocar(abrir(srv), 0, "Reverse_Fly", "v1");
  const recusada = planoRecusado(e.sessao, "v1");
  const r1 = planoQueVence(recusada, srv.get(), { salvando: true });
  assert.deepEqual([r1.origem, ids(r1.plan)[0]], ["servidor", "Face_Pull"]);
  assert.match(r1.aviso ?? "", /não foi salva/);
  const r2 = planoQueVence(e.sessao, srv.get(), { salvando: false });
  assert.deepEqual([r2.origem, ids(r2.plan)[0]], ["servidor", "Face_Pull"]);
  assert.match(r2.aviso ?? "", /não foi salva/);
});

test("pendente aqui e o servidor mudou em outro aparelho: vale o do servidor, com aviso", () => {
  const srv = servidor(plano(["Face_Pull", "Lateral_Raise"]));
  let a = abrir(srv); const b = abrir(srv);
  const ea = trocar(a, 0, "Reverse_Fly", "va"); a = ea.sessao; srv.put(a.plan, ea.base);
  const eb = trocar(b, 1, "Upright_Row", "vb");
  const r = planoQueVence(eb.sessao, srv.get(), { salvando: true });
  assert.equal(r.origem, "servidor");
  assert.deepEqual(ids(r.plan), ["Reverse_Fly", "Lateral_Raise"]);
  assert.match(r.aviso ?? "", /outro aparelho/);
});

test("duas trocas seguidas no mesmo aparelho: a 2ª se baseia na 1ª e o servidor aceita as duas em ordem", () => {
  const srv = servidor(plano(["Face_Pull", "Lateral_Raise"]));
  let a = abrir(srv);
  const e1 = trocar(a, 0, "Reverse_Fly", "v1"); a = e1.sessao;
  const e2 = trocar(a, 1, "Upright_Row", "v2"); a = e2.sessao;
  assert.equal(e2.base, "v1");
  assert.equal(srv.put(e1.sessao.plan, e1.base), true);
  a = planoSalvo(a, "v1", e1.base);
  assert.equal(a.planVisto, "v1", "a 2ª ainda pendente");
  assert.equal(planoQueVence(a, srv.get(), { salvando: true }).origem, "local");
  assert.equal(srv.put(a.plan, e2.base), true);
  assert.equal(srv.put(a.plan, e2.base), true, "reenvio da fila: idempotente");
  a = planoSalvo(a, "v2", e2.base);
  const r = planoQueVence(a, srv.get(), { salvando: false });
  assert.deepEqual([r.origem, r.planVisto, ids(r.plan)], ["local", "v2", ["Reverse_Fly", "Upright_Row"]]);
});

test("em dia: o plano local fica; montado do registro vem do servidor (#706); cópia antiga sem versão segue como antes", () => {
  const p = plano(["Face_Pull"]);
  const local: Sessao = { plan: structuredClone(p), logs: {}, skipped: {} };
  assert.equal(planoQueVence(local, plano(["Face_Pull"]), { salvando: false }).origem, "local");
  const reg: Sessao = { plan: plano(["Face_Pull"], { doRegistro: true }), logs: {}, skipped: {} };
  const r = planoQueVence(reg, plano(["Face_Pull", "Lateral_Raise"], { doRegistro: true }), { salvando: false });
  assert.deepEqual([r.origem, ids(r.plan)], ["servidor", ["Face_Pull", "Lateral_Raise"]]);
  const semItens = { plan: {} as PlanoSessao, logs: {}, skipped: {} };
  assert.equal(planoQueVence(semItens, p, { salvando: false }).origem, "servidor");
});

test("recusa ou confirmação atrasada de uma versão que já não é a da tela não mexe no estado", () => {
  const srv = servidor(plano(["Face_Pull", "Lateral_Raise"]));
  let a = abrir(srv);
  const e1 = trocar(a, 0, "Reverse_Fly", "v1"); a = e1.sessao;
  const e2 = trocar(a, 1, "Upright_Row", "v2"); a = e2.sessao;
  assert.equal(planoRecusado(a, "v1"), a, "a 1ª recusada não marca a 2ª");
  assert.equal(planoSalvo({ ...a, planVisto: "v2" }, "v1", null).planVisto, "v2", "confirmação velha não volta o visto");
});
