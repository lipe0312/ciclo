// #480 Primeiros passos adaptativos (só o core): o caminho sai das respostas, a rota aceita id e número antigo,
// a tela de resultado devolve o que a pessoa disse e a copy não promete nada.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AVISO_DOR_FORTE_PP, GOAL_IDS, GOAL_INFO, PASSOS_PP, PLACES, TEXTO_PASSOS_PP, caminhoPP, ecoRespostas, faltaParaGerar, goalDefaults, goalPreset,
  idPassoParaMontarTreino, passoAnterior, passoDaRota, passoDeRetomada, passoParaMontarTreino, passoSeguinte, patchDoPasso, perfilVazio, primeiroQueFaltaPP,
  progressoPP, reacaoPP, travaPasso, validateProfilePatch,
} from "../src/index.ts";
import { EQUIPAMENTOS_CASA } from "../src/equipamentos-casa.ts";
import type { CtxPP, PerfilApp } from "../src/index.ts";

const NOVA: CtxPP = { contaNova: true, semDor: false };
const VELHA: CtxPP = { contaNova: false, semDor: false };
const perfil = (o: { goal?: string; places?: ("academia" | "casa")[]; level?: 0 | 1 | 2 | 3 | null; subs?: string[] } = {}): PerfilApp => {
  const p = perfilVazio();
  if (o.goal) Object.assign(p.goal, goalDefaults(o.goal));
  if (o.places) p.places = o.places;
  if (o.level !== undefined) p.level = o.level;
  if (o.subs) p.subPriorities = o.subs as never;
  return p;
};
const tudoRespondido = (p: PerfilApp) => { p.level = 1; p.daysUsual = ["seg", "qua", "sex"]; p.daysTarget = 3; p.minutes = 60; return p; };

test("#653 caminhos: triagem geral antes do aprofundamento; de 9 a 11 telas com abertura e resumo", () => {
  const semMusculos = caminhoPP(perfil({ goal: "retorno", places: ["academia"] }), NOVA);
  assert.deepEqual(semMusculos, ["abertura", "objetivo", "experiencia", "onde", "rotina", "ia", "dores", "corpo", "resumo"]);
  const casaComMusculos = caminhoPP(perfil({ goal: "shape_v", places: ["casa"] }), NOVA);
  assert.deepEqual(casaComMusculos, ["abertura", "objetivo", "experiencia", "onde", "rotina", "ia", "musculos", "casa", "dores", "corpo", "resumo"]);
  assert.deepEqual(caminhoPP(perfil({ goal: "shape_v", places: ["academia", "casa"] }), NOVA), casaComMusculos, "os dois lugares");
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) {
    const c = caminhoPP(perfil({ goal, places }), NOVA);
    assert.ok(c.length >= 9 && c.length <= 11, `${goal} ${places}: ${c.length}`);
    if (places.includes("casa")) for (const antes of ["rotina", "ia"] as const) assert.ok(c.indexOf("casa") > c.indexOf(antes), `casa depois de ${antes}`);
  }
});

test("a abertura é só da conta nova; ia entra para todos; comovoce, comida e iaacesso nunca entram", () => {
  const p = perfil({ goal: "forca", places: ["academia"] });
  assert.equal(caminhoPP(p, NOVA)[0], "abertura");
  assert.ok(!caminhoPP(p, VELHA).includes("abertura"));
  assert.ok(caminhoPP(p, VELHA).includes("ia"));
  for (const id of ["comovoce", "comida", "iaacesso"]) assert.ok(!(caminhoPP(p, NOVA) as string[]).includes(id), id);
});

test("#653 ia nunca trava: Continuar vai para o próximo do caminho, com qualquer resposta ou nenhuma", () => {
  const respostas = [undefined, { usa: [] }, { usa: [], testarGratis: true }, { usa: [{ provedor: "claude", acesso: [] }], principal: "claude" }];
  for (const ia of respostas) {
    const p = tudoRespondido(perfil({ goal: "forca", places: ["academia"] })); p.ia = ia as never;
    assert.equal(travaPasso("ia", p), null);
    assert.equal(passoSeguinte(p, NOVA, "ia"), "musculos");
    const q = tudoRespondido(perfil({ goal: "retorno", places: ["academia"] })); q.ia = ia as never;
    assert.equal(passoSeguinte(q, NOVA, "ia"), "dores");
  }
});

