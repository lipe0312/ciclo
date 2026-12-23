// #480 Primeiros passos adaptativos (só o core): o caminho sai das respostas, a rota aceita id e número antigo,
// a tela de resultado devolve o que a pessoa disse e a copy não promete nada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ETAPAS_PROFUNDAS } from "../src/treino-profundo.ts";
import {
  ACOMPANHAR, AVISO_DOR_FORTE_PP, BARREIRAS, GOAL_IDS, GOAL_INFO, PASSOS_PP, PLACES, TEXTO_PASSOS_PP, caminhoPP, ecoRespostas, faltaParaGerar, goalDefaults, goalPreset,
  idPassoParaMontarTreino, passoAnterior, passoDaRota, passoDeRetomada, passoParaMontarTreino, passoSeguinte, patchDoPasso, perfilVazio, primeiroQueFaltaPP,
  progressoPP, reacaoPP, retomadaPP, direcaoPP, cenasPP, soPesoDoCorpo, iaNoResumoPP, AVISO_PESO_DO_CORPO_PP, LINK_PESO_DO_CORPO_PP, travaPasso, validateProfilePatch, etapasDaSemanaPP, TITULOS_CONTA_NOVA_PP,
} from "../src/index.ts";
import { EQUIPAMENTOS_CASA } from "../src/equipamentos-casa.ts";
import type { CtxPP, MuscleId, PerfilApp } from "../src/index.ts";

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

test("#653 caminhos: triagem geral antes do aprofundamento; 11 ou 12 telas em conta nova; casa fora", () => {
  const sem = caminhoPP(perfil({ goal: "retorno", places: ["academia"] }), NOVA);
  assert.deepEqual(sem, ["abertura", "objetivo", "barreira", "experiencia", "onde", "rotina", "acompanhar", "ia", "dores", "corpo", "resumo"]);
  const com = caminhoPP(perfil({ goal: "shape_v", places: ["casa"] }), NOVA);
  assert.deepEqual(com, ["abertura", "objetivo", "barreira", "experiencia", "onde", "rotina", "acompanhar", "ia", "musculos", "dores", "corpo", "resumo"]);
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) {
    const c = caminhoPP(perfil({ goal, places }), NOVA);
    assert.ok(c.length >= 11 && c.length <= 12, `${goal} ${places}: ${c.length}`);
    assert.ok(!c.includes("casa") && c.includes("dores"), `${goal} ${places}`);
  }
});

test("a abertura é só da conta nova; ia entra para todos; casa, comovoce, comida e iaacesso nunca entram, mas abrem no link", () => {
  const p = perfil({ goal: "forca", places: ["academia", "casa"] });
  assert.equal(caminhoPP(p, NOVA)[0], "abertura");
  assert.ok(!caminhoPP(p, VELHA).includes("abertura"));
  assert.ok(caminhoPP(p, VELHA).includes("ia"));
  for (const id of ["casa", "comovoce", "comida", "iaacesso"]) {
    assert.ok(!(caminhoPP(p, NOVA) as string[]).includes(id), id);
    assert.equal(passoDaRota(id, p, NOVA), id, id);
  }
});

test("#653 ia nunca trava: Continuar vai para o próximo do caminho, com qualquer resposta ou nenhuma", () => {
  const respostas = [undefined, { usa: [] }, { usa: [], testarGratis: true }, { usa: [{ provedor: "claude", acesso: [] }], principal: "claude" }];
  for (const ia of respostas) {
    const p = tudoRespondido(perfil({ goal: "forca", places: ["academia"] })); p.ia = ia as never;
    for (const id of ["ia", "barreira", "acompanhar"]) assert.equal(travaPasso(id, p), null, id);
    assert.equal(passoSeguinte(p, NOVA, "acompanhar"), "ia");
    assert.equal(passoSeguinte(p, NOVA, "ia"), "musculos");
  }
});

