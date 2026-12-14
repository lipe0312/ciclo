// #89 Card de proposta da IA do Chat: prévia antes → depois (treino do dia ou comida) com Aprovar, Corrigir (edição no card)
// e Pedir alteração (texto que volta ao modelo). Comida segue a preferência da conta e passa pela fila de Desfazer.
// Todo texto vem como texto (o Preact escapa); nada de HTML vindo da IA.
import { useEffect, useRef, useState } from "preact/hooks";
import { MEALS } from "@ciclo/core";
import type { RefeicaoPropostaChat } from "@ciclo/core";
import type { ItemPorcao } from "@ciclo/core/porcoes";
import { HttpError, SERVER, api, perfilDaConta } from "../../lib/api/index.ts";
import { Estado, avisarErro, toast } from "../../lib/aviso/index.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { PRAZO_DESFAZER, agendar, desfazerItem, editarCartao } from "../../lib/conversa/index.tsx";
import { cresceDe, pulsa, voltaPara } from "../../lib/dicas/index.ts";
import { CartaoRefeicao } from "../comida/cartao-refeicao.tsx";

type PreviaTreino = { tipo: "treino"; data: string; nome?: string; antes: string[]; depois: string[]; avisos: string[] };
type PreviaComida = { tipo: "comida"; data: string; refeicoes: RefeicaoPropostaChat[]; duvidas: string[]; escolha: boolean };
export interface PropostaChat { id: string; ferramenta: string; args: Record<string, any>; previa: PreviaTreino | PreviaComida; status: string; criadoEm: number; registroDireto?: boolean }

const STATUS: Record<string, [string, string]> = { aprovada: ["aprovada", "ok"], descartada: ["descartada", ""], alterada: ["alteração pedida", "warn"] };
const diaBr = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : d);

/** A prévia do Chat só traz uma linha resumida, que já pode incluir o horário e os totais. */
const resumoComida = (resumo: string) => resumo.match(/^[^:]+? \(~(\d{1,2}:\d{2})\): (.+?) · [\d.,]+ kcal · [\d.,]+ g de proteína$/);

/** Nome e séries de cada item da prévia ("Elevação lateral 3×12–15" → nome). */
const nomeDe = (linha: string) => linha.replace(/\s+\d+×[\d–-]+$/, "");

const urlAprovar = (id: string) => `/api/chat/propostas/${encodeURIComponent(id)}/aprovar`;
const emRegistro = new Map<string, PropostaChat>();
export const propostaEmRegistro = (p: PropostaChat) => emRegistro.get(p.id) ?? p;

export function adiarAprovacao(p: PropostaChat, onMuda: (p: PropostaChat) => void, args?: Record<string, unknown>, automatico = false) {
  if (emRegistro.has(p.id)) return;
  const comida = p.previa?.tipo === "comida";
  const antes = { ...p, registroDireto: undefined };
  const otimista = { ...antes, status: comida ? "registrando" : "aprovada", ...(args ? { args } : {}) };
  const url = urlAprovar(p.id), corpo = automatico ? { automatico: true } : args ? { args } : {};
  const volta = () => { emRegistro.delete(p.id); onMuda(antes); };
  emRegistro.set(p.id, otimista);
  onMuda(otimista);
  agendar({
    id: p.id, conta: perfilDaConta.atual(), texto: comida ? "Comida registrada" : "Treino do dia atualizado", saida: SERVER ? { url, corpo } : undefined,
    desfazer: volta,
    efetivar: async () => {
      try {
        const salva = SERVER ? (await api<{ proposta?: PropostaChat }>("POST", url, corpo)).proposta : undefined;
        emRegistro.delete(p.id);
        onMuda(salva ?? { ...otimista, status: "aprovada" });
      } catch (e) {
        if (!comida && e instanceof HttpError && (e.status === 404 || e.status === 409)) {
          emRegistro.delete(p.id);
          avisarErro("Esta proposta já não estava valendo.");
          return;
        }
        volta();
        if (automatico && e instanceof HttpError && e.status === 422) {
          avisarErro("O registro precisa de revisão. Confira o cartão e toque em Aprovar.");
        } else if (e instanceof HttpError && (e.status === 404 || e.status === 409)) {
          avisarErro("Não deu para aprovar. Reabra a conversa para conferir a proposta.");
        } else {
          avisarErro("Não deu para registrar agora. Confira a proposta e tente de novo.");
        }
      }
    },
  });
}

