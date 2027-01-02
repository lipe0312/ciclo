// #425 Comida como conversa do dia (D-03 §1 a §3): o dia vira uma conversa de cartões de refeição, com o composer (texto e microfone
// discreto) e até 3 sugestões pelo contexto acima da pílula. O que está claro entra já, com Desfazer por 5 s; porção vaga vem como
// prévia com Registrar e Ajustar; "não lanchei" conta 0. Editar um cartão acontece dentro dele (um foco por vez: composer e
// sugestões saem). A regra do que fazer com cada mensagem é do core (`decidirConversa`, `sugestoesConversa`).
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { MEALS, MEAL_NM, decidirConversa, guessMeal, origemDoRegistro, sugestoesConversa } from "@ciclo/core";
import type { Meal } from "@ciclo/core";
import { MEAL_FIM } from "@ciclo/core/comida-medias";
import { combinacoesFrequentes, igualAOntem, maisFrequente, sugerirSalvar } from "@ciclo/core/comida-repetir";
import { ideiasDeProteina } from "@ciclo/core/comida-ideias";
import type { OpcaoDeRefeicao } from "@ciclo/core/comida-ideias";
import type { RegistroRefeicao } from "@ciclo/core/comida-repetir";
import { faltaHojeVariada } from "@ciclo/core/alimentos-variedade";
import { S, calc, commit, today } from "../../lib/store/index.ts";
import { apagarTemplateComDesfazer } from "../../lib/store/template-adiado.ts";
import { DIET, FOODBASE, NAOCOMI, addFood, adicionarBebida, deleteFood, editFood, semIdDoServidor, editarBebida, estimarTexto, kcalDe, foodDoDia, foodRows, foodTotals, hourNow, saveTemplate } from "../../lib/store/regras.ts";
import type { FoodRow } from "../../lib/store/regras.ts";
import { diaMedias, naoComi } from "./medias.ts";
import { SERVER, perfilDaConta, send } from "../../lib/api/index.ts";
import { Estado } from "../../lib/aviso/index.tsx";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import type { EstadoDica } from "../../lib/ui/dica.tsx";
import { BalaoEu, Composer, DiaConversa, LinhaIa, PainelConversa, RodapeConversa, agendar, focoDaConversa, useEditando } from "../../lib/conversa/index.tsx";
import { SheetHead, closeSheet, isSheetOpen, openSheet } from "../../lib/folha/index.tsx";
import { addDays, fmt, longDate } from "../../lib/util.ts";
import { abrirBebida, detalheBebida } from "./bebida.tsx";
import { sugerirBebida } from "./bebida-regras.ts";
import { escolhasDoFim } from "./dia-regras.ts";
import { aoPararRolagemAoFim, rolarAoFim } from "./rolagem.ts";
import { apagarFolhaSalvar, falasGuardadas, folhaSalvar, guardarFalas, guardarFolhaSalvar, guardarPendente, guardarTexto, marcarSemNome, soltarPendente, textoGuardado, jaRegistrado } from "./rascunho-comida.ts";
import { lerRascunho, migrarRascunho } from "../../lib/store/rascunhos.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { CartaoRefeicao, PESSOAIS, PORC, DE_QUEM, carregarPorcoes, frase, somaItens } from "./cartao-refeicao.tsx";
import type { Ajuste } from "./cartao-refeicao.tsx";
import { mostrarMacros } from "./macros.tsx";
import { abrirProprio } from "./base.tsx";
import "./comida.css";
import { Botao } from "../../lib/ui/botao.tsx";

const MEAL_NM_NAO: Record<Meal, string> = { cafe: "Não tomei café", almoco: "Não almocei", lanche: "Não lanchei", jantar: "Não jantei", ceia: "Sem ceia" };
const CONF: Record<string, string> = { alta: "alta", media: "média", baixa: "baixa" };
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
// #81 entrada vinda da IA conectada: "via Chat, 12:40 · ≈ estimativa" (editar no app vence sempre)
// #763 número que a pessoa informou (ou ajustou) aparece como dela, nunca "≈ estimativa"; o que o app completou é dito
const origem = (f: FoodRow, itens: readonly { origem: string; kcal: number; estimado?: string }[]): [EstadoDica, string] => {
  const de = origemDoRegistro(f, itens), onde = `${f.via === "mcp" ? "via Chat" : "no app"}${f.createdAt ? `, ${hhmm(f.createdAt)}` : ""}`;
  if (de !== "estimativa") return ["feito", `${onde} · ${DE_QUEM[de]}`];
  if (f.via !== "mcp" && f.source === "claude") return ["feito", `Chat conferiu${f.confidence ? ` · confiança ${CONF[f.confidence] ?? f.confidence}` : ""}`];
  return ["falta", `${onde} · ≈ estimativa`]; // #529 a mesma forma do "via Chat, 12:40 · ≈ estimativa" do preview
};
const metaBebida = (f: FoodRow) => {
  const detalhes = detalheBebida({ ml: f.ml ?? null, kcal: f.kcal, estimado: !!f.estimado });
  return ["Bebida alcoólica", detalhes || (f.estimado ? "estimativa" : "")].filter(Boolean).join(" · ");
};

/** #575 Os registros da comida (sem bebida e sem o que ainda está no prazo do Desfazer) no formato que o core lê. */
const regsDaComida = (): RegistroRefeicao[] => foodRows().filter((f) => !f.bebida && !ehPendente(f)).map((f) => ({ date: f.date, meal: f.meal, text: f.text, kcal: f.kcal, prot: f.prot }));

