// #423 Marcar dor com toque preciso (decisao-componentes.md §4.1 passos 2–7): busca, Frente | Costas | Lista, corpo ampliado com o
// seletor das vizinhas (um toque a mais, até 4) e o painel revelado por máscara. No iPhone vive na folha grande (#402); no computador,
// sempre aberto à direita. Dado de saúde: nada vai a log; o que sai é só o POST de sempre (gravarDor).
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { S, commit } from "../../lib/store/index.ts";
import { activePlan } from "../../lib/store/regras.ts";
import { send } from "../../lib/api/index.ts";
import { aoEliminar, apagarDepoisDeEnviar, apagarRascunho, gravarSeMexeu, lerRascunho, rascunhosCom } from "../../lib/store/rascunhos.ts";
import { AvisoRascunho, descartarComDesfazer } from "../../lib/store/aviso-rascunho.tsx";
import { avisarErro } from "../../lib/aviso/index.tsx";
import { uid } from "../../lib/util.ts";
import { closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { pulsa, revela } from "../../lib/dicas/index.ts";
import { CorpoEsporo, type Escolha } from "../../lib/mapa-corpo/esporo.tsx";
import { NIVEL_DOR, vistaDe } from "../../lib/mapa-corpo/esporo-geo.ts";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Painel as PainelBase } from "../../lib/ui/painel.tsx";

export const AVISO = "Isto não é diagnóstico. Dor forte, que piora, que acorda você ou vem com formigamento: procure um médico ou fisioterapeuta.";
export const TIPOS = ["articular", "muscular", "pontada", "formigamento", "cansaço"];
const QUANDO = ["sempre", "durante exercício", "depois do treino", "ao acordar"];
type Vista = "frente" | "costas" | "lista";

/** Estado do seletor (um por app: a folha e a coluna do computador mostram o mesmo). */
export const D = {
  vista: "frente" as Vista, busca: "", sel: null as string | null,
  niv: null as number | null, tipo: null as string | null, quando: "durante exercício", ex: "", nota: "",
  viz: null as null | { ids: string[]; y: number },
};
/** As que passaram nesta visita (a lista do servidor traz só as ativas). */
export const passadas: { region: string; quando: number }[] = [];
// O estado acima é de módulo: trocou a conta na mesma aba (ou saiu), começa do zero, sem nada da conta anterior.
let dono: string | null | undefined;
export function daConta() {
  const id = S.account?.id ?? null;
  if (id === dono) return;
  dono = id; passadas.length = 0;
  Object.assign(D, { vista: "frente", busca: "", sel: null }); limparPainel();
}
// "quando · exercício · nota" (o contexto gravado): editar uma dor já marcada começa com o que estava salvo.
function preencher(id: string) {
  const at = S.pains.find((p) => p.region === id);
  if (!at?.context) return;
  const partes = String(at.context).split(" · ");
  if (QUANDO.includes(partes[0])) D.quando = partes.shift()!;
  else D.quando = "";
  if (partes[0] && activePlan().items.some((i) => i.nm === partes[0])) D.ex = partes.shift()!;
  D.nota = partes.join(" · ");
}
const limparPainel = () => Object.assign(D, { niv: null, tipo: null, quando: "durante exercício", ex: "", nota: "", viz: null });
// ---------- #757 a nota ainda não salva sobrevive a recarregar, presa à conta (lib/store/rascunhos.ts); uma por região ----------
const RASC = "dor:";
aoEliminar((fica) => { if (!fica(RASC)) { D.sel = null; limparPainel(); } });
type RascunhoDor = Pick<typeof D, "niv" | "tipo" | "quando" | "ex" | "nota">;
function guardarNota() {
  if (!D.sel || (dono !== undefined && (S.account?.id ?? null) !== dono)) return; // o painel é de outra conta: não grava
  const at = S.pains.find((p) => p.region === D.sel), { niv, tipo, quando, ex, nota } = D;
  // só o texto escrito vira rascunho: tocar em nível ou tipo, sem nota, não guarda nada
  gravarSeMexeu(RASC + D.sel, { niv, tipo, quando, ex, nota }, !nota.trim() || !!at?.context?.endsWith(nota));
}
/** A região com a nota mais recente por salvar (ao reabrir o mapa). */
function retomarRegiao() {
  const id = rascunhosCom(RASC)[0]?.slice(RASC.length);
  if (!id || !C.REGION_BY_ID[id]) return;
  D.sel = id; D.vista = vistaDe(id); preencher(id);
}
export function escolher(id: string, vista?: Vista) {
  if (D.sel !== id) { limparPainel(); preencher(id); }
  D.sel = id; D.viz = null;
  if (vista) D.vista = vista;
  commit();
}
export const dataCurta = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
export const nomeLocal = (id: string) => C.nomeDor(id) ?? id;
/** Só os tipos da lista entram em texto (o que veio do servidor ou do MCP é dado, não vai para o Chat cru). */
export const tipoSeguro = (k: unknown) => (typeof k === "string" && TIPOS.includes(k) ? k : "");

