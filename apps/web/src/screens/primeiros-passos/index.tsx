// Primeiros passos adaptativos (#480 regra, #481 tela, preview D-06 Parte A): uma pergunta por tela, no caminho que o core monta
// das respostas (caminhoPP/passoSeguinte/passoAnterior/progressoPP). A tela não decide nada: pede o passo seguinte, a trava e os textos.
// #71 Começa vazio (nada marcado, nem do cadastro: ele aparece como sugestão) e salva ao responder: cada toque grava o rascunho no
// aparelho e, logo depois, faz PATCH /api/profile só com os campos daquele passo (fila offline se sem sinal). Continuar, Voltar e
// Pular gravam na hora. Voltar, recarregar e reabrir mostram o que já foi respondido.
// Rota por id (#primeiros-passos/objetivo); o número antigo (#primeiros-passos/4) ainda abre o passo certo (passoDaRota).
// `contaNova` (abertura no caminho) = Primeiros passos ainda pendentes na conta (S.onboarding ≠ "concluido"): quem já pulou e volta por
// "Montar meu primeiro treino" ou pelo Perfil não vê o acolhimento de novo.
import { useEffect, useState, useRef } from "preact/hooks";
import { C, S, calc, commit, mesclarRascunho, perfilSync, rascunhoPP, today } from "../../lib/store/index.ts";
import { Pendentes } from "../../lib/conflito/index.tsx";
import { computePlan, profileChanged } from "../../lib/store/regras.ts";
import { HttpError, SERVER, api, ehContaEmRevisao, queue, send } from "../../lib/api/index.ts";
import { SEM_REDE, erroHumano } from "../../lib/aviso/texto.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { go, href, replace } from "../../lib/roteador/index.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { setSubPriorities } from "../../lib/prioridades/index.tsx";
import { SeletorGrupos } from "../../lib/mapa-corpo/index.tsx";
import { BODY, DIET, GOALS, LEVELS, LIM } from "../../lib/perfil-dados.ts";
import { DEFAULT_GYMS } from "../../lib/store/index.ts";
import { ConfirmaIdade } from "../../lib/ui/confirma-idade.tsx";
import { limparDispensaCheckup } from "../../lib/faixa-checkup/index.tsx";
import { lsGet, lsSet, setPath } from "../../lib/util.ts";
import { adotarSemana, garantirSemana, lerSemana } from "../semana/estado.ts";
import { AvisoSemAcademia } from "../semana/aviso-sem-academia.tsx";
import { classePulso, pararPulso } from "../../lib/pulso/index.ts";
import { TelaIa, TelaIaAcesso } from "./ia.tsx";
import { mostrarTutorialInstalar } from "@ciclo/core";
import { EQUIPAMENTOS_CASA } from "@ciclo/core/equipamentos-casa";
import { appInstalado } from "../entrar/instalar-evento.ts";
import { alternarEquipamento } from "../perfil/equipamentos.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { Escolha, GrupoEscolha } from "../../lib/ui/escolha.tsx";
import { TopoPassos } from "../../lib/ui/topo-passos.tsx";
import { DiasAneis } from "../../lib/aneis/dias-aneis.tsx";
import { CenaDaVez, Reacao, ReacaoCurta, VARIAS, carregarCenas, chaveDaReacao, cenasDaIda, focarTitulo, manterAVista, mostrarIdade } from "./ritmo.tsx";
import { RITMO_PECA } from "../../lib/ritmo-pp.ts";
import "./pp.css";

const KEY = "ciclo:pp";
/** `step`: id do passo aberto por último (o número antigo vira id). `semDor`: tocou em "Nenhuma dor" (sem isso, nada aparece marcado). `musculos`: o passo já foi aberto. */
const pp = (() => {
  const s = lsGet<{ step?: unknown; semDor?: boolean; musculos?: boolean }>(KEY, {});
  const step = typeof s.step === "number" ? (s.step > 0 ? C.PASSOS_PP[s.step] ?? "" : "") : typeof s.step === "string" ? s.step : "";
  return { step: step as string, semDor: !!s.semDor, musculos: !!s.musculos };
})();
const savePP = () => lsSet(KEY, pp);

/** Conta nova = Primeiros passos pendentes (com servidor). É o `contaNova` do caminho: abre com o acolhimento e cria os lugares. */
const novaConta = () => SERVER && S.onboarding !== "concluido";
const ctxPP = (): C.CtxPP => ({ contaNova: novaConta(), semDor: pp.semDor, viuMusculos: pp.musculos });

// ---------- salvar a cada resposta ----------
let salvo: "" | "salvando" | "salvo" | "aparelho" = "";
let timer: ReturnType<typeof setTimeout> | undefined, pendente: string | null = null;
const MSG_GENERICA = "Não deu para salvar agora. Tente de novo.";
/** Mensagem para a pessoa: a do servidor só quando ele já manda texto humano (perfil_invalido); nunca o texto técnico. */
export const mensagemErro = (e: unknown) => (e instanceof HttpError && (e.data as { code?: string } | null)?.code === "perfil_invalido" ? e.message : MSG_GENERICA);

/** #630 Conta que já concluiu e voltou aos dados básicos: por onde peso, altura e idade passaram, do salvo ao que foi enviado. */
const visita: Partial<Record<C.CampoCopiado, number[]>> = {};
const CAMPOS = Object.values(C.CAMPO_DO_PERFIL);
const esperaDe = (data: object) => rascunhoPP.espera(CAMPOS.filter((k) => k in data));
function useEraErro() {
  const [ligado] = useState(() => {
    if (!SERVER || S.onboarding !== "concluido") return false; // pendente: a resposta é rascunho e o servidor já a substitui
    for (const k of Object.values(C.CAMPO_DO_PERFIL)) { const v = S.profile[k]; visita[k] ??= typeof v === "number" ? [v] : []; }
    return true;
  });
  useEffect(() => () => {
    if (!ligado) return;
    if (pendente === "corpo") void salvarPasso("corpo"); // saiu antes do debounce
    if (idadePendente.presa) return; // #565 a pergunta da idade vem antes: fica para a próxima saída
    const passos = { ...visita };
    for (const k of Object.values(C.CAMPO_DO_PERFIL)) delete visita[k];
    void import("../../lib/era-erro/index.tsx").then((m) => m.perguntarAoSair(passos)).catch(() => {});
  }, []);
}

/** Grava o passo agora (Continuar, Voltar, Pular). Não trava a navegação: o PATCH segue em segundo plano (ou na fila).
 *  #565 com a pergunta da idade aberta nada sai do aparelho: o passo espera (`idadePendente.passos`) e vai junto depois. */
