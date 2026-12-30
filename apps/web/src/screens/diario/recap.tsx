// Recap do período ausente (#42): fim de semana, semana ou mês (regras no core: reviewWindow, recapModo, refeicoesFaltando).
// Tudo registrado → 1 tela de confirmação (1 toque). Dia em branco → telas curtas, cada uma pulável: sono, álcool e fumo,
// comida que faltou (só se faltou) e treinos + "algo mais?". Mês → médias. O texto livre vai ao Claude como dado.
import { useRef, useEffect, useMemo, useState } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { alcoolNoDia, diasAlcool, loadFood, somarBebidas } from "../../lib/store/regras.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Mic } from "../../lib/voz/index.tsx";
import { fmt, longDate, uid } from "../../lib/util.ts";
import { apagarEnviado, apagarRascunho, descarregar, gravarRascunho, lerRascunho } from "../../lib/store/rascunhos.ts";
import { aoSair } from "../../lib/ciclo-vida/index.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { go } from "../../lib/roteador/index.ts";
import { D, checkinOf, dismissAbsence, hojeDiario, recapPendente, saveRecap, snooze } from "../../lib/diario/estado.ts";
import { abrirBebida, detalheBebida } from "../comida/bebida.tsx";
import { isSheetOpen } from "../../lib/folha/index.tsx";
import type { RecapBody, RecapDia } from "../../lib/diario/estado.ts";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Estado } from "../../lib/aviso/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const SIMNAO: [boolean, string][] = [[true, "sim"], [false, "não"]];
const TITULO: Record<C.RecapKind, string> = { fds: "Como foi o fim de semana?", semana: "Como foi a semana?", mes: "Resumo do mês" };
const curto = (iso: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z")).replace(".", "");
/** #739 Rascunho do recap: preso à conta e com validade (lib/store/rascunhos.ts). Sobrevive à ida à Comida e ao recarregar, no passo onde parou. */
type Guardado = { i?: number; dias?: Record<string, RecapDia>; refs?: Record<string, { text: string; naoLembro: boolean }>; txt?: string };
const idDe = (p: C.RecapPeriodo) => `recap:${p.from}-${p.to}`;
/** Só o passo em que parou não é "rascunho recuperado": precisa haver resposta. */
const temResposta = (g?: Guardado) => !!g && (Object.keys(g.dias ?? {}).length > 0 || Object.keys(g.refs ?? {}).length > 0 || !!g.txt);
/** O texto de "Algo mais?" das telas de um toque, guardado a cada letra. */
function useTextoGuardado(p: C.RecapPeriodo): [string, (v: string) => void] {
  const [txt, set] = useState(() => lerRascunho<Guardado>(idDe(p))?.txt ?? "");
  return [txt, (v) => { set(v); if (v) gravarRascunho(idDe(p), { txt: v }); else apagarRascunho(idDe(p)); }];
}

function dadosDo(p: C.RecapPeriodo) {
  const dias = C.recapDias(p);
  const checkins = dias.flatMap((d) => { const c = checkinOf(d); return c ? [{ date: d, sleepH: c.sleepH }] : []; });
  const checkouts = dias.flatMap((d) => { const c = D.checkouts[d]; const a = alcoolNoDia(d); return c ? [{ date: d, alcohol: a ? a.alcohol : c.alcohol, trained: D.dias[d]?.treinou ?? c.trained, cardioMin: D.dias[d]?.cardioMin ?? c.cardio?.minutes ?? null, cardioType: c.cardio?.type ? C.CARDIO_BY_ID[c.cardio.type]?.nm ?? null : null }] : []; });
  const faltando = C.refeicoesFaltando(p, (S.food as { date: string; meal: C.Meal | null; bebida?: boolean }[])); // #264 bebida sozinha não preenche a refeição
  return { dias, checkins, checkouts, faltando, alcool: diasAlcool() };
}

function Cabeca({ p }: { p: C.RecapPeriodo }) {
  const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  const [a, b] = [p.kind === "fds" ? "sexta à noite" : low(longDate(p.from)), low(longDate(p.to))];
  return <div class="rc-cab"><BotaoIcone rotulo="Voltar ao Diário" icone="back" href="#diario" />
    <div class="rc-cab-tit"><p class="kicker">Recap · {a} a {b}</p><h1>{TITULO[p.kind]}</h1>
      <p class="small sub">Pule o que não lembrar.</p></div>
    <div class="row wrapx rc-cab-acoes">
      <Botao v="texto" onClick={() => { snooze(); go("#diario"); }}><Icon id="clock" />Mais tarde</Botao>
      <Botao v="texto" onClick={() => { apagarRascunho(idDe(p)); dismissAbsence(); toast("Período pulado"); go("#diario"); }}><Icon id="skip" />Pular este período</Botao></div></div>;
}

/** Faixa no topo do Diário: período pendente, dias em branco e o caminho para o recap (preview D-04 §1.5). */
export function FaixaRecap() {
  const p = recapPendente();
  if (!p || D.reminder.snoozedOn === hojeDiario()) return null;
  const branco = C.recapDias(p).filter((d) => !checkinOf(d) || !D.checkouts[d]).length;
  const nome = p.kind === "fds" ? "do fim de semana" : p.kind === "semana" ? "da semana" : "do mês";
  return <Cartao cls="rc-faixa"><Linha icone="clock" alta titulo={`Recap ${nome}`} sub={`${branco} ${branco === 1 ? "dia" : "dias"} em branco · cerca de 1 minuto`}
      valor={<Botao href="#diario/resumo">Fazer</Botao>} />
    <Botao v="texto" cls="rc-faixa-depois" onClick={() => { snooze(); toast("Eu lembro mais tarde"); }}>Mais tarde</Botao></Cartao>;
}

function Texto({ value, onChange, id, label }: { value: string; onChange: (v: string) => void; id: string; label: string }) {
  return <div><label class="f" for={id}>{label}</label>
    <div class="row start" style="gap:8px"><textarea class="input" id={id} maxLength={1000} placeholder="Conta como foi (texto ou voz)" value={value} onInput={(e) => onChange(e.currentTarget.value)} />
      <Mic value={value} onChange={(v) => onChange(v.slice(0, 1000))} label={label} /></div></div>;
}

async function concluir(b: RecapBody, msg: string) {
  // o rascunho só some com o envio aceito (ou na fila): fechado no meio, ele volta
  try { await saveRecap(b); apagarEnviado(`recap:${b.from}-${b.to}`); toast(msg); go("#diario"); } catch { /* erro já avisado */ }
}

/** Tudo registrado: uma tela, "Confirmar" conclui com 1 toque; tocar num dia abre aquele dia para ajustar. */
function Confirmar({ p }: { p: C.RecapPeriodo }) {
  const x = dadosDo(p), linhas = C.recapLinhas(p, x), [txt, setTxt] = useTextoGuardado(p);
  const ajustar = (d: string) => { D.sel = d; go(`#diario/checkout/${d}`); };
  return <Cartao marcado>
    <h2>Confirma?</h2>
    <ul class="rc-linhas">{linhas.map((l) => <li key={l.date}>
      <button type="button" class="rc-linha" onClick={() => ajustar(l.date)} aria-label={`Ajustar ${l.label}: ${l.texto}`}>
        <span><b>{l.label}:</b> {l.texto}{alcoolNoDia(l.date)?.estimado && <span class="sub"> · quantidade estimada</span>}</span><span class="tiny sub rc-ajustar"><Icon id="edit" />Ajustar</span></button>
      {l.lacunas.length > 0 && <Dica estado="atencao" texto cls="rc-lacuna">{l.lacunas.join(", ")}</Dica>}</li>)}</ul>
    {x.faltando.length > 0 && <p class="small sub" style="margin-top:8px">Repasse o que comeu no {p.kind === "fds" ? "fds" : "período"} para o painel ficar correto: <a class="link44" href={`#comida/${x.faltando[0].date}`}>Comida</a>.</p>}
    <div style="margin-top:12px"><Texto id="rcConf" label="Algo mais? (opcional)" value={txt} onChange={setTxt} /></div>
    <Botao v="pri" cheio cls="dia-acao" onClick={() => concluir({ from: p.from, to: p.to, texto: txt }, "Confirmado")}><Icon id="check" />Confirmar</Botao>
  </Cartao>;
}

/** Mês: curto, só médias + texto livre. */
function Mes({ p }: { p: C.RecapPeriodo }) {
  const x = dadosDo(p), [txt, setTxt] = useTextoGuardado(p);
  const m = C.recapMes(p, { checkins: x.checkins, checkouts: x.checkouts, alcool: x.alcool, treinos: x.dias.filter((d) => D.dias[d]?.treinou ?? D.checkouts[d]?.trained).length });
  const st: [string, string][] = [
    ["Sono médio", m.sonoMedio == null ? "—" : `${fmt(m.sonoMedio, 1)} h`], ["Álcool", `${fmt(m.alcoolDiasSemana, 1)} dias/sem`],
    ["Treinos", `${fmt(m.treinosSemana, 1)}/sem`], ["Dias com registro", `${m.diasRegistrados} de ${m.dias}`],
  ];
  return <Cartao marcado>
    <h2>Médias do período</h2>
    <div class="dia-stats rc-stats">{st.map(([k, v]) => <div key={k}><p class="tiny sub">{k}</p><p class="num dia-stat">{v}</p></div>)}</div>
    <div style="margin-top:12px"><Texto id="rcMes" label="Algo mais?" value={txt} onChange={setTxt} /></div>
    <Botao v="pri" cheio cls="dia-acao" onClick={() => concluir({ from: p.from, to: p.to, texto: txt }, "Resumo do mês salvo")}><Icon id="check" />Confirmar</Botao>
  </Cartao>;
}

type Ref = { text: string; naoLembro: boolean };
/** Algum dia em branco: 2 a 4 telas curtas, cada uma pulável. */
function Completo({ p }: { p: C.RecapPeriodo }) {
  const x = dadosDo(p);
  const passos = ["sono", "alcool", ...(x.faltando.length ? ["comida"] : []), "treino"] as const;
  const chave = idDe(p), r0 = useMemo(() => lerRascunho<Guardado>(chave), []);
  const [i, setI] = useState(Math.min(r0?.i ?? 0, passos.length - 1));
  const [dias, setDias] = useState<Record<string, RecapDia>>(r0?.dias ?? {});
  const [refs, setRefs] = useState<Record<string, Ref>>(r0?.refs ?? {});
  const [txt, setTxt] = useState(r0?.txt ?? "");
  // grava a cada mexida (não por efeito): o campo aberto grava ao sair da tela, quando o efeito já não roda
  const guardado = useRef<Guardado>({ i, dias, refs, txt });
  const guardar = (m: Guardado) => { guardado.current = { ...guardado.current, ...m }; gravarRascunho(chave, guardado.current); };
  const irPara = (n: number) => { setI(n); guardar({ i: n }); };
  const diasAgora = useRef(dias); diasAgora.current = dias; // o "Concluir" lê o que o campo acabou de gravar
  const up = (d: string, v: Partial<RecapDia>) => {
    diasAgora.current = { ...diasAgora.current, [d]: { ...(diasAgora.current[d] ?? { date: d }), ...v } }; setDias(diasAgora.current); guardar({ dias: diasAgora.current });
  };
  const passo = passos[i], ultimo = i === passos.length - 1;
  const idBebida = (d: string) => `beb:recap:${d}`;
  const bebidaDe = (d: string) => abrirBebida({ dia: d, apenasSugestao: true, chave: idBebida(d), onSave: (_text, m) => {
    if (m) up(d, { alcohol: true, bebidasAdicionar: [...(diasAgora.current[d]?.bebidasAdicionar ?? []), { ...m, id: uid() }] });
  } });
  // #739 recarregou com a folha da bebida aberta: ela volta (no passo seguinte: a casca fecha folhas ao trocar de tela)
  useEffect(() => {
    if (passo !== "alcool") return;
    const t = setTimeout(() => { const d = x.dias.find((d) => lerRascunho(idBebida(d)) !== undefined); if (d && !isSheetOpen()) bebidaDe(d); });
    return () => clearTimeout(t);
  }, [passo]);
  const conferido = () => { const ruim = conferirCampos(); if (ruim) toast(ruim, "erro"); return !ruim; };
  const fim = () => conferido() && concluir({
    from: p.from, to: p.to, texto: txt,
    dias: Object.values(diasAgora.current),
    refeicoes: Object.entries(refs).filter(([, r]) => r.naoLembro || r.text.trim()).map(([k, r]) => { const [date, meal] = k.split("|"); return { date, meal: meal as C.Meal, ...(r.text.trim() ? { text: r.text.trim() } : { naoLembro: true }) }; }),
  }, "Recap salvo · calendário e Comida atualizados");
  const sono = x.checkins.length ? x.checkins.reduce((s, c) => s + c.sleepH, 0) / x.checkins.length : null;
  const label = (d: string) => (p.kind === "fds" && d === p.from ? "Sexta à noite" : longDate(d));

  return <Cartao marcado>
    <div class="rc-prog" aria-label={`Passo ${i + 1} de ${passos.length}`}>{passos.map((_, k) => <Barra key={k} fina pct={k < i ? 100 : k === i ? 50 : 0} rotulo={`Passo ${k + 1}`} />)}</div>
    <p class="kicker num">{i + 1} de {passos.length}</p>
    {passo === "sono" && <>
      <h2 class="dia-tit">Sono</h2>
      <p class="small" style="margin-top:6px">{sono == null ? "Sem noite registrada no período." : <>Média registrada: <b class="num">{fmt(sono, 1)} h</b> ({x.checkins.length} noite{x.checkins.length > 1 ? "s" : ""}).</>} Confirma ou ajusta noite a noite, se quiser.</p>
      <div class="rc-dias">{x.dias.map((d) => <div class="ckrow" key={d}><span class="small">{curto(d)} · dormiu bem?</span>
        <Seg opts={SIMNAO} value={dias[d]?.sleptWell ?? D.checkouts[d]?.sleptWell ?? null} label={`Dormiu bem em ${label(d)}?`} onPick={(v) => up(d, { sleptWell: v })} /></div>)}</div>
      </>}
    {passo === "alcool" && <>
      <h2 class="dia-tit">Álcool e fumo</h2>
      <div class="rc-dias">{x.dias.map((d) => {
        const salvo = alcoolNoDia(d), medidas = dias[d]?.bebidasAdicionar;
        const bebeu = dias[d]?.alcohol ?? (salvo ? salvo.alcohol : D.checkouts[d]?.alcohol ?? null);
        const total = somarBebidas(d, (medidas ?? []).map(m => ({ date: d, ml: m.ml, kcal: C.kcalBebida(m.ml, m.teor) })));
        const detalhe = total && detalheBebida(total);
        return <div class="rs-dia" key={d}><h3>{label(d)}</h3>
          <div class="ckrow"><span class="small">Álcool</span>
            <Seg opts={SIMNAO} value={bebeu} label={`Bebeu álcool em ${label(d)}?`} onPick={v => up(d, { alcohol: v, ...(!v ? { bebidasAdicionar: undefined } : {}) })} /></div>
          {bebeu === true && <div class="row wrapx" style="gap:var(--sp-2)">
            <Botao v="texto" disabled={(medidas?.length ?? 0) >= 30} onClick={() => bebidaDe(d)}>{medidas?.length ? "Adicionar outra bebida" : "Registrar quantidade (opcional)"}</Botao>
            {detalhe && <span class="small sub num">{detalhe}</span>}
          </div>}
          <div class="ckrow"><span class="small">Fumo / vape</span><Seg opts={SIMNAO} value={dias[d]?.smoke ?? D.checkouts[d]?.smoke ?? null} label={`Fumo em ${label(d)}`} onPick={(v) => up(d, { smoke: v, smokeQty: v ? 1 : null })} /></div>
        </div>;
      })}</div></>}
    {passo === "comida" && <>
      <h2 class="dia-tit">Comida que faltou</h2>
      <p class="small" style="margin-top:6px"><b>Repasse o que comeu no {p.kind === "fds" ? "fds" : "período"} para o painel ficar correto.</b> “Não lembro” vira estimativa (não some como zero).</p>
      <div class="rc-dias">{x.faltando.flatMap((f) => f.meals.map((m) => {
        const k = `${f.date}|${m}`, r = refs[k] ?? { text: "", naoLembro: false }, id = `rc-${f.date}-${m}`;
        const set = (v: Partial<Ref>) => { const novo = { ...refs, [k]: { ...r, ...v } }; setRefs(novo); guardar({ refs: novo }); };
        return <div class="rc-ref" key={k}><label class="f" for={id}>{curto(f.date)} · {C.MEAL_NM[m]}</label>
          <div class="row start" style="gap:8px"><input class="input" id={id} maxLength={500} placeholder="o que comeu" disabled={r.naoLembro} value={r.text} onInput={(e) => set({ text: e.currentTarget.value })} />
            <Mic value={r.text} onChange={(v) => set({ text: v.slice(0, 500), naoLembro: false })} label={`Ditar ${C.MEAL_NM[m]} de ${label(f.date)}`} /></div>
          <div class="row wrapx rc-ref-acoes"><Botao href={`#comida/${f.date}`}><Icon id="chat" />Contar</Botao>
            <Botao aria-pressed={r.naoLembro} onClick={() => set({ naoLembro: !r.naoLembro, text: "" })}><Icon id={r.naoLembro ? "check" : "skip"} />Não lembro</Botao></div></div>;
      }))}</div></>}
    {passo === "treino" && <>
      <h2 class="dia-tit">Treinos e cardio</h2>
      <div class="rc-dias">{x.dias.map((d) => {
        const c = dias[d]?.cardio ?? null, ses = S.week.sessions.some((s: any) => s.date === d);
        return <div class="rs-dia" key={d}><h3>{label(d)}</h3>
          <div class="ckrow"><span class="small">Treinou?</span>{ses ? <span class="small sub">sessão registrada</span>
            : <Seg opts={SIMNAO} value={dias[d]?.trained ?? D.dias[d]?.treinou ?? D.checkouts[d]?.trained ?? null} label={`Treinou em ${label(d)}?`} onPick={(v) => up(d, { trained: v })} />}</div>
          <div class="row wrapx" style="gap:8px"><select class="input dia-sel" aria-label={`Cardio em ${label(d)}`} value={c?.type ?? ""} onChange={(e) => { const t = e.currentTarget.value; up(d, { cardio: t ? { type: t, minutes: c?.minutes ?? 30 } : null }); }}>
            <option value="">sem cardio</option>{C.CARDIO.map((o) => <option key={o.id} value={o.id}>{o.nm}</option>)}</select>
            {c && <CampoNumero tipo="cardio" rotulo={`Minutos de cardio em ${label(d)}`} valor={c.minutes} onMuda={(v) => { const a = diasAgora.current[d]?.cardio; if (a) up(d, { cardio: { ...a, minutes: v } }); }} />}</div>
        </div>;
      })}</div>
      <div style="margin-top:12px"><Texto id="rcTxt" label="Algo mais?" value={txt} onChange={(v) => { setTxt(v); guardar({ txt: v }); }} /></div></>}
    <div class="row" style="gap:8px;margin-top:14px">
      {i > 0 && <Botao onClick={() => irPara(i - 1)} aria-label="Voltar"><Icon id="back" /></Botao>}
      {!ultimo && <Botao v="texto" onClick={() => irPara(i + 1)}>Pular</Botao>}
      <Botao v="pri" cls="rc-next" onClick={() => (ultimo ? fim() : irPara(i + 1))}>{ultimo ? <><Icon id="check" />Concluir</> : <>Próximo<Icon id="arrow" /></>}</Botao>
    </div>
  </Cartao>;
}

export function Recap() {
  useEffect(() => { loadFood(); }, []); // lacunas de comida precisam dos registros do período
  const p = recapPendente();
  const [descartes, setDescartes] = useState(0);
  const havia = useMemo(() => !!p && temResposta(lerRascunho<Guardado>(idDe(p))), [p && idDe(p)]);
  useEffect(() => aoSair(() => { conferirCampos(); descarregar(); }), []); // número ainda aberto entra no rascunho
  if (!p) return <><p class="kicker">Diário</p><h1 class="dia-h1">Recap</h1>
    <Cartao><Estado tipo="vazio" titulo="Nada para recapitular" acao={{ label: "Voltar ao Diário", href: "#diario" }}>Nenhum período pendente. Para preencher um dia antigo, toque nele na faixa ou no calendário.</Estado></Cartao></>;
  const x = dadosDo(p);
  const modo = C.recapModo(p, x.dias.map((d) => ({ date: d, checkin: !!checkinOf(d), checkout: !!D.checkouts[d] })));
  return <><Cabeca p={p} />
    <div class="rc-wrap">{havia && lerRascunho(idDe(p)) !== undefined && <AvisoRascunho oQue="rascunho do recap" onDescartar={() => { apagarRascunho(idDe(p)); setDescartes(descartes + 1); }} />}
      {modo === "confirmar" ? <Confirmar key={descartes} p={p} /> : modo === "mes" ? <Mes key={descartes} p={p} /> : <Completo key={`${p.from}-${p.to}-${descartes}`} p={p} />}</div></>;
}
