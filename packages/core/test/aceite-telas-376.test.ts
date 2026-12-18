// #376 Telas do aceite: o cadastro em passos curtos (termos e privacidade, saúde, transferência, aviso e 18+, medição opcional) e o
// re-aceite. Regra pura: quais itens cada passo pede, quando o passo libera o Continuar e o corpo que vai ao servidor. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATALOGO, ITENS_CONSENT, PASSOS_CADASTRO, aceiteDoCadastro, corpoDoCadastro, corpoDoReaceite, faltaNoPasso, itensExigidosNoCadastro, passoPronto, pendentesValidos,
  validarAceite,
} from "../src/consentimento.ts";
import type { Catalogo, ItemConsent } from "../src/consentimento.ts";

const PUBLICADO: Catalogo = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"].includes(i) || CATALOGO[i].vigente }])) as Catalogo;
const passo = (p: string) => PASSOS_CADASTRO.find((x) => x.passo === p)!;
const tudo = (): Partial<Record<ItemConsent, boolean>> => Object.fromEntries(PASSOS_CADASTRO.flatMap((p) => p.itens).map((i) => [i, true]));

test("passos na ordem da issue, cada item numa caixa só e a saúde num passo próprio", () => {
  assert.deepEqual(PASSOS_CADASTRO.map((p) => p.passo), ["termos", "saude", "transferencia", "aviso", "medicao"]);
  const itens = PASSOS_CADASTRO.flatMap((p) => p.itens);
  assert.equal(new Set(itens).size, itens.length, "item repetido em dois passos");
  assert.deepEqual([...passo("saude").itens], ["saude_dados"], "saúde sozinha no passo dela");
  assert.deepEqual([...passo("transferencia").itens], ["transferencia_internacional"]);
});

test("todo item obrigatório do cadastro (hoje e depois de publicar) tem caixa num passo obrigatório; a medição é o único opcional", () => {
  for (const cat of [CATALOGO, PUBLICADO]) {
    const nosPassos = PASSOS_CADASTRO.filter((p) => !p.opcional).flatMap((p) => p.itens);
    for (const i of itensExigidosNoCadastro(cat)) assert.ok(nosPassos.includes(i), `${i} sem tela no cadastro`);
  }
  for (const p of PASSOS_CADASTRO) for (const i of p.itens) assert.equal(CATALOGO[i].obrigatorio, !p.opcional, `${i}: obrigatório no catálogo e no passo divergem`);
  assert.deepEqual(PASSOS_CADASTRO.filter((p) => p.opcional).map((p) => p.passo), ["medicao"]);
  // transferências opcionais (Google, IA, Open Food Facts, OpenStreetMap) e o relógio são pedidos ao ligar o recurso, nunca no cadastro
  for (const i of ["transferencia_google", "transferencia_ia", "transferencia_off", "transferencia_osm", "relogio", "relogio_transferencia"] as ItemConsent[])
    assert.ok(!PASSOS_CADASTRO.some((p) => p.itens.includes(i)), `${i} no cadastro`);
});

test("passoPronto: nada marcado ao abrir; obrigatório só com true explícito em cada caixa", () => {
  const t = passo("termos");
  assert.equal(passoPronto(t, {}), false);
  assert.deepEqual(faltaNoPasso(t, {}), ["termos", "privacidade"]);
  assert.equal(passoPronto(t, { termos: true }), false, "uma caixa não aceita a outra");
  assert.deepEqual(faltaNoPasso(t, { termos: true }), ["privacidade"]);
  assert.equal(passoPronto(t, { termos: true, privacidade: true }), true);
  for (const v of ["true", 1, "sim", {}] as unknown as boolean[]) assert.equal(passoPronto(passo("saude"), { saude_dados: v }), false, String(v));
  assert.equal(passoPronto(passo("aviso"), { aviso_saude: true }), false, "falta o 18+");
  assert.equal(passoPronto(passo("aviso"), { aviso_saude: true, maior18: true }), true);
});

