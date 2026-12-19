// #140 Perfil → Sua IA → Avançado: modelo e esforço por tipo de pedido (gerar a semana, revisar o treino, comida, pedidos da
// rotina). Os modelos vêm da lista da própria chave (#88, GET /api/account/chaves); a regra e o texto vêm do core
// ("@ciclo/core/ia-pedidos"). Baixa só quando a pessoa abre o Avançado (fora do JS inicial e do JS da tela). Salva no perfil.
// #388 D-06: uma Linha por tipo de pedido, com o valor atual à direita; o toque abre uma folha (a lista de modelos é longa e agrupada) com o modelo e o esforço.
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { ROTULO_PEDIDO_IA, TIPOS_PEDIDO_IA, validarPrefPedidoIa } from "@ciclo/core/ia-pedidos";
import type { ModelosDasChaves, PrefPedidoIa, TipoPedidoIa } from "@ciclo/core/ia-pedidos";
import { SERVER, api } from "../../lib/api/index.ts";
import { S, commit } from "../../lib/store/index.ts";
import { profileChanged } from "../../lib/store/regras.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Seg, toast } from "../../lib/ui/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";

interface ChaveMin { provedor: C.ProvedorIa; ativo: boolean; modelos: { id: string; familia: string }[] }
type Esf = C.Esforco | "";
const ESFORCOS: [Esf, string][] = [["", "Padrão"], ["baixo", "Baixo"], ["medio", "Médio"], ["alto", "Alto"]];
const lerPrefs = () => ((S.profile as { iaPedidos?: Partial<Record<TipoPedidoIa, PrefPedidoIa>> }).iaPedidos ?? {});

const modelosDe = (lista: ChaveMin[]) => {
  const modelos: ModelosDasChaves = {};
  for (const k of lista) modelos[k.provedor] = [...(modelos[k.provedor] ?? []), ...k.modelos.map((m) => m.id)];
  return modelos;
};
const gravar = (lista: ChaveMin[], t: TipoPedidoIa, nova: PrefPedidoIa | null) => {
  if (nova) {
    const r = validarPrefPedidoIa(nova, SERVER ? modelosDe(lista) : undefined);
    if (!r.ok) { toast("Essa escolha não vale mais para as suas chaves.", "erro"); return; }
    nova = r.valor;
  }
  const p = S.profile as { iaPedidos?: Record<string, PrefPedidoIa> };
  const mapa = { ...(p.iaPedidos ?? {}) };
  if (nova) mapa[t] = nova; else delete mapa[t];
  if (Object.keys(mapa).length) p.iaPedidos = mapa; else delete p.iaPedidos;
  profileChanged(); commit();
};
const escolherModelo = (lista: ChaveMin[], t: TipoPedidoIa, v: string) => {
  const atual = lerPrefs()[t] ?? {};
  const [prov, ...resto] = v.split("|");
  const modelo = resto.join("|");
  const proximo: PrefPedidoIa = v ? { provedor: prov as C.ProvedorIa, modelo, ...(atual.esforco ? { esforco: atual.esforco } : {}) } : { ...(atual.esforco ? { esforco: atual.esforco } : {}) };
  gravar(lista, t, proximo.modelo || proximo.esforco ? proximo : null);
};
const escolherEsforco = (lista: ChaveMin[], t: TipoPedidoIa, e: Esf) => {
  const atual = lerPrefs()[t] ?? {};
  const proximo: PrefPedidoIa = { ...(atual.modelo ? { provedor: atual.provedor, modelo: atual.modelo } : {}), ...(e ? { esforco: e } : {}) };
  gravar(lista, t, proximo.modelo || proximo.esforco ? proximo : null);
};
const NOME_ESF: Record<string, string> = { baixo: "Baixo", medio: "Médio", alto: "Alto" };
/** O valor atual à direita da linha: "Padrão" ou "modelo · esforço". */
const resumoPref = (p: PrefPedidoIa | undefined) => {
  const partes = [p?.modelo, p?.esforco ? NOME_ESF[p.esforco] : null].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Padrão";
};

