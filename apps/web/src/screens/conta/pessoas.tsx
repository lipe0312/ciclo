// #54/#62 Conta → Pessoas e Convidar (só o dono; o servidor confere role='owner'): contador de vagas, pessoas (só nome e datas),
// resetar acesso, convidar com e-mail e nome (gera o link, com Compartilhar do sistema), convites pendentes e revogar.
// Convidar e resetar pedem Face ID. #165: cartão da fase (vagas = contas + convites pendentes, o número vem do servidor),
// editar teto, fim da fase de testes e abrir/fechar (Face ID); sem vaga, o botão de convidar diz por quê.
// #234 só a conta de administração abre esta tela; cada ação (inclusive ver a lista) pede Face ID recente. Marca do espelho
// por conta de treino, o convite de uso único da conta de administração (a troca, docs/05) e o registro de administração.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api, apiQuieto } from "../../lib/api/index.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { dia } from "./comum.tsx";
import { criarGeracao, pctDaFaixa, textoAlertaCota } from "./alerta-cota.ts";
import { criarAgenda } from "../../lib/atualizar/regras.ts";
import { BotaoPerigo } from "./dois-toques.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Tarde } from "../entrar/tarde.tsx";

const carregarCanal = () => import("./pedido-canal.tsx").then((m) => m.PedidoCanal); // #621

interface Pessoa { id: string; nome: string; role: string; emRevisao: boolean; revisaoAte?: number; espelhoAutorizado: boolean; createdAt: number; lastSeenAt: number | null; eu: boolean; podeEspelho?: boolean; canalExclusaoEm?: number; bloqueadoAte?: number; bloqueioRenovado?: boolean; responder?: C.ParaResponder[] }
interface Convite { id: string; email: string | null; nome: string | null; reset: boolean; admin?: boolean; createdAt: number; expiresAt: number }
interface Registro { acao: C.AcaoAdmin; alvo: string | null; em: number }
interface Fase { id: string; nome: string; teto: number; inicio: string; fimTestes: string | null; aberta: boolean }
interface People { alertaEscritasPct?: number | null; pedidosAtrasados?: number; pedidosAtrasadosDias?: number; fase: Fase | null; vagas: C.VagasFase; motivo: string | null; people: Pessoa[]; invites: Convite[]; log: Registro[]; separada?: boolean }
/** #348 Por que a releitura silenciosa parou: Face ID (403 reauth ou 401 faceid), sessão vencida (401 entrar) ou aceite pendente (403 aceite). */
export function motivoParada(e: HttpError): "faceid" | "entrar" | "aceite" {
  const c = (e.data as { code?: string } | null)?.code;
  return c === "entrar" ? "entrar" : c === "aceite" ? "aceite" : "faceid";
}
interface Gerado { codigo: string; link: string; para?: string; adm?: boolean }
const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "sem data");

