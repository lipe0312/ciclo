// #320 Todo item do SHELL do sw.js existe em apps/web/public: um item sem arquivo faz o addAll falhar e o app não instala offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ehArquivo = (c: string) => { try { return statSync(c).isFile(); } catch { return false; } };
const PUBLIC = join(import.meta.dirname, "..", "public");

test("SHELL do sw.js: cada caminho existe em public/ (a raiz '/' vale pelo index.html)", () => {
  const m = readFileSync(join(PUBLIC, "sw.js"), "utf8").match(/const SHELL = (\[[^\]]*\]);/);
  assert.ok(m, "SHELL não encontrado no sw.js");
  const shell: string[] = JSON.parse(m[1]);
  assert.ok(shell.length >= 3);
  for (const p of shell) {
    assert.ok(p.startsWith("/"), p);
    if (p === "/" || p === "/index.html") continue; // index.html é gerado pelo build a partir de apps/web/index.html
    assert.ok(ehArquivo(join(PUBLIC, p)), `${p} está no SHELL e não é um arquivo em apps/web/public`);
  }
  assert.ok(ehArquivo(join(PUBLIC, "..", "index.html")));
});
