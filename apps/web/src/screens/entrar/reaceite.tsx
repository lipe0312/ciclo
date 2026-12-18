// #376 Re-aceite (L-06): a conta com aceite pendente (403 `aceite` → #entrar?modo=aceite) vê, item por item, o que mudou (o resumo que o
// servidor devolve em GET /api/account/consents, #375) e marca cada um numa caixa própria, nunca pré-marcada. Só os pendentes vão no
// POST /api/account/consent (controle "reaceite"). Quem não quer aceitar exporta e apaga a conta aqui mesmo (rotas livres sem aceite).
// Baixa só nesta tela (fora do JS inicial).
import { useEffect, useRef, useState } from "preact/hooks";
import { CATALOGO, corpoDoReaceite, pendentesValidos } from "@ciclo/core/consentimento";
import type { Escolhas, ItemConsent } from "@ciclo/core/consentimento";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { SeusDados } from "../conta/dados.tsx";
import { Caixa } from "./aceite-passos.tsx";

interface ItemApi { item: string; estado?: string; mudou?: unknown }
interface Consents { itens: ItemApi[]; pendentes: unknown }

const TITULO: Partial<Record<ItemConsent, string>> = {
  termos: "Termos de uso", privacidade: "Política de privacidade", saude_dados: "Seus dados de saúde",
  transferencia_internacional: "Seus dados fora do Brasil", aviso_saude: "Aviso de saúde",
};
const ROTULO: Partial<Record<ItemConsent, string>> = { termos: "Li e aceito os termos de uso", privacidade: "Li e aceito a política de privacidade" };
/** O que o item é, em uma frase, para os itens sem texto próprio para ler. */
const O_QUE: Partial<Record<ItemConsent, string>> = {
  saude_dados: "Peso, medidas, dores, exames, comida e treinos: usados só para montar e ajustar o seu treino, sem venda e sem anúncio.",
  transferencia_internacional: "O app fica hospedado fora do Brasil. Para funcionar, seus dados vão para:",
  aviso_saude: "O app organiza e sugere treino com base no que você informa. Ele não substitui médico nem profissional de Educação Física.",
};
const LINK: Partial<Record<ItemConsent, string>> = { termos: "#termos", privacidade: "#privacidade" };
/** Por que o item voltou a ser pedido, em uma frase. */
const porque = (estado?: string) => estado === "revogado" ? "Você retirou este consentimento. Para voltar a usar o app, aceite de novo."
  : estado === "nunca" ? "Item novo: ainda não tinha sido pedido para você." : "Este texto tem uma versão nova.";
const linhas = (v: unknown): string[] => (Array.isArray(v) ? v.filter((l): l is string => typeof l === "string" && l.length > 0).slice(0, 8) : []);

export function Reaceite({ volta }: { volta: string }) {
  const [st, setSt] = useState<{ pend: ItemConsent[]; itens: ItemApi[] } | null>(null);
  const [carga, setCarga] = useState<"ok" | "erro" | "carregando">("carregando");
  const [esc, setEsc] = useState<Escolhas>({});
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const ir = () => { location.hash = volta; location.reload(); };

  const carregar = async () => {
    setCarga("carregando");
    try {
      const r = await api<Consents>("GET", "/api/account/consents");
      setSt({ pend: pendentesValidos(r?.pendentes), itens: Array.isArray(r?.itens) ? r.itens : [] }); setCarga("ok");
    } catch { setCarga("erro"); }
  };
  useEffect(() => { void carregar(); }, []);
  useEffect(() => { if (carga === "ok") titulo.current?.focus(); }, [carga]);

  if (carga === "carregando") return <div class="rea" aria-busy="true"><p class="sub">Abrindo o que mudou…</p></div>;
  if (carga === "erro" || !st) return <div class="rea">
    <div class="note entrar-erro" role="alert"><Icon id="warn" />Não deu para abrir o que mudou. Confira a internet e tente de novo.</div>
    <Botao cheio onClick={() => void carregar()}>Tentar de novo</Botao>
  </div>;
  if (!st.pend.length) return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Tudo em dia</h1>
    <p class="sub">Nenhum aceite pendente na sua conta.</p>
    <Botao v="pri" grande cheio onClick={ir}>Continuar<Icon id="arrow" /></Botao>
  </div>;

  const corpo = corpoDoReaceite(st.pend, esc);
  const faltam = st.pend.filter((i) => esc[i] !== true).length;
  const aceitar = async () => {
    if (!corpo || busy) return;
    setErro(""); setBusy(true);
    try {
      const r = await api<{ pendentes?: unknown }>("POST", "/api/account/consent", corpo);
      if (pendentesValidos(r?.pendentes).length) { setEsc({}); await carregar(); setBusy(false); return; } // apareceu outro pendente no meio: mostra de novo
      ir();
    } catch (e) {
      setErro(e instanceof HttpError && e.status < 500 ? "Não deu para gravar o aceite. Recarregue a página e tente de novo." : "Sem conexão: nada foi gravado. Tente de novo.");
      setBusy(false);
    }
  };

  return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Antes de continuar</h1>
    <p class="sub">{st.pend.length === 1 ? "Um item do seu aceite precisa de você. Leia e marque para continuar usando o app." : `${st.pend.length} itens do seu aceite precisam de você. Leia cada um e marque para continuar usando o app.`}</p>
    <form class="cad-form" onSubmit={(e) => { e.preventDefault(); void aceitar(); }} noValidate>
      {st.pend.map((i) => {
        const it = st.itens.find((x) => x.item === i), mudou = linhas(it?.mudou), ops = CATALOGO[i].operadores ?? [];
        return <Cartao tag="section" cls="rea-item" key={i} aria-labelledby={`rea-${i}`}>
          <h2 id={`rea-${i}`}>{TITULO[i] ?? CATALOGO[i].rotulo}</h2>
          <p class="small sub">{porque(it?.estado)}</p>
          {O_QUE[i] && <p class="small">{O_QUE[i]}</p>}
          {mudou.length > 0 && <><p class="small"><b>O que mudou</b></p><ul class="rea-mudou small">{mudou.map((l) => <li key={l}>{l}</li>)}</ul></>}
          {ops.length > 0 && <ul class="rea-mudou small">{ops.map((o) => <li key={o.nome}><b>{o.nome}</b>: {o.pais}. Para {o.para}.</li>)}</ul>}
          {LINK[i] && <p class="small"><a class="link44" href={LINK[i]} target="_blank" rel="noopener">Ler o texto completo</a></p>}
          <Caixa item={i} esc={esc} marcar={(item, v) => setEsc((x) => ({ ...x, [item]: v }))} rotulo={ROTULO[i]} />
        </Cartao>;
      })}
      {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
      <Botao v="pri" grande cheio type="submit" disabled={busy || !corpo}>{busy ? "Salvando…" : "Aceitar e continuar"}</Botao>
      {!corpo && <p class="tiny sub cad-ou" role="status">{`Falta: marcar ${faltam === 1 ? "1 item" : `${faltam} itens`}.`}</p>}
    </form>
    <h2 class="cad-sub">Não quero aceitar</h2>
    <p class="small sub">Sem o aceite, a conta só lê, exporta e apaga: treino, comida e Chat deixam de gravar. Baixe os seus dados e, se quiser, apague a conta.</p>
    <SeusDados donaComOutras={false} />
  </div>;
}
