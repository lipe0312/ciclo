// #376 Re-aceite (L-06): a conta com aceite pendente (403 `aceite` → #entrar?modo=aceite) vê, item por item, por que ele voltou, o que mudou
// (o resumo de GET /api/account/consents, #375) e o link para o texto, e marca cada um numa caixa própria, nunca pré-marcada. Só os pendentes
// vão no POST /api/account/consent, com a versão EXIBIDA de cada um (mudou no meio = 409 versao_mudou: relê e pede de novo), controle
// "reaceite" e o X-Ciclo-Conta da conta que abriu a tela (outra aba trocou o login = 409 conta_mudou: avisa e não envia). Pendente que este
// app não conhece = "Atualize o app". Quem não quer aceitar baixa os dados e apaga a conta aqui (rotas livres com o aceite pendente; o resto
// do app segue bloqueado no servidor). Baixa só nesta tela (fora do JS inicial).
import { useEffect, useRef, useState } from "preact/hooks";
import { CATALOGO, corpoDoReaceite, pendentesDesconhecidos, pendentesValidos } from "@ciclo/core/consentimento";
import type { Escolhas, ItemConsent, Versoes } from "@ciclo/core/consentimento";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { SeusDados } from "../conta/dados.tsx";
import { Caixa } from "./aceite-passos.tsx";
import { FaltaControlador, useControladorDoAceite } from "../legal/controlador-do-aceite.tsx";
import { preencher } from "@ciclo/core/textos-vigentes";
import { PasskeyAntes, faltaPasskey } from "./aceite-google.tsx";
import { comFaceId, erroPasskey } from "./webauthn.ts";

interface ItemApi { item: string; estado?: string; mudou?: unknown; versaoVigente?: unknown; caixa?: unknown; operadores?: unknown; vai?: unknown }
interface OperadorApi { nome: string; pais: string; para: string }
interface Consents { itens?: unknown; pendentes?: unknown; soGoogle?: unknown }
interface Conta { account?: { id?: string; role?: string } }
interface Estado { pend: ItemConsent[]; novos: string[]; itens: ItemApi[]; versoes: Versoes; conta: string | null; dona: boolean; /** #642 o Google é o único jeito de entrar */ soGoogle: boolean }

const TITULO: Partial<Record<ItemConsent, string>> = {
  termos: CATALOGO.termos.rotulo, privacidade: CATALOGO.privacidade.rotulo, saude_dados: "Seus dados de saúde",
  transferencia_internacional: "Seus dados fora do Brasil", aviso_saude: "Aviso de saúde",
  transferencia_google: "Entrar com o Google",
};
/** Onde ler o texto de cada item, pelo documento do catálogo (`doc`) e, quando há, a seção (`?secao=`, legal/index.tsx). */
const ROTA_DOC: Record<string, string> = { termos: "#termos", privacidade: "#privacidade", saude: "#termos?secao=saude", medicao: "#privacidade" };
const SECAO: Partial<Record<ItemConsent, string>> = { saude_dados: "#privacidade?secao=dados", transferencia_internacional: "#privacidade?secao=operadores", transferencia_google: "#privacidade?secao=operadores" };
export const linkDoItem = (i: ItemConsent): string => SECAO[i] ?? ROTA_DOC[CATALOGO[i].doc ?? "privacidade"] ?? "#privacidade";
/** Operadores que vieram da API (a versão pendente no servidor); formato errado = nenhum (cai no do pacote). */
const operadoresDaApi = (v: unknown): OperadorApi[] | null => Array.isArray(v) && v.every((o) => o && typeof o.nome === "string" && typeof o.pais === "string" && typeof o.para === "string")
  ? (v as OperadorApi[]).slice(0, 12) : null;
