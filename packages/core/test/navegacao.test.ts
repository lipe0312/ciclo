import { test } from "node:test";
import assert from "node:assert/strict";
import { TELAS, TELAS_ABA, TELAS_MAIS, caminhoAteHoje, nomeDaTela, voltarDe } from "../src/index.ts";

// Uma amostra de cada forma de rota que o app abre (#tela/parte/parte). Dados fictícios.
const ROTAS: [string, string[]][] = [
  ["hoje", []], ["treino", []], ["treino", ["exercicios"]], ["treino", ["exercicio", "Face_Pull"]], ["treino", ["historico"]], ["treino", ["resumo"]],
  ["treino", ["cardio"]], ["treino", ["ativo", "2"]], ["semana", []], ["semana", ["dia", "2026-11-12"]],
  ["diario", []], ["diario", ["exames"]], ["diario", ["resumo"]], ["diario", ["treinar"]], ["diario", ["checkout", "2026-11-13"]],
  ["comida", []], ["chat", []], ["claude", []], ["corpo", []], ["academias", []], ["academias", ["novo"]],
  ["academias", ["lugar-1"]], ["academias", ["lugar-1", "editar"]], ["academias", ["lugar-1", "aparelho", "supino"]],
  ["evolucao", []], ["evolucao", ["comida"]], ["evolucao", ["musculo"]], ["evolucao", ["musculo", "peito"]],
  ["perfil", []], ["perfil", ["objetivo"]], ["conta", []], ["vida", []], ["mais", []], ["primeiros-passos", []],
  ["primeiros-passos", ["3"]], ["entrar", []], ["tela-que-nao-existe", ["x"]],
];

test("toda rota tem um caminho de volta para a Home", () => {
  for (const [screen, parts] of ROTAS) {
    const c = caminhoAteHoje(screen, parts);
    assert.ok(c.length <= 4, `${screen}/${parts.join("/")} leva ${c.length} passos`);
    const fim = c.length ? c[c.length - 1] : { screen, parts };
    assert.equal(fim.screen, "hoje", `${screen}/${parts.join("/")} não chega na Home`);
    assert.deepEqual(fim.parts, []);
  }
  for (const t of TELAS) assert.equal(caminhoAteHoje(t, []).at(-1)?.screen ?? t, "hoje", t);
});

test("a Home não tem voltar; as outras sempre têm destino com nome", () => {
  assert.equal(voltarDe("hoje", []), null);
  for (const [screen, parts] of ROTAS) {
    if (screen === "hoje") continue;
    const v = voltarDe(screen, parts);
    assert.ok(v && v.nm.length > 0, `${screen} sem voltar`);
  }
});

test("destinos previsíveis: sobe um nível, não volta no histórico", () => {
  assert.deepEqual(voltarDe("semana", ["dia", "2026-11-12"]), { screen: "semana", parts: [], nm: "Semana" });
  // #77 Semana é uma aba do Treino: sem origem conhecida, o voltar leva ao Treino (o app usa history.back quando veio de dentro).
  assert.deepEqual(voltarDe("semana", []), { screen: "treino", parts: [], nm: "Treino" });
  // #424 Evolução é do Treino (o "← Hoje" antigo era engano); o detalhe do músculo volta para a lista
  assert.deepEqual(voltarDe("evolucao", []), { screen: "treino", parts: [], nm: "Treino" });
  assert.deepEqual(voltarDe("evolucao", ["musculo"]), { screen: "treino", parts: [], nm: "Treino" });
  assert.deepEqual(voltarDe("evolucao", ["musculo", "peito"]), { screen: "evolucao", parts: ["musculo"], nm: "Evolução" });
  assert.deepEqual(voltarDe("treino", ["exercicio", "Face_Pull"]), { screen: "treino", parts: ["exercicios"], nm: "Exercícios" });
  assert.deepEqual(voltarDe("treino", ["ativo", "0"]), { screen: "treino", parts: [], nm: "Treino" });
  assert.deepEqual(voltarDe("academias", ["lugar-1", "aparelho", "supino"]), { screen: "academias", parts: ["lugar-1"], nm: "Lugar" });
  assert.deepEqual(voltarDe("academias", ["lugar-1", "editar"]), { screen: "academias", parts: ["lugar-1"], nm: "Lugar" });
  assert.deepEqual(voltarDe("academias", ["novo"]), { screen: "academias", parts: [], nm: "Academias" });
  assert.deepEqual(voltarDe("perfil", ["objetivo"]), { screen: "perfil", parts: [], nm: "Perfil" });
  assert.deepEqual(voltarDe("corpo", []), { screen: "mais", parts: [], nm: "Mais" });
  assert.deepEqual(voltarDe("mais", []), { screen: "hoje", parts: [], nm: "Hoje" });
  assert.deepEqual(voltarDe("primeiros-passos", ["2"]), { screen: "hoje", parts: [], nm: "Hoje" });
});

