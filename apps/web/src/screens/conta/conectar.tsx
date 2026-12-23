// #55/#133 Conexões do conector (MCP) da conta, dentro de Perfil → Sua IA: a lista (login pelo Face ID ou chave manual),
// com estado, último uso e Revogar; e o plano B (chave manual + cabeçalho) para a IA que não abre a tela do Ciclo.
// O guia de cada IA fica no core (GUIAS_IA). A chave do conector é da conta: a IA com ela só vê e altera os dados dela.
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { api } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { copiar, urlConector } from "../../lib/sua-ia/guia.tsx";
import { recarregarContaIa } from "../../lib/sua-ia/estado.ts";
import { comFaceId } from "../entrar/webauthn.ts";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { AvisoIaPropria, Autorizar, PedidoEnvio, useEnvio } from "../../lib/autorizacao/aviso.tsx";
import { recusou } from "../../lib/autorizacao/index.ts";

export interface Chave extends C.TokenInfo, C.EstadoToken { id: string; label: string; kind?: string }
interface Lista { tokens: Chave[]; max: number; ativos: number }

const dia = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" }) : "nunca");

function Campo({ rotulo, valor, oque }: { rotulo: string; valor: string; oque: string }) {
  return <div class="cn-campo"><span class="tiny sub">{rotulo}</span>
    <div class="cn-valor"><code class="mono">{valor}</code>
      <Botao onClick={() => copiar(valor, `${oque} copiado`)} aria-label={`Copiar ${oque}`}>Copiar</Botao></div></div>;
}

/** Conexões da conta. `naoPrincipal`: a principal da pessoa usa chave de API (a conexão continua, com Revogar). */
export function Conexoes({ naoPrincipal = false }: { naoPrincipal?: boolean }) {
  const [lista, setLista] = useState<Lista | null>(null);
  const [nova, setNova] = useState<{ id: string; token: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [erro, setErro] = useState("");
  const envio = useEnvio("ia_propria"); // #625 com o item em vigor, a conexão espera o aceite; antes disso, só o aviso do destino
  const load = async () => { setLista(await api<Lista>("GET", "/api/account/tokens")); void recarregarContaIa(); };
  useEffect(() => { load().catch(() => setErro("Não deu para carregar as conexões.")); }, []);
  const act = async (id: string, f: () => Promise<void>) => {
    setErro(""); setBusy(id);
    try { await f(); } catch (e) { setErro(textoDoErro(e, "Algo deu errado.")); } finally { setBusy(""); }
  };
  const gerar = () => act("gerar", async () => {
    const r = await comFaceId(() => api<{ id: string; token: string }>("POST", "/api/account/tokens", { label: "Chave manual" })); // #62: Face ID
    setNova({ id: r.id, token: r.token }); await load();
  });
  const revogar = (k: Chave) => act("r" + k.id, async () => {
    await api("DELETE", `/api/account/tokens/${encodeURIComponent(k.id)}`);
    if (nova?.id === k.id) setNova(null);
    toast("Conexão revogada: para na próxima chamada"); await load();
  });
  const visiveis = (lista?.tokens ?? []).filter((k) => k.estado !== "revogado");
  const cheio = !!lista && lista.ativos >= lista.max;
  return <Cartao tag="section" cls="conta-sec" aria-labelledby="sia-cx">
    <h2 id="sia-cx">Conexões do conector</h2>
    <p class="tiny sub">Conexão sem uso há {C.TOKEN_IDLE_DAYS} dias expira sozinha. Revogar corta na hora.{naoPrincipal ? " Não é a sua IA principal, mas continua funcionando." : ""}</p>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {envio && !envio.emVigor && <AvisoIaPropria s={envio} />}
    {envio?.estado === "sem_aceite" && (recusou(envio.aviso)
      ? <p class="small sub">Sem a sua autorização, a IA conectada não lê nem grava nada. <Autorizar pedido="ia_propria" /></p>
      : <PedidoEnvio aviso={envio.aviso} solto onRecusar={() => {}} />)}
    {lista && !visiveis.length && <p class="small sub">Nenhuma conexão ainda.</p>}
    <ul class="conta-list">{visiveis.map((k) => <li key={k.id}>
      <div><strong class="cn-rotulo">{k.label}</strong>
        {naoPrincipal && <Dica as="span" estado="info" cls="dica-ml">não é a principal</Dica>}
        {k.estado === "expirando" && <Dica as="span" estado="atencao" cls="dica-ml">expira em <span class="num">{k.diasRestantes}</span> d</Dica>}
        {k.estado === "expirado" && <Dica as="span" estado="atencao" cls="dica-ml">expirou: reconecte</Dica>}
        <p class="tiny sub">{k.kind === "oauth" ? "Login pelo Face ID" : "Chave manual"} · criada em {dia(k.createdAt)} · último uso {dia(k.lastUsedAt)}</p></div>
      <Botao disabled={!!busy} aria-label={`${k.estado === "expirado" ? "Remover" : "Revogar"} ${k.label}`} onClick={() => revogar(k)}>{k.estado === "expirado" ? "Remover" : "Revogar"}</Botao>
    </li>)}</ul>
    <details class="cx-mais"><summary>Plano B: chave manual</summary>
      <p class="small sub">Para a IA que não abre a tela do Ciclo: gere uma chave e preencha a URL e o cabeçalho no conector dela.</p>
      {nova ? <><Campo rotulo="URL do conector" valor={urlConector()} oque="URL" />
        <Campo rotulo="Cabeçalho" valor={C.cabecalhoAuth(nova.token)} oque="Cabeçalho" />
        <p class="tiny sub"><Icon id="warn" style="width:12px;height:12px;color:var(--warn)" /> Aparece só agora: no banco fica só uma impressão dela.</p></>
        : <Botao cheio disabled={!!busy || cheio} onClick={gerar}><Icon id="key" />{cheio ? `Máximo de ${lista?.max} chaves: revogue uma` : busy === "gerar" ? "Gerando…" : "Gerar chave manual"}</Botao>}
    </details>
  </Cartao>;
}