test("medição opcional: libera com a escolha (Aceitar ou Agora não), nunca pelo padrão", () => {
  const m = passo("medicao");
  assert.equal(passoPronto(m, {}), false, "sem escolha não segue: nada vem decidido");
  assert.equal(passoPronto(m, { medicao_detalhada: false }), true, "Agora não");
  assert.equal(passoPronto(m, { medicao_detalhada: true }), true, "Aceitar");
  assert.deepEqual(faltaNoPasso(m, { medicao_detalhada: false }), []);
});

test("corpoDoCadastro: só o que a pessoa marcou vai como true; Agora não não vai; o servidor aceita e cria a conta", () => {
  const e = { ...tudo(), medicao_detalhada: false };
  const b = corpoDoCadastro(e);
  assert.equal(b.maior18, true);
  assert.deepEqual(Object.keys(b.itens).sort(), ["aviso_saude", "maior18", "privacidade", "saude_dados", "termos", "transferencia_internacional"]);
  assert.ok(Object.values(b.itens).every((v) => v === true));
  assert.ok(!("medicao_detalhada" in b.itens), "recusar a medição não manda nada");
  for (const cat of [CATALOGO, PUBLICADO]) {
    const a = aceiteDoCadastro(b as unknown as Record<string, unknown>, cat);
    assert.equal(a.ok, true, JSON.stringify(a.faltam));
    assert.ok(!a.itens.includes("medicao_detalhada"));
  }
  const com = aceiteDoCadastro(corpoDoCadastro(tudo()) as unknown as Record<string, unknown>, PUBLICADO);
  assert.ok(com.itens.includes("medicao_detalhada"), "Aceitar a medição grava o aceite opcional");
  // hoje (itens novos desligados) o servidor grava só o que está em vigor
  assert.deepEqual(aceiteDoCadastro(corpoDoCadastro(tudo()) as unknown as Record<string, unknown>, CATALOGO).itens, ["termos", "privacidade", "maior18"]);
});

test("corpoDoCadastro: faltou a saúde ou a transferência, o servidor recusa depois de publicar (a tela não deixa chegar lá)", () => {
  for (const tira of ["saude_dados", "transferencia_internacional", "aviso_saude", "termos"] as ItemConsent[]) {
    const e = { ...tudo(), [tira]: false };
    const a = aceiteDoCadastro(corpoDoCadastro(e) as unknown as Record<string, unknown>, PUBLICADO);
    assert.equal(a.ok, false, tira); assert.deepEqual(a.faltam, [tira]);
  }
  assert.equal(corpoDoCadastro({ ...tudo(), maior18: false }).maior18, false);
});

test("re-aceite: só os pendentes conhecidos; cada um com caixa própria; o corpo passa na validação do servidor", () => {
  assert.deepEqual(pendentesValidos(["termos", "saude_dados", "xyz", 3, "maior18", "termos"]), ["termos", "saude_dados"], "desconhecido, repetido e 18+ (só vale no cadastro) saem");
  assert.deepEqual(pendentesValidos(null), []);
  const pend: ItemConsent[] = ["termos", "saude_dados"];
  assert.equal(corpoDoReaceite(pend, {}), null, "nada marcado");
  assert.equal(corpoDoReaceite(pend, { termos: true }), null, "uma caixa não aceita a outra");
  assert.equal(corpoDoReaceite(pend, { termos: true, saude_dados: "true" as unknown as boolean }), null);
  const b = corpoDoReaceite(pend, { termos: true, saude_dados: true, medicao_detalhada: true })!;
  assert.deepEqual(b, { itens: { termos: true, saude_dados: true }, controle: "reaceite" }, "só os pendentes vão, nada a mais");
  assert.equal(validarAceite(b.itens, PUBLICADO).ok, true);
  assert.equal(corpoDoReaceite([], {}), null, "sem pendente não há o que enviar");
});
