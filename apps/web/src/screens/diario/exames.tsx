// Diário → Saúde → Exames: colar o texto ou escolher um PDF de até 5 MB (lido NO APARELHO com pdf.js sob demanda).
// Só o texto vai para a análise do Chat e é apagado depois dela (máx. 7 dias). Fica só o resumo estruturado.
// #166 Antes de enviar, o filtro de dado pessoal (core/pii.ts) roda AQUI e a pessoa confere o texto filtrado (prévia
// com Enviar/Cancelar; não existe "enviar sem filtro"). O Worker filtra de novo antes de gravar.
// #231 Lista de permitidos: vão SÓ as linhas de resultado (analito, valor, unidade, referência) + a data da coleta, sem os
// dados da própria conta; a prévia diz quantas linhas ficaram de fora. Sobrou nome depois de Dr/Sra/paciente → pede edição.
import { useState } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { PII_AVISO_HONESTO, cortarPii, filtrarPii, juntarPii, partesPii, previaPiiExame, reduzirLaudo, suspeitaPii } from "@ciclo/core/pii";
import type { ContaPii, ResumoPii } from "@ciclo/core/pii";
import { HttpError } from "../../lib/api/index.ts";
import { Card, Icon, toast } from "../../lib/ui/index.tsx";
import { fmt } from "../../lib/util.ts";
import { D, addExam, removeExam } from "../../lib/diario/estado.ts";
import type { Exame } from "../../lib/diario/estado.ts";

const dia = (ms: number) => new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" }).format(new Date(ms)).replace(".", "");
const ST: Record<string, string> = { dentro: "dentro da referência", fora: "fora da referência", sem_referencia: "sem referência no laudo" };