test("#653 rascunho antigo parado em passo que mudou de lugar continua abrindo o mesmo passo", () => {
  const p = perfil({ goal: "shape_v", places: ["academia", "casa"] });
  for (const id of ["musculos", "casa", "rotina", "experiencia", "ia"]) assert.equal(passoDaRota(id, p, NOVA), id, id);
});

test("músculos: entra quando o objetivo tem sugestão ou quando a pessoa já marcou algum; vazio em constância e retorno", () => {
  for (const g of GOAL_IDS) {
    const tem = goalPreset(g).length > 0;
    assert.equal(caminhoPP(perfil({ goal: g, places: ["academia"] }), VELHA).includes("musculos"), tem, g);
  }
  assert.deepEqual([...GOAL_IDS].filter((g) => !goalPreset(g).length).sort(), ["constancia", "retorno"]);
  assert.ok(caminhoPP(perfil({ goal: "constancia", places: ["academia"], subs: ["ombro_lat"] }), VELHA).includes("musculos"), "marcou antes: continua");
  assert.ok(!caminhoPP(perfilVazio(), VELHA).includes("musculos"), "sem objetivo ainda");
});

test("desmarcar Casa tira o passo casa; marcar põe de volta", () => {
  const p = perfil({ goal: "forca", places: ["academia", "casa"] });
  assert.ok(caminhoPP(p, VELHA).includes("casa"));
  p.places = ["academia"];
  assert.ok(!caminhoPP(p, VELHA).includes("casa"));
  assert.ok(caminhoPP(p, VELHA).indexOf("casa") === -1);
});

test("o total não muda depois do passo onde, para nenhuma combinação de respostas posteriores", () => {
  const lugares: ("academia" | "casa")[][] = [["academia"], ["casa"], ["academia", "casa"]];
  const dores: (readonly { region: string }[])[] = [[], [{ region: "ombro_e" }], [{ region: "joelho_d" }, { region: "lombar" }]];
  for (const goal of GOAL_IDS) for (const places of lugares) for (const level of [null, 0, 1, 2, 3] as const) for (const dor of dores) for (const semDor of [false, true]) {
    const base = perfil({ goal, places });
    const antes = progressoPP(base, { contaNova: true, semDor }, "onde").total;
    const p = perfil({ goal, places, level });
    p.daysUsual = level === null ? [] : ["seg", "qua"]; p.minutes = level === null ? null : 45; p.sex = level === 2 ? "f" : null; p.age = level === 1 ? 30 : null;
    p.equipamentos = level === 3 ? ["halteres"] : [];
    const ctx = { contaNova: true, semDor: semDor && !dor.length };
    for (const passo of ["rotina", "experiencia", "dores", "corpo", "resumo"] as const) {
      assert.equal(progressoPP(p, ctx, passo).total, antes, `${goal} ${places} ${level} ${dor.length} ${passo}`);
    }
    assert.equal(caminhoPP(p, ctx).length, antes);
  }
});

test("progresso: n é a posição no caminho, de 1 até total", () => {
  const p = perfil({ goal: "bracos_ombros", places: ["academia"] });
  const c = caminhoPP(p, NOVA);
  c.forEach((id, i) => assert.deepEqual(progressoPP(p, NOVA, id), { n: i + 1, total: c.length }));
});

test("passo seguinte e anterior seguem o caminho; as pontas não têm vizinho", () => {
  const p = perfil({ goal: "constancia", places: ["casa"] });
  const c = caminhoPP(p, NOVA);
  c.forEach((id, i) => {
    assert.equal(passoSeguinte(p, NOVA, id), c[i + 1] ?? null, `seguinte de ${id}`);
    assert.equal(passoAnterior(p, NOVA, id), c[i - 1] ?? null, `anterior de ${id}`);
  });
  assert.equal(passoSeguinte(p, NOVA, "onde"), "rotina");
  assert.equal(passoSeguinte(p, NOVA, "ia"), "casa");
  assert.equal(passoAnterior(p, NOVA, "dores"), "casa");
});

