// Biblioteca de exercícios: busca + filtros (músculo, aparelho, tipo), estado na URL.
// #430 Layout novo: busca de 16 px, filtros em chips, linhas de lista (capa do clipe + nome + músculo e tipo + seta) num cartão que vira
// 2 ou 3 colunas no computador; filtros em chips que quebram linha (no celular, na folha "Filtros"); com texto na busca, no máximo 6 resultados (Hick, D-02 §13 dica 8) e "Ver todos" abre o resto.
import { useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { resultadosBusca } from "@ciclo/core/treino-abas";
import { href, parse, replace } from "../../lib/roteador/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Chip, Icon } from "../../lib/ui/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { MiniClipe } from "../../lib/clipe/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Estado } from "../../lib/aviso/estado.tsx";
import "./abas.css";

const TYPES: [string, string][] = [["", "Todos"], ["forca", "Força"], ["cardio", "Cardio"], ["livre", "Peso livre"], ["maquina", "Máquina"], ["cabo", "Cabo"], ["corpo", "Peso corporal"]];
const KIND_NM: Record<string, string> = { livre: "peso livre", maquina: "máquina", cabo: "cabo", corpo: "peso corporal" };
const iconeDe = (it: C.CatalogItem) => (it.type === "forca" ? "dumb" : C.MODALIDADES.find((m) => m.id === it.id)?.icon ?? "run");

const filtroAtual = () => { const r = parse().query; return { q: r.q ?? "", m: r.m || null, eq: r.eq || null, t: r.t || "" }; };
/** Muda um filtro lendo a rota de agora (a folha de filtros não guarda cópia velha). */
const setFiltro = (k: string, v: string | null) => replace(href("treino", ["exercicios"], { ...filtroAtual(), [k]: v }));
const usedEq = () => C.EQUIPMENT.filter((e) => C.CATALOG.some((x) => x.eq.includes(e.id)));
const NOMES = (f: ReturnType<typeof filtroAtual>) => [f.t ? TYPES.find(([v]) => v === f.t)?.[1] : null, f.m ? C.MUSCLES[f.m as C.MuscleId]?.nm : null,
  f.eq ? C.EQUIPMENT_BY_ID[f.eq]?.nm : null].filter(Boolean) as string[];

/** Tipo, músculo e aparelho em chips que quebram linha (nada de rolagem lateral). No celular moram na folha "Filtros". */
function Filtros() {
  const { m, eq, t } = filtroAtual();
  return <div class="filters bib-filtros">
    <div><span class="f" id="bTipo">Tipo</span><div class="chips" role="group" aria-labelledby="bTipo">{TYPES.map(([v, l]) => <Chip key={v} on={t === v} onClick={() => setFiltro("t", v)}>{l}</Chip>)}</div></div>
    <div><span class="f" id="bMus">Músculo</span><div class="chips" role="group" aria-labelledby="bMus"><Chip on={!m} onClick={() => setFiltro("m", null)}>Todos</Chip>{C.MUSCLE_IDS.map((x) => <Chip key={x} on={m === x} onClick={() => setFiltro("m", m === x ? null : x)}>{C.MUSCLES[x].nm}</Chip>)}</div></div>
    <div class="bib-eq"><label class="f" for="bEq">Aparelho</label>
      <select class="input" id="bEq" value={eq ?? ""} onChange={(e) => setFiltro("eq", e.currentTarget.value || null)}>
        <option value="">Qualquer aparelho</option>{usedEq().map((e) => <option key={e.id} value={e.id}>{e.nm}</option>)}</select></div>
  </div>;
}
function FolhaFiltros() {
  const n = NOMES(filtroAtual()).length;
  return <><SheetHead kicker="Exercícios" title="Filtros" /><Filtros />
    <Botao v="pri" cheio cls="bib-ver" onClick={closeSheet}>{n ? `Ver resultados (${n} ${n === 1 ? "filtro" : "filtros"})` : "Ver resultados"}</Botao></>;
}

export function Biblioteca({ query }: { query: Record<string, string> }) {
  const q = query.q ?? "", m = (query.m || null) as C.MuscleId | null, eq = query.eq || null, t = query.t || "";
  const set = (k: string, v: string | null) => replace(href("treino", ["exercicios"], { q, m, eq, t, [k]: v }));
  const timer = useRef<ReturnType<typeof setTimeout>>();
  // limpar cancela a busca que ainda ia gravar (o texto digitado não volta depois)
  const limpar = () => { clearTimeout(timer.current); replace(href("treino", ["exercicios"], {})); };
  const [todosDe, setTodosDe] = useState<string | null>(null); // "Ver todos" vale para a busca em que foi tocado
  const chave = `${q}|${m}|${eq}|${t}`;
  const list = C.searchCatalog({ q, muscle: m, equipment: eq, type: (t || null) as any });
  const { itens, escondidos } = resultadosBusca(list, q, todosDe === chave);
  const ativos = NOMES({ q, m, eq, t });
  const filtrado = !!(q || ativos.length);
  return <>
    <h2 class="ab-tit">Exercícios</h2>
    <div class="searchbox"><Icon id="search" /><input class="input" type="search" aria-label="Buscar exercício" placeholder="rosca, puxada, elevação lateral, esteira…" value={q}
      onInput={(e) => { const v = e.currentTarget.value; clearTimeout(timer.current); timer.current = setTimeout(() => set("q", v), 120); }} /></div>
    <div class="bib-filtrar"><Botao onClick={() => openSheet(() => <FolhaFiltros />)}><Icon id="grid" />Filtros{ativos.length ? ` (${ativos.length})` : ""}</Botao>
      {ativos.length > 0 && <span class="small sub bib-ativos">{ativos.join(" · ")}</span>}</div>
    <div class="bib-inline"><Filtros /></div>
    <p class="small sub num ab-conta" role="status">{list.length === 1 ? "1 exercício" : `${list.length} exercícios`}{escondidos ? ` · mostrando ${itens.length}` : ""}</p>
    {list.length > 0 && <Cartao tag="nav" cls="linhas bib-lista" aria-label="Exercícios encontrados">{itens.map((it) =>
      <Linha key={it.id} icone={<MiniClipe id={it.id} size={48} icon={iconeDe(it)} />} titulo={it.nm} href={href("treino", ["exercicio", it.id])}
        sub={it.type === "forca" ? `${C.MUSCLES[it.m].nm} · ${KIND_NM[it.kind]}` : `Cardio · ${it.units.join(" / ")}`} />)}</Cartao>}
    {escondidos > 0 && <Botao v="texto" cheio cls="ab-mais" onClick={() => setTodosDe(chave)}>Ver todos os {list.length}<Icon id="arrow" /></Botao>}
    {filtrado && list.length > 0 && <Botao v="texto" cls="ab-mais" onClick={limpar}>Limpar busca e filtros</Botao>}
    {!list.length && <Estado tipo="vazio" titulo="Nenhum exercício com essa busca" acao={filtrado ? { label: "Limpar busca e filtros", onClick: limpar } : undefined}>
      Tente outra palavra (rosca, supino, esteira) ou tire um dos filtros.</Estado>}
  </>;
}
