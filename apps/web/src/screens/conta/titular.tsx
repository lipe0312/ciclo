// #619 Direitos do titular (docs/18 §3): "O que o app guarda de mim", "Quem recebe seus dados", apagar uma categoria e Meus pedidos.
// Categorias, textos e estados vêm do core (titular.ts); contagens e o que está ligado, do servidor (GET /api/titular/dados). Nada aqui
// diz que algo foi apagado antes de o pedido estar `comprovado`. Rotas: #conta/dados/{guarda,recebe,pedidos,guarda/<categoria>}.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api, flush, perfilDaConta } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { comFaceId } from "../entrar/webauthn.ts";
import { Sub, dia } from "./comum.tsx";
import { Grupo } from "./grupo.tsx";
import { Exportar } from "./dados.tsx";
import { limparCopias } from "./limpar-aparelho.ts";
import { AvisoFalha, Canal, Codigo, Palavra, enviar, falhaDe, type Falha } from "./titular-comum.tsx";

type Pedido = C.PedidoNaTela & { id: string; codigo: string | null };
export interface Dados {
  categorias: Record<C.Categoria, { registros: number; fora: boolean }>;
  recebe: { google: boolean; chaves: C.ProvedorIa[]; iaConectada: boolean; avisos: boolean; espelho: boolean; iaDoApp: C.ProvedorIa[] };
}

/** Leitura com os três estados: carregando, sem conexão e erro (nunca zeros no lugar do que não veio). */
function useLeitura<T>(caminho: string) {
  const [st, setSt] = useState<{ dados?: T; falha?: "offline" | "erro"; msg?: string; parada?: boolean }>({});
  const ler = () => {
    setSt((s) => ({ dados: s.dados }));
    return api<T>("GET", caminho).then((dados) => setSt({ dados }), (e) => {
      const x = e instanceof HttpError ? e : null;
      setSt({ falha: x ? "erro" : "offline", msg: x?.message,
        parada: x?.status === 423 && /^conta_(em_carencia|bloqueada)$/.test((x.data as { code?: string } | null)?.code ?? "") });
    });
  };
  useEffect(() => { void ler(); }, []);
  return { ...st, ler };
}

function Falhou({ l }: { l: { falha?: "offline" | "erro"; msg?: string; parada?: boolean; ler: () => void } }) {
  if (l.parada) return <Estado tipo="erro" acao={{ label: "Ver pedido / Desfazer", href: "#conta/dados/pedidos" }}>A conta está marcada para ser apagada ou bloqueada. Enquanto isso, esta tela não abre.</Estado>;
  return <>
    <Estado tipo={l.falha === "offline" ? "offline" : "erro"} acao={{ label: "Tentar de novo", onClick: () => void l.ler() }}>
      {l.falha === "offline" ? "Não consegui carregar. Quando o sinal voltar, tente de novo." : `Não consegui carregar. ${l.msg ?? ""}`}</Estado>
    <Canal />
  </>;
}

const plural = (n: number) => (n === 1 ? "1 registro" : `${n} registros`);
export const contagem = (x: { registros: number; fora: boolean }) =>
  x.registros ? plural(x.registros) + (x.fora ? " e dados em outras partes do app" : "") : x.fora ? "só dados em outras partes do app" : "nada guardado";

const Ficha = ({ f }: { f: Omit<C.FichaCategoria, "efeito" | "base"> & { base?: string; dados?: typeof C.FICHA_SO_DA_CONTA.dados } }) => <dl class="ti-ficha small">
  <dt>Para quê</dt><dd>{f.finalidade}</dd>{f.base && <><dt>Base legal</dt><dd>{f.base}</dd></>}
  {f.dados && <><dt>O que fica aqui e a base legal</dt><dd><ul class="ti-lista">{f.dados.map((d) => <li key={d.nome}>{d.nome}. <span class="sub">{d.base}.</span></li>)}</ul></dd></>}
  <dt>Quem guarda</dt><dd>{f.operador}</dd><dt>Por quanto tempo</dt><dd>{f.prazo}</dd>
