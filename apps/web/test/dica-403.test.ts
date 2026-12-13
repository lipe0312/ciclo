// #403 Dica (ícone + texto) e Lucide sem caixinha: estrutura do componente, CSS e telas por leitura do código-fonte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const ler = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

test("Dica: estado vira ícone Lucide + palavra; alerta só quando pedido", () => {
  const t = ler("lib/ui/dica.tsx");
  for (const [estado, icone] of [["feito", "circle-check"], ["atencao", "circle-alert"], ["falta", "circle-dashed"]]) assert.match(t, new RegExp(`${estado}: "${icone}"`));
  assert.match(t, /role=\{alerta \? "alert" : undefined\}/);
  assert.match(t, /<span>\{children\}<\/span>/, "texto sempre presente ao lado do ícone");
});

test("CSS da Dica: grade 16px + 1fr, gap 6, alinhamento à 1ª linha, cores só de --st-*, sem caixa nem :hover", () => {
  const c = ler("lib/ui/dica.css");
  assert.match(c, /grid-template-columns:16px minmax\(0,1fr\)/);
  assert.match(c, /column-gap:6px/);
  assert.match(c, /margin-top:calc\(\(1\.35em - 16px\) \/ 2\)/);
  assert.match(c, /font-size:13px;font-weight:600;line-height:1\.35/);
  assert.doesNotMatch(c, /:hover/);
  const base = c.split("\n").find((l) => l.startsWith(".dica{"))!;
  assert.doesNotMatch(base, /border|background|radius/);
  assert.doesNotMatch(c, /#[0-9a-fA-F]{3,8}\b/, "nada de hex solto");
  assert.match(c, /var\(--st-feito/); assert.match(c, /var\(--st-atencao/); assert.match(c, /var\(--st-falta/);
});

test("Lucide: traço 1,8, pontas redondas, grade 24 e LICENSE (ISC) junto", () => {
  const t = ler("lib/ui/lucide/index.tsx");
  assert.match(t, /stroke-width="1\.8"/); assert.match(t, /viewBox="0 0 24 24"/); assert.match(t, /stroke-linecap="round"/);
  assert.ok(existsSync(new URL("../src/lib/ui/lucide/LICENSE", import.meta.url)));
  assert.match(ler("lib/ui/lucide/LICENSE"), /ISC License/);
});

test("telas: sem pílula de estado (badge ok/warn/bad com texto) nos trechos trocados e marco do caminho sem círculo com fundo", () => {
  for (const f of ["diario/checkin", "diario/checkout", "diario/saude", "diario/recap", "comida/metas", "hoje/comida-claude", "treino/alternativas", "treino/troca"]) {
    const t = ler(`screens/${f}.tsx`);
    assert.match(t, /<Dica /, f);
    assert.doesNotMatch(t, /class="badge (ok|warn|bad)">[a-zç ]*(feito|pendente|respondido|dor|já faz)/, f);
  }
  const css = ler("screens/hoje/hoje.css");
  assert.doesNotMatch(css.split("\n").find((l) => l.startsWith(".hm-ponto{"))!, /background|border-radius|border:/);
});