export function salvarPasso(passo: string): Promise<void> {
  clearTimeout(timer); pendente = null;
  const { presa, passos } = idadePendente;
  passos.add(passo);
  const data = [...passos].reduce((a, p) => ({ ...a, ...C.patchDoPasso(p, S.profile) }), {} as Record<string, unknown>);
  if (presa) { if (Object.keys(data).length) rascunhoPP.gravar(data); return Promise.resolve(); }
  passos.clear();
  // #635 vai o rascunho inteiro: o que ficou sem enviar (pergunta da idade aberta e app recarregado) sai junto deste passo
  const tudo = mesclarRascunho(rascunhoPP.ler(), data);
  if (!Object.keys(tudo).length || !SERVER) return Promise.resolve();
  rascunhoPP.gravar(data);
  // #630 peso, altura e idade: só vai o que a pessoa mudou (o resto já está salvo) e o que não espera a escolha dela
  for (const k of CAMPOS) {
    if (!(k in tudo)) continue;
    const espera = perfilSync.abertos?.some((c) => c.campo === k && c.digitado === tudo[k]);
    if (!espera && (tudo[k] ?? null) !== (perfilSync.de?.[k] ?? null)) continue;
    delete tudo[k];
    if (!espera) rascunhoPP.remover(k);
  }
  if (!Object.keys(tudo).length) return Promise.resolve();
  const enviado = JSON.stringify(rascunhoPP.ler());
  for (const [k, v] of Object.entries(visita)) if (typeof tudo[k] === "number") v.push(tudo[k]);
  salvo = "salvando"; commit();
  const de = perfilSync.de;
  perfilSync.de = { ...de, ...tudo };
  return send<{ conflitos?: C.Conflito[] }>("PATCH", "/api/profile", { data: tudo, de, espera: esperaDe(tudo) }).then((r) => {
    const offline = queue.length > 0;
    for (const c of r?.conflitos ?? []) visita[c.campo] &&= []; // #630 quem pergunta é a folha do conflito
    // o servidor já tem tudo o que estava no aparelho (#630 menos o que ele recusou: fica até a pessoa decidir)
    if (!offline && !r?.conflitos && !perfilSync.abertos?.length && JSON.stringify(rascunhoPP.ler()) === enviado) rascunhoPP.limpar();
    // #630 senão, o que saiu (gravado ou na fila) não fica no rascunho; redigitado no meio, fica partindo do que saiu
    else for (const k of CAMPOS) if (k in tudo && !r?.conflitos?.some((c) => c.campo === k)) {
      const v = rascunhoPP.ler()[k];
      rascunhoPP.remover(k);
      if (v !== undefined && v !== tudo[k]) rascunhoPP.gravar({ [k]: v });
    }
    salvo = offline ? "aparelho" : "salvo"; commit();
  }).catch(() => { salvo = ""; commit(); }); // erro HTTP: o toast já mostrou o texto humano; o rascunho segue no aparelho
}
/** Uma resposta mudou: fica no aparelho na hora e vai ao servidor logo depois (debounce). */
function mudou(passo: string) {
  pararPulso();
  profileChanged(false);
  if (SERVER) rascunhoPP.gravar(C.patchDoPasso(passo, S.profile));
  commit();
  clearTimeout(timer); pendente = passo;
  const conta = S.account?.id;
  timer = setTimeout(() => { if (pendente && conta === S.account?.id) void salvarPasso(pendente); }, 700);
}
const Salvo = () => perfilSync.abertos?.length ? <Pendentes /> : <p class="small sub pp-salvo" role="status" aria-live="polite">{salvo === "salvando" ? "Salvando…"
  : salvo === "aparelho" ? "Salvo no aparelho; envia quando voltar o sinal" : <><Icon id="check" />Rascunho salvo · muda depois no Perfil</>}</p>;

type PropsTela = { tentou: boolean; ir: (id: string) => void };

// ---------- abertura ----------
const ABERTURA: [string, string][] = [["target", "Seu objetivo, o que atrapalha e há quanto tempo você treina"], ["cal", "Onde e em quais dias você treina"], ["spark", "O que mais quer cuidar e se você usa IA"], ["body", "Músculos, dores e dados básicos"]];
function Abertura() {
  const total = C.caminhoPP(S.profile, ctxPP()).length;
  return <><ul class="pp-dicas">{ABERTURA.map(([i, t]) => <li key={i}><Icon id={i} /><span>{t}</span></li>)}</ul>
    <Dica estado="info" cls="pp-dica">Cerca de 3 minutos · {Math.max(1, total - 2)} perguntas curtas. O rascunho fica salvo neste aparelho e na sua conta a cada toque.</Dica></>;
}

// ---------- objetivo ----------
const FRASES_PADRAO = new Set(GOALS.map((g) => g.statement));
const VISIVEIS = 5;
/** Escolher o objetivo: frase e metas iniciais. A frase escrita pela pessoa fica; as prioridades NÃO mudam (o preset é só sugestão). */
function escolherObjetivo(id: string) {
  const d = C.goalDefaults(id), g = S.profile.goal;
  const escrita = !!g.statement && !FRASES_PADRAO.has(g.statement);
  Object.assign(g, { id: d.id, statement: escrita ? g.statement : d.statement, horizonWeeks: d.horizonWeeks, metrics: d.metrics });
  if (d.id === "retorno") g.since = today; else delete g.since;
  mudou("objetivo");
}
function Objetivo() {
  const [mais, setMais] = useState(false);
  const g = S.profile.goal, todos = mais || GOALS.findIndex((o) => o.id === g.id) >= VISIVEIS;
  return <><GrupoEscolha rotulo="Objetivo">{(todos ? GOALS : GOALS.slice(0, VISIVEIS)).map((o) =>
      <Escolha key={o.id} on={g.id === o.id} titulo={o.nm} sub={o.desc} onClick={() => escolherObjetivo(o.id)} />)}</GrupoEscolha>
    {!todos && GOALS.length > VISIVEIS && <Botao v="texto" cls="pp-mais" onClick={() => setMais(true)}><Lucide nome="chevron-down" tam={20} />Ver mais {GOALS.length - VISIVEIS} objetivos</Botao>}</>;
}

// ---------- #653 as duas perguntas gerais (opcionais, um toque) ----------
const Barreira = () => <GrupoEscolha rotulo="O que mais atrapalha">{(Object.entries(C.BARREIRAS) as [C.Barreira, string][]).map(([v, nm]) =>
  <Escolha key={v} on={S.profile.barreira === v} titulo={nm} onClick={() => { S.profile.barreira = S.profile.barreira === v ? null : v; mudou("barreira"); }} />)}</GrupoEscolha>;
function Acompanhar() {
  const v = S.profile.acompanhar;
  const marcar = (lista: C.Acompanhar[] | null) => { S.profile.acompanhar = lista && (Object.keys(C.ACOMPANHAR) as C.Acompanhar[]).filter((x) => lista.includes(x)); mudou("acompanhar"); };
  const tirar = (k: C.Acompanhar) => { const resto = v!.filter((x) => x !== k); marcar(resto.length ? resto : null); }; // nada marcado = sem resposta
  return <GrupoEscolha tipo="checkbox" rotulo="O que você quer cuidar (pode marcar várias)">{(Object.entries(C.ACOMPANHAR) as [C.Acompanhar, string][]).map(([k, nm]) => {
      const on = !!v?.includes(k);
      return <Escolha key={k} tipo="checkbox" on={on} titulo={nm} onClick={() => (on ? tirar(k) : marcar([...(v ?? []), k]))} />;
    })}<Escolha tipo="checkbox" on={!!v && !v.length} titulo="Só o treino por enquanto" onClick={() => marcar(v && !v.length ? null : [])} /></GrupoEscolha>;
}