</dl>;

function Guarda({ admin }: { admin: boolean }) {
  const l = useLeitura<Dados>("/api/titular/dados");
  return <Sub titulo="O que o app guarda de mim" sub="Sim, tratamos dados seus. Toque numa categoria para ver o motivo e apagar.">
    {l.falha ? <Falhou l={l} /> : !l.dados ? <Esqueleto forma="cartao" linhas={4} /> : <div class="aj">
      <Cartao vidro cls="linhas">
        {C.CATEGORIAS.map((c) => <details key={c} class="ti-cat">
          <summary><span><b>{C.FICHA_DA_CATEGORIA[c].nome}</b><small class="sub num">{contagem(l.dados!.categorias[c])}</small></span></summary>
          <Ficha f={C.FICHA_DA_CATEGORIA[c]} />
          {!admin && <Botao v="texto" href={`#conta/dados/guarda/${c}`}><Icon id="trash-2" />Apagar {C.FICHA_DA_CATEGORIA[c].nome}</Botao>}
        </details>)}
        <details class="ti-cat">
          <summary><span><b>{C.FICHA_SO_DA_CONTA.nome}</b><small class="sub">sai só com a conta</small></span></summary>
          <Ficha f={C.FICHA_SO_DA_CONTA} />
          <Botao v="texto" href="#conta/dados">Apagar minha conta</Botao>
        </details>
      </Cartao>
      <Cartao tag="section" cls="conta-sec" aria-label="Exportar"><Exportar /></Cartao>
    </div>}
  </Sub>;
}

interface Quem { nome: string; para: string }
function quemRecebe(r: Dados["recebe"]): { sempre: Quem[]; ligou: Quem[]; app: Quem[] } {
  return {
    sempre: [{ nome: "Cloudflare", para: "Hospeda o app, o banco e os arquivos. Servidores fora do Brasil." }],
    ligou: [
      ...(r.google ? [{ nome: "Google", para: "Confirma quem você é quando entra com o Google." }] : []),
      ...r.chaves.map((p) => ({ nome: C.NOME_PROVEDOR[p], para: "Chave sua: o que você pede à IA vai para este provedor." })),
      ...(r.iaConectada ? [{ nome: "IA conectada ao Myko Health", para: "O que a sua IA lê passa pelo provedor dela." }] : []),
      ...(r.avisos ? [{ nome: "Serviço de notificação do aparelho", para: "Apple, Google ou Mozilla entregam os lembretes que você ligou." }] : []),
      ...(r.espelho ? [{ nome: "Ambiente de teste do app", para: "Cópia sem nome nem e-mail, na Cloudflare, para ensaiar o app com os seus números." }] : []),
    ],
    app: r.iaDoApp.map((n) => ({ nome: `IA do app (${C.NOME_PROVEDOR[n]})`, para: n === "openai"
      ? "Pode receber o texto de um alimento e dados de treino e saúde, para estimar porção ou montar treino."
      : "Recebe o texto de um alimento, para estimar a porção." })),
  };
}
/** Só recebem quando a pessoa usa o recurso: não há o que ligar antes. */
const AO_USAR: Quem[] = [
  { nome: "Open Food Facts", para: "O texto do alimento, sem a sua conta, quando ele não está na tabela do app." },
  { nome: "OpenStreetMap", para: "O que você busca ao procurar uma academia ou abrir o mapa." },
  { nome: "Seu navegador (ditado)", para: "Ao tocar no microfone, o fabricante dele pode receber o áudio. O app não guarda o áudio." },
];

const Lista = ({ titulo, itens, nota, vazio }: { titulo: string; itens: Quem[]; nota?: string; vazio?: string }) => <Grupo titulo={titulo} nota={nota}>
  {itens.length ? itens.map((q) => <Linha key={q.nome} alta titulo={q.nome} sub={q.para} />) : <Linha alta icone="check" titulo={vazio ?? "Ninguém"} />}
</Grupo>;

