// Perfil de treino: blocos que dizem POR QUE importam, selo "completo / dá para melhorar" e o próximo passo recomendado.
// #558 (D-06) padrão de ajustes: objetivo em destaque e os blocos em grupos (Treino, Você, IA) de Linhas num Cartao de vidro, com o
// valor curto à direita e o que falta em Dica. No computador, lista e detalhe lado a lado (mestre-detalhe), sem buraco.
// Sem numeração. Academias, Corpo (dor) e Comida têm tela própria; aqui só atalhos. Cada bloco abre em #perfil/<bloco>.
import { useEffect, useRef } from "preact/hooks";
import { C, S, commit, rascunhoPP } from "../../lib/store/index.ts";
import { Pendentes } from "../../lib/conflito/index.tsx";
import { EXB, ensureBaseline, mName, profileChanged } from "../../lib/store/regras.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import "../conta/linhas.css";
import { Chip, Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { SeletorPrioridades, escolherObjetivo } from "../../lib/prioridades/index.tsx";
import { SeletorGrupos } from "../../lib/mapa-corpo/index.tsx";
import { IlustCorpo, IlustObjetivo } from "../../lib/ilustracoes/index.tsx";
import { ANCHORS, ANCHOR_DEFAULT, BODY, DAYS_LONG, GOALS } from "../../lib/perfil-dados.ts";
import { Mic } from "../../lib/voz/index.tsx";
import { fmt, getPath, setPath } from "../../lib/util.ts";
import { CATS } from "../claude/caixa.tsx";
import TreinoAtual from "./treino-atual.tsx";
import { SeletorEquipamentos } from "./equipamentos.tsx";
import { classePulso, pararPulso } from "../../lib/pulso/index.ts";
import { telaLenta } from "../../lib/tela-lenta/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha as LinhaUI } from "../../lib/ui/linha.tsx";
import { Liga } from "../../lib/ui/liga.tsx";
import { Menu } from "../../lib/ui/menu.tsx";
import { DiasAneis } from "../../lib/aneis/dias-aneis.tsx";
import { Grupo } from "../conta/grupo.tsx";
import "./perfil.css";

// #133 Perfil → Sua IA em chunk à parte (orçamento de JS por tela)
const SuaIa = telaLenta<{ route: Route }>(() => import("./sua-ia.tsx"));

const pr = () => S.profile;
const pset = (k: string, v: unknown) => { pararPulso(); setPath(S.profile, k, v); profileChanged(); commit(); };
const ptoggle = (k: string, v: string) => { pararPulso(); const arr: string[] = getPath(S.profile, k); const i = arr.indexOf(v); i >= 0 ? arr.splice(i, 1) : arr.push(v); profileChanged(); commit(); };
const ou = (v: unknown, unidade = "") => (v == null || v === "" ? "—" : `${v}${unidade}`);
function PSeg<T>({ k, opts, label }: { k: string; opts: [T, string][]; label?: string }) { return <Seg opts={opts} value={getPath(S.profile, k)} onPick={(v) => pset(k, v)} label={label} />; }
const Opt = ({ on, onClick, title, desc, children }: { on: boolean; onClick: () => void; title: string; desc: string; children?: any }) =>
  <button type="button" class="opt big" aria-pressed={on} onClick={onClick}>{children}<b>{title}</b><span>{desc}</span></button>;

/** #558 grupo da lista (Treino, Você, IA) e `valor` = o resumo curto à direita da Linha (o `resumo` longo segue no detalhe). */
interface Bloco { id: string; nm: string; icon: string; why: string; resumo: () => string; valor: () => string; grupo: "treino" | "voce" | "ia"; key?: C.ProfileBlock }
const LV = ["nunca treinou", "menos de 1 ano", "1–3 anos", "3+ anos"];
const LV_CURTO = ["nunca treinou", "< 1 ano", "1 a 3 anos", "3+ anos"];
const nGrupos = () => C.groupsOfSubs(pr().subPriorities ?? []).length || pr().priorities.length;
const LUGAR: Record<string, string> = { academia: "Academia", casa: "Casa" };
const BLOCOS: Bloco[] = [
  { id: "objetivo", nm: "Objetivo e foco", icon: "target", key: "objetivo", grupo: "treino", why: "Guia o volume, as prioridades e as metas de tudo no app.", resumo: () => pr().goal.statement, valor: () => GOALS.find((o) => o.id === pr().goal.id)?.nm ?? "" },
  { id: "prioridades", nm: "Músculos prioritários", icon: "dumb", key: "prioridades", grupo: "treino", why: "Esses músculos são protegidos primeiro quando falta tempo ou dia.", resumo: () => C.groupsOfSubs(pr().subPriorities ?? []).map((g) => C.priorityGroups[g].nm).join(" › ") || pr().priorities.map(mName).join(" › ") || "nenhum escolhido", valor: () => `${nGrupos()} de 5` },
  { id: "rotina", nm: "Sua semana", icon: "cal", key: "rotina", grupo: "treino", why: "Muda como as séries se distribuem nos dias em que você realmente vai.", resumo: () => `${ou(pr().daysTarget, " dias")} · ${ou(pr().minutes, " min")} · semana começa ${DAYS_LONG.find((d) => d[0] === pr().weekStart)?.[1].toLowerCase() ?? ""}`, valor: () => `${pr().daysUsual.length} ${pr().daysUsual.length === 1 ? "dia" : "dias"} · ${ou(pr().minutes, " min")}` },
  { id: "experiencia", nm: "Experiência e cargas", icon: "clock", key: "experiencia", grupo: "treino", why: "Muda quantas séries você faz e a carga do 1º treino.", resumo: () => `${LV[pr().level ?? -1] ?? "não respondido"} · ${pr().remembered.length ? `${pr().remembered.length} carga(s) lembrada(s)` : "calibra no 1º treino"}`, valor: () => LV_CURTO[pr().level ?? -1] ?? "—" },
  { id: "onde", nm: "Onde treina", icon: "gym", grupo: "treino", why: "Muda quais exercícios entram: o que tem na academia e o que tem em casa.", resumo: () => (pr().places ?? []).map((l) => LUGAR[l] ?? l).join(" e ") || "não respondido", valor: () => (pr().places ?? []).map((l) => LUGAR[l] ?? l).join(" e ") || "—" },
  { id: "treino-atual", nm: "Meu treino atual", icon: "dumb", grupo: "treino", why: "Opcional: o treino gerado prioriza os exercícios que você já faz.", resumo: () => { const t = pr().treinoAtual; if (!t) return "não informado"; if (!t.divisoes.length) return "estou começando"; const n = t.divisoes.reduce((a, d) => a + d.exercicios.length, 0); return `${t.divisoes.length} treino(s) · ${n} exercício(s) · ${t.divisoes.map((d) => d.nome).join(", ")}`; }, valor: () => { const t = pr().treinoAtual; return !t ? "opcional" : !t.divisoes.length ? "começando" : `${t.divisoes.length} ${t.divisoes.length === 1 ? "treino" : "treinos"}`; } },
  { id: "preferencias", nm: "Preferências por músculo", icon: "swap", key: "preferencias", grupo: "treino", why: "Muda quais exercícios entram e em que aparelho.", resumo: () => `${Object.values(pr().prefs).filter((v) => v && v !== "tanto_faz").length} músculo(s) com preferência · formato ${ou(pr().dynamics)}`, valor: () => { const n = Object.values(pr().prefs).filter((v) => v && v !== "tanto_faz").length; return n ? `${n} ${n === 1 ? "músculo" : "músculos"}` : "tanto faz"; } },
  { id: "voce", nm: "Dados básicos", icon: "user", key: "voce", grupo: "voce", why: `Peso calcula a proteína. Sexo e idade também vão para o resumo que a sua IA lê. ${C.FRASE_CORPO_SAUDE}`, resumo: () => `${ou(pr().age, " anos")} · ${ou(pr().heightCm, " cm")} · ${ou(pr().weightKg, " kg")} · ${BODY.find((b) => b[0] === pr().bodyType)?.[1] ?? ""}`, valor: () => ou(pr().weightKg == null ? null : fmt(pr().weightKg!, 1), " kg") },
  { id: "mobilidade", nm: "Mobilidade", icon: "body", key: "mobilidade", grupo: "voce", why: "Tira os exercícios que doem ao agachar fundo ou levantar o braço.", resumo: () => `agachar ${pr().mobility.squat == null ? "—" : pr().mobility.squat ? "sem dor" : "com dor"} · braço acima da cabeça ${pr().mobility.overhead == null ? "—" : pr().mobility.overhead ? "sem dor" : "com dor"}`, valor: () => pr().mobility.squat === false || pr().mobility.overhead === false ? "com dor" : "sem dor" },
  { id: "ia", nm: "Sua IA", icon: "chat", grupo: "ia", why: "Qual IA você usa e como: conector, chave de API ou sem IA.", resumo: () => C.resumoCaminho(pr().ia).replace(/^Seu caminho: /, ""), valor: () => "" },
  { id: "claude", nm: "Como o Chat trabalha com você", icon: "chat", key: "claude", grupo: "ia", why: "Define o que ele muda sozinho, o tom e qual modelo responde cada pedido.", resumo: () => `${({ so_sugere: "só sugere", carga_sozinho: "carga sozinho, plano com aprovação", tudo: "tudo automático" } as Record<string, string>)[pr().autonomy]} · tom ${pr().tone}`, valor: () => `tom ${pr().tone}` },
];
const FORA: Bloco = { id: "comida", nm: "Comida e registro", icon: "food", grupo: "voce", why: "Define como você registra o que come (a tela Comida usa isto).", resumo: () => `registro ${ou(pr().diet.mode)} · ${ou(pr().diet.kcal, " kcal")} · ${ou(pr().diet.protein, " g")}`, valor: () => ({ zero: "só peso", leve: "leve", detalhado: "detalhado" } as Record<string, string>)[pr().diet.mode] ?? "—" };

// #105 saúde (opcional): só avisos que encaminham a um profissional; não muda o treino e não é diagnóstico
const SAUDE: [C.AvisoSaude, string][] = [["gestacao", "Gestação"], ["pos_parto", "Pós-parto"], ["red_s", "Baixa energia (RED-S)"]];
const toggleSaude = (v: C.AvisoSaude) => { const cur = pr().saude ?? []; pset("saude", C.AVISOS_SAUDE.filter((x) => (x === v ? !cur.includes(x) : cur.includes(x)))); };

function Corpo() {
  const p = pr();
  // #622 ao sair do bloco, uma vez: o peso, a altura ou a idade de antes estavam errados? (nunca a cada toque)
  const passos = useRef<Record<string, number[]>>({});
  useEffect(() => () => {
    const x = passos.current;
    // #652 o Preact desmonta o bloco antes dos campos: o número ainda aberto grava logo depois, e só então dá para perguntar
    void Promise.resolve().then(() => Object.keys(x).length ? import("../../lib/era-erro/index.tsx").then((m) => m.perguntarAoSair(x)) : undefined).catch(() => {});
  }, []);
  const mudar = (k: string, v: number) => {
    const antes = getPath(S.profile, k);
    pset(k, v);
    if (k === "age") rascunhoPP.prenderIdade(false); // #659 o campo só aceita 18 ou mais: responde a pergunta dos Primeiros passos
    if (typeof antes === "number" && antes !== v) (passos.current[k] ??= []).push(antes);
  };
  return <><Pendentes /><span class="f">Sexo</span><PSeg k="sex" label="Sexo" opts={[["m", "masculino"], ["f", "feminino"], ["n", "prefiro não dizer"]]} />
    <div class="pp-steppers"><div><span class="f">Idade</span><CampoNumero tipo="idade" rotulo="Idade" valor={p.age} onMuda={(v) => mudar("age", v)} /></div><div><span class="f">Altura</span><CampoNumero tipo="altura" rotulo="Altura" valor={p.heightCm} onMuda={(v) => mudar("heightCm", v)} /></div><div><span class="f">Peso</span><CampoNumero tipo="pesoCorporal" rotulo="Peso" valor={p.weightKg} onMuda={(v) => mudar("weightKg", v)} /></div></div>
    <div style="margin-top:16px"><span class="f">Como você se vê hoje</span><div class="opts two">{BODY.map(([v, l, d]) => <Opt key={v} on={p.bodyType === v} onClick={() => pset("bodyType", v)} title={l} desc={d}><IlustCorpo id={v} /></Opt>)}</div></div>
    <div style="margin-top:16px"><span class="f">Onde acumula gordura (pode marcar mais de um)</span><div class="chips">{C.FAT_WHERE.map((v) => <button type="button" key={v} class="chip tall" aria-pressed={p.fatWhere.includes(v)} onClick={() => ptoggle("fatWhere", v)}>{v}</button>)}</div></div>
    <div class="saude-perfil" role="group" aria-labelledby="saude-rotulo"><span class="f" id="saude-rotulo">Saúde (opcional, pode marcar mais de um)</span>
      <p class="small sub">Não marcar nada também vale. Serve só para avisar quando vale falar com um profissional de saúde: não muda o treino e não é diagnóstico.</p>
      <div class="chips">{SAUDE.map(([v, l]) => <button type="button" key={v} class="chip tall" aria-pressed={(p.saude ?? []).includes(v)} onClick={() => toggleSaude(v)}>{l}</button>)}</div>
      <div role="status" aria-live="polite">{C.avisosSaude(p.saude).map((a) => <div key={a} class="note"><Icon id="info" /><span>{a}</span></div>)}</div></div></>;
}

function Objetivo() {
  const p = pr(), g = p.goal, mt = g.metrics;
  return <><p class="goal">{g.statement}</p>
    <p class="small sub" style="margin-top:6px">Em {g.horizonWeeks} semanas: braço +{fmt(mt.bracoCm, 1)} cm · cintura {mt.cinturaCm ? (mt.cinturaCm > 0 ? "+" : "") + fmt(mt.cinturaCm, 1) + " cm" : "igual"} · peso {mt.pesoKg >= 0 ? "+" : ""}{fmt(mt.pesoKg, 1)} kg · 2×/músculo em {mt.aderenciaPct}% das semanas.</p>
    <div style="margin-top:16px"><span class="f">Um objetivo principal (sugere as prioridades e as metas; você ajusta depois)</span>
      {C.GOAL_INFO[g.id as C.GoalId] && <div class="note goal-muda" style="margin:8px 0 12px" role="status"><Icon id="target" /><span><b>O que muda no seu treino:</b> {C.GOAL_INFO[g.id as C.GoalId].muda}</span></div>}
      <div class="opts two">{GOALS.map((o) => <Opt key={o.id} on={g.id === o.id} title={o.nm} desc={o.desc} onClick={() => { escolherObjetivo(o.id, profileChanged); commit(); }}><IlustObjetivo id={o.id} /></Opt>)}</div></div>
    <div class="pp-steppers" style="margin-top:16px"><div><span class="f">Horizonte</span><PSeg k="goal.horizonWeeks" label="Horizonte" opts={[[8, "8 sem"], [12, "12 sem"], [16, "16 sem"]]} /></div>
      <div><span class="f">Braço</span><CampoNumero tipo="metaBraco" rotulo="Meta de braço" valor={mt.bracoCm} onMuda={(v) => pset("goal.metrics.bracoCm", v)} /></div><div><span class="f">Cintura</span><CampoNumero tipo="metaCintura" rotulo="Meta de cintura" valor={mt.cinturaCm} onMuda={(v) => pset("goal.metrics.cinturaCm", v)} /></div><div><span class="f">Peso</span><CampoNumero tipo="metaPeso" rotulo="Meta de peso" valor={mt.pesoKg} onMuda={(v) => pset("goal.metrics.pesoKg", v)} /></div></div></>;
}

function Experiencia() {
  const p = pr();
  const est = ["Incline_Dumbbell_Press", "Incline_Dumbbell_Curl", "Cable_Seated_Lateral_Raise", "Hack_Squat"].map((x) => ({ id: x, s: C.startLoad(x, p.remembered, EXB[x].r[1]) }));
  const anchor = (x: string) => { const r = p.remembered, i = r.findIndex((y) => y.exerciseId === x); if (i >= 0) r.splice(i, 1); else if (r.length < 4) { const [kg, reps] = ANCHOR_DEFAULT[x] ?? [20, 10]; r.push({ exerciseId: x, kg, reps, confidence: "aproximado" }); } else return toast("Até 4"); profileChanged(); commit(); };
  // #652 pelo exercício, não pela posição: o campo aberto grava ao sumir, e a lista pode já ter mudado
  const lembrada = (ex: string, campo: "kg" | "reps", v: number) => { const i = pr().remembered.findIndex((y) => y.exerciseId === ex); if (i >= 0) pset(`remembered.${i}.${campo}`, v); };
  return <><span class="f">Há quanto tempo treina</span><PSeg k="level" label="Experiência" opts={[[0, "nunca"], [1, "< 1 ano"], [2, "1–3 anos"], [3, "3+ anos"]]} />
    <div style="margin-top:16px"><span class="f">Cargas que você lembra (opcional, não precisa ser exato)</span><p class="small sub">Escolha até 4. O app estima o resto pela família do movimento e ajusta depois do 1º treino.</p>
      <div class="chips" style="margin-top:8px">{ANCHORS.map((x) => <button type="button" key={x} class="chip tall" aria-pressed={p.remembered.some((r) => r.exerciseId === x)} onClick={() => anchor(x)}>{EXB[x].nm}</button>)}</div>
      {p.remembered.map((r, i) => <div key={r.exerciseId} class="row wrapx" style="margin-top:10px;gap:var(--sp-1)"><b style="min-width:150px">{EXB[r.exerciseId].nm}</b><span class="row wrapx" style="gap:var(--sp-1)"><CampoNumero tipo="carga" passo={EXB[r.exerciseId].inc} rotulo={`Carga de ${EXB[r.exerciseId].nm}`} valor={r.kg} onMuda={(v) => lembrada(r.exerciseId, "kg", v)} /><span class="row" style="gap:var(--sp-1)"><span class="sub">×</span><CampoNumero tipo="reps" rotulo={`Repetições de ${EXB[r.exerciseId].nm}`} valor={r.reps} onMuda={(v) => lembrada(r.exerciseId, "reps", v)} /></span></span>
        <PSeg k={`remembered.${i}.confidence`} label="Certeza" opts={[["certeza", "certeza"], ["aproximado", "aprox."]]} /></div>)}
      <Cartao style="margin-top:12px;background:var(--sup-2)"><p class="kicker">Carga inicial estimada</p>{est.map(({ id: x, s }) => <div key={x} class="row between small" style="padding:4px 0"><span>{EXB[x].nm}</span><span class="num">{s.kg ? <><b>{fmt(s.kg, 1)} kg</b> × {EXB[x].r[1]}</> : "calibrar (sobrar 3 reps)"}</span></div>)}</Cartao></div></>;
}

// #558 (D-06) Onde treina: o lugar (academia, casa) e o que tem em casa. Saiu da antiga "Rotina da semana" para uma linha própria.
function Onde() {
  const p = pr();
  return <><span class="f">Onde você treina (pode marcar os dois)</span>
    <div class="chips">{([["academia", "Academia"], ["casa", "Casa"]] as [C.PlaceChoice, string][]).map(([k, nm]) => <button type="button" key={k} class="chip tall" aria-pressed={(p.places ?? []).includes(k)}
      onClick={() => { const a = (p.places ?? []).includes(k) ? p.places.filter((x) => x !== k) : [...(p.places ?? []), k]; if (!a.length) return toast("Escolha ao menos uma opção"); pset("places", C.PLACES.filter((x) => a.includes(x))); }}>{nm}</button>)}</div>
    <p class="tiny sub" style="margin:6px 0 16px">Os aparelhos de cada lugar ficam em <a class="link44 tx" href="#academias">Academias</a>.</p>
    <SeletorEquipamentos valor={p.equipamentos} temAcademia={S.gyms.length > 0} onMudar={(v) => pset("equipamentos", v)} /></>;
}

// #558 (D-06) Sua semana: as mesmas peças dos Primeiros passos (DiasAneis e o campo da duração, #481), o horário em Seg e o grupo
// "Como a semana anda" com Liga (semana flexível) e Menu (começa em). Marcar os dias acerta a meta da semana, como lá.
const HORAS: [string, string][] = [["manha", "Manhã"], ["almoco", "Almoço"], ["tarde", "Tarde"], ["noite", "Noite"]];
function SuaSemana() {
  const p = pr();
  const alternar = (d: string) => {
    pararPulso();
    const a = p.daysUsual.includes(d) ? p.daysUsual.filter((x) => x !== d) : [...p.daysUsual, d];
    p.daysUsual = C.DOWS.filter((x) => a.includes(x)); if (p.daysUsual.length) p.daysTarget = Math.min(7, p.daysUsual.length);
    profileChanged(); commit();
  };
  const inicio = DAYS_LONG.find((d) => d[0] === p.weekStart)?.[1].toLowerCase() ?? "segunda";
  return <div class="aj">
    <DiasAneis dias={p.daysUsual} onAlternar={alternar} />
    <div class="aj-campo"><span class="f">Duração do treino</span>
      <CampoNumero tipo="duracao" rotulo="Duração do treino" largo valor={p.minutes} onMuda={(v) => pset("minutes", v)} /></div>
    <div class="aj-campo"><span class="f" id="ss-hora">Horário que costuma treinar</span><PSeg k="hour" label="Horário que costuma treinar" opts={HORAS} /></div>
    <Grupo titulo="Como a semana anda" nota="Semana flexível: as séries de cada músculo viram um orçamento. Faltou? O app pergunta quantos dias ainda dá e redistribui, sempre buscando 2× por músculo. Compensatório só quando você pedir.">
      <LinhaUI icone="cycle" titulo="Semana flexível" sub="Treino em outro dia também vale" valor={<Liga ligado={p.flexWeek !== false} rotulo="Semana flexível" onMuda={(v) => pset("flexWeek", v)} />} />
      <LinhaUI icone="cal" titulo="Começa em" valor={<Menu rotulo="A semana começa em" itens={DAYS_LONG.map(([v, nm]) => ({ id: v, rotulo: nm, marcado: p.weekStart === v, onEscolher: () => pset("weekStart", v) }))}
        gatilho={(g) => <button type="button" class="aj-menu-b" {...g} aria-label={`A semana começa em: ${inicio}`}><span>{inicio}</span><Icon id="chevron-down" /></button>} />} />
    </Grupo>
  </div>;
}

function Preferencias() {
  const p = pr();
  return <><p class="small sub" style="margin-bottom:10px">Por músculo: o que você prefere quando há opção. Com a academia cheia, o app ainda pode desviar para o que estiver livre.</p>
    {C.MUSCULOS_DO_PLANO.map((m) => <div class="prefrow" key={m}><span class="small"><b>{mName(m)}</b></span><Seg label={`Preferência de ${mName(m)}`} opts={[["livre", "Livre"], ["maquina", "Máquina"], ["cabo", "Cabo"], ["tanto_faz", "Tanto faz"]]} value={p.prefs[m] ?? "tanto_faz"} onPick={(v) => pset(`prefs.${m}`, v)} /></div>)}
    <div style="margin-top:16px"><span class="f">Exercícios que você faz melhor (entram primeiro)</span>{p.priorities.map((m) => <label key={m} class="prefrow small"><span>{mName(m)}</span><select class="input" value={p.pinned[m] ?? ""} onChange={(e) => { const v = e.currentTarget.value; if (v) p.pinned[m] = v; else delete p.pinned[m]; profileChanged(); commit(); }}><option value="">automático</option>{C.EXERCISES.filter((e) => e.m === m).map((e) => <option key={e.id} value={e.id}>{e.nm}</option>)}</select></label>)}</div>
    <div style="margin-top:16px"><span class="f">Evitar</span><div class="chips">{["Barbell_Full_Squat", "Bent_Over_Barbell_Row", "Dips_-_Triceps_Version", "Pullups", "EZ-Bar_Skullcrusher", "Romanian_Deadlift", "Barbell_Bench_Press_-_Medium_Grip"].map((x) => <button type="button" key={x} class="chip tall" aria-pressed={p.avoid.includes(x)} onClick={() => ptoggle("avoid", x)}>{EXB[x].nm}</button>)}</div></div>
    <div class="row wrapx" style="gap:16px;margin-top:16px"><div><span class="f">Formato padrão</span><PSeg k="dynamics" label="Formato" opts={[["tradicional", "normal"], ["superserie", "superséries"], ["circuito", "circuito"]]} /></div>
      <div><span class="f">Academia cheia</span><PSeg k="crowdedStrategy" label="Academia cheia" opts={[["halteres", "ir de halteres"], ["reordenar", "mudar a ordem"], ["esperar", "esperar"]]} /></div></div></>;
}

const Mobilidade = () => <><div class="row wrapx" style="gap:16px"><div><span class="f">Agacha fundo sem dor?</span><PSeg k="mobility.squat" label="Agachar" opts={[[true, "sim"], [false, "não"]]} /></div><div><span class="f">Braço acima da cabeça sem dor?</span><PSeg k="mobility.overhead" label="Braço acima da cabeça" opts={[[true, "sim"], [false, "não"]]} /></div></div>
  <p class="small" style="margin-top:14px">Dores de hoje ficam no <a class="link44 tx" href="#corpo">mapa de dor</a>: <b>{S.pains.length}</b> ativa(s).</p></>;

function Chat() {
  return <><span class="f">Quanto o Chat pode mudar sozinho</span><PSeg k="autonomy" label="Autonomia" opts={[["so_sugere", "só sugere"], ["carga_sozinho", "carga sozinho, plano com aprovação"], ["tudo", "tudo"]]} />
    <div style="margin-top:16px"><span class="f">Modelo por tipo de pedido (economia × qualidade)</span>{CATS.map((c) => <div class="prefrow" key={c}><span class="small"><b>{c}</b></span><PSeg k={`tiers.${c}`} label={`Modelo de ${c}`} opts={[["haiku", "Haiku"], ["sonnet", "Sonnet"], ["opus", "Opus"]]} /></div>)}
      <p class="tiny sub" style="margin-top:8px">Haiku: registro e trocas simples · Sonnet: reorganizar o dia/semana · Opus: dor, revisão e novo bloco. Cada pedido pode trocar o modelo antes de enviar.</p></div>
    <div class="row wrapx" style="gap:16px;margin-top:16px"><div><span class="f">Tom</span><PSeg k="tone" label="Tom" opts={[["direto", "direto"], ["motivador", "motivador"], ["tecnico", "técnico"]]} /></div><div><span class="f">Revisão semanal</span><PSeg k="reviewTime" label="Revisão semanal" opts={[["dom20", "dom 20h"], ["seg7", "seg 7h"]]} /></div></div>
    <div class="note" style="margin-top:16px"><Icon id="info" /><span>Para escolher e ligar a sua IA, veja <a class="link44 tx nw" href="#perfil/ia">Perfil → Sua IA</a>.</span></div></>;
}

function Comida() {
  const d = pr().diet;
  return <><span class="f">Como registrar</span><PSeg k="diet.mode" label="Como registrar" opts={[["zero", "só peso"], ["leve", "leve (falar/escrever)"], ["detalhado", "detalhado"]]} />
    <div style="margin-top:16px"><span class="f">Um dia típico (fale ou escreva)</span><div class="row start" style="gap:10px"><Mic value={d.typical} onChange={(v) => { d.typical = v; profileChanged(); commit(); }} label="Falar o dia típico" />
      <textarea class="input" rows={3} aria-label="Dia típico" placeholder="café: pão com ovo · almoço: marmita arroz, feijão, frango · janta: o que tiver" value={d.typical} onInput={(e) => { d.typical = e.currentTarget.value; profileChanged(); }} /></div></div>
    <div style="margin-top:16px"><span class="f">Restrições</span><div class="chips">{["lactose", "glúten", "vegetariano", "não come peixe"].map((v) => <Chip key={v} on={d.restrictions.includes(v)} onClick={() => ptoggle("diet.restrictions", v)}>{v}</Chip>)}</div></div>
    <div style="margin-top:16px"><span class="f">Suplementos</span><div class="chips">{["whey", "creatina", "cafeína"].map((v) => <Chip key={v} on={d.supplements.includes(v)} onClick={() => ptoggle("diet.supplements", v)}>{v}</Chip>)}</div></div></>;
}

function Prioridades() {
  const onChange = () => { profileChanged(); commit(); };
  return <><SeletorGrupos onChange={onChange} />
    <details class="prio-lista"><summary>Modo avançado: escolher por subparte</summary>
      <p class="small sub" style="margin:8px 0">Aqui dá para separar, por exemplo, ombro lateral de ombro posterior. Vale o mesmo limite de 5 músculos.</p>
      <SeletorPrioridades onChange={onChange} /></details></>;
}

const CORPO_BLOCO: Record<string, () => any> = { "treino-atual": TreinoAtual, objetivo: Objetivo, prioridades: Prioridades, voce: Corpo, experiencia: Experiencia, rotina: SuaSemana, onde: Onde, preferencias: Preferencias, mobilidade: Mobilidade, claude: Chat, comida: Comida };

const Selo = ({ ok }: { ok: boolean }) => <Dica as="span" estado={ok ? "feito" : "atencao"}>{ok ? "completo" : "dá para melhorar"}</Dica>; // #432 estado em dica: ícone + palavra

/** Valor da Linha: o resumo curto; bloco incompleto mostra o que falta (ícone + palavra). */
const valorBloco = (b: Bloco, cp: C.Completeness) => b.key && !cp.blocks[b.key] ? <Dica as="span" estado="falta">falta</Dica> : b.valor() || undefined;
const GRUPOS: [Bloco["grupo"], string][] = [["treino", "Treino"], ["voce", "Você"], ["ia", "IA"]];

function Detalhe({ bloco, cp }: { bloco: Bloco; cp: C.Completeness }) {
  const Tela = CORPO_BLOCO[bloco.id];
  const nx = cp.next && cp.next.block !== bloco.id ? BLOCOS.find((b) => b.id === cp.next!.block) : null;
  const solto = bloco.id === "rotina"; // Sua semana já traz os próprios cartões (DiasAneis e o grupo): sem cartão por fora
  return <div class="aj">
    <div class="aj-tit">{bloco.key && <div class="row" style="justify-content:flex-end"><Selo ok={cp.blocks[bloco.key]} /></div>}
      <h1>{bloco.nm}</h1><p class="sub">{bloco.why}</p></div>
    {solto ? <div class={classePulso()}><Tela /></div> : <Cartao cls={classePulso()}><Tela /></Cartao>}
    {nx && cp.next && <Cartao marcado><p class="kicker">Próximo passo recomendado</p><p style="font-weight:700;margin-top:2px">{cp.next.cta}</p><p class="small sub">{cp.next.why}</p><Botao v="pri" style="margin-top:10px" href={`#perfil/${nx.id}`}>Ir agora<Icon id="arrow" /></Botao></Cartao>}
    <Botao cheio href="#perfil" onClick={(e) => { if (conferirCampos()) e.preventDefault(); }}><Icon id="check" />Concluir</Botao>
  </div>;
}

/** #653 A resposta de "Além do treino" como a linha mostra. */
const cuidarTexto = (v: readonly C.Acompanhar[] | null | undefined) => !v ? "—" : !v.length ? "Só o treino"
  : v.map((x, i) => (i ? C.ACOMPANHAR[x].toLowerCase() : C.ACOMPANHAR[x])).join(", ");

export default function Perfil({ route }: { route: Route }) {
  ensureBaseline();
  const cp = C.profileCompleteness(S.profile);
  if (route.parts[0] === "ia") return <SuaIa route={route} />;
  const todos = [...BLOCOS, FORA];
  const id = route.parts[0], aberto = todos.find((b) => b.id === id && CORPO_BLOCO[b.id]);
  // computador sem bloco escolhido: o detalhe mostra o próximo passo (ou Sua semana), nunca um buraco
  const padrao = BLOCOS.find((b) => b.id === cp.next?.block) ?? BLOCOS.find((b) => b.id === "rotina")!;
  const bloco = aberto ?? padrao;
  const porClaude = S.profile.meta?.filledBy === "claude" && !S.profile.meta.confirmed;
  const nx = cp.next ? BLOCOS.find((b) => b.id === cp.next!.block) : null;
  const ok = cp.badge === "completo";
  const linha = (b: Bloco) => <LinhaUI key={b.id} href={`#perfil/${b.id}`} atual={b.id === bloco.id} icone={b.icon} titulo={b.nm} valor={valorBloco(b, cp)} />;
  return <div class="perfil-md-raiz" data-detalhe={aberto ? "1" : "0"}>
    <div class="mestre-detalhe perfil-md">
      <div class="perfil-lista aj">
        <div class="aj-tit"><h1>Perfil de treino</h1><p class="sub">O que o treino sabe sobre você. Edite quando quiser.</p></div>
        {porClaude && <div class="note"><Icon id="chat" /><span style="flex:1">Preenchido pelo Chat. Confira os blocos abaixo.</span>
          <Botao onClick={() => { S.profile.meta = { ...S.profile.meta, filledBy: "claude", confirmed: true }; profileChanged(); commit(); toast("Perfil confirmado"); }}>Está certo</Botao></div>}
        <Cartao tag="section" cls="perfil-obj" data-destaque aria-label="Objetivo">
          <p class="kicker">Objetivo</p>
          <p class="goal">{S.profile.goal.statement}</p>
          <p class="small sub">{C.planSentence(S.profile)}</p>
          <Dica estado={ok ? "feito" : "atencao"}><span class="num">{cp.done} de {cp.total}</span> blocos completos</Dica>
          {nx && cp.next && <Botao v="texto" cls="perfil-prox" href={`#perfil/${nx.id}`}>{cp.next.cta}<Icon id="arrow" /></Botao>}
        </Cartao>
        {GRUPOS.map(([g, nm]) => <Grupo key={g} titulo={nm} nav>{BLOCOS.filter((b) => b.grupo === g).map(linha)}
          {g === "voce" && <>{linha(FORA)}
            <LinhaUI href="#primeiros-passos/barreira" icone="clock" titulo="O que atrapalha" valor={S.profile.barreira ? C.BARREIRAS[S.profile.barreira] : "—"} />
            <LinhaUI href="#primeiros-passos/acompanhar" icone="target" titulo="Além do treino" valor={cuidarTexto(S.profile.acompanhar)} />
            <LinhaUI href="#corpo" icone="body" titulo="Corpo e dores" valor={S.pains.length ? `${S.pains.length} ${S.pains.length === 1 ? "ativa" : "ativas"}` : "nenhuma"} />
            <LinhaUI href="#academias" icone="gym" titulo="Academias" valor={S.gyms.length ? String(S.gyms.length) : undefined} /></>}
        </Grupo>)}
        <Botao cheio href="#primeiros-passos/0"><Icon id="spark" />Responder de novo, passo a passo</Botao>
        <p class="small sub" style="text-align:center;margin:-8px 0 0">Suas respostas atuais já vêm preenchidas.</p>
      </div>
      <div class="perfil-detalhe"><Detalhe bloco={bloco} cp={cp} /></div>
    </div>
  </div>;
}
