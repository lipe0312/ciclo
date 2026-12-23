// #626 Saída que ficou por terminar: o que conta como "já saiu" e qual sessão um logout atrasado pode encerrar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SESSAO_FRESCA_MS, corteDaSaida, idadeDaSaida, saidaConcluida } from "../src/saida.ts";

test("só 2xx com ok:true do servidor ou 401 terminam a saída; rede, 5xx, 429, 403 e página de portal cativo seguem pendentes", () => {
  assert.equal(saidaConcluida(200, true), true);
  assert.equal(saidaConcluida(401, undefined), true);
  for (const [status, ok] of [[200, undefined], [200, false], [500, true], [502, undefined], [503, undefined], [429, undefined], [403, undefined], [415, undefined]] as const)
    assert.equal(saidaConcluida(status, ok), false, `${status} ${ok}`);
});

test("idade do toque em Sair: a partir da marca (só um horário); marca estragada ou relógio voltado = 0", () => {
  assert.equal(idadeDaSaida("1000", 4000), 3000);
  assert.equal(idadeDaSaida("x", 4000), 0);
  assert.equal(idadeDaSaida(null, 4000), 0);
  assert.equal(idadeDaSaida("9000", 4000), 0);
});

test("corte: o logout atrasado só encerra sessão que já existia no toque em Sair", () => {
  const agora = 1_000_000_000;
  assert.equal(corteDaSaida("5000", agora), agora - 5000);
  assert.equal(corteDaSaida("0", agora), agora);
  for (const ruim of [null, undefined, "", "-1", "1.5", "abc", "1e3", "9".repeat(30)]) assert.equal(corteDaSaida(ruim, agora), null, String(ruim));
});

test("corte: relógio do aparelho adiantado não poupa sessão antiga (só a recém-criada é poupada)", () => {
  const agora = 1_000_000_000_000;
  assert.equal(corteDaSaida(String(365 * 86_400_000), agora), agora - SESSAO_FRESCA_MS);
});