test("voltar a partir de cada passo nunca devolve um passo fora do caminho, nem depois de mudar as respostas", () => {
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) for (const ctx of [NOVA, VELHA]) {
    const p = tudoRespondido(perfil({ goal, places }));
    const c = caminhoPP(p, ctx);
    for (const id of c) {
      const ant = passoAnterior(p, ctx, id), seg = passoSeguinte(p, ctx, id);
      if (ant) assert.ok(c.includes(ant), `${goal} ${id} voltar`);
      if (seg) assert.ok(c.includes(seg), `${goal} ${id} avançar`);
    }
    // estava em casa, desmarcou Casa: voltar das dores não passa por casa
    if (places.includes("casa")) {
      const q = { ...p, places: ["academia"] as ("academia" | "casa")[] };
      assert.equal(passoAnterior(q, ctx, "dores"), goalPreset(goal).length ? "musculos" : "ia");
    }
  }
});

test("passo desconhecido ou fora do caminho leva ao primeiro que falta", () => {
  const p = perfil({ goal: "bracos_ombros", level: 1 });
  assert.equal(primeiroQueFaltaPP(p, NOVA), "onde");
  assert.equal(passoSeguinte(p, NOVA, "lixo"), "onde");
  assert.equal(passoAnterior(p, NOVA, "lixo"), "onde");
  assert.equal(passoSeguinte(p, NOVA, "casa"), "onde", "casa fora do caminho");
  assert.equal(passoAnterior(p, NOVA, "comida"), "onde");
  assert.deepEqual(progressoPP(p, NOVA, "iaacesso"), progressoPP(p, NOVA, "onde"));
  assert.equal(primeiroQueFaltaPP(perfilVazio(), NOVA), "objetivo");
  assert.equal(primeiroQueFaltaPP(tudoRespondido(perfil({ goal: "forca", places: ["academia"] })), NOVA), "resumo");
  assert.equal(passoSeguinte(p, VELHA, "abertura"), "onde", "abertura fora do caminho da conta antiga");
});

test("rota: número antigo e id dão o mesmo passo; lixo leva ao primeiro que falta", () => {
  const p = tudoRespondido(perfil({ goal: "bracos_ombros", places: ["academia", "casa"] }));
  for (const id of caminhoPP(p, VELHA)) {
    if (id === "casa") continue; // não existia na rota antiga
    assert.equal(passoDaRota(String(PASSOS_PP.indexOf(id as never)), p, VELHA), id, `número de ${id}`);
    assert.equal(passoDaRota(id, p, VELHA), id, `id ${id}`);
  }
  assert.equal(passoDaRota("casa", p, VELHA), "casa");
  assert.equal(passoDaRota(3, p, VELHA), "rotina", "número puro também");
  const q = perfil({ goal: "bracos_ombros", level: 1 });
  for (const lixo of ["", "x", "-1", "99", "1.5", "NaN", "__proto__", "objetivo/../x", null, undefined, "12"]) {
    assert.equal(passoDaRota(lixo as never, q, NOVA), "onde", `lixo ${String(lixo)}`);
  }
  assert.equal(passoDaRota("abertura", q, NOVA), "abertura");
  assert.equal(passoDaRota("abertura", q, VELHA), "onde");
  assert.equal(passoDaRota("1", perfil({ goal: "constancia", level: 1 }), NOVA), "onde", "músculos saiu do caminho: cai no primeiro que falta");
});

test("o caminho não deixa ponta solta: todo passo do caminho existe em PASSOS_PP (exceto abertura) e tem texto", () => {
  const p = perfil({ goal: "shape_v", places: ["academia", "casa"] });
  for (const id of caminhoPP(p, NOVA)) {
    if (id !== "abertura") assert.ok((PASSOS_PP as readonly string[]).includes(id), id);
    assert.ok(TEXTO_PASSOS_PP[id].title && TEXTO_PASSOS_PP[id].sub, id);
  }
});

test("PASSOS_PP e patchDoPasso continuam aceitando todos os ids de hoje; casa foi adicionado sem mudar os números antigos", () => {
  const antigos = ["objetivo", "musculos", "experiencia", "rotina", "onde", "dores", "corpo", "comovoce", "comida", "ia", "iaacesso", "resumo"];
  assert.deepEqual(PASSOS_PP.slice(0, antigos.length), antigos);
  assert.ok((PASSOS_PP as readonly string[]).includes("casa"));
  const p = perfilVazio();
  for (const id of PASSOS_PP) assert.doesNotThrow(() => patchDoPasso(id, p), id);
});

