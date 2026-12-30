// #177 Matriz dos 14 ataques: as linhas que ainda não tinham prova direta num teste. Linha 6 ("role: admin" no cadastro e nas
// escritas da conta) e linha 10 (quantidade negativa, zero ou fora da faixa em escrita numérica). As demais linhas apontam para as
// suítes existentes em docs/auditoria-piloto.md. Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT, EXERCISES } from "@ciclo/core";
import { call, makeEnv } from "./fakes.ts";

const ALL = EQUIPMENT.map((e) => e.id);
const D = "2026-12-20";
const as = (env: any, user: string) => (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
const papel = (env: any, slug: string) => (env.DB.raw.prepare("SELECT role FROM user WHERE email LIKE ?1").get(`${slug}@%`) as { role: string }).role;

test("linha 6 · campos de papel/dono no corpo não elevam privilégio: o papel é do servidor e a rota de administração segue recusada", async () => {
  const env = makeEnv();
  const c = as(env, "ana");
  const perfil = { level: 1, subPriorities: ["ombro_lat"], priorities: ["ombro"], minutes: 60, daysTarget: 4, goal: { id: "bracos_ombros", statement: "fictício", horizonWeeks: 12 } };
  assert.ok((await c("PUT", "/api/profile", { data: perfil })).status < 300);
  const antes = papel(env, "ana");
  assert.notEqual(antes, "owner");
  const tentativas: [string, string, unknown][] = [
    ["PATCH", "/api/account", { onboarding: "concluido", role: "owner", admin: true, isOwner: true }],
    ["PATCH", "/api/profile", { data: { ...perfil, role: "owner", admin: true } }],
    ["PUT", "/api/profile", { data: { ...perfil, role: "owner" }, role: "owner" }],
  ];
  for (const [m, p, b] of tentativas) {
    await c(m, p, b);
    assert.equal(papel(env, "ana"), antes, `${m} ${p} não muda o papel`);
  }
  assert.equal((await c("GET", "/api/admin/uso")).status, 403, "participante segue sem a administração");
  // escopo fora da lista é recusado; com os campos extras de papel/conta, o token nasce da própria conta e com o escopo padrão
  assert.equal((await c("POST", "/api/account/tokens", { label: "t", escopo: "admin" })).status, 400);
  assert.ok((await c("POST", "/api/account/tokens", { label: "t2", role: "owner", userId: "outra", user_id: "outra" })).status < 300);
  const t = env.DB.raw.prepare("SELECT t.escopo, u.email FROM mcp_token t JOIN user u ON u.id = t.user_id").all() as { escopo: string; email: string }[];
  assert.ok(t.length >= 1 && t.every((x) => x.email.startsWith("ana@") && x.escopo === "ler escrever"), JSON.stringify(t));
  assert.equal(papel(env, "ana"), antes);
});

test("linha 10 · valores negativos, zero ou fora da faixa são recusados (400) em toda escrita numérica, e nada é gravado", async () => {
  const env = makeEnv();
  const c = as(env, "ana");
  assert.ok((await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: ALL })).status < 300);
  const ex = EXERCISES.find((e) => e.m === "biceps")!;
  const s = await c("POST", "/api/sessions", { date: D, plan: { date: D, items: [] } });
  assert.ok(s.status < 300, s.text);
  const sid = s.data.id as string;
  const perfil = { level: 1, subPriorities: ["ombro_lat"], priorities: ["ombro"], minutes: 60, daysTarget: 4, goal: { id: "bracos_ombros", statement: "fictício", horizonWeeks: 12 } };
  const casos: [string, string, unknown][] = [
    ["PUT", `/api/measurements/${D}`, { armCm: -30 }],
    ["PUT", `/api/measurements/${D}`, { waistCm: 0 }],
    ["POST", `/api/sessions/${sid}/sets`, { exerciseId: ex.id, setNo: 1, kg: -20, reps: 10 }],
    ["POST", `/api/sessions/${sid}/sets`, { exerciseId: ex.id, setNo: 1, kg: 20, reps: -1 }],
    ["POST", `/api/sessions/${sid}/sets`, { exerciseId: ex.id, setNo: 0, kg: 20, reps: 10 }],
    ["POST", `/api/sessions/${sid}/sets`, { exerciseId: ex.id, setNo: 1, kg: 1e9, reps: 10 }],
    ["POST", "/api/cardio", { date: D, type: "Walking_Treadmill", minutes: -30, intensity: "zona2" }],
    ["POST", "/api/pains", { region: "joelho_d", intensity: -1 }],
    ["PUT", `/api/checkin/${D}`, { sleepH: -1, energy: 2, soreness: 1, stress: 2, food: 0 }],
    ["PUT", "/api/profile", { data: { ...perfil, weightKg: -80 } }],
    ["PUT", "/api/profile", { data: { ...perfil, daysTarget: 0 } }],
    ["PUT", "/api/profile", { data: { ...perfil, minutes: -60 } }],
    ["POST", `/api/checkout/${D}/agua`, { deltaMl: 0 }],
  ];
  const conta = () => JSON.stringify(["measurement", "set_log", "cardio_log", "pain", "checkin", "profile"].map((t) => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()));
  const antes = conta();
  for (const [m, p, b] of casos) {
    const r = await c(m, p, b);
    assert.equal(r.status, 400, `${m} ${p} ${JSON.stringify(b)} → ${r.status} ${r.text}`);
    // recusado pelo campo numérico (não por outro motivo): a mensagem cita o campo
    const campo = Object.entries((b as any).data ?? b).find(([, v]) => typeof v === "number" && (v <= 0 || v > 1e6))![0];
    assert.match(r.text, p === "/api/profile" ? /perfil_invalido/ : new RegExp(campo), `${p}: ${r.text}`);
  }
  assert.equal(conta(), antes, "nada gravado");
  // água: tirar mais do que tem não fica negativo (o banco limita em 0)
  const agua = await c("POST", `/api/checkout/${D}/agua`, { deltaMl: -5000 });
  assert.ok(agua.status < 300 && (agua.data.waterMl ?? 0) >= 0, agua.text);
});
