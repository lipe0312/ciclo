// #625 Regra única de envio a terceiros: item DAQUELE operador em vigor, aceite na versão, não revogado, base de saúde quando é
// IA ou ditado, aviso com o que vai, para quem, para quê e onde (tudo selado) e trava de publicação. Dados fictícios.
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DADOS_SAUDE_IA } from "../src/dados-ia.ts";
import assert from "node:assert/strict";
import { CATALOGO, CONTROLES_ACEITE, ITENS_CONSENT, SELOS_CONSENT, TEXTOS_LEGAIS, conteudoDoItem, pendenciasDePublicacao, rotuloDaCaixa } from "../src/consentimento.ts";
import type { Catalogo, EventoAceite, ItemConsent, TextoLegal } from "../src/consentimento.ts";
import { OPERADORES_DO_RECURSO, RECURSOS_ENVIO, avisoDoEnvio, decidirEnvio, hostDoOperador, itemDoDestino } from "../src/envio-terceiros.ts";
import type { DestinoEnvio } from "../src/envio-terceiros.ts";

const APP = ["transferencia_app_openai", "transferencia_app_anthropic", "transferencia_app_cloudflare"] as const;
const VOZ = ["transferencia_voz_navegador", "transferencia_voz_cloudflare"] as const;
const TRANSFERENCIAS: ItemConsent[] = ["transferencia_ia", ...APP, ...VOZ, "transferencia_off", "transferencia_osm"];
const BASE: ItemConsent[] = ["saude_dados", "transferencia_internacional"];
const ligar = (itens: readonly ItemConsent[]): Catalogo => Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: CATALOGO[i].vigente || itens.includes(i) }])) as Catalogo;
const PUBLICADO = ligar(TRANSFERENCIAS);
const ev = (item: ItemConsent, acao: "aceito" | "revogado" = "aceito", versao = PUBLICADO[item].versao): EventoAceite => ({ item, acao, versao, em: 1 });
const DESTINOS: DestinoEnvio[] = RECURSOS_ENVIO.flatMap((recurso) => OPERADORES_DO_RECURSO[recurso].map((operador) => ({ recurso, operador })));
const livre = (d: DestinoEnvio) => d.recurso === "ia_propria";

test("cada operador tem o seu item: três na IA do app, dois no ditado; a IA da própria pessoa segue com um só", () => {
  assert.deepEqual(OPERADORES_DO_RECURSO.ia_app.map((operador) => itemDoDestino({ recurso: "ia_app", operador })).sort(), [...APP].sort());
  assert.deepEqual(OPERADORES_DO_RECURSO.voz.map((operador) => itemDoDestino({ recurso: "voz", operador })).sort(), [...VOZ].sort());
  for (const operador of OPERADORES_DO_RECURSO.ia_propria) assert.equal(itemDoDestino({ recurso: "ia_propria", operador }), "transferencia_ia");
  assert.equal(itemDoDestino({ recurso: "mapa", operador: "anthropic" }), null);
  for (const i of [...APP, ...VOZ]) { assert.equal(CATALOGO[i].operadores!.length, 1, `${i}: um operador por item`); assert.ok(CATALOGO[i].revogavel && !CATALOGO[i].vigente && !CATALOGO[i].obrigatorio, i); }
  assert.ok(CONTROLES_ACEITE.includes("na_hora" as never), "o aceite pedido na hora tem controle próprio");
});

test("hoje (textos em rascunho): o que o app envia por conta dele está desligado, mesmo com uma linha de aceite gravada", () => {
  for (const d of DESTINOS.filter((x) => !livre(x))) {
    const item = itemDoDestino(d)!;
    assert.deepEqual(decidirEnvio(d, [], CATALOGO), { ok: false, motivo: "desligado", item });
    assert.equal(decidirEnvio(d, [{ item, acao: "aceito", versao: CATALOGO[item].versao, em: 1 }], CATALOGO).ok, false, `${item}: fora de vigor não vale`);
  }
});

