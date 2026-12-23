// #88 Chaves de API (BYOK, ADR-0015), dentro de Perfil → Sua IA (#133). A pessoa usa o Chat conectado (assinatura), a própria chave de API, ou os dois.
// A chave só sai deste aparelho no POST/PUT: o campo é password, sem autocomplete, nunca vai para estado, URL, query,
// localStorage ou IndexedDB, e é limpo do DOM logo depois de lido. Depois de salva, a tela só vê
// provedor · apelido · ••••últimos4 · impressão · criada · último uso. Não existe "revelar" (#138: padrão de mercado).
// #138 Limites blindados: baixar teto, desativar e cancelar subida valem sem Face ID; subir teto, ativar e
// trocar pedem Face ID (60 s, o servidor decide). #569: apagar a chave também pede Face ID (5 min), como cadastrar. Subida fica pendente 24 h; pausa do disjuntor; aviso a 80%.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { recarregarContaIa } from "../../lib/sua-ia/estado.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { SheetHead, closeSheet, isSheetOpen, openSheet } from "../../lib/folha/index.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { AvisoIaPropria, Autorizar, PedidoEnvio, useEnvio } from "../../lib/autorizacao/aviso.tsx";
import { reconferir, recusou } from "../../lib/autorizacao/index.ts";
import { dia } from "./comum.tsx";
import { BotaoPerigo } from "./dois-toques.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

type Provedor = C.ProvedorIa;
type Esforco = "baixo" | "medio" | "alto";
interface ChaveIa {
  id: string; provedor: Provedor; nomeProvedor: string; apelido: string; mascara: string; impressao: string;
  modelos: { id: string; familia: string }[]; modelo: string | null; modeloSaiu?: C.ModeloSaiu | null; esforco: Esforco;
  tetoDia: number; tetoMes: number; gastoDia: number; gastoMes: number; criadoEm: number; usadoEm: number | null; ativo: boolean;
  pendente: { tetoDia: number; tetoMes: number; valeEm: number } | null; pausada: { em: number; motivo: string | null; texto: string } | null;
  alerta: C.AlertaConsumo | null; historico: { tipo: string; codigo: string | null; em: number }[];
}
interface Lista { chaves: ChaveIa[]; max: number; cofre: boolean; provedores: { id: Provedor; nome: string }[]; padraoServidor: { openai: boolean }; tetoConta?: number }

const ESFORCOS: [Esforco, string][] = [["baixo", "Baixo"], ["medio", "Médio"], ["alto", "Alto"]];
const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const numero = (s: string) => Number(s.replace(",", ".").trim());
/** Lê o campo da chave e já o esvazia: o valor vive só nesta chamada (nunca em estado do componente). */
export function tirarChave(ref: { current: HTMLInputElement | null }): string {
  const el = ref.current; const v = el?.value ?? "";
  if (el) el.value = "";
  return v;
}
const msgErro = (e: unknown) => (e instanceof HttpError ? e.message : erroPasskey(e));
const quando = (ms: number) => new Date(ms).toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** Trilha da chave em pt-BR (o código é curto e sem segredo; nunca vira HTML). */
const EVENTO: Record<string, string> = {
  criada: "Cadastrada", validada: "Validada no provedor", trocada: "Chave trocada", desativada: "Desativada", ativada: "Ativada", falhou: "Falhou",
  teto: "Bateu o teto", apagada: "Apagada", subida_pedida: "Subida de teto pedida", subida_aplicada: "Subida de teto aplicada", subida_cancelada: "Subida cancelada",
  teto_baixado: "Teto baixado", pausada: "Pausada pelo freio automático", reativada: "Reativada", aviso_aceito: "Aviso do nível grátis aceito",
};

/** Campo da chave: password, sem autocomplete/correção, sem name (nada vai para a URL), sem valor controlado. */
function CampoChave({ id, rotulo, refEl }: { id: string; rotulo: string; refEl: { current: HTMLInputElement | null } }) {
  return <>
    <label class="f" for={id}>{rotulo}</label>
    <input id={id} ref={refEl} class="input mono" type="password" autocomplete="off" autoCapitalize="off" autoCorrect="off" spellcheck={false}
      inputMode="text" maxLength={512} required aria-describedby={`${id}-ajuda`} />
    <p id={`${id}-ajuda`} class="tiny sub">Fica cifrada no servidor. Depois de salva, ninguém vê a chave inteira, nem você.</p>
  </>;
}