/** A folha de um tipo de pedido: o modelo (só os das chaves ativas) e o esforço. Relê o perfil a cada escolha. */
export function FolhaPedido({ t, lista }: { t: TipoPedidoIa; lista: ChaveMin[] }) {
  const [, re] = useState(0);
  const pref = lerPrefs()[t] ?? {};
  const valor = pref.provedor && pref.modelo ? `${pref.provedor}|${pref.modelo}` : "";
  const naLista = !valor || lista.some((k) => k.provedor === pref.provedor && k.modelos.some((m) => m.id === pref.modelo));
  const selId = `av-m-${t}`;
  return <><SheetHead kicker="Avançado" title={ROTULO_PEDIDO_IA[t].nm} />
    <div class="sia-av-tipo">
      <p class="small sub">{ROTULO_PEDIDO_IA[t].desc}</p>
      {(lista.length > 0 || valor) && <><label class="f" for={selId}>Modelo</label>
        <select id={selId} class="input" value={valor} onChange={(e) => { escolherModelo(lista, t, (e.currentTarget as HTMLSelectElement).value); re((n) => n + 1); }}>
          <option value="">Padrão da chave</option>
          {!naLista && <option value={valor}>{pref.modelo} (a chave não acessa mais)</option>}
          {C.PROVEDORES_IA.filter((p) => lista.some((k) => k.provedor === p)).map((p) => <optgroup key={p} label={C.NOME_PROVEDOR[p]}>
            {[...new Map(lista.filter((k) => k.provedor === p).flatMap((k) => k.modelos).map((m) => [m.id, m])).values()].map((m) => <option key={m.id} value={`${p}|${m.id}`}>{m.familia} · {m.id}</option>)}
          </optgroup>)}
        </select></>}
      {!lista.length && !valor && <p class="small sub">{SERVER ? "Sem chave de API ativa não há modelo para escolher. O esforço você já pode ajustar." : "Na demonstração não há chaves. O esforço você já pode ajustar."}</p>}
      <span class="f">Esforço</span>
      <Seg<Esf> opts={ESFORCOS} value={pref.esforco ?? ""} label={`Esforço de ${ROTULO_PEDIDO_IA[t].nm}`} onPick={(v) => { escolherEsforco(lista, t, v); re((n) => n + 1); }} />
      <Botao v="pri" grande cheio onClick={() => closeSheet()}>Pronto</Botao>
    </div></>;
}

export default function Avancado() {
  const [chaves, setChaves] = useState<ChaveMin[] | null>(SERVER ? null : []);
  const [erro, setErro] = useState("");
  const [, redesenhar] = useState(0);
  useEffect(() => {
    if (!SERVER) return;
    api<{ chaves: ChaveMin[] }>("GET", "/api/account/chaves").then((r) => setChaves(r.chaves.filter((k) => k.ativo))).catch(() => { setChaves([]); setErro("Não deu para carregar os modelos das suas chaves."); });
  }, []);
  const lista = chaves ?? [];
  const prefs = lerPrefs();
  return <div class="sia-av">
    {erro && <p class="note warn small" role="alert">{erro}</p>}
    {!chaves ? <p class="small sub" aria-busy="true">Carregando…</p> : <section class="sia-grupo" aria-labelledby="av-tit"><p class="kicker" id="av-tit">Modelo por tipo de pedido</p>
      <Cartao vidro cls="linhas">{TIPOS_PEDIDO_IA.map((t) =>
        <Linha key={t} icone="spark" titulo={ROTULO_PEDIDO_IA[t].nm} sub={ROTULO_PEDIDO_IA[t].desc} valor={resumoPref(prefs[t])}
          onClick={() => openSheet(() => <FolhaPedido t={t} lista={lista} />, () => redesenhar((n) => n + 1))} />)}
      </Cartao>
      <p class="tiny sub sia-nota">Só vale para o Chat do Ciclo com chave. No conector, quem escolhe o modelo é a sua IA. Por padrão, cada pedido usa o modelo e o esforço que você definiu na chave.</p>
    </section>}
  </div>;
}