test("IA da própria pessoa (chave ou conector): sem aceite próprio enquanto o item não vigora; em vigor, pede o aceite", () => {
  for (const operador of OPERADORES_DO_RECURSO.ia_propria) assert.equal(decidirEnvio({ recurso: "ia_propria", operador }, [], CATALOGO).ok, true, operador);
  const d = { recurso: "ia_propria", operador: "openai" } as const;
  assert.deepEqual(decidirEnvio(d, [], PUBLICADO), { ok: false, motivo: "sem_aceite", item: "transferencia_ia" });
  assert.equal(decidirEnvio(d, [ev("transferencia_ia")], PUBLICADO).ok, true);
});

test("em vigor: só o aceite do item daquele operador, na versão vigente e não revogado; um não mexe no outro", () => {
  for (const d of DESTINOS) {
    const i = itemDoDestino(d)!;
    assert.deepEqual(decidirEnvio(d, [], PUBLICADO), { ok: false, motivo: "sem_aceite", item: i }, i);
    assert.equal(decidirEnvio(d, TRANSFERENCIAS.filter((t) => t !== i).map((t) => ev(t)), PUBLICADO).ok, false, `${i}: aceite de outro`);
    assert.equal(decidirEnvio(d, [ev(i, "aceito", "2020-01-01")], PUBLICADO).ok, false, `${i}: versão antiga`);
    assert.equal(decidirEnvio(d, [ev(i)], PUBLICADO).ok, true, i);
    assert.equal(decidirEnvio(d, [ev(i), ev(i, "revogado")], PUBLICADO).ok, false, `${i}: revogado`);
    assert.equal(decidirEnvio(d, [ev(i), ev(i, "revogado"), ev(i)], PUBLICADO).ok, true, i);
  }
  const openai = { recurso: "ia_app", operador: "openai" } as const, anthropic = { recurso: "ia_app", operador: "anthropic" } as const;
  const dois = [ev("transferencia_app_openai"), ev("transferencia_app_anthropic"), ev("transferencia_app_openai", "revogado")];
  assert.equal(decidirEnvio(openai, dois, PUBLICADO).ok, false);
  assert.equal(decidirEnvio(anthropic, dois, PUBLICADO).ok, true);
});

test("IA e ditado também exigem saúde e transferência de base quando em vigor", () => {
  const comBase = ligar([...TRANSFERENCIAS, ...BASE]);
  for (const d of DESTINOS.filter((x) => ["ia_app", "ia_propria", "voz"].includes(x.recurso))) {
    const i = itemDoDestino(d)!;
    assert.deepEqual(decidirEnvio(d, [ev(i)], comBase), { ok: false, motivo: "sem_aceite", item: "saude_dados" }, i);
    assert.equal(decidirEnvio(d, [ev(i), ...BASE.map((b) => ev(b))], comBase).ok, true);
    assert.equal(decidirEnvio(d, [ev(i), ...BASE.map((b) => ev(b)), ev("saude_dados", "revogado")], comBase).ok, false);
  }
});

test("operador que o item não nomeia, ou que não é do recurso, nunca recebe", () => {
  assert.equal(decidirEnvio({ recurso: "ia_app", operador: "deepseek" }, TRANSFERENCIAS.map((t) => ev(t)), PUBLICADO).ok, false);
  assert.equal(decidirEnvio({ recurso: "mapa", operador: "anthropic" }, [ev("transferencia_osm")], PUBLICADO).ok, false);
  const semNome: Catalogo = { ...PUBLICADO, transferencia_app_openai: { ...PUBLICADO.transferencia_app_openai, operadores: [] } };
  assert.equal(decidirEnvio({ recurso: "ia_app", operador: "openai" }, [ev("transferencia_app_openai")], semNome).ok, false);
});

