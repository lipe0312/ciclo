// #559 Pendências do redesign: um .pri por vista na Hoje, sem :hover onde sobrou, Icon antigo em Lucide num ponto só.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dirname, "..");
const ler = (p: string) => readFileSync(join(WEB, p), "utf8");
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");

test("Hoje: só topo.tsx (ramos excludentes) e o começo vazio do index.tsx usam .pri; avisos e cartões não", () => {
  const arqs = readdirSync(join(WEB, "src/screens/hoje")).filter((f) => f.endsWith(".tsx") && !["metrica-folha.tsx", "troca-dia.tsx"].includes(f)); // as folhas são outra vista
  const com = arqs.filter((f) => /v=\{?"pri"/.test(ler(`src/screens/hoje/${f}`))).sort();
  assert.deepEqual(com, ["index.tsx", "topo.tsx"]);
  const topo = ler("src/screens/hoje/topo.tsx");
  assert.match(topo, /const acao = p && !feito \? <Botao v="pri"[^\n]*\n\s*: d\?\.status === "livre" \? <Botao v="pri"[^\n]*\n\s*: <Botao grande cheio href="#treino\/resumo"/, "os dois .pri do topo são ramos do mesmo ternário");
  assert.match(ler("src/screens/hoje/index.tsx"), /if \(hojeVazio\(\)\) return <>\{cab\}<AvisoFalta secundario \/><ComecoVazio/, "o .pri do começo vazio sai antes do Hero");
  // os avisos que a Hoje embrulha viram secundários (sem .pri)
  assert.match(ler("src/screens/hoje/index.tsx"), /<AvisoFalta secundario \/>/);
  assert.match(ler("src/screens/hoje/index.tsx"), /<FaixaCheckup secundario \/>/);
});

test("só toque: sem :hover em treino-atual.css e mapa-corpo.css", () => {
  assert.ok(!/:hover/.test(semComentario(ler("src/screens/perfil/treino-atual.css"))));
  const mapa = semComentario(ler("src/lib/mapa-corpo/mapa-corpo.css"));
  assert.ok(!/:hover/.test(mapa));
  assert.match(mapa, /\.mc-zona:active \.mc-m path,\.mc-zona:focus-visible \.mc-m path\{/);
});

test("Icon: Lucide inline por ALIAS; `proprio` só na barra e na lateral; todo id do sprite antigo tem desenho", () => {
  assert.match(ler("src/lib/ui/index.tsx"), /ALIAS\[id\] \?\? id/);
  assert.match(ler("src/lib/pilula/index.tsx"), /ic-out" proprio \/>.*ic-on" proprio \/>/);
  assert.match(ler("src/lib/lateral/index.tsx"), /<Icon id=\{d\.icon\} proprio \/>/);
  const luc = ler("src/lib/ui/lucide/index.tsx");
  const nomes = new Set([...luc.matchAll(/^ {2}"?([a-z0-9-]+)"?: [<(]/gm)].map((m) => m[1]));
  const alias = Object.fromEntries([...luc.slice(luc.indexOf("export const ALIAS")).matchAll(/([a-z]+): "([a-z0-9-]+)"/g)].map((m) => [m[1], m[2]]));
  const sprite = [...ler("index.html").matchAll(/symbol id="i-([a-z-]+)"/g)].map((m) => m[1]);
  assert.ok(sprite.length >= 40);
  // Ids que ficam no desenho antigo do sprite (revisão visual da #559): lista e motivo de cada um.
  const doSprite = [...(luc.match(/DO_SPRITE[^=]*= new Set\(\[([^\]]*)\]/)?.[1] ?? "").matchAll(/"([a-z-]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(doSprite, ["dumb", "ellip", "more", "run", "stairs"], "dumb: halter diagonal do Lucide ilegível em 20-22 px; run/ellip/stairs: sem equivalente Lucide que se leia (corrida, elíptico, escada); more: três pontos com o raio antigo");
  assert.match(ler("src/lib/ui/index.tsx"), /!DO_SPRITE\.has\(id\)/);
  for (const id of sprite) assert.ok(doSprite.includes(id) || nomes.has(alias[id] ?? id), `sem Lucide para o ícone "${id}"`);
  assert.ok(sprite.every((id) => !doSprite.includes(id) || sprite.includes(id)), "o sprite antigo precisa manter esses ids");
  for (const k of ["send", "check"]) assert.ok(nomes.has(k), k);
});

test("cardio: Corrida e Esteira não dividem o ícone, e todo ícone de modalidade existe (Lucide ou sprite)", () => {
  const src = ler("../../packages/core/src/cardio.ts");
  const icone = (id: string) => src.match(new RegExp(`id: "${id}", nm: "[^"]+", icon: "([a-z-]+)"`))?.[1];
  assert.notEqual(icone("Running_Outdoor"), icone("Running_Treadmill"));
  const luc = ler("src/lib/ui/lucide/index.tsx"), html = ler("index.html");
  for (const m of src.matchAll(/icon: "([a-z-]+)"/g)) {
    const id = m[1];
    assert.ok(luc.includes(`${id}:`) || luc.includes(`"${id}"`) || html.includes(`id="i-${id}"`), id);
  }
});