test("patchDoPasso casa: só os ids de casa; lista vazia vale (peso do corpo); sem resposta não manda nada", () => {
  assert.deepEqual(patchDoPasso("casa", perfilVazio()), {});
  const p = perfilVazio();
  p.equipamentos = [];
  assert.deepEqual(patchDoPasso("casa", p), { equipamentos: [] });
  p.equipamentos = ["halteres", "esteira", "elastico", "inexistente"];
  const so = patchDoPasso("casa", p).equipamentos as string[];
  assert.deepEqual(so, ["halteres", "elastico"].filter((x) => EQUIPAMENTOS_CASA.includes(x)));
  for (const id of so) assert.ok(EQUIPAMENTOS_CASA.includes(id));
  assert.equal(validateProfilePatch(patchDoPasso("casa", p)).ok, true);
  assert.deepEqual(patchDoPasso("casa", { equipamentos: "x" }), {});
  assert.deepEqual(patchDoPasso("casa", null as never), {});
  assert.deepEqual(patchDoPasso("abertura", p), {});
});

test("idPassoParaMontarTreino devolve id e o número antigo continua igual", () => {
  const f0 = faltaParaGerar(perfilVazio());
  assert.equal(idPassoParaMontarTreino(f0), "objetivo");
  assert.equal(idPassoParaMontarTreino([]), "resumo");
  assert.equal(idPassoParaMontarTreino([{ passo: null, rotulo: "x" }]), "resumo");
  const p = perfil({ goal: "bracos_ombros" });
  assert.equal(idPassoParaMontarTreino(faltaParaGerar(p)), "experiencia");
  assert.equal(passoParaMontarTreino(faltaParaGerar(p)), PASSOS_PP.indexOf("experiencia"));
  assert.equal(passoDaRota(String(passoParaMontarTreino(faltaParaGerar(p))), p, VELHA), "experiencia");
});

test("travaPasso: objetivo, experiência, rotina e onde travam o Continuar com o texto do que falta", () => {
  const v = perfilVazio();
  for (const id of ["objetivo", "experiencia", "rotina", "onde"] as const) {
    const t = travaPasso(id, v);
    assert.ok(t && t.length > 8, id);
  }
  for (const id of ["abertura", "musculos", "casa", "dores", "corpo", "resumo", "comovoce", "comida", "ia", "iaacesso", "lixo"]) assert.equal(travaPasso(id, v), null, id);
  const p = tudoRespondido(perfil({ goal: "forca", places: ["academia"] }));
  for (const id of ["objetivo", "experiencia", "rotina", "onde"]) assert.equal(travaPasso(id, p), null, id);
  const sem = tudoRespondido(perfil({ goal: "forca", places: ["academia"] })); sem.level = null;
  assert.match(travaPasso("experiencia", sem)!, /treina/);
  const soDias = perfil(); soDias.minutes = 45;
  assert.match(travaPasso("rotina", soDias)!, /dia/);
  const soMin = perfil(); soMin.daysUsual = ["seg"];
  assert.match(travaPasso("rotina", soMin)!, /dura/);
  assert.notEqual(travaPasso("rotina", soDias), travaPasso("rotina", soMin));
  // a trava é a mesma regra do "gerar": nada trava aqui que o gerar aceite
  const passos = new Set(faltaParaGerar(v).map((f) => f.passo));
  for (const id of passos) assert.ok(travaPasso(id as string, v), String(id));
});

test("ecoRespostas: no máximo 3 linhas, só texto fixo do core, sem número de meta", () => {
  const dor = [{ region: "ombro_e", intensity: 2 }];
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) for (const dores of [[], dor, [...dor, { region: "joelho_d", intensity: 1 }, { region: "lombar", intensity: 3 }]]) {
    const p = tudoRespondido(perfil({ goal, places })); p.equipamentos = [];
    const eco = ecoRespostas(p, dores);
    assert.ok(eco.length >= 1 && eco.length <= 3, `${goal} ${places} ${dores.length}: ${eco.length}`);
    for (const l of eco) { assert.ok(l.disse && l.faz); assert.doesNotMatch(`${l.disse} ${l.faz}`, /\d+\s*(cm|kg)/i); }
  }
  assert.deepEqual(ecoRespostas(perfilVazio(), []), [], "sem resposta, sem eco");
});

