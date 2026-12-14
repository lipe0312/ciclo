// #288 Conta → Segurança (só a conta de administração): trocar o e-mail com a passkey e o Face ID na hora. Nenhum e-mail é
// enviado (o app não tem mensageria): a prova é a passkey. O e-mail novo é digitado duas vezes; o antigo sai da conta por
// completo e todas as sessões da administração caem, inclusive esta. Uma troca a cada 7 dias (o servidor confere tudo de novo).
import { useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { Icon } from "../../lib/ui/index.tsx";
import { erroPasskey, temPasskey, trocarEmailComPasskey } from "../entrar/webauthn.ts";
import { dia, limparNavegador } from "./comum.tsx";
import { useDoisToques } from "./dois-toques.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Botao } from "../../lib/ui/botao.tsx";

export interface InfoAdmin { emailTrocadoEm: number | null; proximaTrocaEm: number | null; passkeysMin: number }

const frase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1) + ".";

export function TrocaEmail({ info }: { info: InfoAdmin }) {
  const [email, setEmail] = useState("");
  const [conf, setConf] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const { armado, toque, desarmar, semRepeticao } = useDoisToques(); // #432 2 toques em vez de confirm()
  const espera = info.proximaTrocaEm != null && info.proximaTrocaEm > Date.now();
  const trocar = async (e: Event) => {
    e.preventDefault();
    const v = C.validarTrocaEmail({ email, confirmacao: conf }, null);
    if (!v.ok) { setErro(frase(v.erro)); return; }
    if (!toque()) return;
    setErro(""); setBusy(true);
    try {
      await trocarEmailComPasskey(v.email, conf);
      limparNavegador(); location.hash = "#entrar"; location.reload();
    } catch (x) { setErro(erroPasskey(x)); } finally { setBusy(false); }
  };
  return <Cartao tag="section" cls="conta-sec" aria-labelledby="ct-em">
    <h2 id="ct-em">E-mail da administração</h2>
    <p class="small sub">Nenhum e-mail é enviado: a confirmação é a passkey deste aparelho com o Face ID, na hora. O e-mail antigo sai da conta por completo (inclusive do Google) e todas as sessões da administração caem. Uma troca a cada 7 dias.</p>
    {info.emailTrocadoEm != null && <p class="small sub">Última troca em {dia(info.emailTrocadoEm)}.</p>}
    {espera
      ? <p class="small">Uma troca a cada 7 dias: a próxima fica liberada em {dia(info.proximaTrocaEm)}.</p>
      : <form class="conta-form troca-email" onSubmit={trocar} onKeyDown={semRepeticao} noValidate aria-live="polite">
        {armado && <p class="small" role="alert">Trocar derruba todas as sessões da administração, inclusive esta. Toque de novo em 3 s para seguir.</p>}
        {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
        <label class="f" for="em-novo">E-mail novo</label>
        <input id="em-novo" class="input" type="email" inputMode="email" autocomplete="off" autoCapitalize="none" spellcheck={false} maxLength={254}
          value={email} onInput={(e) => { desarmar(); setEmail(e.currentTarget.value); }} />
        <label class="f" for="em-conf">Repita o e-mail novo</label>
        <input id="em-conf" class="input" type="email" inputMode="email" autocomplete="off" autoCapitalize="none" spellcheck={false} maxLength={254}
          value={conf} onInput={(e) => { desarmar(); setConf(e.currentTarget.value); }} />
        {!temPasskey() && <p class="tiny sub">Este navegador não usa passkey: troque pelo aparelho com o Face ID.</p>}
        <Botao type="submit" v={armado ? "perigo" : "sec"} cheio cls={armado ? "armado" : undefined} disabled={busy || !temPasskey() || !email || !conf} aria-describedby={!busy && (!email || !conf) ? "em-dica" : undefined}><Icon id="key" />{busy ? "Aguardando o Face ID…" : armado ? "Toque de novo: todas as sessões caem" : "Trocar com Face ID"}</Botao>
        {!busy && (!email || !conf) && <p id="em-dica" class="tiny sub">Preencha os dois e-mails iguais.</p>}
      </form>}
  </Cartao>;
}
