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

// ---- revisão: chave, alternativa, secundário, fuso ----
const gemini: PerfilIa = { usa: [{ provedor: "gemini", acesso: ["gratis"] }], principal: "gemini" };
const guiaGem = (feitoEm: string) => ({ gemini_chave_gratis: { passos: [0, 1, 2], feitoEm } });

test("chave (Gemini): 'terminei' sem chave, chave cadastrada sem uso → testar; chave usada → nada", () => {
  assert.equal(estadoIA(gemini, "nenhum", [], guiaGem("2026-12-03"), NOW).aviso?.id, "testar:gemini_chave_gratis");
  assert.equal(estadoIA(gemini, "nenhum", [{ provedor: "gemini", ativo: true, usada: false }], {}, NOW).aviso?.id, "testar:gemini_chave_gratis");
  assert.equal(estadoIA(gemini, "nenhum", [{ provedor: "gemini", ativo: true, usada: false }], guiaGem("2026-11-01"), NOW).aviso?.id, "testar:gemini_chave_gratis");
  assert.equal(estadoIA(gemini, "nenhum", [{ provedor: "gemini", ativo: true, usada: true }], guiaGem("2026-12-03"), NOW).aviso, null);
  assert.equal(estadoIA(gemini, "nenhum", [{ provedor: "gemini", ativo: true }], {}, NOW).aviso, null, "sem o dado de uso: como antes");
  assert.equal(estadoIA(gemini, "nenhum", [], guiaGem("2026-11-20"), NOW).aviso?.id, "falta:gemini_chave_gratis", "7 dias sem chave: volta");
});
test("ChatGPT grátis + 'Testar com o Claude grátis' concluído ou token sem uso → testar no Claude", () => {
  const gpt: PerfilIa = { usa: [{ provedor: "chatgpt", acesso: ["gratis"] }], principal: "chatgpt" };
  const g = { alternativa: { passos: [0, 1, 2], feitoEm: "2026-12-03" } };
  const a = estadoIA(gpt, "nenhum", [], g, NOW).aviso;
  assert.equal(a?.id, "testar:alternativa");
  assert.match(a!.texto, /^Você configurou o Claude\./);
  assert.equal(estadoIA(gpt, "pendente", [], undefined, NOW).aviso?.id, "testar:alternativa");
  assert.equal(estadoIA(gpt, "ativo", [], g, NOW).aviso, null);
  assert.equal(estadoIA(gpt, "nenhum", [], undefined, NOW).aviso?.id, "falta:alternativa");
});
test("Claude principal + Gemini secundário: antes do 1º uso pede o uso; depois, o próximo passo real é a chave do Gemini", () => {
  const dois: PerfilIa = { usa: [{ provedor: "claude", acesso: ["assinatura"] }, { provedor: "gemini", acesso: ["gratis"] }], principal: "claude" };
  assert.equal(estadoIA(dois, "pendente", [], undefined, NOW).aviso?.id, "testar:claude_conector");
  assert.equal(estadoIA(dois, "ativo", [], undefined, NOW).aviso?.id, "falta:gemini_chave_gratis");
});
test("os 7 dias contam por dia de São Paulo, não por meia-noite UTC", () => {
  // 'terminei' em 27/11 (SP). 03/12 23:00 SP (04/12 02:00 UTC) = 6 dias; 04/12 00:30 SP (03:30 UTC) = 7 dias
  const g = feito("2026-11-27");
  assert.equal(estadoIA(claude, "nenhum", [], g, Date.UTC(2026, 11, 4, 2)).aviso?.id, "testar:claude_conector");
  assert.equal(estadoIA(claude, "nenhum", [], g, Date.UTC(2026, 11, 4, 3, 30)).aviso?.id, "falta:claude_conector");
});