/** O que o item é, em uma frase, para quem não tem resumo do que mudou. */
const O_QUE: Partial<Record<ItemConsent, string>> = {
  saude_dados: "Peso, medidas, dores, exames, comida e treinos: usados só para montar e ajustar o seu treino, sem venda e sem anúncio.",
  transferencia_internacional: "O app fica hospedado fora do Brasil. Para funcionar, seus dados vão para:",
  aviso_saude: "O app organiza e sugere treino com base no que você informa. Ele não substitui médico nem profissional de Educação Física.",
};
const porque = (estado?: string) => estado === "revogado" ? "Você retirou este consentimento. Para voltar a usar o app, aceite de novo."
  : estado === "nunca" ? "Item novo: ainda não tinha sido pedido para você." : "Este texto tem uma versão nova.";
const linhas = (v: unknown): string[] => (Array.isArray(v) ? v.filter((l): l is string => typeof l === "string" && l.length > 0).slice(0, 8) : []);
const codigo = (e: unknown) => (e instanceof HttpError ? (e.data as { code?: string } | null)?.code : undefined);

/** #642 Quem não quer mais o Google desconecta aqui, sem aceitar: o item some do pedido. Só com o Google, cria a passkey antes. */
function SemGoogle({ conta, onFeito, onPasskey, onOutraConta }: { conta: string | null; onFeito: () => void; onPasskey: () => void; onOutraConta: () => void }) {
  const [busy, setBusy] = useState(false), [erro, setErro] = useState(""), [semPasskey, setSemPasskey] = useState<"unico" | "perdida" | null>(null);
  const desconectar = async () => {
    if (busy) return;
    setBusy(true); setErro("");
    try { await comFaceId(() => api("DELETE", "/api/account/google", undefined, undefined, conta)); onFeito(); } catch (e) {
      const c = codigo(e);
      if (c === "conta_mudou") onOutraConta();
      else if (faltaPasskey(e)) setSemPasskey(faltaPasskey(e));
      else if (e instanceof HttpError && e.status === 404) onFeito(); // outra aba já desconectou
      else setErro(erroPasskey(e));
    }
    setBusy(false);
  };
  return <div class="en-google-ac">
    <p class="small sub">Não quer? Desconecte o Google: você segue no app e passa a entrar com a passkey. As outras sessões abertas por ele caem.</p>
    {semPasskey && <PasskeyAntes motivo={semPasskey} onFeito={() => { setSemPasskey(null); onPasskey(); }} />}
    {!semPasskey && <Botao cheio disabled={busy} onClick={() => void desconectar()}>{busy ? "Desconectando…" : "Desconectar o Google"}</Botao>}
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
  </div>;
}