export function Item({ k, busy, act, onMudou }: { k: ChaveIa; busy: string; act: (id: string, f: () => Promise<void>) => void; onMudou: () => Promise<void> }) {
  const [trocando, setTrocando] = useState(false);
  const novaRef = useRef<HTMLInputElement>(null);
  const patch = (b: Record<string, unknown>, ok: string) => act(`p${k.id}`, async () => {
    await comFaceId(() => api("PATCH", `/api/account/chaves/${encodeURIComponent(k.id)}`, b)); toast(ok); await onMudou();
  });
  const trocar = () => act(`t${k.id}`, async () => {
    const chave = tirarChave(novaRef);
    await comFaceId(() => api("PUT", `/api/account/chaves/${encodeURIComponent(k.id)}/segredo`, { chave }));
    setTrocando(false); toast("Chave trocada e validada"); await onMudou();
  });
  const [dia0, setDia0] = useState(String(k.tetoDia).replace(".", ","));
  const [mes0, setMes0] = useState(String(k.tetoMes).replace(".", ","));
  useEffect(() => { setDia0(String(k.tetoDia).replace(".", ",")); setMes0(String(k.tetoMes).replace(".", ",")); }, [k.tetoDia, k.tetoMes]);
  // subir pede Face ID (o servidor responde "reauth" e o comFaceId pede); baixar vale na hora, sem prova
  const salvarTetos = () => act(`l${k.id}`, async () => {
    const r = await comFaceId(() => api<{ chave: ChaveIa }>("PATCH", `/api/account/chaves/${encodeURIComponent(k.id)}`, { tetoDia: numero(dia0), tetoMes: numero(mes0) }));
    toast(r.chave.pendente ? "Subida pedida: vale em 24 h" : "Teto salvo"); await onMudou();
  });
  const cancelarSubida = () => act(`c${k.id}`, async () => {
    await api("DELETE", `/api/account/chaves/${encodeURIComponent(k.id)}/subida`); toast("Subida cancelada"); await onMudou();
  });
  const atualizarModelos = () => act(`m${k.id}`, async () => {
    const r = await comFaceId(() => api<{ chave: ChaveIa }>("POST", `/api/account/chaves/${encodeURIComponent(k.id)}/modelos`));
    toast(r.chave.modelo && r.chave.modelo !== k.modelo ? `Lista atualizada. A chave agora usa o ${r.chave.modelo}` : "Lista de modelos atualizada"); await onMudou();
  });
  const ajudaEsforco = C.textoEsforco(k.provedor, k.modelo);
  const cheio = k.gastoDia >= k.tetoDia || k.gastoMes >= k.tetoMes;
  return <div class="chv-item">
    <div class="chv-topo">
      <div class="chv-nome">
        {k.ativo && k.pausada ? <Dica as="span" estado="atencao">pausada</Dica> : <Dica as="span" estado={k.ativo ? "feito" : "falta"}>{k.ativo ? "ativa" : "desativada"}</Dica>}
        {cheio && <Dica as="span" estado="atencao">teto atingido</Dica>}</div>
      <p class="tiny sub"><span class="mono">{k.mascara}</span> · impressão <span class="mono">{k.impressao}</span> · criada em {dia(k.criadoEm)} · último uso {dia(k.usadoEm)}</p>
      <p class="tiny sub num">Hoje {usd(k.gastoDia)} de {usd(k.tetoDia)} · mês {usd(k.gastoMes)} de {usd(k.tetoMes)}</p>
    </div>
    {k.ativo && k.pausada && <div class="note warn" role="status"><Icon id="warn" /><span>Pausada em {quando(k.pausada.em)}: {k.pausada.texto}. Confira o uso e reative com o Face ID.</span></div>}
    {k.alerta && !k.pausada && <div class="note warn" role="status"><Icon id="warn" /><span>{C.textoAlertaConsumo(k.apelido, k.alerta)}</span></div>}
    <form class="chv-tetos" onSubmit={(e) => { e.preventDefault(); salvarTetos(); }} noValidate>
      <div class="conta-duas">
        <div><label class="f" for={`td-${k.id}`}>Teto por dia (US$)</label>
          <input id={`td-${k.id}`} class="input num" inputMode="decimal" value={dia0} maxLength={6} onInput={(e) => setDia0((e.currentTarget as HTMLInputElement).value)} /></div>
        <div><label class="f" for={`tm-${k.id}`}>Teto por mês (US$)</label>
          <input id={`tm-${k.id}`} class="input num" inputMode="decimal" value={mes0} maxLength={6} onInput={(e) => setMes0((e.currentTarget as HTMLInputElement).value)} /></div>
      </div>
      <p class="tiny sub">Baixar vale na hora. Subir pede o Face ID e só vale 24 h depois.</p>
      <Botao type="submit" disabled={!!busy}>{busy === `l${k.id}` ? "Salvando…" : "Salvar tetos"}</Botao>
    </form>
    {k.pendente && <div class="note chv-pend" role="status"><Icon id="info" />
      <span class="num chv-pend-txt">Subida pendente: {usd(k.pendente.tetoDia)}/dia e {usd(k.pendente.tetoMes)}/mês, vale a partir de {quando(k.pendente.valeEm)}.</span>
      <Botao disabled={!!busy} onClick={cancelarSubida}>Cancelar subida</Botao></div>}
    {k.modeloSaiu && k.modelo && <div class="note chv-pend" role="status"><Icon id="info" />
      <span class="chv-pend-txt">{C.textoModeloSaiu(k.modeloSaiu, k.modelo)}</span>
      {k.modeloSaiu.trocou && k.modeloSaiu.confirmado && <Botao disabled={!!busy} onClick={() => patch({ modelo: k.modelo }, "Modelo salvo")}>Manter este</Botao>}</div>}
    <div class="chv-grade">
      <div><label class="f" for={`m-${k.id}`}>Modelo</label>
        <select id={`m-${k.id}`} class="input" value={k.modelo ?? ""} disabled={!!busy} onChange={(e) => patch({ modelo: (e.currentTarget as HTMLSelectElement).value }, "Modelo salvo")}>
          {k.modelos.map((m) => <option key={m.id} value={m.id}>{m.familia} · {m.id}</option>)}
        </select></div>
      <div><span class="f">Esforço</span>
        <Seg<Esforco> opts={ESFORCOS} value={k.esforco} label={`Esforço de ${k.apelido}`} onPick={(v) => { if (v !== k.esforco && !busy) patch({ esforco: v }, "Esforço salvo"); }} /></div>
    </div>
    {ajudaEsforco && <p class="tiny sub">{ajudaEsforco}</p>}
    {trocando && <form class="conta-form" onSubmit={(e) => { e.preventDefault(); trocar(); }} noValidate>
      <CampoChave id={`nova-${k.id}`} rotulo={`Chave nova da ${k.nomeProvedor}`} refEl={novaRef} />
      <div class="conta-duas">
        <Botao onClick={() => { tirarChave(novaRef); setTrocando(false); }}>Cancelar</Botao>
        <Botao v="pri" type="submit" disabled={!!busy}>{busy === `t${k.id}` ? "Validando…" : "Validar e trocar"}</Botao>
      </div>
    </form>}
    {!trocando && <div class="chv-acoes">
      <Botao disabled={!!busy} onClick={() => setTrocando(true)}>Trocar chave</Botao>
      {k.ativo && <Botao disabled={!!busy} onClick={atualizarModelos}>{busy === `m${k.id}` ? "Atualizando…" : "Atualizar lista de modelos"}</Botao>}
      {k.ativo && k.pausada
        ? <>
          <Botao disabled={!!busy} onClick={() => patch({ ativo: true }, "Chave reativada")}>Reativar</Botao>
          <Botao disabled={!!busy} onClick={() => patch({ ativo: false }, "Chave desativada")}>Desativar</Botao>
        </>
        : <Botao disabled={!!busy} onClick={() => patch({ ativo: !k.ativo }, k.ativo ? "Chave desativada" : "Chave ativada")}>{k.ativo ? "Desativar" : "Ativar"}</Botao>}
      <BotaoPerigo cls="sm" nome={`Apagar a chave ${k.apelido}`} rotulo="Apagar" armado="Toque de novo: some agora" aviso="Some do servidor agora; o histórico de uso fica, sem a chave. Pede o Face ID. Toque de novo em 3 s." disabled={!!busy} onConfirmar={() =>
        act(`d${k.id}`, async () => { await comFaceId(() => api("DELETE", `/api/account/chaves/${encodeURIComponent(k.id)}`)); toast("Chave apagada"); await onMudou(); closeSheet(); })} />
    </div>}
    {k.historico.length > 0 && <details class="chv-hist"><summary>Histórico</summary>
      <ul>{k.historico.map((e, i) => <li key={i} class="tiny"><span class="sub num">{quando(e.em)}</span> · {EVENTO[e.tipo] ?? e.tipo}</li>)}</ul></details>}
  </div>;
}

