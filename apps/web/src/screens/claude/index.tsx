// Tela Chat (#30 → #134): layout de app de IA. Topo com "Chat" + a IA da chave (seletor só desta conversa) e o menu ⋯
// (Conversas, Nova conversa, Memória do Chat, Como mudar seu treino). Faixa recolhida com os pedidos da rotina, balões e o
// composer fixo. O caminho de cada envio vem do estadoIA (#133): nenhum, só conector, chave ou ambos, para qualquer IA.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import * as CH from "@ciclo/core/chat";
import type { Route } from "../../lib/roteador/index.ts";
import { replace } from "../../lib/roteador/index.ts";
import { S, commit, useStore } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Simbolo } from "../../lib/marca/index.tsx";
import { ComEsqueleto, Esqueleto } from "../../lib/aviso/index.tsx";
import { RodapeConversa, Sugestoes, foiLida, novoDia, primeiraLinha, rotuloDia, useEditando } from "../../lib/conversa/index.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { useEstadoIa } from "../../lib/sua-ia/estado.ts";
import { ClaudeLigado, MemoriaCard, loadClaude, useClaude } from "./memoria.tsx";
import { FaixaPedidos, MiniPrompt } from "./faixa.tsx";
import { hhmm } from "./caixa.tsx";
import { Composer } from "./composer.tsx";
import { abrirConversa, apagarConversa, carregarConversas, chat, iaDoDemo, mudou, novaConversa, novaResposta, propostaMudou, tentarDeNovo, useChat } from "./conversa.ts";
import { CardProposta } from "./proposta.tsx";
import { RotinasCard } from "./rotinas.tsx";
import type { Envio, MsgChat } from "./conversa.ts";
import "./chat.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { BotaoPerigo } from "../conta/dois-toques.tsx"; // #517 apagar a conversa: segurar ou 2 toques

/** O estado de IA da conta (ou o simulado no demo). null enquanto carrega. */
function useEnvio(): Envio | null {
  const real = useEstadoIa(true);
  const d = iaDoDemo();
  const ia = d ? d.ia : S.profile.ia;
  const conta = d ?? (real ? real.conta : null);
  if (!conta) return null;
  const estado = C.estadoIA(ia, conta.conector, conta.chaves, S.profile.iaGuia, Date.now(), conta.conectorDesde);
  return { modo: estado.estado, caminho: CH.caminhoChat(ia, estado, conta.chaves, chat.chaveEscolhida), ia, aviso: estado.aviso };
}

/** Texto da IA com hierarquia: a 1ª linha (ou frase curta) em negrito. Tudo por JSX: o texto nunca vira HTML. */
function TextoIa({ texto }: { texto: string }) {
  const { titulo, resto } = primeiraLinha(texto);
  return <>{titulo && <p class="ch-txt ch-tit">{titulo}</p>}{resto && <p class="ch-txt">{resto}</p>}</>;
}

/** Bolha da IA: avatar Esporos de 24 px (só na 1ª do grupo) + bolha + horário. */
function LinhaIa({ m, avatar, larga = false, cls = "", children, cartoes }: { m: MsgChat; avatar: boolean; larga?: boolean; cls?: string; children?: ComponentChildren; cartoes?: ComponentChildren }) {
  return <div class={`ch-ia-linha${larga ? " ch-larga" : ""}${cartoes ? " ch-com-cartoes" : ""}`}>
    <span class="ch-av" aria-hidden="true">{avatar && <Simbolo px={24} />}</span>
    {children && <div class={`ch-msg ia ${cls}`.trim()}>{children}<p class="ch-carimbo">{hhmm(m.criadaEm)}</p></div>}
    {cartoes && <div class="ch-cartoes">{cartoes}{!children && <span class="ch-carimbo">{hhmm(m.criadaEm)}</span>}</div>}
  </div>;
}