// ---------- músculos ----------
/** Sugestão do objetivo: chips tracejados (não marcados) e "Usar a sugestão". */
function Sugestao() {
  const preset = C.goalPreset(S.profile.goal?.id ?? ""), grupos = C.groupsOfSubs(preset);
  if (!grupos.length || (S.profile.subPriorities ?? []).length) return null;
  return <div class="pp-sug" role="group" aria-label="Sugestão para o seu objetivo">
    <span class="small sub">Sugestão para o seu objetivo: {grupos.map((gr, i) => <span key={gr} class="sug">{i ? ", " : ""}{C.priorityGroups[gr].nm}</span>)}</span>
    <Botao v="texto" cls="pp-sug-b" onClick={() => setSubPriorities(preset, () => mudou("musculos"))}><Icon id="check" />Usar a sugestão</Botao>
  </div>;
}
const Prioridades = () => <><Sugestao /><SeletorGrupos onChange={() => mudou("musculos")} /></>;

// ---------- onde (e casa, que saiu do caminho e abre no próprio link) ----------
const LUGARES: [C.PlaceChoice, string, string, string][] = [["academia", "Academia", "máquinas, polias e halteres", "gym"], ["casa", "Casa", "peso do corpo ou o que você tiver", "home"]];
/** Conta nova: a resposta vira o(s) lugar(es). A academia sai com os aparelhos mais comuns (ajusta depois em Academias); a Casa,
 *  só com o que a pessoa informou de equipamento (sem nada = peso do corpo; depois ela ajusta em Academias). */
function aplicarLugares(places: readonly string[]) {
  const acad = places.includes("academia"), casa = places.includes("casa");
  const mk = (id: string, name: string, kind: C.PlaceKind, equipment: readonly string[]) => ({ id, name, kind, equipment: [...equipment], busyHours: [] as string[] });
  const gs = [...(acad ? [mk("acad1", "Academia 1", "academia", DEFAULT_GYMS[0].equipment)] : []), ...(casa ? [mk("casa", "Casa", "casa", C.equipamentoSemAcademia(S.profile))] : [])];
  if (!gs.length) return;
  S.gyms = gs; S.ui.gymId = gs[0].id; S.ui.gymTab = gs[0].id;
  S.profile.dayGym = Object.fromEntries(C.DOWS.map((d) => [d, acad && casa && (d === "sab" || d === "dom") ? "casa" : gs[0].id]));
}
function Onde() {
  const places = S.profile.places ?? [];
  const toggle = (k: C.PlaceChoice) => {
    const a = places.includes(k) ? places.filter((x) => x !== k) : [...places, k];
    if (!a.length) return toast("Escolha ao menos uma opção");
    S.profile.places = C.PLACES.filter((x) => a.includes(x));
    if (novaConta()) aplicarLugares(S.profile.places);
    mudou("onde");
  };
  return <><GrupoEscolha tipo="checkbox" rotulo="Onde você treina (pode marcar os dois)">{LUGARES.map(([k, nm, d, ic]) =>
      <Escolha key={k} tipo="checkbox" icone={ic} on={places.includes(k)} titulo={nm} sub={d} onClick={() => toggle(k)} />)}</GrupoEscolha>
    {!novaConta() && S.gyms.length > 0 && <p class="small sub pp-muda">Seus lugares ficam como estão ({S.gyms.map((x) => x.name).join(", ")}). Para mexer nos aparelhos, use <a class="link44 tx" href="#academias">Academias</a>.</p>}</>;
}
function Casa() {
  const v = S.profile.equipamentos ?? [], n = v.length;
  const alternar = (id: string) => { S.profile.equipamentos = alternarEquipamento(v, id); if (novaConta()) aplicarLugares(S.profile.places ?? []); mudou("casa"); };
  return <><div class="pp-chips pp-chips-2" role="group" aria-label="O que você tem em casa">{EQUIPAMENTOS_CASA.map((id) => {
      const on = v.includes(id);
      return <button type="button" key={id} class="chip tall pp-chip" aria-pressed={on} onClick={() => alternar(id)}>{on && <Icon id="check" />}<span>{C.EQUIPMENT_BY_ID[id]?.nm ?? id}</span></button>;
    })}</div>
    <Dica estado="info" cls="pp-dica">{n ? `${n} ${n === 1 ? "marcado" : "marcados"}. Dá para ajustar depois ${novaConta() ? "em Academias, no lugar Casa" : "no Perfil"}.` : "Nada marcado: o treino usa o peso do corpo."}</Dica></>;
}

// ---------- rotina e experiência ----------
function Rotina({ tentou }: PropsTela) {
  const pr = S.profile;
  const alternar = (d: string) => {
    const a = pr.daysUsual.includes(d) ? pr.daysUsual.filter((x) => x !== d) : [...pr.daysUsual, d];
    pr.daysUsual = C.DOWS.filter((x) => a.includes(x)); pr.daysTarget = pr.daysUsual.length ? Math.min(7, pr.daysUsual.length) : null; mudou("rotina");
  };
  return <><DiasAneis dias={pr.daysUsual} onAlternar={alternar} falta={tentou && !pr.daysUsual.length} />
    <div class="pp-campo"><span class="pp-rot">Duração do treino</span>
      <div class={`pp-duracao${tentou && pr.minutes == null ? " falta" : ""}`}><CampoNumero tipo="duracao" rotulo="Duração do treino" largo valor={pr.minutes} onMuda={(v) => { pr.minutes = v; mudou("rotina"); }} /></div></div></>;
}
const Experiencia = () => <GrupoEscolha rotulo="Há quanto tempo você treina">{LEVELS.map(([v, nm, d]) =>
  <Escolha key={v} on={S.profile.level === v} titulo={nm} sub={d} onClick={() => { S.profile.level = v as 0 | 1 | 2 | 3; mudou("experiencia"); }} />)}</GrupoEscolha>;