function ExameCard({ e }: { e: Exame }) {
  const left = Math.max(0, Math.ceil((e.expiresAt - Date.now()) / 864e5));
  const [sure, setSure] = useState(false); // apagar em 2 toques, sem diálogo
  const del = () => { if (!sure) { setSure(true); return; } removeExam(e.id).catch(() => {}); };
  return <Card>
    <div class="row between start"><div style="min-width:0"><p class="kicker">Enviado em {dia(e.createdAt)}{e.summary?.data ? ` · laudo de ${e.summary.data.split("-").reverse().join("/")}` : ""}</p><h3 style="margin-top:2px">{e.label}</h3></div>
      {sure ? <button type="button" class="btn sm danger" onClick={del}>Apagar?</button>
        : <button type="button" class="iconbtn" onClick={del} aria-label={`Apagar ${e.label}`}><Icon id="x" /></button>}</div>
    {e.status === "pendente" && <p class="small" style="margin-top:8px"><span class="badge warn">aguardando o Chat</span> <span class="sub">o texto é apagado na análise ou em {left} dia(s)</span></p>}
    {e.status === "expirado" && <p class="small sub" style="margin-top:8px"><span class="badge">texto apagado</span> 7 dias sem análise. Envie de novo se quiser.</p>}
    {e.summary && <>
      <ul class="ex-marc">{e.summary.marcadores.map((m, i) => <li key={i} class={`st-${m.status}`}>
        <span class="ex-nome">{m.nome}</span>
        <span class="num ex-val">{typeof m.valor === "number" ? fmt(m.valor, m.valor % 1 ? 1 : 0) : m.valor}{m.unidade ? ` ${m.unidade}` : ""}</span>
        <span class="tiny sub ex-ref">{m.referencia ? `ref. ${m.referencia} · ` : ""}<b class={`ex-st ${m.status}`}>{ST[m.status]}</b></span></li>)}</ul>
      {e.summary.mudancas.length > 0 && <><h3 style="margin-top:12px">O que muda no plano</h3><ul class="small" style="margin:6px 0 0;padding-left:18px;display:grid;gap:4px">{e.summary.mudancas.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      <p class="tiny sub dia-aviso"><Icon id="info" />{e.summary.aviso}</p></>}
  </Card>;
}

interface Previa { texto: string; label: string; resumo: ResumoPii; descartadas: number; suspeito: boolean; /** linhas de resultado (sem a data da coleta) */ resultados: number }
const linhas = (n: number) => (n === 1 ? "1 linha ficou de fora" : `${n} linhas ficaram de fora`);
/** Identificadores da própria conta (saem do texto antes de enviar; o Worker repete). */
function contaPii(): ContaPii {
  const a = S.account as { name?: string | null; sobrenome?: string | null; email?: string | null; nascimento?: string | null } | null;
  return { nome: a?.name ?? null, sobrenome: a?.sobrenome ?? null, email: a?.email ?? null, nascimento: a?.nascimento ?? null };
}

/** Prévia do que vai ser enviado: o texto já filtrado, com os marcadores destacados (renderizado como texto). */
function PreviaExame({ p, busy, onEnviar, onCancelar }: { p: Previa; busy: boolean; onEnviar: () => void; onCancelar: () => void }) {
  const semResultado = p.resultados === 0, bloqueado = semResultado || p.suspeito;
  // #231/#239 suspeito: o título nunca diz "não encontramos dado pessoal" (contradiz o alerta logo abaixo); se algo saiu,
  // ele ainda conta o que saiu e avisa que sobrou um nome
  return <>
    <h2>Confira antes de enviar</h2>
    {(!p.suspeito || p.resumo.total > 0) && <p class="small dia-aviso ex-pii" role="status"><Icon id="info" /><span>{previaPiiExame(p.resumo, p.suspeito)}</span></p>}
    <p class="small" style="margin-top:4px">{p.descartadas > 0
      ? `Vão só as linhas de resultado e a data da coleta. ${linhas(p.descartadas)} (cabeçalho, cadastro, observações).`
      : "Vão só as linhas de resultado e a data da coleta."}</p>
    <p class="tiny sub" style="margin-top:4px">{PII_AVISO_HONESTO}</p>
    {p.suspeito && <p class="small dia-aviso" id="exBloqueio" role="alert" style="margin-top:8px"><Icon id="info" /><span>Parece haver o nome de uma pessoa depois de Dr., Sra. ou paciente. Cancele, tire o nome do texto e confira de novo.</span></p>}
    <p class="small" style="margin-top:12px"><span class="sub">Nome:</span> {p.label || "Exame"}</p>
    {semResultado && !p.suspeito && <p class="small" id="exBloqueio" role="status" style="margin-top:8px">Não achamos linhas de resultado (analito, valor e unidade). Cancele e cole o trecho dos resultados do laudo.</p>}
    {p.texto && <div class="ex-previa" tabIndex={0} role="region" aria-label="Texto que será enviado">
      {partesPii(p.texto).map((x, i) => (x.marca ? <mark key={i}>{x.t}</mark> : x.t))}</div>}
    <div class="ex-acoes">
      <button type="button" class="btn" disabled={busy} onClick={onCancelar}>Cancelar</button>
      <button type="button" class="btn pri" disabled={busy || bloqueado} aria-describedby={bloqueado ? "exBloqueio" : undefined} onClick={onEnviar}><Icon id="send" />{busy ? "Enviando…" : "Enviar"}</button></div>
  </>;
}

export function Exames() {
  const [label, setLabel] = useState(""), [text, setText] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const [previa, setPrevia] = useState<Previa | null>(null);
  /** Roda o filtro no aparelho (texto e nome do exame) e abre a prévia. */
  function conferir(t = text, l = label) {
    if (!t.trim()) return toast("Cole o texto ou escolha um PDF");
    const conta = contaPii(), ft = reduzirLaudo(t.trim(), { conta }), fl = filtrarPii(l.trim(), { conta });
    setPrevia({ texto: cortarPii(ft.texto, C.EXAM_MAX_TEXT), label: cortarPii(fl.texto, 80), resumo: juntarPii(ft.pii, fl), // o marcador é mais longo que o dado
      descartadas: ft.descartadas, resultados: ft.resultados, suspeito: ft.suspeito || suspeitaPii(fl.texto) });
  }
  async function pickPdf(f: File | undefined) {
    if (!f) return;
    const err = C.checkExamFile({ size: f.size, type: f.type });
    if (err) { setMsg(err); return; }
    setBusy(true); setMsg("Lendo o PDF aqui no aparelho…");
    let mod: typeof import("./pdf.ts");
    try { mod = await import("./pdf.ts"); } // pdf.js só carrega aqui (ADR-0009)
    catch { setBusy(false); setMsg("O app foi atualizado: feche e abra o Ciclo de novo para ler o PDF (ou cole o texto)."); return; }
    try {
      const { pdfText } = mod;
      const r = await pdfText(f, C.EXAM_MAX_TEXT);
      if (!r.text) { setMsg("Não achei texto no PDF (é foto/escaneado?). Cole o texto do laudo."); return; }
      const nome = label || f.name.replace(/\.pdf$/i, "").slice(0, 80);
      setText(r.text); setLabel(nome);
      conferir(r.text, nome);
      setMsg(`${r.pages} página(s) lidas${r.truncated ? " (cortado no limite)" : ""}.`);
    } catch { setMsg("Não consegui ler este PDF. Cole o texto do laudo."); }
    finally { setBusy(false); }
  }
  async function enviar() {
    if (!previa) return;
    setBusy(true);
    try { await addExam(previa.label, previa.texto); setText(""); setLabel(""); setMsg(""); setPrevia(null); toast("Enviado · o Chat analisa e o texto é apagado depois"); }
    catch (e) { // erro já avisado (toast); 422 = sobrou nome: volta para o texto para editar
      if (e instanceof HttpError && e.status === 422) { setPrevia(null); setMsg("Parece haver o nome de uma pessoa no texto. Tire o nome e confira de novo."); }
    } finally { setBusy(false); }
  }
  const cancelar = () => { setPrevia(null); setMsg("Nada foi enviado. Edite o texto, se quiser, e confira de novo."); };
  return <>
    <p class="kicker">Diário · Saúde</p><h1 style="margin-bottom:14px">Exames</h1>
    <div class="grid dash"><div class="stack">
      <Card>{previa ? <PreviaExame p={previa} busy={busy} onEnviar={enviar} onCancelar={cancelar} /> : <><h2>Novo exame</h2>
        <p class="small sub" style="margin-top:4px">O PDF é lido aqui no aparelho e não é guardado. Só o texto vai para o Chat e é apagado depois da análise (no máximo 7 dias). Fica o resumo.</p>
        <label class="f" for="exLabel" style="margin-top:12px">Nome</label>
        <input class="input" id="exLabel" maxLength={80} placeholder="ex.: Exame de sangue de outubro" value={label} onInput={(e) => setLabel(e.currentTarget.value)} />
        <label class="btn full ex-file" style="margin-top:12px"><Icon id="plus" />Escolher PDF (até 5 MB)
          <input type="file" accept="application/pdf" class="ex-file-in" disabled={busy} onChange={(e) => { pickPdf(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} /></label>
        {msg && <p class="small" role="status" style="margin-top:8px">{msg}</p>}
        <label class="f" for="exText" style="margin-top:12px">Texto do laudo</label>
        <textarea class="input" id="exText" rows={6} maxLength={C.EXAM_MAX_TEXT} placeholder="ou cole aqui o texto do laudo" value={text} onInput={(e) => setText(e.currentTarget.value)} />
        <p class="tiny sub num" style="margin-top:4px">{fmt(text.length)} / {fmt(C.EXAM_MAX_TEXT)} caracteres</p>
        <button type="button" class="btn pri full" style="margin-top:12px" disabled={busy || !text.trim()} onClick={() => conferir()} aria-describedby="exHint">Conferir antes de enviar</button>
        <p class="tiny sub" id="exHint" style="margin-top:6px">{busy ? "Aguarde: lendo o PDF…" : !text.trim() ? "Falta o texto: escolha um PDF ou cole o laudo acima." : "Antes de enviar, deixamos só as linhas de resultado, tiramos nome, documento e contato, e você confere."}</p></>}</Card></div>
      <div class="stack">{D.exams.length ? D.exams.map((e) => <ExameCard key={e.id} e={e} />)
        : <Card><p class="small sub">Nenhum exame ainda. O resumo mostra vitamina D, ferritina, glicemia, perfil lipídico, testosterona, TSH etc., com “dentro/fora da referência” do próprio laudo.</p></Card>}</div></div>
  </>;
}
