// #423 Mapa de dores: figura Esporo e teste de toque preciso (decisao-componentes.md §4.1 passo 3), contraste dos pares novos
// nos 5 temas (#396) e a tela por leitura do código-fonte (aviso literal, sem :hover, esc por JSX, nada de dor em log).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PAIN_REGIONS, TEMAS, MINIMOS_CONTRASTE, medirContraste, sobre, tomVidro, VIDRO_ALFA } from "@ciclo/core";
import { FORMAS, anel, escolherAlvo, vistaDe, SELETOR_MAX } from "../src/lib/mapa-corpo/esporo-geo.ts";

const ler = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const R = 12 / 2.04; // anel de 12 px no corpo ampliado (470 px para 230 unidades)

test("Esporo: 26 porções × 2 lados e as 16 articulações, todas com id do core, cada uma na sua vista", () => {
  const ids = new Set([...FORMAS.frente, ...FORMAS.costas].map((f) => f.id));
  const porcoes = PAIN_REGIONS.filter((r) => r.tipo === "porcao").map((r) => r.id);
  const juntas = PAIN_REGIONS.filter((r) => r.tipo === "articulacao").map((r) => r.id);
  assert.equal(porcoes.length, 52);
  assert.equal(juntas.length, 16);
  for (const id of [...porcoes, ...juntas]) assert.ok(ids.has(id), `falta no desenho: ${id}`);
  for (const f of FORMAS.frente) assert.ok(PAIN_REGIONS.find((r) => r.id === f.id)!.vistas.includes("frente"), f.id);
  for (const f of FORMAS.costas) assert.ok(PAIN_REGIONS.find((r) => r.id === f.id)!.vistas.includes("costas"), f.id);
  assert.equal(vistaDe("panturrilha-d"), "costas");
  assert.equal(vistaDe("ombro_d"), "frente");
});

test("Na frente, a metade esquerda da imagem é o lado direito da pessoa; nas costas, o esquerdo", () => {
  const cx = (v: "frente" | "costas", id: string) => { const f = FORMAS[v].find((x) => x.id === id)!; return f.tipo === "junta" ? f.c[0] : f.poly.reduce((a, p) => a + p[0], 0) / f.poly.length; };
  assert.ok(cx("frente", "ombro_d") < 60 && cx("frente", "ombro_e") > 60);
  assert.ok(cx("frente", "biceps-d") < 60 && cx("frente", "biceps-e") > 60);
  assert.ok(cx("costas", "escapula_e") < 60 && cx("costas", "escapula_d") > 60);
  assert.ok(cx("costas", "panturrilha-e") < 60 && cx("costas", "panturrilha-d") > 60);
});

test("escolherAlvo: centro numa porção só → ela", () => {
  assert.deepEqual(escolherAlvo(anel(50.4, 50.2, R), FORMAS.frente), { tipo: "um", id: "peito-superior-d" });
  assert.deepEqual(escolherAlvo(anel(50.6, 112, R), FORMAS.costas), { tipo: "um", id: "gluteo-e" });
});

test("escolherAlvo: centro no círculo de dentro da articulação → a articulação (mesmo em cima do músculo)", () => {
  assert.deepEqual(escolherAlvo(anel(37, 47, R), FORMAS.frente), { tipo: "um", id: "ombro_d" });
  assert.deepEqual(escolherAlvo(anel(72, 54, R), FORMAS.costas), { tipo: "um", id: "escapula_d" });
});

test("escolherAlvo: centro entre duas coisas (músculo e halo da articulação) → seletor com as duas, um toque a mais", () => {
  const r = escolherAlvo(anel(38, 54, R), FORMAS.frente);
  assert.equal(r.tipo, "seletor");
  if (r.tipo !== "seletor") return;
  assert.ok(r.ids.includes("ombro_d") && r.ids.includes("deltoide-anterior-d"), r.ids.join());
  assert.ok(r.ids.length <= SELETOR_MAX);
});

test("escolherAlvo: fora de tudo com duas vizinhas no anel → seletor; com uma → ela; com nenhuma → nada", () => {
  const dois = escolherAlvo(anel(60, 88, R), FORMAS.frente);
  assert.deepEqual(dois.tipo === "seletor" && [...dois.ids].sort(), ["abdomen-d", "abdomen-e"]);
  assert.deepEqual(escolherAlvo(anel(44.5, 185, 3), FORMAS.frente), { tipo: "um", id: "canela-d" });
  assert.deepEqual(escolherAlvo(anel(5, 5, R), FORMAS.frente), { tipo: "nada" });
  assert.deepEqual(escolherAlvo([], FORMAS.frente), { tipo: "nada" });
});

test("Toque ambíguo nunca pede mais de um toque a mais: em toda a figura, o seletor tem 2 a 4 opções e cada uma marca direto", () => {
  for (const v of ["frente", "costas"] as const) {
    const ids = new Set(FORMAS[v].map((f) => f.id));
    for (let x = 0; x <= 120; x += 1.5) for (let y = 0; y <= 230; y += 1.5) {
      const r = escolherAlvo(anel(x, y, R), FORMAS[v]);
      if (r.tipo === "um") assert.ok(ids.has(r.id));
      if (r.tipo === "seletor") {
        assert.ok(r.ids.length >= 2 && r.ids.length <= SELETOR_MAX, `${v} ${x},${y}: ${r.ids.length}`);
        assert.equal(new Set(r.ids).size, r.ids.length);
        for (const id of r.ids) assert.ok(ids.has(id));
      }
    }
  }
});

