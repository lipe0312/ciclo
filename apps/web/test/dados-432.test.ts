// #432 → #619 Apagar a conta pede a palavra digitada e a passkey (Face ID) antes de o pedido ser confirmado (teste de fonte).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fonte = (f: string) => readFileSync(new URL(`../src/screens/conta/${f}`, import.meta.url), "utf8");
test("apagar a conta: palavra + Face ID no confirmar do pedido, sem a rota antiga e sem confirm() do navegador", () => {
  const src = fonte("apagar-conta.tsx");
  // #376 o re-aceite passa a conta da tela (X-Ciclo-Conta): o apagar continua amarrado a ela
  assert.match(src, /comFaceId\(\(\) => enviar\(\(\) => api<\{ pedido: Pedido \}>\("POST", `\/api\/titular\/pedidos\/\$\{pedido\.id\}\/confirmar`, \{ palavra \}, undefined, conta\)/);
  assert.match(src, /if \(busy \|\| !confere\) return/);
  for (const f of ["apagar-conta.tsx", "dados.tsx", "titular.tsx"]) {
    assert.doesNotMatch(fonte(f), /[^.\w]confirm\(/, f);
    assert.doesNotMatch(fonte(f), /api(<[^>]*>)?\("DELETE", "\/api\/account"/, f);
  }
  assert.match(fonte("dados.tsx"), /<ApagarConta /);
});