export function Reaceite({ volta }: { volta: string }) {
  const [st, setSt] = useState<Estado | null>(null);
  const [carga, setCarga] = useState<"ok" | "erro" | "carregando">("carregando");
  const [esc, setEsc] = useState<Escolhas>({});
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState("");
  const [trocou, setTrocou] = useState(false); // outra aba entrou em outra conta: não envia nada por esta tela
  const titulo = useRef<HTMLHeadingElement>(null);
  const ir = () => { location.hash = volta; location.reload(); };

  /** Lê a conta (dona do X-Ciclo-Conta do aceite) e os aceites. `manter` = a conta da primeira leitura (nunca troca no meio). */
  const carregar = async (manter?: string | null) => {
    setCarga("carregando");
    try {
      const [c, r] = await Promise.all([api<Conta>("GET", "/api/account"), api<Consents>("GET", "/api/account/consents")]);
      const id = c?.account?.id ?? null;
      if (manter && id !== manter) { setTrocou(true); setCarga("ok"); return; }
      const itens = (Array.isArray(r?.itens) ? r.itens : []) as ItemApi[], pend = pendentesValidos(r?.pendentes);
      const versoes = Object.fromEntries(pend.map((i) => [i, itens.find((x) => x.item === i)?.versaoVigente]).filter(([, v]) => typeof v === "string")) as Versoes;
      setSt({ pend, novos: pendentesDesconhecidos(r?.pendentes), itens, versoes, conta: manter ?? id, dona: c?.account?.role === "owner", soGoogle: r?.soGoogle === true }); setCarga("ok");
    } catch { setCarga("erro"); }
  };
  useEffect(() => { void carregar(); }, []);
  useEffect(() => { if (carga === "ok") titulo.current?.focus(); }, [carga]);
  // #633 texto publicado (ou marcador no "O que mudou"): sem quem responde pelos dados não grava
  const quem = useControladorDoAceite(st?.pend.map((i) => CATALOGO[i].doc) ?? [], !!st?.itens.some((x) => (st.pend as readonly string[]).includes(x.item) && linhas(x.mudou).some((l) => l.includes("{{"))));

  const temPasskeyAgora = () => setSt((x) => x && { ...x, soGoogle: false });
  const soPedeGoogle = st?.pend.length === 1 && st.pend[0] === "transferencia_google"; // #642 tem outra saída: desconectar e seguir
  const dados = <><h2 class="cad-sub">{soPedeGoogle ? "Seus dados" : "Não quero aceitar"}</h2>
    <p class="small sub">{soPedeGoogle ? "Não é preciso apagar nada para deixar o Google. Se quiser mesmo assim, dá para baixar os seus dados e apagar a conta."
      : "Sem o aceite, o app fica bloqueado nesta conta: dá para baixar os seus dados e apagar a conta."}</p>
    <SeusDados donaComOutras={false} admin={!!st?.dona} conta={st?.conta} antesDeApagar={st?.soGoogle && <PasskeyAntes motivo="apagar" onFeito={temPasskeyAgora} />} /></>;

  if (carga === "carregando") return <div class="rea" aria-busy="true"><p class="sub">Abrindo o que mudou…</p></div>;
  if (carga === "erro" || !st) return <div class="rea">
    <div class="note entrar-erro" role="alert"><Icon id="warn" />Não deu para abrir o que mudou. Confira a internet e tente de novo.</div>
    <Botao cheio onClick={() => void carregar(st?.conta)}>Tentar de novo</Botao>
  </div>;
  if (trocou) return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>A conta mudou</h1>
    <div class="note warn" role="alert"><Icon id="warn" />Outra aba entrou em outra conta. Nada foi aceito por esta tela. Recarregue para ver a conta que está aberta agora.</div>
    <Botao v="pri" grande cheio onClick={() => location.reload()}>Recarregar</Botao>
  </div>;
  if (st.novos.length) return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Atualize o app</h1>
    <p class="sub">Há um item novo para aceitar que esta versão do app ainda não mostra. Recarregue para pegar a versão nova.</p>
    <Botao v="pri" grande cheio onClick={() => location.reload()}>Recarregar o app</Botao>
    {dados}
  </div>;
  if (!st.pend.length) return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Tudo em dia</h1>
    <p class="sub">Nenhum aceite pendente na sua conta.</p>
    <Botao v="pri" grande cheio onClick={ir}>Continuar<Icon id="arrow" /></Botao>
  </div>;

  const corpo = corpoDoReaceite(st.pend, esc, st.versoes);
  const faltam = st.pend.filter((i) => esc[i] !== true).length;
  const aceitar = async () => {
    if (!corpo || busy || !quem.ok) return;
    setAviso(""); setBusy(true);
    let r: { pendentes?: unknown } | null = null;
    try {
      // a conta da tela vai no X-Ciclo-Conta: outra no cookie = 409 conta_mudou e nada gravado
      r = await api<{ pendentes?: unknown }>("POST", "/api/account/consent", corpo, undefined, st.conta);
    } catch (e) {
      setBusy(false);
      const c = codigo(e);
      if (c === "conta_mudou") { setTrocou(true); return; }
      if (c === "versao_mudou") { setEsc({}); setAviso("O texto mudou enquanto você lia. Leia a versão nova e marque de novo."); await carregar(st.conta); return; }
      if (e instanceof HttpError && e.status < 500) { setAviso("Não deu para gravar o aceite. Recarregue a página e tente de novo."); return; }
      // sem resposta: o servidor pode ter gravado. Não afirma nada: relê o estado
      setAviso("Não deu para confirmar se o aceite foi gravado. Conferimos de novo: veja abaixo o que ainda falta.");
      setEsc({}); await carregar(st.conta); return;
    }
    if (pendentesValidos(r?.pendentes).length) { setEsc({}); await carregar(st.conta); setBusy(false); return; } // apareceu outro pendente no meio
    ir();
  };

  return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Antes de continuar</h1>
    <p class="sub">{soPedeGoogle ? "Você escolhe: aceite o envio ao Google ou desconecte o Google e siga usando o app igual, com a passkey." : st.pend.length === 1 ? "Um item do seu aceite precisa de você. Leia e marque para continuar usando o app." : `${st.pend.length} itens do seu aceite precisam de você. Leia cada um e marque para continuar usando o app.`}</p>
    {aviso && <div class="note warn" role="alert"><Icon id="warn" />{aviso}</div>}
    <form class="cad-form" onSubmit={(e) => { e.preventDefault(); void aceitar(); }} noValidate>
      {st.pend.map((i) => {
        // #376 vale o que o SERVIDOR mostra para a versão pendente (texto da caixa, operadores e país); o pacote local é só a reserva
        const it = st.itens.find((x) => x.item === i), mudou = linhas(it?.mudou), ops = operadoresDaApi(it?.operadores) ?? CATALOGO[i].operadores ?? [];
        const vai = typeof it?.vai === "string" && it.vai ? it.vai.slice(0, 600) : CATALOGO[i].pedido?.vai;
        const caixa = typeof it?.caixa === "string" && it.caixa ? it.caixa.slice(0, 400) : undefined;
        return <Cartao tag="section" cls="rea-item" key={i} aria-labelledby={`rea-${i}`}>
          <h2 id={`rea-${i}`}>{TITULO[i] ?? CATALOGO[i].rotulo}</h2>
          <p class="small sub">{porque(it?.estado)}</p>
          {O_QUE[i] && <p class="small">{O_QUE[i]}</p>}
          {mudou.length > 0 && <><p class="small"><b>O que mudou</b></p><ul class="rea-mudou small">{mudou.map((l, k) => <li key={k}>{preencher(l, quem.controlador)}</li>)}</ul></>}
          {vai && <p class="small"><b>O que vai:</b> {vai}</p>}
          {ops.length > 0 && <ul class="rea-mudou small">{ops.map((o) => <li key={o.nome}><b>{o.nome}</b>: {o.pais}. Para {o.para}.</li>)}</ul>}
          <p class="small"><a class="link44" href={linkDoItem(i)} target="_blank" rel="noopener">Ler o texto completo</a></p>
          <Caixa item={i} esc={esc} marcar={(item, v) => setEsc((x) => ({ ...x, [item]: v }))} texto={caixa} />
          {i === "transferencia_google" && <SemGoogle conta={st.conta} onPasskey={temPasskeyAgora} onFeito={() => { setEsc((x) => ({ ...x, [i]: false })); void carregar(st.conta); }} onOutraConta={() => setTrocou(true)} />}
        </Cartao>;
      })}
      <FaltaControlador a={quem} />
      <Botao v="pri" grande cheio type="submit" disabled={busy || !corpo || !quem.ok}>{busy ? "Salvando…" : "Aceitar e continuar"}</Botao>
      {!corpo && <p class="tiny sub cad-ou" role="status">{soPedeGoogle ? "Falta: marcar o item ou desconectar o Google." : `Falta: marcar ${faltam === 1 ? "1 item" : `${faltam} itens`}.`}</p>}
    </form>
    {dados}
  </div>;
}
