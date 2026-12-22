// #55/#62 Privacidade e dados (LGPD): termos, privacidade, exportar tudo em JSON, revogar o consentimento (leva a exportar e
// apagar) e apagar a conta (2 toques ou segurar + Face ID). #616: o pedido tira a pessoa de todos os aparelhos e a conta é apagada
// depois de 7 dias (chaves do Chat, sessões, passkeys e arquivos do R2). Regra da #54: o dono não sai enquanto houver outras contas.
// #558 (D-06): duas subtelas. Privacidade = grupo Autorizações (Linhas para os textos) + revogar; Seus dados = Exportar, a cópia
// para a IA (quando existe) e a zona de perigo com o BotaoPerigo (segurar ou 2 toques). Os fluxos e o que cada um pede não mudam.
import { useEffect, useState } from "preact/hooks";
import { HttpError, api, perfilDaConta } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { limparNavegador } from "./comum.tsx";
import { BotaoPerigo } from "./dois-toques.tsx";
import { CarregarEspelho } from "./espelho.tsx";
import { TokenEspelho } from "./espelho-token.tsx";
import "./linhas.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Grupo } from "./grupo.tsx";

/** #360 Download do export amarrado à conta que a tela mostra (?conta=); sem conta carregada, o link de sempre. */
export const exportHref = (conta: string | null) => "/api/account/export" + (conta ? `?conta=${encodeURIComponent(conta)}` : "");

/** `conta` (#376): a conta que a tela abriu (o re-aceite fica fora da casca, sem conta carregada): export e apagar vão amarrados a ela
 *  (`?conta=` e X-Ciclo-Conta); outra no cookie = 409 conta_mudou e nada acontece. Sem ela, a conta aberta no app. */
/** `principal` (#558): na subtela Seus dados o Exportar é o .pri da tela; no re-aceite o .pri é o Aceitar. */
export function SeusDados({ donaComOutras, admin = false, conta, principal = false }: { donaComOutras: boolean; admin?: boolean; conta?: string | null; principal?: boolean }) {
  const daTela = conta ?? perfilDaConta.atual();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const apagar = async () => {
    if (busy) return;
    setErro(""); setBusy(true);
    try {
      await comFaceId(() => api("DELETE", "/api/account", { confirm: "APAGAR" }, undefined, daTela));
      limparNavegador();
      location.hash = "#entrar"; location.reload();
    } catch (e) {
      setErro(e instanceof HttpError ? e.message : (e as { name?: string })?.name ? erroPasskey(e) : "Sem conexão: nada foi apagado. Tente de novo.");
      setBusy(false);
    }
  };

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

  return <div class="aj dd">
    <Cartao tag="section" cls="conta-sec" aria-labelledby="ct-dd">
      <h2 id="ct-dd">Exportar</h2>
      <p class="small sub">Baixe tudo o que o app guarda sobre você num arquivo JSON (treinos, comida, diário, perfil; das mídias, só os dados).</p>
      {admin
        // #234 o export da administração (convites e registro) pede Face ID (passkey) recente: baixa pela API e salva o arquivo
        ? <Botao v={principal ? "pri" : "sec"} grande={principal} cheio disabled={busy} onClick={() => void exportarAdmin()}><Icon id="arrow" />Exportar meus dados (Face ID)</Botao>
        // #360 o link leva a conta da tela (navegação não manda o X-Ciclo-Conta): com outra conta no cookie, o servidor recusa (409)
        : <Botao v={principal ? "pri" : "sec"} grande={principal} cheio href={exportHref(daTela)} download><Icon id="arrow" />Exportar meus dados</Botao>}
      {admin && donaComOutras && erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>} {/* sem o form de apagar na tela, o erro do export fica aqui; senão, um só, sob o apagar */}
    </Cartao>
    <Cartao tag="section" cls="conta-sec dd-extra" aria-label="Cópia dos dados"><CarregarEspelho />{!admin && <TokenEspelho />}</Cartao>

    <Cartao tag="section" cls="conta-sec dd-perigo" aria-labelledby="ct-ap-conta">
      <h2 id="ct-ap-conta">Apagar minha conta</h2>
      <p class="small sub">Você sai de todos os aparelhos agora e, em 7 dias, apagamos sem volta: todos os dados, fotos e vídeos, as chaves do Chat e as passkeys. Pede dois toques (ou segurar o botão) e o Face ID.</p>
      {donaComOutras
        ? <div class="note warn"><Icon id="warn" /><span>Você é o dono do app: apague ou passe as outras contas antes. Enquanto houver outras pessoas, ninguém mais administraria convites e resets.</span></div>
        : <>{erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
          <BotaoPerigo cls="full" rotulo={busy ? "Enviando…" : <><Icon id="trash-2" />Apagar minha conta</>} nome="Apagar minha conta" armado="Toque de novo para apagar tudo" disabled={busy}
            aviso="Apaga tudo em 7 dias. Ainda pede o Face ID. Toque de novo em 3 s para seguir." onConfirmar={() => void apagar()} />
          <p class="small sub dd-dica">Segure 0,8 s ou toque 2 vezes em 3 s.</p></>}
    </Cartao>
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
  return <SeusDados donaComOutras={dona && outras !== false} admin={dona} principal />;
}