function Balao({ m, e, i, lida, avatar }: { m: MsgChat; e: Envio; i: number; lida: boolean; avatar: boolean }) {
  const atraso = { "--ch-i": String(Math.min(i, 5)) };
  if (m.papel === "usuario") return <div class="ch-msg eu" style={atraso}><p class="ch-txt">{m.texto}</p>{m.anexo && <p class="tiny ch-anexo-nm"><Icon id="cam" />{m.anexo}</p>}
    <p class="ch-carimbo">{hhmm(m.criadaEm)}{lida && <> · <span class="ch-lida"><Icon id="check" />Lida</span></>}</p></div>;
  if (m.papel === "sem_ia") {
    const s = CH.mensagemSemIa(e.ia, e.aviso);
    return <LinhaIa m={m} avatar={avatar}><p class="ch-txt">{s.texto}</p><Botao v="pri" href={s.href}><Icon id="key" />{s.botao}</Botao></LinhaIa>;
  }
  if (m.papel === "pedido") return <LinhaIa m={m} avatar={avatar}>
    <p class="ch-txt">Virou um pedido na rotina{e.caminho.conector ? ` do ${e.caminho.conector.nome}` : ""}. A resposta aparece na faixa “pedidos na rotina”, lá em cima.</p>
    {e.caminho.conector && <MiniPrompt ia={e.caminho.conector} texto={m.texto} />}
  </LinhaIa>;
  if (m.papel === "chave") return <LinhaIa m={m} avatar={avatar}><p class="ch-txt">Guardei na conversa.</p></LinhaIa>;
  if (m.papel === "aviso") return <LinhaIa m={m} avatar={avatar}>
    <Dica estado="atencao" role="status" texto>{m.texto}</Dica>
    {m.tentar && <Botao disabled={chat.pensando} onClick={() => void tentarDeNovo(m.id, e)}><Icon id="cycle" />Tentar de novo</Botao>}
  </LinhaIa>;
  const comida = m.propostas?.filter((p) => p.previa?.tipo === "comida") ?? [];
  const outras = m.propostas?.filter((p) => p.previa?.tipo !== "comida") ?? [];
  const conversaId = chat.conversaId;
  const cartao = (p: NonNullable<MsgChat["propostas"]>[number]) =>
    <CardProposta key={p.id} p={p} provedor={e.caminho.chave?.provedor ?? null} onMuda={propostaMudou}
      onResposta={(r) => novaResposta(r, conversaId)} desfazer />;
  return <LinhaIa m={m} avatar={avatar} larga={!!outras.length} cartoes={comida.length ? comida.map(cartao) : undefined}>
    {(!comida.length || outras.length > 0) && <><TextoIa texto={m.texto} />{outras.map(cartao)}</>}
  </LinhaIa>;
}