// ---------- dores ----------
/** As articulações por parte do corpo (ombro, escápula…): o lado é perguntado no cartão, nunca escolhido pela pessoa sem tocar. */
const BASES = (() => {
  const m = new Map<string, { base: string; nome: string; lados: boolean }>();
  for (const r of C.PAIN_ARTICULACOES) { const b = m.get(r.base); if (b) b.lados ||= !!r.lado; else m.set(r.base, { base: r.base, nome: r.nome.split(" / ")[0], lados: !!r.lado }); }
  return [...m.values()];
})();
/** Partes com lado tocadas que ainda esperam o lado (nada vai ao servidor antes). */
const semLado = new Set<string>();
type Dor = { id: string; region: string; intensity: number };
const doresDa = (base: string): Dor[] => S.pains.filter((p: Dor) => C.REGION_BY_ID[p.region]?.base === base);
function resolvePain(region: string) {
  const p = S.pains.find((x) => x.region === region); if (!p) return;
  S.pains = S.pains.filter((x) => x.region !== region);
  send("POST", `/api/pains/${p.id}/resolve`).catch(() => {});
}
function addPainQuick(region: string, intensity = 2) {
  const row = { id: String(crypto.randomUUID()), created_at: Date.now(), region, intensity };
  S.pains = S.pains.filter((x) => x.region !== region).concat(row);
  pp.semDor = false; savePP();
  send<{ id: string }>("POST", "/api/pains", { region, intensity }).then((r) => { if (r?.id) row.id = r.id; }).catch(() => {});
}
const ladoDe = (ps: Dor[]): "e" | "d" | "ambos" | null => {
  const l = new Set(ps.map((p) => C.REGION_BY_ID[p.region]?.lado));
  return l.has("e") && l.has("d") ? "ambos" : l.has("e") ? "e" : l.has("d") ? "d" : null;
};
const NOME_LADO = { e: " · lado esquerdo", d: " · lado direito", ambos: " · os dois lados" };
function Dores() {
  const fim = () => { pararPulso(); commit(); };
  const travado = () => { const t = tentouSemIdade(); if (t) toast(travaIdade()); return t; }; // #565 dor vai direto ao servidor: espera a idade
  const alternar = (b: (typeof BASES)[number]) => {
    if (travado()) return;
    const ps = doresDa(b.base);
    if (ps.length || semLado.has(b.base)) { ps.forEach((p) => resolvePain(p.region)); semLado.delete(b.base); }
    else if (b.lados) { semLado.add(b.base); pp.semDor = false; savePP(); }
    else addPainQuick(b.base);
    fim();
  };
  const escolherLado = (base: string, lado: "e" | "d" | "ambos") => {
    if (travado()) return;
    const ps = doresDa(base), int = ps[0]?.intensity ?? 2, quer = lado === "ambos" ? ["e", "d"] : [lado];
    for (const s of ["e", "d"]) { const r = `${base}_${s}`, tem = ps.some((p) => p.region === r); if (tem && !quer.includes(s)) resolvePain(r); else if (!tem && quer.includes(s)) addPainQuick(r, int); }
    semLado.delete(base); fim();
  };
  const intensidade = (base: string, v: number) => { if (travado()) return; for (const p of doresDa(base)) { p.intensity = v; send("POST", "/api/pains", { region: p.region, intensity: v }).catch(() => {}); } fim(); };
  const nenhuma = () => { if (travado()) return; [...S.pains].forEach((p) => resolvePain(p.region)); semLado.clear(); pp.semDor = true; savePP(); fim(); };
  const abertas = BASES.filter((b) => doresDa(b.base).length || semLado.has(b.base));
  return <><GrupoEscolha tipo="checkbox" rotulo="Nenhuma dor"><Escolha tipo="checkbox" on={pp.semDor && !S.pains.length && !semLado.size} titulo="Nenhuma dor" sub="dá para marcar depois em Corpo e dores" onClick={nenhuma} /></GrupoEscolha>
    <p class="pp-rot pp-rot-sep" id="pp-onde-doi">Ou toque onde dói ou incomoda</p>
    <div class="pp-chips" role="group" aria-labelledby="pp-onde-doi">{BASES.map((b) => {
      const on = !!doresDa(b.base).length || semLado.has(b.base);
      return <button type="button" key={b.base} class="chip tall pp-chip" aria-pressed={on} onClick={() => alternar(b)}>{on && <Icon id="check" />}<span>{b.nome}</span></button>;
    })}</div>
    {abertas.map((b) => {
      const ps = doresDa(b.base), lado = ladoDe(ps);
      return <Cartao key={b.base} tag="section" cls="pp-dor" aria-label={b.nome}><p class="pp-dor-t"><b>{b.nome}{lado ? NOME_LADO[lado] : ""}</b></p>
        {b.lados && <div class="pp-campo"><span class="pp-rot">Lado</span><Seg opts={[["e", "Esquerdo"], ["d", "Direito"], ["ambos", "Os dois"]] as ["e" | "d" | "ambos", string][]} value={lado} onPick={(v) => escolherLado(b.base, v)} label={`Lado: ${b.nome}`} /></div>}
        {ps.length > 0 && <div class="pp-campo"><span class="pp-rot">Intensidade</span><Seg opts={[[1, "Leve"], [2, "Média"], [3, "Forte"]]} value={ps[0].intensity} onPick={(v) => intensidade(b.base, v)} label={`Intensidade: ${b.nome}`} /></div>}
      </Cartao>;
    })}
    {S.pains.some((p) => p.intensity >= 3) && <Dica estado="atencao" role="note" cls="pp-dica">{C.AVISO_DOR_FORTE_PP}</Dica>}</>;
}

// ---------- corpo ----------
/** #565 idade de menor digitada e sem resposta: trava Continuar, Pular e Gerar até a pessoa digitar 18 ou mais ou confirmar. #659 ao
 *  sair do campo ou tentar avançar, o aparelho guarda só que a pergunta está aberta (recarregar não a tira). `txt`, o que volta ao campo se o passo for reaberto, é a
 *  idade digitada: só em memória e só desta conta, nunca no aparelho nem no servidor. */
