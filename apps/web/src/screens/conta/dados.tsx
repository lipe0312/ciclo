// #55/#62 Privacidade e dados (LGPD): termos, privacidade, exportar tudo em JSON, revogar o consentimento (leva a exportar e
// apagar) e apagar a conta (#619: ./apagar-conta.tsx). Regra da #54: o dono não sai enquanto houver outras contas.
// #558 (D-06): duas subtelas. Privacidade = grupo Autorizações (Linhas para os textos) + revogar; Seus dados = os direitos (#619),
// Exportar, a cópia para a IA (quando existe) e a zona de perigo.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { api, perfilDaConta } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { telaLenta } from "../../lib/tela-lenta/index.tsx";
import { CarregarEspelho } from "./espelho.tsx";
import { TokenEspelho } from "./espelho-token.tsx";
import "./linhas.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Grupo } from "./grupo.tsx";

/** #360 Download do export amarrado à conta que a tela mostra (?conta=); sem conta carregada, o link de sempre. */
export const exportHref = (conta: string | null) => "/api/account/export" + (conta ? `?conta=${encodeURIComponent(conta)}` : "");

/** #619 baixa à parte: o que ele usa do core não entra na lista de carga do JS inicial. */
const ApagarConta = telaLenta<{ donaComOutras: boolean; conta?: string | null }>(() => import("./apagar-conta.tsx").then((m) => ({ default: m.ApagarConta })));

/** Exportar tudo em JSON. A administração (#234) pede Face ID e baixa pela API; a conta de treino usa o link do navegador. */
export function Exportar({ admin = false, conta, principal = false }: { admin?: boolean; conta?: string | null; principal?: boolean }) {
  const daTela = conta ?? perfilDaConta.atual();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const exportarAdmin = async () => {
    setErro(""); setBusy(true);
    try {
      const dados = await comFaceId(() => api<unknown>("GET", "/api/account/export", undefined, undefined, daTela));
      const url = URL.createObjectURL(new Blob([JSON.stringify(dados)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = `ciclo-export-${new Date().toISOString().slice(0, 10)}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setErro(erroPasskey(e)); } finally { setBusy(false); }
  };
  return <>
    {admin
      // #234 o export da administração (convites e registro) pede Face ID (passkey) recente: baixa pela API e salva o arquivo
      ? <Botao v={principal ? "pri" : "sec"} grande={principal} cheio disabled={busy} onClick={() => void exportarAdmin()}><Icon id="arrow" />Exportar meus dados (Face ID)</Botao>
      // #360 o link leva a conta da tela (navegação não manda o X-Ciclo-Conta): com outra conta no cookie, o servidor recusa (409)
      : <Botao v={principal ? "pri" : "sec"} grande={principal} cheio href={exportHref(daTela)} download><Icon id="arrow" />Exportar meus dados</Botao>}
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
  </>;
}

/** `conta` (#376): a conta que a tela abriu (o re-aceite fica fora da casca, sem conta carregada): export e apagar vão amarrados a ela
 *  (`?conta=` e X-Ciclo-Conta); outra no cookie = 409 conta_mudou e nada acontece. Sem ela, a conta aberta no app. */
/** `antesDeApagar` (#642): o que aparece junto do Apagar (no re-aceite, criar a passkey que ele exige). */
/** `principal` (#558): na subtela Seus dados o Exportar é o .pri da tela; no re-aceite o .pri é o Aceitar. */
export function SeusDados({ donaComOutras, admin = false, conta, principal = false, antesDeApagar }: { donaComOutras: boolean; admin?: boolean; conta?: string | null; principal?: boolean; antesDeApagar?: ComponentChildren }) {
  const daTela = conta ?? perfilDaConta.atual();
  return <div class="aj dd">
    <Cartao tag="section" cls="conta-sec" aria-labelledby="ct-dd">
      <h2 id="ct-dd">Exportar</h2>
      <p class="small sub">Baixe tudo o que o app guarda sobre você num arquivo JSON (treinos, comida, diário, perfil; das mídias, só os dados).</p>
      <Exportar admin={admin} conta={daTela} principal={principal} />
    </Cartao>
    <Cartao tag="section" cls="conta-sec dd-extra" aria-label="Cópia dos dados"><CarregarEspelho />{!admin && <TokenEspelho />}</Cartao>
    {antesDeApagar}
    <ApagarConta donaComOutras={donaComOutras} conta={daTela} />
  </div>;
}

/** #558 Privacidade (Conta): os textos que você aceitou e como revogar. Os textos legais e os aceites vêm do catálogo (#legal). */
export function Privacidade() {
  return <div class="aj">
    <Grupo titulo="Autorizações" nav nota="O que o app coleta, para quê, por quanto tempo e os seus direitos (LGPD).">
      <Linha href="#termos" icone="book" titulo="Termos de uso" />
      <Linha href="#privacidade" icone="book" titulo="Privacidade" />
    </Grupo>
    <Grupo titulo="Revogar o consentimento" nav nota="O app só funciona com o seu consentimento para o dado de saúde. Revogar = exportar os seus dados e apagar a conta, em Seus dados.">
      <Linha href="#conta/dados" icone="copy" titulo="Seus dados" sub="Exportar e apagar" />
    </Grupo>
  </div>;
}

/** #558 Seus dados (Conta): a dona só apaga sem outras contas (#54); a lista de pessoas diz isso. */
export function DadosDaConta({ dona }: { dona: boolean }) {
  const [outras, setOutras] = useState<boolean | null>(null);
  useEffect(() => { if (dona) api<{ people: unknown[] }>("GET", "/api/account/people").then((p) => setOutras(p.people.length > 1)).catch(() => setOutras(true)); }, [dona]);
  return <div class="aj">
    <Grupo rotulo="Seus direitos" nav>
      {!dona && <Linha href="#conta/dados/guarda" icone="book" titulo="O que o app guarda de mim" sub="Por categoria, e apagar uma delas" />}
      <Linha href="#conta/dados/recebe" icone="grid" titulo="Quem recebe seus dados" sub="Só o que está ligado" />
      <Linha href="#conta/dados/pedidos" icone="copy" titulo="Meus pedidos" sub="Andamento e desfazer" />
    </Grupo>
    <SeusDados donaComOutras={dona && outras !== false} admin={dona} principal />
  </div>;
}
