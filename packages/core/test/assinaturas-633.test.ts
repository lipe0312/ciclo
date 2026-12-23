// #633 A prova do aceite não muda calada: texto e frase que já valeram têm assinatura numa lista que só cresce. Alterar, apagar ou
// arquivar fora da lista falha aqui.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FRASES_ASSINADAS, TEXTOS_ASSINADOS } from "../src/assinaturas.ts";
import { TEXTOS_LEGAIS } from "../src/consentimento.ts";
import { FRASES_ACEITAS, conteudoArquivado } from "../src/frases-aceitas.ts";
import { TEXTOS_ANTIGOS } from "../src/textos-vigentes.ts";
import { conferirArquivo, sha256 } from "../../../docs/legal/gerar.ts";

const sha = (t: string) => createHash("sha256").update(t).digest("hex");

test("a lista só cresce: o que já estava assinado continua igual (acrescente aqui junto com a lista)", () => {
  const textos = {
    "termos@2026-11-14": "2d6b8ef12d81eddcda4587a1a0178db7f66cff99b48952ce94cbcd1af3d4ea80",
    "privacidade@2026-11-14": "fd1881072667724bf39c7197b754aefd33ee5fcf1582ca88baf26fd15386ca1c",
  };
  const frases = {
    "termos@2026-12-18": "06ec7f5d626574d28b37f647b599435ee35c89401789656f8d8540f57f2d5403",
    "privacidade@2026-11-14": sha("Li e aceito a Política de privacidade\n[]\n2026-11-14\nprivacidade@2026-11-14"),
    "maior18@2026-12-10": sha("Tenho 18 anos ou mais\n[]\n2026-12-10"),
  };
  for (const [k, v] of Object.entries(textos)) assert.equal(TEXTOS_ASSINADOS[k], v, k);
  for (const [k, v] of Object.entries(frases)) assert.equal(FRASES_ASSINADAS[k], v, k);
});

test("frases: cada uma tem assinatura e bate; nenhuma assinatura sem frase", () => {
  assert.deepEqual(Object.keys(FRASES_ACEITAS).sort(), Object.keys(FRASES_ASSINADAS).sort());
  for (const [k, h] of Object.entries(FRASES_ASSINADAS)) assert.equal(sha(conteudoArquivado(k)!), h, `${k}: a frase arquivada mudou`);
});

test("textos: o arquivo do repositório bate com a lista e todo publicado está assinado", () => {
  assert.deepEqual(conferirArquivo(), []);
  for (const t of TEXTOS_LEGAIS.filter((x) => x.publicadoEm != null)) assert.equal(TEXTOS_ASSINADOS[`${t.doc}@${t.versao}`], t.sha256, `${t.doc}: assine em assinaturas.ts`);
});

test("arquivo: cópia alterada, apagada, fora da lista ou ainda em rascunho é acusada", () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-633s-"));
  try {
    mkdirSync(join(dir, "arquivo"));
    const md = readFileSync(new URL("../../../docs/legal/saude.md", import.meta.url), "utf8");
    const publicado = md.replace(/\*\*Situação:\*\* .+/, "**Situação:** Publicado");
    const alvo = join(dir, "arquivo", "saude-2026-12-22.md");
    const assinados = { "saude@2026-12-22": sha256(publicado), "termos@2026-11-14": TEXTOS_ASSINADOS[TEXTOS_ANTIGOS[0]] };
    writeFileSync(alvo, publicado);
    assert.deepEqual(conferirArquivo(dir, assinados), []);
    writeFileSync(alvo, publicado + "\nMais uma linha.\n");
    assert.match(conferirArquivo(dir, assinados).join(), /saude@2026-12-22: a cópia mudou/);
    rmSync(alvo);
    assert.match(conferirArquivo(dir, assinados).join(), /saude@2026-12-22: assinado, mas sem a cópia/);
    writeFileSync(alvo, publicado);
    assert.match(conferirArquivo(dir, {}).join(), /saude-2026-12-22\.md: arquivado fora da lista/);
    writeFileSync(alvo, md);
    assert.match(conferirArquivo(dir, { "saude@2026-12-22": sha256(md) }).join(), /ainda diz rascunho/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
