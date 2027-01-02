// #425 Cartão da refeição (D-03, decisao-comida.md §1 item 2, §3 e "A proporção da proteína"): anel de 76 px com a proporção da
// proteína (número no centro só a partir de 64 px) e o rótulo escrito embaixo do total, itens com porção e gramas, dica de
// origem e o lápis, que abre a edição dentro do próprio cartão (porção ½ · 1 · 1½ · 2 ou gramas, ⓘ suposições, refeição, kcal e
// proteína à mão, salvar como refeição, Apagar com 2º toque em 3 s). A prévia (porção vaga) é o mesmo cartão com Registrar e Ajustar.
// Todo texto vai por JSX (escapado); nada vira HTML. O dicionário de porções carrega só quando a Comida abre (fora do bundle inicial).
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { ALIMENTO_BY_KEY, MEALS, MEAL_NM, assinatura, ehProprio, origemDoRegistro, propProt } from "@ciclo/core";
import type { Meal, OrigemRegistro } from "@ciclo/core";
import { TETO, gramasFinais, type ItemPorcao, type PorcaoPessoal } from "@ciclo/core/porcoes";
import { SERVER, api, send } from "../../lib/api/index.ts";
import { Chip, Icon, toast } from "../../lib/ui/index.tsx";
import { Dica, type EstadoDica } from "../../lib/ui/dica.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { editarCartao } from "../../lib/conversa/index.tsx";
import { apagarEnviado, apagarRascunho, gravarSeMexeu, lerRascunho, migrarRascunho, rascunhosCom } from "../../lib/store/rascunhos.ts";
import { S } from "../../lib/store/index.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { pararRolagemAoFim } from "./rolagem.ts";
import { fmt } from "../../lib/util.ts";
import "./comida.css";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { LinhaMacros } from "./macros.tsx";

// ---------- porções (#80): dicionário sob demanda, porção pessoal e ajuste ----------
type Porc = typeof import("@ciclo/core/porcoes");
export let PORC: Porc | null = null;
let carregando: Promise<void> | null = null;
export const PESSOAIS: PorcaoPessoal[] = [];
/** Carrega o dicionário de porções e as porções pessoais; `onPronto` redesenha a tela. Devolve a promessa para quem precisa esperar. */
export function carregarPorcoes(onPronto?: () => void): Promise<void> {
  if (PORC) return Promise.resolve();
  carregando ??= Promise.all([
    import("@ciclo/core/porcoes").then((m) => { PORC = m; }),
    SERVER ? api<{ porcoes: PorcaoPessoal[] }>("GET", "/api/porcao-pessoal").then((r) => { PESSOAIS.splice(0, PESSOAIS.length, ...(r?.porcoes ?? [])); }).catch(() => {}) : Promise.resolve(),
  ]).then(() => {});
  carregando.then(() => onPronto?.()).catch(() => {});
  return carregando;
}

/** Ajuste da pessoa num item: fator de porção (½ · 1 · 1½ · 2) ou gramas. */
export type Ajuste = { fator?: number; g?: number };
export const chaveItem = (i: ItemPorcao, k: number) => `${k}:${i.key ?? i.nome}`;
export function aplicar(i: ItemPorcao, a?: Ajuste): ItemPorcao {
  if (!a || (!i.g && !a.fator)) return i;
  // #763 item sem peso (valor informado, alimento sem o peso da porção): o fator vale nos números, sem inventar gramas
  const g = i.g ? a.g ?? Math.round(i.g * (a.fator ?? 1)) : null, f = i.g ? g! / i.g : a.fator!;
  const kcal = Math.round(i.kcal * f), prot = Math.round(i.prot * f * 10) / 10;
  // o ajuste da pessoa vale, mas quantidade fora do plausível continua pedindo conferência (mesmo teto da prévia)
  return { ...i, g, kcal, prot, conf: Math.max(i.conf, 0.9), origem: "pessoal", conferir: prot > TETO.protItem || kcal > TETO.kcalItem };
}
export const somaItens = (itens: readonly ItemPorcao[]) => ({ kcal: Math.round(itens.reduce((s, i) => s + i.kcal, 0)), prot: Math.round(itens.reduce((s, i) => s + i.prot, 0) * 10) / 10 });
const FRACOES: [number, string][] = [[0.5, "½"], [1, "1"], [1.5, "1½"], [2, "2"]];
const fmtFaixa = (f: [number, number]) => `${fmt(f[0])}–${fmt(f[1])} g`;

