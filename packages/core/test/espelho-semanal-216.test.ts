// #216 Cópia semanal da conta de treino do dono para o staging: regras puras do token "espelho:ler" (escopo, validade de
// 90 dias, revogação), da junção dos lotes do export paginado, do aviso "Espelho de <data>" (atraso > 8 dias) e das falhas
// seguidas que avisam o dono. Dados fictícios (espelho-fixture.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ESPELHO_ATRASO_DIAS, ESPELHO_CRON, ESPELHO_MAX_LINHAS, ESPELHO_SEMANAL_MAX_LINHAS, ESPELHO_EXPORT_PATH, ESPELHO_LOTE_FORMATO, ESPELHO_TOKEN_MS, avisoEspelho, avisarDonoDaFalha, codigoDoStatus, estadoTokenEspelho,
  ESPELHO_TABELAS, falhasSeguidas, idDoTokenEspelho, juntarLotesEspelho, lotesDoEspelho, rotaDoTokenEspelho, sanitizarEspelho,
} from "../src/index.ts";
import type { Espelho } from "../src/index.ts";
import { exportCanario } from "./espelho-fixture.ts";

const AGORA = Date.parse("2026-12-06T06:00:00Z");
const DIA = 86_400_000;
const espelho = (): Espelho => { const r = sanitizarEspelho(exportCanario(), { agora: AGORA, versaoApp: "dev" }); assert.ok(r.ok); return r.espelho; };
const IMP = "a".repeat(64);
const TABS = ESPELHO_TABELAS.filter((t) => t !== "profile");
const paginar = (e: Espelho, max: number, versao = 7) => { const l = lotesDoEspelho(e, max); return l.map((x, i) => ({ formato: ESPELHO_LOTE_FORMATO, lote: i + 1, de: l.length, versao, impressao: IMP, espelho: x })); };

test("token: vale 90 dias a partir da criação, revogado nunca vale; estado sem dado nenhum do token", () => {
  assert.equal(ESPELHO_TOKEN_MS, 90 * DIA);
  const t = { expiresAt: AGORA + ESPELHO_TOKEN_MS, revokedAt: null };
  assert.equal(estadoTokenEspelho(t, AGORA), "ativo");
  assert.equal(estadoTokenEspelho(t, AGORA + ESPELHO_TOKEN_MS - 1), "ativo");
  assert.equal(estadoTokenEspelho(t, AGORA + ESPELHO_TOKEN_MS), "vencido");
  assert.equal(estadoTokenEspelho({ ...t, revokedAt: AGORA + 1 }, AGORA + 2), "revogado");
  assert.equal(estadoTokenEspelho({ expiresAt: Number.NaN, revokedAt: null }, AGORA), "vencido", "data inválida falha fechado");
});

test("token: formato próprio (cesp_), nunca o do MCP; o id público sai só de um token bem formado", () => {
  const tok = `cesp_${"0123456789abcdef"}_${"a".repeat(64)}`;
  assert.equal(idDoTokenEspelho(tok), "0123456789abcdef");
  for (const ruim of [`ciclo_${"0".repeat(16)}_${"1".repeat(64)}`, `cesp_${"0".repeat(15)}_${"1".repeat(64)}`, `cesp_${"G".repeat(16)}_${"1".repeat(64)}`, "", ` ${tok}`, `${tok}x`])
    assert.equal(idDoTokenEspelho(ruim), null, ruim.slice(0, 8));
});

test("escopo único: só GET na rota de export do espelho; qualquer outra rota ou método fica fora", () => {
  assert.equal(ESPELHO_EXPORT_PATH, "/api/espelho/export");
  assert.equal(rotaDoTokenEspelho("GET", ESPELHO_EXPORT_PATH), true);
  for (const [m, p] of [["POST", ESPELHO_EXPORT_PATH], ["DELETE", ESPELHO_EXPORT_PATH], ["GET", "/api/state"], ["GET", "/api/account/export"], ["POST", "/mcp"],
    ["POST", "/api/dev/espelho"], ["GET", `${ESPELHO_EXPORT_PATH}/x`], ["GET", "/api/espelho/export/"], ["GET", "/api/account/espelho-token"]])
    assert.equal(rotaDoTokenEspelho(m, p), false, `${m} ${p}`);
});

test("cron: domingo 06:00 UTC", () => {
  assert.equal(ESPELHO_CRON, "0 6 * * SUN");
});

