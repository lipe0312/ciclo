// Corpo: mapa de dores (#423, decisao-componentes.md §4.1) e, abaixo, medidas e peso.
// Tela inicial só com o que já está marcado: cartão "Marcadas agora" (corpo de 170 px sem toque de marcar), lista com fortalecimento,
// evitados, "Melhorou" e "Passou" (com Desfazer), "Ver detalhes" (principal). Marcar é na folha grande (./marcar.tsx); no computador,
// o seletor fica sempre aberto à direita. Dado de saúde: nada vai a log; o Chat recebe a dor escrita no composer, sem enviar.
import { useEffect, useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { EXB } from "../../lib/store/regras.ts";
import { send } from "../../lib/api/index.ts";
import { Card, Icon, toast } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { Estado, comDesfazer } from "../../lib/aviso/index.tsx";
import { cascata } from "../../lib/dicas/index.ts";
import { Linha } from "../../lib/grafico/index.tsx";
import { CorpoEsporo } from "../../lib/mapa-corpo/esporo.tsx";
import { NIVEL_DOR, vistaDe } from "../../lib/mapa-corpo/esporo-geo.ts";
import { href, go } from "../../lib/roteador/index.ts";
import { DOW_NM, dowIdx, fmt } from "../../lib/util.ts";
import { D, Marcar, abrirMarcar, addPainDe, dataCurta, escolher, nomeLocal } from "./marcar.tsx";
import "./corpo.css";

function painEffects(p: C.Pain) {
  const blocked = C.EXERCISES.filter((e) => C.painBlocks(e, [p])).map((e) => e.nm);
  const pre = (C.PREHAB[C.REGION_BY_ID[p.region]?.joint as C.Joint] ?? []).map((id) => EXB[id]?.nm).filter(Boolean);
  return { blocked, pre };
}

/** As que passaram nesta visita (a lista do servidor traz só as ativas). */
const passadas: { region: string; quando: number }[] = [];

function melhorou(p: any) {
  const antes = p.intensity;
  p.intensity -= 1; S.ui.locked = false; commit();
  send("POST", "/api/pains", { region: p.region, intensity: p.intensity, kind: p.kind, context: "melhorou" }).catch(() => {});
  comDesfazer(`${nomeLocal(p.region)}: agora ${NIVEL_DOR[p.intensity]}`, () => {
    p.intensity = antes; S.ui.locked = false; commit();
    send("POST", "/api/pains", { region: p.region, intensity: antes, kind: p.kind }).catch(() => {});
  });
}
function passou(p: any) {
  S.pains = S.pains.filter((x) => x.id !== p.id); S.ui.locked = false;
  const marca = { region: p.region, quando: Date.now() }; passadas.unshift(marca); commit();
  send("POST", `/api/pains/${encodeURIComponent(p.id)}/resolve`).catch(() => {});
  comDesfazer(`${nomeLocal(p.region)} passou`, () => {
    const i = passadas.indexOf(marca); if (i >= 0) passadas.splice(i, 1);
    addPainDe(p); commit();
  });
}

function textoChat(): string {
  const ds = S.pains.map((p) => `${nomeLocal(p.region)} (${NIVEL_DOR[p.intensity]}${p.kind ? `, ${p.kind}` : ""})`);
  return ds.length ? `Estou com dor: ${ds.join("; ")}. Ajuste o treino para não forçar e sugira fortalecimento.` : "Quero ajustar o treino por causa de uma dor.";
}

const LARGO = "(min-width: 960px)";
function useLargo() {
  const [l, set] = useState(() => matchMedia(LARGO).matches);
  useEffect(() => { const m = matchMedia(LARGO), f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return l;
}

function Linhas({ largo }: { largo: boolean }) {
  useEffect(() => { cascata(document.querySelector(".dor-marc"), "dores"); }, []);
  const abrir = (e: MouseEvent, region: string) => {
    if (largo) { D.busca = ""; escolher(region, vistaDe(region)); } else abrirMarcar(e.currentTarget as Element, region);
  };
  return <ul class="dor-marc">{S.pains.map((p) => {
    const ef = painEffects(p), nv = NIVEL_DOR[p.intensity];
    return <li key={p.id} class="dor-li">
      <button type="button" class="dor-row" data-dk={p.region} onClick={(e) => abrir(e, p.region)}
        aria-label={`${nomeLocal(p.region)}: dor ${nv}${p.kind ? `, ${p.kind}` : ""}. Abrir os detalhes`}>
        <i class={`dl dl${p.intensity}`} aria-hidden="true" />
        <span class="b-txt"><b>{nomeLocal(p.region)}</b>
          <span class="sub small">{[nv, p.kind, p.created_at ? `desde ${dataCurta(p.created_at)}` : ""].filter(Boolean).join(" · ")}</span>
          {ef.pre.length > 0 && <span class="small dor-fort"><Lucide nome="circle-check" tam={14} /><span>{ef.pre.slice(0, 2).join(" · ")}</span></span>}
          {ef.blocked.length > 0 && <span class="small sub dor-evita">Evitando: {ef.blocked.slice(0, 4).join(", ")}{ef.blocked.length > 4 ? ` +${ef.blocked.length - 4}` : ""}</span>}
        </span></button>
      <div class="dor-acts">
        {p.intensity > 1 && <button type="button" class="btn sm" onClick={() => melhorou(p)}>Melhorou</button>}
        <button type="button" class="btn sm" onClick={() => passou(p)}><Icon id="check" />Passou</button></div>
    </li>;
  })}</ul>;
}

function Resumo({ largo }: { largo: boolean }) {
  const n = S.pains.length;
  const dor = Object.fromEntries(S.pains.map((p) => [p.region, p.intensity] as [string, number]));
  const ver = (e: MouseEvent) => {
    if (largo) { D.busca = ""; commit(); document.getElementById("dorBuscaLado")?.focus(); } else abrirMarcar(e.currentTarget as Element);
  };
  return <article class="card dor-res">
    <header class="dor-res-cab"><div><p class="dor-k">Marcadas agora</p><h2 class="dor-n num">{n} {n === 1 ? "dor" : "dores"}</h2></div>
      {n > 0 && <p class="dor-leg sub small" aria-hidden="true"><span><i class="dl dl1" />leve</span><span><i class="dl dl2" />média</span><span><i class="dl dl3" />forte</span></p>}</header>
    {n > 0
      ? <><div class="dor-res-corpo"><CorpoEsporo vistas={["frente", "costas"]} dor={dor} legenda cls="so-marcadas" rotulo={`Corpo: ${n} ${n === 1 ? "dor marcada" : "dores marcadas"}, escritas na lista abaixo`} /></div>
        <Linhas largo={largo} /></>
      : <Estado tipo="vazio" titulo="Nenhuma dor marcada">Bom sinal. Se algo doer, marque onde: o treino tira na hora o que força a região e põe fortalecimento no aquecimento.</Estado>}
    <button type="button" class="btn pri dor-abrir" onClick={ver}>{n ? "Ver detalhes" : "Marcar dor"}</button>
  </article>;
}

function saveMeasure() {
  const n = (id: string) => parseFloat(((document.getElementById(id) as HTMLInputElement).value || "").replace(",", "."));
  const braco = n("mBraco"), cintura = n("mCintura"); if (!Number.isFinite(braco) || !Number.isFinite(cintura)) return toast("Preencha braço e cintura");
  S.measures = S.measures.filter((m) => m.date !== today).concat({ date: today, braco, cintura }); commit(); toast("Medidas salvas");
  send("PUT", `/api/measurements/${today}`, { armCm: braco, waistCm: cintura }).catch(() => {});
}
function Medidas() {
  const ms = S.measures, last = ms[ms.length - 1];
  const ws = Object.entries(S.week.checkins).filter(([, c]: any) => c.weightKg).map(([d, c]: any) => [d, c.weightKg] as [string, number]);
  return <>
    <Card><h2>Medidas (a cada 15 dias)</h2><p class="small sub dor-mt">O gráfico que importa para o objetivo: braço sobe, cintura parada.</p>
      <div class="dor-med-g"><div><label class="f" for="mBraco">Braço contraído (cm)</label><input class="input num" id="mBraco" inputMode="decimal" placeholder={last ? fmt(last.braco, 1) : "ex.: 33,5"} /></div>
        <div><label class="f" for="mCintura">Cintura no umbigo (cm)</label><input class="input num" id="mCintura" inputMode="decimal" placeholder={last ? fmt(last.cintura, 1) : "ex.: 79"} /></div></div>
      <button type="button" class="btn sm dor-mt" onClick={saveMeasure}>Salvar medidas</button>
      {ms.length > 0 && <><hr /><div class="grid g2"><div><p class="tiny sub">Braço (cm)</p><Linha values={ms.map((m) => m.braco)} label="Braço" unit=" cm" /></div><div><p class="tiny sub">Cintura (cm)</p><Linha values={ms.map((m) => m.cintura)} label="Cintura" unit=" cm" /></div></div>
        {ms.slice(-4).map((m) => <div key={m.date} class="row between small num dor-med-l"><span class="sub">{m.date.split("-").reverse().slice(0, 2).join("/")}</span><span>braço {fmt(m.braco, 1)} · cintura {fmt(m.cintura, 1)}</span></div>)}</>}</Card>
    <Card><h2>Peso da semana</h2>{ws.length ? <p class="small num dor-mt">{ws.map(([d, w]) => `${DOW_NM[dowIdx(d)]} ${fmt(w, 1)}`).join(" · ")}</p> : <p class="small sub dor-mt">Pese no check-in (opcional).</p>}</Card>
  </>;
}

export default function Corpo() {
  const largo = useLargo();
  return <div class="dor-tela esp-cores">
    <header class="dor-cab"><div><p class="dor-cab-sub">Corpo</p><h1>Dores</h1></div>
      <a class="btn sm" href="#evolucao/corpo"><Icon id="spark" />Evolução</a></header>{/* #147 atalho para a aba Corpo da Evolução */}
    <div class="dor-grade">
      <div class="dor-col-a">
        <Resumo largo={largo} />
        <div class="dor-acoes"><button type="button" class="btn" onClick={() => go(href("chat", [], { texto: textoChat() }))}><Icon id="chat" /><span>Ajustar o treino com o Chat</span></button></div>
        {passadas.length > 0 && <p class="sub small dor-pass">Passaram: {passadas.map((x) => `${nomeLocal(x.region)} (${dataCurta(x.quando)})`).join(" · ")}</p>}
        <Medidas />
      </div>
      {largo && <section class="card dor-col-b" aria-label="Marcar dor"><Marcar /></section>}
    </div>
  </div>;
}