test("ecoRespostas: objetivo, rotina, dor e peso do corpo", () => {
  const p = tudoRespondido(perfil({ goal: "bracos_ombros", places: ["academia"] }));
  const eco = ecoRespostas(p, [{ region: "ombro_e", intensity: 3 }]);
  assert.equal(eco.length, 3);
  assert.equal(eco[0].disse, GOAL_INFO.bracos_ombros.nm);
  assert.match(eco[0].faz, /ombro/i);
  assert.deepEqual(eco[1], { disse: "3 dias, 60 min", faz: "séries espalhadas nesses dias" });
  assert.deepEqual(eco[2], { disse: "Ombro", faz: "registrado no seu Mapa de dores; dor forte pede um profissional" });
  p.daysUsual = ["ter"];
  assert.equal(ecoRespostas(p, [])[1].disse, "1 dia, 60 min");
  const casa = tudoRespondido(perfil({ goal: "constancia", places: ["casa"] })); casa.equipamentos = [];
  const e2 = ecoRespostas(casa, []);
  assert.ok(e2.some((l) => l.faz === "treino com o peso do corpo"));
  casa.equipamentos = ["halteres"];
  assert.ok(!ecoRespostas(casa, []).some((l) => l.faz === "treino com o peso do corpo"));
  const comAcademia = tudoRespondido(perfil({ goal: "constancia", places: ["academia", "casa"] })); comAcademia.equipamentos = [];
  assert.ok(!ecoRespostas(comAcademia, []).some((l) => l.faz === "treino com o peso do corpo"));
  // 4 candidatas: a de peso do corpo é a que cai (a tela de pronto já repete o aviso de treino sem academia)
  const quatro = tudoRespondido(perfil({ goal: "constancia", places: ["casa"] })); quatro.equipamentos = [];
  const e4 = ecoRespostas(quatro, [{ region: "lombar", intensity: 1 }]);
  assert.equal(e4.length, 3);
  assert.ok(e4[2].faz.includes("Mapa de dores"));
  // região desconhecida não vira linha
  assert.ok(!ecoRespostas(tudoRespondido(perfil({ goal: "forca", places: ["academia"] })), [{ region: "xyz" }]).some((l) => l.faz.includes("Mapa de dores")));
});

test("ecoRespostas: chaves do protótipo no objetivo e na região não lançam nem viram linha", () => {
  for (const k of ["constructor", "__proto__", "toString"]) {
    const p = tudoRespondido(perfil({ places: ["academia"] }));
    (p.goal as { id: string }).id = k;
    let eco: ReturnType<typeof ecoRespostas> = [];
    assert.doesNotThrow(() => { eco = ecoRespostas(p, [{ region: k }]); }, k);
    assert.ok(!eco.some((l) => l.faz.includes("Mapa de dores")), `${k}: região`);
    assert.ok(!eco.some((l) => l.disse === k), `${k}: objetivo`);
    assert.equal(eco.length, 1, `${k}: só a rotina`);
  }
});

// ---------- palavras proibidas ----------
const PROIBIDAS = /garant|vai ganhar|cura|trata|personal|prescri|avalia|diagn|corrig|proteg|fortalec|previn|recuper|reabilit/;
const limpa = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const achar = (onde: string, s: string) => assert.doesNotMatch(limpa(s), PROIBIDAS, `${onde}: "${s}"`);

test("copy dos Primeiros passos exportada pelo core: sem palavra que promete resultado ou faz papel de profissional", () => {
  for (const [id, i] of Object.entries(GOAL_INFO)) for (const [k, v] of Object.entries(i)) achar(`GOAL_INFO.${id}.${k}`, String(v));
  for (const [id, t] of Object.entries(TEXTO_PASSOS_PP)) { achar(`TEXTO_PASSOS_PP.${id}.title`, t.title); achar(`TEXTO_PASSOS_PP.${id}.sub`, t.sub); }
  achar("AVISO_DOR_FORTE_PP", AVISO_DOR_FORTE_PP);
  assert.equal(TEXTO_PASSOS_PP.ia.title, "Você já usa alguma inteligência artificial?");
  assert.doesNotMatch(`${TEXTO_PASSOS_PP.ia.title} ${TEXTO_PASSOS_PP.ia.sub}`, /MCP|chave/i);
  assert.equal(TEXTO_PASSOS_PP.ia.sub, "Se você usar a sua IA, o Myko Health não cobra por isso, mas o provedor dela pode cobrar. Sem IA, o app monta o treino.");
  assert.match(AVISO_DOR_FORTE_PP, /profissional/);
  assert.match(AVISO_DOR_FORTE_PP, /O app só organiza o treino com base no que você marcou\./, "#481 LGPD: o app organiza, não adapta nem trata");
  assert.doesNotMatch(AVISO_DOR_FORTE_PP, /adapta/);
  // travas, em todas as variantes
  const vazio = perfilVazio();
  for (const id of ["objetivo", "experiencia", "rotina", "onde"]) achar(`trava ${id}`, travaPasso(id, vazio)!);
  const soDias = perfilVazio(); soDias.minutes = 45; achar("trava rotina dias", travaPasso("rotina", soDias)!);
  const soMin = perfilVazio(); soMin.daysUsual = ["seg"]; achar("trava rotina duração", travaPasso("rotina", soMin)!);
  // eco, em todas as combinações
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) {
    const p = tudoRespondido(perfil({ goal, places })); p.equipamentos = [];
    for (const l of ecoRespostas(p, [{ region: "ombro_e" }, { region: "joelho_d" }])) { achar(`eco ${goal} disse`, l.disse); achar(`eco ${goal} faz`, l.faz); }
  }
  assert.ok(PLACES.length);
});