const digitada = { conta: "", txt: "" };
export const idadePendente = {
  get presa() { return rascunhoPP.idadePresa(); },
  set presa(v: boolean) { rascunhoPP.prenderIdade(v); },
  get txt() { return digitada.conta === (S.account?.id ?? "") ? digitada.txt : ""; },
  set txt(txt: string) { Object.assign(digitada, { conta: S.account?.id ?? "", txt }); },
  passos: new Set<string>(),
};
/** Com o campo vazio (corrigiu, ou recarregou o app) não há o que confirmar: a dica pede a idade. */
const travaIdade = () => (idadePendente.txt.trim() ? `Confirme a sua idade ou corrija para ${C.IDADE_MINIMA} ou mais.` : "Informe a sua idade para continuar.");
/** #659 A trava na hora do toque (outra aba pode ter marcado depois do último desenho). Tentar avançar marca o aparelho. */
function tentouSemIdade(): boolean {
  if (!SERVER || !idadePendente.presa) return false;
  rascunhoPP.marcarIdade(true);
  return true;
}
/** Idade, altura e peso: campo de número, vazio até a pessoa digitar. Valor fora do limite não grava (avisa embaixo). */
function Numero({ k, rotulo, unidade, decimal }: { k: "age" | "heightCm" | "weightKg"; rotulo: string; unidade: string; decimal?: boolean }) {
  const [lo, hi] = LIM[k], v = S.profile[k];
  const presa = () => k === "age" && idadePendente.presa;
  const [txt, setTxt] = useState(presa() ? idadePendente.txt : v == null ? "" : String(v).replace(".", ","));
  useEffect(() => { if (!presa() && v != null && Number(txt.replace(",", ".")) !== v) setTxt(String(v).replace(".", ",")); }, [v]);
  // #481 idade abaixo de 18: a resposta não some em silêncio. A idade antiga sai do perfil na hora (só no aparelho). #565 a idade
  // menor fica só neste campo até a pessoa confirmar: nada vai ao rascunho nem ao servidor antes do "Sim".
  const [saiu, setSaiu] = useState(false);
  // #659 saiu do campo (ou do passo) sem responder: a marca fica no aparelho. Confirmada, não volta a marcar
  const confirmada = useRef(false);
  const marcar = () => { if (presa() && SERVER && !confirmada.current) rascunhoPP.marcarIdade(true); };
  useEffect(() => marcar, []);
  const campo = useRef<HTMLInputElement>(null);
  const n = Number(txt.replace(",", ".")), ehMenor = (x: number) => k === "age" && Number.isFinite(x) && x > 0 && x < C.IDADE_MINIMA;
  const menor = ehMenor(n), fora = menor || (txt.trim() !== "" && !(Number.isFinite(n) && n >= lo && n <= hi));
  // com 2 dígitos já é a idade inteira; com 1 ("2" de "25"), só depois de sair do campo
  const confirmar = SERVER && menor && n >= 1 && (saiu || txt.trim().length >= 2);
  // #659 a pergunta abriu com o campo em uso: os botões dela não ficam atrás do rodapé (reabrir o passo não rola)
  const abriu = useRef(confirmar);
  useEffect(() => { if (confirmar && !abriu.current) mostrarIdade(campo.current); abriu.current = confirmar; }, [confirmar]);
  const onInput = (e: Event) => {
    const t = (e.currentTarget as HTMLInputElement).value; setTxt(t); setSaiu(false);
    const x = Number(t.replace(",", "."));
    if (k === "age" && SERVER) {
      if (ehMenor(x)) idadePendente.presa = true; else if (x >= C.IDADE_MINIMA) { idadePendente.presa = false; completarConta(S.profile.sex ?? ""); }
      idadePendente.txt = t; commit();
    }
    if (t.trim() === "") { S.profile[k] = null; mudou("corpo"); }
    else if (Number.isFinite(x) && x >= lo && x <= hi) { S.profile[k] = decimal ? Math.round(x * 10) / 10 : Math.round(x); mudou("corpo"); }
    else if (ehMenor(x) && S.profile[k] != null) { S.profile[k] = null; rascunhoPP.remover(k); commit(); } // a idade antiga não fica valendo
  };
  const corrigir = () => { setTxt(""); idadePendente.txt = ""; setSaiu(false); campo.current?.focus?.(); };
  return <><div class="pp-num"><label class="pp-rot" for={`pp-${k}`}>{rotulo}</label>
    <span class="pp-num-in"><input id={`pp-${k}`} ref={campo} class="input num" type="text" inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" value={txt} onInput={onInput} onBlur={() => { setSaiu(true); marcar(); if (confirmar) mostrarIdade(campo.current); }} aria-invalid={fora} aria-describedby={fora ? `pp-${k}-e` : undefined} />
      <span class="sub">{unidade}</span></span>
    {fora && <p id={`pp-${k}-e`} class="small pp-num-e" role="alert">{menor ? `O Ciclo é só para maiores de ${C.IDADE_MINIMA}.` : `Use de ${lo} a ${hi} ${unidade}.`}</p>}</div>
    {confirmar && <ConfirmaIdade anos={Math.floor(n)} onCorrigir={corrigir} enviar={() => api("PATCH", "/api/profile", { data: { age: Math.floor(n) }, confirmado: true })
      .catch((e) => { if (ehContaEmRevisao(e)) { confirmada.current = true; rascunhoPP.marcarIdade(false); } throw e; })} />}</>;
}
const SEXO_NM: Record<string, string> = { m: "masculino", f: "feminino", n: "prefere não dizer" };
/** O valor da conta (C.SEXOS) de cada resposta do perfil de treino; #570 "Prefiro não dizer" completa a conta como nao_informado. */
const SEXO_CONTA: Record<string, string> = { m: "masculino", f: "feminino", n: "nao_informado" };
/** #173 Conta criada sem sexo (o cadastro enxuto não pede): o que a pessoa marca aqui também completa a conta (Conta → Perfil). */
function completarConta(sex: string) {
  if (!SERVER || idadePendente.presa || !S.account || S.account.sexo || !SEXO_CONTA[sex]) return;
  S.account.sexo = SEXO_CONTA[sex];
  api("PATCH", "/api/account/perfil", { sexo: SEXO_CONTA[sex] }).catch(() => { if (S.account) S.account.sexo = null; });
}
function Corpo() {
  useEraErro();
  const cad = C.perfilContaNova(S.account ?? {}, C.hojeCadastro(Date.now())) as Record<string, any>;
  const falta = (["sex", "age", "heightCm", "weightKg"] as const).filter((k) => cad[k] != null && S.profile[k] == null);
  const usar = () => { for (const k of falta) (S.profile as Record<string, any>)[k] = cad[k]; if (falta.includes("age")) idadePendente.presa = false; mudou("corpo"); };
  const resumo = [cad.sex && SEXO_NM[cad.sex], cad.age && `${cad.age} anos`, cad.heightCm && `${cad.heightCm} cm`, cad.weightKg && `${cad.weightKg} kg`].filter(Boolean).join(" · ");
  return <><Cartao tag="section" cls="pp-saude" data-destaque aria-label="Seus dados de saúde"><Icon id="body" /><p>{C.FRASE_CORPO_SAUDE}</p></Cartao>
    {falta.length > 0 && <div class="pp-sug" role="group" aria-label="Dados do seu cadastro">
      <span class="small sub">Do seu cadastro: {resumo}</span>
      <Botao v="texto" cls="pp-sug-b" onClick={usar}><Icon id="check" />Usar do cadastro</Botao></div>}
    <div class="pp-campo"><span class="pp-rot">Sexo</span><Seg opts={[["m", "Masculino"], ["f", "Feminino"], ["n", "Prefiro não dizer"]]} value={S.profile.sex} onPick={(v) => { S.profile.sex = v; completarConta(v); mudou("corpo"); }} label="Sexo" /></div>
    <div class="pp-nums"><Numero k="age" rotulo="Idade" unidade="anos" /><Numero k="heightCm" rotulo="Altura" unidade="cm" /><Numero k="weightKg" rotulo="Peso" unidade="kg" decimal /></div></>;
}

// ---------- fora do caminho (abrem no próprio link: Perfil, Chat) ----------
const ComoVoce = () => <GrupoEscolha rotulo="Como você se vê hoje">{BODY.map(([v, nm, d]) => <Escolha key={v} on={S.profile.bodyType === v} titulo={nm} sub={d} onClick={() => { S.profile.bodyType = v; mudou("comovoce"); }} />)}</GrupoEscolha>;
const Comida = () => <GrupoEscolha rotulo="Como quer registrar a comida">{DIET.map(([v, nm, d]) => <Escolha key={v} on={S.profile.diet.mode === v} titulo={nm} sub={d} onClick={() => { setPath(S.profile, "diet.mode", v); mudou("comida"); }} />)}</GrupoEscolha>;

// ---------- resumo ----------
/** Conta nova que recarregou depois do passo "onde": os lugares só existem no aparelho na hora de gerar; refaz a partir da resposta. */
const garantirLugares = () => { if (novaConta() && !S.gyms.length && (S.profile.places ?? []).length) aplicarLugares(S.profile.places); };

