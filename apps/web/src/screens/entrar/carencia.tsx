// #620 Conta parada (423 `conta_em_carencia` ou `conta_bloqueada` → #entrar?modo=carencia), para qualquer jeito de entrar: quando a
// conta sai (ou volta), por quê, desfazer ou liberar, exportar, o código de consulta e sair. Quem tem passkey confirma com ela. Entrar
// de novo com o Google desfaz só o que chegou pelo contato (também para quem perdeu a passkey); o que a pessoa confirmou no app pede a
// passkey, um código de recuperação ou o contato. O resto do app fica barrado no servidor.
// Tudo age só na conta exibida. Sem rede, só o aviso e o sair. Baixa só quando a conta está parada.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import * as C from "@ciclo/core";
import { HttpError, api, souContaEmRevisao } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { sair } from "../conta/comum.tsx";
import { exportHref } from "../conta/dados.tsx";
import { comFaceId, erroPasskey } from "./webauthn.ts";
import { linkGoogle } from "@ciclo/core/aviso-google"; // #642
import { AvisoGoogle } from "./aviso-google.tsx";

export interface PedidoConta { id: string; tipo: C.TipoPedido; estado: C.EstadoPedido; codigo: string | null; executarEm: number | null; /** #621 pelo contato e ainda sem resposta: não há data */ semData?: boolean; origem?: "app" | "canal"; recebidoEm?: number | null }
type Com = "agora" | "agora_google" | "passkey" | "google" | "canal";
interface Lista { pedidos: PedidoConta[]; desfazerCom?: Com; comGoogle?: boolean; bloqueadoAte?: number }
type Resta = "revisao" | "bloqueio" | "exclusao" | null;
/** Depois de desfazer: o uso só volta quando nada mais para a conta. */
const RESTA: Record<NonNullable<Resta>, string> = {
  revisao: "A conta segue em revisão por causa da idade informada, e o uso continua parado.",
  bloqueio: "A conta segue bloqueada a pedido. Continue para ver até quando e liberar.",
  exclusao: "Há outra exclusão marcada nesta conta. Continue para ver a data e desfazer.",
};
interface Estado { pedido: PedidoConta | null; bloqueadoAte: number | null; com: Com; comGoogle: boolean; id: string | null; dona: boolean; quem: string | null; contato: string | null }

/** O que está acontecendo, em título e frases. `volta` = ainda dá para desfazer (ou liberar). */
export function situacao(st: Pick<Estado, "pedido" | "bloqueadoAte">, agora: number): { titulo: string; frases: string[]; volta: boolean } | null {
  const p = st.pedido;
  if (!p) return !st.bloqueadoAte ? null : { volta: true, titulo: `Sua conta está bloqueada até ${C.diaHora(st.bloqueadoAte)}`, frases: [
    "O bloqueio foi pedido pelo nosso contato, em seu nome. Nada é apagado, e a conta volta sozinha nessa hora.", "Não foi você, ou mudou de ideia? Libere agora."] };
  if (p.estado === "falhou") return { volta: false, titulo: "A exclusão da sua conta não terminou", frases: ["A conta segue bloqueada e continuamos tentando. Fale com o contato abaixo para saber o que falta."] };
  if (p.estado !== "em_carencia") return { volta: false, titulo: "A exclusão da sua conta já começou", frases: ["Ela não tem mais volta."] };
  const dele = p.origem === "canal" ? [`Este pedido chegou pelo nosso contato${p.recebidoEm ? ` em ${C.dataCurtaRevisao(p.recebidoEm)}` : ""}, em seu nome. Não foi você? Desfaça agora: nada foi apagado.`] : [];
  if (p.semData) return { volta: true, titulo: "Pediram para apagar a sua conta", frases: [...dele, "Ainda não há data. A conta só sai 48 horas ou mais depois da nossa resposta no seu e-mail, e aí a data aparece aqui.", "Até lá o uso fica pausado. Depois, tudo sai sem volta: treinos, comida, diário, fotos e vídeos."] };
  if (p.executarEm == null || agora >= p.executarEm) return { volta: true, titulo: "O prazo para apagar a sua conta acabou", frases: [...dele, "A exclusão ainda não começou: dá para desfazer até ela começar."] };
  return { volta: true, titulo: `Sua conta será apagada em ${C.diaHora(p.executarEm)}`, frases: [...dele, "Até lá o uso fica pausado e nada é apagado. Depois, tudo sai sem volta: treinos, comida, diário, fotos e vídeos."] };
}

const codigoDe = (e: HttpError) => (e.data as { code?: string } | null)?.code;

