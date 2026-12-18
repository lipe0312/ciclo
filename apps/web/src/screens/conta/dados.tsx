// #55/#62 Privacidade e dados (LGPD): termos, privacidade, exportar tudo em JSON, revogar o consentimento (leva a exportar e
// apagar) e apagar a conta (digitando "apagar" + Face ID; imediato e irreversível). Apagar leva junto chaves do Chat, sessões,
// passkeys e arquivos (R2). Regra da #54: o dono não sai enquanto houver outras contas.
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

/** #360 Download do export amarrado à conta que a tela mostra (?conta=); sem conta carregada, o link de sempre. */
export const exportHref = (conta: string | null) => "/api/account/export" + (conta ? `?conta=${encodeURIComponent(conta)}` : "");

/** `conta` (#376): a conta que a tela abriu (o re-aceite fica fora da casca, sem conta carregada): export e apagar vão amarrados a ela
 *  (`?conta=` e X-Ciclo-Conta); outra no cookie = 409 conta_mudou e nada acontece. Sem ela, a conta aberta no app. */
export function SeusDados({ donaComOutras, admin = false, conta }: { donaComOutras: boolean; admin?: boolean; conta?: string | null }) {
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

  return <Cartao tag="section" cls="conta-sec" aria-labelledby="ct-dd">
    <h2 id="ct-dd">Seus dados</h2>
    <p class="small sub">Baixe tudo o que o app guarda sobre você num arquivo JSON (treinos, comida, diário, perfil; das mídias, só os dados).</p>
    {admin
      // #234 o export da administração (convites e registro) pede Face ID (passkey) recente: baixa pela API e salva o arquivo
      ? <Botao cheio disabled={busy} onClick={() => void exportarAdmin()}><Icon id="arrow" />Exportar meus dados (Face ID)</Botao>
      // #360 o link leva a conta da tela (navegação não manda o X-Ciclo-Conta): com outra conta no cookie, o servidor recusa (409)
      : <Botao cheio href={exportHref(daTela)} download><Icon id="arrow" />Exportar meus dados</Botao>}
    {admin && donaComOutras && erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>} {/* sem o form de apagar na tela, o erro do export fica aqui; senão, um só, sob o apagar */}
    <CarregarEspelho />
    {!admin && <TokenEspelho />}

    <h3 style="margin-top:8px">Apagar minha conta</h3>
    <p class="small sub">Apaga agora, sem volta: todos os dados, fotos e vídeos, as chaves do Chat, os aparelhos e as passkeys. Pede dois toques (ou segurar o botão) e o Face ID.</p>
    {donaComOutras
      ? <div class="note warn"><Icon id="warn" /><span>Você é o dono do app: apague ou passe as outras contas antes. Enquanto houver outras pessoas, ninguém mais administraria convites e resets.</span></div>
      : <>{erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
        <BotaoPerigo cls="full" rotulo={busy ? "Apagando…" : "Apagar minha conta"} armado="Toque de novo para apagar tudo" disabled={busy}
          aviso="Sem volta: apaga tudo agora. Ainda pede o Face ID. Toque de novo em 3 s para seguir." onConfirmar={() => void apagar()} /></>}
  </Cartao>;
}

export function PrivacidadeDados({ dona }: { dona: boolean }) {
  const [outras, setOutras] = useState<boolean | null>(null);
  useEffect(() => { if (dona) api<{ people: unknown[] }>("GET", "/api/account/people").then((p) => setOutras(p.people.length > 1)).catch(() => setOutras(true)); }, [dona]);
  return <>
    <Cartao tag="section" cls="conta-sec" aria-labelledby="ct-lg">
      <h2 id="ct-lg">Termos e privacidade</h2>
      <p class="small sub">O que o app coleta, para quê, por quanto tempo e os seus direitos (LGPD).</p>
      <Linha href="#privacidade" icone="book" titulo="Privacidade" />
      <Linha href="#termos" icone="book" titulo="Termos de uso" />
      <h3 style="margin-top:8px">Revogar o consentimento</h3>
      <p class="small sub">O app só funciona com o seu consentimento para o dado de saúde. Revogar = exportar os seus dados e apagar a conta, logo abaixo.</p>
    </Cartao>
    <SeusDados donaComOutras={dona && outras !== false} admin={dona} />
  </>;
}
