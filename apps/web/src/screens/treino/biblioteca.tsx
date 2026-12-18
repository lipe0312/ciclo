// Biblioteca de exercícios: busca + filtros (músculo, aparelho, tipo), estado na URL.
// #430 Layout novo: busca de 16 px, filtros em chips, linhas de lista (ícone + nome + músculo e tipo + seta) num cartão que vira
// 2 ou 3 colunas no computador; com texto na busca, no máximo 6 resultados (Hick, D-02 §13 dica 8) e "Ver todos" abre o resto.
import { useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { resultadosBusca } from "@ciclo/core/treino-abas";
import { href, replace } from "../../lib/roteador/index.ts";
import { Chip, Icon } from "../../lib/ui/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Estado } from "../../lib/aviso/estado.tsx";
import "./abas.css";

const TYPES: [string, string][] = [["", "Todos"], ["forca", "Força"], ["cardio", "Cardio"], ["livre", "Peso livre"], ["maquina", "Máquina"], ["cabo", "Cabo"], ["corpo", "Peso corporal"]];
const KIND_NM: Record<string, string> = { livre: "peso livre", maquina: "máquina", cabo: "cabo", corpo: "peso corporal" };
const iconeDe = (it: C.CatalogItem) => (it.type === "forca" ? "dumb" : C.MODALIDADES.find((m) => m.id === it.id)?.icon ?? "run");

export function Biblioteca({ query }: { query: Record<string, string> }) {
  const q = query.q ?? "", m = (query.m || null) as C.MuscleId | null, eq = query.eq || null, t = query.t || "";
  const set = (k: string, v: string | null) => replace(href("treino", ["exercicios"], { q, m, eq, t, [k]: v }));
  const limpar = () => replace(href("treino", ["exercicios"], {}));
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const [todosDe, setTodosDe] = useState<string | null>(null); // "Ver todos" vale para a busca em que foi tocado
  const chave = `${q}|${m}|${eq}|${t}`;
  const list = C.searchCatalog({ q, muscle: m, equipment: eq, type: (t || null) as any });
  const { itens, escondidos } = resultadosBusca(list, q, todosDe === chave);
  const usedEq = C.EQUIPMENT.filter((e) => C.CATALOG.some((x) => x.eq.includes(e.id)));
  const filtrado = !!(q || m || eq || t);
  return <>
    <h1 class="ab-tit">Exercícios</h1>
    <div class="searchbox"><Icon id="search" /><input class="input" type="search" aria-label="Buscar exercício" placeholder="rosca, puxada, elevação lateral, esteira…" value={q}
      onInput={(e) => { const v = e.currentTarget.value; clearTimeout(timer.current); timer.current = setTimeout(() => set("q", v), 120); }} /></div>
    <div class="filters bib-filtros">
      <div class="tabs" role="group" aria-label="Tipo">{TYPES.map(([v, l]) => <Chip key={v} on={t === v} onClick={() => set("t", v)}>{l}</Chip>)}</div>
      <div class="tabs" role="group" aria-label="Músculo"><Chip on={!m} onClick={() => set("m", null)}>Todos os músculos</Chip>{C.MUSCLE_IDS.map((x) => <Chip key={x} on={m === x} onClick={() => set("m", m === x ? null : x)}>{C.MUSCLES[x].nm}</Chip>)}</div>
      <div class="bib-eq"><label class="f" for="bEq">Aparelho</label>
        <select class="input" id="bEq" value={eq ?? ""} onChange={(e) => set("eq", e.currentTarget.value || null)}>
          <option value="">Qualquer aparelho</option>{usedEq.map((e) => <option key={e.id} value={e.id}>{e.nm}</option>)}</select></div>
    </div>
    <p class="small sub num ab-conta" role="status">{list.length === 1 ? "1 exercício" : `${list.length} exercícios`}{escondidos ? ` · mostrando ${itens.length}` : ""}</p>
    {list.length > 0 && <Cartao tag="nav" cls="linhas bib-lista" aria-label="Exercícios encontrados">{itens.map((it) =>
      <Linha key={it.id} icone={iconeDe(it)} titulo={it.nm} href={href("treino", ["exercicio", it.id])}
        sub={it.type === "forca" ? `${C.MUSCLES[it.m].nm} · ${KIND_NM[it.kind]}` : `Cardio · ${it.units.join(" / ")}`} />)}</Cartao>}
    {escondidos > 0 && <Botao v="texto" cheio cls="ab-mais" onClick={() => setTodosDe(chave)}>Ver todos os {list.length}<Icon id="arrow" /></Botao>}
    {!list.length && <Estado tipo="vazio" titulo="Nenhum exercício com essa busca" acao={filtrado ? { label: "Limpar busca e filtros", onClick: limpar } : undefined}>
      Tente outra palavra (rosca, supino, esteira) ou tire um dos filtros.</Estado>}
  </>;
}
