// #781 Prévia do perfil pelo conector (MCP): o que muda, campo a campo, antes → depois em pt-BR. Regra: nada fica escondido.
// Para isso todo valor diferente tem texto diferente: quem traduz diz TODOS os campos do valor (o que não conhece sai em `resto`),
// e o que não tem tradução aparece como está. Texto da pessoa vem entre aspas (`citar`) e com `livre`: quem devolve marca como dado.
import { EQUIPMENT_BY_ID, EXERCISE_BY_ID, MUSCLES, SUB_MUSCLES } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import { ACOMPANHAR, BARREIRAS, IDADE_MINIMA } from "./perfil-base.ts";
import { CORPO_NM, FAT_WHERE, NIVEIS_NM, PERFIL_ROTULO, dowName, prioritiesFromSubs } from "./perfil.ts";
import { GOAL_INFO } from "./objetivos.ts";
import { GRUPO_TREINO_NM } from "./treino-atual.ts";
import { ehIdPersonalizado } from "./exercicio-personalizado.ts";
import { DOWS } from "./semana-base.ts";

export interface MudancaPerfil { campo: string; antes: string; depois: string; /** tem texto digitado pela pessoa: é dado */ livre?: true }

const SEM = "não informado";
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const vazio = (v: unknown) => v === undefined || v === null || v === "";
const numero = (v: number) => String(v).replace(".", ",");
/** Mesmo conteúdo, qualquer que seja a ordem das chaves. */
const chave = (v: unknown): string => Array.isArray(v) ? `[${v.map(chave).join(",")}]`
  : isObj(v) ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${chave(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);

/** Texto de um valor conhecido; undefined = não sei traduzir (aparece como está, marcado como dado). */
type Fmt = (v: unknown) => string | undefined;
interface Campo { nm: string; fmt?: Fmt; livre?: true }
const num = (un: string): Fmt => (v) => (typeof v === "number" ? numero(v) + un : undefined);
const simNao: Fmt = (v) => (typeof v === "boolean" ? (v ? "sim" : "não") : undefined);
const um = (nomes: Readonly<Record<string, string>>): Fmt => (v) => (typeof v === "string" && Object.hasOwn(nomes, v) ? nomes[v] : undefined);
const nomeDe = (tab: Readonly<Record<string, { nm: string }>>): Fmt => (v) => (typeof v === "string" && Object.hasOwn(tab, v) ? tab[v].nm : undefined);
const texto: Fmt = (v) => (typeof v === "string" ? citar(v) : undefined);
const dia: Fmt = (v) => (typeof v === "string" && (DOWS as readonly string[]).includes(v) ? dowName(v) : undefined);
const data: Fmt = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const lista = (item: Fmt, nenhum = "nenhum", sep = ", "): Fmt => (v) => {
  if (!Array.isArray(v)) return undefined;
  const xs = v.map(item);
  return xs.includes(undefined) ? undefined : xs.join(sep) || nenhum;
};
/** O que não se vê (controle, formato, direção, espaço que não é o comum) ou imitaria a nossa marcação sai à vista: ⟨U+202E⟩. */
const OCULTO = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800“”⟨⟩↵]|(?! )\p{Zs}/gu;
const visivel = (t: string) => t.replace(OCULTO, (c) => (c === "\n" ? "↵" : `⟨U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟩`));
/** Texto de fora do app: entre aspas que ele não consegue fechar. Só na exibição: o valor gravado é o da validação. */
const citar = (t: string) => `“${visivel(t)}”`;
/** Valor sem tradução: legível e inteiro. */
const cru = (v: unknown): string => v === undefined || v === null ? SEM : typeof v === "boolean" ? simNao(v)! : typeof v === "number" ? numero(v) : typeof v === "string" ? citar(v)
  : Array.isArray(v) ? v.map(cruDentro).join(", ") || "nenhum" : isObj(v) ? Object.entries(v).map(([k, x]) => `${visivel(k)}: ${cruDentro(x)}`).join("; ") || "vazio" : citar(String(v));
