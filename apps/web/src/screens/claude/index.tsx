// Tela Chat (#30 → #134 → #507): a mesma conversa da Comida. Cabeçalho com "Chat", o status e a IA da chave (seletor só
// desta conversa) e "Conversas" (folha com conversas, rotinas, memória e como mudar o treino). Faixa recolhida com os pedidos
// da rotina, as bolhas de lib/conversa e o composer: fixo no celular; no computador, no pé do painel que rola por dentro.
// O caminho de cada envio vem do estadoIA (#133): nenhum, só conector, chave ou ambos, para qualquer IA.
import { Autorizar } from "../../lib/autorizacao/aviso.tsx";
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import * as CH from "@ciclo/core/chat";
import type { Route } from "../../lib/roteador/index.ts";
import { replace } from "../../lib/roteador/index.ts";
import { S, commit, useStore } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { ComEsqueleto, Esqueleto } from "../../lib/aviso/index.tsx";
import { BalaoEu, DiaConversa, LinhaIa, PainelConversa, RodapeConversa, Sugestoes, focoDaConversa, foiLida, novoDia, primeiraLinha, rotuloDia, useEditando } from "../../lib/conversa/index.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { useEstadoIa } from "../../lib/sua-ia/estado.ts";
import { ClaudeLigado, MemoriaCard, loadClaude, useClaude } from "./memoria.tsx";
import { FaixaPedidos, MiniPrompt } from "./faixa.tsx";
import { hhmm } from "./caixa.tsx";
import { Composer } from "./composer.tsx";
import { guardarChat, trocarChat, useRascunhoChat } from "./rascunho-chat.ts";
import { abrirConversa, apagarConversa, carregarConversas, chat, iaDoDemo, mudou, novaConversa, novaResposta, propostaMudou, tentarDeNovo, useChat } from "./conversa.ts";
import { CardProposta } from "./proposta.tsx";
import { RotinasCard } from "./rotinas.tsx";
import type { Envio, MsgChat } from "./conversa.ts";
import "./chat.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Painel } from "../../lib/ui/painel.tsx";
import { BotaoPerigo } from "../conta/dois-toques.tsx"; // #517 apagar a conversa: segurar ou 2 toques
import { Voltar } from "../../lib/voltar/index.tsx";

/** A cascata de entrada roda uma vez por sessão (#523): voltar ao Chat mostra a conversa parada. */
let entrouNaSessao = false;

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
  return <>{titulo && <p class="ch-txt ch-tit cv-tit">{titulo}</p>}{resto && <p class="ch-txt">{resto}</p>}</>;
}