function Recebe() {
  const l = useLeitura<Dados>("/api/titular/dados");
  const q = l.dados && quemRecebe(l.dados.recebe);
  return <Sub titulo="Quem recebe seus dados" sub="Só o que está ligado nesta conta.">
    {l.falha ? <Falhou l={l} /> : !q ? <Esqueleto forma="cartao" linhas={3} /> : <div class="aj">
      <Lista titulo="Sempre" itens={q.sempre} />
      <Lista titulo="Você ligou" itens={q.ligou} vazio="Você não ligou nenhum outro serviço"
        nota="O que o provedor já recebeu fica com ele, pelas regras dele: o app não consegue apagar lá." />
      <Grupo titulo="Para desligar">
        <Linha href="#conta/ia" icone="chat" titulo="Sua IA" sub="Chaves e conector" />
        <Linha href="#conta/seguranca" icone="key" titulo="Segurança" sub="Entrar com o Google" />
      </Grupo>
      {!!q.app.length && <Lista titulo="Ligado no app" itens={q.app} />}
      <Lista titulo="Só quando você usa" itens={AO_USAR} nota="Órgãos públicos: nenhum, salvo ordem legal." />
      <Canal />
    </div>}
  </Sub>;
}

function Apagar({ categoria, admin }: { categoria: C.Categoria; admin: boolean }) {
  const f = C.FICHA_DA_CATEGORIA[categoria], l = useLeitura<Dados>("/api/titular/dados");
  const [palavra, setPalavra] = useState("");
  const [busy, setBusy] = useState(false);
  const [falha, setFalha] = useState<Falha | null>(null);
  const confere = C.palavraConfere(palavra);
  const depois = (conta: string | null) => { limparCopias(categoria, conta); location.hash = "#conta/dados/pedidos"; location.reload(); };

  const apagar = async () => {
    if (busy || !confere) return;
    setFalha(null); setBusy(true);
    const conta = perfilDaConta.atual(), marca = { incerto: false };
    try {
      await flush().catch(() => {}); // o que está na fila sai antes: assim o apagar leva também
      const { pedido } = await api<{ pedido: Pedido }>("POST", "/api/titular/pedidos", { tipo: "eliminar_categoria", categoria }, undefined, conta);
      await comFaceId(() => enviar(() => api("POST", `/api/titular/pedidos/${pedido.id}/confirmar`, { palavra }, undefined, conta), marca));
      depois(conta); // o estado de verdade aparece em Meus pedidos, já com tudo recarregado
    } catch (e) {
      // já confirmado (outra aba) ou sem saber se chegou: o aparelho não pode devolver o que talvez esteja apagado
      const confirmado = e instanceof HttpError && (e.data as { code?: string } | null)?.code === "pedido_ja_confirmado";
      if (confirmado) return depois(conta);
      if (marca.incerto) limparCopias(categoria, conta);
      setFalha(falhaDe(e, "apagar", marca.incerto));
      setBusy(false);
    }
  };

  if (l.parada) return <Sub titulo={`Apagar ${f.nome}`}><Falhou l={l} /></Sub>;
  return <Sub titulo={`Apagar ${f.nome}`} sub="Leia antes de confirmar.">
    <div class="aj dd">
      <Cartao tag="section" cls="conta-sec" aria-label="O que sai">
        <h2>O que sai</h2>
        <p>{f.efeito}</p>
        <p class="small sub num" role="status">{l.falha ? "Não consegui contar os registros agora." : l.dados ? `Hoje: ${contagem(l.dados.categorias[categoria])}.` : "Contando…"}</p>
        {C.AVISOS_DA_CATEGORIA[categoria].length > 0 && <>
          <h3>O que pode ficar em cópias</h3>
          <ul class="ti-lista small">{C.AVISOS_DA_CATEGORIA[categoria].map((a) => <li key={a}>{a}</li>)}</ul>
        </>}
        {C.FICA_NO_CADASTRO[categoria] && <>
          <h3>O que fica</h3>
          <p class="small">{C.FICA_NO_CADASTRO[categoria]}</p>
          <Botao v="texto" href="#conta/perfil">Abrir Nome e dados</Botao>
        </>}
        <div class="note warn"><Icon id="warn" /><span>Não tem volta nem prazo para desfazer. Sai o que existe agora; o resto fica. A cópia de segurança some em até {C.DIAS_TIME_TRAVEL} dias.</span></div>
      </Cartao>
      <Cartao tag="section" cls="conta-sec" aria-label="Exportar antes">
        <h2>Exportar antes</h2>
        <p class="small sub">Depois de apagar, não dá para recuperar. Baixe uma cópia se quiser guardar.</p>
        <Exportar admin={admin} />
      </Cartao>
      <Cartao tag="section" cls="conta-sec dd-perigo" aria-label="Confirmar">
        <form class="ti-form" onSubmit={(e) => { e.preventDefault(); void apagar(); }}>
          <Palavra id="ap-cat-palavra" valor={palavra} mudar={setPalavra} />
          {falha && <AvisoFalha f={falha} />}
          <Botao v="perigo" cls="full" type="submit" disabled={busy} motivo={!confere && "Digite apagar para confirmar."}><Icon id="trash-2" />{busy ? "Enviando…" : `Apagar ${f.nome}`}</Botao>
          <p class="small sub">Vamos pedir o Face ID (passkey).</p>
          <Botao v="texto" cheio href="#conta/dados/guarda">Cancelar</Botao>
        </form>
      </Cartao>
    </div>
  </Sub>;
}