test("abas e Mais: no máximo 5 abas, e a aba de conversa se chama Chat", () => {
  assert.ok(TELAS_ABA.length <= 5);
  assert.ok((TELAS_ABA as readonly string[]).includes("chat") && !(TELAS_ABA as readonly string[]).includes("claude"));
  for (const t of [...TELAS_ABA, ...TELAS_MAIS]) assert.ok(TELAS.includes(t), t);
});

test("#71 checkup pendente: tudo cai nos Primeiros passos, menos Conta e o menu ⋯", async () => {
  const { telaComCheckupPendente } = await import("../src/index.ts");
  assert.equal(telaComCheckupPendente("hoje", true), "primeiros-passos");
  assert.equal(telaComCheckupPendente("perfil", true), "primeiros-passos");
  assert.equal(telaComCheckupPendente("mais", true), "mais", "o ⋯ abre");
  assert.equal(telaComCheckupPendente("conta", true), "conta");
  assert.equal(telaComCheckupPendente("perfil", false), "perfil");
});

test("#77 nome de cada tela para o rótulo do voltar (apelido claude = Chat; desconhecida = Voltar)", () => {
  assert.equal(nomeDaTela("treino"), "Treino");
  assert.equal(nomeDaTela("hoje"), "Hoje");
  assert.equal(nomeDaTela("semana"), "Semana");
  assert.equal(nomeDaTela("claude"), "Chat");
  assert.equal(nomeDaTela("x-qualquer"), "Voltar");
});

// #523 Direção da troca de tela: voltar é o espelho da ida; abas irmãs são lateral (só esmaece).
test("direcaoDaTroca: ida, volta e lateral", async () => {
  const { direcaoDaTroca } = await import("../src/index.ts");
  assert.equal(direcaoDaTroca("mais", [], "perfil", []), "ida");
  assert.equal(direcaoDaTroca("perfil", [], "mais", []), "volta"); // abrir o Perfil e voltar
  assert.equal(direcaoDaTroca("mais", [], "hoje", []), "volta");
  assert.equal(direcaoDaTroca("hoje", [], "treino", []), "lateral");
  assert.equal(direcaoDaTroca("treino", [], "diario", []), "lateral");
  assert.equal(direcaoDaTroca("treino", [], "treino", ["exercicios"]), "ida");
  assert.equal(direcaoDaTroca("treino", ["exercicios"], "treino", []), "volta");
  assert.equal(direcaoDaTroca("claude", [], "hoje", []), "lateral"); // apelido de chat
  assert.equal(direcaoDaTroca(null, null, "hoje", []), "lateral"); // 1ª tela
  // subrotas: a direção vem da rota inteira
  assert.equal(direcaoDaTroca("conta", [], "conta", ["perfil"]), "ida");
  assert.equal(direcaoDaTroca("conta", ["perfil"], "conta", []), "volta");
  assert.equal(direcaoDaTroca("treino", ["exercicio", "Face_Pull"], "treino", ["exercicios"]), "volta");
  // histórico: voltar pelo navegador é sempre "volta", mesmo para uma tela de mesma profundidade; entrada trocada no lugar é lateral
  assert.equal(direcaoDaTroca("treino", [], "hoje", [], -1), "volta");
  assert.equal(direcaoDaTroca("hoje", [], "mais", [], -2), "volta");
  assert.equal(direcaoDaTroca("treino", [], "treino", ["exercicios"], 0), "lateral");
  assert.equal(direcaoDaTroca("mais", [], "perfil", [], 1), "ida");
});