/** #507 as bolhas são as da Comida (lib/conversa): minha com a hora e o "Lida" embaixo; a do Chat com o avatar no topo. */
function Balao({ m, e, lida, avatar }: { m: MsgChat; e: Envio; lida: boolean; avatar: boolean }) {
  const hora = hhmm(m.criadaEm);
  if (m.papel === "usuario") return <BalaoEu hora={<>{hora}{lida && <> · <Icon id="check" />Lida</>}</>}>
    <p class="ch-txt">{m.texto}</p>{m.anexo && <p class="tiny ch-anexo-nm"><Icon id="cam" />{m.anexo}</p>}
  </BalaoEu>;
  if (m.papel === "sem_ia") {
    const s = CH.mensagemSemIa(e.ia, e.aviso);
    return <LinhaIa avatar={avatar} hora={hora}><p class="ch-txt">{s.texto}</p><Botao v="pri" href={s.href}><Icon id="key" />{s.botao}</Botao></LinhaIa>;
  }
  if (m.papel === "pedido") return <LinhaIa avatar={avatar} hora={hora}>
    <p class="ch-txt">Virou um pedido na rotina{e.caminho.conector ? ` do ${e.caminho.conector.nome}` : ""}. A resposta aparece em “pedidos na rotina”, lá em cima.</p>
    {e.caminho.conector && <MiniPrompt ia={e.caminho.conector} texto={m.texto} />}
  </LinhaIa>;
  if (m.papel === "chave") return <LinhaIa avatar={avatar} hora={hora}><p class="ch-txt">Guardei na conversa.</p></LinhaIa>;
  if (m.papel === "aviso") return <LinhaIa avatar={avatar} hora={hora}>
    <Dica estado="atencao" role="status" texto>{m.texto}</Dica>
    {m.tentar && <Botao disabled={chat.pensando} onClick={() => void tentarDeNovo(m.id, e)}><Icon id="cycle" />Tentar de novo</Botao>}
    {m.autorizar && <Autorizar pedido="ia_propria" onAceito={() => void tentarDeNovo(m.id, e)} />}
  </LinhaIa>;
  const comida = m.propostas?.filter((p) => p.previa?.tipo === "comida") ?? [];
  const outras = m.propostas?.filter((p) => p.previa?.tipo !== "comida") ?? [];
  const conversaId = chat.conversaId;
  const cartao = (p: NonNullable<MsgChat["propostas"]>[number]) =>
    <CardProposta key={p.id} p={p} provedor={e.caminho.chave?.provedor ?? null} onMuda={propostaMudou}
      onResposta={(r) => novaResposta(r, conversaId)} desfazer />;
  // #507 os cartões ficam fora do balão (como na Comida): a coluna inteira para os botões, sem caixa dentro de caixa
  const cartoes = [...outras, ...comida];
  return <LinhaIa avatar={avatar} hora={hora} cartoes={cartoes.length ? cartoes.map(cartao) : undefined}>
    {(!comida.length || outras.length > 0) && <TextoIa texto={m.texto} />}
  </LinhaIa>;
}

const dataCurta = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/** #507 A folha "Conversas e opções" com as peças da #504: Linha para as conversas, Painel para cada bloco. */
function abrirMenu(e: Envio, de?: Element | null) {
  void carregarConversas();
  const Corpo = () => {
    useChat(); const info = useClaude();
    return <>
      <SheetHead kicker="Chat" title="Conversas e opções" />
      <div class="stack ch-menu">
        <Botao cheio onClick={() => { novaConversa(); closeSheet(); }}><Icon id="plus" />Nova conversa</Botao>
        <Painel titulo="Conversas">
          <ComEsqueleto pronto={chat.conversas != null} forma="texto" linhas={1}>{() => !chat.conversas!.length ? <p class="small sub">Nenhuma conversa guardada ainda.</p>
            : <ul class="ch-conversas">{chat.conversas!.map((c) => <li key={c.id} class="ch-conv">
              <Linha titulo={c.titulo} sub={c.id === chat.conversaId ? "Aberta agora" : undefined} valor={dataCurta(c.atualizadaEm)}
                onClick={() => { void abrirConversa(c.id); closeSheet(); }} />
              <BotaoPerigo cls="sm" nome={`Apagar a conversa: ${c.titulo}`} rotulo={<Icon id="x" />} armado="Apagar?" aviso="Apaga a conversa e as mensagens de verdade. Toque de novo em 3 s."
                onConfirmar={() => void apagarConversa(c.id)} />
            </li>)}</ul>}</ComEsqueleto>
          <p class="tiny sub ch-nota">Apagar uma conversa apaga de verdade. As conversas entram no export e no apagar da conta.</p>
        </Painel>
        {e.caminho.chave && <RotinasCard provedor={e.caminho.chave.provedor} nome={e.caminho.chave.nome} />}
        <MemoriaCard info={info} />
        <Painel titulo="Como mudar seu treino">
          <Linha alta icone="edit" titulo="Editar à mão" sub="No Treino: trocar, séries e reps (a IA só revisa)." />
          <Linha alta icone="cycle" titulo="Gerar outro" sub="No Treino, na hora e sem IA." />
          <Linha alta icone="clock" titulo="Pedidos da rotina" sub="Aqui no Chat: a proposta volta com Aplicar." />
        </Painel>
        <ClaudeLigado info={info} />
      </div>
    </>;
  };
  openSheet(() => <div class="ch-folha"><Corpo /></div>, undefined, { de });
}

