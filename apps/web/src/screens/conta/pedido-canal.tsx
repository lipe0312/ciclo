// #621 Pessoas → Pedido pelo contato: a administração abre, em nome da pessoa, a exclusão ou o bloqueio que chegou por e-mail
// (docs/18 §3.4 e §6.3), e desfaz para quem não consegue. Escolhe a conta e digita o e-mail do cadastro
// (o servidor confere, sem guardar); só então vê o que impede cada pedido, diz como conferiu a identidade e o dia; a consequência, com a data, aparece
// antes de confirmar. Não há campo para escrever sobre a pessoa nem anexo. Aberto o pedido, a resposta pronta fica à vista até
// marcar que respondeu. O servidor decide tudo de novo (só a administração, Face ID recente). Baixa só ao abrir a seção.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";

export interface PessoaCanal { id: string; nome: string; role: string; emRevisao?: boolean; createdAt: number; lastSeenAt?: number | null; canalExclusaoEm?: number; bloqueadoAte?: number; bloqueioRenovado?: boolean; responder?: C.ParaResponder[] }
type Acao = C.TipoCanal | "desfazer_exclusao" | "desfazer_bloqueio";
/** POST …/pedido/conferir: o que impede cada pedido nesta conta, a exclusão marcada e a data mínima de uma nova. */
export interface Opcoes { impede: Partial<Record<C.TipoCanal, { code: string; erro: string }>>; exclusaoEm: number | null; naoAntes: number | null }
type Resta = "revisao" | "bloqueio" | "exclusao" | null;
const ROTULO: Record<Acao, string> = { eliminar_conta: "Apagar a conta", bloquear_conta: "Bloquear por 30 dias", renovar_bloqueio: "Renovar o bloqueio por mais 30 dias", desfazer_exclusao: "Desfazer a exclusão", desfazer_bloqueio: "Liberar o bloqueio" };
const BOTAO: Record<Acao, string> = { eliminar_conta: "Marcar para apagar", bloquear_conta: "Bloquear a conta", renovar_bloqueio: "Renovar o bloqueio", desfazer_exclusao: "Desfazer a exclusão", desfazer_bloqueio: "Liberar a conta" };
const abre = (a: Acao): a is C.TipoCanal => !a.startsWith("desfazer");
const DIA_MS = 86_400_000;
const data = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "nunca");
const simples = (n: string) => n.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
/** Quantas contas de treino têm este nome (sem acento nem maiúscula): com 2 ou mais, a tela avisa. */
export const comEsteNome = (pessoas: PessoaCanal[], p: PessoaCanal) => pessoas.filter((x) => x.role === "user" && simples(x.nome) === simples(p.nome)).length;

/** O que dá para fazer com esta conta agora: o que o servidor impede por completo não aparece (o motivo aparece como aviso). */
export function acoesDaPessoa(p: PessoaCanal, op: Opcoes): Acao[] {
  return [...C.TIPOS_CANAL.filter((t) => !op.impede[t]), ...(p.bloqueadoAte ? ["desfazer_bloqueio" as const] : []), ...(op.exclusaoEm ? ["desfazer_exclusao" as const] : [])];
}
/** Os avisos ao escolher a conta, sem repetir o que a tela já diz (bloqueada até…) nem o óbvio (não está bloqueada). */
export const avisosDaConta = (op: Opcoes) => [...new Set(C.TIPOS_CANAL.flatMap((t) => {
  const i = op.impede[t];
  return !i || ["sem_bloqueio", "ja_bloqueada", "bloqueio_ja_renovado"].includes(i.code) ? [] : [i.erro.charAt(0).toUpperCase() + i.erro.slice(1) + (i.erro.endsWith(".") ? "" : ".")];
}))];

const RESTA = (p: PessoaCanal, r: Resta) => (r === "revisao" ? "A conta segue em revisão por idade: o uso continua parado." : r === "bloqueio" ? `A conta segue bloqueada${p.bloqueadoAte ? ` até ${C.dataHoraRevisao(p.bloqueadoAte)}` : ""}.`
  : r === "exclusao" ? "A conta segue marcada para apagar." : "O uso volta.");