/** Na demonstração (sem servidor): lista vazia fictícia, nada é enviado. */
const DEMO: Lista = { chaves: [], max: 6, cofre: false, padraoServidor: { openai: false },
  provedores: C.PROVEDORES_IA.map((id) => ({ id, nome: C.NOME_PROVEDOR[id] })) };

// Mesmos nomes de "Qual IA você usa?" (a marca que a pessoa conhece), não o nome da API.
const NOME_SELECT: Record<string, string> = { anthropic: C.PROVEDORES_IA_APP.claude.nome, openai: C.PROVEDORES_IA_APP.chatgpt.nome, gemini: C.PROVEDORES_IA_APP.gemini.nome, deepseek: C.PROVEDORES_IA_APP.deepseek.nome, openrouter: "OpenRouter" };

// #388 D-06: a vista Chaves de API é uma lista (Linha) com "Cadastrar uma chave"; o cadastro e os detalhes de cada chave abrem em folha.
// O fluxo de segurança é o mesmo de antes (Face ID, máscara dos 4 últimos dígitos, validar e salvar, apagar em 2 toques): só mudou o layout.
// O estado (lista, erro, ocupado) fica num módulo para a tela e as folhas lerem o mesmo.
interface Est { lista: Lista | null; erro: string; busy: string; demo: boolean }
let est: Est = { lista: null, erro: "", busy: "", demo: false };
const subs = new Set<() => void>();
const poe = (p: Partial<Est>) => { est = { ...est, ...p }; subs.forEach((f) => f()); };
function useEst() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return est;
}
const load = async () => { poe({ lista: await api<Lista>("GET", "/api/account/chaves") }); void recarregarContaIa(); };
const act = (id: string, f: () => Promise<void>) => {
  poe({ erro: "", busy: id });
  // #138 409 = a chave mudou no meio (outra aba ou aparelho): mostra o aviso e recarrega o estado verdadeiro
  void f().catch((e) => { poe({ erro: msgErro(e) }); if (e instanceof HttpError && e.status === 409 && !est.demo) void load().catch(() => {}); }).finally(() => poe({ busy: "" }));
};
const Erro = () => { const { erro } = useEst(); return erro ? <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div> : null; };