test("#653 desmarcar o último músculo não tira o passo de baixo da pessoa nem pula casa e dores", () => {
  const p = tudoRespondido(perfil({ goal: "constancia", places: ["casa"], subs: ["ombro_lat"] }));
  const ctx: CtxPP = { contaNova: true, viuMusculos: true };
  const antes = progressoPP(p, ctx, "musculos");
  p.subPriorities = [];
  assert.equal(passoDaRota("musculos", p, ctx), "musculos");
  assert.deepEqual(progressoPP(p, ctx, "musculos"), antes);
  assert.equal(passoSeguinte(p, ctx, "musculos"), "casa");
  assert.equal(passoSeguinte(p, ctx, "casa"), "dores");
  assert.equal(passoAnterior(p, ctx, "casa"), "musculos");
  assert.ok(!caminhoPP(p, NOVA).includes("musculos"), "quem nunca viu o passo segue sem ele");
});

test("#653 casa só depende de onde: desmarcar todos os equipamentos não muda o caminho", () => {
  const p = tudoRespondido(perfil({ goal: "constancia", places: ["casa"] })); p.equipamentos = ["halteres"];
  const c = caminhoPP(p, NOVA);
  p.equipamentos = [];
  assert.deepEqual(caminhoPP(p, NOVA), c);
  assert.equal(passoSeguinte(p, NOVA, "casa"), "dores");
});

test("#653 retomada: volta ao primeiro obrigatório sem resposta anterior ao passo salvo; link direto não muda", () => {
  for (const salvo of ["onde", "rotina"]) {
    const p = tudoRespondido(perfil({ goal: "forca", places: ["academia"] })); p.level = null;
    assert.equal(passoDeRetomada(salvo, p, NOVA), "experiencia", salvo);
    assert.equal(passoDaRota(salvo, p, NOVA), salvo, "link direto");
  }
  const ok = tudoRespondido(perfil({ goal: "forca", places: ["academia"] }));
  for (const id of caminhoPP(ok, NOVA)) assert.equal(passoDeRetomada(id, ok, NOVA), id, id);
  const semExp = perfil({ goal: "forca" });
  assert.equal(passoDeRetomada("experiencia", semExp, NOVA), "experiencia", "o próprio passo salvo não conta como anterior");
  assert.equal(passoDeRetomada("objetivo", perfilVazio(), NOVA), "objetivo");
  assert.equal(passoDeRetomada("abertura", perfilVazio(), NOVA), "abertura");
  assert.equal(passoDeRetomada("iaacesso", semExp, NOVA), "iaacesso", "fora do caminho abre o próprio");
  assert.equal(passoDeRetomada("lixo", semExp, NOVA), "experiencia");
});

// ---------- #653 reação por resposta ----------
const fala = (passo: string, p: PerfilApp) => { const r = reacaoPP(passo, p); return r ? `${r.retomada} ${r.linha ?? ""}`.trim() : null; };