function abrirMenu(e: Envio) {
  void carregarConversas();
  const Corpo = () => {
    useChat(); const info = useClaude();
    return <>
      <SheetHead kicker="Chat" title="Mais opções" />
      <Botao cheio cls="ch-nova" onClick={() => { novaConversa(); closeSheet(); }}><Icon id="plus" />Nova conversa</Botao>
      <h3 class="ch-sec">Conversas</h3>
      <ComEsqueleto pronto={chat.conversas != null} forma="texto" linhas={1}>{() => !chat.conversas!.length ? <p class="small sub">Nenhuma conversa guardada ainda.</p>
        : <ul class="ch-conversas">{chat.conversas!.map((c) => <li key={c.id} class="row between">
          <button type="button" class="ch-conv" aria-current={c.id === chat.conversaId ? "true" : undefined} onClick={() => { void abrirConversa(c.id); closeSheet(); }}>
            <span class="ch-txt">{c.titulo}</span><span class="tiny sub">{new Date(c.atualizadaEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span></button>
          <BotaoPerigo cls="sm" nome={`Apagar a conversa: ${c.titulo}`} rotulo={<Icon id="x" />} armado="Apagar?" aviso="Apaga a conversa e as mensagens de verdade. Toque de novo em 3 s."
            onConfirmar={() => void apagarConversa(c.id)} />
        </li>)}</ul>}</ComEsqueleto>
      <p class="tiny sub">Apagar uma conversa apaga de verdade. As conversas entram no export e no apagar da conta.</p>
      <div class="stack ch-menu-cards">
        {e.caminho.chave && <RotinasCard provedor={e.caminho.chave.provedor} nome={e.caminho.chave.nome} />}
        <MemoriaCard info={info} />
        <Cartao><h2>Como mudar seu treino</h2>
          <ol class="small ch-lista">
            <li><b>Editar à mão</b> no Treino: trocar, séries e reps (a IA só revisa).</li>
            <li><b>Gerar outro</b> no Treino, na hora e sem IA.</li>
            <li><b>Pedidos da rotina</b> aqui: a proposta volta com <i>Aplicar</i>.</li>
          </ol></Cartao>
        <ClaudeLigado info={info} />
      </div>
    </>;
  };
  openSheet(() => <Corpo />);
}

function abrirSeletor(e: Envio) {
  const nomes = (p: C.ProvedorIa) => CH.caminhoChat(e.ia, { estado: "chave" }, [{ provedor: p, ativo: true }]).chave?.nome ?? C.NOME_PROVEDOR[p];
  const Corpo = () => {
    useChat();
    const atual = CH.caminhoChat(e.ia, { estado: e.modo }, e.caminho.chaves.map((p) => ({ provedor: p, ativo: true })), chat.chaveEscolhida).chave?.provedor;
    return <>
      <SheetHead kicker="Só nesta conversa" title="Qual IA responde" />
      <div class="stack ch-opcoes">{e.caminho.chaves.map((p) => <button key={p} type="button" class="opt" aria-pressed={p === atual}
        onClick={() => { chat.chaveEscolhida = p; mudou(); closeSheet(); }}>{nomes(p)}</button>)}</div>
      <p class="small sub">O padrão, o modelo e o esforço de cada chave ficam em <a class="link44" href="#perfil/ia">Perfil → Sua IA</a>.</p>
    </>;
  };
  openSheet(() => <Corpo />);
}

const SAUDACAO: Record<CH.ModoChat, string> = {
  nenhum: "Conecte uma IA para conversar aqui. Enquanto isso, o app gera seus treinos sozinho.",
  conector: "O que você mandar vira um pedido na rotina da sua IA.",
  chave: "Pergunte sobre treino, comida ou a sua semana.",
  ambos: "Pergunte sobre treino, comida ou a sua semana.",
};

export default function Chat({ route }: { route: Route }) {
  useStore(); useChat();
  const e = useEnvio();
  const editando = useEditando();
  const [foco, setFoco] = useState(0);
  const draft = (S.ui.inboxDraft ?? "").trim().length > 0;
  const [tem, setTem] = useState(draft);
  useEffect(() => { if (tem !== draft) setTem(draft); }); // digitar só vira desenho quando passa a ter (ou deixa de ter) texto
  const fim = useRef<HTMLDivElement>(null);
  const inicial = useRef(chat.msgs.length); // a cascata é só da 1ª entrada da conversa (M1); mensagem nova entra sem espera
  useEffect(() => { const t = setInterval(loadClaude, 60_000); return () => clearInterval(t); }, []);
  // "Fale com a IA": o pedido chega escrito no composer (não enviado) e sai da URL
  const pre = route.query.texto;
  useEffect(() => {
    if (pre == null) return;
    const v = CH.validarMensagem(pre);
    if (v.ok) { S.ui.inboxDraft = v.texto; setTem(true); commit(); setFoco((n) => n + 1); }
    replace("#chat");
  }, [pre]);
  useEffect(() => { fim.current?.scrollIntoView?.({ block: "end" }); }, [chat.msgs.length, chat.pensando]);
  if (!e) return <div class="ch"><h1>Chat</h1><Esqueleto linhas={3} /></div>;
  const topo = CH.rotuloTopo(e.caminho);
  const online = e.modo !== "nenhum";
  const escolher = (t: string) => { S.ui.inboxDraft = t; setTem(true); commit(); setFoco((n) => n + 1); };
  const papeis = chat.msgs.map((m) => m.papel);
  const agora = Date.now();
  return <div class="ch" data-modo={e.modo}>
    <header class="ch-topo">
      <Simbolo px={28} />
      <div class="ch-titulo">
        <h1>Chat</h1>
        <p class="ch-status tiny" data-online={online}><i aria-hidden="true" />{online ? "Online" : "Sem assistente conectado"}{topo && e.caminho.chaves.length <= 1 && <> · <span class="ch-ia">{topo}</span></>}</p>
      </div>
      <Botao v="texto" cls="ch-mais" aria-label="Conversas e opções do Chat" onClick={() => abrirMenu(e)}><Icon id="chat" />Conversas</Botao>
    </header>
    {topo && e.caminho.chaves.length > 1 && <button type="button" class="ch-ia ch-ia-troca" onClick={() => abrirSeletor(e)} aria-label={`IA desta conversa: ${topo}. Trocar`}>{topo}<Icon id="arrow" cls="ch-seta" /></button>}
    <FaixaPedidos ia={e.caminho.conector} />
    <div class="ch-thread" aria-live="polite">
      {!chat.msgs.length && <div class="ch-vazio">
        <h2>Como posso ajudar?</h2>
        {!(e.modo === "nenhum" && e.aviso?.id.startsWith("testar:")) && <Dica estado="info" texto>{SAUDACAO[e.modo]}</Dica>}
        {e.aviso?.id.startsWith("testar:") && e.modo !== "conector"
          ? <p class="small">{e.aviso.texto} <a class="link44" href={e.aviso.href}>Ver o passo a passo</a></p>
          : e.modo === "nenhum" && (() => { const s = CH.mensagemSemIa(e.ia); return <Botao v="pri" cls="ch-config" href={s.href}><Icon id="key" />{s.botao}</Botao>; })()}
      </div>}
      {chat.msgs.map((m, i) => {
        const ant = chat.msgs[i - 1];
        return <div key={m.id} class="ch-item" data-cascata={i < inicial.current ? "" : undefined}>
          {novoDia(ant?.criadaEm ?? null, m.criadaEm) && <p class="ch-dia">{rotuloDia(m.criadaEm, agora)}</p>}
          <Balao m={m} e={e} i={i} lida={m.papel === "usuario" && foiLida(papeis, i)} avatar={!ant || ant.papel === "usuario" || ant.papel === "aviso"} />
        </div>;
      })}
      {chat.pensando && <div class="ch-ia-linha ch-pensando" role="status">
        <span class="ch-av" aria-hidden="true"><Simbolo px={24} /></span>
        <div class="ch-msg ia"><span class="ch-pontos" aria-hidden="true"><i /><i /><i /></span><span class="ch-digitando">digitando…</span></div>
      </div>}
      <div ref={fim} class="ch-fim" />
    </div>
    <RodapeConversa editando={editando} temTexto={draft} sugestoes={!chat.msgs.length ? <Sugestoes itens={CH.SUGESTOES_CHAT} onEscolher={escolher} rotulo="Sugestões para começar" /> : null}>
      <Composer envio={e} foco={foco} onTexto={setTem} />
    </RodapeConversa>
  </div>;
}