const cruDentro = (v: unknown): string => (Array.isArray(v) ? `[${cru(v)}]` : isObj(v) ? `(${cru(v)})` : cru(v));
/** Os campos que o tradutor não conhece: aparecem assim mesmo. */
const resto = (v: Record<string, unknown>, conhecidos: readonly string[]) => Object.entries(v).filter(([k, x]) => !conhecidos.includes(k) && x !== undefined).map(([k, x]) => `${visivel(k)}: ${cruDentro(x)}`);
const frase = (partes: readonly string[]) => partes.filter(Boolean).join(" ");
const comResto = (base: string, sobra: readonly string[]) => (sobra.length ? `${base} (${sobra.join("; ")})` : base);

const exercicio = nomeDe(EXERCISE_BY_ID);
const lembrada: Fmt = (v) => {
  if (!isObj(v) || !exercicio(v.exerciseId)) return undefined;
  const certeza = v.confidence == null ? "" : `(${um({ certeza: "certeza", aproximado: "aproximado" })(v.confidence) ?? cru(v.confidence)})`;
  return comResto(frase([exercicio(v.exerciseId)!, `${cru(v.kg)} kg × ${cru(v.reps)}`, certeza]), resto(v, ["exerciseId", "kg", "reps", "confidence"]));
};
const METAS_NM: Record<string, string> = { bracoCm: "braço (cm)", cinturaCm: "cintura (cm)", pesoKg: "peso (kg)", aderenciaPct: "aderência (%)" };
const metas: Fmt = (v) => (isObj(v) ? Object.entries(v).map(([k, x]) => `${Object.hasOwn(METAS_NM, k) ? METAS_NM[k] : visivel(k)} ${cruDentro(x)}`).join(", ") || "vazio" : undefined);

/** Nomes que só a conta conhece (texto da pessoa): academias e exercícios personalizados. */
export interface NomesDaConta { lugares?: Readonly<Record<string, string>>; personalizados?: Readonly<Record<string, { nome: string; musculo: MuscleId }>> }
const itemTreino = (n: NomesDaConta): Fmt => (v) => {
  if (!isObj(v)) return undefined;
  const { id, nome, grupo } = v, cus = typeof id === "string" && ehIdPersonalizado(id), meu = cus && Object.hasOwn(n.personalizados ?? {}, id) ? n.personalizados![id] : undefined;
  const quem = id === undefined ? `${cru(nome)} (livre, ${um(GRUPO_TREINO_NM)(grupo) ?? cru(grupo)})`
    : meu ? `${citar(meu.nome)} (personalizado, ${MUSCLES[meu.musculo]?.nm ?? cru(meu.musculo)})` : cus ? `exercício personalizado que não existe mais (${cru(id)})` : exercicio(id) ?? cru(id);
  return comResto(frase([quem, v.sets != null || v.reps != null ? `${v.sets != null ? cru(v.sets) : "?"}×${v.reps != null ? cru(v.reps) : "?"}` : "", v.kg != null ? `${cru(v.kg)} kg` : ""]),
    resto(v, id === undefined ? ["nome", "grupo", "sets", "reps", "kg"] : ["id", "sets", "reps", "kg"]));
};
const divisao = (n: NomesDaConta): Fmt => (v) => {
  if (!isObj(v)) return undefined;
  const itens = lista(itemTreino(n), "sem exercícios", "; ")(v.exercicios ?? []) ?? cruDentro(v.exercicios), grupos = lista(um(GRUPO_TREINO_NM), "sem grupo")(v.grupos ?? []) ?? cru(v.grupos);
  return comResto(`${cru(v.nome)} (${grupos}): ${itens}`, resto(v, ["nome", "grupos", "exercicios"]));
};
/** Nome da academia; repetido na conta, leva o id junto. */
const lugar = (nomes: Readonly<Record<string, string>>): Fmt => (v) => {
  if (typeof v !== "string" || !Object.hasOwn(nomes, v)) return undefined;
  return Object.values(nomes).filter((x) => x === nomes[v]).length > 1 ? `${citar(nomes[v])} (${visivel(v)})` : citar(nomes[v]);
};