function Faltando({ itens }: { itens: C.Falta[] }) {
  return <div class="note warn pp-falta" role="alert"><Icon id="warn" /><div>
    <p class="small"><b>Para gerar a semana, falta responder:</b></p>
    <ul class="pp-falta-l">{itens.map((f) => <li key={f.rotulo}>{f.passo ? <a class="link44" href={href("primeiros-passos", [f.passo])}>{f.rotulo}</a> : f.rotulo}</li>)}</ul></div></div>;
}
function Resumo({ ir }: PropsTela) {
  garantirLugares();
  const plan = computePlan(true), eco = C.ecoRespostas(S.profile, S.pains), ia = C.iaNoResumoPP(S.profile);
  return <>{eco.length > 0 && <Cartao tag="section" cls="pp-eco" aria-label="O que você disse e o que o app faz"><p class="kicker">Você disse, o app faz</p>
      <div class="linhas">{eco.map((e) => <Linha key={e.passo} titulo={e.disse} sub={`→ ${e.faz}`} onClick={() => ir(e.passo)} />)}</div></Cartao>}
    {/* com os Primeiros passos pendentes, o Perfil ainda não abre: o link só aparece depois */}
    {ia && <Dica estado="info" cls="pp-dica pp-peso">{ia}{" "}{novaConta() ? "Fica em Perfil → Sua IA." : <a class="link44 tx" href="#perfil/ia">Perfil → Sua IA</a>}</Dica>}
    {C.soPesoDoCorpo(S.profile) && !S.gyms.some((g) => g.equipment.length) && <Dica estado="info" cls="pp-dica pp-peso">{C.AVISO_PESO_DO_CORPO_PP}{" "}
      <a class="link44 tx" href={href("primeiros-passos", ["casa"])}>{C.LINK_PESO_DO_CORPO_PP}</a></Dica>}
    <Cartao tag="section" cls="pp-previa" aria-label="Primeiro treino"><p class="kicker">Primeiro treino · prévia</p><h2>{plan.name}</h2>
      <p class="small sub num">{C.avisoTreinoVazio(plan) ?? `${plan.items.length} exercícios · ${plan.setsTotal} séries · cerca de ${plan.estMinutes} min`}</p>
      <ul class="pp-prev">{plan.items.slice(0, 4).map((i) => <li key={i.exerciseId}><span>{i.nm}</span><span class="sub num">{i.sets} × {i.reps.join("–")}</span></li>)}</ul>
      <p class="small sub">{plan.items.length > 4 ? `+ ${plan.items.length - 4} no treino completo. ` : ""}Tudo muda depois no Perfil.</p></Cartao>
    {/* #79 sem academia o botão "Gerar" funciona; a tela de pronto repete o aviso uma vez */}
    {SERVER && <AvisoSemAcademia fixa />}</>;
}

interface Passo { nome: string; Tela: (p: PropsTela) => any }
/** As telas por id (o caminho e os textos vêm do core: caminhoPP e TEXTO_PASSOS_PP). `nome` é o rótulo curto do caminho no computador. */
export const PASSOS: Record<C.IdPassoPP, Passo> = {
  abertura: { nome: "Boas-vindas", Tela: Abertura },
  objetivo: { nome: "Objetivo", Tela: Objetivo },
  barreira: { nome: "O que atrapalha", Tela: Barreira },
  acompanhar: { nome: "Além do treino", Tela: Acompanhar },
  musculos: { nome: "Músculos", Tela: Prioridades },
  onde: { nome: "Onde treina", Tela: Onde },
  casa: { nome: "O que tem em casa", Tela: Casa },
  rotina: { nome: "Sua semana", Tela: Rotina },
  experiencia: { nome: "Experiência", Tela: Experiencia },
  dores: { nome: "Dores", Tela: Dores },
  corpo: { nome: "Dados básicos", Tela: Corpo },
  resumo: { nome: "Resumo", Tela: Resumo },
  comovoce: { nome: "Como você se vê", Tela: ComoVoce },
  comida: { nome: "Comida", Tela: Comida },
  // #133 Sua IA: `ia` está no caminho (#653); `iaacesso` fica fora e abre no próprio link
  ia: { nome: "Sua IA", Tela: () => <TelaIa onMudou={() => mudou("ia")} /> },
  iaacesso: { nome: "Como você usa", Tela: () => <TelaIaAcesso onMudou={() => mudou("iaacesso")} onDepois={() => { void salvarPasso("iaacesso"); go(href("primeiros-passos", [C.passoSeguinte(S.profile, ctxPP(), "iaacesso")!])); }} /> },
};

/** O que impede gerar agora: a idade sem resposta (#565) ou uma pergunta obrigatória em branco. `passo`: onde se resolve. */
function barreiraDeGerar(): { motivo: string; passo: string; faltando: C.Falta[] } | null {
  if (tentouSemIdade()) return { motivo: travaIdade(), passo: "corpo", faltando: [] };
  const v = C.validarParaGerar(S.profile);
  return v.ok ? null : { motivo: `Falta responder: ${v.faltando.map((f) => f.rotulo.toLowerCase()).join(", ")}.`, passo: v.faltando[0].passo ?? "resumo", faltando: v.faltando };
}
/** A pergunta que está na tela agora ("" fora dos Primeiros passos): quem saiu do resumo não é puxado para o Hoje. */
let passoNaTela = "";
/** Enquanto a tela de carregamento baixa, um 2º toque não dispara outra geração (depois, a própria geração segura). */
let abrindoGeracao = false;
/** A geração vive fora da tela (dá para sair e voltar): com o pedido no ar, ou com a semana já salva, o Pular não grava por cima. */
let semanaNoAr = false, semanaSalva = false;
/** #655 "Gerar a minha semana": grava o que foi respondido e mostra a tela de carregamento que já existe, com o que saiu de cada etapa. */
async function concluir(setGerando: (b: boolean) => void, setFalta: (f: C.Falta[]) => void) {
  if (abrindoGeracao) return;
  const b = barreiraDeGerar();
  setFalta(b?.faltando ?? []);
  if (b) return toast(b.motivo);
  abrindoGeracao = true;
  try {
    const { gerarSemanaComModal } = await import("../treino/gerando.tsx");
    const nova = novaConta();
    /** Tudo aqui pode repetir ("Tentar de novo", ou recarregar no meio e tocar de novo): são as mesmas chaves no servidor. */
    const gravar = async () => {
      garantirLugares();
      S.profile.meta = { ...S.profile.meta, filledBy: "app", confirmed: true, checkup: "feito" }; limparDispensaCheckup();
      const c = calc();
      S.ui.locked = false; S.ui.planSource = undefined; S.ui.minutes = c.minutes; S.ui.format = c.dynamics; S.ui.minutesSet = true;
      S.ui.daysLeft = Math.min(4, Math.max(1, c.daysTarget));
      const plan = computePlan(true); // com as respostas deste momento
      if (!SERVER) return;
      clearTimeout(timer); pendente = null;
      const respostas = C.PASSOS_PP.reduce((a, id) => ({ ...a, ...C.patchDoPasso(id, S.profile) }), {} as Record<string, unknown>);
      const salvo = await api<{ conflitos?: unknown }>("PATCH", "/api/profile", { data: { ...respostas, dayGym: S.profile.dayGym, meta: S.profile.meta }, de: perfilSync.de, espera: esperaDe(respostas) });
      for (const g of S.gyms.slice(0, 2)) await api("PUT", `/api/gyms/${encodeURIComponent(g.id)}`, { name: g.name, kind: g.kind, equipment: g.equipment, busyHours: g.busyHours });
      await api("PUT", `/api/day-plan/${today}`, { plan, gymId: S.gyms.length ? S.ui.gymId : undefined, source: "core" }); // #79 sem academia: gymId null
      const agora = barreiraDeGerar(); // a folha pode ter sido fechada e uma resposta mudada no meio
      if (agora) throw erroHumano(new Error(agora.motivo));
      await api("PATCH", "/api/account", { onboarding: "concluido" });
      if (!salvo.conflitos && !perfilSync.abertos?.length) rascunhoPP.limpar(); // #630
    };
    let salva = false;
    const pedir = async () => {
      if (!salva) { semanaSalva = false; await gravar(); salva = semanaSalva = true; }
      // a casca já carregou a semana no boot (sem perfil → "sem semana"): sem ler de novo o Hoje abria vazio até o F5
      const r = await lerSemana();
      // gravou e concluiu: só faltou ler; dizer "não deu para gerar" seria mentira
      if ("falha" in r) throw Object.assign(erroHumano(new Error(`A semana foi salva e falta carregar. ${r.falha === "offline" ? SEM_REDE : "Tente de novo."}`)), { titulo: "Semana salva" });
      return { week: r.week, etapas: C.etapasDaSemanaPP(S.profile, r.week, { contaNova: nova, dores: S.pains, semDor: pp.semDor }) };
    };
    const verHoje = () => { go("#hoje"); focarTitulo(); };
    gerarSemanaComModal({
      pedir, pendente: (on) => { semanaNoAr = on; setGerando(on); }, titulos: nova ? C.TITULOS_CONTA_NOVA_PP : undefined,
      impedimento: () => {
        const x = barreiraDeGerar();
        return x && { motivo: x.motivo, ir: () => { setFalta(x.faltando); go(href("primeiros-passos", [x.passo])); } };
      },
      adotar: (week) => {
        semanaSalva = false;
        if (week) adotarSemana(week as Parameters<typeof adotarSemana>[0]); else void garantirSemana(true);
        S.onboarding = "concluido"; pp.step = ""; pp.semDor = false; pp.musculos = false; savePP(); salvo = ""; commit();
        if (passoNaTela !== "resumo") return toast("Semana gerada", { acao: { rotulo: "Ver", fn: verHoje } });
        toast("Semana gerada"); verHoje();
      },
    });
  } catch (e) { toast(mensagemErro(e)); }
  finally { abrindoGeracao = false; }
}