/** Folha para dar nome a uma refeição salva (marmita, café padrão). */
function abrirSalvar(text: string, meal: Meal | null, v?: { kcal?: number; prot?: number }) {
  const antes = folhaSalvar(); // #739 recarregou com a folha aberta: o nome volta
  const d = { name: antes?.text === text ? antes.name : "" };
  const guardar = () => (d.name ? guardarFolhaSalvar({ text, meal, name: d.name, v }) : apagarFolhaSalvar()); // abrir sem escrever não guarda
  const view = () => <>
    <SheetHead kicker="Registro rápido" title="Salvar como refeição" />
    {antes?.text === text && antes.name && <AvisoRascunho oQue="nome" onDescartar={closeSheet} />}
    <p class="small sub" style="margin:8px 0">“{text}”</p>
    <label class="f" for="tpl-name">Nome (ex.: Marmita, Café padrão)</label>
    <input id="tpl-name" class="input" maxLength={40} value={d.name} onInput={(e) => { d.name = e.currentTarget.value; guardar(); }} />
    <div class="row wrapx" style="margin-top:14px;gap:8px">
      <Botao v="pri" onClick={() => {
        const name = d.name.trim(); if (!name) return toast("Dê um nome");
        if (DIET.templates.length >= 20) return toast("Até 20 refeições salvas");
        saveTemplate(name, text, meal, v); commit(); closeSheet(); toast("Refeição salva");
      }}><Icon id="check" />Salvar</Botao>
      <Botao onClick={closeSheet}>Cancelar</Botao>
    </div>
  </>;
  openSheet(view, apagarFolhaSalvar);
}

/** Folha das refeições salvas (atalho do "+"): um toque registra; Gerenciar apaga (com Desfazer). */
function abrirSalvas(registrar: (t: (typeof DIET.templates)[number]) => void) {
  let gerenciar = false;
  const view = () => <>
    <SheetHead kicker="Registro rápido" title="Refeições salvas" />
    {DIET.templates.length === 0 ? <p class="small sub" style="margin-top:8px">Escreva uma refeição que você repete e toque em “Salvar como refeição” no cartão: depois é um toque só.</p>
      : <>
        <div class="row between" style="margin-top:8px"><p class="small sub">{gerenciar ? "Toque numa refeição para apagar." : "Toque numa refeição para registrar."}</p>
          <Botao v="texto" aria-pressed={gerenciar} onClick={() => { gerenciar = !gerenciar; openSheet(view); }}>{gerenciar ? "Concluir" : "Gerenciar"}</Botao></div>
        <div class="chips" style="margin-top:8px">{DIET.templates.map((t) => gerenciar
          ? <button type="button" key={t.id} class="chip tpl-chip manage" aria-label={`Apagar a refeição salva ${t.name}`} onClick={() => { const volta = apagarTemplateComDesfazer(t.id); commit(); toast("Refeição apagada", volta ? { acao: { rotulo: "Desfazer", fn: () => { volta(); commit(); } } } : undefined); openSheet(view); }}><Icon id="x" />{t.name}</button>
          : <button type="button" key={t.id} class="chip" aria-label={`Registrar ${t.name}: ${t.text}`} onClick={() => { closeSheet(); registrar(t); }}>{t.name}{t.kcal ? <span class="sub num"> {fmt(t.kcal)}</span> : null}</button>)}</div>
      </>}
  </>;
  openSheet(view);
}

/**
 * Registro com Desfazer de 5 s SEM corrida com o servidor: durante o prazo o cartão é uma linha só local (id "pend-…"); nada sai pela rede.
 * Desfazer tira a linha e pronto (não há POST nem DELETE). Vencido o prazo, vira o registro de verdade (addFood). Se a aba fecha, a fila
 * global manda um POST keepalive. A conta é a de quando a pessoa registrou: trocar de conta no meio não manda o registro para a outra.
 */
const PEND_PREFIXO = "pend-";
const ehPendente = (f: FoodRow) => f.id.startsWith(PEND_PREFIXO);
function registrarComDesfazer(a: { texto: string; meal: Meal | null; dia: string; over?: { kcal: number | null; prot: number | null }; aviso: string; aposEntrar: (row: FoodRow) => void; aposDesfazer?: () => void }) {
  const meal = a.meal ?? guessMeal(a.texto, hourNow()), e = estimarTexto(a.texto);
  const kcal = a.over ? a.over.kcal : kcalDe(e), prot = a.over ? a.over.prot : e.prot || null;
  const id = `${PEND_PREFIXO}${Math.random().toString(36).slice(2)}`, conta = perfilDaConta.atual();
  const row: FoodRow = { id, date: a.dia, text: a.texto, kcal, prot, meal, source: "local", confidence: null, carb: a.over ? null : e.carb, gord: a.over ? null : e.gord };
  S.food.push(row); a.aposEntrar(row);
  const corpo = { date: a.dia, text: a.texto, meal, ...(a.over ? { kcal: a.over.kcal, protein: a.over.prot } : {}) };
  agendar({
    id, conta, texto: a.aviso, saida: SERVER ? { url: "/api/food", corpo } : undefined,
    desfazer: () => { soltarPendente(id); S.food = foodRows().filter((f) => f !== row); commit(); a.aposDesfazer?.(); },
    efetivar: async () => {
      // #739 o rascunho só sai quando o envio chegou ou entrou na fila: fechado no meio (ou recusado), volta como prévia
      const solta = () => soltarPendente(id);
      S.food = foodRows().filter((f) => f !== row);
      if (perfilDaConta.atual() === conta) addFood(a.texto, meal, a.over, a.dia, solta);
      else void send("POST", "/api/food", corpo, conta).then(solta, () => {}); // a tela já é de outra conta: o registro vai para a conta que o pediu
      commit();
    },
  });
  guardarPendente(id, { dia: a.dia, texto: a.texto, meal, kcal, prot }); // #739 o app pode morrer antes dos 5 s
}