const CAMPOS: Readonly<Record<string, Fmt>> = {
  sex: um({ m: "homem", f: "mulher", n: "prefere não dizer" }),
  // #635 idade de menor que ficou numa conta antiga nunca volta
  age: (v) => (typeof v === "number" ? (v < IDADE_MINIMA ? SEM : `${v} anos`) : undefined),
  heightCm: num(" cm"), weightKg: num(" kg"), bodyType: um(CORPO_NM), fatWhere: lista(um(Object.fromEntries(FAT_WHERE.map((x) => [x, x.replace("/", " e ")])))),
  level: (v) => (typeof v === "number" ? NIVEIS_NM[v] : undefined),
  priorities: lista(nomeDe(MUSCLES), "nenhum", " › "), subPriorities: lista(nomeDe(SUB_MUSCLES), "nenhum", " › "),
  remembered: lista(lembrada), calibrate: simNao, flexWeek: simNao, daysUsual: lista(dia), daysTarget: num(" por semana"), minutes: num(" min"), weekStart: dia,
  hour: um({ manha: "manhã", almoco: "almoço", tarde: "tarde", noite: "noite" }), avoid: lista(exercicio),
  dynamics: um({ tradicional: "normal", superserie: "superséries", circuito: "circuito" }),
  crowdedStrategy: um({ halteres: "ir de halteres", reordenar: "mudar a ordem", esperar: "esperar" }),
  autonomy: um({ so_sugere: "só sugere", carga_sozinho: "carga sozinho, plano com aprovação", tudo: "tudo" }),
  tone: um({ direto: "direto", motivador: "motivador", tecnico: "técnico" }), reviewTime: um({ dom20: "domingo 20h", seg7: "segunda 7h" }),
  places: lista(um({ academia: "academia", casa: "casa" })), equipamentos: lista(nomeDe(EQUIPMENT_BY_ID), "só peso corporal"),
  saude: lista(um({ gestacao: "gestação", pos_parto: "pós-parto", red_s: "baixa energia (RED-S)" })),
  barreira: um(BARREIRAS), acompanhar: lista(um(ACOMPANHAR), "só o treino"),
};
/** Objetos que mesclam: uma mudança por campo de dentro. */
const DENTRO: Readonly<Record<string, Readonly<Record<string, Campo>>>> = {
  goal: { id: { nm: "objetivo", fmt: nomeDe(GOAL_INFO) }, statement: { nm: "frase do objetivo", fmt: texto, livre: true }, horizonWeeks: { nm: "prazo do objetivo", fmt: num(" semanas") }, metrics: { nm: "metas do objetivo", fmt: metas }, since: { nm: "início do objetivo", fmt: data } },
  diet: {
    mode: { nm: "registro de comida", fmt: um({ zero: "sem registro", leve: "leve", detalhado: "detalhado" }) }, typical: { nm: "o que você costuma comer", fmt: texto, livre: true },
    restrictions: { nm: "restrições de comida", fmt: lista(texto), livre: true }, supplements: { nm: "suplementos", fmt: lista(texto), livre: true },
    kcal: { nm: "meta de kcal", fmt: num(" kcal") }, protein: { nm: "meta de proteína", fmt: num(" g") }, pace: { nm: "ritmo da dieta", fmt: um({ lento: "lento", moderado: "moderado", rapido: "rápido" }) },
    waterMl: { nm: "meta de água", fmt: num(" ml") }, carbMeta: { nm: "meta de carboidrato", fmt: (v) => (v === 0 ? "desligada" : num(" g")(v)) }, gordMeta: { nm: "meta de gordura", fmt: (v) => (v === 0 ? "desligada" : num(" g")(v)) },
  },
  mobility: { squat: { nm: "agacha até o fim", fmt: simNao }, overhead: { nm: "levanta os braços sem dor", fmt: simNao } },
  meta: {},
};
/** Mapas: uma mudança por chave. */
const MAPAS: Readonly<Record<string, { chave: Fmt; fmt?: Fmt }>> = {
  prefs: { chave: nomeDe(MUSCLES), fmt: um({ livre: "peso livre", maquina: "máquina", cabo: "cabo", tanto_faz: "tanto faz" }) },
  pinned: { chave: nomeDe(MUSCLES), fmt: exercicio }, dayGym: { chave: dia }, tiers: { chave: () => undefined, fmt: um({ haiku: "haiku", sonnet: "sonnet", opus: "opus" }) }, iaPedidos: { chave: () => undefined }, iaGuia: { chave: () => undefined },
};