const ICONE = { ok: "check", info: "info", warn: "warn", bad: "warn" } as const;
/** Encerrados têm só o dia (§4.4); os vivos, data e hora. */
const Datas = ({ p }: { p: Pedido }) => <dl class="ti-ficha small">
  <dt>Pedido em</dt><dd>{dia(p.criadoEm)}</dd>
  {p.confirmadoEm != null && <><dt>Confirmado em</dt><dd>{dia(p.confirmadoEm)}</dd></>}
  {p.estado === "em_carencia" && p.executarEm != null && <><dt>Apaga em</dt><dd>{C.diaHora(p.executarEm)}</dd></>}
  {p.encerradoEm != null && <><dt>Encerrado em</dt><dd>{dia(p.encerradoEm)}</dd></>}
</dl>;

function UmPedido({ p, desfazer, busy, atualizar }: { p: Pedido; desfazer: () => void; busy: boolean; atualizar: () => void }) {
  const t = C.textoDoPedido(p, Date.now());
  const falta = p.estado === "aguardando_confirmacao", refazer = p.categoria && (p.estado === "falhou" || p.estado === "expirado");
  return <Cartao tag="section" cls={`conta-sec ti-pedido ti-${t.tom}`} aria-label={C.tituloDoPedido(p)}>
    <h2>{C.tituloDoPedido(p)}</h2>
    <p class="ti-estado"><Icon id={ICONE[t.tom]} /><b>{t.rotulo}</b></p>
    <p class="small">{t.texto}</p>
    <Datas p={p} />
    {p.estado === "em_carencia" && <>
      {p.codigo && <Codigo codigo={p.codigo} />}
      <Botao v="pri" grande cheio disabled={busy} onClick={desfazer}><Icon id="back" />{busy ? "Desfazendo…" : "Desfazer: manter minha conta"}</Botao>
    </>}
    {(p.estado === "executando" || p.estado === "executado") && <Botao cheio onClick={atualizar}>Atualizar</Botao>}
    {falta && <Botao v="pri" cheio href={p.categoria ? `#conta/dados/guarda/${p.categoria}` : "#conta/dados"}>Confirmar agora</Botao>}
    {refazer && <Botao cheio href={`#conta/dados/guarda/${p.categoria}`}>Pedir de novo</Botao>}
    {p.estado === "falhou" && <Canal />}
  </Cartao>;
}