test("lotes: juntar os lotes do export dá o mesmo espelho que o inteiro (e passa de novo pela allowlist igual)", () => {
  const e = espelho();
  const lotes = paginar(e, 1500);
  assert.ok(lotes.length >= 3, `precisa de vários lotes (${lotes.length})`);
  const j = juntarLotesEspelho(lotes);
  assert.ok(j.ok, j.ok ? "" : j.erro);
  assert.equal(j.versao, 7);
  assert.equal(j.impressao, IMP);
  assert.deepEqual(j.contagens, e.contagens, "devolve as contagens declaradas (o staging confere depois de sanitizar e de gravar)");
  const r = sanitizarEspelho(j.entrada);
  assert.ok(r.ok);
  assert.deepEqual(r.espelho, e, "mesmo espelho: refazer a semana dá o mesmo resultado");
  const um = juntarLotesEspelho(paginar(e, 10_000_000));
  assert.ok(um.ok);
  assert.deepEqual(sanitizarEspelho(um.entrada).ok && sanitizarEspelho(um.entrada), sanitizarEspelho(j.entrada));
});

/** Tira a 1ª linha da primeira tabela não vazia do lote. */
const menosUma = (e: Espelho) => { const t = TABS.find((x) => e[x].length)!; return { ...e, [t]: e[t].slice(1) }; };
test("lotes: fora de ordem, faltando, repetido, de versões diferentes, formato errado ou perfil fora do 1º → recusa sem citar conteúdo", () => {
  const lotes = paginar(espelho(), 1500);
  const casos: [string, unknown[]][] = [
    ["vazio", []],
    ["fora de ordem", [lotes[1], lotes[0], ...lotes.slice(2)]],
    ["faltando", lotes.slice(0, -1)],
    ["repetido", [lotes[0], lotes[0], ...lotes.slice(2)]],
    ["versão mudou no meio", [lotes[0], { ...lotes[1], versao: 8 }, ...lotes.slice(2)]],
    ["formato", [{ ...lotes[0], formato: "ciclo-export-1" }, ...lotes.slice(1)]],
    ["espelho de outro formato", [{ ...lotes[0], espelho: { ...lotes[0].espelho, formato: "ciclo-export-1" } }, ...lotes.slice(1)]],
    ["perfil no 2º", [lotes[0], { ...lotes[1], espelho: { ...lotes[1].espelho, profile: lotes[0].espelho.profile } }, ...lotes.slice(2)]],
    ["tabela que não é lista", [lotes[0], { ...lotes[1], espelho: { ...lotes[1].espelho, set_log: "x" } }, ...lotes.slice(2)]],
    ["não é objeto", [null, ...lotes.slice(1)]],
    // revisão #216: tabela omitida num lote, contagens que não fecham e páginas de leituras diferentes da conta
    ["tabela omitida", [lotes[0], { ...lotes[1], espelho: (({ set_log: _x, ...r }) => r)(lotes[1].espelho) }, ...lotes.slice(2)]],
    ["linha a menos que a contagem declarada", [lotes[0], { ...lotes[1], espelho: menosUma(lotes[1].espelho) }, ...lotes.slice(2)]],
    ["contagens diferentes entre lotes", [lotes[0], { ...lotes[1], espelho: { ...lotes[1].espelho, contagens: { ...lotes[1].espelho.contagens, set_log: 999 } } }, ...lotes.slice(2)]],
    ["impressão diferente (outra leitura da conta)", [lotes[0], { ...lotes[1], impressao: "b".repeat(64) }, ...lotes.slice(2)]],
    ["sem impressão", lotes.map(({ impressao: _i, ...l }) => l)],
    ["lotes demais", Array.from({ length: 51 }, (_, i) => ({ ...lotes[0], lote: i + 1, de: 51 }))],
  ];
  for (const [nome, l] of casos) {
    const j = juntarLotesEspelho(l);
    assert.equal(j.ok, false, nome);
    if (!j.ok) assert.ok(!j.erro.includes("Alimento") && j.erro.length < 120, nome);
  }
});

test("aviso no staging: 'Espelho de <data>'; passou de 8 dias (ou nunca copiou) → atrasado", () => {
  assert.equal(ESPELHO_ATRASO_DIAS, 8);
  const a = avisoEspelho(AGORA, AGORA + DIA);
  assert.deepEqual(a, { texto: "Espelho de 6 dez. 2026", atrasado: false });
  assert.equal(avisoEspelho(AGORA, AGORA + 8 * DIA).atrasado, false);
  const v = avisoEspelho(AGORA, AGORA + 8 * DIA + 1);
  assert.equal(v.atrasado, true);
  assert.match(v.texto, /^Espelho de 6 dez\. 2026 · atrasado/);
  assert.match(v.texto, /manual/, "lembra que o espelho manual continua");
  const nunca = avisoEspelho(null, AGORA);
  assert.equal(nunca.atrasado, true);
  assert.match(nunca.texto, /nenhuma cópia/);
});