function abrirSeletor(e: Envio, de?: Element | null) {
  const nomes = (p: C.ProvedorIa) => CH.caminhoChat(e.ia, { estado: "chave" }, [{ provedor: p, ativo: true }]).chave?.nome ?? C.NOME_PROVEDOR[p];
  const Corpo = () => {
    useChat();
    const atual = CH.caminhoChat(e.ia, { estado: e.modo }, e.caminho.chaves.map((p) => ({ provedor: p, ativo: true })), chat.chaveEscolhida).chave?.provedor;
    return <>
      <SheetHead kicker="Só nesta conversa" title="Qual IA responde" />
      <div class="stack ch-opcoes">{e.caminho.chaves.map((p) => <Botao key={p} cheio aria-pressed={p === atual}
        onClick={() => { chat.chaveEscolhida = p; mudou(); closeSheet(); }}>{p === atual && <Icon id="check" />}{nomes(p)}{p === atual && <span class="sub ch-opc-sub"> · nesta conversa</span>}</Botao>)}</div>
      <p class="small sub">O padrão, o modelo e o esforço de cada chave ficam em <a class="link44 tx nw" href="#perfil/ia">Perfil → Sua IA</a>.</p>
    </>;
  };
  openSheet(() => <Corpo />, undefined, { de });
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
  const [recuperado, esquecerRecuperado] = useRascunhoChat();
  const draft = (S.ui.inboxDraft ?? "").trim().length > 0;
  const [tem, setTem] = useState(draft);
  useEffect(() => { if (tem !== draft) setTem(draft); }); // digitar só vira desenho quando passa a ter (ou deixa de ter) texto
  const fim = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLDivElement>(null);
  // #507/#523 a cascata (M1) é só da 1ª montagem da sessão; voltar à tela não reanima nada. Depois, só a mensagem nova entra.
  const cascata = useRef(!entrouNaSessao);
  const vistas = useRef(new Set(chat.msgs.map((m) => m.id)));
  useEffect(() => { entrouNaSessao = true; }, []);
  useEffect(() => { const t = setInterval(loadClaude, 60_000); return () => clearInterval(t); }, []);
  // "Fale com a IA": o pedido chega escrito no composer (não enviado) e sai da URL
  const pre = route.query.texto;
  useEffect(() => {
    if (pre == null) return;
    const v = CH.validarMensagem(pre);
    if (v.ok) { trocarChat(v.texto); esquecerRecuperado(); setTem(true); setFoco((n) => n + 1); }
    replace("#chat");
  }, [pre]);
  useEffect(() => { fim.current?.scrollIntoView?.({ block: "end" }); }, [chat.msgs.length, chat.pensando]);
  // #507 no computador a tela ocupa a janela até o pé (como a Comida): mede o que há acima dela para a página não rolar
  useEffect(() => {
    const el = tela.current; if (!el?.getBoundingClientRect) return;
    const medir = () => el.style.setProperty("--ch-topo", `${Math.round(el.getBoundingClientRect().top + scrollY)}px`);
    medir(); const ts = [300, 900, 2000].map((ms) => setTimeout(medir, ms));
    addEventListener("resize", medir); return () => { removeEventListener("resize", medir); ts.forEach(clearTimeout); };
  }, [!!e]);
  if (!e) return <div class="ch"><h1>Chat</h1><Esqueleto linhas={3} /></div>;
  const topo = CH.rotuloTopo(e.caminho);
  const online = e.modo !== "nenhum";
  const escolher = (t: string) => { S.ui.inboxDraft = t; guardarChat(t); setTem(true); commit(); setFoco((n) => n + 1); };
  const papeis = chat.msgs.map((m) => m.papel);
  const agora = Date.now();
  const vazio = !chat.msgs.length;
  const sugestoes = vazio && focoDaConversa({ editando, temTexto: draft }).sugestoes;
  return <div class="ch" data-modo={e.modo} ref={tela}>
    <header class="ch-cab">
      {/* #507 o Chat abre pelo Mais no celular: o voltar fica no cabeçalho (a barra do app trata o Chat como raiz) */}
      <div class="ch-voltar"><Voltar route={route} /></div>
      <div class="ch-titulo">
        <h1>Chat</h1>
        <p class="ch-status tiny" data-online={online}><i aria-hidden="true" />{online ? "Online" : "Sem assistente conectado"}{topo && e.caminho.chaves.length <= 1 && <> · <span class="ch-ia">{topo}</span></>}</p>
        {topo && e.caminho.chaves.length > 1 && <Botao v="texto" cls="ch-ia-troca" aria-haspopup="dialog" aria-label={`IA desta conversa: ${topo}. Trocar`}
          onClick={(ev: MouseEvent) => abrirSeletor(e, ev.currentTarget as Element)}>{topo}<Icon id="arrow" cls="ch-seta" /></Botao>}
      </div>
      <Botao v="texto" cls="ch-mais" aria-haspopup="dialog" aria-label="Conversas e opções do Chat" onClick={(ev: MouseEvent) => abrirMenu(e, ev.currentTarget as Element)}><Icon id="chat" />Conversas</Botao>
    </header>
    <FaixaPedidos ia={e.caminho.conector} />
    <PainelConversa cls="ch-painel" rodape={<RodapeConversa editando={editando} temTexto={draft}><Composer envio={e} foco={foco} onTexto={setTem} recuperado={recuperado} /></RodapeConversa>}>
      <div class="ch-thread" aria-live="polite">
        {vazio && <div class="ch-vazio">
          <h2>Como posso ajudar?</h2>
          {!(e.modo === "nenhum" && e.aviso?.id.startsWith("testar:")) && <Dica estado="info" texto>{SAUDACAO[e.modo]}</Dica>}
          {e.aviso?.id.startsWith("testar:") && e.modo !== "conector"
            ? <p class="small">{e.aviso.texto} <a class="link44 tx" href={e.aviso.href}>Ver o passo a passo</a></p>
            : e.modo === "nenhum" && (() => { const s = CH.mensagemSemIa(e.ia); return <Botao v="pri" cls="ch-config" href={s.href}><Icon id="key" />{s.botao}</Botao>; })()}
        </div>}
        {chat.msgs.map((m, i) => {
          const ant = chat.msgs[i - 1];
          const entra = !vistas.current.has(m.id) ? "nova" : cascata.current ? "cascata" : undefined;
          return <div key={m.id} class="ch-item" data-entra={entra} style={{ "--ch-i": String(Math.min(i, 5)) }}>
            {novoDia(ant?.criadaEm ?? null, m.criadaEm) && <DiaConversa>{rotuloDia(m.criadaEm, agora)}</DiaConversa>}
            <Balao m={m} e={e} lida={m.papel === "usuario" && foiLida(papeis, i)} avatar={!ant || ant.papel === "usuario" || ant.papel === "aviso"} />
          </div>;
        })}
        {chat.pensando && <div role="status"><LinhaIa cls="ch-pensando"><span class="ch-pontos" aria-hidden="true"><i /><i /><i /></span><span class="ch-digitando">digitando…</span></LinhaIa></div>}
      </div>
      {sugestoes && <div class="ch-sug"><Sugestoes itens={CH.SUGESTOES_CHAT} onEscolher={escolher} rotulo="Sugestões para começar" /></div>}
      <div ref={fim} class="ch-fim" />
    </PainelConversa>
  </div>;
}
