// #133 Perfil → Sua IA (#perfil/ia): uma tela só, no lugar de "Conectar Chat" e "Chaves de IA". As mesmas 2 escolhas dos
// Primeiros passos (editáveis), o status (estadoIA do core), o guia de cada caminho, as conexões do conector e as chaves
// de API (cofre da #88). Mudar a IA não apaga conexão nem chave: ficam como "não é a principal", com Revogar.
// #140 Avançado: modelo e esforço por tipo de pedido (avancado.tsx, em chunk à parte).
// #388 (D-06 Parte B) O título vira seletor ("Sua IA · Conectar ⌄", lib/ui/titulo-seletor.tsx) com 3 vistas na rota: Conectar (#perfil/ia),
// Chaves de API (#perfil/ia/chaves) e Avançado (#perfil/ia/avancado). Conectar: estado, "Mande para a sua IA" (URL do MCP + Copiar)
// e a lista das IAs com o plano mínimo de cada uma (vem de ia.ts); cada linha abre o guia numa folha.
import type { ComponentType } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { S, commit, perfilSync, rascunhoPP } from "../../lib/store/index.ts";
import { profileChanged } from "../../lib/store/regras.ts";
import { SERVER } from "../../lib/api/index.ts";
import { patchPerfilConfirmado } from "../../lib/api/perfil.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { SheetHead, closeSheet, isSheetOpen, openSheet } from "../../lib/folha/index.tsx";
import { antesDeSair, parse, replace } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { ComoUsa, EscolhaIa } from "../../lib/sua-ia/escolha.tsx";
import { abrirGuiaIa, copiar, urlConector } from "../../lib/sua-ia/guia.tsx";
import { recarregarContaIa, useEstadoIa } from "../../lib/sua-ia/estado.ts";
import type { ContaIa } from "../../lib/sua-ia/estado.ts";
import "../../lib/sua-ia/sua-ia.css";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { TituloSeletor } from "../../lib/ui/titulo-seletor.tsx";

type Vista = "conectar" | "chaves" | "avancado";
const VISTAS: { id: Vista; rotulo: string; hash: string }[] = [
  { id: "conectar", rotulo: "Conectar", hash: "#perfil/ia" }, { id: "chaves", rotulo: "Chaves de API", hash: "#perfil/ia/chaves" }, { id: "avancado", rotulo: "Avançado", hash: "#perfil/ia/avancado" },
];
const IAS_LISTA: C.IaId[] = [...C.IAS_CARD, "outra"];

/** O estado de cima: conectado ou não (ícone + palavra, nunca só a cor). */
function EstadoConexao({ e }: { e: ReturnType<typeof useEstadoIa> }) {
  if (!e) return <Cartao cls="sia-estado"><p class="small sub" aria-busy="true">Carregando…</p></Cartao>;
  const { conta, estado } = e;
  const [dica, titulo, texto]: ["feito" | "atencao" | "falta", string, string] =
    conta.conector === "ativo" ? ["feito", "Conectado: a sua IA já chamou o Ciclo", "A IA lê o resumo e pode montar a semana; apagar continua só no app."]
    : conta.conector === "pendente" ? ["atencao", "Falta a sua IA chamar o Ciclo", "Depois de adicionar o conector, faça o pedido de teste na sua IA."]
    : conta.conector === "expirado" ? ["atencao", "A conexão expirou", "Mande de novo para a sua IA conectar."]
    : estado.estado === "chave" || estado.estado === "ambos" ? ["feito", "Chave de API ligada", "O Chat do Ciclo usa a sua chave. Veja e troque em Chaves de API."]
    : ["falta", "Nenhuma IA conectada ainda", "Sem IA, o app funciona com o algoritmo. Com uma, ela lê o seu resumo e ajusta a semana com você."];
  return <Cartao cls="sia-estado"><Dica estado={dica} role="status">{titulo}</Dica><p class="small sub">{texto}</p></Cartao>;
}