test("o aviso diz o que vai (com dados de saúde quando é o caso), para quem, para quê, onde e a frase que será marcada; tudo selado", () => {
  for (const d of DESTINOS) {
    const i = itemDoDestino(d)!, a = avisoDoEnvio(d, CATALOGO);
    assert.equal(a.item, i); assert.equal(a.versao, CATALOGO[i].versao);
    assert.equal(a.frase, rotuloDaCaixa(i, CATALOGO));
    assert.ok(a.titulo && a.vai && a.quem.length, i);
    for (const q of a.quem) assert.ok(q.nome && q.pais && q.para, `${i}: nome, país e para quê`);
    const c = conteudoDoItem(i, CATALOGO);
    for (const s of [a.frase, a.titulo, a.vai]) assert.ok(c.includes(s), `${i}: fora do selo: ${s}`);
    assert.equal(SELOS_CONSENT[`${i}@${a.versao}`]?.length, 64, `${i}: sem selo`);
    if (["ia_app", "ia_propria", "voz"].includes(d.recurso)) assert.match(a.vai, /dados de saúde/, i);
  }
  const ia = avisoDoEnvio({ recurso: "ia_app", operador: "openai" }, CATALOGO);
  assert.match(ia.vai, /objetivo e metas \(como peso e medidas\), histórico de treino e, se você respondeu, o que atrapalha[^]*academias e os aparelhos/);
  assert.match(avisoDoEnvio({ recurso: "mapa", operador: "openstreetmap" }, CATALOGO).vai, /ponto exato/);
  assert.match(avisoDoEnvio({ recurso: "voz", operador: "navegador" }, CATALOGO).quem[0].nome, /Google.*Apple.*Microsoft/);
  assert.equal(hostDoOperador("openstreetmap"), "nominatim.openstreetmap.org");
  assert.equal(hostDoOperador("openfoodfacts"), "world.openfoodfacts.org");
  assert.equal(hostDoOperador("navegador"), null);
});

test("trava de publicação: IA ou ditado sem a base e o texto publicado não entram em vigor; item sem tela de pedido também não", () => {
  assert.deepEqual(pendenciasDePublicacao(CATALOGO), []);
  const publicado: TextoLegal[] = TEXTOS_LEGAIS.map((t) => ({ ...t, publicadoEm: "2026-12-30", resumo: ["ok"] }));
  const soDo = (r: string[], i: string) => r.filter((x) => x.startsWith(`${i}:`)).join(" | ");
  for (const i of ["transferencia_ia", "transferencia_app_openai", ...VOZ] as ItemConsent[]) {
    const sem = soDo(pendenciasDePublicacao(ligar([i]), TEXTOS_LEGAIS), i);
    for (const s of [/saude_dados/, /transferencia_internacional/, /publicad/]) assert.match(sem, s, i);
    assert.equal(soDo(pendenciasDePublicacao(ligar([i, ...BASE]), publicado), i), "", `${i}: com tudo, pode`);
  }
  for (const i of ["transferencia_app_anthropic", "transferencia_app_cloudflare"] as ItemConsent[]) assert.match(soDo(pendenciasDePublicacao(ligar([i, ...BASE]), publicado), i), /sem tela/, i);
  // #572 o leitor de código de barras pede o aceite do Open Food Facts na hora: o item deixa de travar por falta de tela
  assert.doesNotMatch(soDo(pendenciasDePublicacao(ligar(["transferencia_off", ...BASE]), publicado), "transferencia_off"), /sem tela/);
});

test("#625 dados de saúde que vão à IA: uma fonte só, no pedido, nos dois avisos, na Política e no registro", () => {
  for (const d of ["dores e lesões", "peso", "altura", "tipo de corpo", "medidas", "exames", "comida e bebida", "treinos e cargas", "presença", "sono", "energia",
    "estresse", "humor", "água", "álcool", "fumo", "cafeína", "cardio", "gestação", "notas"]) assert.ok(DADOS_SAUDE_IA.includes(d), `falta ${d}`);
  assert.ok(avisoDoEnvio({ recurso: "ia_propria", operador: "assistente" }).vai.includes(DADOS_SAUDE_IA));
  const ler = (f: string) => readFileSync(new URL(`../../../${f}`, import.meta.url), "utf8");
  for (const f of ["apps/web/src/lib/autorizacao/aviso.tsx", "apps/web/src/screens/autorizar/index.tsx"]) assert.match(ler(f), /\{DADOS_SAUDE_IA\}/, f);
  for (const f of ["docs/legal/privacidade.md", "docs/legal/registro-das-operacoes.md"]) assert.ok(ler(f).includes(DADOS_SAUDE_IA), f);
});