/** Folha de uma chave: os detalhes, os tetos, trocar, desativar e apagar (BotaoPerigo). */
function FolhaChave({ id }: { id: string }) {
  const e = useEst();
  const k = e.lista?.chaves.find((x) => x.id === id);
  if (!k) return <SheetHead kicker="Chave de API" title="Chave não encontrada" />;
  return <><SheetHead kicker="Chave de API" title={`${k.nomeProvedor} · ${k.apelido}`} /><Erro /><Item k={k} busy={e.busy} act={act} onMudou={load} /></>;
}

/** Folha de cadastro: provedor, apelido, chave (password, nunca em estado), tetos e "Validar e salvar" (Face ID). */
export function NovaChave({ inicial }: { inicial?: Provedor }) {
  const e = useEst();
  const { lista, busy, demo } = e;
  const [prov, setProv] = useState<Provedor>(inicial ?? "openai");
  // #133 nível grátis: 1 frase sobre o uso dos dados e "Entendi" antes de salvar
  const [entendi, setEntendi] = useState<Partial<Record<Provedor, boolean>>>({});
  const aviso = C.avisoChaveGratis(prov);
  const [apelido, setApelido] = useState("");
  const [tetoDia, setTetoDia] = useState("1");
  const [tetoMes, setTetoMes] = useState("10");
  const chaveRef = useRef<HTMLInputElement>(null);
  const envio = useEnvio("ia_propria"); // #625 com o item em vigor, a chave só é validada depois da autorização
  const salvar = () => act("nova", async () => {
    const chave = tirarChave(chaveRef);
    // #138 o "Entendi" do aviso grátis vai ao servidor (sem ele, o servidor recusa)
    await comFaceId(() => api("POST", "/api/account/chaves", { provedor: prov, apelido: apelido.trim() || undefined, chave, tetoDia: numero(tetoDia), tetoMes: numero(tetoMes), ...(aviso ? { aceiteAvisoGratis: !!entendi[prov] } : {}) }));
    toast("Chave validada e guardada"); await load(); closeSheet();
  });
  // #625 sem a situação do envio a tela não mostra destino nem país: nada de salvar (conferindo = undefined; sem resposta = null)
  const conferindo = !demo && envio === undefined, semResposta = !demo && envio === null;
  const nomes = lista?.provedores ?? [];
  const cheia = !!lista && lista.chaves.length >= lista.max;
  // por que o botão está parado (dito ao lado dele, não só pela cor)
  const motivo = demo ? "Na demonstração não há servidor: crie sua conta para cadastrar uma chave."
    : lista && !lista.cofre ? "O cofre de chaves ainda não foi ligado neste servidor. Peça ao dono do app."
    : cheia ? `Você já tem ${lista?.max} chaves: apague uma para cadastrar outra.`
    : envio?.estado === "sem_aceite" ? "Antes de salvar, autorize o envio dos dados acima."
    : aviso && !entendi[prov] ? "Leia o aviso acima e toque em Entendi." : "";
  return <><SheetHead kicker="Chaves de API" title="Cadastrar uma chave" /><Erro />
    {envio && !envio.emVigor && <AvisoIaPropria s={envio} nome={C.NOME_PROVEDOR[prov]} />}
    {envio?.estado === "sem_aceite" && (recusou(envio.aviso) ? <Autorizar pedido="ia_propria" /> : <PedidoEnvio aviso={envio.aviso} solto onRecusar={closeSheet} />)}
    <form class="conta-form" onSubmit={(ev) => { ev.preventDefault(); if (envio && !motivo) salvar(); }} noValidate autocomplete="off">
      <label class="f" for="chv-prov">Provedor</label>
      <select id="chv-prov" class="input" value={prov} onChange={(ev) => setProv((ev.currentTarget as HTMLSelectElement).value as typeof prov)}>{(nomes.length ? nomes : DEMO.provedores).map((p) =>
        <option key={p.id} value={p.id}>{NOME_SELECT[p.id] ?? p.nome}</option>)}</select>
      {aviso && <div class="note warn" role="note"><Icon id="warn" /><span style="flex:1">{aviso}</span>
        {entendi[prov] ? <span class="badge ok"><Icon id="check" />entendido</span>
          : <Botao onClick={() => setEntendi({ ...entendi, [prov]: true })}>Entendi</Botao>}</div>}
      <label class="f" for="chv-apelido">Apelido (opcional)</label>
      <input id="chv-apelido" class="input" value={apelido} maxLength={40} autocomplete="off" onInput={(ev) => setApelido((ev.currentTarget as HTMLInputElement).value)} />
      <CampoChave id="chv-chave" rotulo="Chave de API" refEl={chaveRef} />
      <div class="conta-duas">
        <div><label class="f" for="chv-dia">Teto por dia (US$)</label>
          <input id="chv-dia" class="input num" inputMode="decimal" value={tetoDia} maxLength={6} onInput={(ev) => setTetoDia((ev.currentTarget as HTMLInputElement).value)} /></div>
        <div><label class="f" for="chv-mes">Teto por mês (US$)</label>
          <input id="chv-mes" class="input num" inputMode="decimal" value={tetoMes} maxLength={6} onInput={(ev) => setTetoMes((ev.currentTarget as HTMLInputElement).value)} /></div>
      </div>
      <p class="tiny sub">Ao salvar, o app confere a chave no provedor (lista os modelos dela) e pede o Face ID. Bateu o teto, para e avisa. Todas as chaves juntas gastam no máximo {usd(lista?.tetoConta ?? C.CHAVE_TETO_CONTA_CENT.mes / 100)} por mês.</p>
      {motivo && <p id="chv-motivo" class="note warn" role="status"><Icon id="warn" />{motivo}</p>}
      <Botao v="pri" grande cheio cls="chv-salvar" type={semResposta ? "button" : "submit"} disabled={!!busy || conferindo || (!semResposta && !!motivo)} aria-describedby={motivo ? "chv-motivo" : undefined}
        onClick={semResposta ? () => void reconferir() : undefined}>{busy === "nova" ? "Validando…" : conferindo ? "Conferindo…" : semResposta ? "Tentar de novo" : "Validar e salvar"}</Botao>
    </form></>;
}

