// #210 "Carregar espelho" sanitiza no navegador: o que sobe ao Worker é só o resultado da allowlist (nada do canário).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CANARIO, LAT, exportCanario } from "../../../packages/core/test/espelho-fixture.ts";
import { enviarEspelho, prepararEspelho, resumoEspelho } from "../src/screens/conta/espelho-regras.ts";

test("export bruto (com e-mail, notas e canário) sai sanitizado: nenhum rastro no payload", () => {
  const r = prepararEspelho(JSON.stringify(exportCanario()));
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const s = JSON.stringify(r.lotes);
  assert.ok(!s.includes(CANARIO), "canário vazou");
  assert.ok(!s.includes(String(LAT)), "coordenada vazou");
  assert.ok(!/@(?!exemplo\.invalid)/.test(s), "e-mail real vazou"); // só a identidade fixa do espelho
});

test("espelho já sanitizado passa; lixo e formato errado viram frase fixa sem eco", () => {
  const a = prepararEspelho(JSON.stringify(exportCanario()));
  assert.ok(a.ok);
  if (a.ok) assert.equal(prepararEspelho(JSON.stringify(a.lotes[0])).ok, true);
  for (const t of ["{nao json " + CANARIO, JSON.stringify({ formato: "x", nota: CANARIO }), "[]"]) {
    const r = prepararEspelho(t);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(!r.t.includes(CANARIO) && r.t.length > 0);
  }
});

test("o corpo entregue ao POST é o sanitizado: com export bruto, o envio nunca leva o JSON original", async () => {
  const bruto = JSON.stringify(exportCanario());
  let enviado = "";
  const r = await enviarEspelho(bruto, async (corpo) => { enviado = JSON.stringify(corpo); return { linhas: { session: 1 } }; });
  assert.equal(r.ok, true);
  assert.ok(enviado.length > 0 && enviado !== bruto);
  assert.ok(!enviado.includes(CANARIO) && !enviado.includes(String(LAT)));
});

test("#215 corpo sanitizado acima de 2 MB: vai em lotes por tabela (cada um ≤ 2 MB, um POST por lote, na ordem, com o token do anterior) e o resumo soma só tabelas conhecidas", async () => {
  const e = exportCanario() as Record<string, unknown>;
  const ss = e.session as Record<string, unknown>[];
  e.session = Array.from({ length: 6000 }, (_, i) => ({ ...ss[0], id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));
  const chamadas: { n: number; de: number; carga: string | null; bytes: number; sessoes: number }[] = [];
  const r = await enviarEspelho(JSON.stringify(e), async (corpo, l) => {
    const c = corpo as { session: unknown[] };
    chamadas.push({ ...l, bytes: new TextEncoder().encode(JSON.stringify(corpo)).length, sessoes: c.session.length });
    // a resposta traz chaves desconhecidas (minúsculas e com o canário) e um token de carga por lote
    return { linhas: { session: c.session.length, fulano: 7, [CANARIO]: 1, x: 1.5 }, carga: `${String(l.n).padStart(16, "0")}.${"a".repeat(64)}` };
  });
  assert.equal(r.ok, true, r.t);
  assert.ok(chamadas.length >= 2, `${chamadas.length} lotes`);
  chamadas.forEach((c, i) => {
    assert.equal(c.n, i + 1); assert.equal(c.de, chamadas.length); assert.ok(c.bytes <= 2 * 1024 * 1024, `${c.bytes}`);
    assert.equal(c.carga, i ? `${String(i).padStart(16, "0")}.${"a".repeat(64)}` : null, "cada lote leva o token devolvido pelo anterior");
  });
  assert.equal(chamadas.reduce((s, c) => s + c.sessoes, 0), 6000);
  assert.match(r.t, /session 6000/);
  assert.ok(!r.t.includes(CANARIO) && !r.t.includes("fulano") && !/\bx\b/.test(r.t), `o resumo só repete tabelas conhecidas: ${r.t}`);
});

test("#215 resumo: chave desconhecida em minúsculas não aparece", () => {
  assert.equal(resumoEspelho({ linhas: { fulano: 3, food_log: 2 } }), "Espelho carregado: food_log 2");
});

test("#302 espelho-regras importa o subpath @ciclo/core/espelho, nunca o barrel @ciclo/core", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/screens/conta/espelho-regras.ts", import.meta.url), "utf8");
  assert.ok(/from\s*["']@ciclo\/core\/espelho["']/.test(src));
  assert.ok(!/(?:from\s*|import\s*\(?\s*)["']@ciclo\/core["']/.test(src), "barrel importado");
});