/** O que vai acontecer, com a data, antes de confirmar. `atraso` = passa dos 15 dias do pedido. null = dia inválido. */
export function consequencia(p: PessoaCanal, acao: Acao, dia: string, agora: number, op: Pick<Opcoes, "naoAntes" | "exclusaoEm">): { texto: string; atraso?: boolean } | null {
  if (acao === "desfazer_exclusao") return { texto: `A exclusão da conta de ${p.nome} é cancelada. Nada foi apagado. ${RESTA(p, p.emRevisao ? "revisao" : p.bloqueadoAte ? "bloqueio" : null)} Se ela já começou, não tem volta.` };
  if (acao === "desfazer_bloqueio") return { texto: `O bloqueio da conta de ${p.nome} acaba agora. ${RESTA(p, op.exclusaoEm ? "exclusao" : p.emRevisao ? "revisao" : null)}` };
  if (acao === "renovar_bloqueio") return { texto: `O bloqueio vai até ${C.dataHoraRevisao(p.bloqueadoAte! + C.BLOQUEIO_MS)} e acaba sozinho. Só dá para renovar uma vez.` };
  if (acao === "bloquear_conta") return { texto: `Os aparelhos de ${p.nome} saem agora e o uso para até ${C.dataHoraRevisao(agora + C.BLOQUEIO_MS)}. Nada é apagado e a conta volta sozinha. A pessoa pode liberar antes, ao entrar.` };
  const recebido = C.lerRecebido(dia, agora, p.createdAt);
  if (!recebido.ok) return null;
  const executa = C.executarPeloCanal(recebido.valor, agora, op.naoAntes);
  return { atraso: C.passaDoPrazo(recebido.valor, executa), texto: `Os aparelhos de ${p.nome} saem agora e o uso para. A conta e todos os dados são apagados, sem volta, 48 horas ou mais depois de você marcar “Já respondi”, e nunca antes de ${C.dataHoraRevisao(executa)}. Até lá, a pessoa vê o aviso ao entrar e pode desfazer.` };
}

/** O que falta responder: o texto pronto, para o e-mail do cadastro (também quando quem pediu foi um representante). */
function Responder({ p, r, onFeito }: { p: PessoaCanal; r: C.ParaResponder; onFeito: () => Promise<void> }) {
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const texto = C.respostaDoPedido(r, location.origin);
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); toast("Resposta copiada"); } catch { toast("Selecione e copie o texto", { tom: "info" }); } };
  const marcar = async () => {
    if (busy) return;
    setBusy(true); setErro("");
    try { await comFaceId(() => api("POST", `/api/account/people/${encodeURIComponent(p.id)}/pedido/respondido`, { assunto: r.assunto })); toast("Marcado como respondido"); await onFeito(); }
    catch (e) { setErro(erroPasskey(e)); } finally { setBusy(false); }
  };
  return <section class="pc-responder" aria-label={`Resposta para ${p.nome}`}>
    <p><strong>Falta responder: {p.nome}</strong></p>
    <p class="small sub">Mande este texto ao <b>e-mail do cadastro</b>{r.prova === "segundo_canal" ? "" : ", mesmo que outra pessoa tenha pedido: é assim que ela fica sabendo"}. {r.assunto === "exclusao" ? "Só marque depois de mandar: as 48 horas contam daí, e sem isso a conta não é apagada." : "O pedido só conta como avisado quando você marcar."}</p>
    {r.recebidoEm && C.passaDoPrazo(r.recebidoEm, r.ate) && r.assunto === "exclusao" && <p class="small"><b>Passou dos 15 dias:</b> troque o trecho entre colchetes pelo motivo do atraso.</p>}
    <pre class="pc-texto" tabIndex={0}>{texto}</pre>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    <div class="row wrapx" style="gap:8px">
      <Botao v="pri" onClick={() => void copiar()}>Copiar resposta</Botao>
      <Botao disabled={busy} aria-label={`Já respondi: ${p.nome}`} onClick={() => void marcar()}>{busy ? "Aguardando o Face ID…" : "Já respondi"}</Botao>
    </div>
  </section>;
}