test("#653 rascunho salvo em passo que mudou ou saiu abre no lugar certo, sem pular dores", () => {
  const p = tudoRespondido(perfil({ goal: "shape_v", places: ["academia", "casa"] }));
  for (const id of ["musculos", "rotina", "experiencia", "ia"]) assert.equal(passoDeRetomada(id, p, NOVA), id, id);
  assert.equal(passoDeRetomada("casa", p, NOVA), "dores", "a pergunta de casa saiu: segue do que vinha depois dela");
  assert.equal(passoDaRota("casa", p, NOVA), "casa", "o link continua abrindo a tela");
  p.level = null;
  assert.equal(passoDeRetomada("casa", p, NOVA), "experiencia");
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
  assert.equal(passoSeguinte(p, NOVA, "objetivo"), "barreira");
  assert.equal(passoAnterior(p, NOVA, "dores"), "ia");
  assert.equal(passoSeguinte(p, NOVA, "rotina"), "acompanhar");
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
    assert.equal(passoAnterior(p, ctx, "dores"), goalPreset(goal).length ? "musculos" : "ia");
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
    assert.equal(passoDaRota(String(PASSOS_PP.indexOf(id as never)), p, VELHA), id, `número de ${id}`);
    assert.equal(passoDaRota(id, p, VELHA), id, `id ${id}`);
  }
  assert.equal(passoDaRota("casa", p, VELHA), "casa");
  assert.equal(passoDaRota(PASSOS_PP.indexOf("casa"), p, VELHA), "casa");
  assert.equal(passoDaRota(3, p, VELHA), "rotina", "número puro também");
  const q = perfil({ goal: "bracos_ombros", level: 1 });
  for (const lixo of ["", "x", "-1", "99", "1.5", "NaN", "__proto__", "objetivo/../x", null, undefined, "15"]) {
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
  const antigos = ["objetivo", "musculos", "experiencia", "rotina", "onde", "dores", "corpo", "comovoce", "comida", "ia", "iaacesso", "resumo", "casa"];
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
  for (const id of ["abertura", "barreira", "acompanhar", "musculos", "casa", "dores", "corpo", "resumo", "comovoce", "comida", "ia", "iaacesso", "lixo"]) assert.equal(travaPasso(id, v), null, id);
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

test("ecoRespostas: no máximo 4 linhas, só texto fixo do core, sem número de meta, e a dor nunca cai", () => {
  const dor = [{ region: "ombro_e", intensity: 2 }];
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) for (const dores of [[], dor]) for (const barreira of [undefined, "tempo", "nada"]) for (const acompanhar of [undefined, [], ["comida", "medidas"]]) {
    const p = tudoRespondido(perfil({ goal, places })); Object.assign(p, { barreira, acompanhar });
    const eco = ecoRespostas(p, dores);
    assert.ok(eco.length >= 1 && eco.length <= 4, `${goal} ${places}: ${eco.length}`);
    for (const l of eco) { assert.ok(l.disse && l.faz && l.passo); assert.doesNotMatch(`${l.disse} ${l.faz}`, /\d+\s*(cm|kg)/i); }
    assert.equal(eco.some((l) => l.passo === "dores"), dores.length > 0);
    assert.equal(eco.some((l) => l.passo === "barreira"), !!barreira);
    assert.equal(eco.some((l) => l.passo === "acompanhar"), !!acompanhar);
    assert.ok(!eco.some((l) => l.passo === "casa"));
  }
  assert.deepEqual(ecoRespostas(perfilVazio(), []), [], "sem resposta, sem eco");
});

test("ecoRespostas: objetivo, barreira, o que cuidar, rotina, dor e peso do corpo", () => {
  const p = tudoRespondido(perfil({ goal: "bracos_ombros", places: ["academia"] }));
  const eco = ecoRespostas(p, [{ region: "ombro_e", intensity: 3 }]);
  assert.equal(eco.length, 3);
  assert.equal(eco[0].disse, GOAL_INFO.bracos_ombros.nm);
  assert.match(eco[0].faz, /ombro/i);
  assert.deepEqual(eco[1], { passo: "rotina", disse: "3 dias, 60 min", faz: "séries espalhadas nesses dias" });
  assert.deepEqual(eco[2], { passo: "dores", disse: "Ombro", faz: "registrado no seu Mapa de dores; dor forte pede um profissional" });
  p.daysUsual = ["ter"];
  assert.equal(ecoRespostas(p, [])[1].disse, "1 dia, 60 min");
  p.barreira = "constancia"; p.acompanhar = ["sono", "medidas"];
  const com = ecoRespostas(p, []);
  assert.deepEqual(com.map((l) => l.passo), ["objetivo", "barreira", "acompanhar", "rotina"]);
  assert.equal(com[1].disse, "Manter a constância");
  assert.deepEqual(com[2], { passo: "acompanhar", disse: "Sono e medidas do corpo", faz: "registro no Diário e em Corpo" });
  p.acompanhar = [];
  assert.equal(ecoRespostas(p, [])[2].disse, "Só o treino por enquanto");
  const casa = tudoRespondido(perfil({ goal: "constancia", places: ["casa"] }));
  assert.deepEqual(ecoRespostas(casa, [])[1], { passo: "onde", disse: "3 dias, 60 min, em casa", faz: "treino com o peso do corpo, espalhado nesses dias" });
  casa.equipamentos = ["halteres"];
  assert.ok(!ecoRespostas(casa, []).some((l) => l.faz.includes("peso do corpo")));
  const dois = tudoRespondido(perfil({ goal: "constancia", places: ["academia", "casa"] }));
  assert.ok(!ecoRespostas(dois, []).some((l) => l.faz.includes("peso do corpo")));
  // 5 candidatas: cai o objetivo; o peso do corpo (ninguém perguntou o que há em casa) e a dor ficam
  const cheia = tudoRespondido(perfil({ goal: "constancia", places: ["casa"] })); cheia.barreira = "tempo"; cheia.acompanhar = ["comida"];
  assert.deepEqual(ecoRespostas(cheia, [{ region: "lombar", intensity: 1 }]).map((l) => l.passo), ["barreira", "acompanhar", "onde", "dores"]);
  // região desconhecida não vira linha
  assert.ok(!ecoRespostas(tudoRespondido(perfil({ goal: "forca", places: ["academia"] })), [{ region: "xyz" }]).some((l) => l.passo === "dores"));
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
// a única exceção: a frase que diz que o app NÃO faz o papel de profissional (revisão LGPD/CDC)
const NEGACAO = "Não é avaliação nem tratamento; se a dor persistir, procure um profissional de saúde.";
const achar = (onde: string, s: string) => assert.doesNotMatch(limpa(s.replace(NEGACAO, "")), PROIBIDAS, `${onde}: "${s}"`);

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

test("#653 desmarcar o último músculo não tira o passo de baixo da pessoa nem pula dores", () => {
  const p = tudoRespondido(perfil({ goal: "constancia", places: ["casa"], subs: ["ombro_lat"] }));
  const ctx: CtxPP = { contaNova: true, viuMusculos: true };
  const antes = progressoPP(p, ctx, "musculos");
  p.subPriorities = [];
  assert.equal(passoDaRota("musculos", p, ctx), "musculos");
  assert.deepEqual(progressoPP(p, ctx, "musculos"), antes);
  assert.equal(passoSeguinte(p, ctx, "musculos"), "dores");
  assert.equal(passoAnterior(p, ctx, "dores"), "musculos");
  assert.ok(!caminhoPP(p, NOVA).includes("musculos"), "quem nunca viu o passo segue sem ele");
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

// ---------- #653/#655 retomada (abre a pergunta) e reação (responde ao toque) ----------
const fala = (passo: string, p: PerfilApp, m?: Parameters<typeof reacaoPP>[2]) => { const r = reacaoPP(passo, p, m); return r ? [r.acolhe, r.linha, r.apoio].filter(Boolean).join(" ") : null; };

test("retomadaPP: a pergunta seguinte abre retomando o que já foi respondido", () => {
  const p = perfil({ goal: "forca", places: ["casa"], level: 1 });
  assert.equal(retomadaPP("experiencia", p), `Você escolheu: ${GOAL_INFO.forca.nm}.`);
  assert.equal(retomadaPP("onde", p), "Você disse que treina há menos de 1 ano.");
  assert.match(retomadaPP("onde", perfil({ level: 0 }))!, /vai começar agora/);
  assert.match(retomadaPP("onde", perfil({ level: 2 }))!, /1 a 3 anos/);
  assert.match(retomadaPP("onde", perfil({ level: 3 }))!, /mais de 3 anos/);
  assert.equal(retomadaPP("rotina", p), "Você disse que treina em casa.");
  assert.match(retomadaPP("rotina", perfil({ places: ["academia"] }))!, /na academia/);
  assert.match(retomadaPP("rotina", perfil({ places: ["academia", "casa"] }))!, /academia e em casa/);
  p.daysUsual = ["seg", "qui"];
  assert.equal(retomadaPP("acompanhar", p), "Você marcou 2 dias de treino.");
  assert.equal(retomadaPP("ia", p), null, "sem o que cuidar nem duração, não inventa");
  p.minutes = 45; assert.equal(retomadaPP("ia", p), "Você reservou 45 min por treino.");
  p.acompanhar = []; assert.equal(retomadaPP("ia", p), "Você reservou 45 min por treino.");
  p.acompanhar = ["comida", "sono"]; assert.equal(retomadaPP("ia", p), "Além do treino, você marcou comida e sono.");
  assert.equal(retomadaPP("musculos", p), `Voltando ao seu objetivo: ${GOAL_INFO.forca.nm}.`);
  assert.match(retomadaPP("dores", p)!, /incomoda/);
  assert.match(retomadaPP("corpo", p)!, /só o que quiser/);
  assert.ok(retomadaPP("resumo", p));
  // a retomada não muda com a resposta que a pessoa dá na própria pergunta
  const antes = retomadaPP("rotina", p); p.daysUsual = ["seg"]; p.minutes = 45; assert.equal(retomadaPP("rotina", p), antes);
  const v = perfilVazio();
  for (const id of ["abertura", "objetivo", "barreira", "experiencia", "onde", "rotina", "acompanhar", "ia", "musculos", "casa", "comovoce", "lixo", "__proto__"]) assert.equal(retomadaPP(id, v), null, id);
  const k = perfil(); (k.goal as { id: string }).id = "constructor"; (k as { level: unknown }).level = "toString";
  for (const id of ["experiencia", "onde", "musculos"]) assert.equal(retomadaPP(id, k), null, id);
});

test("reacaoPP: toda pergunta respondida é acolhida na hora; sem resposta, silêncio", () => {
  const v = perfilVazio();
  for (const id of ["abertura", "objetivo", "barreira", "experiencia", "onde", "rotina", "acompanhar", "ia", "musculos", "dores", "corpo", "casa", "resumo", "comovoce", "lixo", "__proto__"]) assert.equal(reacaoPP(id, v), null, id);
  assert.equal(reacaoPP("casa", null as never), null);
  const k = perfil(); (k.goal as { id: string }).id = "constructor"; (k as { barreira: unknown }).barreira = "constructor"; (k as { level: unknown }).level = "toString";
  for (const id of ["objetivo", "barreira", "experiencia"]) assert.equal(reacaoPP(id, k), null, id);
  const p = perfil({ goal: "forca", places: ["academia"], level: 2, subs: ["ombro_lat"] }); p.daysUsual = ["seg"]; p.barreira = "tempo"; p.ia = { usa: [] }; p.acompanhar = [];
  for (const id of ["objetivo", "barreira", "experiencia", "onde", "rotina", "acompanhar", "ia", "musculos"]) assert.ok(reacaoPP(id, p)?.acolhe, id);
  assert.equal(reacaoPP("objetivo", p)!.linha, `O que muda: ${GOAL_INFO.forca.muda}`);
});

test("reacaoPP experiencia: a dica segue a conta de séries do planejador (menos para quem começa, mais com o tempo)", () => {
  assert.match(fala("experiencia", perfil({ level: 0 }))!, /menos séries/);
  assert.match(fala("experiencia", perfil({ level: 1 }))!, /séries/);
  assert.match(fala("experiencia", perfil({ level: 2 }))!, /um pouco mais de séries/);
  assert.match(fala("experiencia", perfil({ level: 3 }))!, /mais séries/);
});

test("reacaoPP onde: academia, casa e os dois; quem só tem casa ouve que dá para treinar com o peso do corpo", () => {
  assert.match(fala("onde", perfil({ places: ["academia"] }))!, /Academia.*Academias/s);
  assert.match(fala("onde", perfil({ places: ["casa"] }))!, /peso do corpo/);
  assert.match(fala("onde", perfil({ places: ["academia", "casa"] }))!, /dois/);
});

test("reacaoPP rotina e músculos: respondem ao que foi marcado", () => {
  const p = perfil({ goal: "forca", places: ["casa"] });
  assert.equal(reacaoPP("rotina", p), null);
  p.daysUsual = ["seg", "qui"];
  assert.equal(reacaoPP("rotina", p)!.linha, "Com 2 dias, a sua semana se organiza neles.");
  p.daysUsual = ["seg"];
  assert.equal(reacaoPP("rotina", p)!.linha, "Com 1 dia, a sua semana se organiza nele.");
  p.barreira = "tempo"; assert.equal(reacaoPP("rotina", p)!.apoio, undefined, "quem falou de tempo já ouviu na barreira");
  assert.equal(reacaoPP("musculos", p), null);
  p.subPriorities = ["ombro_lat"];
  assert.match(fala("musculos", p)!, /prioridade/);
  p.subPriorities = goalPreset("forca");
  assert.equal(reacaoPP("musculos", p)!.acolhe, "Foco em 3 grupos, na sua ordem.", "a linha curta cabe em uma linha com qualquer quantidade");
});

test("reacaoPP ia: sem resposta não há reação; apoio só para quem usa", () => {
  const p = perfil({ places: ["academia"] });
  assert.equal(reacaoPP("ia", p), null);
  p.ia = { usa: [] };
  assert.deepEqual(reacaoPP("ia", p), { acolhe: "Você disse que não usa IA.", linha: "Tudo bem, o app monta o treino do mesmo jeito." });
  p.ia = { usa: [], testarGratis: true };
  assert.deepEqual(reacaoPP("ia", p), { acolhe: "Você disse que quer testar uma IA.", linha: "Dá para testar depois em Perfil → Sua IA." });
  p.ia = { usa: [{ provedor: "claude", acesso: [] }] };
  assert.deepEqual(reacaoPP("ia", p), { acolhe: "Você disse que já usa IA.", linha: "Você configura depois, em Perfil → Sua IA.",
    apoio: "Depois de conectada, ela pode, com a sua permissão, montar e ajustar o treino e conversar sobre a sua semana. Antes de conectar, o app mostra o que será enviado a ela." });
});

test("#653 reacaoPP barreira: cada resposta é acolhida, explicada e apoiada; 'nada' não empurra nada", () => {
  const p = perfil({ goal: "forca", places: ["academia"] });
  assert.equal(reacaoPP("barreira", p), null);
  for (const b of ["tempo", "constancia", "nao_sei", "enjoo"] as const) {
    p.barreira = b;
    const r = reacaoPP("barreira", p)!;
    assert.ok(r.acolhe && r.linha && r.apoio, b);
    assert.doesNotMatch(`${r.acolhe} ${r.linha} ${r.apoio}`, /culpa|deveria|precisa se/i);
  }
  p.barreira = "tempo"; assert.equal(reacaoPP("barreira", p)!.apoio, "Dá para ajustar a duração do treino. Quando você marca que não foi, o app reorganiza os dias que restam.");
  p.barreira = "constancia"; assert.match(reacaoPP("barreira", p)!.apoio!, /^Se um dia falhar/);
  p.barreira = "nao_sei"; assert.match(reacaoPP("barreira", p)!.apoio!, /séries e repetições/);
  p.barreira = "enjoo"; assert.match(reacaoPP("barreira", p)!.apoio!, /trocar.*mesmo músculo/);
  p.barreira = "nada"; assert.deepEqual(Object.keys(reacaoPP("barreira", p)!), ["acolhe"]);
});

test("#653 reacaoPP acompanhar: retoma o que foi marcado e diz onde cada coisa fica", () => {
  const p = perfil({ places: ["academia"] });
  assert.equal(reacaoPP("acompanhar", p), null);
  p.acompanhar = [];
  assert.deepEqual(reacaoPP("acompanhar", p), { acolhe: "Por enquanto, só o treino.", linha: "Tudo bem, começar só pelo treino funciona e o resto espera você.",
    apoio: "Comida, sono, água e medidas continuam no app para quando você quiser." });
  const onde = { comida: /Comida.*Hoje/, sono: /Diário.*Hoje/, agua: /Hoje/, medidas: /Corpo/ } as const;
  for (const [k, re] of Object.entries(onde)) { p.acompanhar = [k as keyof typeof onde]; assert.match(reacaoPP("acompanhar", p)!.apoio!, re, k); }
  p.acompanhar = ["comida", "sono"];
  assert.equal(reacaoPP("acompanhar", p)!.acolhe, "Anotado: comida e sono.");
  assert.match(reacaoPP("acompanhar", p)!.apoio!, /Hoje/);
  p.acompanhar = ["comida", "medidas"];
  assert.match(reacaoPP("acompanhar", p)!.apoio!, /Hoje.*medidas.*Corpo/);
  p.acompanhar = ["comida", "sono", "agua", "medidas"];
  assert.equal(reacaoPP("acompanhar", p)!.acolhe, "Anotado: 4 cuidados além do treino.", "lista longa não vira parágrafo");
});

test("reacaoPP dores: acolhe sem parecer consentimento; com dor forte quem fala é o alerta; corpo não reage", () => {
  const p = perfil({ places: ["casa"] });
  assert.equal(reacaoPP("dores", p, {}), null);
  assert.match(fala("dores", p, { semDor: true })!, /sem dor/);
  // revisão LGPD/CDC: o texto é este, inteiro
  assert.deepEqual(reacaoPP("dores", p, { dores: [{ intensity: 2 }] }), { acolhe: "Anotado.", linha: "O app usa o que você marcou para organizar o treino.",
    apoio: "Não é avaliação nem tratamento; se a dor persistir, procure um profissional de saúde." });
  assert.equal(reacaoPP("dores", p, { dores: [{ intensity: 3 }] }), null);
  for (const t of [fala("dores", p, { semDor: true })!, fala("dores", p, { dores: [{ intensity: 1 }] })!]) assert.doesNotMatch(t, /concord|autoriz|aceit|termo|consent|dados de saúde/i);
  p.sex = "f"; p.age = 30; p.weightKg = 60;
  assert.equal(reacaoPP("corpo", p), null);
});

test("a reação de uma pergunta e a retomada da seguinte nunca dizem a mesma frase", () => {
  const frases = (t: string) => t.split(/(?<=[.!?])\s+/);
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) for (const level of [0, 1, 2, 3] as const) {
    const p = perfil({ goal, places, level, subs: ["ombro_lat"] }); p.daysUsual = ["seg", "qua"]; p.minutes = 45; p.barreira = "tempo"; p.ia = { usa: [] }; p.acompanhar = ["sono"];
    const c = caminhoPP(p, VELHA);
    c.forEach((id, i) => {
      const prox = c[i + 1]; if (!prox) return;
      const reagiu = fala(id, p, { semDor: true }), abre = retomadaPP(prox, p);
      if (reagiu && abre) for (const f of frases(abre)) assert.ok(!frases(reagiu).includes(f), `${id} → ${prox}: "${f}"`);
    });
  }
  const abrem = caminhoPP(perfil({ goal: "forca", places: ["academia"], level: 1 }), VELHA).map((id) => retomadaPP(id, tudoRespondido(perfil({ goal: "forca", places: ["academia"] })))).filter(Boolean);
  assert.equal(new Set(abrem).size, abrem.length, "duas telas com a mesma retomada");
});

test("reacaoPP e retomadaPP: todas as variantes passam no teste de palavras proibidas", () => {
  const ias = [undefined, { usa: [] }, { usa: [], testarGratis: true }, { usa: [{ provedor: "claude" as const, acesso: [] }] }];
  const cuidar = [undefined, [], ["comida"], ["sono"], ["agua"], ["medidas"], ["comida", "medidas"], ["comida", "sono", "agua", "medidas"]];
  const marcas = [{ semDor: true }, { dores: [{ intensity: 1 }] }];
  const passar = (id: string, p: PerfilApp) => {
    for (const m of marcas) { const t = fala(id, p, m); if (t) achar(`reacaoPP ${id}`, t); }
    const a = retomadaPP(id, p); if (a) achar(`retomadaPP ${id}`, a);
  };
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) for (const level of [0, 1, 2, 3] as const) for (const ia of ias) for (const dias of [[], ["seg", "qua"]]) {
    const p = perfil({ goal, places, level, subs: ["ombro_lat"] }); p.ia = ia; p.daysUsual = dias as never;
    for (const id of ["abertura", ...PASSOS_PP, "resumo"]) passar(id, p);
  }
  for (const barreira of [...Object.keys(BARREIRAS), undefined]) for (const acompanhar of cuidar) {
    const p = perfil({ goal: "forca", places: ["academia"] }); Object.assign(p, { barreira, acompanhar });
    for (const id of ["barreira", "acompanhar", "rotina"]) passar(id, p);
  }
  achar("aviso peso do corpo", `${AVISO_PESO_DO_CORPO_PP} ${LINK_PESO_DO_CORPO_PP}`);
  for (const v of [...Object.values(BARREIRAS), ...Object.values(ACOMPANHAR)]) achar("opção", v);
});

test("iaNoResumoPP: o resumo cita a IA só quando a pessoa respondeu, sem nome de fornecedor", () => {
  const p = perfil({ places: ["academia"] });
  assert.equal(iaNoResumoPP(p), null);
  p.ia = { usa: [{ provedor: "claude", acesso: [] }] };
  assert.equal(iaNoResumoPP(p), "Você já usa IA: dá para conectar quando quiser.");
  p.ia = { usa: [], testarGratis: true };
  assert.equal(iaNoResumoPP(p), "Você quer testar uma IA: dá para começar quando quiser.");
  p.ia = { usa: [] };
  assert.equal(iaNoResumoPP(p), "Sem IA por enquanto: o app monta o treino do mesmo jeito.");
  for (const ia of [{ usa: [] }, { usa: [], testarGratis: true }, p.ia]) { p.ia = ia as never; achar("iaNoResumoPP", iaNoResumoPP(p)!); }
});

// ---------- #656 sentido da troca ----------
test("direcaoPP: ida e volta pela posição no caminho; primeira abertura e mesmo passo não têm sentido", () => {
  const p = perfil({ goal: "forca", places: ["academia"] });
  assert.equal(direcaoPP(p, NOVA, null, "objetivo"), "nenhuma");
  assert.equal(direcaoPP(p, NOVA, "onde", "onde"), "nenhuma");
  assert.equal(direcaoPP(p, NOVA, "abertura", "objetivo"), "ida");
  assert.equal(direcaoPP(p, NOVA, "onde", "rotina"), "ida");
  assert.equal(direcaoPP(p, NOVA, "rotina", "onde"), "volta");
  assert.equal(direcaoPP(p, NOVA, "resumo", "objetivo"), "volta");
});

test("direcaoPP: passo fora do caminho (link próprio) é um desvio: entrar é ida, sair é volta", () => {
  const p = perfil({ goal: "forca", places: ["casa"] });
  for (const fora of ["iaacesso", "casa", "comida", "comovoce"]) {
    assert.equal(direcaoPP(p, NOVA, "resumo", fora), "ida", fora);
    assert.equal(direcaoPP(p, NOVA, fora, "resumo"), "volta", fora);
  }
  assert.equal(direcaoPP(p, NOVA, "comida", "casa"), "ida");
});

// ---------- #655 cenas entre perguntas ----------
test("cenasPP: cada cena no seu lugar, com resposta real; a semana depois da rotina e a de IA antes da pergunta de IA", () => {
  const p = tudoRespondido(perfil({ goal: "forca", places: ["casa"], subs: ["ombro_lat"] }));
  assert.deepEqual(cenasPP(p, "onde", "rotina"), ["em-casa"]);
  assert.deepEqual(cenasPP(p, "rotina", "acompanhar"), ["sua-semana"]);
  assert.deepEqual(cenasPP(p, "acompanhar", "ia"), ["sua-ia"]);
  assert.deepEqual(cenasPP(p, "musculos", "dores"), ["seu-foco"]);
  for (const [de, para] of [["abertura", "objetivo"], ["objetivo", "barreira"], ["barreira", "experiencia"], ["experiencia", "onde"], ["ia", "musculos"], ["dores", "corpo"], ["corpo", "resumo"]]) {
    assert.deepEqual(cenasPP(p, de, para), [], `${de} → ${para}`);
  }
});

test("cenasPP: sem a resposta, a cena não entra (nada inventado); no máximo 4 no caminho inteiro", () => {
  const v = perfilVazio();
  assert.deepEqual(cenasPP(v, "onde", "rotina"), []);
  assert.deepEqual(cenasPP(v, "acompanhar", "ia"), ["sua-ia"], "a de IA é um exemplo, não depende de resposta");
  assert.deepEqual(cenasPP(v, "musculos", "dores"), []);
  const p = tudoRespondido(perfil({ goal: "shape_v", places: ["academia", "casa"], subs: ["ombro_lat"] }));
  const c = caminhoPP(p, NOVA), todas = c.flatMap((id, i) => (c[i + 1] ? cenasPP(p, id, c[i + 1]) : []));
  assert.equal(todas.length, 4);
  assert.equal(new Set(todas).size, 4);
});

test("nenhum caminho toca duas cenas em sequência: há sempre uma pergunta entre uma cena e outra", () => {
  for (const goal of GOAL_IDS) for (const places of [["academia"], ["casa"], ["academia", "casa"]] as ("academia" | "casa")[][]) for (const subs of [[], ["ombro_lat"]]) for (const ctx of [NOVA, VELHA]) {
    const p = tudoRespondido(perfil({ goal, places, subs })), c = caminhoPP(p, ctx);
    c.forEach((id, i) => { if (c[i + 1]) assert.ok(cenasPP(p, id, c[i + 1]).length <= 1, `${goal} ${places}: ${id} → ${c[i + 1]}`); });
  }
});

test("soPesoDoCorpo: só quem treina em casa e não contou nenhum equipamento", () => {
  assert.equal(soPesoDoCorpo(perfil({ places: ["casa"] })), true);
  assert.equal(soPesoDoCorpo(perfil({ places: ["academia", "casa"] })), false);
  assert.equal(soPesoDoCorpo(perfil({ places: ["academia"] })), false);
  assert.equal(soPesoDoCorpo(perfilVazio()), false);
  const p = perfil({ places: ["casa"] }); p.equipamentos = ["halteres"];
  assert.equal(soPesoDoCorpo(p), false);
});

// ---------- #655 tela de carregamento ao gerar a semana no resumo ----------
const item = (exerciseId: string, muscle: MuscleId, sets: number) => ({ exerciseId, muscle, sets });
const SEMANA = { days: [{ plan: { items: [item("a", "ombro", 4), item("b", "biceps", 3)] } }, { plan: null }, { plan: { items: [item("a", "ombro", 3), item("c", "peito", 2)] } }] };

test("etapasDaSemanaPP: títulos fixos e achados tirados das respostas e da semana", () => {
  const p = perfil({ goal: "bracos_ombros", places: ["casa"], level: 0, subs: ["ombro_lat"] });
  p.daysUsual = ["seg", "qui"]; p.minutes = 45;
  const et = etapasDaSemanaPP(p, SEMANA, { contaNova: true, dores: [{ region: "ombro" }] });
  // conta nova: não há treino para observar; o título fala do que a pessoa disse (o do Treino não muda)
  assert.deepEqual(et.map((e) => [e.id, e.titulo]), ETAPAS_PROFUNDAS.map((e) => [e.id, e.id === "historico" ? "Vendo sua experiência" : e.titulo]));
  assert.equal(TITULOS_CONTA_NOVA_PP.historico, "Vendo sua experiência");
  assert.equal(ETAPAS_PROFUNDAS[1].titulo, "Observando o que você já treina");
  assert.equal(etapasDaSemanaPP(p, SEMANA, { contaNova: false })[1].titulo, "Observando o que você já treina");
  assert.equal(etapasDaSemanaPP(p, SEMANA, { contaNova: true, dores: [{}, {}] })[3].achado, "2 dores marcadas consideradas");
  assert.deepEqual(et.map((e) => e.achado), [
    "2 dias por semana · 45 min por treino · em casa",
    "Você disse que vai começar agora",
    "Ombro: 7 séries nesta semana",
    "1 dor marcada considerada",
    "3 exercícios diferentes nesta semana",
    "2 treinos nesta semana",
  ]);
  assert.doesNotMatch(et[3].achado, /ombro/i, "a dor nunca é nomeada");
  assert.doesNotMatch(et.map((e) => e.achado).join(" "), /%/);
  for (const e of et) assert.ok(e.achado.length <= 90, e.achado);
});

test("etapasDaSemanaPP: sem dado real a etapa fica só com o título", () => {
  assert.deepEqual(etapasDaSemanaPP({}, null, { contaNova: false }).map((e) => e.achado), ["", "", "", "", "", ""]);
  const p = perfil({ goal: "forca", places: ["academia"] });
  const semTreino = etapasDaSemanaPP(p, { days: [{ plan: null }] }, { contaNova: false, semDor: true });
  assert.deepEqual(semTreino.slice(1).map((e) => e.achado), ["", "", "Nenhuma dor marcada", "", ""], "conta que já existe tem histórico que a tela não conhece");
  assert.equal(etapasDaSemanaPP(p, SEMANA, { contaNova: true })[2].achado, "12 séries nesta semana", "sem prioridade, o total");
  p.subPriorities = ["pant"];
  assert.equal(etapasDaSemanaPP(p, SEMANA, { contaNova: true })[2].achado, "12 séries nesta semana", "prioridade que a semana não treina não vira 0");
});

test("objetivos: sem promessa de resultado; o resumo corta no ';' e continua inteiro", () => {
  assert.equal(GOAL_INFO.recompor.muda, "Força e volume nos prioritários, com calorias de manutenção; o resultado varia de pessoa para pessoa.");
  assert.equal(GOAL_INFO.definir.muda, "Treino de força mantido, mais cardio e proteína alta com déficit leve.");
  assert.equal(ecoRespostas(perfil({ goal: "recompor" }), [])[0].faz, "força e volume nos prioritários, com calorias de manutenção");
  assert.equal(ecoRespostas(perfil({ goal: "definir" }), [])[0].faz, "treino de força mantido, mais cardio e proteína alta com déficit leve");
  for (const g of GOAL_IDS) assert.doesNotMatch(GOAL_INFO[g].muda, /a cintura cai|o músculo sobe|para você não perder/, g);
});

test("reacaoPP IA: quem já usa sabe que vê o que será enviado antes de conectar", () => {
  const p = perfil({}); p.ia = { usa: [{ provedor: "claude", acesso: [] }] };
  assert.equal(reacaoPP("ia", p)!.apoio, "Depois de conectada, ela pode, com a sua permissão, montar e ajustar o treino e conversar sobre a sua semana. Antes de conectar, o app mostra o que será enviado a ela.");
});