function Pedidos() {
  const l = useLeitura<{ pedidos: Pedido[] }>("/api/titular/pedidos");
  // a conta que abriu a tela: se outra aba entrar em outra, a resposta de /api/account deixa de valer para este pedido
  const aberta = useRef<string>();
  useEffect(() => { api<{ account?: { id?: string } }>("GET", "/api/account").then((c) => { aberta.current = c?.account?.id; }, () => {}); }, []);
  const [busy, setBusy] = useState(false);
  const [falha, setFalha] = useState<(Falha & { pedido: Pedido }) | null>(null);
  const [desfeito, setDesfeito] = useState<Pedido | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (desfeito) titulo.current?.focus(); }, [desfeito]);

  const desfazer = async (p: Pedido) => {
    if (busy) return;
    setFalha(null); setBusy(true);
    const marca = { incerto: false };
    try {
      const r = await comFaceId(() => enviar(() => api<{ pedido: Pedido }>("POST", `/api/titular/pedidos/${p.id}/desfazer`, {}), marca));
      setDesfeito(r.pedido);
    } catch (e) {
      // resposta perdida: quem diz se desfez é a conta no servidor (sem data de exclusão = desfeito)
      const c = marca.incerto ? await api<{ account?: { id?: string }; carenciaAte?: number }>("GET", "/api/account").catch(() => null) : null;
      const dono = aberta.current ?? perfilDaConta.atual();
      if (dono && c?.account?.id === dono && c.carenciaAte == null) setDesfeito(p);
      else { setFalha({ ...falhaDe(e, "desfazer", marca.incerto), pedido: p }); void l.ler(); }
    }
    setBusy(false);
  };

  if (desfeito) return <Sub titulo="Meus pedidos">
    <Cartao tag="section" cls="conta-sec ti-pedido" aria-label="Pedido desfeito">
      <h2 ref={titulo} tabIndex={-1}>Pedido desfeito</h2>
      <p>Nada foi apagado. A conta voltou ao normal.</p>
      {desfeito.codigo && <><p class="small sub">Guarde o código: o pedido sai desta lista, e é com ele que se confere depois.</p><Codigo codigo={desfeito.codigo} /></>}
      <Botao v="pri" grande cheio onClick={() => { location.hash = "#hoje"; location.reload(); }}>Voltar ao app</Botao>
    </Cartao>
  </Sub>;

  return <Sub titulo="Meus pedidos" sub="O que você pediu para apagar e em que pé está.">
    {falha && <AvisoFalha f={falha} />}
    {falha?.codigo === "tente_de_novo" && <Botao v="pri" cheio disabled={busy} onClick={() => void desfazer(falha.pedido)}>Tentar de novo</Botao>}
    {l.falha ? <Falhou l={l} /> : !l.dados ? <Esqueleto forma="cartao" linhas={3} />
      : !l.dados.pedidos.length ? <Estado tipo="vazio" titulo="Nenhum pedido" acao={{ label: "Voltar para Seus dados", href: "#conta/dados" }}>Quando você pedir para apagar algo, o andamento aparece aqui.</Estado>
      : <div class="aj">{l.dados.pedidos.map((p) => <UmPedido key={p.id} p={p} busy={busy} desfazer={() => void desfazer(p)} atualizar={() => void l.ler()} />)}</div>}
  </Sub>;
}

/** `parte` = o que vem depois de #conta/dados. */
export function Titular({ parte, categoria, admin = false }: { parte: string; categoria?: string; admin?: boolean }) {
  const raiz = useRef<HTMLDivElement>(null), rota = `${parte}/${categoria ?? ""}`;
  // tela nova: o foco vai para o título (leitor de tela e teclado)
  useEffect(() => {
    const h = raiz.current?.querySelector?.("h1");
    h?.setAttribute("tabindex", "-1"); h?.focus({ preventScroll: true });
  }, [rota]);
  const cat = parte === "guarda" ? C.CATEGORIAS.find((c) => c === categoria) : undefined; // #conta/dados/guarda/<categoria> = apagar
  return <div ref={raiz}>
    {cat && !admin ? <Apagar key={cat} categoria={cat} admin={admin} />
      : parte === "recebe" ? <Recebe key="recebe" />
      : parte === "pedidos" ? <Pedidos key="pedidos" />
      : <Guarda key="guarda" admin={admin} />}
  </div>;
}
