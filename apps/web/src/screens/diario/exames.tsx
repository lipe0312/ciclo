// Diário → Saúde → Exames: colar o texto ou escolher um PDF de até 5 MB (lido NO APARELHO com pdf.js sob demanda).
// #380 o aviso exibido é sempre o EXAM_AVISO atual (também em resumo antigo, sem reescrever o dado salvo); mudancas = pontos para levar ao médico.
// Só o texto vai para a análise do Chat e é apagado depois dela (máx. 7 dias). Fica só o resumo estruturado.
// #166 Antes de enviar, o filtro de dado pessoal (core/pii.ts) roda AQUI e a pessoa confere o texto filtrado (prévia
// com Enviar/Cancelar; não existe "enviar sem filtro"). O Worker filtra de novo antes de gravar.
// #231 Lista de permitidos: vão SÓ as linhas de resultado (analito, valor, unidade, referência) + a data da coleta, sem os
// dados da própria conta; a prévia diz quantas linhas ficaram de fora. Sobrou nome (#355 ONDE_NOME_PII: Dr., Sra., Dona,
// paciente, rótulo "Nome:", sobrenome solto) → pede edição e diz onde procurar.
import { useEffect, useRef, useState } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { ONDE_NOME_PII, PII_AVISO_HONESTO, cortarPii, filtrarPii, juntarPii, partesPii, previaPiiExame, reduzirLaudo, suspeitaPii } from "@ciclo/core/pii";
import type { ContaPii, ResumoPii } from "@ciclo/core/pii";
import { HttpError } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { fmt } from "../../lib/util.ts";
import { D, addExam, removeExam } from "../../lib/diario/estado.ts";
import type { Exame } from "../../lib/diario/estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { closeSheet, openSheet, SheetHead } from "../../lib/folha/index.tsx";
import { Estado, avisarErro, textoDoErro } from "../../lib/aviso/index.tsx";
import { EncheBotao, classeBotao } from "../../lib/ui/botao.tsx";
import "../../lib/ui/botao-motion.css"; // #543 o CSS do progresso não vai mais no pacote inicial
import { useProgresso } from "../../lib/ui/progresso.ts";
import { PROGRESSO } from "@ciclo/core";
import { apagarRascunho, contaDoRascunho, gravarSeMexeu, lerRascunho } from "../../lib/store/rascunhos.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";

const dia = (ms: number) => new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" }).format(new Date(ms)).replace(".", "");
const ST: Record<string, string> = { dentro: "dentro da referência", fora: "fora da referência", sem_referencia: "sem referência no laudo" };

