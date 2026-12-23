// #621 Pessoas → Pedido pelo contato: a administração abre, em nome da pessoa, a exclusão ou o bloqueio que chegou por e-mail
// (docs/18 §3.4 e §6.3), e desfaz para quem só entra com o Google. Escolhe a conta, o pedido, como conferiu a identidade e o dia;
// a consequência, com a data, aparece antes de confirmar. Não há campo de texto nem anexo: nada sobre a pessoa é escrito aqui.
// O servidor decide tudo de novo (só a administração, Face ID recente). Baixa só ao abrir a seção.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";

export interface PessoaCanal { id: string; nome: string; role: string; emRevisao?: boolean; createdAt: number; canalExclusaoEm?: number; bloqueadoAte?: number; bloqueioRenovado?: boolean }
type Acao = C.TipoCanal | "desfazer_exclusao" | "desfazer_bloqueio";
const ROTULO: Record<Acao, string> = { eliminar_conta: "Apagar a conta", bloquear_conta: "Bloquear por 30 dias", renovar_bloqueio: "Renovar o bloqueio por mais 30 dias", desfazer_exclusao: "Desfazer a exclusão", desfazer_bloqueio: "Liberar o bloqueio" };
const BOTAO: Record<Acao, string> = { eliminar_conta: "Marcar para apagar", bloquear_conta: "Bloquear a conta", renovar_bloqueio: "Renovar o bloqueio", desfazer_exclusao: "Desfazer a exclusão", desfazer_bloqueio: "Liberar a conta" };
const abre = (a: Acao): a is C.TipoCanal => !a.startsWith("desfazer");

/** O que faz sentido para esta conta agora. Desfazer a exclusão fica sempre à mão: a que a pessoa fez no app não aparece com nome. */
export function acoesDaPessoa(p: PessoaCanal): Acao[] {
  if (p.canalExclusaoEm) return ["desfazer_exclusao"];
  if (p.bloqueadoAte) return ["eliminar_conta", ...(p.bloqueioRenovado ? [] : ["renovar_bloqueio" as const]), "desfazer_bloqueio", "desfazer_exclusao"];
  return ["eliminar_conta", ...(p.emRevisao ? [] : ["bloquear_conta" as const]), "desfazer_exclusao"];
}

/** O que vai acontecer, com a data, antes de confirmar. null = dia inválido ou no futuro. */
export function consequencia(p: PessoaCanal, acao: Acao, dia: string, agora: number): string | null {
  if (acao === "desfazer_exclusao") return `A exclusão da conta de ${p.nome} é cancelada e o uso volta. Nada foi apagado. Se ela já começou, não tem volta.`;
  if (acao === "desfazer_bloqueio") return `A conta de ${p.nome} volta a funcionar agora.`;
  const v = C.validarPedidoCanal({ tipo: acao, prova: C.PROVAS_CANAL[0], recebidoEm: dia }, agora);
  if (!v.ok) return null;
  if (acao === "eliminar_conta") return `Os aparelhos de ${p.nome} saem agora e o uso para. Em ${C.dataHoraRevisao(C.executarPeloCanal(v.valor.recebidoEm, agora))} a conta e todos os dados são apagados, sem volta. Até lá, a pessoa vê o aviso ao entrar e pode desfazer.`;
  if (acao === "renovar_bloqueio") return `O bloqueio vai até ${C.dataHoraRevisao(p.bloqueadoAte! + C.BLOQUEIO_MS)} e acaba sozinho. Só dá para renovar uma vez.`;
  return `Os aparelhos de ${p.nome} saem agora e o uso para até ${C.dataHoraRevisao(agora + C.BLOQUEIO_MS)}. Nada é apagado e a conta volta sozinha. A pessoa pode liberar antes, ao entrar.`;
}

