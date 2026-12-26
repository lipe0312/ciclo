// #272 Export do espelho: do lote 2 em diante só se lê o que o lote leva, e a página refeita com essa leitura parcial é
// idêntica à da leitura completa. Também: a presença mantém a origem atual ('inicio'). Dados fictícios (espelho-fixture.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ESPELHO_PREFIXO_ID, ESPELHO_TABELAS, leiturasDoLote, lotesDoEspelho, loteDoParcial, sanitizarEspelho, tabelasIntegras, trechosDosLotes,
} from "../src/index.ts";
import type { Espelho, LeituraEspelho, TabelaEspelho } from "../src/index.ts";
import { EX, exportCanario } from "./espelho-fixture.ts";

const AGORA = Date.parse("2026-12-06T06:00:00Z");
const T0 = Date.parse("2026-10-05T21:00:00Z");
const uuid = (p: string, i: number) => `${p}${String(i).padStart(7, "0")}-2222-4333-8444-555555555555`;
type Bruto = Record<string, any>;

/** A fixture (com linhas inválidas em várias tabelas) mais linhas válidas que atravessam vários lotes: numeração de sessão,
 *  "Alimento N" e IDs que dependem da tabela inteira. */
function conta(): Bruto {
  const e = exportCanario() as Bruto;
  for (let i = 0; i < 40; i++) {
    const sid = uuid("5", i);
    e.session.push({ id: sid, date: "2026-10-09", gym_id: "acad2", plan: "{}", started_at: T0 + 10 * 86_400_000 + i, finished_at: null, closed_by: null, summary: null });
    e.set_log.push({ session_id: sid, exercise_id: EX.id, muscle: EX.m, set_no: 1, kg: 10 + i, reps: 8, segundos: null, rir: null, created_at: T0 + 10 * 86_400_000 + i });
    e.food_log.push({ id: uuid("f", i), date: "2026-10-09", raw_text: `comida ${i % 7}`, meal: "almoco", items: null, kcal: 300, protein: 20, manual: 0, source: "local", created_at: T0 + i, bebida: 0 });
    e.week_plan.push({ week_start: "2026-10-12", version: i + 1, plan_json: e.week_plan[0].plan_json, source: "auto", created_at: T0 + i });
    e.meal_template.push({ id: uuid("d", i), name: `Modelo da pessoa ${i}`, meal: "cafe", kcal: 100 + i, protein: 5, created_at: T0 + i });
  }
  return e;
}
const sanitizar = (e: unknown) => { const r = sanitizarEspelho(e, { agora: AGORA, versaoApp: "dev" }); assert.ok(r.ok); return r.espelho; };

/** Faz o papel do banco: devolve só o que as leituras pedem (o que não está nelas não existe para o lote). */
function ler(bruto: Bruto, leituras: Partial<Record<TabelaEspelho, LeituraEspelho>>): Bruto {
  const out: Bruto = { formato: "ciclo-export-1" };
  for (const [t, l] of Object.entries(leituras)) {
    if (l === "tudo") out[t] = bruto[t];
    else if (l === "ids") out[t] = bruto[t].map((r: any) => ({ id: r.id, date: r.date, plan: "{}", started_at: r.started_at }));
    else out[t] = bruto[t].slice(l!.offset, l!.offset + l!.limit);
  }
  return out;
}

test("lote 2 em diante: ler só o que o lote leva dá a mesma página da leitura completa", () => {
  const bruto = conta();
  const inteiro: Espelho = sanitizar(bruto);
  const integras = tabelasIntegras(bruto, inteiro);
  assert.ok(integras.includes("week_plan"), "tabela sem linha descartada é íntegra");
  for (const t of ["set_log", "session", "attendance"] as const) assert.equal(integras.includes(t), t === "attendance", t);
  for (const max of [1, 900, 4000, 20_000]) {
    const lotes = lotesDoEspelho(inteiro, max), trechos = trechosDosLotes(lotes);
    assert.ok(lotes.length > 1, `${max}: vários lotes`);
    for (let i = 1; i < lotes.length; i++) {
      const leituras = leiturasDoLote(trechos[i], integras);
      const parcial = sanitizar(ler(bruto, leituras));
      assert.equal(JSON.stringify(loteDoParcial(parcial, trechos[i], leituras, inteiro.contagens)), JSON.stringify(lotes[i]), `${max}: lote ${i + 1}`);
    }
  }
});

test("leituras de um lote: a faixa quando a numeração não depende da tabela; sessões só com os IDs; o resto nem é lido", () => {
  const integras = ESPELHO_TABELAS.filter((t) => t !== "profile");
  assert.deepEqual(leiturasDoLote([["week_plan", 10, 5]], integras), { gym: "tudo", week_plan: { offset: 10, limit: 5 } });
  assert.deepEqual(leiturasDoLote([["set_log", 3, 2]], integras), { gym: "tudo", set_log: { offset: 3, limit: 2 }, session: "ids" });
  assert.deepEqual(leiturasDoLote([["session", 1, 1], ["exercise_skip", 0, 1]], integras), { gym: "tudo", session: "tudo", exercise_skip: { offset: 0, limit: 1 } });
  for (const t of Object.keys(ESPELHO_PREFIXO_ID) as TabelaEspelho[]) assert.equal(leiturasDoLote([[t, 4, 2]], integras)[t], "tudo", `${t}: o ID novo conta a tabela toda`);
  assert.deepEqual(leiturasDoLote([["week_plan", 10, 5]], []), { gym: "tudo", week_plan: "tudo" }, "com linha descartada a posição não bate: lê a tabela");
});

test("presença: as origens atuais passam (inicio, fim, app, claude, resumo, auto); texto livre vira app", () => {
  const origens = ["app", "claude", "resumo", "fim", "inicio", "auto", "CANARIO livre"];
  const e = sanitizar({ formato: "ciclo-export-1", attendance: origens.map((source, i) => ({ date: `2026-10-0${i + 1}`, status: "fui", source, updated_at: T0 })) });
  assert.deepEqual(e.attendance.map((a) => a.source), ["app", "claude", "resumo", "fim", "inicio", "auto", "app"]);
});