export function Carencia({ volta }: { volta: string }) {
  const [st, setSt] = useState<Estado | null>(null);
  const [falha, setFalha] = useState<"" | "erro" | "sem_servidor" | "outra_conta">("");
  const [feito, setFeito] = useState<"" | "desfeito" | "liberada">("");
  const [resta, setResta] = useState<Resta>(null);
  const [erro, setErro] = useState("");
  const [deNovo, setDeNovo] = useState(false);
  const [busy, setBusy] = useState(false);
  const exibida = useRef<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  /** Sem sessão (acabou, ou a passkey usada foi removida): vai entrar de novo. Outro 401 (passkey não reconhecida) fica na tela. */
  const entrarDeNovo = (e: unknown) => {
    const c = e instanceof HttpError && e.status === 401 ? codigoDe(e) : undefined;
    if (c !== "entrar" && c !== "faceid") return false;
    location.hash = `#entrar?${c === "faceid" ? "modo=faceid&" : ""}volta=${encodeURIComponent(volta)}`; location.reload();
    return true;
  };
  const carregar = async () => {
    setFalha("");
    try {
      // a administração que entrou por código só lê os pedidos: sem /api/account, o aviso e o desfazer funcionam do mesmo jeito
      const [l, c, legal] = await Promise.all([api<Lista>("GET", "/api/titular/pedidos"),
        api<{ account?: { id?: string; email?: string | null; name?: string | null; role?: string } }>("GET", "/api/account").catch(() => null),
        api<{ controlador?: { email?: string | null } }>("GET", "/auth/legal").catch(() => null)]);
      const id = c?.account?.id ?? null;
      if (exibida.current && id !== exibida.current) return setFalha("outra_conta");
      exibida.current = id;
      setSt({ pedido: l.pedidos.find((p) => p.tipo === "eliminar_conta" && (C.ESTADOS_QUE_BLOQUEIAM as readonly string[]).includes(p.estado)) ?? null, bloqueadoAte: l.bloqueadoAte ?? null,
        com: l.desfazerCom ?? "passkey", comGoogle: !!l.comGoogle, id, dona: c?.account?.role === "owner", quem: c?.account?.email ?? c?.account?.name ?? null, contato: legal?.controlador?.email ?? null });
    } catch (e) {
      if (entrarDeNovo(e)) return;
      setFalha(souContaEmRevisao() ? "sem_servidor" : "erro"); // a marca do aparelho: o aviso aparece também sem rede
    }
  };
  useEffect(() => { void carregar(); }, []);
  useEffect(() => { if (st || falha) titulo.current?.focus(); }, [st, falha, feito]);
  const agir = async (f: () => Promise<void>) => {
    if (busy) return;
    setErro(""); setDeNovo(false); setBusy(true);
    try { await f(); } catch (e) {
      if (entrarDeNovo(e)) return;
      // 503: o registro de segurança do servidor falhou e nada mudou
      const naoMudou = e instanceof HttpError && e.status === 503 && codigoDe(e) === "tente_de_novo";
      // a janela do Google passou enquanto a pessoa lia: a tela relê e mostra o botão de entrar de novo
      if (st?.com === "agora_google" && e instanceof HttpError && codigoDe(e) === "reauth") { await carregar(); setErro("Passaram os 5 minutos. Nada mudou: entre de novo com o Google."); return; }
      setDeNovo(naoMudou);
      setErro(naoMudou ? "Não deu para desfazer agora. Nada mudou: a exclusão continua marcada." : erroPasskey(e));
      if (e instanceof HttpError && (e.status === 409 || e.status === 404)) await carregar(); // começou a apagar, ou outra aba desfez
    } finally { setBusy(false); }
  };
  const continuar = () => { location.hash = volta; location.reload(); };
  const T = ({ children }: { children: ComponentChildren }) => <h1 ref={titulo} tabIndex={-1}>{children}</h1>;

  if (falha === "erro") return <div class="rea cad-form">
    <div class="note entrar-erro" role="alert"><Icon id="warn" />Não deu para abrir a sua conta. Confira a internet e tente de novo.</div>
    <Botao cheio onClick={() => void carregar()}>Tentar de novo</Botao>
  </div>;
  if (falha === "outra_conta") return <div class="rea cad-form">
    {T({ children: "A conta mudou" })}
    <div class="note warn" role="alert"><Icon id="warn" />Outra aba entrou em outra conta. Nada foi mudado por esta tela. Recarregue para ver a conta que está aberta agora.</div>
    <Botao v="pri" grande cheio onClick={() => location.reload()}>Recarregar</Botao>
  </div>;
  if (falha === "sem_servidor") return <div class="rea cad-form">
    {T({ children: "Sua conta está parada" })}
    <p class="sub">Ela está marcada para ser apagada, ou bloqueada a pedido. Para ver a data, desfazer ou exportar é preciso internet.</p>
    <Botao v="pri" grande cheio onClick={() => void carregar()}>Tentar de novo</Botao>
    <Botao v="texto" cheio onClick={() => void sair()}>Sair</Botao>
  </div>;
  if (!st) return <div class="rea" aria-busy="true"><p class="sub">Abrindo…</p></div>;
  const s = situacao(st, Date.now());
  if (feito || !s) return <div class="rea cad-form">
    {T({ children: feito === "desfeito" ? "Exclusão desfeita" : feito ? "Conta liberada" : "Tudo certo" })}
    <p class="sub" role="status">{feito === "desfeito" ? "Nada foi apagado." : feito ? "O bloqueio acabou." : "A sua conta não está parada."}{feito ? ` ${resta ? RESTA[resta] : "O uso voltou, como estava."}` : ""}</p>
    <Botao v="pri" grande cheio onClick={continuar}>Continuar<Icon id="arrow" /></Botao>
  </div>;

  const p = st.pedido, acao = p ? "Desfazer a exclusão" : "Liberar minha conta";
  const desfazer = () => agir(async () => {
    const f = () => api<{ resta?: Resta }>("POST", p ? `/api/titular/pedidos/${p.id}/desfazer` : "/api/titular/bloqueio/liberar", {}, undefined, st.id);
    setResta((await (st.com === "agora_google" ? f() : comFaceId(f)))?.resta ?? null);
    setFeito(p ? "desfeito" : "liberada");
  });
  // o export da administração pede a passkey recente e não sai por link (#234)
  const exportarDona = () => agir(async () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await comFaceId(() => api("GET", "/api/account/export", undefined, undefined, st.id)))], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "ciclo-export.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const contato = st.contato ? <a class="link44 tx conta-quebra" href={`mailto:${st.contato}?subject=${encodeURIComponent(p ? "Desfazer a exclusão da minha conta" : "Liberar a minha conta")}`}>{st.contato}</a> : "quem te convidou";
  const copiar = async () => { try { await navigator.clipboard.writeText(p!.codigo!); toast("Código copiado"); } catch { toast("Selecione e copie o código", { tom: "info" }); } };

  return <div class="rea cad-form">
    {T({ children: s.titulo })}
    {s.frases.map((f) => <p key={f}>{f}</p>)}
    {st.quem && <p class="small sub">Conta: <span class="conta-quebra">{st.quem}</span></p>}
    {s.volta && (st.com === "google"
      ? <>
        <p class="small sub">Para {p ? "desfazer" : "liberar"}, entre de novo com o Google e volte a esta tela em até 5 minutos. Vale porque o pedido chegou pelo contato.</p>
        <AvisoGoogle />
        <Botao v="pri" grande cheio href={linkGoogle()}>Entrar de novo com o Google</Botao>
        <p class="small sub">Não consegue? Escreva para {contato}.</p>
      </>
      : st.com === "canal"
      ? <div class="note warn" role="note"><Icon id="info" /><div>
        <p><strong>O Google sozinho não desfaz o que você confirmou no app.</strong> Pedimos uma prova que só você tem, e esta conta não tem passkey.</p>
        <p>Tem um código de recuperação? Saia e use “Recuperar acesso”. Se não tem, escreva para {contato}: conferimos que é você e desfazemos.</p></div></div>
      : <>
        <Botao v="pri" grande cheio disabled={busy} onClick={() => void desfazer()}>{busy ? "Aguarde…" : st.com === "passkey" ? `${acao} com Face ID` : acao}</Botao>
        {st.com === "passkey" && st.comGoogle && <>
          <p class="small sub">Sem a passkey? O pedido chegou pelo contato: entre de novo com o Google e volte a esta tela em até 5 minutos. Ou escreva para {contato}.</p>
          <AvisoGoogle />
          <Botao grande cheio href={linkGoogle()}>Entrar de novo com o Google</Botao>
        </>}
        {st.com === "passkey" && !st.comGoogle && <p class="small sub">Esta conta tem passkey, e o Google sozinho não desfaz: confirme com o Face ID (passkey). Sem ela, saia e entre com um código de recuperação, ou escreva para {contato}.</p>}
      </>)}
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" /><div><p>{erro}</p>{deNovo && <Botao disabled={busy} onClick={() => void desfazer()}>Tentar de novo</Botao>}</div></div>}
    {!s.volta && <p>Contato: {contato}.</p>}
    {st.dona ? <Botao grande cheio disabled={busy} onClick={() => void exportarDona()}>Exportar meus dados</Botao>
      : st.id ? <Botao grande cheio href={exportHref(st.id)} download>Exportar meus dados</Botao>
      : <p class="small sub">Para exportar, entre com a passkey.</p>}
    {p?.codigo && <section class="cr-pedido" aria-labelledby="cr-cod">
      <h2 id="cr-cod">Código do pedido</h2>
      <p class="small sub">Guarde: com ele você confere, sem entrar, se a conta já foi apagada.</p>
      <p class="mono cr-cod">{p.codigo}</p>
      <div class="row wrapx"><Botao onClick={() => void copiar()}>Copiar código</Botao><Botao v="texto" href="#pedido">Consultar um pedido</Botao></div>
    </section>}
    <Botao v="texto" cheio onClick={() => void sair()}>Sair</Botao>
  </div>;
}