/** Detalhe do exame numa folha (preview D-04 §1.8): marcadores, pontos para o médico e Apagar com 2º toque. Lê o exame de D.exams a cada desenho. */
function DetalheExame({ id }: { id: string }) {
  const e = D.exams.find((x) => x.id === id);
  const [sure, setSure] = useState(false); // apagar em 2 toques, sem diálogo
  const [erro, setErro] = useState(false);
  const tempo = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(tempo.current), []); // desmontou: o prazo de 3 s não fica solto
  const del = () => {
    if (!e) return;
    if (!sure) { setSure(true); clearTimeout(tempo.current); tempo.current = window.setTimeout(() => setSure(false), 3000); return; }
    clearTimeout(tempo.current);
    removeExam(e.id).then(closeSheet, (x) => { setSure(false); setErro(true); avisarErro(textoDoErro(x, "Não deu para apagar o exame. Ele continua na lista.")); });
  };
  if (!e) return <div class="ex-detalhe"><SheetHead kicker="" title="Exame" /><p class="small sub">Este exame não está mais na lista.</p></div>;
  const left = Math.max(0, Math.ceil((e.expiresAt - Date.now()) / 864e5));
  return <div class="ex-detalhe">
    <SheetHead kicker={`Enviado em ${dia(e.createdAt)}${e.summary?.data ? ` · laudo de ${e.summary.data.split("-").reverse().join("/")}` : ""}`} title={e.label} />
    {e.status === "pendente" && <Dica estado="atencao">aguardando o Chat <span class="sub">· o texto é apagado na análise ou em {left} dia(s)</span></Dica>}
    {e.status === "expirado" && <p class="small sub"><span class="badge">texto apagado</span> 7 dias sem análise. Envie de novo se quiser.</p>}
    {e.summary && <>
      <ul class="ex-marc">{e.summary.marcadores.map((m, i) => <li key={i} class={`st-${m.status}`}>
        <span class="ex-nome">{m.nome}</span>
        <span class="num ex-val">{typeof m.valor === "number" ? fmt(m.valor, m.valor % 1 ? 1 : 0) : m.valor}{m.unidade ? ` ${m.unidade}` : ""}</span>
        <span class="tiny sub ex-ref">{m.referencia ? `ref. ${m.referencia} · ` : ""}<b class={`ex-st ${m.status}`}>{ST[m.status]}</b></span></li>)}</ul>
      {e.summary.mudancas.length > 0 && <><h3 class="ex-h3">Pontos para conversar com o médico</h3><ul class="small ex-pontos">{e.summary.mudancas.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      <Dica estado="info" texto role="note" cls="dia-aviso">{C.EXAM_AVISO}</Dica></>}
    {erro && <Dica estado="atencao" texto role="alert">Não apagou. O exame continua na lista.</Dica>}
    {e.status === "expirado" && <Botao v="pri" cheio onClick={(ev) => { closeSheet(); setTimeout(() => openSheet(() => <FormExame inicial={e.label} />, undefined, { de: ev.currentTarget, grande: true }), 0); }}><Icon id="send" />Enviar de novo</Botao>}
    {sure ? <Botao v="perigo" cheio onClick={del}>Apagar? Toque de novo</Botao> : <Botao cheio onClick={del}><Icon id="x" />Apagar este exame</Botao>}
  </div>;
}

function ExameLinha({ e }: { e: Exame }) {
  const estado = e.status === "pendente" ? <Dica estado="atencao">aguardando o Chat</Dica> : e.status === "expirado" ? <span class="badge">texto apagado</span> : <Dica estado="feito">analisado</Dica>;
  return <Linha icone="info" alta titulo={e.label} sub={`Enviado em ${dia(e.createdAt)}`} valor={estado}
    onClick={(ev) => { const de = ev.currentTarget; openSheet(() => <DetalheExame id={e.id} />, undefined, { de, grande: true }); }} />;
}

interface Previa { texto: string; label: string; resumo: ResumoPii; descartadas: number; suspeito: boolean; /** linhas de resultado (sem a data da coleta) */ resultados: number;
  /** #313 cara de nome numa linha que ficou de fora (não vai, mas avisa) */ suspeitoFora: boolean }
const linhas = (n: number) => (n === 1 ? "1 linha ficou de fora" : `${n} linhas ficaram de fora`);
/** Identificadores da própria conta (saem do texto antes de enviar; o Worker repete). */
function contaPii(): ContaPii {
  const a = S.account as { name?: string | null; sobrenome?: string | null; email?: string | null; nascimento?: string | null } | null;
  return { nome: a?.name ?? null, sobrenome: a?.sobrenome ?? null, email: a?.email ?? null, nascimento: a?.nascimento ?? null };
}

/** Prévia do que vai ser enviado: o texto já filtrado, com os marcadores destacados (renderizado como texto). */
function PreviaExame({ p, busy, onEnviar, onCancelar }: { p: Previa; busy: boolean; onEnviar: () => void; onCancelar: () => void }) {
  const semResultado = p.resultados === 0, bloqueado = semResultado || p.suspeito;
  // #313 um aviso só: o que saiu e, se o envio está bloqueado (nome que sobrou ou nenhuma linha de resultado), por quê e
  // o que fazer; a suspeita numa linha descartada também aparece (não vai, mas a pessoa fica sabendo)
  return <>
    <h2>{bloqueado ? "Ainda não dá para enviar" : "Confira antes de enviar"}</h2>
    <Dica estado={bloqueado ? "atencao" : "info"} texto role={bloqueado ? "alert" : "status"} cls="dia-aviso ex-pii" id="exBloqueio">{previaPiiExame(p.resumo, { suspeito: p.suspeito, suspeitoFora: p.suspeitoFora, semResultado })}</Dica>
    {!semResultado && <p class="small ex-mt4">{p.descartadas > 0
      ? `Vão só as linhas de resultado e a data da coleta. ${linhas(p.descartadas)} (cabeçalho, cadastro, observações).`
      : "Vão só as linhas de resultado e a data da coleta."}</p>}
    <p class="tiny sub ex-mt4">{PII_AVISO_HONESTO}</p>
    {!semResultado && <p class="small ex-mt12"><span class="sub">Nome:</span> {p.label || "Exame"}</p>}
    {p.texto && <div class="ex-previa" tabIndex={0} role="region" aria-label="Texto que será enviado">
      {partesPii(p.texto).map((x, i) => (x.marca ? <mark key={i}>{x.t}</mark> : x.t))}</div>}
    <div class="ex-acoes">
      <Botao disabled={busy} onClick={onCancelar}>Cancelar</Botao>
      <Botao v="pri" disabled={busy || bloqueado} aria-describedby={bloqueado ? "exBloqueio" : undefined} onClick={onEnviar}><Icon id="send" />{busy ? "Enviando…" : "Enviar"}</Botao></div>
  </>;
}

/** #757 O nome, o texto ainda não enviado e a rolagem do campo, presos à conta (lib/store/rascunhos.ts). */
const RASC = "exame";
interface RascunhoExame { n: string; t: string; r?: number }

export function FormExame({ inicial }: { inicial: string }) {
  const [antes] = useState(() => lerRascunho<RascunhoExame>(RASC));
  const [label, setLabel] = useState(antes?.n || inicial), [text, setText] = useState(antes?.t ?? ""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const [recuperado, setRecuperado] = useState(!!antes), campo = useRef<HTMLTextAreaElement>(null), rolagem = useRef(antes?.r ?? 0), dona = useRef(contaDoRascunho());
  const guardar = () => { if (contaDoRascunho() === dona.current) gravarSeMexeu(RASC, { n: label, t: text, r: rolagem.current }, !text.trim() && (!label.trim() || label === inicial)); };
  useEffect(guardar, [label, text]);
  useEffect(() => { if (campo.current) campo.current.scrollTop = rolagem.current; }, []);
  const descartar = () => { apagarRascunho(RASC); setLabel(inicial); setText(""); setMsg(""); setPrevia(null); setRecuperado(false); rolagem.current = 0; };
  const [previa, setPrevia] = useState<Previa | null>(null);
  const lendo = useProgresso(); // #517 o "Escolher PDF" enche pelas páginas lidas (progresso real)
  /** Roda o filtro no aparelho (texto e nome do exame) e abre a prévia. */
  function conferir(t = text, l = label) {
    if (!t.trim()) return toast("Cole o texto ou escolha um PDF");
    const conta = contaPii(), ft = reduzirLaudo(t.trim(), { conta }), fl = filtrarPii(l.trim(), { conta });
    setPrevia({ texto: cortarPii(ft.texto, C.EXAM_MAX_TEXT), label: cortarPii(fl.texto, 80), resumo: juntarPii(ft.pii, fl), // o marcador é mais longo que o dado
      descartadas: ft.descartadas, resultados: ft.resultados, suspeito: ft.suspeito || suspeitaPii(fl.texto), suspeitoFora: ft.suspeitoFora });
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
      const r = await pdfText(f, C.EXAM_MAX_TEXT, lendo.de);
      if (!r.text) { setMsg("Não achei texto no PDF (é foto/escaneado?). Cole o texto do laudo."); return; }
      const nome = label || f.name.replace(/\.pdf$/i, "").slice(0, 80);
      setText(r.text); setLabel(nome);
      await lendo.pronto(PROGRESSO.seguirMs); // #517 fecha o ciclo à vista (enche → Pronto) antes de a prévia tirar o seletor da tela
      conferir(r.text, nome);
      setMsg(`${r.pages} página(s) lidas${r.truncated ? " (cortado no limite)" : ""}.`);
    } catch { setMsg("Não consegui ler este PDF. Cole o texto do laudo."); }
    finally { setBusy(false); lendo.zera(); }
  }
  async function enviar() {
    if (!previa) return;
    setBusy(true);
    try { await addExam(previa.label, previa.texto); apagarRascunho(RASC); setText(""); setLabel(""); setMsg(""); setPrevia(null); closeSheet(); toast("Enviado · o Chat analisa e o texto é apagado depois"); }
    catch (e) { // erro já avisado (toast); 422 = sobrou nome: volta para o texto para editar
      if (e instanceof HttpError && e.status === 422) { setPrevia(null); setMsg(`Parece haver o nome de uma pessoa no texto (${ONDE_NOME_PII}). Tire o nome e confira de novo.`); }
    } finally { setBusy(false); }
  }
  const cancelar = () => { setPrevia(null); setMsg("Nada foi enviado. Edite o texto, se quiser, e confira de novo."); };
  return <div class="ex-form"><SheetHead kicker="Diário · Saúde" title="Novo exame" />
    {previa ? <PreviaExame p={previa} busy={busy} onEnviar={enviar} onCancelar={cancelar} /> : <><p class="small sub ex-mt4">O PDF é lido aqui no aparelho e não é guardado. Só o texto vai para o Chat e é apagado depois da análise (no máximo 7 dias). Fica o resumo.</p>
        {recuperado && <AvisoRascunho oQue="texto" onDescartar={descartar} />}
        <label class="f ex-mt12" for="exLabel">Nome</label>
        <input class="input" id="exLabel" maxLength={80} placeholder="ex.: Exame de sangue de outubro" value={label} onInput={(e) => setLabel(e.currentTarget.value)} />
        <label class={classeBotao({ cheio: true, cls: `ex-file ex-mt12 com-enche${lendo.valor === "pronto" ? " pronto" : ""}` })}><span class="botao-rot"><Icon id="plus" />Escolher PDF (até 5 MB)</span>
          <EncheBotao p={lendo.valor} /><input type="file" accept="application/pdf" class="ex-file-in" disabled={busy} onChange={(e) => { pickPdf(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} /></label>
        {msg && <p class="small ex-mt8" role="status">{msg}</p>}
        <label class="f ex-mt12" for="exText">Texto do laudo</label>
        <textarea class="input" id="exText" ref={campo} rows={6} maxLength={C.EXAM_MAX_TEXT} placeholder="ou cole aqui o texto do laudo" value={text} onInput={(e) => setText(e.currentTarget.value)}
          onScroll={(e) => { rolagem.current = e.currentTarget.scrollTop; guardar(); }} />
        <p class="tiny sub num ex-mt4">{fmt(text.length)} / {fmt(C.EXAM_MAX_TEXT)} caracteres</p>
        <Botao v="pri" cheio cls="dia-acao" disabled={busy || !text.trim()} onClick={() => conferir()} aria-describedby="exHint">Conferir antes de enviar</Botao>
        <p class="tiny sub ex-mt6" id="exHint">{busy ? "Aguarde: lendo o PDF…" : !text.trim() ? "Falta o texto: escolha um PDF ou cole o laudo acima." : "Antes de enviar, deixamos só as linhas de resultado, tiramos nome, documento e contato, e você confere."}</p></>}</div>;
}

export function Exames() {
  const novo = (e: { currentTarget: Element }, inicial = "") => openSheet(() => <FormExame inicial={inicial} />, undefined, { de: e.currentTarget, grande: true });
  return <>
    <p class="kicker">Diário · Saúde</p><h1 class="dia-h1">Exames</h1>
    <div class="stack ex-lista">
      {D.exams.length ? <Cartao tag="nav" cls="linhas" aria-label="Exames enviados">{D.exams.map((e) => <ExameLinha key={e.id} e={e} />)}</Cartao>
        : <Cartao><Estado tipo="vazio" titulo="Nenhum exame ainda">O resumo mostra vitamina D, ferritina, glicemia, perfil lipídico, testosterona, TSH etc., com “dentro/fora da referência” do próprio laudo.</Estado></Cartao>}
      <Botao v="pri" grande cheio onClick={(e) => novo(e)}><Icon id="plus" />Novo exame</Botao>
    </div>
  </>;
}
