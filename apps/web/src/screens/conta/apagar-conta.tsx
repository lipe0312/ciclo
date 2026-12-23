// #619 Apagar minha conta (docs/18 §3.6): aviso dos 7 dias, passkey recente e "apagar". A confirmação tira a pessoa de todos os
// aparelhos: o comprovante (código, data e como desfazer) aparece por cima do app e fica até ela ir para o login. Nada é apagado
// na hora (o pedido fica na carência) e nenhuma frase aqui diz que já foi.
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { DIAS_TIME_TRAVEL, diaHora, palavraConfere } from "@ciclo/core";
import { api, flush, queue } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { comFaceId } from "../entrar/webauthn.ts";
import { limparNavegador } from "./comum.tsx";
import { AvisoFalha, Codigo, Palavra, enviar, falhaDe, type Falha } from "./titular-comum.tsx";

export interface Pedido { id: string; codigo: string | null; confirmadoEm: number | null; executarEm: number | null }

/** Tira do aparelho tudo o que o app guardou, inclusive a fila em memória (para nada dela ser regravado). */
function limparTudo() {
  queue.length = 0;
  limparNavegador();
}
/** De novo na saída: algo de fundo pode ter gravado enquanto o comprovante estava na tela. */
function irParaOLogin() {
  limparTudo();
  location.hash = "#entrar"; location.reload();
}

/** `conta`: a conta que a tela mostra; vai no X-Ciclo-Conta (outra no cookie = 409 e nada acontece). */
export function ApagarConta({ donaComOutras, conta }: { donaComOutras: boolean; conta?: string | null }) {
  const [aberto, setAberto] = useState(false);
  const [palavra, setPalavra] = useState("");
  const [busy, setBusy] = useState(false);
  const [falha, setFalha] = useState<Falha | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const confere = palavraConfere(palavra);

  const apagar = async () => {
    if (busy || !confere) return;
    setFalha(null); setBusy(true);
    const marca = { incerto: false };
    try {
      await flush().catch(() => {}); // o que está na fila sai antes: se a pessoa desfizer, não se perdeu
      const { pedido } = await api<{ pedido: Pedido }>("POST", "/api/titular/pedidos", { tipo: "eliminar_conta" }, undefined, conta);
      const r = await comFaceId(() => enviar(() => api<{ pedido: Pedido }>("POST", `/api/titular/pedidos/${pedido.id}/confirmar`, { palavra }, undefined, conta), marca));
      limparTudo(); // já no ato: quem fecha o app no comprovante não deixa nada no aparelho
      mostrarComprovante(r.pedido); // o código nasce na confirmação: aparece aqui, antes de ir para o login
    } catch (e) {
      setFalha(falhaDe(e, "apagar", marca.incerto));
      setBusy(false);
    }
  };
  useEffect(() => { if (aberto) titulo.current?.focus(); }, [aberto]);

  return <Cartao tag="section" cls="conta-sec dd-perigo" aria-labelledby="ct-ap-conta">
    <h2 id="ct-ap-conta" ref={titulo} tabIndex={-1}>Apagar minha conta</h2>
    <p class="small sub">A conta fica bloqueada por 7 dias e você sai de todos os aparelhos agora. Nesse prazo dá para entrar, exportar e desfazer.</p>
    {donaComOutras
      ? <div class="note warn"><Icon id="warn" /><span>Você é o dono do app: apague ou passe as outras contas antes. Enquanto houver outras pessoas, ninguém mais administraria convites e resets.</span></div>
      : !aberto
        ? <Botao v="perigo" cls="full" onClick={() => setAberto(true)}><Icon id="trash-2" />Apagar minha conta</Botao>
        : <form class="ti-form" onSubmit={(e) => { e.preventDefault(); void apagar(); }}>
          <p class="small">Depois dos 7 dias, apagamos sem volta: todos os dados, fotos e vídeos, as chaves de IA, os aparelhos e as passkeys. A cópia de segurança some em até mais {DIAS_TIME_TRAVEL} dias.</p>
          <p class="small sub">Quer guardar os seus dados? Use o Exportar antes.</p>
          <div class="note"><Icon id="copy" /><span>Ao confirmar aparece um código. Guarde-o antes de ir para o login: ele permite conferir o andamento sem entrar na conta.</span></div>
          <Palavra id="ap-conta-palavra" valor={palavra} mudar={setPalavra} />
          {falha && <AvisoFalha f={falha} />}
          <Botao v="perigo" cls="full" type="submit" disabled={busy} motivo={!confere && "Digite apagar para confirmar."}><Icon id="trash-2" />{busy ? "Enviando…" : "Confirmar e apagar a conta"}</Botao>
          <p class="small sub">Vamos pedir o Face ID (passkey).</p>
          <Botao v="texto" cheio disabled={busy} onClick={() => { setAberto(false); setPalavra(""); setFalha(null); }}>Cancelar</Botao>
        </form>}
  </Cartao>;
}

export function Comprovante({ pedido, onFim }: { pedido: Pedido; onFim: () => void }) {
  const h1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h1.current?.focus(); }, []);
  const ate = diaHora(pedido.executarEm!);
  return <div class="ti-comprovante" role="dialog" aria-modal="true" aria-labelledby="ti-cp-t">
    <div class="ti-cp-corpo">
      <h1 id="ti-cp-t" ref={h1} tabIndex={-1}>Pedido confirmado</h1>
      <p>Sua conta será apagada em <b>{ate}</b>. Até lá ela fica bloqueada, e você saiu de todos os aparelhos.</p>
      {pedido.codigo && <Cartao tag="section" aria-label="Código do pedido">
        <h2>Guarde o código</h2>
        <p class="small sub">Com ele dá para conferir o andamento depois, mesmo sem entrar na conta.</p>
        <Codigo codigo={pedido.codigo} />
      </Cartao>}
      <Cartao tag="section" aria-label="Como desfazer">
        <h2>Como desfazer</h2>
        <p class="small">Entre de novo antes de {ate} e toque em Desfazer. Depois que a exclusão começar, não tem volta.</p>
        {pedido.confirmadoEm != null && <p class="small sub">Confirmado em {diaHora(pedido.confirmadoEm)}.</p>}
      </Cartao>
      <Botao v="pri" grande cheio onClick={onFim}>Ir para o login</Botao>
    </div>
  </div>;
}

/** Por cima do app inteiro e fora da árvore dele: a sessão já caiu, e um 401 de fundo não pode trocar a tela antes de a pessoa ler. */
function mostrarComprovante(pedido: Pedido) {
  const lugar = document.createElement("div");
  document.getElementById?.("app")?.setAttribute("inert", "");
  document.body.appendChild(lugar);
  render(<Comprovante pedido={pedido} onFim={irParaOLogin} />, lugar);
}