test("falhas seguidas: conta do mais novo para trás; 2 ou mais avisam o dono", () => {
  assert.equal(falhasSeguidas([]), 0);
  assert.equal(falhasSeguidas([{ status: "erro" }, { status: "ok" }, { status: "erro" }]), 1);
  assert.equal(falhasSeguidas([{ status: "erro" }, { status: "erro" }, { status: "ok" }]), 2);
  assert.equal(avisarDonoDaFalha([{ status: "erro" }]), false);
  assert.equal(avisarDonoDaFalha([{ status: "erro" }, { status: "ok" }]), false);
  assert.equal(avisarDonoDaFalha([{ status: "erro" }, { status: "erro" }]), true);
  assert.equal(avisarDonoDaFalha([{ status: "erro" }, { status: "erro" }, { status: "erro" }]), true);
  assert.equal(avisarDonoDaFalha([{ status: "ok" }, { status: "erro" }, { status: "erro" }]), false);
});

test("código da falha: só um rótulo fixo pelo status HTTP (nada da resposta)", () => {
  assert.equal(codigoDoStatus(401), "http_401");
  assert.equal(codigoDoStatus(403), "http_403");
  assert.equal(codigoDoStatus(404), "http_404");
  assert.equal(codigoDoStatus(413), "http_outro");
  assert.equal(codigoDoStatus(429), "http_429");
  assert.equal(codigoDoStatus(502), "http_5xx");
});

test("teto de linhas: o espelho semanal sobe o teto por tabela (nada some calado acima de 20 mil)", () => {
  const e = espelho();
  const sid = e.session[0].id as string, base = e.set_log[0];
  const muitas = Array.from({ length: ESPELHO_MAX_LINHAS + 1 }, (_, i) => ({ ...base, session_id: sid, set_no: (i % 50) + 1, created_at: 1_700_000_000_000 + i, exercise_id: base.exercise_id }));
  // séries distintas pela chave (sessão|exercício|série): varia a sessão em blocos de 50
  const sessoes = Array.from({ length: Math.ceil(muitas.length / 50) }, (_, k) => ({ ...e.session[0], id: `s${k + 1}` }));
  muitas.forEach((m, i) => { m.session_id = `s${Math.floor(i / 50) + 1}`; });
  const entrada = { ...e, session: sessoes, set_log: muitas };
  const padrao = sanitizarEspelho(entrada);
  assert.ok(padrao.ok);
  assert.equal(padrao.espelho.set_log.length, ESPELHO_MAX_LINHAS, "o manual mantém o teto de 20 mil");
  const semanal = sanitizarEspelho(entrada, { maxLinhas: ESPELHO_SEMANAL_MAX_LINHAS });
  assert.ok(semanal.ok);
  assert.equal(semanal.espelho.set_log.length, ESPELHO_MAX_LINHAS + 1);
});

test("#270 compatibilidade: lote de uma produção antiga (sem food_item, nem na tabela nem nas contagens) ainda junta; o staging sai com 0 alimentos", () => {
  const e = espelho();
  const velhos = paginar(e, 1500).map((l) => {
    const x = JSON.parse(JSON.stringify(l));
    delete x.espelho.food_item; delete x.espelho.contagens.food_item;
    return x;
  });
  assert.ok(velhos.length >= 3);
  const j = juntarLotesEspelho(velhos);
  assert.ok(j.ok, j.ok ? "" : j.erro);
  assert.equal(j.contagens.food_item, 0);
  const r = sanitizarEspelho(j.entrada);
  assert.ok(r.ok);
  assert.deepEqual(r.espelho.food_item, []);
  assert.equal(r.relatorio.linhas.food_item, 0);
  assert.deepEqual({ ...r.espelho, food_item: e.food_item, contagens: e.contagens }, e, "o resto do espelho é o mesmo");
  // só alguns lotes sem a tabela (mas com a mesma contagem 0): também vale
  const misto = JSON.parse(JSON.stringify(velhos));
  misto[0].espelho.food_item = []; misto[0].espelho.contagens.food_item = 0;
  assert.ok(juntarLotesEspelho(misto).ok);
  // a contagem diz que há alimentos mas a tabela não veio: recusa (nada some em silêncio)
  const furo = JSON.parse(JSON.stringify(velhos));
  for (const l of furo) l.espelho.contagens.food_item = 1;
  const f = juntarLotesEspelho(furo);
  assert.ok(!f.ok);
  // contagem inválida continua recusada
  const ruim = JSON.parse(JSON.stringify(velhos));
  for (const l of ruim) l.espelho.contagens.food_item = -1;
  assert.ok(!juntarLotesEspelho(ruim).ok);
});