/** Pular por agora: salva o que já foi respondido (nunca valida o perfil inteiro), marca "pulado" e vai para o Hoje. */
async function pular(passo: string, setBusy: (b: boolean) => void, semResposta: () => void) {
  if (abrindoGeracao || semanaNoAr) return toast("Ainda estou gerando a sua semana. Falta pouco.", { tom: "info" });
  setBusy(true);
  try {
    if (semanaSalva) { // a conta já foi concluída no servidor: só faltou ler a semana
      semanaSalva = false; S.onboarding = "concluido"; pp.step = ""; pp.musculos = false; savePP(); salvo = ""; void garantirSemana(true); commit(); go("#hoje");
      return;
    }
    await salvarPasso(passo);
    S.profile.meta = { ...S.profile.meta, checkup: "pulado" };
    if (SERVER) {
      await send("PATCH", "/api/profile", { data: { meta: { checkup: "pulado" } } });
      if (tentouSemIdade()) { setBusy(false); return semResposta(); } // #659 marcada no meio (outra aba): a conta não conclui
      await send("PATCH", "/api/account", { onboarding: "concluido" });
    }
    S.onboarding = "concluido"; pp.step = ""; pp.musculos = false; savePP(); salvo = ""; commit(); toast("Sem problema: dá para completar o Perfil de treino depois"); go("#hoje");
  } catch (e) { toast(mensagemErro(e)); setBusy(false); }
}

/** No computador: o caminho de agora, com estado (feito, agora, falta) em ícone e palavra; o que já passou reabre com um toque. */
function Caminho({ id, caminho, n, ir }: { id: string; caminho: readonly C.IdPassoPP[]; n: number; ir: (id: string) => void }) {
  const i = caminho.indexOf(id as C.IdPassoPP);
  const fora = [!caminho.includes("musculos") && "Músculos (o objetivo não pede)"].filter(Boolean);
  return <aside class="pp-lado" aria-label="Seu caminho no Perfil de treino">
    <p class="kicker">Perfil de treino · <span class="num">{n} de {caminho.length}</span></p>
    <p class="pp-lado-t">Seu treino sai das suas respostas.</p>
    <ol class="pp-cam">{caminho.map((p, j) => {
      const s = i < 0 ? "falta" : j < i ? "feito" : j === i ? "agora" : "falta";
      const dentro = <>{s === "feito" ? <Lucide nome="circle-check" tam={20} /> : s === "agora" ? <Icon id="arrow" /> : <Lucide nome="circle-dashed" tam={20} />}
        <span>{PASSOS[p].nome}</span><small class="sub">{s === "falta" ? "" : s}</small></>;
      return <li key={p} class={`cam-${s}`}>{s === "feito" ? <button type="button" onClick={() => ir(p)} aria-label={`${PASSOS[p].nome}: feito. Voltar a este passo`}>{dentro}</button>
        : <div aria-current={s === "agora" ? "step" : undefined}>{dentro}</div>}</li>;
    })}</ol>
    {fora.length > 0 && <p class="small sub pp-fora">Fora do caminho agora: {fora.join("; ")}.</p>}
  </aside>;
}