export function CardProposta({ p, provedor, onMuda, onResposta, desfazer = false }: {
  p: PropostaChat; provedor: string | null;
  /** #406 No Chat, Aprovar aparece na hora (otimista) e vale depois de 5 s, com "Desfazer"; o prazo vence ou a aba fecha: efetiva (fila global, `lib/conversa/fila-desfazer.ts`). */ desfazer?: boolean;
  onMuda: (p: PropostaChat) => void;
  /** Pedir alteração devolve uma mensagem nova da IA (com as propostas novas) */ onResposta: (r: { mensagem: { texto: string; papel: string }; propostas: PropostaChat[] }) => void;
}) {
  const [modo, setModo] = useState<"ver" | "corrigir" | "alterar">("ver");
  const [ocupado, setOcupado] = useState(false);
  const [sets, setSets] = useState<number[]>(() => (Array.isArray(p.args.itens) ? p.args.itens.map((i: any) => Number(i?.sets) || 3) : []));
  const [pedido, setPedido] = useState("");
  const pv = p.previa;
  const pendente = p.status === "pendente";
  // um foco por vez: editando (Corrigir / Pedir alteração), composer e sugestões saem da conversa
  useEffect(() => { editarCartao(p.id, pendente && modo !== "ver"); }, [p.id, pendente, modo]);
  useEffect(() => () => editarCartao(p.id, false), [p.id]);
  const titulo = pv?.tipo === "treino" ? `Treino de ${diaBr(pv.data)}` : `Comida de ${diaBr(pv?.data ?? "")}`;

  async function acao(fn: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true);
    try { await fn(); } catch { avisarErro("Não deu para concluir agora. Tente de novo."); } finally { setOcupado(false); }
  }
  const aprovar = (args?: Record<string, unknown>) => acao(async () => {
    if (desfazer) {
      adiarAprovacao(p, onMuda, args); setModo("ver");
      return;
    }
    const salva = SERVER ? (await api<{ proposta?: PropostaChat }>("POST", urlAprovar(p.id), args ? { args } : {})).proposta : undefined;
    onMuda(salva ?? { ...p, status: "aprovada", ...(args ? { args } : {}) }); setModo("ver");
    toast(pv?.tipo === "comida" ? "Comida registrada" : "Treino do dia atualizado");
  });
  const corrigido = () => ({ ...p.args, itens: (p.args.itens ?? []).map((i: any, k: number) => ({ ...i, sets: sets[k] })) });
  const descartar = () => acao(async () => {
    if (SERVER) await api("POST", `/api/chat/propostas/${encodeURIComponent(p.id)}/descartar`, {});
    onMuda({ ...p, status: "descartada" });
  });
  const alterar = () => acao(async () => {
    const t = pedido.trim();
    if (!t) { toast("Diga o que mudar"); return; }
    if (!SERVER) { onMuda({ ...p, status: "alterada" }); onResposta({ mensagem: { papel: "ia", texto: "Na demonstração a IA não refaz a proposta." }, propostas: [] }); return; }
    const r = await api("POST", `/api/chat/propostas/${encodeURIComponent(p.id)}/alterar`, { texto: t, provedor });
    // sem proposta nova, a anterior continua valendo (o servidor só a tira quando a nova existe)
    onMuda({ ...p, status: r.anterior === "alterada" ? "alterada" : "pendente" }); onResposta(r); setPedido(""); setModo("ver");
  });

  if (pv?.tipo === "comida") return <PropostaComida p={p} previa={pv} ocupado={ocupado} modo={modo} setModo={setModo}
    aprovar={aprovar} descartar={descartar} alterar={provedor ? alterar : undefined} pedido={pedido} setPedido={setPedido} />;

  const [rot, cls] = STATUS[p.status] ?? ["", ""];
  return <section class="ch-prop" aria-label={`Proposta: ${titulo}`}>
    <div class="row between start ch-prop-topo">
      <p class="cv-titulo"><b>Proposta</b> · {titulo}</p>
      {!pendente && rot && <span class={`badge ${cls}`}>{rot}</span>}
    </div>
    {pv?.tipo === "treino" && <>
      {pv.nome && <p class="small sub">{pv.nome}</p>}
      <div class="diff ch-prop-diff">
        {pv.antes.length ? pv.antes.map((l, i) => <div key={`a${i}`} class="minus">− {l}</div>) : <div class="minus">− sem treino salvo neste dia</div>}
        {pv.depois.map((l, i) => <div key={`d${i}`} class="plus">+ {l}</div>)}
      </div>
      {!!pv.avisos.length && <p class="tiny sub">{pv.avisos.join(" · ")}</p>}
    </>}
    {pendente && modo === "corrigir" && <div class="ch-prop-form">
      {pv?.tipo === "treino" ? <ul class="ch-prop-sets">{pv.depois.map((l, k) => <li key={k} class="row between">
        <label class="small" for={`s-${p.id}-${k}`}>{nomeDe(l)}</label>
        <select id={`s-${p.id}-${k}`} class="input ch-prop-num" value={sets[k]} onChange={(ev) => { const v = [...sets]; v[k] = Number((ev.target as HTMLSelectElement).value); setSets(v); }}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} séries</option>)}
        </select></li>)}</ul>
        : null}
      <div class="cv-acoes">
        <button type="button" class="btn pri" disabled={ocupado} onClick={() => aprovar(corrigido())}><Icon id="check" />Aprovar corrigido</button>
        <button type="button" class="btn" onClick={() => setModo("ver")}>Voltar</button>
      </div>
    </div>}

    {pendente && modo === "alterar" && <div class="ch-prop-form">
      <label class="f" for={`a-${p.id}`}>O que a IA deve mudar</label>
      <textarea id={`a-${p.id}`} class="input" maxLength={1000} value={pedido} placeholder="ex.: troca o tríceps por outro sem polia" onInput={(ev) => setPedido((ev.target as HTMLTextAreaElement).value)} />
      <div class="cv-acoes">
        <button type="button" class="btn pri" disabled={ocupado || !pedido.trim()} onClick={alterar}><Icon id="send" />Pedir alteração</button>
        <button type="button" class="btn" onClick={() => setModo("ver")}>Voltar</button>
      </div>
    </div>}

    {pendente && modo === "ver" && <>
      <div class="cv-acoes">
        <button type="button" class="btn pri" disabled={ocupado} onClick={() => aprovar()}><Icon id="check" />Aprovar</button>
        <button type="button" class="btn" disabled={ocupado} onClick={() => setModo("corrigir")}><Icon id="edit" />Corrigir</button>
      </div>
      <div class="cv-acoes-2">
        <button type="button" class="btn ghost" disabled={ocupado || !provedor} onClick={() => setModo("alterar")}><Icon id="chat" />Pedir alteração</button>
        <button type="button" class="btn ghost danger" disabled={ocupado} onClick={descartar} aria-label="Descartar a proposta"><Icon id="x" />Descartar</button>
      </div>
    </>}
    {pendente && <p class="tiny sub">Nada é gravado antes de você aprovar.</p>}
  </section>;
}