/** #165 Cartão da fase: "Fase Piloto 2027 · 13 de 50 vagas · 3 convites pendentes" e a edição (teto, fim dos testes, aberta). */
function CartaoFase({ fase, vagas, onSalvo }: { fase: Fase; vagas: C.VagasFase; onSalvo: () => Promise<void> }) {
  const [teto, setTeto] = useState(String(fase.teto));
  const [fim, setFim] = useState(fase.fimTestes ?? "");
  const [aberta, setAberta] = useState(fase.aberta);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTeto(String(fase.teto)); setFim(fase.fimTestes ?? ""); setAberta(fase.aberta); }, [fase.id, fase.teto, fase.fimTestes, fase.aberta]);
  const t = Number(teto);
  const tetoOk = /^\d+$/.test(teto.trim()) && t >= 1 && t <= C.TETO_SEGURANCA;
  const mudou = t !== fase.teto || (fim || null) !== fase.fimTestes || aberta !== fase.aberta;
  const salvar = async (e: Event) => {
    e.preventDefault();
    if (!tetoOk) { setErro(`O teto vai de 1 a ${C.TETO_SEGURANCA}.`); return; }
    setErro(""); setBusy(true);
    try {
      await comFaceId(() => api("PATCH", `/api/account/fases/${encodeURIComponent(fase.id)}`, { teto: t, fimTestes: fim || null, aberta }));
      toast("Fase salva"); await onSalvo();
    } catch (x) { setErro(erroPasskey(x)); } finally { setBusy(false); }
  };
  return <Cartao tag="section" cls="conta-sec" aria-labelledby="pp-fase">
    <div class="row between"><h2 id="pp-fase">Fase {fase.nome}</h2><span class={`badge${fase.aberta ? "" : " warn"}`}>{fase.aberta ? "aberta" : "fechada"}</span></div>
    <p class="num"><strong>{vagas.texto}</strong> · {vagas.pendentes} {vagas.pendentes === 1 ? "convite pendente" : "convites pendentes"}</p>
    <p class="small sub">Vaga = conta ativa ou convite que ainda não venceu. Você não entra na conta. Convite vencido ou revogado devolve a vaga sozinho.
      {" "}Fim da fase de testes: {dataBr(fase.fimTestes)}.</p>
    <details class="oa-sit">
      <summary>Editar fase</summary>
      <form class="conta-form" onSubmit={salvar} noValidate>
        {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
        <label class="f" for="pp-teto">Teto de vagas (1 a {C.TETO_SEGURANCA})</label>
        <input id="pp-teto" class="input num" inputMode="numeric" autocomplete="off" value={teto} onInput={(e) => setTeto(e.currentTarget.value)} aria-invalid={!tetoOk} aria-describedby="pp-teto-dica" />
        <p id="pp-teto-dica" class="tiny sub">Baixar o teto não tira ninguém: só barra convites e contas novas.</p>
        <label class="f" for="pp-fim">Fim da fase de testes (opcional)</label>
        <input id="pp-fim" class="input num" type="date" min={fase.inicio} value={fim} onInput={(e) => setFim(e.currentTarget.value)} />
        <p class="f" id="pp-aberta" style="margin-top:0">Convites novos</p>
        <Seg label="Convites novos" opts={[[true, "Aberta"], [false, "Fechada"]]} value={aberta} onPick={setAberta} />
        <p class="tiny sub">Fechada não emite convite novo; os já enviados valem até vencer.</p>
        <Botao v="pri" cheio type="submit" disabled={busy || !mudou} aria-describedby={!mudou && !busy ? "pp-fase-igual" : undefined}><Icon id="key" />{busy ? "Aguardando o Face ID…" : "Salvar com Face ID"}</Botao>
        {!mudou && !busy && <p id="pp-fase-igual" class="tiny sub" role="note">Sem alterações: mude o teto, a data ou a abertura para salvar.</p>}
      </form>
    </details>
  </Cartao>;
}