function linha(campo: string, a: unknown, d: unknown, fmt?: Fmt, livre?: true): MudancaPerfil {
  const ver = (v: unknown) => (vazio(v) ? SEM : fmt?.(v));
  const antes = ver(a), depois = ver(d);
  if (antes !== undefined && depois !== undefined && antes !== depois) return { campo, antes, depois, ...(livre ? { livre } : {}) };
  // sem tradução, ou a tradução esconderia a diferença: mostra os valores como estão
  const [x, y] = [cru(a), cru(d)];
  return x !== y ? { campo, antes: x, depois: y, livre: true } : { campo, antes: visivel(JSON.stringify(a ?? null)), depois: visivel(JSON.stringify(d ?? null)), livre: true };
}
const uniao = (a: object, d: object) => [...new Set([...Object.keys(d), ...Object.keys(a)])];

/** O que muda de um perfil para o outro. `nomes`: os das academias e dos exercícios personalizados da conta, por id.
 *  O selo "preenchido pelo Claude, confira" (`meta.filledBy`/`confirmed`) é do servidor, não é mudança pedida. */
export function mudancasDoPerfil(antes: object | null | undefined, depois: object, nomes: NomesDaConta = {}): MudancaPerfil[] {
  const a = (antes ?? {}) as Record<string, unknown>, d = depois as Record<string, unknown>, out: MudancaPerfil[] = [];
  const mudou = (x: unknown, y: unknown) => chave(x) !== chave(y);
  for (const k of uniao(a, d)) {
    const [x, y] = [a[k], d[k]], rotulo = PERFIL_ROTULO[k] ?? visivel(k);
    if (!mudou(x, y)) continue;
    const mapa = MAPAS[k], dentro = DENTRO[k], porDentro = (v: unknown) => vazio(v) || isObj(v);
    if ((mapa || dentro) && porDentro(x) && porDentro(y)) {
      const [ox, oy] = [(x || {}) as Record<string, unknown>, (y || {}) as Record<string, unknown>];
      for (const s of uniao(ox, oy)) {
        if (!mudou(ox[s], oy[s]) || (k === "meta" && (s === "filledBy" || s === "confirmed"))) continue;
        if (k === "dayGym") out.push(linha(`${rotulo} · ${dia(s) ?? visivel(s)}`, ox[s], oy[s], lugar(nomes.lugares ?? {}), true));
        else if (mapa) out.push(linha(`${rotulo} · ${mapa.chave(s) ?? visivel(s)}`, ox[s], oy[s], mapa.fmt));
        else { const c = dentro[s]; out.push(linha(c?.nm ?? `${rotulo} · ${visivel(s)}`, ox[s], oy[s], c?.fmt, c?.livre)); }
      }
    } else if (k === "treinoAtual" && [x, y].every((v) => vazio(v) || (isObj(v) && Array.isArray(v.divisoes)))) {
      const divs = (v: unknown) => (isObj(v) ? (v.divisoes as unknown[]) : []), [dx, dy] = [divs(x), divs(y)], n0 = out.length;
      if (!dx.length || !dy.length) { const n = (v: unknown, xs: unknown[]) => (vazio(v) ? SEM : xs.length ? `${xs.length} ${xs.length === 1 ? "divisão" : "divisões"}` : "está começando"); out.push({ campo: rotulo, antes: n(x, dx), depois: n(y, dy) }); }
      for (let i = 0; i < Math.max(dx.length, dy.length); i++) if (mudou(dx[i], dy[i])) out.push(linha(`${rotulo} · divisão ${i + 1}`, dx[i], dy[i], divisao(nomes), true));
      const fora = (v: unknown) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([c]) => c !== "divisoes")) : {});
      if (mudou(fora(x), fora(y))) out.push(linha(rotulo, fora(x), fora(y)));
      else if (out.length === n0) out.push(linha(rotulo, x, y));
    } else if (k === "priorities" && soDasSubs(a) && soDasSubs(d) && mudou(a.subPriorities, d.subPriorities)) continue; // a linha das subdivisões já diz
    else out.push(linha(k === "priorities" ? "músculos prioritários" : rotulo, x, y, CAMPOS[k]));
  }
  return out;
}
/** Os músculos prioritários são exatamente os das subdivisões (ou nada foi respondido)? */
function soDasSubs(p: Record<string, unknown>): boolean {
  const subs = p.subPriorities, pri = p.priorities;
  if (vazio(subs) && vazio(pri)) return true;
  if (!Array.isArray(subs) || !subs.every((s) => typeof s === "string" && Object.hasOwn(SUB_MUSCLES, s))) return false;
  return chave(prioritiesFromSubs(subs)) === chave(pri);
}