/** Dos registros do dia, o que sobra para a meta: "Faltam X g de proteína" e até 2 sugestões dos alimentos que a pessoa já come (core: faltaHoje). */
export function faltaDoDia(dia: string) {
  const d = calc().diet, t = foodTotals(dia);
  // #80 variedade: a fila de fontes gira pelo dia e o que já foi comido hoje vai para o fim
  const comidos = [...new Set(foodRows().filter((x) => x.date === dia).flatMap((x) => estimarTexto(x.text).partes.flatMap((p) => (p.key ? [p.key] : []))))];
  return { d, t, f: faltaHojeVariada({ kcal: d.kcal, protein: d.protein }, t, FOODBASE.itens, { dia, comidos }) };
}

/**
 * #115 Refeições completadas pela média (≈, entram nas médias). #545 O resto virou dica ao tocar: os "Não comi" moram na fileira única de
 * sugestões (`FileiraSugestoes`), sem os textos "ainda sem média" e "Não comeu? Conta 0…" em linhas próprias.
 */
function Faltando({ dia }: { dia: string }) {
  const m = diaMedias(dia);
  if (!m.estimadas.length) return null;
  return <div class="cm-sis">
    <p class="small num"><b>≈ Entra{m.estimadas.length > 1 ? "m" : ""} nas médias pela média da refeição:</b>{" "}
      {m.estimadas.map((e) => `${MEAL_NM[e.meal]} ~${fmt(e.kcal)} kcal e ${fmt(e.prot)} g`).join("; ")}.{" "}
      <span class="sub">Esqueceu? Escreva aqui. Não comeu? Toque em “Não …” abaixo.</span></p>
  </div>;
}

type ItemFileira = { chave: string; texto: string; /** frase inteira: leitor de tela e title (o texto curto cabe em 390 px) */ rotulo?: string; on?: boolean; fn: () => void };
/** #545 Uma fileira só acima do composer (decisao-comida §3): as sugestões e os "Não comi" juntos, no máximo 3, sem rolagem lateral nem 2ª linha
 *  (o chip mais longo encolhe com reticências; o texto inteiro fica no rótulo). O 1º é o destaque suave; "Não comi" marcado fica pressionado (desfaz ao tocar). */
function FileiraSugestoes({ itens }: { itens: readonly ItemFileira[] }) {
  if (!itens.length) return null;
  return <div class="cv-sug cm-fileira" role="group" aria-label="Sugestões">
    {itens.slice(0, 3).map((x, i) => <button key={x.chave} type="button" title={x.rotulo ?? x.texto} aria-label={x.rotulo} aria-pressed={x.on === undefined ? undefined : x.on}
      class={`cv-chip${i === 0 ? " destaque" : ""}${x.on ? " marcado" : ""}`} onClick={x.fn}>{x.on && <Lucide nome="check" tam={14} />}<span>{x.texto}</span></button>)}
  </div>;
}

// ---------- a conversa ----------
type Fala = { k: "eu"; id: string; texto: string } | { k: "txt"; id: string; texto: string; /** #763 o envio não reconhecido: dá para corrigir a palavra ou cadastrar */ semNome?: string; titulo?: string; lista?: [string, string][]; acoes?: { rotulo: string; fn: () => void; /** botão de ação inteiro (sem rótulo solto de texto) */ destaque?: boolean }[]; /** ações já consumidas (desativadas até o registro ser desfeito) */ usadas?: string[] } | { k: "previa"; id: string; texto: string; /** #739 recuperada de um envio sem resposta: quando foi feito */ desde?: number; /** o total já registrado (repetição, ideia): a prévia o mantém, mesmo que o estimador não reconheça o prato */ kcal?: number; prot?: number; /** refeição da sugestão (senão, a do texto) */ meal?: Meal; /** repetição de refeição: o botão diz "Adicionar" */ adicionar?: boolean; /** #572 produto do código de barras: os valores são do rótulo (sem itens estimados nem "não reconheci") */ produto?: boolean };
/** ajustes de porção salvos por registro (o cartão mostra o salvo, não o texto original) */
const SALVOS = new WeakMap<FoodRow, Record<string, Ajuste>>();
// #739 o id provisório vira o definitivo quando o servidor responde: o cartão (e o editor aberto) não remonta e o rascunho vai junto
const ULTIMO_ID = new WeakMap<FoodRow, string>(), PRIMEIRO_ID = new Map<string, string>();
export function chaveDaLinha(f: FoodRow): string {
  const antes = ULTIMO_ID.get(f);
  if (antes && antes !== f.id) {
    PRIMEIRO_ID.set(f.id, PRIMEIRO_ID.get(antes) ?? antes);
    for (const p of ["comida:ed:", "comida:beb:"]) migrarRascunho(p + antes, p + f.id);
  }
  ULTIMO_ID.set(f, f.id);
  return PRIMEIRO_ID.get(f.id) ?? f.id;
}
let seq = 0;
const novoId = () => `m${Date.now().toString(36)}-${++seq}`; // #739 a prévia guardada volta com o id: não pode repetir depois de recarregar