test("reacaoPP: cada passo retoma a resposta anterior", () => {
  const p = perfil({ goal: "forca", places: ["casa"], level: 1 });
  assert.equal(reacaoPP("experiencia", p)!.retomada, `Você escolheu: ${GOAL_INFO.forca.nm}.`);
  assert.equal(fala("onde", p), "Você disse que treina há menos de 1 ano. Mais adiante você conta o que tem em casa.");
  assert.match(fala("onde", perfil({ level: 0 }))!, /vai começar agora/);
  assert.match(fala("onde", perfil({ level: 2 }))!, /1 a 3 anos/);
  assert.match(fala("onde", perfil({ level: 3 }))!, /mais de 3 anos/);
  assert.equal(reacaoPP("onde", perfil({ level: 1, places: ["academia"] }))!.linha, undefined, "só academia: nada a acrescentar");
  assert.match(fala("rotina", p)!, /em casa/);
  assert.match(fala("rotina", perfil({ places: ["academia"] }))!, /na academia/);
  assert.match(fala("rotina", perfil({ places: ["academia", "casa"] }))!, /academia e em casa/);
  p.daysUsual = ["seg", "qui"];
  assert.equal(reacaoPP("rotina", p)!.linha, "Com 2 dias, a sua semana se organiza neles.");
  p.daysUsual = ["seg"];
  assert.equal(reacaoPP("rotina", p)!.linha, "Com 1 dia, a sua semana se organiza nele.");
  assert.match(fala("musculos", p)!, new RegExp(`${GOAL_INFO.forca.nm}.*prioridade`));
});

test("reacaoPP ia: sem resposta, não uso, quero testar e já uso", () => {
  const p = perfil({ places: ["academia"] });
  assert.equal(reacaoPP("ia", p), null);
  p.daysUsual = ["seg", "qua"];
  assert.deepEqual(reacaoPP("ia", p), { retomada: "Você marcou 2 dias de treino." });
  p.ia = { usa: [] };
  assert.deepEqual(reacaoPP("ia", p), { retomada: "Você disse que não usa IA.", linha: "Tudo bem, o app monta o treino do mesmo jeito." });
  p.ia = { usa: [], testarGratis: true };
  assert.deepEqual(reacaoPP("ia", p), { retomada: "Você disse que quer testar uma IA.", linha: "Dá para testar depois em Perfil → Sua IA." });
  p.ia = { usa: [{ provedor: "claude", acesso: [] }] };
  assert.deepEqual(reacaoPP("ia", p), { retomada: "Você disse que já usa IA.", linha: "Você configura depois, em Perfil → Sua IA." });
});

test("reacaoPP casa, dores e corpo", () => {
  const p = perfil({ places: ["casa"] });
  assert.equal(reacaoPP("casa", p)!.retomada, "Você disse que treina em casa. O que você tem aí?");
  assert.match(reacaoPP("casa", p)!.linha!, /peso do corpo/);
  p.equipamentos = ["halteres"];
  assert.match(reacaoPP("casa", p)!.linha!, /o que você marcar/);
  p.places = ["academia", "casa"];
  assert.match(reacaoPP("casa", p)!.retomada, /na academia e em casa/);
  p.places = ["academia"];
  assert.equal(reacaoPP("casa", p), null, "sem Casa marcada");
  assert.match(fala("dores", p)!, /incomoda.*aquecimento/);
  assert.match(fala("corpo", p)!, /só o que quiser.*proteína/);
});

test("reacaoPP: perfil vazio, passos sem reação e lixo não lançam", () => {
  const v = perfilVazio();
  for (const id of ["abertura", "objetivo", "experiencia", "onde", "rotina", "ia", "musculos", "casa", "resumo", "comovoce", "lixo", "__proto__"]) {
    assert.equal(reacaoPP(id, v), null, id);
  }
  assert.ok(reacaoPP("dores", v) && reacaoPP("corpo", v));
  assert.equal(reacaoPP("casa", null as never), null);
  const k = perfil(); (k.goal as { id: string }).id = "constructor"; (k as { level: unknown }).level = "toString";
  for (const id of ["experiencia", "onde", "musculos"]) assert.equal(reacaoPP(id, k), null, id);
});

test("reacaoPP: todas as variantes passam no teste de palavras proibidas", () => {
  const ias = [undefined, { usa: [] }, { usa: [], testarGratis: true }, { usa: [{ provedor: "claude" as const, acesso: [] }] }];
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) for (const level of [0, 1, 2, 3] as const) for (const ia of ias) for (const dias of [[], ["seg"], ["seg", "qua"]]) {
    const p = perfil({ goal, places, level }); p.ia = ia; p.daysUsual = dias as never; p.equipamentos = dias.length ? ["halteres"] : [];
    for (const id of ["abertura", ...PASSOS_PP]) { const t = fala(id, p); if (t) achar(`reacaoPP ${id}`, t); }
  }
});