/** Ensina: a porção por unidade/medida vira a porção pessoal (só o alimento e a medida saem do aparelho, nunca o texto). */
function ensinar(i: ItemPorcao, a: Ajuste): string | null {
  const final = aplicar(i, a).g;
  if (!i.key || ehProprio(i.key) || i.origem === "informado" || i.medida === "g" || !final || !(i.qtd > 0)) return null;
  const p: PorcaoPessoal = { alimento: i.key, medida: i.medida, gramas: Math.round(final / i.qtd) };
  const k = PESSOAIS.findIndex((x) => x.alimento === p.alimento && x.medida === p.medida);
  if (k >= 0) PESSOAIS[k] = p; else PESSOAIS.unshift(p);
  send("PUT", "/api/porcao-pessoal", p).catch(() => {});
  return `Ajustado · a próxima vem assim`;
}

// ---------- anel da proporção da proteína ----------
/** `pct` null = sem calorias (anel vazio). O número no centro só cabe a partir de 64 px; nos atalhos de 40 px é só o anel. */
export function AnelProporcao({ pct, px = 76, rotulo }: { pct: number | null; px?: number; rotulo: string }) {
  const c = 2 * Math.PI * 40, p = pct == null ? 0 : pct / 100;
  return <svg class="cm-anel" viewBox="0 0 120 120" width={px} height={px} role="img" aria-label={rotulo}>
    <circle class="cm-pr-fundo" cx="60" cy="60" r="52" />
    <circle class="cm-mc-trilho" cx="60" cy="60" r="40" />
    {p > 0 && <circle class="cm-mc-prot" cx="60" cy="60" r="40" stroke-dasharray={`${(p * c).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 60 60)" />}
    <circle class="cm-pr-centro" cx="60" cy="60" r="28" />
    {px >= 64 && <text class="cm-mc-n" x="60" y="66" text-anchor="middle">{pct == null ? "—" : `${pct}%`}</text>}
  </svg>;
}

/** Nome curto do alimento ("Arroz", não "Arroz branco, cozido"): o nome da TACO fica só na base. */
const curto = (i: ItemPorcao) => { const c = (i.key && ALIMENTO_BY_KEY[i.key]?.curto) || i.nome; return c.charAt(0).toUpperCase() + c.slice(1); };
const g1 = (n: number) => fmt(n, Math.round(n * 10) % 10 ? 1 : 0);
const nomes = (itens: readonly ItemPorcao[], texto: string) => {
  const n = itens.map(curto);
  if (!n.length) return texto;
  const a = n.slice(0, 3).map((x, i) => (i ? x.toLowerCase() : x));
  return a.length > 1 ? `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}${n.length > 3 ? ` +${n.length - 3}` : ""}` : a[0];
};
const qtdDe = (i: ItemPorcao) => i.texto.replace(/ (?:de|do|da|dos|das) .+$/i, "");
/** #763 Sem quantidade dita, a "quantidade" é o próprio nome: não repete ("Frango · frango"). */
const qtdSemNome = (i: ItemPorcao) => { const q = qtdDe(i); return q.toLowerCase() === curto(i).toLowerCase() ? "" : q; };
/** #763 De quem é o número: o que o app completou é dito. */
export const DE_QUEM: Record<Exclude<OrigemRegistro, "estimativa">, string> = {
  ajuste: "ajuste seu", informado: "informado por você",
  "informado-kcal": "kcal informadas por você · proteína estimada", "informado-prot": "proteína informada por você · kcal estimadas",
  "informado-sem-prot": "kcal informadas por você · sem proteína", "informado-sem-kcal": "proteína informada por você · sem kcal",
};
/** #763 O aviso do core como frase na tela. */
export const frase = (a: string) => a.charAt(0).toUpperCase() + a.slice(1) + (/[.?!]$/.test(a) ? "" : ".");
const num = (s: string) => { const n = Number(s.replace(",", ".")); return s.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null; };

type EdicaoGuardada = { de: string; dia?: string; era?: string; d: { text: string; meal: Meal | null; kcal: string; prot: string }; aj: Record<string, Ajuste>; gtxt: Record<string, string> };

/** #739 O registro subiu pela fila e voltou com outro id: o rascunho da edição acha o mesmo registro pelo dia, texto e refeição. */
function adotarOrfa(chave: string, dia: string, era: string): EdicaoGuardada | undefined {
  const vivos = S.food.map((f) => `comida:ed:${f.id}`);
  for (const k of rascunhosCom("comida:ed:")) {
    const g = vivos.includes(k) ? undefined : lerRascunho<EdicaoGuardada>(k);
    if (g?.dia === dia && g.era === era) { migrarRascunho(k, chave); return g; }
  }
}

export interface SalvarCartao { text: string; meal: Meal | null; kcal?: number; prot?: number }
export interface PropsCartao {
  /** "registrado": linha do dia; "previa": porção vaga, ainda não registrada (Registrar e Ajustar) */ modo: "registrado" | "previa";
  id: string; texto: string; meal: Meal | null; hora?: string;
  /** itens estimados do texto (sem o ajuste da pessoa) */ itens: readonly ItemPorcao[];
  /** o valor registrado (a verdade do cartão); na prévia, sai da soma dos itens */ total: { kcal: number; prot: number };
  /** ajuste manual da pessoa (aparece "ajuste seu") */ manual?: boolean;
  origem?: [EstadoDica, string];
  /** bebida: a linha de detalhe (a edição é a folha da bebida) */ bebida?: string; onEditarBebida?: () => void;
  /** entrou agora: pulso curto (dica 1) */ novo?: boolean;
  onSalvar: (r: SalvarCartao) => unknown;
  /** dia do registro: acha o rascunho da edição quando o registro troca de id */ dia?: string;
  /** registrado: apagar (2º toque em 3 s); prévia: descartar */ onApagar: () => void;
  onSalvarRefeicao: (text: string, meal: Meal | null, v: { kcal?: number; prot?: number }) => void;
  /** ajustes de porção já salvos neste registro (o cartão reflete o salvo, não o texto original) e quem guarda os novos */
  ajSalvo?: Record<string, Ajuste>; onAjustes?: (a: Record<string, Ajuste>) => void;
  /** prévia: partes do texto que não reconheci (ficam fora da conta) */ fora?: readonly string[];
  /** #763 o que dá para fazer com elas (corrigir a palavra, cadastrar) */ foraAcoes?: ComponentChildren;
  /** prévia: número que ficou de fora ou que pode não ser o que parece */ avisos?: readonly string[];
  /** ainda no prazo do Desfazer: o servidor não conhece o registro, então não edita */ travado?: boolean;
  /** prévia de repetição: o total já registrado daquela refeição; vale enquanto o texto e as porções não mudam (o estimador pode não reconhecer o prato) */ totalFixo?: { kcal: number; prot: number };
  /** prévia: o texto do botão que registra (padrão "Registrar"; a repetição de refeição usa "Adicionar") */ rotuloRegistrar?: string;
  /** #573 carboidrato e gordura do registro (null = sem o dado, "—"); ausente = a linha não aparece (prévia, bebida ou escondida) */ macros?: { carb: number | null; gord: number | null };
}

/** Uma proposta usa a apresentação do cartão, com edição e ações do seu próprio fluxo. */
export type PropsCartaoProposta = Omit<PropsCartao, "onSalvar" | "onApagar" | "onSalvarRefeicao"> & {
  onSalvar?: never; onApagar?: never; onSalvarRefeicao?: never;
  dicas?: ComponentChildren; acoes: ComponentChildren;
  editor?: { fechar: () => void; campos: ComponentChildren };
};

const MEAL_OPTS: [Meal | null, string][] = [[null, "Automático"], ...MEALS.map((m): [Meal, string] => [m, MEAL_NM[m]])];

export function CartaoRefeicao(p: PropsCartao | PropsCartaoProposta) {
  const proposta = "acoes" in p ? p : null;
  const previa = p.modo === "previa";
  // #739 a edição aberta volta depois de recarregar, enquanto o registro for o mesmo de quando ela começou
  const chaveEd = proposta ? "" : `comida:ed:${p.id}`;
  const de = assinatura(previa ? [p.texto] : [p.texto, p.meal, p.total.kcal, p.total.prot]);
  const era = assinatura([p.texto, p.meal]);
  const [g] = useState(() => {
    if (!chaveEd) return undefined;
    const meu = lerRascunho<EdicaoGuardada>(chaveEd);
    if (meu) return meu.de === de ? meu : undefined;
    return p.dia ? adotarOrfa(chaveEd, p.dia, era) : undefined;
  });
  const [ed, setEd] = useState(!!g);
  const [aj, setAj] = useState<Record<string, Ajuste>>(g?.aj ?? p.ajSalvo ?? {});
  const [gtxt, setGtxt] = useState<Record<string, string>>(g?.gtxt ?? {});
  const [sup, setSup] = useState<string | null>(null);
  const [conf, setConf] = useState(false);
  // kcal e proteína à mão só valem se escritas (vazio = o cálculo dos itens); só um ajuste anterior vem preenchido
  const manualIni = () => ({ kcal: p.manual && p.total.kcal ? String(p.total.kcal) : "", prot: p.manual && p.total.prot ? String(p.total.prot) : "" });
  const [d, setD] = useState(() => g?.d ?? { text: p.texto, meal: p.meal, ...manualIni() });
  const largar = () => { if (chaveEd) apagarRascunho(chaveEd); };
  useLayoutEffect(() => { // só a mexida grava: abrir o editor não deixa rascunho
    if (chaveEd && ed) gravarSeMexeu(chaveEd, { de, dia: p.dia, era, d, aj, gtxt }, assinatura([d, aj, gtxt]) === assinatura([{ text: p.texto, meal: p.meal, ...manualIni() }, p.ajSalvo ?? {}, {}]));
  }, [ed, d, aj, gtxt]);
  useEffect(() => {
    if (!g) return;
    const t = setTimeout(() => { pararRolagemAoFim(); document.querySelector?.(`[data-ed="${p.id}"]`)?.scrollIntoView?.({ block: "start" }); }, 400); // começa abaixo da pílula de métricas (scroll-margin de .cm-ref)
    return () => clearTimeout(t);
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => { editarCartao(p.id, ed); return () => editarCartao(p.id, false); }, [p.id, ed]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const finais = p.itens.map((i, k) => aplicar(i, aj[chaveItem(i, k)]));
  const temAj = Object.keys(aj).length > 0;
  const fixo = previa && p.totalFixo && !temAj && d.text.trim() === p.texto.trim() ? p.totalFixo : null;
  const tot = fixo ?? (previa || (ed && temAj) ? somaItens(finais) : p.total);
  const pp = propProt(tot);
  const titulo = nomes(p.itens, p.texto);
  const conferir = finais.filter((i) => i.conf < 0.6 || i.conferir);
  const deQuem = origemDoRegistro({ kcal: somaItens(finais).kcal }, finais);
  const quem = deQuem === "estimativa" || deQuem === "ajuste" ? "" : ` · ${deQuem === "informado" ? "valores informados por você" : DE_QUEM[deQuem]}`;
  const [estado, dica]: [EstadoDica, string] = previa
    ? ["atencao", `${conferir.length ? `Confira a quantidade: ${conferir.map((i) => curto(i).toLowerCase()).join(", ")}` : "Prévia: ainda não registrado"}${quem}`]
    : p.origem ?? ["falta", "≈ estimativa"];
  // o total do cartão é o valor registrado (Chat, ajuste seu); se os itens re-estimados não batem, ficam só nome e porção, sem números que contradigam
  const dif = !previa && p.itens.length > 0 && Math.abs(somaItens(finais).kcal - p.total.kcal) > Math.max(15, p.total.kcal * 0.1);

  const abrir = () => { setD({ text: p.texto, meal: p.meal, ...manualIni() }); setEd(true); };
  const fechar = () => { largar(); setEd(false); setConf(false); setAj(previa ? aj : p.ajSalvo ?? {}); setGtxt({}); };
  const fator = (i: ItemPorcao, k: number) => { const a = aj[chaveItem(i, k)]; return a?.g ? null : a?.fator ?? 1; };
  const escolherFator = (i: ItemPorcao, k: number, v: number) => {
    const c = chaveItem(i, k);
    setAj((o) => { const n = { ...o }; if (v === 1) delete n[c]; else n[c] = { fator: v }; return n; });
    setGtxt((o) => ({ ...o, [c]: "" }));
  };
  const digitarG = (i: ItemPorcao, k: number, v: string) => {
    const c = chaveItem(i, k), g = v.trim() ? Number(v.replace(",", ".")) : null;
    setGtxt((o) => ({ ...o, [c]: v }));
    setAj((o) => { const n = { ...o }; if (g != null && g >= 1 && g <= 2000) n[c] = { g: Math.round(g) }; else delete n[c]; return n; });
  };

  /** A refeição salva leva o que está na tela: o digitado; senão, o total do cartão (0 e 0 = não reconhecido, sem número). Com o texto
   *  mudado, nem o total antigo nem o campo que já veio preenchido valem: só o que a pessoa digitou agora. */
  const salvarRefeicao = () => {
    const text = d.text.trim(), igual = text === p.texto.trim(), ini = manualIni(), base = igual && (tot.kcal || tot.prot) ? tot : null;
    const valor = (c: "kcal" | "prot") => (igual || d[c] !== ini[c] ? num(d[c]) : null) ?? base?.[c];
    p.onSalvarRefeicao?.(text, d.meal, { kcal: valor("kcal"), prot: valor("prot") });
  };
  const salvar = async () => {
    const text = d.text.trim();
    if (!text) return toast("Escreva o que foi");
    const kcal = num(d.kcal), prot = num(d.prot);
    if ((d.kcal.trim() && kcal == null) || (d.prot.trim() && prot == null)) return toast("Calorias e proteína: só números");
    const mudouTexto = text !== p.texto.trim();
    let outK = d.kcal.trim() ? kcal ?? undefined : undefined, outP = d.prot.trim() ? prot ?? undefined : undefined;
    let msg = "";
    if (!mudouTexto) {
      // o que o dono ajustou nos itens vale como ajuste seu: sobe a soma já com os ajustes (e ensina a porção pessoal)
      if (temAj && outK === undefined && outP === undefined) { const s = somaItens(finais); outK = s.kcal; outP = s.prot; }
      p.itens.forEach((i, k) => { const a = aj[chaveItem(i, k)]; if (a) msg = ensinar(i, a) ?? msg; });
    }
    // prévia com o texto igual: o que a pessoa não informou vem da soma dos itens (já com os ajustes); com o texto novo, quem chama estima o texto novo
    if (previa && !mudouTexto && (p.itens.length || p.totalFixo)) { const s = p.totalFixo && !temAj ? p.totalFixo : somaItens(finais); outK ??= s.kcal; outP ??= s.prot; }
    setEd(false); setConf(false);
    const ok = await p.onSalvar?.({ text, meal: d.meal, ...(outK !== undefined ? { kcal: outK } : {}), ...(outP !== undefined ? { prot: outP } : {}) });
    if (ok === false) return setEd(true); // recusado: a edição e o rascunho ficam
    if (chaveEd) apagarEnviado(chaveEd); // só depois do envio: fechado no meio, a edição volta
    if (msg && !previa) toast(msg);
    // guarda as gramas finais (não o fator): a porção aprendida já entra nas estimativas futuras e o fator não é reaplicado (2× duas vezes ≠ 4×)
    const fixar = () => Object.fromEntries(p.itens.flatMap((i, k) => { const c = chaveItem(i, k), g = gramasFinais(i, aj[c]); return g ? [[c, { g }] as [string, Ajuste]] : aj[c]?.fator ? [[c, aj[c]] as [string, Ajuste]] : []; }));
    if (!previa) { const novo = mudouTexto ? {} : fixar(); p.onAjustes?.(novo); setAj(novo); setGtxt({}); }
  };
  const apagar = () => {
    if (previa) { largar(); return p.onApagar?.(); }
    if (!conf) { setConf(true); timer.current = setTimeout(() => setConf(false), 3000); return; }
    clearTimeout(timer.current); largar(); p.onApagar?.();
  };

  const kicker = `${MEAL_NM[p.meal ?? "sem"]}${p.hora ? ` · ${p.hora}` : ""}`;
  const rotuloAnel = pp.rotulo;

  const resumoCartao = <>
    <div class="cm-ref-cab">
      <div class="cm-ref-img"><AnelProporcao pct={pp.pct} px={76} rotulo={rotuloAnel} /></div>
      <div class="cm-ref-t">
        <p class="kicker">{kicker}</p>
        <h3>{titulo}</h3>
        <p class="cm-ref-tot num"><b>{fmt(tot.kcal)}</b> kcal · <b>{g1(tot.prot)}</b> g proteína{p.manual && <span class="sub"> · ajuste seu</span>}</p>
        <p class="cm-prop small num">{pp.pct == null ? pp.rotulo : <><b>{pp.pct}%</b> das kcal vêm da proteína</>}</p>
        {p.macros && <LinhaMacros carb={p.macros.carb} gord={p.macros.gord} />}
      </div>
      {!proposta && <BotaoIcone rotulo={`Editar: ${p.texto}`} icone="edit" cls="cm-ed" disabled={p.travado} onClick={p.onEditarBebida ?? abrir} />}
    </div>
    {(p.itens.length > 0 || p.bebida) && <ul class="cm-itens">
      {p.itens.map((i, k) => { const f = finais[k]; return <li key={chaveItem(i, k)}><span>{curto(i)} <span class="sub num">{[qtdSemNome(i), f.g && !dif ? `${i.faixa && !aj[chaveItem(i, k)] ? "≈ " : ""}${fmt(f.g)} g` : ""].filter(Boolean).map((x, n) => `${n ? " " : "· "}${x}`)}</span></span>{!dif && <span class="num sub">{fmt(f.kcal)} kcal · {g1(f.prot)} g</span>}</li>; })}
      {p.bebida && <li><span>{p.texto}</span><span class="num sub">{p.bebida}</span></li>}
    </ul>}
  </>;
  const editor = proposta?.editor;
  if (ed || editor) return <Cartao tag="article" cls="cm-ref cm-editando" data-ed={p.id} data-meal={p.meal ?? ""} aria-label={`Editando: ${titulo}`}>
    {editor ? <header class="cm-ed-cab"><div class="cm-ed-t"><p class="kicker">Corrigir · {kicker}</p></div>
      <Botao v="texto" cls="cm-ed-cancelar" onClick={editor.fechar}>Cancelar</Botao></header>
      : <header class="cm-ed-cab"><div class="cm-ed-t"><p class="kicker">{previa ? "Ajustar" : "Editar"} · {kicker}</p><h3>{titulo}</h3></div>
      <BotaoIcone rotulo="Fechar a edição" icone="x" onClick={fechar} /></header>}
    {editor ? <>{resumoCartao}{editor.campos}</> : <>
    {g && <AvisoRascunho oQue="edição" onDescartar={fechar} />}
    <div><label class="f" for={`ed-text-${p.id}`}>O que foi</label>
      <textarea id={`ed-text-${p.id}`} class="input" rows={2} value={d.text} onInput={(e) => setD({ ...d, text: e.currentTarget.value })} />
      <p class="tiny sub cm-nota">Mudar o texto refaz a estimativa; mudar a porção ou os números vale como ajuste seu.</p></div>
    {p.itens.length > 0 && <ul class="cm-eis" aria-label="Itens da refeição">{p.itens.map((i, k) => {
      const c = chaveItem(i, k), f = finais[k], baixa = (f.conf < 0.6 || f.conferir) && !aj[c], sups = [...i.suposicoes, ...(aj[c] ? ["Ajustado por você: a próxima vem assim."] : [])];
      return <li key={c} class={`cm-ei${baixa ? " baixa" : ""}`}>
        <div class="cm-ei-cab">
          <span class="cm-ei-t"><b>{curto(i)}</b><span class="sub num">{qtdSemNome(i) && `${qtdSemNome(i)} · `}{i.faixa && !aj[c] ? `≈ ${fmt(i.g ?? 0)} g (${fmtFaixa(i.faixa)}) · ` : f.g ? `${fmt(f.g)} g · ` : ""}{fmt(f.kcal)} kcal · {g1(f.prot)} g</span></span>
          {sups.length > 0 && <BotaoIcone rotulo={`Suposições sobre ${i.nome}`} icone="info" aria-expanded={sup === c} onClick={() => setSup(sup === c ? null : c)} />}
        </div>
        {sup === c && <ul class="cm-sups sub">{sups.map((x) => <li key={x}>{x}</li>)}</ul>}
        {baixa && <Dica estado="atencao">Conferir a quantidade</Dica>}
        <div class="cm-ei-aj">
          <div class="cm-seg" role="group" aria-label={`Porções de ${i.nome}`}>{FRACOES.map(([v, l]) => <button key={v} type="button" aria-pressed={fator(i, k) === v} onClick={() => escolherFator(i, k, v)}>{l}</button>)}</div>
          {!!i.g && <label class="cm-g"><span class="sr">Gramas de {i.nome}</span><input type="text" inputMode="numeric" autocomplete="off" placeholder={String(f.g ?? "")} value={gtxt[c] ?? ""} onInput={(e) => digitarG(i, k, e.currentTarget.value)} /><span class="sub">g</span></label>}
        </div>
      </li>;
    })}</ul>}
    <div><span class="f">Refeição</span>
      <div class="chips" role="group" aria-label="Refeição">{MEAL_OPTS.map(([m, l]) => <Chip key={String(m)} on={d.meal === m} onClick={() => setD({ ...d, meal: m })}>{l}</Chip>)}</div></div>
    <div class="cm-tot2">
      <div><label class="f" for={`ed-kcal-${p.id}`}>Calorias (kcal)</label><input id={`ed-kcal-${p.id}`} class="input num" inputMode="decimal" placeholder={String(Math.round(tot.kcal) || "")} value={d.kcal} onInput={(e) => setD({ ...d, kcal: e.currentTarget.value })} /></div>
      <div><label class="f" for={`ed-prot-${p.id}`}>Proteína (g)</label><input id={`ed-prot-${p.id}`} class="input num" inputMode="decimal" placeholder={tot.prot ? g1(tot.prot) : ""} value={d.prot} onInput={(e) => setD({ ...d, prot: e.currentTarget.value })} /></div>
    </div>
    <div class="cm-acoes cm-acoes-ed">
      <Botao v="pri" grande onClick={() => void salvar()}><Icon id="check" />{previa ? p.rotuloRegistrar ?? "Registrar" : "Salvar"}</Botao>
      <Botao onClick={salvarRefeicao}>Salvar como refeição</Botao>
      <Botao v="perigo" onClick={apagar}>{previa ? "Descartar" : conf ? "Confirmar: apagar" : "Apagar"}</Botao>
    </div></>}
  </Cartao>;

  return <Cartao tag="article" cls={`cm-ref${previa ? " pendente" : ""}${p.novo ? " cm-novo" : ""}`} data-meal={p.meal ?? ""}>
    {resumoCartao}
    {previa && p.fora && p.fora.length > 0 && <Dica estado="atencao">Não reconheci: {p.fora.join(", ")}. Fica fora da conta; o Chat estima na conferência.</Dica>}
    {previa && p.avisos?.map((a) => <Dica key={a} estado="atencao" texto>{frase(a)}</Dica>)}
    {previa && p.foraAcoes}
    {previa && p.itens.filter((i) => i.ignorado).map((i) => <Dica key={i.texto + i.ignorado} estado="atencao" texto>Contei {curto(i).toLowerCase()} comum: “{i.ignorado}” não entrou na conta.</Dica>)}
    <Dica estado={estado}>{dica}</Dica>
    {proposta?.dicas}
    {proposta?.acoes}
    {p.travado && <p class="tiny sub">Registrando… dá para desfazer por 5 s.</p>}
    {previa && <div class="cm-acoes">
      <Botao v="pri" onClick={() => void salvar()}><Icon id="check" />{p.rotuloRegistrar ?? "Registrar"}</Botao>
      <Botao onClick={abrir}>Ajustar</Botao>
    </div>}
  </Cartao>;
}