// Os pares novos desta tela (#396): as cores da figura vêm de color-mix dos tokens do tema no esporo.css; o teste lê o CSS.
test("Contraste nos 5 temas × claro e escuro: dor forte e média ≥ 3:1 (peça), leve ≥ 2:1 (degrau com legenda), porção ≥ 1,4:1", () => {
  const css = ler("lib/mapa-corpo/esporo.css");
  const pct = (nome: string) => { const m = css.match(new RegExp(`--${nome}:color-mix\\(in srgb,var\\(--(\\w+)\\) (\\d+)%,var\\(--(\\w+)\\)\\)`)); assert.ok(m, nome); return { de: m[1], p: Number(m[2]) / 100, em: m[3] }; };
  const base = pct("esp-base"), leve = pct("esp-d1");
  assert.match(css, /--esp-d2:var\(--warn\)/);
  assert.match(css, /--esp-d3:var\(--bad\)/);
  const cor = (v: Record<string, string>, k: string) => ({ sub: v.sub, warn: v.warn, sup: v.sup } as Record<string, string>)[k];
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const v = t[modo], vidro = sobre(tomVidro(v, modo), VIDRO_ALFA[modo], v.bg);
    const cBase = sobre(cor(v, base.de), base.p, cor(v, base.em)), cLeve = sobre(cor(v, leve.de), leve.p, cor(v, leve.em));
    const pares: [string, string, string, number][] = [
      ["dor forte sobre o cartão", v.bad, v.sup, MINIMOS_CONTRASTE.peca],
      ["dor forte sobre o cartão 2", v.bad, v.sup2, MINIMOS_CONTRASTE.peca],
      ["dor forte sobre a folha de vidro", v.bad, vidro, MINIMOS_CONTRASTE.peca],
      ["dor média sobre o cartão", v.warn, v.sup, MINIMOS_CONTRASTE.peca],
      ["dor média sobre o cartão 2", v.warn, v.sup2, MINIMOS_CONTRASTE.peca],
      ["dor média sobre a folha de vidro", v.warn, vidro, MINIMOS_CONTRASTE.peca],
      ["dor leve sobre o cartão", cLeve, v.sup, MINIMOS_CONTRASTE.degrau],
      ["ponto leve no botão de nível (--sup-2)", cLeve, v.sup2, MINIMOS_CONTRASTE.degrau],
      ["ponto leve na linha da dor (txt 5% sobre o cartão)", cLeve, sobre(v.txt, 0.05, v.sup), MINIMOS_CONTRASTE.degrau],
      ["dor leve sobre a folha de vidro", cLeve, vidro, MINIMOS_CONTRASTE.degrau],
      ["porção sobre o cartão 2", cBase, v.sup2, MINIMOS_CONTRASTE.neutra],
      ["porção sobre a folha de vidro", cBase, vidro, MINIMOS_CONTRASTE.neutra],
      ["contorno da articulação (--sub) sobre a folha de vidro", v.sub, vidro, MINIMOS_CONTRASTE.peca],
      ["contorno da escolhida (--txt) sobre a porção", v.txt, cBase, MINIMOS_CONTRASTE.peca],
      ["nome e botões da lista (--txt) sobre a folha de vidro", v.txt, vidro, MINIMOS_CONTRASTE.texto],
    ];
    for (const [nome, a, b, min] of pares) {
      const r = medirContraste(a, b);
      assert.ok(r >= min, `${t.nome} ${modo}: ${nome} ${r.toFixed(2)} < ${min}`);
    }
  }
});

test("Tela: aviso literal no painel, botões e legenda escritos, sem :hover, sem innerHTML, nada de dor em log", () => {
  const tela = ler("screens/corpo/index.tsx") + ler("screens/corpo/marcar.tsx");
  const css = ler("screens/corpo/corpo.css") + ler("lib/mapa-corpo/esporo.css");
  assert.ok(tela.includes("Isto não é diagnóstico. Dor forte, que piora, que acorda você ou vem com formigamento: procure um médico ou fisioterapeuta."));
  for (const t of ["Marcadas agora", "Ver detalhes", "Ajustar o treino com o Chat", "Salvar e ajustar o treino", "Onde dói?", "Qual destes?", "Esq.", "Dir.", "Marcar", "Melhorou", "Passou", "comDesfazer(", "Passaram"]) assert.ok(tela.includes(t), t);
  assert.ok(!/:hover/.test(css), "sem :hover (só toque)");
  assert.ok(!/dangerouslySetInnerHTML|innerHTML/.test(tela));
  assert.ok(!/console\.|logDev\(/.test(tela), "nada de dor em log");
  const inicio = ler("screens/corpo/index.tsx");
  assert.match(inicio, /n > 0[\s\S]*<Dica estado="atencao"[^>]*>\{AVISO\}/, "aviso de profissional no resumo quando há dor");
  assert.match(ler("screens/corpo/marcar.tsx"), /fechar=\{\["Desmarcar"[^\n]*\n\s*\{\/\*[^*]*\*\/\}\s*<Dica estado="atencao"[^>]*>\{AVISO\}/, "aviso no painel, acima dos campos");
  assert.ok(!/texto:\s*textoChat|href\("chat"/.test(inicio), "a dor não vai para a URL do Chat");
  assert.match(inicio, /S\.ui\.inboxDraft = textoChat\(\)/);
  assert.ok(!/\.catch\(\(\) => \{\}\)/.test(tela), "nada de falha silenciosa");
  assert.match(css, /prefers-reduced-motion/);
  assert.match(tela, /buscarDor\(/);
  assert.match(tela, /grande: true/);
});