export function PedidoCanal({ pessoas, onFeito }: { pessoas: PessoaCanal[]; onFeito: () => Promise<void> }) {
  const [id, setId] = useState("");
  const [op, setOp] = useState<Opcoes | null>(null);
  const [acao, setAcao] = useState<Acao | "">("");
  const [email, setEmail] = useState("");
  const [prova, setProva] = useState<C.ProvaCanal | "">("");
  const hoje = C.hojeCadastro(Date.now());
  const [dia, setDia] = useState(hoje);
  const [revisando, setRevisando] = useState(false);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [vendo, setVendo] = useState(false);
  const [feito, setFeito] = useState("");
  const alvo = useRef<HTMLDivElement>(null), topo = useRef<HTMLDivElement>(null), aviso = useRef<HTMLDivElement>(null), campo = useRef<HTMLSelectElement>(null), ver = useRef<HTMLElement>(null), pedido = useRef<HTMLSelectElement>(null);
  const vez = useRef(0), foco = useRef<"" | "ver" | "erro" | "pedido">("");
  const contas = pessoas.filter((p) => p.role === "user"), pendentes = contas.flatMap((p) => (p.responder ?? []).map((r) => ({ p, r })));
  // ao abrir a seção: o que falta responder vem antes; sem nada, o primeiro campo
  useEffect(() => { (pendentes.length ? topo.current : campo.current)?.focus(); }, []);
  useEffect(() => { if (revisando) alvo.current?.focus(); else if (feito) topo.current?.focus(); }, [revisando, feito]);
  useEffect(() => { // a confirmação fechou: o foco volta ao botão que a abriu, ou vai ao erro que a substituiu. Conta conferida: ao pedido
    const f = foco.current; if (!f || revisando) return;
    const no = f === "erro" ? aviso.current : f === "pedido" ? pedido.current : ver.current;
    if (no) { foco.current = ""; no.focus(); } // ainda não está na tela: fica para a próxima pintura
  });
  const p = contas.find((x) => x.id === id);
  const mudar = (f: () => void) => { f(); setRevisando(false); setErro(""); setFeito(""); };
  const base = (x: string) => `/api/account/people/${encodeURIComponent(x)}/pedido`;
  /** Trocou a conta ou o e-mail: o que foi conferido antes não vale mais. */
  const esquecer = () => { vez.current++; setOp(null); setVendo(false); setAcao(""); setProva(""); };
  const conferir = async (x: string, depois: "" | "pedido") => {
    esquecer(); setVendo(true);
    const n = vez.current;
    try { const r = await comFaceId(() => api<Opcoes>("POST", `${base(x)}/conferir`, { email })); if (n === vez.current) { foco.current = depois; setOp(r); } }
    catch (e) { if (n === vez.current) { foco.current = "erro"; setErro(erroPasskey(e)); } }
    finally { if (n === vez.current) setVendo(false); }
  };
  const escolher = (x: string) => mudar(() => { esquecer(); setId(x); setEmail(""); });
  const texto = p && op && acao ? consequencia(p, acao, dia, Date.now(), op) : null;
  const recebido = p && acao === "eliminar_conta" ? C.lerRecebido(dia, Date.now(), p.createdAt) : null;
  const falta = !p ? "Escolha a conta." : !C.emailValido(email) ? "Digite o e-mail do cadastro da pessoa." : !op ? "" : !acao ? "Escolha o pedido."
    : !prova ? "Diga como você conferiu a identidade: só o e-mail não basta."
    : recebido && !recebido.ok ? recebido.erro.charAt(0).toUpperCase() + recebido.erro.slice(1) + "." : "";
  const cancelar = () => { foco.current = "ver"; setRevisando(false); };
  const confirmar = async () => {
    if (busy || falta || !p || !op || !acao) return;
    setBusy(true); setErro("");
    try {
      const r = await comFaceId(() => abre(acao)
        ? api<{ naoAntes?: number; bloqueadoAte?: number; resta?: Resta }>("POST", base(p.id), { tipo: acao, prova, email, ...(acao === "eliminar_conta" ? { recebidoEm: dia } : {}) })
        : api<{ naoAntes?: number; bloqueadoAte?: number; resta?: Resta }>("POST", `${base(p.id)}/desfazer`, { tipo: acao === "desfazer_exclusao" ? "eliminar_conta" : "bloquear_conta", prova, email }));
      const lida = await onFeito().then(() => true, () => false); // a ação já valeu, com ou sem a lista nova
      setFeito((r.naoAntes ? `A conta de ${p.nome} está parada. Falta responder: ela sai 48 horas ou mais depois, nunca antes de ${C.dataHoraRevisao(r.naoAntes)}.` : r.bloqueadoAte ? `A conta de ${p.nome} está bloqueada até ${C.dataHoraRevisao(r.bloqueadoAte)}.`
        : `${acao === "desfazer_exclusao" ? "Exclusão desfeita" : "Bloqueio encerrado"}: ${p.nome}. ${RESTA(p, r.resta ?? null)}`) + (abre(acao) && !lida ? " A lista não atualizou: abra Pessoas de novo para copiar a resposta." : ""));
      setRevisando(false); setAcao(""); setProva(""); setEmail(""); setId(""); setOp(null);
    } catch (e) {
      // recusado (outra pessoa ou aba mudou a conta, e-mail que não confere): a confirmação dá lugar ao erro. Sem rede ou 5xx, nada
      // mudou e o botão de confirmar segue na tela
      if (e instanceof HttpError && e.status >= 400 && e.status < 500 && e.status !== 403) { foco.current = "erro"; setRevisando(false); }
      setErro(e instanceof HttpError && e.status === 503 && acao === "desfazer_exclusao" ? "Não deu para desfazer agora. Nada mudou: a exclusão continua marcada. Tente de novo." : erroPasskey(e));
      if (e instanceof HttpError && e.status === 409) { void conferir(p.id, ""); void onFeito().catch(() => {}); }
    } finally { setBusy(false); }
  };

  return <>
    {(feito || pendentes.length > 0) && <div class="pc-topo" ref={topo} tabIndex={-1}>
      {feito && <div class="note" role="status"><Icon id="check" /><strong>{feito}</strong></div>}
      {pendentes.map(({ p: x, r }) => <Responder key={x.id + r.assunto} p={x} r={r} onFeito={onFeito} />)}
    </div>}
    <form class="conta-form" noValidate onSubmit={(e) => { e.preventDefault(); if (vendo) return; if (falta) setErro(falta); else if (!op) { mudar(() => {}); void conferir(p!.id, "pedido"); } else { setErro(""); setRevisando(true); } }}>
      <p class="small sub">Para quem não consegue entrar e escreveu para o contato. Quem entra faz o pedido em Conta, Dados. Um e-mail pode ser falso: confira a identidade antes, e não guarde documento.</p>
      <label class="f" for="pc-conta">Conta</label>
      <select id="pc-conta" ref={campo} class="input" value={id} onChange={(e) => escolher(e.currentTarget.value)}>
        <option value="">Escolha</option>
        {contas.map((c) => <option key={c.id} value={c.id}>{`${c.nome} · desde ${data(c.createdAt)} · último acesso ${data(c.lastSeenAt)}`}</option>)}
      </select>
      {p && <p class="small sub">Conta criada em {data(p.createdAt)} · último acesso em {data(p.lastSeenAt)}</p>}
      {p && comEsteNome(pessoas, p) > 1 && <div class="note warn" role="note"><Icon id="warn" /><span>Há {comEsteNome(pessoas, p)} contas com o nome {p.nome}. Confira as datas e o e-mail do cadastro antes de seguir.</span></div>}
      {p?.bloqueadoAte && <p class="small" role="note">Bloqueada até {C.dataHoraRevisao(p.bloqueadoAte)}{p.bloqueioRenovado ? ", já renovada" : ""}.</p>}
      {p && <>
        <label class="f" for="pc-email">E-mail do cadastro da pessoa</label>
        <input id="pc-email" class="input" type="email" autocomplete="off" autocapitalize="none" spellcheck={false} maxLength={254} aria-describedby="pc-email-dica" value={email} onInput={(e) => { const v = e.currentTarget.value; mudar(() => { esquecer(); setEmail(v); }); }} />
        <p class="tiny sub" id="pc-email-dica">Serve só para conferir que é a conta certa: não fica guardado e não vale como prova.</p>
      </>}
      {p && op && <>
        {avisosDaConta(op).map((t) => <div key={t} class="note warn" role="note"><Icon id="warn" /><span>{t}</span></div>)}
        <label class="f" for="pc-acao">Pedido</label>
        <select id="pc-acao" ref={pedido} class="input" value={acao} onChange={(e) => { const v = e.currentTarget.value as Acao | ""; mudar(() => { setAcao(v); setProva(""); }); }}>
          <option value="">Escolha</option>
          {acoesDaPessoa(p, op).map((a) => <option key={a} value={a}>{ROTULO[a]}</option>)}
        </select>
        <label class="f" for="pc-prova">Como você conferiu a identidade</label>
        <select id="pc-prova" class="input" aria-describedby="pc-prova-dica" value={prova} onChange={(e) => { const v = e.currentTarget.value as C.ProvaCanal | ""; mudar(() => setProva(v)); }}>
          <option value="">Escolha</option>
          {C.PROVAS_CANAL.map((x) => <option key={x} value={x}>{C.ROTULO_PROVA[x]}</option>)}
        </select>
        <p class="tiny sub" id="pc-prova-dica">Outro contato é um que você já tinha com a pessoa antes deste pedido. Procuração, curatela ou inventário precisam estar conferidos.</p>
        {(!acao || acao === "eliminar_conta") && <>
          <label class="f" for="pc-dia">Dia em que o pedido chegou</label>
          <input id="pc-dia" class="input num" type="date" min={C.hojeCadastro(Math.max(p.createdAt, Date.now() - 15 * DIA_MS))} max={hoje} value={dia} onInput={(e) => { const v = e.currentTarget.value; mudar(() => setDia(v)); }} />
        </>}
      </>}
      {erro && <div class="note entrar-erro" role="alert" ref={aviso} tabIndex={-1}><Icon id="warn" /><div><p>{erro}</p></div></div>}
      {revisando && p && acao && texto
        ? <div role="group" ref={alvo} tabIndex={-1} aria-label={`${ROTULO[acao]}: ${p.nome}`} class="pc-confirma"
          onKeyDown={(e) => { if (e.key === "Escape" && !busy) { e.preventDefault(); e.stopPropagation(); cancelar(); } }}>
          <div class="note warn"><Icon id="warn" /><div><strong>{ROTULO[acao]}: {p.nome}</strong><p>{texto.texto}</p>
            {texto.atraso && <p><b>Isso passa dos 15 dias do pedido.</b> Explique o atraso na resposta: o texto pronto já traz o lugar.</p>}</div></div>
          <div class="row wrapx" style="gap:8px">
            <Botao disabled={busy} onClick={cancelar}>Cancelar</Botao>
            <Botao v={acao === "eliminar_conta" ? "perigo" : "pri"} disabled={busy} onClick={() => void confirmar()}>{busy ? "Aguardando o Face ID…" : BOTAO[acao]}</Botao>
          </div>
        </div>
        : p && <Botao id="pc-ver" refEl={ver} v="pri" cheio type="submit" disabled={busy || vendo}>{op ? "Ver o que vai acontecer" : vendo ? "Conferindo…" : "Conferir a conta"}</Botao>}
    </form>
  </>;
}