export function Conversa({ dia }: { dia: string }) {
  const [, redesenha] = useState(0);
  const [foco, setFoco] = useState(0);
  // #529 as falas são do dia em que foram feitas: ao trocar de dia a lista nova já nasce vazia (nada do dia anterior volta a montar como "nova")
  const [fs, setFs] = useState<{ dia: string; l: Fala[] }>(() => ({ dia, l: retomar(dia) }));
  const diaAgora = useRef(dia); diaAgora.current = dia;
  // prévia recuperada de um envio que afinal chegou (a lista carregou depois) não se oferece de novo
  const falas = (fs.dia === dia ? fs.l : []).filter((f) => !(f.k === "previa" && f.desde && jaRegistrado(dia, f.texto, f.desde)));
  const setFalas = (f: (l: Fala[]) => Fala[]) => setFs((o) => {
    if (dia !== diaAgora.current) return o;
    const l = f(o.dia === dia ? o.l : []); guardarFalas(dia, l);
    return { dia, l };
  });
  // #739 o que não foi enviado volta do rascunho (conta dona, 48 h), com o aviso e o descarte
  function retomar(d: string): Fala[] {
    return falasGuardadas(d).map((f) => (f.k === "nr" ? falaSemNome(f.id, f.texto as string, f.nao as string) : (f as unknown as Fala)));
  }
  function retomarTexto(d: string) {
    const t = (S.ui.foodDraft ?? "").trim() ? "" : textoGuardado(d);
    if (t) S.ui.foodDraft = t;
    return !!t;
  }
  const [recuperado, setRecuperado] = useState(() => ({ texto: retomarTexto(dia), ids: fs.l.map((f) => f.id) }));
  useLayoutEffect(() => {
    if (fs.dia === dia) return;
    const l = retomar(dia), texto = retomarTexto(dia);
    setFs({ dia, l }); setRecuperado({ texto, ids: l.map((f) => f.id) }); if (texto) setTem(true);
  }, [dia]);
  const [tem, setTem] = useState(() => !!(S.ui.foodDraft ?? "").trim() || !!textoGuardado(dia)); // #739 conta o texto que vai voltar
  const [dispensados, setDispensados] = useState<string[]>([]); // #575 "Salvar como refeição?" dispensado (só nesta abertura da tela)
  const novo = useRef<FoodRow | null>(null);
  const fim = useRef<HTMLDivElement>(null), rola = useRef<HTMLDivElement>(null);
  const editando = useEditando();
  useEffect(() => { void carregarPorcoes(() => redesenha((x) => x + 1)); }, []);
  // #529 abre no fim da conversa (também ao trocar de dia), como todo chat: rola assim que o conteúdo existe e a cada vez que ele cresce (os dados do dia
  // chegam, a reserva do composer é medida), até a pessoa tocar, rolar ou digitar. Nenhum prazo fixo.
  useEffect(() => {
    let mexeu = false;
    const raiz = rola.current;
    const ir = () => { if (!mexeu) rolarAoFim(raiz); };
    const eventos = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const parar = () => { mexeu = true; ro?.disconnect(); eventos.forEach((e) => removeEventListener(e, parar)); fora(); };
    const fora = aoPararRolagemAoFim(parar); // #545 o app rolando de propósito (coluna da refeição, faixa do resumo) também encerra o "ir ao fim"
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(ir) : null;
    eventos.forEach((e) => addEventListener(e, parar, { passive: true }));
    if (raiz && ro) { ro.observe(raiz); Array.from(raiz.children ?? []).forEach((c) => ro.observe(c)); }
    ir();
    return parar;
  }, [dia]);
  const draft = S.ui.foodDraft ?? "";
  const rows = foodDoDia(dia);
  const descer = () => setTimeout(() => fim.current?.scrollIntoView?.({ block: "end", behavior: "smooth" }), 50);
  const falar = (f: Omit<Extract<Fala, { k: "txt" }>, "k" | "id">) => setFalas((l) => [...l, { k: "txt", id: novoId(), ...f }]);
  const dizer = (texto: string) => setFalas((l) => [...l, { k: "eu", id: novoId(), texto }]);
  const quitar = (id: string) => setFalas((l) => l.filter((x) => x.id !== id));
  const porTexto = (v: string) => { S.ui.foodDraft = v; guardarTexto(v, dia); };
  const limpar = () => { porTexto(""); setTem(false); commit(); };

  /** Entrou: o cartão aparece e vale; "Desfazer" por 5 s (fila global, lib/conversa) tira de volta antes de qualquer envio. */
  const entrou = (texto: string, meal: Meal | null, over?: { kcal: number | null; prot: number | null }, aviso = "Registrado · o Chat confere", aposDesfazer?: () => void) =>
    registrarComDesfazer({ texto, meal, dia, over, aviso, aposDesfazer, aposEntrar: (row) => {
      novo.current = row; redesenha((x) => x + 1); setTimeout(() => { novo.current = null; redesenha((x) => x + 1); }, 1200); commit(); descer();
    } });
  const registrar = (texto: string, meal: Meal | null, over?: { kcal: number | null; prot: number | null }, aposDesfazer?: () => void) => entrou(texto, meal, over, undefined, aposDesfazer);
  const marcarUsada = (id: string, rotulo: string, usada: boolean) => setFalas((l) => l.map((x) => x.id === id && x.k === "txt" ? { ...x, usadas: usada ? [...(x.usadas ?? []), rotulo] : (x.usadas ?? []).filter((r) => r !== rotulo) } : x));
  function falaSemNome(idFala: string, texto: string, nao: string): Fala {
    marcarSemNome(idFala, texto, nao);
    return { k: "txt", id: idFala, semNome: texto, texto: `Não reconheci: ${nao}. Registrar assim mesmo?`, acoes: [
      // consome no 1º toque (não registra a mesma mensagem várias vezes); volta a valer se o registro for desfeito
      { rotulo: "Registrar assim mesmo", fn: () => { marcarUsada(idFala, "Registrar assim mesmo", true); registrar(texto, null, undefined, () => marcarUsada(idFala, "Registrar assim mesmo", false)); } },
      { rotulo: "Editar o texto", fn: () => { porTexto(texto); setTem(true); commit(); setFoco((n) => n + 1); } },
    ] };
  }
  const igualAoTipico = () => {
    const typical = (S.profile.diet.typical || "").trim();
    if (!typical) return toast("Conte seu dia típico no Perfil para usar este atalho");
    entrou(typical, null, undefined, "Dia normal registrado");
  };
  const naoComiMsg = (meal: Meal, citado?: "hoje" | "ontem") => {
    const alvo = citado === "ontem" ? addDays(today, -1) : citado === "hoje" ? today : dia; // grava no dia que a frase cita
    naoComi(alvo, meal, true);
    falar({ texto: `Marquei: ${MEAL_NM_NAO[meal].toLowerCase()}${alvo === today ? "" : ` (${alvo === addDays(today, -1) ? "ontem" : longDate(alvo)})`}. Conta 0 de verdade.`, acoes: [{ rotulo: "Desfazer", fn: () => naoComi(alvo, meal, false) }] });
    descer();
  };
  const registrarBebida = (texto?: string) => abrirBebida({ dia, texto, chave: `comida:beb:${dia}`, onComum: texto ? () => { limpar(); registrar(texto, null); } : undefined, onSave: (text, medida) => {
    if (!medida) return;
    adicionarBebida(dia, text, medida);
    if (texto && (S.ui.foodDraft ?? "").trim() === texto) limpar();
    commit(); toast("Bebida registrada"); descer();
  } });

  const enviar = async () => {
    const texto = (S.ui.foodDraft ?? "").trim();
    if (!texto) return toast("Fale ou escreva o que comeu");
    if (sugerirBebida(texto)) return registrarBebida(texto);
    await carregarPorcoes(() => redesenha((x) => x + 1)).catch(() => {});
    const est = PORC ? PORC.estimarItens(texto, FOODBASE.itens, PESSOAIS) : null;
    const antigo = est ? null : estimarTexto(texto);
    const dec = decidirConversa({ texto, itens: est ? est.itens : antigo?.kcal ? [{ conf: 0.9, conferir: false }] : [], naoReconhecidos: est?.naoReconhecidos ?? [], pedeConfirmacao: !!est?.sugestoes.length || !!(est ?? antigo)?.avisos.length, aprovacao: DIET.loaded ? DIET.aprovacao : "so_duvidas" });
    limpar();
    if (dec.acao === "nao_comi" && dec.meal) { dizer(texto); return naoComiMsg(dec.meal, dec.dia); }
    if (dec.acao === "nao_reconheci") {
      dizer(texto);
      // #763 havia número, mas ele não vale (gasto, meta, faixa…): diz o porquê e não oferece gravar assim mesmo
      const avisos = (est ?? antigo)?.avisos ?? [];
      if (avisos.length) { falar({ titulo: "Não somei esse número", texto: avisos.map(frase).join(" "), acoes: [{ rotulo: "Editar o texto", fn: () => { porTexto(texto); setTem(true); commit(); setFoco((n) => n + 1); } }] }); return descer(); }
      const nao = est?.naoReconhecidos.length ? est.naoReconhecidos.join(", ") : texto;
      const idFala = novoId();
      setFalas((l) => [...l, falaSemNome(idFala, texto, nao)]);
      return descer();
    }
    if (dec.acao === "previa") { dizer(texto); setFalas((l) => [...l, { k: "previa", id: novoId(), texto }]); return descer(); }
    registrar(texto, null, est?.itens.length ? somaItens(est.itens) : undefined);
  };

  /** #572 Código de barras: a folha do leitor (baixa só no toque) devolve o produto com a porção; ele entra como prévia (Adicionar), nunca direto. */
  const lerCodigo = () => void import("./leitor-codigo.tsx").then((m) => m.abrirLeitor((p) => {
    setFalas((l) => [...l, { k: "previa", id: novoId(), texto: p.texto, kcal: p.kcal, prot: p.prot, adicionar: true, produto: true }]); descer();
  })).catch(() => toast("Não deu para abrir o leitor. Confira a conexão e tente de novo."));

  /** #577 "Ideias com o que você costuma comer": combinações das refeições salvas e das que se repetem que cobrem a proteína que falta (core, sem IA). Escolher abre a prévia. */
  const ideias = () => {
    const { f } = faltaDoDia(dia);
    const opcoes: OpcaoDeRefeicao[] = [
      ...DIET.templates.map((t): OpcaoDeRefeicao => { const e = t.kcal == null || t.prot == null ? estimarTexto(t.text) : null; return { origem: "salva", nome: t.name, texto: t.text, kcal: t.kcal ?? e?.kcal ?? 0, prot: t.prot ?? e?.prot ?? 0, vezes: 0 }; }),
      ...combinacoesFrequentes(regsDaComida(), today, { minimo: 2 }).map((c): OpcaoDeRefeicao => ({ origem: "frequente", nome: c.texto, texto: c.texto, kcal: c.kcal, prot: c.prot, vezes: c.vezes })),
    ];
    const lista = ideiasDeProteina({ faltaProt: f.prot, faltaKcal: f.kcal || null, opcoes });
    dizer("Ideias com o que você costuma comer");
    falar(lista.length
      ? { titulo: `Para os ${fmt(f.prot)} g que faltam`, texto: "Do que você já come. Escolha uma, ajuste na prévia e adicione. Não é plano alimentar.", lista: lista.map((i) => [i.nome, `~${fmt(i.kcal)} kcal · ${fmt(i.prot)} g`]),
        acoes: lista.map((i) => ({ rotulo: `Usar: ${i.nome}`, destaque: true, fn: () => { setFalas((l) => [...l, { k: "previa", id: novoId(), texto: i.texto, kcal: i.kcal, prot: i.prot, adicionar: true }]); descer(); } })) }
      : { texto: `Não achei, entre as refeições que você salvou ou repete, uma combinação que cubra ${fmt(f.prot)} g. Salve as que você repete e elas passam a aparecer aqui.` });
    descer();
  };
  const escolher = (s: ReturnType<typeof sugestoesConversa>[number]) => {
    if (s.acao === "salva") {
      const t = DIET.templates.find((x) => x.id === s.salvaId);
      if (t) entrou(t.text, t.meal ?? guessMeal(t.text, hourNow()), { kcal: t.kcal, prot: t.prot }, `${t.name} registrada`);
    } else if (s.acao === "falta") {
      dizer(s.texto);
      const { f } = faltaDoDia(dia);
      falar(f.sugestoes.length
        ? { titulo: `Faltam ${fmt(f.prot)} g de proteína${f.kcal ? ` e ~${fmt(f.kcal)} kcal` : ""}.`, texto: "Pelo que você já come:", lista: f.sugestoes.map((x) => [x.texto, `~${fmt(x.kcal)} kcal`]), acoes: [{ rotulo: "Ideias com o que você costuma comer", fn: ideias, destaque: true }] }
        : { texto: "Proteína batida. O resto é livre." });
      descer();
    } else if (s.acao === "nao_comi" && s.meal) { dizer(s.rotulo ?? s.texto); naoComiMsg(s.meal); }
    else if (s.acao === "repetir" && s.envia) { setFalas((l) => [...l, { k: "previa", id: novoId(), texto: s.envia!, ...(s.meal ? { meal: s.meal } : {}), ...(s.kcal != null ? { kcal: s.kcal } : {}), ...(s.prot != null ? { prot: s.prot } : {}), adicionar: true }]); descer(); } // #575 abre a prévia editável: nunca grava direto
    else if (s.acao === "texto" && s.envia) { porTexto(s.envia); setTem(true); commit(); setFoco((n) => n + 1); }
    else if (s.acao === "esqueci" && s.meal) { porTexto(`${MEAL_NM[s.meal].toLowerCase()}: `); setTem(true); commit(); setFoco((n) => n + 1); }
    else if (s.acao === "tipico") igualAoTipico();
  };

  const hora = hourNow();
  const comeu = new Set(rows.filter((r) => r.meal).map((r) => r.meal));
  const marcado = new Set(NAOCOMI.list.filter((n) => n.date === dia).map((n) => n.meal));
  const semRegistro = MEALS.filter((m) => !comeu.has(m) && !marcado.has(m) && (dia < today || hora >= MEAL_FIM[m]));
  const hojeRows = dia === today ? [] : foodDoDia(today).filter((r) => r.meal && !r.bebida && !comeu.has(r.meal));
  // #575 hoje: repetir o que foi comido ontem ou o que se come sempre (a refeição da hora, se hoje ainda não a tem)
  const regs = regsDaComida(), refHora = guessMeal("", hora);
  const repetir = dia === today && !comeu.has(refHora) ? { ont: igualAOntem(regs, today, refHora), freq: maisFrequente(regs, today, refHora) } : null;
  const sug = sugestoesConversa({
    ontem: dia !== today, refeicaoDaHora: guessMeal("", hora), salvas: DIET.templates.map((t) => ({ id: t.id, nome: t.name, meal: t.meal })),
    faltaProt: dia === today ? Math.max(0, calc().diet.protein - foodTotals(dia).prot) : 0, semRegistro, tipico: !!(S.profile.diet.typical || "").trim(),
    ...(hojeRows[0]?.meal ? { hoje: { meal: hojeRows[0].meal, texto: hojeRows[0].text } } : {}),
    ...(repetir?.ont ? { repetirOntem: { meal: repetir.ont.meal, texto: repetir.ont.texto, kcal: repetir.ont.kcal, prot: repetir.ont.prot } } : {}),
    ...(repetir?.freq ? { frequente: { meal: repetir.freq.meal, texto: repetir.freq.texto, vezes: repetir.freq.vezes, kcal: repetir.freq.kcal, prot: repetir.freq.prot } } : {}),
  });
  // #575 "Salvar como refeição?": depois da 3ª repetição igual da última refeição registrada hoje (uma linha discreta, dispensável)
  const ultima = dia === today ? [...rows].reverse().find((r) => r.meal && !r.bebida && !ehPendente(r)) : undefined;
  const pedeSalvar = ultima?.meal ? sugerirSalvar(regs, today, ultima.meal, DIET.templates.map((t) => t.text)) : null;
  const chaveSalvar = ultima?.meal && pedeSalvar ? `${today}|${ultima.meal}|${pedeSalvar.texto}` : "";

  const editarBebidaDe = (f: FoodRow) => abrirBebida({ dia: f.date, editando: f, chave: `comida:beb:${f.id}`, onSave: (text, medida) => { editarBebida(f, text, medida); commit(); toast("Bebida atualizada"); },
    onApagar: () => { deleteFood(f.id); commit(); toast("Registro apagado"); } });
  // #739 a folha que estava aberta quando a página recarregou volta (fechar apaga o rascunho, então não reabre sozinha)
  useEffect(() => {
    const t = setTimeout(() => { // no passo seguinte: a casca fecha folhas ao trocar de tela
      if (isSheetOpen()) return;
      const salvar = folhaSalvar(), bebida = rows.find((f) => f.bebida && lerRascunho(`comida:beb:${f.id}`) !== undefined);
      if (salvar) abrirSalvar(salvar.text, salvar.meal, salvar.v);
      else if (lerRascunho(`comida:beb:${dia}`) !== undefined) registrarBebida();
      else if (bebida) editarBebidaDe(bebida);
    });
    return () => clearTimeout(t);
  }, [dia, rows.length]);
  /** #763 Para o que ficou sem reconhecer: "você quis dizer?" (só troca se a pessoa tocar, e ainda vira prévia) e cadastrar. */
  const resolver = (idFala: string, texto: string) => {
    const e = PORC?.estimarItens(texto, FOODBASE.itens, PESSOAIS);
    if (!e?.naoReconhecidos.length) return null;
    const s = e.sugestoes[0], nome = e.paraCadastrar[0];
    // a fala vira prévia com outro id (o cartão nasce de novo com o texto novo); o balão da pessoa acompanha a troca
    const refazer = (t: string) => { setFalas((l) => l.map((x): Fala => (x.id === idFala ? { k: "previa", id: novoId(), texto: t } : x.k === "eu" && x.texto === texto ? { ...x, texto: t } : x))); descer(); };
    return <div class="cm-resolver">
      {s && <Botao onClick={() => refazer(s.texto)}>Você quis dizer “{s.para}”?</Botao>}
      {nome && <Botao onClick={() => abrirProprio({ nome, aoSalvar: () => refazer(texto) })}>Cadastrar alimento</Botao>}
    </div>;
  };
  const cartaoRegistrado = (f: FoodRow) => {
    const itens = PORC && !f.bebida ? PORC.estimarItens(f.text, FOODBASE.itens, PESSOAIS).itens : [];
    return <CartaoRefeicao modo="registrado" id={f.id} dia={f.date} texto={f.text} meal={f.meal} hora={f.createdAt ? hhmm(f.createdAt) : undefined}
      itens={itens} total={{ kcal: f.kcal ?? 0, prot: f.prot ?? 0 }} origem={origem(f, itens)} novo={novo.current === f} travado={ehPendente(f)} ajSalvo={SALVOS.get(f)} onAjustes={(a) => SALVOS.set(f, a)}
      bebida={f.bebida ? metaBebida(f) : undefined} macros={!f.bebida && mostrarMacros() ? { carb: f.carb ?? null, gord: f.gord ?? null } : undefined}
      onEditarBebida={f.bebida ? () => editarBebidaDe(f) : undefined}
      onSalvar={async (r) => { const ok = await editFood(f.id, { text: r.text, meal: r.meal, kcal: r.kcal, prot: r.prot }); commit(); if (ok) toast("Registro atualizado"); else if (semIdDoServidor(f)) toast("Ainda não enviado. Sua edição fica aqui: salve de novo depois."); return ok; }}
      onApagar={() => { deleteFood(f.id); commit(); toast("Registro apagado"); }}
      onSalvarRefeicao={abrirSalvar} />;
  };
  const baseDe = (t: string) => { const e = PORC ? PORC.estimarItens(t, FOODBASE.itens, PESSOAIS) : null; return e?.itens.length ? somaItens(e.itens) : { kcal: estimarTexto(t).kcal || null, prot: estimarTexto(t).prot || null }; };
  const cartaoPrevia = (fa: Extract<Fala, { k: "previa" }>) => {
    const est = PORC && !fa.produto ? PORC.estimarItens(fa.texto, FOODBASE.itens, PESSOAIS) : null, itens = est?.itens ?? [];
    return <CartaoRefeicao modo="previa" id={fa.id} texto={fa.texto} meal={fa.meal ?? guessMeal(fa.texto, hourNow())} rotuloRegistrar={fa.adicionar ? "Adicionar" : undefined} totalFixo={fa.kcal != null && fa.prot != null ? { kcal: fa.kcal, prot: fa.prot } : undefined} itens={itens} total={somaItens(itens)} avisos={est?.avisos} fora={est?.naoReconhecidos} foraAcoes={fa.produto ? undefined : resolver(fa.id, fa.texto)}
      onSalvar={(r) => {
        quitar(fa.id);
        const texto = r.text.trim(), mudou = texto !== fa.texto.trim();
        // #763 texto novo com número de fora (ou que não dá para gravar direto): mostra a conta de novo antes
        if (mudou && r.kcal === undefined && r.prot === undefined && (PORC?.estimarItens(texto, FOODBASE.itens, PESSOAIS) ?? estimarTexto(texto)).avisos.length) {
          setFalas((l) => [...l, { k: "previa", id: novoId(), texto }]); return descer();
        }
        // o que a pessoa não informou vem do texto que vai ser registrado (nunca da soma dos itens do texto antigo)
        const b = mudou && (r.kcal !== undefined || r.prot !== undefined) ? baseDe(texto) : null;
        registrar(texto, r.meal, r.kcal !== undefined || r.prot !== undefined ? { kcal: r.kcal ?? b?.kcal ?? null, prot: r.prot ?? b?.prot ?? null } : undefined);
      }}
      onApagar={() => { setFalas((l) => l.filter((x) => x.id !== fa.id && !(x.k === "eu" && x.texto === fa.texto))); }}
      onSalvarRefeicao={abrirSalvar} />;
  };

  const vazio = rows.length === 0 && falas.length === 0;
  // #529 as sugestões ficam no fim da conversa (com o espaço delas reservado), nunca soltas por cima do resumo; só o composer é fixo
  const modo = focoDaConversa({ editando, temTexto: tem });
  const opcoes = MEALS.filter((x) => !comeu.has(x) && (marcado.has(x) || dia < today || hora >= MEAL_FIM[x]));
  const { sugs, chips } = escolhasDoFim<Meal, (typeof sug)[number] & { meal?: Meal }>({ sug, opcoes, marcado });
  const marcarNao = (x: Meal) => {
    const on = !marcado.has(x);
    naoComi(dia, x, on);
    if (on) toast(`Marquei: ${MEAL_NM_NAO[x].toLowerCase()}. Conta 0 de verdade e não é completado pela média.`, { tom: "info" });
  };
  const fileira: ItemFileira[] = [
    ...sugs.map((s): ItemFileira => ({ chave: `s-${s.acao}-${s.texto}`, texto: s.texto, rotulo: s.rotulo, fn: () => escolher(s) })),
    ...chips.map((x): ItemFileira => ({ chave: `n-${x}`, texto: x === "cafe" ? "Não tomei" : MEAL_NM_NAO[x], rotulo: x === "cafe" ? MEAL_NM_NAO[x] : undefined, on: marcado.has(x), fn: () => marcarNao(x) })),
  ];
  // com texto no composer as sugestões saem da frente, mas o "Não comi" já marcado fica para desfazer (#545); com um cartão em edição, nada fica (um foco por vez)
  const noFim = modo.sugestoes ? fileira : modo.composer ? fileira.filter((x) => x.on) : [];
  const composer = <Composer valor={draft} foco={foco} rotuloCampo={dia === today ? "O que você comeu?" : `O que você comeu em ${longDate(dia)}?`} placeholder="O que você comeu?" maxLength={2000}
        rotuloAtalhos="Mais: código de barras, refeições salvas, bebida, dia típico"
        atalhos={[
          { id: "codigo", rotulo: "Ler código de barras", icone: "scan-barcode", onEscolher: lerCodigo },
          { id: "salvas", rotulo: "Refeições salvas", icone: "food", onEscolher: () => abrirSalvas((t) => entrou(t.text, t.meal ?? guessMeal(t.text, hourNow()), { kcal: t.kcal, prot: t.prot }, `${t.name} registrada`)) },
          { id: "bebida", rotulo: "Registrar bebida", icone: "plus", onEscolher: () => registrarBebida() },
          { id: "tipico", rotulo: "Igual ao típico", icone: "cal", onEscolher: igualAoTipico },
          { id: "foto", rotulo: "Foto do prato (em breve)", icone: "cam", onEscolher: () => toast("Foto do prato: em breve") },
        ]}
        onValor={(v) => { porTexto(v); setTem(v.trim().length > 0); }} onBlur={() => commit()} onEnviar={() => void enviar()} />;
  // #507 as bolhas e o painel são as peças de lib/conversa (as mesmas do Chat): o CSS da bolha existe uma vez só
  return <PainelConversa cls="cm-conv" refRola={rola} rodape={<RodapeConversa editando={editando} temTexto={tem}>{composer}</RodapeConversa>}>
      <ol key={dia} class="cm-thread" aria-label="Conversa da comida" aria-live="polite">
        <li><DiaConversa>{dia === today ? "Hoje" : longDate(dia)}</DiaConversa></li>
        {vazio && <li class="cm-vazio"><Dica estado="info" texto>Nada registrado {dia === today ? "hoje" : "neste dia"}. Escreva ou fale o que comeu, como falaria: “três ovos, dois pães e um whey”.</Dica></li>}
        {rows.map((f) => <li key={chaveDaLinha(f)}>
          <BalaoEu hora={f.createdAt ? hhmm(f.createdAt) : null}>{f.text}</BalaoEu>
          <LinhaIa cls="cm-resp" cartoes={cartaoRegistrado(f)} />
        </li>)}
        {falas.map((fa) => fa.k === "eu"
          ? <li key={fa.id} class="cm-nova"><BalaoEu>{fa.texto}</BalaoEu></li>
          : <li key={fa.id} class="cm-nova">
            {fa.k === "previa" ? <LinhaIa cartoes={cartaoPrevia(fa)} /> : <LinhaIa>
              {fa.titulo && <p class="cv-tit">{fa.titulo}</p>}<p>{fa.texto}</p>
              {fa.lista && <ul class="cm-lista">{fa.lista.map(([a, b]) => <li key={a}><span>{a}</span><span class="num sub">{b}</span></li>)}</ul>}
              {fa.semNome && !fa.usadas?.length && resolver(fa.id, fa.semNome)}
              {fa.acoes?.map((a) => <Botao v={a.destaque ? undefined : "texto"} cheio={a.destaque} key={a.rotulo} disabled={fa.usadas?.includes(a.rotulo)} onClick={a.fn}>{a.rotulo}</Botao>)}
            </LinhaIa>}</li>)}
        {pedeSalvar && ultima?.meal && !dispensados.includes(chaveSalvar) && <li class="cm-salvar">
          <p class="small sub">Você repetiu {MEAL_NM[ultima.meal].toLowerCase()} igual {pedeSalvar.vezes} vezes.</p>
          <div class="cm-salvar-a"><Botao v="texto" onClick={() => abrirSalvar(pedeSalvar.texto, ultima.meal, { kcal: pedeSalvar.kcal, prot: pedeSalvar.prot })}>Salvar como refeição?</Botao>
            <Botao v="texto" onClick={() => setDispensados((l) => [...l, chaveSalvar])}>Agora não</Botao></div>
        </li>}
        <li><Faltando dia={dia} /></li>
        {!editando && ((recuperado.texto && tem) || falas.some((f) => recuperado.ids.includes(f.id))) && <li><AvisoRascunho oQue="texto e prévias" onDescartar={() => {
          if (recuperado.texto) limpar();
          setFalas((l) => l.filter((x) => !recuperado.ids.includes(x.id)));
          setRecuperado({ texto: false, ids: [] });
        }} /></li>}
      </ol>
      {noFim.length > 0 && <div class="cm-sug-fim"><FileiraSugestoes itens={noFim} /></div>}
      <div ref={fim} class="cm-fim" />
      <div class="cm-fim-tela" aria-hidden="true" />
  </PainelConversa>;
}