/** O cartão "Mande para a sua IA": a URL do MCP com Copiar e o botão que abre a IA com a mensagem pronta (ou copia a mensagem). */
function MandeParaIa({ conectado, secundario }: { conectado: boolean; secundario: boolean }) {
  const url = urlConector();
  const mandar = () => {
    const alvo = C.iaParaMandar(S.profile.ia), msg = C.mensagemMandarIa(url);
    const abre = C.linkAbrirIa(alvo, msg), app = abre ?? C.linkAbrirApp(alvo);
    if (app) window.open(app, "_blank", "noopener,noreferrer");
    if (abre) toast(`Abrindo o ${C.PROVEDORES_IA_APP[alvo].nome} com a mensagem pronta`);
    else void copiar(msg, `Mensagem copiada: cole no ${C.PROVEDORES_IA_APP[alvo].nome}`);
  };
  return <Cartao tag="section" cls="sia-mandar" aria-labelledby="sia-mande">
    <h2 id="sia-mande">Mande para a sua IA</h2>
    <p class="small sub">Abre a sua IA com o endereço do Ciclo e o pedido de teste já escritos. Lá, entre com o Face ID e toque em Permitir.</p>
    <div class="sia-campo-url"><span class="tiny sub" id="sia-url-rot">Endereço do conector (MCP)</span>
      <div class="sia-url"><code class="cx-url" aria-labelledby="sia-url-rot">{url}</code>
        <BotaoIcone icone="copy" rotulo="Copiar o endereço" onClick={() => copiar(url, "Endereço copiado")} /></div></div>
    {!SERVER && <p class="tiny sub">Na demonstração a URL é de exemplo e não conecta.</p>}
    <Botao v={conectado || secundario ? "sec" : "pri"} grande cheio onClick={mandar}><Icon id="send" />{conectado ? "Mandar de novo" : "Mande para a sua IA"}</Botao>
  </Cartao>;
}

/** O estado de um guia, na linha da IA (ícone + palavra). */
function StatusGuia({ caminho, conta }: { caminho: C.PassoIa; conta?: ContaIa }) {
  const feito = S.profile.iaGuia?.[caminho.guia]?.feitoEm;
  if (caminho.caminho === "chave") {
    const ativa = conta?.chaves.some((k) => k.ativo && k.provedor === caminho.provedorChave);
    return <Dica as="span" estado={ativa ? "feito" : "falta"}>{ativa ? "chave ativa" : "falta a chave"}</Dica>;
  }
  if (caminho.caminho === "conector") {
    if (conta?.conector === "ativo") return <Dica as="span" estado="feito">Conectado: o {caminho.nomeIa} já chamou o Ciclo</Dica>;
    if (feito) return <Dica as="span" estado="atencao">Você marcou como feito, mas o Ciclo ainda não recebeu chamada. Faça o pedido de teste.</Dica>;
  } else if (feito) return <Dica as="span" estado="feito">Guia concluído</Dica>;
  return <Dica as="span" estado="falta">Falta configurar · {caminho.minutos} min</Dica>;
}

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
    <div class="sia-acoes"><Botao v="pri" disabled={salvando} onClick={confirmar}>{salvando ? "Salvando…" : "Salvar"}</Botao>
      <Botao v="texto" disabled={salvando} onClick={descartar}>Descartar</Botao></div></>;
}

// #388 "Sua IA principal" abre uma folha com as duas escolhas (qual IA, como usa) e o salvar. O rascunho mora na tela (SuaIa); a folha
// lê o contexto atual daqui e redesenha quando a tela redesenha.
interface CtxEscolha { ia: () => C.PerfilIa | undefined; mudar: (ia: C.PerfilIa | null) => void; salvar: () => Promise<boolean>; descartar: () => void; salvando: boolean; erro: string; alterado: boolean; salvos: number }
let ctxEscolha: CtxEscolha | null = null;
const ouvintes = new Set<() => void>();
function FolhaEscolha() {
  const [, re] = useState(0);
  // layout effect: assina logo após montar (o useEffect espera o próximo quadro, e um toque antes disso perderia o aviso)
  useLayoutEffect(() => { const f = () => re((n) => n + 1); ouvintes.add(f); return () => { ouvintes.delete(f); }; }, []);
  const x = ctxEscolha;
  const inicio = useRef(x?.salvos ?? 0);
  useEffect(() => { if (x && x.salvos !== inicio.current) closeSheet(); });
  if (!x) return null;
  return <><SheetHead kicker="Sua IA" title="Qual IA você usa?" />
    <p class="small sub">Pode marcar mais de uma.</p>
    <fieldset class="sia-campo" disabled={x.salvando}><EscolhaIa valor={x.ia()} onChange={x.mudar} /></fieldset>
    {x.ia() && <><h3 class="sia-folha-h">Como você usa?</h3><fieldset class="sia-campo" disabled={x.salvando}><ComoUsa valor={x.ia()} onChange={x.mudar} /></fieldset></>}
    {x.erro && <p role="alert" class="small sia-erro">{x.erro}</p>}
    {x.alterado ? <div class="sia-acoes"><Botao v="pri" disabled={x.salvando} onClick={() => void x.salvar()}>{x.salvando ? "Salvando…" : "Salvar mudanças"}</Botao>
      <Botao v="texto" disabled={x.salvando} onClick={x.descartar}>Descartar</Botao></div>
      : <div class="sia-acoes"><Botao cheio onClick={() => closeSheet()}>Fechar</Botao></div>}
  </>;
}

