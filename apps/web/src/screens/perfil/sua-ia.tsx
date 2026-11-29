// #133 Perfil → Sua IA (#perfil/ia): uma tela só, no lugar de "Conectar Chat" e "Chaves de IA". As mesmas 2 escolhas dos
// Primeiros passos (editáveis), o status (estadoIA do core), o guia de cada caminho, as conexões do conector e as chaves
// de API (cofre da #88). Mudar a IA não apaga conexão nem chave: ficam como "não é a principal", com Revogar.
// #140 Avançado (recolhido): modelo e esforço por tipo de pedido (avancado.tsx, em chunk à parte).
import type { ComponentType } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { S, commit, perfilSync, rascunhoPP } from "../../lib/store/index.ts";
import { profileChanged } from "../../lib/store/regras.ts";
import { SERVER } from "../../lib/api/index.ts";
import { patchPerfilConfirmado } from "../../lib/api/perfil.ts";
import { Card, Icon, toast } from "../../lib/ui/index.tsx";
import { SheetHead, closeSheet, isSheetOpen, openSheet } from "../../lib/folha/index.tsx";
import { antesDeSair, parse, replace } from "../../lib/roteador/index.ts";
import { ComoUsa, EscolhaIa } from "../../lib/sua-ia/escolha.tsx";
import { Guia } from "../../lib/sua-ia/guia.tsx";
import { recarregarContaIa, useEstadoIa } from "../../lib/sua-ia/estado.ts";
import { Conexoes } from "../conta/conectar.tsx";
import "../../lib/sua-ia/sua-ia.css";

const ESTADO_TXT: Record<C.EstadoIa["estado"], string> = { nenhum: "Nada configurado ainda", conector: "Conector ligado", chave: "Chave de API ligada", ambos: "Conector e chave de API ligados" };
const CONECTOR_TXT: Record<C.EstadoConector, [string, string]> = {
  ativo: ["conectado", "ok"], pendente: ["falta testar", "warn"], expirado: ["expirou: reconectar", "bad"], nenhum: ["falta configurar", ""],
};

function diferente(ia: C.PerfilIa | null) {
  if (!ia) return false;
  const validado = C.validarPerfilIa(ia);
  return !validado.ok || JSON.stringify(validado.valor) !== JSON.stringify(S.profile.ia);
}

function SalvarAoSair({ salvar, descartar }: { salvar: () => Promise<void>; descartar: () => void }) {
  const [salvando, setSalvando] = useState(false);
  async function confirmar() {
    setSalvando(true);
    await salvar();
  }
  return <><SheetHead kicker="Sua IA" title="Salvar as mudanças da Sua IA?" />
    <div class="sia-acoes"><button type="button" class="btn pri" disabled={salvando} onClick={confirmar}>{salvando ? "Salvando…" : "Salvar"}</button>
      <button type="button" class="btn ghost" disabled={salvando} onClick={descartar}>Descartar</button></div></>;
}