type Modo = "ver" | "corrigir" | "alterar";
const ESTADO_COMIDA: Record<string, ["feito" | "info" | "falta", string]> = {
  aprovada: ["feito", "Registrado"], registrando: ["info", "Registrando"], aplicando: ["info", "Registrando"],
  descartada: ["falta", "Descartada"], alterada: ["info", "Alteração pedida"],
};

function itensDoCartao(r: RefeicaoPropostaChat): ItemPorcao[] {
  return (r.itens ?? []).map((i) => ({
    ...i, medida: "", qtd: 0, conf: 1, confianca: "alta", origem: "ia", suposicoes: [], conferir: false,
  }));
}

function PropostaComida({ p, previa, ocupado, modo, setModo, aprovar, descartar, alterar, pedido, setPedido }: {
  p: PropostaChat; previa: PreviaComida; ocupado: boolean; modo: Modo; setModo: (modo: Modo) => void;
  aprovar: (args?: Record<string, unknown>) => void; descartar: () => void;
  alterar?: () => void; pedido: string; setPedido: (pedido: string) => void;
}) {
  const pendente = p.status === "pendente";
  const dias: { data: string; texto: string }[] | null = Array.isArray(p.args.dias) ? p.args.dias : null;
  const campos = dias?.map((d) => ({ rotulo: `O que você comeu em ${diaBr(d.data)}`, texto: d.texto }))
    ?? [{ rotulo: "O que você comeu", texto: typeof p.args.texto === "string" ? p.args.texto : "" }];
  const [textos, setTextos] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const raiz = useRef<HTMLElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const disparadorAlterar = useRef<HTMLButtonElement>(null);
  const voltaFoco = useRef<Modo | null>(null);
  const estadoAnterior = useRef(p.status);
  // janela do Desfazer no cartão (a mesma de 5 s do toast); depois dela só resta o registro terminar, nunca um botão morto
  const registrando = p.status === "registrando";
  const [janela, setJanela] = useState(registrando);
  useEffect(() => {
    if (!registrando) { setJanela(false); return; }
    setJanela(true);
    const t = setTimeout(() => setJanela(false), PRAZO_DESFAZER);
    return () => clearTimeout(t);
  }, [registrando]);
  useEffect(() => {
    if (!pendente) return;
    if (modo !== "ver") campo.current?.focus?.({ preventScroll: true });
    else if (voltaFoco.current) {
      const botao = voltaFoco.current === "alterar" ? disparadorAlterar.current : disparador.current;
      voltaFoco.current = null;
      botao?.focus?.({ preventScroll: true });
    }
  }, [modo, pendente]);
  useEffect(() => {
    if (estadoAnterior.current !== p.status && p.status === "aprovada" && typeof matchMedia === "function") pulsa(raiz.current?.lastElementChild);
    estadoAnterior.current = p.status;
  }, [p.status]);

  const ultimoCartao = () => (raiz.current?.lastElementChild ?? null) as HTMLElement | null;
  const abrir = (m: Modo) => {
    setErro(""); setTextos(campos.map((c) => c.texto));
    cresceDe(ultimoCartao(), () => setModo(m), ultimoCartao);
  };
  const fechar = () => {
    voltaFoco.current = modo;
    voltaPara(ultimoCartao(), () => setModo("ver"), ultimoCartao);
  };
  const comModo = (args: Record<string, unknown>) => previa.escolha ? { ...args, modo: "complementar" } : args;
  const corrigir = () => {
    const revisados = textos.map((t) => t.trim());
    if (revisados.some((t) => t.length < 2)) { setErro("Descreva o que você comeu em cada dia para aprovar."); return; }
    const args = dias ? { ...p.args, dias: dias.map((d, i) => ({ ...d, texto: revisados[i] })) } : { ...p.args, texto: revisados[0] };
    aprovar(comModo(args));
  };
  const [estado, rotuloBase] = ESTADO_COMIDA[p.status] ?? ["info", ""];
  const rotulo = registrando ? (janela ? "Registrando em 5 s" : "Confirmando o registro") : rotuloBase;
  const acoes = registrando && janela ? <button type="button" class="btn cm-desfazer" onClick={() => desfazerItem(p.id)}>Desfazer</button> : pendente && modo === "ver" ? <>
    <div class="cm-acoes">
      <button type="button" class="btn pri" disabled={ocupado} onClick={() => aprovar(previa.escolha ? comModo(p.args) : undefined)}><Lucide nome="check" tam={20} />Aprovar</button>
      <button type="button" class="btn" disabled={ocupado} ref={disparador} onClick={() => abrir("corrigir")}>Corrigir</button>
    </div>
    <div class="cv-acoes-2">
      {alterar && <button type="button" class="btn ghost" disabled={ocupado} ref={disparadorAlterar} onClick={() => abrir("alterar")}>Pedir alteração</button>}
      <button type="button" class="btn ghost danger" disabled={ocupado} onClick={descartar}><Lucide nome="trash-2" />Descartar</button>
    </div>
    {ocupado && <Dica estado="info" role="status">Processando a proposta</Dica>}
  </> : null;
  const editor = pendente && modo !== "ver" ? { fechar, campos: <div class="ch-prop-form" onKeyDown={(ev) => {
    if (ev.key === "Escape") { ev.preventDefault(); fechar(); }
  }}>
    {modo === "corrigir" ? campos.map((c, i) => <div key={i}>
      <label class="f" for={`t-${p.id}-${i}`}>{c.rotulo}</label>
      <textarea ref={i === 0 ? campo : undefined} id={`t-${p.id}-${i}`} class="input" rows={2} maxLength={2000} value={textos[i]}
        onInput={(ev) => { const valor = ev.currentTarget.value; setTextos((ts) => ts.map((t, k) => k === i ? valor : t)); setErro(""); }} />
    </div>) : <div>
      <label class="f" for={`a-${p.id}`}>O que o Chat deve mudar</label>
      <textarea ref={campo} id={`a-${p.id}`} class="input" rows={2} maxLength={1000} value={pedido}
        placeholder="Ex.: foi meia porção de arroz" onInput={(ev) => { setPedido(ev.currentTarget.value); setErro(""); }} />
    </div>}
    {modo === "corrigir" && <p class="tiny sub">O Chat recalcula os valores com o texto corrigido.</p>}
    {erro && <Estado tipo="erro" titulo={erro} />}
    <div class="cm-acoes cm-acoes-ed">
      <button type="button" class="btn pri" disabled={ocupado} onClick={() => {
        if (modo === "corrigir") corrigir();
        else if (!pedido.trim()) setErro("Diga o que mudar na proposta.");
        else alterar?.();
      }}><Lucide nome={modo === "corrigir" ? "check" : "arrow-up"} tam={20} />{modo === "corrigir" ? "Aprovar corrigido" : "Pedir alteração"}</button>
    </div>
    {ocupado && <Dica estado="info" role="status">Processando a proposta</Dica>}
  </div> } : undefined;

  return <section ref={raiz} class="ch-prop-comida" aria-label={`Proposta de comida de ${diaBr(previa.data)}`}>
    {!previa.refeicoes.length && <div class="card cm-ref">
      <Estado tipo="vazio" titulo="A proposta não tem refeições">Descreva o que comeu em uma nova mensagem.</Estado>
      {editor ? <><button type="button" class="btn ghost" onClick={fechar}>Fechar a edição</button>{editor.campos}</> : acoes}
      {rotulo && <Dica estado={estado} role="status">{rotulo}</Dica>}
    </div>}
    {previa.refeicoes.map((r, i) => {
      const ultima = i === previa.refeicoes.length - 1;
      const resumo = r.hora ? null : resumoComida(r.resumo);
      const hora = r.hora ?? (resumo ? `~${resumo[1]}` : undefined);
      return <CartaoRefeicao key={i} id={`${p.id}-refeicao-${i}`} modo="registrado"
        meal={MEALS.find((m) => m === r.refeicao) ?? null}
        hora={[hora, diaBr(r.data ?? previa.data)].filter(Boolean).join(" · ")}
        texto={r.texto || resumo?.[2] || r.resumo}
        itens={itensDoCartao(r)} total={{ kcal: r.kcal, prot: r.proteina }}
        origem={["info", "Estimativa do Chat"]}
        dicas={ultima && <>
          {pendente && previa.duvidas.map((duvida, k) => <Dica key={k} estado="atencao" texto>{duvida}</Dica>)}
          {pendente && previa.escolha && <Dica estado="info" texto>Ao aprovar, a proposta soma ao que já está registrado.</Dica>}
          {rotulo && <Dica estado={estado} role="status">{rotulo}</Dica>}
        </>}
        acoes={ultima ? acoes : undefined} editor={ultima ? editor : undefined}
      />;
    })}
  </section>;
}
