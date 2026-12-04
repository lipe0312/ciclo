// #217 Depois do "terminei" o aviso vira "faça o primeiro uso"; a 1ª chamada o apaga; 7 dias sem chamada, volta a pendência.
import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoIA } from "../src/index.ts";
import type { PerfilIa } from "../src/index.ts";

const claude: PerfilIa = { usa: [{ provedor: "claude", acesso: ["assinatura"] }], principal: "claude" };
const NOW = Date.UTC(2026, 11, 4);
const feito = (feitoEm: string) => ({ claude_conector: { passos: [0, 1, 2, 3], feitoEm } });

test("guia concluído sem token: pede o primeiro uso", () => {
  const a = estadoIA(claude, "nenhum", [], feito("2026-12-03"), NOW).aviso;
  assert.equal(a?.id, "testar:claude_conector");
  assert.equal(a?.texto, 'Você configurou o Claude. Faça o primeiro uso: peça "o que treino hoje?"');
  assert.equal(a?.href, "#perfil/ia");
});
test("conector pendente (token criado, sem uso): pede o primeiro uso, mesmo sem 'terminei'", () => {
  assert.equal(estadoIA(claude, "pendente", [], undefined, NOW).aviso?.id, "testar:claude_conector");
});
test("conector ativo (primeira chamada feita): nenhum aviso", () => {
  assert.equal(estadoIA(claude, "ativo", [], feito("2026-12-03"), NOW).aviso, null);
});
test("concluído há 8 dias sem uso: volta a pendência original", () => {
  const a = estadoIA(claude, "nenhum", [], feito("2026-11-26"), NOW).aviso;
  assert.equal(a?.id, "falta:claude_conector");
  assert.match(a!.texto, /^Conecte o Ciclo ao seu Claude/);
  assert.equal(estadoIA(claude, "pendente", [], feito("2026-11-26"), NOW).aviso?.id, "falta:claude_conector");
});
test("sem 'terminei' e sem token: pendência original; sem IA: Escolha sua IA; expirado segue 'expirou'", () => {
  assert.equal(estadoIA(claude, "nenhum", [], {}, NOW).aviso?.id, "falta:claude_conector");
  assert.equal(estadoIA(null, "nenhum", [], feito("2026-12-03"), NOW).aviso?.texto, "Escolha sua IA");
  assert.equal(estadoIA(claude, "expirado", [], feito("2026-12-03"), NOW).aviso?.id, "expirou");
});
