// #642 Aviso e aceite próprios do envio ao Google: rascunho = nada é pedido nem exigido; em vigor (simulado) = quem tem o Google conectado
// sem o aceite da versão de agora fica com o aceite pendente, e retirar o aceite desconecta. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT, OPERADORES_TRANSFERENCIA, SELOS_CONSENT, conteudoDoItem, consequenciaDeRevogar, itensExigidosNoCadastro, itensPendentes, passosVigentes,
  pendentesDesconhecidos, pendentesValidos, validarRevogacao, estadoConsent } from "../src/consentimento.ts";
import type { Catalogo, EventoAceite } from "../src/consentimento.ts";
import { ENVIO_GOOGLE, avisoGoogleVisto, corpoAceiteGoogle, corpoAvisoGoogle, linkGoogle } from "../src/aviso-google.ts";
import { sha256Hex } from "../src/sha256.ts";

const LIGADO = { ...ENVIO_GOOGLE, vigente: true };
const CAT: Catalogo = { ...CATALOGO, transferencia_google: LIGADO };
const ev = (item: string, versao: string, acao: "aceito" | "revogado" = "aceito"): EventoAceite => ({ item, versao, acao, em: 1 });
const BASE = [ev("termos", CATALOGO.termos.versao), ev("privacidade", CATALOGO.privacidade.versao)];

test("o item é o do catálogo, nasce em rascunho e segue a versão da Política dos outros itens de transferência", () => {
  assert.equal(CATALOGO.transferencia_google, ENVIO_GOOGLE);
  assert.equal(ENVIO_GOOGLE.vigente, false);
  assert.equal(ENVIO_GOOGLE.obrigatorio, false, "usar o Google é opcional");
  assert.equal(ENVIO_GOOGLE.versao, CATALOGO.transferencia_internacional.versao);
  assert.ok(OPERADORES_TRANSFERENCIA.includes(ENVIO_GOOGLE.operadores![0]), "uma fonte só para nome, país e finalidade");
});

test("o aviso diz o que vai, o que volta e o que fica guardado, e o selo cobre esse texto", () => {
  const { vai } = ENVIO_GOOGLE.pedido!, [quem] = ENVIO_GOOGLE.operadores!;
  for (const s of [/hora/, /IP/, /navegador/, /Nada de treino, comida ou saúde/, /Voltam identificador e e-mail, que guardamos, e a hora do login/, /Para parar, desconecte em Conta, Segurança/]) assert.match(vai, s);
  assert.doesNotMatch(vai, /nome|foto/, "o escopo é só openid email");
  assert.equal(ENVIO_GOOGLE.pedido!.titulo, undefined, "o selo não cobre um título que nenhuma tela mostra");
  assert.ok(!conteudoDoItem("transferencia_google").includes("undefined"));
  assert.equal(quem.nome, "Google"); assert.match(quem.pais, /Estados Unidos/); assert.match(quem.para, /entrar/);
  assert.ok(conteudoDoItem("transferencia_google").includes(vai));
  assert.equal(SELOS_CONSENT[`transferencia_google@${ENVIO_GOOGLE.versao}`], sha256Hex(conteudoDoItem("transferencia_google")));
});

test("rascunho: nada vai a mais no pedido e ninguém fica pendente, com ou sem Google", () => {
  assert.deepEqual(corpoAceiteGoogle(), {}); assert.deepEqual(corpoAvisoGoogle(), {});
  assert.equal(linkGoogle(), "/auth/google/inicio?intencao=entrar");
  for (const v of [undefined, "", "2020-01-01", 7]) assert.equal(avisoGoogleVisto(v), true);
  assert.deepEqual(itensPendentes(BASE, CATALOGO, { google: true }), []);
});

test("em vigor: o pedido leva a versão exibida, e só ela vale", () => {
  const v = LIGADO.versao;
  assert.deepEqual(corpoAceiteGoogle(LIGADO), { itens: { transferencia_google: true }, versoes: { transferencia_google: v } });
  assert.deepEqual(corpoAvisoGoogle(LIGADO), { aviso: v });
  assert.equal(linkGoogle(LIGADO), `/auth/google/inicio?intencao=entrar&aviso=${v}`);
  assert.equal(avisoGoogleVisto(v, LIGADO), true);
  for (const ruim of [undefined, null, "", "2020-01-01", true, [v]]) assert.equal(avisoGoogleVisto(ruim, LIGADO), false, JSON.stringify(ruim));
});

test("em vigor: pendente só para quem tem o Google conectado, até aceitar a versão de agora", () => {
  const P = (e: EventoAceite[], google: boolean) => itensPendentes(e, CAT, { google });
  assert.deepEqual(P(BASE, false), [], "sem vínculo não se pede");
  assert.deepEqual(itensPendentes(BASE, CAT), [], "sem dizer o vínculo, não se pede");
  assert.deepEqual(P(BASE, true), ["transferencia_google"]);
  assert.deepEqual(P([...BASE, ev("transferencia_google", LIGADO.versao)], true), []);
  assert.deepEqual(P([...BASE, ev("transferencia_google", "2020-01-01")], true), ["transferencia_google"], "versão velha");
  assert.deepEqual(P([...BASE, ev("transferencia_google", LIGADO.versao), ev("transferencia_google", LIGADO.versao, "revogado")], true), ["transferencia_google"]);
  assert.deepEqual(P([], true), ["termos", "privacidade", "transferencia_google"], "junto dos outros pendentes");
});

test("em vigor: não entra no cadastro de quem usa passkey, e o re-aceite sabe mostrar o item", () => {
  assert.ok(!itensExigidosNoCadastro(CAT).includes("transferencia_google"));
  assert.ok(!passosVigentes(CAT).some((p) => p.itens.includes("transferencia_google")));
  assert.deepEqual(pendentesValidos(["transferencia_google"], CAT), ["transferencia_google"]);
  assert.deepEqual(pendentesDesconhecidos(["transferencia_google"], CAT), []);
  for (const i of ITENS_CONSENT) if (i !== "transferencia_google") assert.ok(!CATALOGO[i].reaceitaComGoogle, i);
});

test("retirar desconecta o Google e avisa da passkey antes; não bloqueia a conta", () => {
  const c = consequenciaDeRevogar("transferencia_google", CAT);
  assert.equal(c.efeito, "desconectar_google");
  assert.match(c.texto, /desconectado/); assert.match(c.texto, /passkey/);
  const r = validarRevogacao({ transferencia_google: true }, estadoConsent([ev("transferencia_google", LIGADO.versao)], CAT), CAT);
  assert.equal(r.ok, true); assert.deepEqual(r.bloqueia, []);
});
