// #134 Pedidos da rotina, à parte da conversa: faixa recolhida no topo ("2 pedidos na rotina ▾"). Aberta, cada pedido com a
// IA de destino, status, hora e Abrir / Cancelar / Aplicar; o status honesto da fila fica aqui dentro. Sem pedidos, nada.
import { useState } from "preact/hooks";
import * as CH from "@ciclo/core/chat";
import { S } from "../../lib/store/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { applyInbox, dropInbox, hhmm } from "./caixa.tsx";
import { StatusFila, useClaude } from "./memoria.tsx";
import { CardProposta } from "./proposta.tsx";
import type { PropostaChat } from "./proposta.tsx";
import { commit } from "../../lib/store/index.ts";
import { Botao } from "../../lib/ui/botao.tsx";

const ROTULO: Record<CH.StatusPedido, [string, string]> = { aguardando: ["aguardando", "warn"], respondido: ["respondido", "ok"], erro: ["erro", "bad"] };

/** "Abrir no <IA>": link com o prompt quando a IA aceita (e o texto é curto e não sensível); senão, o bloco com Copiar. */
export function MiniPrompt({ ia, texto }: { ia: CH.IaDoCaminho | null; texto: string }) {
  const mp = CH.miniPrompt(ia, texto);
  if (mp.url) return <Botao href={mp.url} target="_blank" rel="noopener noreferrer"><Icon id="chat" />Abrir no {mp.nome}</Botao>;
  const copiar = () => navigator.clipboard?.writeText(mp.prompt).then(() => toast("Copiado"), () => toast("Selecione o texto e copie"));
  return <div class="ch-mini">
    <p class="tiny sub">Abra o {mp.nome} e cole este pedido:</p>
    <code class="ch-prompt">{mp.prompt}</code>
    <div class="row wrapx" style="gap:8px">
      <Botao onClick={copiar}><Icon id="check" />Copiar</Botao>
      {/* #140 a IA que não aceita o pedido na URL: abre o app dela limpo, e o pedido vai por Copiar e colar */}
      {mp.app && <Botao v="texto" href={mp.app} target="_blank" rel="noopener noreferrer"><Icon id="chat" />Abrir no app</Botao>}
    </div>
  </div>;
}

function Pedido({ m, ia }: { m: any; ia: CH.IaDoCaminho | null }) {
  const [abrir, setAbrir] = useState(false);
  const st = CH.statusPedido(m)!;
  const [rot, cls] = ROTULO[st];
  // #89 pedido respondido pela rotina com a chave: as propostas (Aprovar / Corrigir) no lugar do "Aplicar"
  const propostas: PropostaChat[] | null = Array.isArray(m.change?.propostas) ? m.change.propostas : null;
  const diff: { minus?: string; plus?: string }[] | null = propostas ? null : m.change?.diff ?? (m.change?.itens ? m.change.itens.map((t: string) => ({ plus: t })) : null);
  const mudou = (p: PropostaChat) => {
    m.change = { ...m.change, propostas: propostas!.map((x) => (x.id === p.id ? p : x)) };
    if (p.status === "aprovada") m.status = "aplicado";
    commit();
  };
  return <li class="ch-pedido">
    <div class="row between start" style="gap:8px">
      <p class="small ch-txt">{m.text}</p>
      <span class={`badge ${cls}`}>{rot}</span>
    </div>
    <p class="tiny sub">para {ia?.nome ?? "sua IA"}{m.created_at ? ` · ${hhmm(m.created_at)}` : ""}</p>
    {m.response && <div class="msg small ch-resp"><span class="ch-txt">{m.response}</span>
      {propostas?.map((p) => <CardProposta key={p.id} p={p} provedor={null} onMuda={mudou} onResposta={() => {}} />)}
      {!!diff?.length && <div class="diff">{diff.map((d, i) => <div key={i}>{d.minus && <div class="minus">− {d.minus}</div>}{d.plus && <div class="plus">+ {d.plus}</div>}</div>)}</div>}</div>}
    <div class="row wrapx ch-acoes">
      {st === "aguardando" && <Botao v="texto" aria-expanded={abrir} onClick={() => setAbrir(!abrir)}><Icon id="arrow" />Abrir</Botao>}
      {CH.podeAplicar(m) && !propostas && <Botao v="pri" onClick={() => applyInbox(m)}><Icon id="check" />Aplicar</Botao>}
      <Botao v="texto" onClick={() => { dropInbox(m); toast("Pedido cancelado"); }}><Icon id="x" />Cancelar</Botao>
    </div>
    {abrir && st === "aguardando" && <MiniPrompt ia={ia} texto={m.text} />}
  </li>;
}

export function FaixaPedidos({ ia }: { ia: CH.IaDoCaminho | null }) {
  const [aberta, setAberta] = useState(false);
  const info = useClaude();
  const lista = CH.pedidosDaFaixa(S.inbox as CH.PedidoRotina[]);
  if (!lista.length) return null;
  return <section class={`ch-faixa${aberta ? " on" : ""}`} aria-label="Pedidos da rotina">
    <Botao v="texto" cheio cls="ch-faixa-btn" aria-expanded={aberta} aria-controls="ch-faixa-lista" onClick={() => setAberta(!aberta)}>
      <Icon id="clock" /><span>{CH.resumoFaixa(lista.length)}</span><Icon id="arrow" cls="ch-seta" />
    </Botao>
    {aberta && <div id="ch-faixa-lista" class="ch-faixa-corpo">
      <StatusFila info={info} />
      <ul class="ch-pedidos">{lista.map((m) => <Pedido key={m.id} m={m} ia={ia} />)}</ul>
    </div>}
  </section>;
}
