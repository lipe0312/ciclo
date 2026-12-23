// #625 Regra única de envio a terceiros: item em vigor, aceite na versão, não revogado e operador nomeado. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT } from "../src/consentimento.ts";
import type { Catalogo, EventoAceite, ItemConsent } from "../src/consentimento.ts";
import { OPERADORES_DO_RECURSO, RECURSOS_ENVIO, avisoDoEnvio, decidirEnvio, hostDoOperador } from "../src/envio-terceiros.ts";
import type { RecursoEnvio } from "../src/envio-terceiros.ts";

const TRANSFERENCIAS: ItemConsent[] = ["transferencia_ia", "transferencia_ia_app", "transferencia_off", "transferencia_osm", "transferencia_voz"];
/** Depois de publicar os itens opcionais de envio. */
const PUBLICADO: Catalogo = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: TRANSFERENCIAS.includes(i) || CATALOGO[i].vigente }])) as Catalogo;
const ev = (item: ItemConsent, acao: "aceito" | "revogado" = "aceito", versao = PUBLICADO[item].versao): EventoAceite => ({ item, acao, versao, em: 1 });
const ITEM: Record<RecursoEnvio, ItemConsent> = { ia_app: "transferencia_ia_app", ia_propria: "transferencia_ia", off: "transferencia_off", mapa: "transferencia_osm", voz: "transferencia_voz" };
const FECHADOS = ["ia_app", "off", "mapa", "voz"] as const;
const um = (recurso: RecursoEnvio) => ({ recurso, operador: OPERADORES_DO_RECURSO[recurso][0] });

test("hoje (textos em rascunho): o que o app envia por conta dele está desligado, mesmo com uma linha de aceite gravada", () => {
  for (const recurso of FECHADOS) {
    assert.equal(CATALOGO[ITEM[recurso]].vigente, false, recurso);
    for (const operador of OPERADORES_DO_RECURSO[recurso]) {
      assert.deepEqual(decidirEnvio({ recurso, operador }, [], CATALOGO), { ok: false, motivo: "desligado", item: ITEM[recurso] });
      assert.equal(decidirEnvio({ recurso, operador }, [{ item: ITEM[recurso], acao: "aceito", versao: CATALOGO[ITEM[recurso]].versao, em: 1 }], CATALOGO).ok, false, `${recurso}: item fora de vigor não vale`);
    }
  }
});

test("IA da própria pessoa (chave ou conector): base própria, segue livre enquanto o item não vigora; em vigor, pede o aceite", () => {
  for (const operador of OPERADORES_DO_RECURSO.ia_propria) assert.equal(decidirEnvio({ recurso: "ia_propria", operador }, [], CATALOGO).ok, true, operador);
  assert.deepEqual(decidirEnvio(um("ia_propria"), [], PUBLICADO), { ok: false, motivo: "sem_aceite", item: "transferencia_ia" });
  assert.equal(decidirEnvio(um("ia_propria"), [ev("transferencia_ia")], PUBLICADO).ok, true);
});

test("em vigor: só com aceite na versão vigente e não revogado; aceitar de novo volta a valer", () => {
  for (const recurso of Object.keys(ITEM) as RecursoEnvio[]) {
    const i = ITEM[recurso], d = um(recurso);
    assert.deepEqual(decidirEnvio(d, [], PUBLICADO), { ok: false, motivo: "sem_aceite", item: i }, recurso);
    assert.equal(decidirEnvio(d, [ev(i, "aceito", "2020-01-01")], PUBLICADO).ok, false, `${recurso}: versão antiga`);
    assert.equal(decidirEnvio(d, [ev(i)], PUBLICADO).ok, true, recurso);
    assert.equal(decidirEnvio(d, [ev(i), ev(i, "revogado")], PUBLICADO).ok, false, `${recurso}: revogado`);
    assert.equal(decidirEnvio(d, [ev(i), ev(i, "revogado"), ev(i)], PUBLICADO).ok, true, recurso);
  }
});

test("o aceite de um item não vale para outro", () => {
  for (const [recurso, i] of Object.entries(ITEM) as [RecursoEnvio, ItemConsent][]) {
    const outros = TRANSFERENCIAS.filter((t) => t !== i).map((t) => ev(t));
    assert.equal(decidirEnvio(um(recurso), outros, PUBLICADO).ok, false, recurso);
  }
});

test("IA (do app ou da pessoa) também exige saúde e transferência de base quando em vigor", () => {
  const comBase: Catalogo = { ...PUBLICADO, saude_dados: { ...PUBLICADO.saude_dados, vigente: true }, transferencia_internacional: { ...PUBLICADO.transferencia_internacional, vigente: true } };
  for (const recurso of ["ia_app", "ia_propria"] as const) {
    const i = ITEM[recurso];
    assert.deepEqual(decidirEnvio(um(recurso), [ev(i)], comBase), { ok: false, motivo: "sem_aceite", item: "saude_dados" });
    assert.equal(decidirEnvio(um(recurso), [ev(i), ev("saude_dados"), ev("transferencia_internacional")], comBase).ok, true);
    assert.equal(decidirEnvio(um(recurso), [ev(i), ev("saude_dados"), ev("transferencia_internacional"), ev("saude_dados", "revogado")], comBase).ok, false);
  }
});

test("operador que o item não nomeia, ou que não é do recurso, nunca recebe", () => {
  assert.equal(decidirEnvio({ recurso: "ia_app", operador: "deepseek" }, [ev("transferencia_ia_app")], PUBLICADO).ok, false);
  assert.equal(decidirEnvio({ recurso: "mapa", operador: "anthropic" }, [ev("transferencia_osm")], PUBLICADO).ok, false);
  const semOpenai: Catalogo = { ...PUBLICADO, transferencia_ia_app: { ...PUBLICADO.transferencia_ia_app, operadores: PUBLICADO.transferencia_ia_app.operadores!.filter((o) => o.nome !== "OpenAI") } };
  assert.equal(decidirEnvio({ recurso: "ia_app", operador: "openai" }, [ev("transferencia_ia_app")], semOpenai).ok, false);
});

test("cada operador de cada recurso está nomeado no item, com país, e o aviso diz o que vai, para quem e onde", () => {
  for (const recurso of RECURSOS_ENVIO) {
    const a = avisoDoEnvio(recurso, CATALOGO);
    assert.equal(a.item, ITEM[recurso]); assert.equal(a.versao, CATALOGO[a.item].versao);
    assert.ok(a.titulo && a.vai, recurso);
    assert.equal(a.quem.length, OPERADORES_DO_RECURSO[recurso].filter((o) => o !== "assistente").length, `${recurso}: todo operador do recurso aparece`);
    for (const q of a.quem) assert.ok(q.nome && q.pais, recurso);
  }
  assert.equal(hostDoOperador("openstreetmap"), "nominatim.openstreetmap.org");
  assert.equal(hostDoOperador("openfoodfacts"), "world.openfoodfacts.org");
  assert.equal(hostDoOperador("navegador"), null);
});