// a rota vem do Perfil (um só useRoute por tela: cada um chama a guarda de saída)
export default function SuaIa({ route }: { route: Route }) {
  const e = useEstadoIa(true);
  const rascunho = useRef<C.PerfilIa | null>(null);
  const [iaEditada, setIaEditada] = useState<C.PerfilIa | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const envio = useRef<Promise<boolean> | null>(null);
  const [salvos, setSalvos] = useState(0); // conta os salvamentos: a folha das escolhas fecha quando salva
  const mudar = (ia: C.PerfilIa | null) => {
    rascunho.current = diferente(ia) ? ia : null;
    setIaEditada(rascunho.current);
    setErro("");
    // a folha das escolhas lê o rascunho (ref) na hora: não espera o efeito da tela (que num navegador sem foco demora)
    queueMicrotask(() => ouvintes.forEach((f) => f()));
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
        setSalvos((n) => n + 1);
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
  ctxEscolha = { ia: () => rascunho.current ?? S.profile.ia, mudar, salvar, descartar, salvando, erro, alterado, salvos };
  useLayoutEffect(() => { ouvintes.forEach((f) => f()); });
  const abrirEscolha = () => openSheet(() => <FolhaEscolha />);
  const vista: Vista = route.parts[1] === "chaves" ? "chaves" : route.parts[1] === "avancado" ? "avancado" : "conectar";
  const [Chaves, setChaves] = useState<ComponentType<{ demo?: boolean; inicial?: C.ProvedorIa }> | null>(null);
  const [inicial, setInicial] = useState<C.ProvedorIa | undefined>(undefined);
  // #140 o Avançado (modelo e esforço por tipo de pedido) e as chaves baixam só quando a pessoa abre a vista (orçamento de JS por tela)
  const [Avancado, setAvancado] = useState<ComponentType | null>(null);
  const [Conexoes, setConexoes] = useState<ComponentType<{ naoPrincipal?: boolean }> | null>(null);
  useEffect(() => {
    if (vista === "chaves" && !Chaves) import("../conta/chaves.tsx").then((m) => setChaves(() => m.Chaves)).catch(() => {});
    if (vista === "avancado" && !Avancado) import("./avancado.tsx").then((m) => setAvancado(() => m.default)).catch(() => {});
    if (vista === "avancado" && !Conexoes) import("../conta/conectar.tsx").then((m) => setConexoes(() => m.Conexoes)).catch(() => {});
  }, [vista]);
  useEffect(() => { if (vista !== "chaves") setInicial(undefined); }, [vista]);
  const irParaChave = (p: C.ProvedorIa) => { setInicial(p); replace(VISTAS[1].hash); };
  const ia = alterado ? iaEditada ?? undefined : S.profile.ia;
  const cs = C.caminhos(ia);
  const conector = e?.conta.conector ?? "nenhum";
  const usaConector = cs.some((p) => p.caminho === "conector") || conector !== "nenhum";
  const principal = C.principalIa(ia);
  // "Sua IA principal · <nome ou escolher>": a escolhida, a única marcada, "Sem IA" ou "escolher"
  const idPrincipal = ia ? ia.principal ?? (ia.usa.length === 1 ? ia.usa[0].provedor : null) : null;
  const nomePrincipal = idPrincipal ? C.nomeIa(ia!.usa.find((u) => u.provedor === idPrincipal)!) : ia && !ia.usa.length ? "Sem IA" : "escolher";
  // a linha de cada IA: os guias da escolha da pessoa, ou o caminho mais simples ("não sei") de quem ela ainda não marcou
  const guiasDe = (id: C.IaId): [C.PassoIa, ...C.PassoIa[]] | null => {
    const nome = ia?.usa.find((u) => u.provedor === id);
    const todos = nome ? cs : C.caminhos({ usa: [{ provedor: id, acesso: ["nao_sei"] }], principal: id });
    const meus = todos.filter((p) => p.ia === id || p.ia === "alternativa");
    return meus.length ? meus as [C.PassoIa, ...C.PassoIa[]] : null;
  };
  return <div class="sia">
    <TituloSeletor como="h1" cls="sia-tit" titulo="Sua IA" rotulo="Vistas da Sua IA" atual={vista} vistas={VISTAS}
      onEscolher={(id) => replace(VISTAS.find((v) => v.id === id)!.hash)} />
    <p class="sub sia-resumo">Qual IA lê o seu resumo e ajusta a semana com você.</p>

    {vista === "conectar" && <>
      <EstadoConexao e={e} />
      <MandeParaIa conectado={conector === "ativo"} secundario={alterado} />

      <section class="sia-grupo" aria-labelledby="sia-guias"><p class="kicker" id="sia-guias">Como conectar cada IA</p>
        <Cartao vidro cls="linhas sia-lista">
          {IAS_LISTA.map((id) => {
            const guias = guiasDe(id);
            const usa = ia?.usa.find((u) => u.provedor === id);
            const nome = usa ? C.nomeIa(usa) : C.PROVEDORES_IA_APP[id].nome;
            const proprios = guias?.filter((g) => g.ia === id) ?? [];
            return <Linha key={id} icone={id === "outra" ? "spark" : "chat"} titulo={<>{nome}{principal === id && ia && ia.usa.length > 1 && <span class="sub"> · principal</span>}</>}
              sub={`Plano mínimo: ${C.planoMinimoIa(id)}`} valor={`${(proprios[0] ?? guias?.[0])?.minutos ?? 2} min`} cls="sia-ia-linha" alta
              onClick={guias ? () => abrirGuiaIa(guias, `Como configurar o ${nome}`, irParaChave) : undefined}>
              {usa && proprios.length > 0 && <span class="sia-status">{proprios.map((g) => <StatusGuia key={g.guia} caminho={g} conta={e?.conta} />)}</span>}
            </Linha>;
          })}
        </Cartao>
        <p class="tiny sub sia-nota">Plano mínimo de cada uma pela tabela do app. Cada guia leva à página oficial: confira lá no dia.</p>
      </section>

      <Cartao vidro cls="linhas"><Linha icone="user" titulo="Sua IA principal" sub={C.resumoCaminho(ia)} valor={nomePrincipal} cls="sia-principal-linha" alta onClick={abrirEscolha} /></Cartao>
    </>}

    {vista === "chaves" && <div class="sia-chaves" id="chaves">
      {e && e.estado.chavesNaoPrincipais.length > 0 && <p class="tiny sub">Chaves que não são da sua IA principal continuam valendo; desative ou apague quando quiser.</p>}
      {Chaves ? <Chaves demo={!SERVER} inicial={inicial} /> : <p class="small sub" aria-busy="true">Carregando…</p>}
    </div>}

    {vista === "avancado" && <>
      {SERVER && usaConector && Conexoes && <Conexoes naoPrincipal={!!e?.estado.conectorNaoPrincipal && conector !== "nenhum"} />}
      {Avancado ? <Avancado /> : <p class="small sub" aria-busy="true">Carregando…</p>}
    </>}

    <p class="tiny sub sia-rodape"><Icon id="info" style="width:12px;height:12px" /> Dá para trocar a qualquer hora. Trocar a IA não apaga conexões nem chaves.</p>
    {alterado && <div class="sia-salvar" role="region" aria-label="Mudanças da Sua IA">
      {erro && <p role="alert" class="small sia-erro">{erro}</p>}
      <div class="sia-acoes"><Botao v="pri" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar mudanças"}</Botao>
        <Botao v="texto" disabled={salvando} onClick={descartar}>Descartar</Botao></div>
    </div>}
  </div>;
}