export default function SuaIa() {
  const e = useEstadoIa();
  const rascunho = useRef<C.PerfilIa | null>(null);
  const [iaEditada, setIaEditada] = useState<C.PerfilIa | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const envio = useRef<Promise<boolean> | null>(null);
  const mudar = (ia: C.PerfilIa | null) => {
    rascunho.current = diferente(ia) ? ia : null;
    setIaEditada(rascunho.current);
    setErro("");
  };
  const descartar = () => mudar(null);
  const salvar = async () => {
    if (envio.current) return envio.current;
    if (!diferente(rascunho.current)) return true;
    const v = C.validarPerfilIa(rascunho.current, { exigirPrincipal: true });
    if (!v.ok) {
      setErro(v.erros.find((m) => m === "Escolha qual é a principal") ?? "Confira as escolhas da Sua IA.");
      return false;
    }
    setSalvando(true);
    setErro("");
    envio.current = (async () => {
      try {
        // Confirmação explícita: espera a fila antiga e não coloca esta escolha na fila offline.
        if (SERVER) {
          await patchPerfilConfirmado({ ia: v.valor });
          rascunhoPP.remover("ia");
        }
        S.profile.ia = v.valor;
        perfilSync.revisaoIa++;
        profileChanged(false);
        descartar();
        commit();
        toast(SERVER ? "Sua IA foi salva" : "Alterações salvas na demonstração");
        void recarregarContaIa();
        return true;
      } catch {
        setErro("Não salvou. Tente de novo.");
        return false;
      }
    })();
    try { return await envio.current; }
    finally { envio.current = null; setSalvando(false); }
  };
  const alterado = diferente(iaEditada);
  useEffect(() => { if (iaEditada && !alterado) descartar(); }, [iaEditada, alterado]);
  useEffect(() => {
    const indiceRota = () => history.state?.cicloIdx as number | undefined;
    let indice = indiceRota();
    const perguntar = (seguir: () => void, ficar?: () => void) => {
      let aberta = true;
      const terminar = (ok: boolean) => { if (aberta) { if (ok) seguir(); closeSheet(); } };
      openSheet(() => <SalvarAoSair salvar={async () => terminar(await salvar())} descartar={() => { descartar(); terminar(true); }} />,
        () => { aberta = false; ficar?.(); });
    };
    const limpar = antesDeSair((origem, seguir) => {
      const destino = location.hash, rota = parse(destino), proximo = indiceRota();
      if (rota.screen === "perfil" && rota.parts[0] === "ia") { indice = proximo; return false; }
      if (rota.screen === "entrar" || !diferente(rascunho.current)) return false;
      const ficar = () => {
        if (location.hash !== destino) return;
        if (indice != null && proximo != null && indice !== proximo) history.go(indice - proximo);
        else replace(origem);
      };
      const avancar = () => { seguir(); ficarDepois = false; };
      let ficarDepois = true;
      if (envio.current) void envio.current.then((ok) => ok ? seguir() : ficar());
      else perguntar(avancar, () => { if (ficarDepois) ficar(); });
      return true;
    });
    const aba = () => { if (document.hidden && diferente(rascunho.current) && !envio.current && !isSheetOpen()) perguntar(() => {}); };
    document.addEventListener("visibilitychange", aba);
    return () => { limpar(); document.removeEventListener("visibilitychange", aba); };
  }, []);
  const [Chaves, setChaves] = useState<ComponentType<{ demo?: boolean; inicial?: C.ProvedorIa }> | null>(null);
  const [inicial, setInicial] = useState<C.ProvedorIa | undefined>(undefined);
  const chavesRef = useRef<HTMLDivElement>(null);
  // #140 o Avançado (modelo e esforço por tipo de pedido) baixa só quando a pessoa abre
  const [Avancado, setAvancado] = useState<ComponentType | null>(null);
  const abrirAvancado = (aberto: boolean) => { if (aberto && !Avancado) import("./avancado.tsx").then((m) => setAvancado(() => m.default)).catch(() => {}); };
  // as chaves em chunk à parte (orçamento de JS por tela)
  useEffect(() => { import("../conta/chaves.tsx").then((m) => setChaves(() => m.Chaves)).catch(() => {}); }, []);
  const irParaChave = (p: C.ProvedorIa) => { setInicial(p); (chavesRef.current as (HTMLElement & { scrollIntoView?: (o: object) => void }) | null)?.scrollIntoView?.({ block: "start" }); };
  const ia = alterado ? iaEditada ?? undefined : S.profile.ia;
  const cs = C.caminhos(ia);
  const conector = e?.conta.conector ?? "nenhum";
  const usaConector = cs.some((p) => p.caminho === "conector") || conector !== "nenhum";
  return <div class="sia">
    <p class="kicker">Perfil</p><h1>Sua IA</h1>
    <p class="sub sia-resumo">{C.resumoCaminho(ia)}</p>
    {e && <p class="small" role="status"><span class={`badge ${e.estado.estado === "nenhum" ? "" : "ok"}`}>{ESTADO_TXT[e.estado.estado]}</span></p>}

    <Card><h2>Qual IA você usa?</h2><p class="small sub">Pode marcar mais de uma.</p><fieldset class="sia-campo" disabled={salvando}><EscolhaIa valor={ia} onChange={mudar} /></fieldset></Card>
    {ia && <Card><h2>Como você usa?</h2><fieldset class="sia-campo" disabled={salvando}><ComoUsa valor={ia} onChange={mudar} /></fieldset></Card>}

    {cs.length > 0 && <section class="stack" aria-labelledby="sia-guias"><h2 id="sia-guias">Guia</h2>
      {cs.map((p) => <Card key={`${p.ia}-${p.guia}`}>
        <div class="row between wrapx sia-topo"><span class="small"><b>{p.nomeIa}</b>{p.principal && cs.length > 1 ? " · principal" : ""}</span>
          {p.caminho === "conector" && e && <span class={`badge ${CONECTOR_TXT[conector][1]}`}>{CONECTOR_TXT[conector][0]}</span>}
          {p.caminho === "chave" && e && <span class={`badge ${e.conta.chaves.some((k) => k.ativo && k.provedor === p.provedorChave) ? "ok" : ""}`}>
            {e.conta.chaves.some((k) => k.ativo && k.provedor === p.provedorChave) ? "chave ativa" : "falta a chave"}</span>}</div>
        <Guia passo={p} onChave={irParaChave} conectado={p.caminho === "conector" ? conector === "ativo" : undefined} />
      </Card>)}</section>}

    {SERVER && usaConector && <Conexoes naoPrincipal={!!e?.estado.conectorNaoPrincipal && conector !== "nenhum"} />}

    <div ref={chavesRef} class="sia-chaves" id="chaves">
      <h2>Chaves de API</h2>
      {e && e.estado.chavesNaoPrincipais.length > 0 && <p class="tiny sub">Chaves que não são da sua IA principal continuam valendo; desative ou apague quando quiser.</p>}
      {Chaves ? <Chaves demo={!SERVER} inicial={inicial} /> : <p class="small sub" aria-busy="true">Carregando…</p>}
    </div>

    <details class="cx-mais" onToggle={(e) => abrirAvancado((e.currentTarget as HTMLDetailsElement).open)}><summary>Avançado</summary>
      {Avancado ? <Avancado /> : <p class="small sub" aria-busy="true">Carregando…</p>}
    </details>
    <p class="tiny sub sia-rodape"><Icon id="info" style="width:12px;height:12px" /> Dá para trocar a qualquer hora. Trocar a IA não apaga conexões nem chaves.</p>
    {alterado && <div class="sia-salvar" role="region" aria-label="Mudanças da Sua IA">
      {erro && <p role="alert" class="small sia-erro">{erro}</p>}
      <div class="sia-acoes"><button type="button" class="btn pri" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar mudanças"}</button>
        <button type="button" class="btn ghost" disabled={salvando} onClick={descartar}>Descartar</button></div>
    </div>}
  </div>;
}