// ---------- gravar (o mesmo POST de sempre), sabendo quando o id do servidor chegou ----------
const idDoServidor = new WeakMap<object, Promise<string>>();
/** Marca ou edita a dor da região. Edição mexe na mesma linha (o "desde" fica); falhou → volta o que era e avisa. */
/** "Passou" esperando os 5 s do Desfazer, por região: remarcar a região antes disso cancela o "Passou" (senão o timer encerraria a marcação nova). */
export const passandoPorRegiao = new Map<string, () => void>();
export function gravarDor(p: { region: string; intensity: number; kind?: string; context?: string }) {
  passandoPorRegiao.get(p.region)?.();
  const at = S.pains.find((x) => x.region === p.region), antes = at ? { ...at } : null;
  const exercicios = C.exerciciosApontados(antes ?? {}, p); // #443 somam aos já apontados na dor ativa
  const row = at ? Object.assign(at, p, { exercicios }) : { id: uid(), created_at: Date.now(), ...p, exercicios };
  if (!at) S.pains = S.pains.concat(row);
  S.ui.locked = false;
  const pr = send<{ id: string }>("POST", "/api/pains", { region: p.region, intensity: p.intensity, kind: p.kind, context: p.context })
    .then((r) => { if (r?.id) row.id = r.id; return row.id as string; });
  idDoServidor.set(row, pr);
  pr.catch(() => {
    if (antes) Object.assign(row, antes); else S.pains = S.pains.filter((x) => x !== row);
    S.ui.locked = false; commit(); avisarErro("Não deu para salvar a dor. Confira a conexão e tente de novo.");
  });
  return row;
}
/** O id do servidor da linha (espera o POST que a criou, se ainda está a caminho). */
export const idServidor = (row: any): Promise<string> => idDoServidor.get(row) ?? Promise.resolve(row.id);

/** Abre a folha grande a partir de `de` ("Ver detalhes" ou a linha da dor); com `id`, já escolhida e na vista certa. */
export function abrirMarcar(de: Element | null, id?: string) {
  D.busca = ""; D.viz = null;
  if (id) { limparPainel(); preencher(id); D.sel = id; D.vista = vistaDe(id); } else { D.sel = null; limparPainel(); }
  openSheet(() => <Marcar folha />, () => { if (pulsarDepois) { const k = pulsarDepois; pulsarDepois = null; requestAnimationFrame(() => pulsa(linhaDe(k))); } }, { de, grande: true });
}
let pulsarDepois: string | null = null;
export const linhaDe = (id: string) => document.querySelector(`.dor-row[data-dk="${CSS.escape(id)}"]`);

// ---------- busca e lista ----------
interface Entrada { nome: string; tipo: "porcao" | "articulacao"; ids: string[]; extra?: string }
const tipoNm = (t: Entrada["tipo"]) => (t === "porcao" ? "músculo" : "articulação");
const LISTA: [C.GrupoDor, Entrada[]][] = C.GRUPOS_DOR.map((g) => {
  const vistos = new Map<string, Entrada>();
  for (const r of C.PAIN_REGIONS.filter((x) => x.grupo === g)) {
    const k = `${r.tipo}:${r.nome}`;
    if (!vistos.has(k)) vistos.set(k, { nome: r.nome, tipo: r.tipo, ids: [] });
    vistos.get(k)!.ids.push(r.id);
  }
  return [g, [...vistos.values()].sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === "porcao" ? -1 : 1))];
});
function resultados(q: string): Entrada[] {
  const p0 = C.norm(q).split(/\s+/)[0] ?? "";
  return C.buscarDor(q).map((r) => {
    const sin = C.REGION_BY_ID[r.ids[0]]?.sinonimos ?? [];
    return { nome: r.nome, tipo: r.tipo, ids: r.ids, extra: sin.find((s) => C.norm(s).includes(p0) && C.norm(s) !== C.norm(r.nome)) };
  });
}
function Item({ e }: { e: Entrada }) {
  const lados = e.ids.map((id) => [id, C.REGION_BY_ID[id].lado] as const).sort((a, b) => (a[1] === "e" ? 0 : 1) - (b[1] === "e" ? 0 : 1));
  return <li class="dr-item"><span class="dr-nm"><b>{e.nome}</b><span class="sub small">{tipoNm(e.tipo)}{e.extra ? ` · ${e.extra}` : ""}</span></span>
    <span class="dr-lados">{lados.map(([id, l]) => <button type="button" key={id} class={`dr-l${D.sel === id ? " on" : ""}`} aria-pressed={D.sel === id}
      aria-label={l ? `${e.nome}, lado ${l === "d" ? "direito" : "esquerdo"}` : `Marcar ${e.nome}`} onClick={() => escolher(id)}>{l ? (l === "d" ? "Dir." : "Esq.") : "Marcar"}</button>)}</span></li>;
}