export function PedidoCanal({ pessoas, onFeito }: { pessoas: PessoaCanal[]; onFeito: () => Promise<void> }) {
  const [id, setId] = useState("");
  const [acao, setAcao] = useState<Acao | "">("");
  const [prova, setProva] = useState<C.ProvaCanal | "">("");
  const hoje = C.hojeCadastro(Date.now());
  const [dia, setDia] = useState(hoje);
  const [revisando, setRevisando] = useState(false);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [feito, setFeito] = useState<{ texto: string; codigo?: string } | null>(null);
  const alvo = useRef<HTMLDivElement>(null);
  useEffect(() => { if (revisando || feito) alvo.current?.focus(); }, [revisando, feito]);
  const contas = pessoas.filter((p) => p.role === "user");
  const p = contas.find((x) => x.id === id);
  const mudar = (f: () => void) => { f(); setRevisando(false); setErro(""); setFeito(null); };
  const texto = p && acao ? consequencia(p, acao, dia, Date.now()) : null;
  const falta = !p ? "Escolha a conta." : !acao ? "Escolha o pedido." : !prova ? "Diga como você conferiu a identidade: só o e-mail não basta." : !texto ? "Informe o dia em que o pedido chegou (não pode ser no futuro)." : "";
  const confirmar = async () => {
    if (busy || falta || !p || !acao) return;
    setBusy(true); setErro("");
    try {
      const base = `/api/account/people/${encodeURIComponent(p.id)}/pedido`;
      const r = await comFaceId(() => abre(acao)
        ? api<{ executarEm?: number; bloqueadoAte?: number; codigo?: string }>("POST", base, { tipo: acao, prova, recebidoEm: dia })
        : api<{ executarEm?: number; bloqueadoAte?: number; codigo?: string }>("POST", `${base}/desfazer`, { tipo: acao === "desfazer_exclusao" ? "eliminar_conta" : "bloquear_conta", prova }));
      setFeito({ codigo: r.codigo, texto: r.executarEm ? `A conta de ${p.nome} será apagada em ${C.dataHoraRevisao(r.executarEm)}.` : r.bloqueadoAte ? `A conta de ${p.nome} está bloqueada até ${C.dataHoraRevisao(r.bloqueadoAte)}.` : `A conta de ${p.nome} voltou a funcionar.` });
      setRevisando(false); setAcao(""); setProva(""); setId("");
      await onFeito().catch(() => {}); // a ação já valeu: a lista se atualiza na próxima abertura
    } catch (e) {
      // 503 no desfazer: o registro de segurança do servidor falhou e nada mudou; o botão de confirmar segue na tela
      setErro(e instanceof HttpError && e.status === 503 && acao === "desfazer_exclusao" ? "Não deu para desfazer agora. Nada mudou: a exclusão continua marcada. Tente de novo." : erroPasskey(e));
    } finally { setBusy(false); }
  };
  const copiar = async (c: string) => { try { await navigator.clipboard.writeText(c); toast("Código copiado"); } catch { toast("Selecione e copie o código", { tom: "info" }); } };

  return <form class="conta-form" noValidate onSubmit={(e) => { e.preventDefault(); if (falta) setErro(falta); else { setErro(""); setRevisando(true); } }}>
    <p class="small sub">Para quem não consegue entrar e escreveu para o contato. Quem entra faz o pedido em Conta, Dados. Um e-mail pode ser falso: confira a identidade antes, e não guarde documento.</p>
    {feito && <div class="note conta-convite" role="status" ref={alvo} tabIndex={-1}><Icon id="check" /><div>
      <p><strong>{feito.texto}</strong></p>
      {feito.codigo && <><p class="small">Mande este código na resposta. Com ele a pessoa consulta o pedido sem entrar. Ele aparece só agora.</p>
        <p class="mono small">{feito.codigo}</p>
        <Botao onClick={() => void copiar(feito.codigo!)}>Copiar código</Botao></>}
    </div></div>}
    <label class="f" for="pc-conta">Conta</label>
    <select id="pc-conta" class="input" value={id} onChange={(e) => { const v = e.currentTarget.value; mudar(() => { setId(v); setAcao(""); }); }}>
      <option value="">Escolha</option>
      {contas.map((c) => <option key={c.id} value={c.id}>{`${c.nome} · desde ${new Date(c.createdAt).toLocaleDateString("pt-BR")}`}</option>)}
    </select>
    {p && <>
      {p.canalExclusaoEm && <p class="small" role="note">Marcada para apagar em {C.dataHoraRevisao(p.canalExclusaoEm)}.</p>}
      {p.bloqueadoAte && <p class="small" role="note">Bloqueada até {C.dataHoraRevisao(p.bloqueadoAte)}{p.bloqueioRenovado ? ", já renovada" : ""}.</p>}
      <label class="f" for="pc-acao">Pedido</label>
      <select id="pc-acao" class="input" value={acao} onChange={(e) => { const v = e.currentTarget.value as Acao | ""; mudar(() => setAcao(v)); }}>
        <option value="">Escolha</option>
        {acoesDaPessoa(p).map((a) => <option key={a} value={a}>{ROTULO[a]}</option>)}
      </select>
      <label class="f" for="pc-prova">Como você conferiu a identidade</label>
      <select id="pc-prova" class="input" aria-describedby="pc-prova-dica" value={prova} onChange={(e) => { const v = e.currentTarget.value as C.ProvaCanal | ""; mudar(() => setProva(v)); }}>
        <option value="">Escolha</option>
        {C.PROVAS_CANAL.map((x) => <option key={x} value={x}>{C.ROTULO_PROVA[x]}</option>)}
      </select>
      <p class="tiny sub" id="pc-prova-dica">Outro contato é um que você já tinha com a pessoa antes deste pedido. A procuração precisa estar conferida.</p>
      {(!acao || abre(acao)) && <>
        <label class="f" for="pc-dia">Dia em que o pedido chegou</label>
        <input id="pc-dia" class="input num" type="date" max={hoje} value={dia} onInput={(e) => { const v = e.currentTarget.value; mudar(() => setDia(v)); }} />
      </>}
    </>}
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {revisando && p && acao && texto
      ? <div role="group" ref={alvo} tabIndex={-1} aria-label={`${ROTULO[acao]}: ${p.nome}`} class="pc-confirma">
        <div class="note warn"><Icon id="warn" /><div><strong>{ROTULO[acao]}: {p.nome}</strong><p>{texto}</p></div></div>
        <div class="row wrapx" style="gap:8px">
          <Botao disabled={busy} onClick={() => setRevisando(false)}>Cancelar</Botao>
          <Botao v={acao === "eliminar_conta" ? "perigo" : "pri"} disabled={busy} onClick={() => void confirmar()}>{busy ? "Aguardando o Face ID…" : BOTAO[acao]}</Botao>
        </div>
      </div>
      : p && <Botao v="pri" cheio type="submit" disabled={busy}>Ver o que vai acontecer</Botao>}
  </form>;
}