async function compartilhar(c: Gerado) {
  const texto = `${c.para ? `${c.para}, você` : "Você"} foi convidado para o Ciclo. Abra o link no iPhone (vale ${C.validadeDoConvite(!!c.adm)}, uma vez):`;
  if (navigator.share) { try { await navigator.share({ title: "Convite para o Ciclo", text: texto, url: c.link }); return; } catch (e) { if ((e as { name?: string })?.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(c.link); toast("Link copiado"); } catch { toast("Copie o link acima", { tom: "info" }); }
}

/** O link gerado, no cartão de quem o gerou (#311: o do Separar não vai para o Convidar). No Separar o .pri é o botão do cartão. */
function LinkConvite({ c }: { c: Gerado }) {
  return <div class="note conta-convite" role="status"><Icon id="key" /><div>
    <p><strong>Convite{c.para ? ` para ${c.para}` : ""}</strong></p>
    <p class="mono tiny">{c.link}</p>
    {c.adm && <p class="tiny sub">Vale {C.validadeDoConvite(true)}, uma vez.</p>}
    <div class="row wrapx" style="gap:8px;margin-top:6px">
      <Botao v={c.adm ? undefined : "pri"} onClick={() => void compartilhar(c)}>Compartilhar</Botao>
      <Botao onClick={async () => { try { await navigator.clipboard.writeText(c.link); toast("Link copiado"); } catch { toast("Copie o link acima", { tom: "info" }); } }}>Copiar link</Botao>
    </div>
  </div></div>;
}

/** #287 Aviso fixo do topo: esta conta só administra. null = ainda sem a lista (antes do Face ID); a frase final depende da separação. */
function AvisoAdmin({ separada }: { separada: boolean | null }) {
  const fim = separada === null ? "Treino, Chat e IA ficam na conta de treino."
    : separada ? "Treino, Chat e IA ficam na sua conta de treino: saia e entre com ela."
    : "Para treinar com os seus dados, separe a conta de administração.";
  return <div class="note" role="note" style="margin-bottom:var(--sp-3)"><Icon id="info" /><span>Esta conta só administra convites e pessoas. {fim}</span></div>;
}

export function Pessoas() {
  const [ppl, setPpl] = useState<People | null>(null);
  const [linkAdm, setLinkAdm] = useState<Gerado | null>(null); // #311 um link por cartão: o do Separar não some ao convidar
  const [gerado, setGerado] = useState<Gerado | null>(null);
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState("");
  const [emailAdm, setEmailAdm] = useState("");
  const [canal, setCanal] = useState(false); // #621
  const ger = useRef(criarGeracao());
  const [pctVivo, setPctVivo] = useState<number | null | undefined>(undefined);
  const [semFaceId, setSemFaceId] = useState<"faceid" | "entrar" | "aceite" | null>(null);
  // #565 liberar pede uma confirmação; depois de decidir, o foco volta à linha da pessoa (ou ao título, se a conta sumiu)
  const [liberando, setLiberando] = useState("");
  const [semCopia, setSemCopia] = useState(""); // #565 a conta em que se marcou "não há cópia pendente"
  const foco = useRef(""), linhas = useRef(new Map<string, HTMLLIElement>()), titulo = useRef<HTMLHeadingElement>(null), pergunta = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!foco.current || busy) return;
    const id = foco.current; foco.current = "";
    (linhas.current.get(id) ?? titulo.current)?.focus();
  });
  useEffect(() => { if (liberando) pergunta.current?.focus(); }, [liberando]);
  const load = async () => { ger.current.nova(); const r = await comFaceId(() => api<People>("GET", "/api/account/people")); ger.current.nova(); setPctVivo(undefined); setSemFaceId(null); setPpl(r); };
  useEffect(() => { load().catch((e) => setErro(erroPasskey(e) || "Não deu para carregar as pessoas. Confirme com o Face ID e tente de novo.")); }, []);
  // #284 faixa de cota viva, só quando a pessoa volta à aba (visível/focus/online, janela de 1 s): sem intervalo. #311 lê só o percentual,
  // numa rota que não conta como atividade (não segura a sessão admin, #288); sem reauth/401 a agenda para.
  const aberta = ppl !== null;
  useEffect(() => {
    if (!aberta) return;
    let vivo = true;
    const ag = criarAgenda({
      conferir: async () => {
        const vale = ger.current.iniciar();
        try { const r = await apiQuieto<Pick<People, "alertaEscritasPct">>("GET", "/api/account/cota"); if (vivo && vale()) { setPctVivo(r.alertaEscritasPct ?? null); setSemFaceId(null); } return "igual"; }
        catch (e) {
          if (e instanceof HttpError && (e.status === 401 || e.status === 403)) { if (vivo) setSemFaceId(motivoParada(e)); return "parar"; }
          return "falhou";
        }
      },
      oculta: () => document.hidden, agora: () => Date.now(),
      setIntervalo: () => 0, limparIntervalo: () => {},
    });
    const volta = () => { if (!document.hidden) ag.aoFocus(); };
    document.addEventListener("visibilitychange", volta); addEventListener("focus", ag.aoFocus); addEventListener("online", ag.aoOnline);
    return () => { vivo = false; document.removeEventListener("visibilitychange", volta); removeEventListener("focus", ag.aoFocus); removeEventListener("online", ag.aoOnline); };
  }, [aberta]);
  const act = async (id: string, f: () => Promise<void>) => {
    setErro(""); setBusy(id);
    try { await f(); } catch (e) { setErro(erroPasskey(e)); } finally { setBusy(""); }
  };
  const valido = !!C.emailValido(email) && !!C.nomeValido(nome);
  /** #565 decisão sobre a conta em revisão. Se outra decisão chegou antes (409/404), a lista é relida e o erro aparece. */
  const decidir = (id: string, pedido: () => Promise<unknown>, feito: string) => act("v" + id, async () => {
    try { await comFaceId(pedido); }
    catch (e) {
      if (e instanceof HttpError && (e.status === 409 || e.status === 404)) { setLiberando(""); foco.current = id; await load(); }
      throw e;
    }
    toast(feito); setLiberando(""); foco.current = id; await load();
  });

  if (!ppl) return <>
    <AvisoAdmin separada={null} />
    <p class="small sub" aria-busy={!erro}>{erro || "Confirme com o Face ID para ver as pessoas…"}</p>
    {erro && <Botao cheio onClick={() => { setErro(""); load().catch((e) => setErro(erroPasskey(e))); }}><Icon id="key" />Tentar com Face ID</Botao>}
  </>;
  const nomeDe = (id: string | null) => (id ? ppl.people.find((p) => p.id === id)?.nome ?? null : null);
  const separada = ppl.separada ?? ppl.log.some((l) => l.acao === "conta_admin_criada"); // #311 o servidor diz; o log (50 linhas) é só reserva
  const alertaCota = textoAlertaCota(pctDaFaixa(pctVivo, ppl.alertaEscritasPct));
  const motivo = ppl.motivo; // do servidor: sem fase, fase fechada ou sem vaga
  const revisoes = C.textoFaixaRevisao(ppl.people);
  const atrasados = C.textoPedidosAtrasados(ppl.pedidosAtrasados, ppl.pedidosAtrasadosDias); // #620 fora da lista: não diz de quem
  const semResposta = ppl.people.reduce((n, p) => n + (p.responder?.length ?? 0), 0); // #621 só conta como avisado depois do "Já respondi"
  return <>
    {atrasados && <div class="note pp-atraso" role="alert"><Icon id="warn" /><div><strong>{atrasados}</strong><p>O prazo passou e a conta não saiu: falta a resposta à pessoa, ou a rotina não terminou. Siga o §6.4 de docs/18-direitos-do-titular.md.</p></div></div>}
    {semResposta > 0 && <div class="note warn pp-responder" role="status"><Icon id="warn" /><div><strong>{semResposta === 1 ? "Falta responder 1 pedido do contato." : `Falta responder ${semResposta} pedidos do contato.`}</strong>{ppl.people.some((p) => p.responder?.some((r) => r.assunto === "exclusao")) && <p>A conta só é apagada {C.CARENCIA_MINIMA_CANAL_MS / 3_600_000} horas ou mais depois de você marcar “Já respondi”.</p>}
      <p>A pessoa só fica sabendo quando você responde ao e-mail do cadastro.</p>
      {!canal && <Botao onClick={() => setCanal(true)}>Ver a resposta pronta</Botao>}</div></div>}
    <AvisoAdmin separada={separada} />
    {revisoes && <div class="note warn" role="status" style="margin-bottom:var(--sp-3)"><Icon id="warn" /><span>{revisoes}</span></div>}
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {/* #287 sem a separação, esta conta não treina: a separação vem primeiro, em destaque */}
    {!separada && <Cartao tag="section" marcado cls="conta-sec" aria-labelledby="pp-adm">
      <h2 id="pp-adm">Separar a conta de administração</h2>
      <p class="small sub">Gere um convite de uso único para criar a passkey da conta de administração (use outro e-mail). Quando ele for usado, esta conta vira a sua conta de treino, com todos os dados, e só a nova administra convites e pessoas.</p>
      <form class="conta-form" onSubmit={(e) => { e.preventDefault(); if (!C.emailValido(emailAdm)) { setErro("Informe um e-mail válido para a conta de administração."); return; } act("adm", async () => {
        const r = await comFaceId(() => api<Gerado>("POST", "/api/account/invites/admin", { email: emailAdm, nome: "Administração" }));
        setLinkAdm({ ...r, para: undefined, adm: true }); setEmailAdm(""); await load();
      }); }} noValidate>
        <label class="f" for="pp-adm-email">E-mail da conta de administração</label>
        <input id="pp-adm-email" class="input" type="email" value={emailAdm} onInput={(e) => setEmailAdm(e.currentTarget.value)} autocomplete="off" maxLength={254} required aria-describedby={!C.emailValido(emailAdm) ? "pp-adm-falta" : undefined} />
        <Botao v="pri" cheio cls="chv-salvar" type="submit" disabled={!!busy || !C.emailValido(emailAdm)} aria-describedby={!C.emailValido(emailAdm) && busy !== "adm" ? "pp-adm-falta" : undefined}><Icon id="key" />{busy === "adm" ? "Aguardando o Face ID…" : "Separar a conta de administração"}</Botao>
        {!C.emailValido(emailAdm) && busy !== "adm" && <p id="pp-adm-falta" class="tiny sub" role="note">Informe o e-mail da conta de administração para separar.</p>}
      </form>
      {linkAdm && <LinkConvite c={linkAdm} />}
    </Cartao>}
    {semFaceId === "faceid" && <p class="tiny sub" role="note">Confirme com o Face ID para atualizar a faixa de escritas.</p>}
    {semFaceId === "entrar" && <p class="small sub" role="note">Sua sessão expirou. <a class="link44 tx" href="#entrar?volta=%23conta%2Fpessoas">Entrar de novo</a></p>}
    {semFaceId === "aceite" && <p class="small sub" role="note">Aceite os termos e a privacidade atualizados para continuar. <a class="link44 tx" href="#entrar?modo=aceite&volta=%23conta%2Fpessoas">Ver e aceitar</a></p>}
    {alertaCota && <div class="note" role="status" style="margin-bottom:var(--sp-3)"><Icon id="warn" />{alertaCota}</div>}
    {ppl.fase && <CartaoFase fase={ppl.fase} vagas={ppl.vagas} onSalvo={load} />}
    <Cartao tag="section" cls="conta-sec" aria-labelledby="pp-conv">
      <div class="row between"><h2 id="pp-conv">Convidar</h2><span class={`badge num${ppl.vagas.cheio ? " warn" : ""}`}>{ppl.vagas.livres} {ppl.vagas.livres === 1 ? "vaga livre" : "vagas livres"}</span></div>
      <p class="small sub">O convite vale {C.validadeDoConvite(false)}, uma vez, e só para este e-mail. O link aparece uma vez: compartilhe agora.</p>
      <form class="conta-form" onSubmit={(e) => { e.preventDefault(); if (!valido) { setErro("Informe o e-mail e o nome de quem você vai convidar."); return; } act("inv", async () => {
        const r = await comFaceId(() => api<Gerado>("POST", "/api/account/invites", { email, nome }));
        setGerado({ ...r, para: C.nomeValido(nome) ?? undefined }); setEmail(""); setNome(""); await load();
      }); }} noValidate>
        <label class="f" for="pp-nome">Nome da pessoa</label>
        <input id="pp-nome" class="input" value={nome} onInput={(e) => setNome(e.currentTarget.value)} autocomplete="off" maxLength={40} required />
        <label class="f" for="pp-email">E-mail da pessoa</label>
        <input id="pp-email" class="input" type="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} autocomplete="off" maxLength={254} required />
        <Botao v={gerado ? undefined : "pri"} cheio cls="chv-salvar" type="submit" disabled={!!busy || !!motivo || !valido} aria-describedby={motivo ? "pp-motivo" : !valido ? "pp-falta" : undefined}><Icon id="plus" />{motivo ? "Convidar indisponível" : busy === "inv" ? "Aguardando o Face ID…" : "Gerar convite"}</Botao>
        {motivo && <p id="pp-motivo" class="small" role="note"><Icon id="info" /> {motivo}</p>}
        {!motivo && !valido && !busy && <p id="pp-falta" class="tiny sub" role="note">Preencha o nome e um e-mail válido para gerar o convite.</p>}
      </form>
      {gerado && <LinkConvite c={gerado} />}
    </Cartao>

    {ppl.invites.length > 0 && <Cartao tag="section" cls="conta-sec" aria-labelledby="pp-pend">
      <h2 id="pp-pend">Convites pendentes</h2>
      <ul class="conta-list">{ppl.invites.map((c) => <li key={c.id}>
        <div><strong>{c.admin ? "Conta de administração" : c.reset ? "Reset de acesso" : c.nome ?? c.email ?? "Convite"}</strong><p class="tiny sub">{c.email ? `${c.email} · ` : ""}vence em {dia(c.expiresAt)}</p></div>
        <Botao disabled={!!busy} onClick={() => act("c" + c.id, async () => { await comFaceId(() => api("DELETE", `/api/account/invites/${encodeURIComponent(c.id)}`)); toast("Convite revogado"); await load(); })}>Revogar</Botao>
      </li>)}</ul>
    </Cartao>}

    {ppl.people.some((p) => p.role === "user") && <Cartao tag="section" cls="conta-sec" aria-labelledby="pp-canal">
      <h2 id="pp-canal">Pedido pelo contato</h2>
      {canal ? <Tarde carregar={carregarCanal} pessoas={ppl.people} onFeito={load} />
        : <><p class="small sub">Apagar ou bloquear a conta de quem não consegue entrar e escreveu para o contato.</p>
          <Botao cheio onClick={() => setCanal(true)}>Abrir um pedido</Botao></>}
    </Cartao>}

    <Cartao tag="section" cls="conta-sec" aria-labelledby="pp-pes">
      <h2 id="pp-pes" ref={titulo} tabIndex={-1}>Pessoas</h2>
      <p class="small sub">Cada pessoa tem o próprio perfil. Aqui aparecem só nome e datas, nunca dados de treino ou saúde.</p>
      <ul class="conta-list">{ppl.people.map((p) => <li key={p.id} class="pp-pessoa" tabIndex={-1} ref={(el) => { if (el) linhas.current.set(p.id, el); else linhas.current.delete(p.id); }}>
        <div><strong>{p.nome}</strong><span class="badge" style="margin-left:6px">{p.role === "owner" ? "administração" : "treino"}</span>{p.emRevisao && <span class="badge warn" style="margin-left:6px">em revisão</span>}{(p.canalExclusaoEm || p.bloqueadoAte) && <span class="badge warn" style="margin-left:6px">{p.canalExclusaoEm ? "exclusão pedida" : "bloqueada"}</span>}
          {p.emRevisao && <p class="small" role="note">Idade abaixo de {C.IDADE_MINIMA} informada nesta conta: o uso está pausado.</p>}
          <p class="tiny sub">Desde {dia(p.createdAt)} · último acesso {dia(p.lastSeenAt)}{p.podeEspelho || p.espelhoAutorizado ? ` · espelho ${p.espelhoAutorizado ? "autorizado" : "não autorizado"}` : ""}</p></div>
        {/* #620 autorizar só aparece na conta de treino do dono; uma marca antiga em outra conta ainda pode ser desligada */}
        {(p.podeEspelho || p.espelhoAutorizado) && !p.emRevisao && <Botao disabled={!!busy} aria-pressed={p.espelhoAutorizado} onClick={() => act("e" + p.id, async () => {
          await comFaceId(() => api("PUT", `/api/account/people/${encodeURIComponent(p.id)}/espelho`, { autorizado: !p.espelhoAutorizado }));
          toast(p.espelhoAutorizado ? "Espelho desautorizado" : "Espelho autorizado"); await load();
        })}>{p.espelhoAutorizado ? "Desligar espelho" : "Autorizar espelho"}</Botao>}
        {!p.eu && !p.emRevisao && <BotaoPerigo cls="sm" nome={`Resetar o acesso de ${p.nome}`} aviso="Os aparelhos saem agora e um convite novo devolve o acesso; os dados ficam. Toque de novo em 3 s." rotulo="Resetar acesso" armado="Toque de novo: os aparelhos saem" disabled={!!busy} onConfirmar={() =>
          act("r" + p.id, async () => { const r = await comFaceId(() => api<Gerado>("POST", `/api/account/people/${encodeURIComponent(p.id)}/reset`, {})); setGerado({ ...r, para: p.nome }); await load(); })} />}
        {/* #565 idade de menor declarada: a administração libera, mantém ou apaga (Face ID; tudo vai ao registro) */}
        {p.emRevisao && <div class="pp-revisao">
          <p class="small">Libere só se a pessoa disser que errou e confirmar que tem {C.IDADE_MINIMA} ou mais. Não peça documento.</p>
          {/* #635 o link de reset deixaria quem o recebe apagar a conta antes do prazo */}
          <p class="tiny sub">Sem reset de acesso durante a revisão. Se a pessoa perdeu o acesso e confirmar que tem {C.IDADE_MINIMA} ou mais, libere e então resete. Para uma cópia dos dados, ela escreve ao contato da Política de Privacidade.</p>
          {liberando === p.id
            ? <div role="group" ref={pergunta} tabIndex={-1} aria-label={`Liberar a conta de ${p.nome}?`}>
              <p class="small"><b>Liberar a conta de {p.nome}?</b> Confirme que a pessoa disse que errou e que tem {C.IDADE_MINIMA} anos ou mais.</p>
              <div class="row wrapx" style="gap:8px">
                <Botao disabled={!!busy} onClick={() => { setLiberando(""); foco.current = p.id; }}>Cancelar</Botao>
                <Botao v="pri" disabled={!!busy} onClick={() => decidir(p.id, () => api("PUT", `/api/account/people/${encodeURIComponent(p.id)}/revisao`, { decisao: "liberar" }), "Conta liberada")}>Sim, liberar</Botao>
              </div></div>
            : <div class="row wrapx" style="gap:8px">
              <Botao disabled={!!busy} aria-label={`Liberar a conta de ${p.nome}`} onClick={() => setLiberando(p.id)}>Liberar</Botao>
              <Botao disabled={!!busy} aria-label={`Manter em revisão a conta de ${p.nome}`} onClick={() => decidir(p.id, () => api("PUT", `/api/account/people/${encodeURIComponent(p.id)}/revisao`, { decisao: "manter" }), "Conta mantida em revisão")}>Manter em revisão</Botao>
            </div>}
          {/* apagar só depois do prazo (o servidor confere) e confirmando que não há cópia pendente */}
          {!p.revisaoAte ? <p class="tiny sub">Sem registro de abertura: esta conta não pode ser apagada por aqui.</p>
            : Date.now() < p.revisaoAte ? <p class="tiny sub">Pode apagar a partir de {C.dataHoraRevisao(p.revisaoAte)}.</p>
            : <><label class="pp-copia"><input type="checkbox" checked={semCopia === p.id} onChange={(e) => setSemCopia((e.currentTarget as HTMLInputElement).checked ? p.id : "")} />
                <span class="small">Conferi: não há cópia dos dados pedida e não entregue.</span></label>
              <div><BotaoPerigo cls="sm" nome={`Apagar a conta de ${p.nome}`} aviso="Sem volta: apaga a conta e todos os dados dela. Ainda pede o Face ID. Toque de novo em 3 s." rotulo="Apagar conta" armado="Toque de novo para apagar" disabled={!!busy || semCopia !== p.id}
                onConfirmar={() => decidir(p.id, () => api("DELETE", `/api/account/people/${encodeURIComponent(p.id)}/revisao`, { confirm: "APAGAR", semCopiaPendente: true }), "Conta apagada")} /></div></>}
        </div>}
      </li>)}</ul>
    </Cartao>

    <Cartao tag="section" cls="conta-sec" aria-labelledby="pp-log">
      <h2 id="pp-log">Registro de administração</h2>
      {ppl.log.length === 0 ? <p class="small sub">Nenhuma ação ainda. Convites, resets, fases e o espelho aparecem aqui.</p>
        : <ul class="conta-list">{ppl.log.map((l, i) => <li key={i}>
          <div><strong>{C.rotuloAcaoAdmin(l.acao)}</strong><p class="tiny sub">{nomeDe(l.alvo) ? `${nomeDe(l.alvo)} · ` : ""}{dia(l.em)}</p></div>
        </li>)}</ul>}
    </Cartao>
  </>;
}