export default function PrimeirosPassos({ route }: { route: Route }) {
  const [busy, setBusy] = useState(false);
  const [falta, setFalta] = useState<C.Falta[]>([]);
  // toques em Continuar com a trava aberta, por passo (0 = não tentou): a dica vira atenção e pulsa
  const [tentativa, setTentativa] = useState<{ id: string; n: number } | null>(null);
  // #655 cenas que faltam tocar antes da pergunta `passo` (só nasce no Continuar: Voltar e link nunca trazem cena)
  const [cena, setCena] = useState<{ passo: string; fila: C.CenaPP[] } | null>(null);
  const ctx = ctxPP(), parte = route.parts[0];
  const id: C.IdPassoPP = parte ? C.passoDaRota(parte, S.profile, ctx)
    : pp.step ? C.passoDeRetomada(pp.step, S.profile, ctx) : ctx.contaNova ? "abertura" : C.passoDaRota(undefined, S.profile, ctx);
  useEffect(() => { if (parte !== id) replace(href("primeiros-passos", [id])); }, [parte, id]);
  useEffect(() => { pp.step = id; savePP(); scrollTo(0, 0); setCena((c) => (c && c.passo !== id ? null : c)); }, [id]);
  useEffect(() => { carregarCenas(); }, []);
  const tentou = tentativa?.id === id ? tentativa.n : 0;
  // A escolha do quiz entra na fila de escritas antes de abrir o Perfil e salvar outra configuração.
  useEffect(() => () => { if (pendente === "ia" || pendente === "iaacesso") void salvarPasso(pendente); }, []);
  const P = PASSOS[id], txt = C.TEXTO_PASSOS_PP[id], Tela = P.Tela;
  const emCena = cena?.passo === id ? cena.fila[0] : undefined;
  // #656 sentido da troca: fica o mesmo enquanto a pergunta está na tela (primeira abertura não se move)
  const sentido = useRef<{ id: string; dir: C.DirecaoPP }>({ id, dir: "nenhuma" });
  if (sentido.current.id !== id) sentido.current = { id, dir: C.direcaoPP(S.profile, ctx, sentido.current.id, id) };
  // #656 o foco vai ao título a cada troca (depois da cena, se houver), sem rolar; nunca na primeira abertura
  const [gerando, setGerando] = useState(false), [anuncio, setAnuncio] = useState("");
  passoNaTela = id;
  useEffect(() => () => { passoNaTela = ""; }, []);
  const titulo = useRef<HTMLHeadingElement>(null), focado = useRef<string>(id), pe = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (emCena || focado.current === id) return;
    focado.current = id; titulo.current?.focus?.({ preventScroll: true });
  }, [id, emCena]);
  // #653 aberto uma vez, Músculos fica no caminho até a pessoa voltar ao objetivo
  if (id === "musculos") pp.musculos = true; else if (id === "objetivo" || id === "abertura") pp.musculos = false;
  const caminho = C.caminhoPP(S.profile, ctxPP()), { n, total } = C.progressoPP(S.profile, ctxPP(), id);
  const presa = SERVER && idadePendente.presa;
  const trava = presa ? travaIdade() : C.travaPasso(id, S.profile), ultimo = id === "resumo";
  const ir = (p: string) => { setCena(null); void salvarPasso(id); go(href("primeiros-passos", [p])); };
  const anterior = C.passoAnterior(S.profile, ctxPP(), id);
  const seguirCena = (qual: C.CenaPP) => setCena((c) => (c?.fila[0] !== qual ? c : c.fila.length > 1 ? { passo: c.passo, fila: c.fila.slice(1) } : null));
  /** #565 sem resposta sobre a idade, nada avança: a dica fica em atenção, no passo em que se responde. #659 e o foco vai à pergunta. */
  const levar = useRef(false);
  useEffect(() => { if (levar.current && id === "corpo" && !emCena) { levar.current = false; mostrarIdade(pe.current, true); } }, [id, emCena, tentou]);
  const semResposta = () => {
    levar.current = true; setCena(null);
    setTentativa({ id: "corpo", n: tentou + 1 });
    if (id !== "corpo") go(href("primeiros-passos", ["corpo"]));
  };
  const continuar = () => {
    if (conferirCampos()) return; // #652 duração digitada: grava a válida; a inválida fica aberta com "De X a Y" e segura o passo
    if (tentouSemIdade()) return semResposta();
    if (emCena) return seguirCena(emCena); // um toque pula
    if (ultimo) return concluir(setGerando, setFalta);
    if (C.travaPasso(id, S.profile)) return setTentativa({ id, n: tentou + 1 }); // lida agora: o campo acabou de gravar
    const prox = C.passoSeguinte(S.profile, ctxPP(), id);
    if (!prox) return;
    const fila = cenasDaIda(id, prox);
    ir(prox);
    if (fila.length) setCena({ passo: prox, fila });
  };
  const feito = S.onboarding === "concluido" || !SERVER;
  const porClaude = S.profile.meta?.filledBy === "claude" && !S.profile.meta.confirmed;
  const primeiro = n === 1;
  const retomada = C.retomadaPP(id, S.profile);
  const reacao = C.reacaoPP(id, S.profile, { dores: S.pains, semDor: pp.semDor && !semLado.size });
  // a reação da pergunta que já abriu respondida (Voltar, link) não anima de novo; resposta nova volta a animar
  const naTela = emCena ? "" : id, chave = reacao ? chaveDaReacao(id, reacao) : null;
  const jaVinha = useRef<{ id: string; chave: string | null }>({ id: "", chave: null });
  if (jaVinha.current.id !== naTela) jaVinha.current = { id: naTela, chave: naTela ? chave : null };
  else if (jaVinha.current.chave !== chave) jaVinha.current.chave = null;
  const parada = jaVinha.current.chave !== null;
  // a reação vem no conteúdo, depois das opções (nunca no rodapé fixo, que as cobriria); em Músculos é uma linha no rodapé.
  // Com ela na tela, o "Rascunho salvo" dá o lugar (o botão não se move; o aviso de sem sinal e o de conflito continuam)
  const mostraSalvo = !reacao || !!emCena || salvo === "aparelho" || !!perfilSync.abertos?.length;
  return <div class="pp pp-adapt" style={`--pp-ritmo:${RITMO_PECA}`}>
    <Caminho id={id} caminho={caminho} n={n} ir={ir} />
    <div class="pp-col">
      <TopoPassos n={n} total={total} rotulo="Perfil de treino" voltarRotulo="Voltar uma pergunta" onVoltar={anterior ? () => ir(anterior) : undefined}
        pular={feito ? { texto: "Sair", href: "#perfil" } : { texto: "Pular", rotulo: "Pular por agora", onClick: () => tentouSemIdade() ? semResposta() : pular(id, setBusy, semResposta), disabled: busy || gerando }} />
      {/* #656 só isto se move; o progresso acima e o botão abaixo ficam parados */}
      <div class="pp-quadro" key={emCena ? `${id}/${emCena}` : id} data-dir={sentido.current.dir}>
        {emCena ? <CenaDaVez qual={emCena} seguir={() => seguirCena(emCena)} anunciar={setAnuncio} /> : <>
          {porClaude && primeiro && <div class="note pp-nota"><Icon id="chat" /><span>Preenchido pelo Chat. Confira as respostas e siga até o fim para confirmar.</span></div>}
          {primeiro && SERVER && mostrarTutorialInstalar(appInstalado()) && <div class="note pp-instalar" data-instalar><span class="pp-instalar-t"><Icon id="info" /><span>Quer o Ciclo na tela de início?</span></span><Botao v="texto" href="#mais/instalar/primeiros-passos">Veja como instalar o app</Botao></div>}
          {retomada && <p class="pp-abre" id="pp-abre">{retomada}</p>}
          <h1 class="pp-q" ref={titulo} tabIndex={-1} aria-describedby={retomada ? "pp-abre" : undefined}>{txt.title}</h1><p class="sub pp-sub">{txt.sub}</p>
          <div class={`pp-body ${classePulso()}`} onClick={(e) => manterAVista(e, pe.current)}><Tela tentou={tentou > 0} ir={ir} /></div>
          {id !== "musculos" && <div key={`r-${id}`} class="pp-vaga" aria-live="polite">{reacao && <Reacao key={chave!} r={reacao} fixa={VARIAS.has(id)} parada={parada} />}</div>}
          {ultimo && falta.length > 0 && <Faltando itens={falta} />}
        </>}
      </div>
      {/* a cena é anunciada sem tirar o foco de onde está; a região existe antes de o texto chegar */}
      <p class="sr pp-anuncio" aria-live="polite">{anuncio}</p>
      <div class="pp-cta" ref={pe}>
        {id === "musculos" && !emCena && <div key="r-musculos" class="pp-vaga" aria-live="polite">{reacao && <ReacaoCurta key={chave!} r={reacao} parada={parada} />}</div>}
        {trava && !emCena ? <><Pendentes /><Dica key={tentou} id="pp-trava" estado={tentou ? "atencao" : "falta"} role={tentou ? "alert" : undefined} cls={`pp-trava${tentou ? " on" : ""}`}>{trava}</Dica></> : mostraSalvo && <Salvo />}
        <Botao v="pri" grande cheio carregando={busy && ultimo} aria-describedby={trava && !emCena ? "pp-trava" : undefined} onClick={continuar}>
          {id === "abertura" ? "Começar" : ultimo ? (busy || gerando ? "Gerando…" : "Gerar a minha semana") : "Continuar"}</Botao>
      </div>
    </div>
  </div>;
}
