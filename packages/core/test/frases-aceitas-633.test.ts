// #633 A frase exata de cada item@versão: só aparece se o hash do registro da pessoa bater, e não muda quando o catálogo muda.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { CATALOGO, ITENS_CONSENT, SELOS_CONSENT, TEXTOS_LEGAIS, hashDoItem, pendenciasDePublicacao, rotuloDaCaixa } from "../src/consentimento.ts";
import type { Catalogo } from "../src/consentimento.ts";
import { FRASES_ACEITAS, conteudoArquivado, fraseAceita, hashDoAceite, versaoDoTexto } from "../src/frases-aceitas.ts";

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const TERMOS = "Li e aceito os Termos do piloto, e consinto com o uso dos meus dados de saúde para montar o meu treino";
const H_TERMOS = "06ec7f5d626574d28b37f647b599435ee35c89401789656f8d8540f57f2d5403";
const comSaude: Catalogo = { ...CATALOGO, saude_dados: { ...CATALOGO.saude_dados, vigente: true } };

test("o arquivo de frases só cresce: cada entrada é a mesma de quando foi aceita", () => {
  // hash fixo aqui: editar uma frase arquivada muda o hash e quebra este teste
  const fixos: Record<string, string> = {
    "termos@2026-12-18": H_TERMOS,
    "privacidade@2026-11-14": sha("Li e aceito a Política de privacidade\n[]\n2026-11-14\nprivacidade@2026-11-14"),
    "maior18@2026-12-10": sha("Tenho 18 anos ou mais\n[]\n2026-12-10"),
  };
  for (const [chave, hash] of Object.entries(fixos)) assert.equal(sha(conteudoArquivado(chave)!), hash, chave);
});

test("todo item em vigor com selo tem a frase arquivada, com o mesmo hash", () => {
  for (const i of ITENS_CONSENT.filter((x) => CATALOGO[x].vigente)) {
    const chave = `${i}@${CATALOGO[i].versao}`;
    assert.ok(SELOS_CONSENT[chave], `${chave} sem selo: o aceite não guarda o hash`);
    assert.ok(FRASES_ACEITAS[chave], `${chave}: arquive a frase em frases-aceitas.ts`);
    assert.equal(sha(conteudoArquivado(chave)!), SELOS_CONSENT[chave], chave);
  }
});

test("a privacidade e o 18+ passam a gravar o hash da caixa", () => {
  assert.equal(hashDoItem("privacidade"), SELOS_CONSENT["privacidade@2026-11-14"]);
  assert.equal(hashDoItem("maior18"), SELOS_CONSENT["maior18@2026-12-10"]);
  assert.deepEqual(pendenciasDePublicacao(), []);
});

test("saúde em vigor não muda nem apaga a frase que a pessoa já tinha aceitado", () => {
  assert.equal(rotuloDaCaixa("termos", comSaude), "Li e aceito os Termos do piloto", "a caixa de agora perdeu a frase");
  assert.equal(fraseAceita("termos", "2026-12-18", H_TERMOS, comSaude), TERMOS);
  assert.equal(fraseAceita("termos", "2026-12-18", H_TERMOS), TERMOS);
});

test("sem hash, com outro hash ou em versão desconhecida: nenhuma frase", () => {
  for (const h of [null, undefined, "", "0".repeat(64)]) assert.equal(fraseAceita("termos", "2026-12-18", h), null, String(h));
  assert.equal(fraseAceita("termos", "2026-11-14", H_TERMOS), null, "o hash é de outra versão");
  assert.equal(fraseAceita("privacidade", "2026-11-14", H_TERMOS), null, "o hash é de outro item");
  assert.equal(fraseAceita("privacidade", "2026-11-14", null), null);
  // mesma versão com a frase trocada no catálogo: o hash do registro não bate com o texto novo
  const mexido: Catalogo = { ...CATALOGO, aviso_saude: { ...CATALOGO.aviso_saude, rotulo: "Outro aviso" } };
  assert.equal(fraseAceita("aviso_saude", CATALOGO.aviso_saude.versao, SELOS_CONSENT[`aviso_saude@${CATALOGO.aviso_saude.versao}`], mexido), null);
});

test("item ainda sem arquivo: a frase de agora, só quando o hash do registro é o dela", () => {
  const pub = TEXTOS_LEGAIS.map((t) => ({ ...t, publicadoEm: "2027-01-05" }));
  const cat: Catalogo = { ...CATALOGO, saude_dados: { ...CATALOGO.saude_dados, vigente: true } };
  const h = hashDoItem("saude_dados", cat, pub)!;
  assert.equal(fraseAceita("saude_dados", cat.saude_dados.versao, h, cat), CATALOGO.saude_dados.rotulo);
});

test("versão do texto a que o aceite remete", () => {
  assert.equal(versaoDoTexto("termos", "2026-12-18"), "2026-11-14", "a caixa nova remetia aos Termos de 14/11");
  assert.equal(versaoDoTexto("termos", "2026-11-14"), "2026-11-14", "antes da caixa nova");
  assert.equal(versaoDoTexto("privacidade", "2026-11-14"), "2026-11-14");
  assert.equal(versaoDoTexto("saude_dados", "2026-12-22"), "2026-12-22");
  assert.equal(versaoDoTexto("maior18", "2026-12-10"), null, "sem texto");
});

test("hash do aceite: o do último evento, só se ele é um aceite", () => {
  const ev = (acao: "aceito" | "revogado", hash: string | null) => ({ item: "saude_dados", acao, versao: "v", em: 1, hash });
  assert.equal(hashDoAceite([ev("aceito", "a")], "saude_dados"), "a");
  assert.equal(hashDoAceite([ev("aceito", "a"), ev("aceito", null)], "saude_dados"), null);
  assert.equal(hashDoAceite([ev("aceito", "a"), ev("revogado", "a")], "saude_dados"), null);
  assert.equal(hashDoAceite([], "saude_dados"), null);
});
