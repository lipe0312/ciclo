// #186 Espelho: ordem dos argumentos do script, próximo passo em 1 linha, limpeza que lista (e não apaga) o export original,
// e o botão "Carregar espelho" só no staging. Tudo fictício (export com o canário).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CANARIO, LAT, exportCanario } from "../../../packages/core/test/espelho-fixture.ts";
import { espelhoVisivel, resumoEspelho } from "../../web/src/screens/conta/espelho-regras.ts";

const ROOT = new URL("../../../", import.meta.url);
const ESP = new URL("scripts/espelho.mjs", ROOT).pathname;
const LIMPAR = new URL("scripts/espelho-limpar.mjs", ROOT).pathname;
const rodar = (script: string, args: string[]) => execFileSync(process.execPath, ["--no-warnings", script, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const tmp = () => mkdtempSync(join(tmpdir(), "ciclo-esp186-"));

test("espelho.mjs: --saida ausente, antes ou depois do arquivo funcionam; o arquivo nunca vira o valor de --saida", () => {
  const dir = tmp();
  try {
    const exp = join(dir, "export.json");
    writeFileSync(exp, JSON.stringify(exportCanario()));
    // depois
    rodar(ESP, [exp, "--saida", join(dir, "a")]);
    // antes
    rodar(ESP, ["--saida", join(dir, "b"), exp]);
    for (const p of ["a", "b"]) assert.ok(existsSync(join(dir, p, "espelho.json")), p);
    // sem --saida: grava em .espelho/ do repositório (fora do git); limpa depois
    // (guarda e devolve o .espelho/ real, se houver, para o teste não sobrescrevê-lo)
    const real = new URL(".espelho/espelho.json", ROOT).pathname;
    const guardado = existsSync(real) ? readFileSync(real) : null;
    let out: string;
    try {
      out = rodar(ESP, [exp]);
      assert.ok(existsSync(real));
    } finally { if (guardado) writeFileSync(real, guardado); else rmSync(new URL(".espelho/", ROOT).pathname, { recursive: true, force: true }); }
    // próximo passo em UMA linha, com os minutos do Face ID, e só contagens
    const passo = out.split("\n").filter((l) => /^próximo passo:/.test(l));
    assert.equal(passo.length, 1, out);
    assert.match(passo[0], /Carregar espelho/);
    assert.match(passo[0], /5 min/);
    assert.ok(!out.includes(CANARIO) && !out.includes(String(LAT)), "o script imprimiu conteúdo");
    // --saida sem valor: erro fixo
    assert.throws(() => rodar(ESP, [exp, "--saida"]));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("espelho:limpar apaga só a pasta do espelho e LISTA o export original sem apagá-lo", () => {
  const dir = tmp();
  try {
    const exp = join(dir, "ciclo-export-fake.json");
    writeFileSync(exp, JSON.stringify(exportCanario()));
    const saida = join(dir, "espelho");
    rodar(ESP, [exp, "--saida", saida]);
    assert.ok(existsSync(join(saida, "espelho.json")));
    const out = rodar(LIMPAR, [exp, "--saida", saida]);
    assert.ok(!existsSync(join(saida, "espelho.json")), "espelho.json devia sair");
    assert.ok(existsSync(exp), "o export original NÃO pode ser apagado pelo script");
    assert.ok(out.includes(exp), "o caminho do export tem de ser listado");
    assert.ok(!out.includes(CANARIO));
    // sem export informado: só avisa em termos gerais e não falha; pasta que já não existe também não falha
    const out2 = rodar(LIMPAR, ["--saida", saida]);
    assert.match(out2, /apague o export/i);
    // pasta fora do espelho dentro do repositório é recusada
    assert.throws(() => rodar(LIMPAR, ["--saida", new URL("docs/", ROOT).pathname]));
    // pasta fora do repositório com outro arquivo dentro: só o espelho.json sai; o outro arquivo e a pasta ficam
    const fora = join(dir, "fora"); mkdirSync(fora);
    writeFileSync(join(fora, "outro.txt"), "meu");
    rodar(ESP, [exp, "--saida", fora]);
    rodar(LIMPAR, ["--saida", fora]);
    assert.ok(!existsSync(join(fora, "espelho.json")) && existsSync(join(fora, "outro.txt")), "só o espelho.json podia sair");
    // pasta que só tinha o espelho: some vazia
    rodar(ESP, [exp, "--saida", join(dir, "so")]);
    rodar(LIMPAR, ["--saida", join(dir, "so")]);
    assert.ok(!existsSync(join(dir, "so")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("botão Carregar espelho: só com ambiente staging; resumo mostra só contagens e não ecoa texto", () => {
  for (const a of [undefined, null, "", "tunel", "production", "Staging", "development", 1, {}]) assert.equal(espelhoVisivel(a), false, String(a));
  assert.equal(espelhoVisivel("staging"), true);
  const r = resumoEspelho({ ok: true, linhas: { session: 2, set_log: 7, [CANARIO]: 1 as number }, descartados: { linhas: 1, campos: 3, tabelas: 2 }, extra: CANARIO, email: "a@b.c" });
  assert.match(r, /session 2/);
  assert.match(r, /set_log 7/);
  assert.ok(!r.includes(CANARIO) && !r.includes("a@b.c"), r);
  assert.equal(resumoEspelho({ ok: true }), "Espelho carregado.");
});