const abrirNova = (inicial?: Provedor) => { poe({ erro: "" }); openSheet(() => <NovaChave inicial={inicial} />); };
const abrirChave = (id: string) => { poe({ erro: "" }); openSheet(() => <FolhaChave id={id} />); };

export function Chaves({ demo = false, inicial }: { demo?: boolean; inicial?: Provedor }) {
  const e = useEst();
  useEffect(() => {
    poe({ demo, erro: "", lista: demo ? DEMO : est.lista });
    if (!demo) load().catch(() => poe({ erro: "Não deu para carregar as chaves." }));
  }, [demo]);
  useEffect(() => { if (inicial) abrirNova(inicial); }, [inicial]);
  const { lista, erro } = e;
  const provedores = lista?.provedores ?? DEMO.provedores;
  const estado = (k: ChaveIa) => `${k.ativo ? (k.pausada ? "pausada" : "ativa") : "desativada"} · termina em ${k.mascara.slice(-4)}${k.gastoDia >= k.tetoDia || k.gastoMes >= k.tetoMes ? " · teto atingido" : ""}`;
  return <>
    {erro && !isSheetOpen() && <Erro />}
    {lista?.padraoServidor.openai && <div class="note"><Icon id="info" />O app tem uma chave de reserva do dono (OpenAI). Se você cadastrar a sua, a sua tem prioridade.</div>}
    <section class="sia-grupo" aria-labelledby="chv-suas"><p class="kicker" id="chv-suas">Chaves de API</p>
      {!lista ? <Cartao><p class="small sub" aria-busy="true">{erro ? "Lista indisponível agora." : "Carregando…"}</p></Cartao>
        : <Cartao vidro cls="linhas chv-lista">{provedores.flatMap((p) => {
          const nome = NOME_SELECT[p.id] ?? p.nome, minhas = lista.chaves.filter((k) => k.provedor === p.id);
          return minhas.length
            ? minhas.map((k) => <Linha key={k.id} icone="key" titulo={`${nome} · ${k.apelido}`} sub={estado(k)} onClick={() => abrirChave(k.id)} />)
            : [<Linha key={p.id} icone="key" titulo={nome} valor="não tem" onClick={() => abrirNova(p.id)} />];
        })}</Cartao>}
      <p class="tiny sub sia-nota">A chave fica cifrada no servidor e só o Chat do Ciclo usa, com o teto de gasto que você definir. Depois de salva, ninguém vê a chave inteira, nem você.</p>
    </section>
    <Botao v="pri" grande cheio onClick={() => abrirNova()}><Icon id="plus" />Cadastrar uma chave</Botao>
    <Cartao vidro cls="linhas"><Linha icone="info" titulo="Por que é seguro" href="#seguranca/chave" /></Cartao>
  </>;
}