// Lucide (ISC) que o sprite não tem: lista e limpar (circle-x). Traço 1,8, soltos dentro do botão.
const IcLista = () => <svg class="i dr-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13" /></svg>;
const IcLimpar = () => <svg class="i dr-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6M9 9l6 6" /></svg>;

// ---------- painel ----------
function Painel({ folha }: { folha: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const k = D.sel!;
  useEffect(() => { const el = ref.current; if (!el) return; el.scrollIntoView?.({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); revela(el, "cima"); }, [k]);
  const at = S.pains.find((p) => p.region === k);
  // o rascunho entra antes de os campos serem desenhados (e de novo quando o Desfazer remonta o painel)
  const [recuperado, setRecuperado] = useState(() => { const g = lerRascunho<RascunhoDor>(RASC + k); if (g) Object.assign(D, g); return !!g; });
  const descartar = () => { apagarRascunho(RASC + k); limparPainel(); preencher(k); setRecuperado(false); commit(); };
  const nv: number = D.niv ?? at?.intensity ?? 2, tp: string = D.tipo ?? (tipoSeguro(at?.kind) || "muscular");
  const plan = activePlan();
  const set = (c: Partial<typeof D>) => { Object.assign(D, c); guardarNota(); commit(); };
  const salvar = () => {
    guardarNota();
    const row = gravarDor({ region: k, intensity: nv, kind: tp, context: [D.quando, D.ex, D.nota.trim()].filter(Boolean).join(" · ").slice(0, 300) });
    apagarDepoisDeEnviar(RASC + k, idServidor(row).then(() => "fila")); // sai quando chegou ou entrou na fila gravada
    D.sel = null; limparPainel(); D.busca = "";
    toast("Dor registrada · treino ajustado", { tom: "ok" });
    if (folha) { pulsarDepois = k; closeSheet(); commit(); } else { commit(); requestAnimationFrame(() => pulsa(linhaDe(k))); }
  };
  return <PainelBase tag="article" refEl={ref} cls="dor-p" idTitulo="dorPainelNm" kicker={at ? `Dor ativa desde ${dataCurta(at.created_at)}` : "Nova dor"} titulo={nomeLocal(k)}
    fechar={["Desmarcar", () => { const sair = () => { apagarRascunho(RASC + k); D.sel = null; limparPainel(); commit(); }; if (lerRascunho(RASC + k)) descartarComDesfazer(sair); else sair(); }]}>
    {/* acima dos campos: com o teclado aberto, o aviso continua à vista */}
    <Dica estado="atencao" texto role="note" cls="dor-aviso">{AVISO}</Dica>
    {recuperado && <AvisoRascunho oQue="nota" onDescartar={descartar} />}
    <div class="dor-niv" role="group" aria-label="Intensidade">{[1, 2, 3].map((v) =>
      <button type="button" key={v} class={`dn dn${v}`} aria-pressed={nv === v} onClick={() => set({ niv: v })}><i aria-hidden="true" />{NIVEL_DOR[v]}</button>)}</div>
    <div><p class="f">Tipo</p><div class="chips-l">{TIPOS.map((t) => <button type="button" key={t} class="chip-b" aria-pressed={tp === t} onClick={() => set({ tipo: t })}>{t}</button>)}</div></div>
    <div><p class="f">Quando</p><div class="chips-l">{QUANDO.map((t) => <button type="button" key={t} class="chip-b" aria-pressed={D.quando === t} onClick={() => set({ quando: t })}>{t}</button>)}</div></div>
    <div><label class="f" for="dorEx">Em qual exercício? (opcional)</label>
      <select class="input" id="dorEx" value={D.ex} onChange={(e) => { D.ex = e.currentTarget.value; guardarNota(); }}><option value="">—</option>{plan.items.map((i) => <option key={i.exerciseId}>{i.nm}</option>)}</select></div>
    <div><label class="f" for="dorNota">Nota (opcional)</label>
      <input class="input" id="dorNota" maxLength={200} value={D.nota} placeholder="ex.: pontada ao puxar no remo" onInput={(e) => { D.nota = e.currentTarget.value; guardarNota(); }} /></div>
    {at && <p class="sub small num">Histórico: desde {dataCurta(at.created_at)} · agora {NIVEL_DOR[at.intensity]}{tipoSeguro(at.kind) ? ` · ${tipoSeguro(at.kind)}` : ""}</p>}
    <Botao v="pri" onClick={salvar}>Salvar e ajustar o treino</Botao>
  </PainelBase>;
}

// ---------- o seletor ----------
export function Marcar({ folha = false }: { folha?: boolean }) {
  useState(() => { if (!D.sel) retomarRegiao(); });
  const dor = Object.fromEntries(S.pains.map((p) => [p.region, p.intensity] as [string, number]));
  if (D.sel && D.niv) dor[D.sel] = D.niv;
  const q = D.busca;
  const toque = (e: Escolha, y: number) => {
    if (e.tipo === "um") escolher(e.id);
    else if (e.tipo === "seletor") { D.viz = { ids: e.ids, y }; commit(); }
    else if (D.viz) { D.viz = null; commit(); }
  };
  const vista = D.vista;
  const meio = q.trim()
    ? (() => { const r = resultados(q); return <div class="dsh-res">{r.length
      ? <ul class="dr-lista" aria-label="Resultados">{r.map((e) => <Item key={e.tipo + e.nome} e={e} />)}</ul>
      : <Dica estado="falta" texto role="status">Nada com "{q.trim()}". Tente o nome popular (ex.: "batata da perna") ou veja a lista.</Dica>}</div>; })()
    : vista === "lista"
      ? <div class="dsh-lista">{LISTA.map(([g, es]) => <section key={g} class="dr-reg" aria-label={g}><h3 class="dr-g">{g}</h3><ul class="dr-lista">{es.map((e) => <Item key={e.tipo + e.nome} e={e} />)}</ul></section>)}</div>
      : <div class="dsh-corpo">
        <CorpoEsporo vistas={[vista]} dor={dor} sel={D.sel} cls="corpo-g" rotulo={`Corpo, ${vista}: toque onde dói`} onEscolha={toque} />
        {D.viz && <div class="dviz" role="group" aria-label="Qual destes?" style={{ "--vy": `${Math.round(D.viz.y)}px` }}>
          <p class="dor-k">Qual destes?</p>
          {D.viz.ids.map((id) => <button type="button" key={id} class="dviz-b" onClick={() => escolher(id)}>{nomeLocal(id)}</button>)}</div>}
      </div>;
  return <div class={`dsh esp-cores${folha ? " dsh-folha" : ""}`}>
    {folha && <div class="row between sheet-cab dsh-cab"><h2 id="sheetTitle">Onde dói?</h2>
      <BotaoIcone rotulo="Fechar" icone="x" cls="dsh-x" onClick={closeSheet} /></div>}
    {!folha && <h2 class="dsh-t">Onde dói?</h2>}
    <label class={`dbusca${q ? " tem" : ""}`}><Icon id="search" cls="db-ic" />
      <input type="search" id={folha ? "dorBusca" : "dorBuscaLado"} value={q} placeholder="Buscar: ombro, posterior…" autocomplete="off" enterKeyHint="search"
        aria-label="Buscar músculo ou articulação" onInput={(e) => { D.busca = e.currentTarget.value; D.viz = null; commit(); }} />
      <button type="button" class="db-x" aria-label="Limpar a busca" tabIndex={q ? 0 : -1} onClick={(e) => { D.busca = ""; commit(); (e.currentTarget.parentElement?.querySelector("input") as HTMLInputElement | null)?.focus(); }}><IcLimpar /></button></label>
    <div class="dseg" role="group" aria-label="Vista">{([["frente", "Frente"], ["costas", "Costas"], ["lista", "Lista"]] as [Vista, string][]).map(([v, nm]) =>
      <button type="button" key={v} aria-pressed={vista === v && !q} onClick={() => { D.vista = v; D.busca = ""; D.viz = null; commit(); }}>{v === "lista" && <IcLista />}{nm}</button>)}</div>
    {meio}
    {D.sel && <Painel key={D.sel} folha={folha} />}
  </div>;
}
