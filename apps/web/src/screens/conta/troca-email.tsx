// #288 Conta → Segurança (só a conta de administração): trocar o e-mail com a passkey e o Face ID na hora. Nenhum e-mail é
// enviado (o app não tem mensageria): a prova é a passkey. O e-mail novo é digitado duas vezes; o antigo sai da conta por
// completo e todas as sessões da administração caem, inclusive esta. Uma troca a cada 7 dias (o servidor confere tudo de novo).
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { Icon } from "../../lib/ui/index.tsx";
import { erroPasskey, temPasskey, trocarEmailComPasskey } from "../entrar/webauthn.ts";
import { dia, limparNavegador } from "./comum.tsx";
import { JANELA_MS, tocar } from "./dois-toques.ts";
import type { Pedido } from "./dois-toques.ts";

export interface InfoAdmin { emailTrocadoEm: number | null; proximaTrocaEm: number | null; passkeysMin: number }

const frase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1) + ".";

export function TrocaEmail({ info }: { info: InfoAdmin }) {
  const [email, setEmail] = useState("");
  const [conf, setConf] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [armado, setArmado] = useState(false); // #432 2 toques em vez de confirm(): o 1º arma por 3 s
  const pedido = useRef<Pedido | null>(null), t = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(t.current), []);
  const espera = info.proximaTrocaEm != null && info.proximaTrocaEm > Date.now();
  const trocar = async (e: Event) => {
    e.preventDefault();
    const v = C.validarTrocaEmail({ email, confirmacao: conf }, null);
    if (!v.ok) { setErro(frase(v.erro)); return; }
    const r = tocar(pedido.current, Date.now());
    pedido.current = r.pedido; setArmado(!!r.pedido); clearTimeout(t.current);
    if (r.pedido) t.current = setTimeout(() => { pedido.current = null; setArmado(false); }, JANELA_MS);
    if (!r.confirmou) return;
    setErro(""); setBusy(true);
    try {
      await trocarEmailComPasskey(v.email, conf);
      limparNavegador(); location.hash = "#entrar"; location.reload();
    } catch (x) { setErro(erroPasskey(x)); } finally { setBusy(false); }
  };
  return <section class="card conta-sec" aria-labelledby="ct-em">
    <h2 id="ct-em">E-mail da administração</h2>
    <p class="small sub">Nenhum e-mail é enviado: a confirmação é a passkey deste aparelho com o Face ID, na hora. O e-mail antigo sai da conta por completo (inclusive do Google) e todas as sessões da administração caem. Uma troca a cada 7 dias.</p>
    {info.emailTrocadoEm != null && <p class="small sub">Última troca em {dia(info.emailTrocadoEm)}.</p>}
    {espera
      ? <p class="small">Uma troca a cada 7 dias: a próxima fica liberada em {dia(info.proximaTrocaEm)}.</p>
      : <form class="conta-form troca-email" onSubmit={trocar} noValidate>
        {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
        <label class="f" for="em-novo">E-mail novo</label>
        <input id="em-novo" class="input" type="email" inputMode="email" autocomplete="off" autoCapitalize="none" spellcheck={false} maxLength={254}
          value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
        <label class="f" for="em-conf">Repita o e-mail novo</label>
        <input id="em-conf" class="input" type="email" inputMode="email" autocomplete="off" autoCapitalize="none" spellcheck={false} maxLength={254}
          value={conf} onInput={(e) => setConf(e.currentTarget.value)} />
        {!temPasskey() && <p class="tiny sub">Este navegador não usa passkey: troque pelo aparelho com o Face ID.</p>}
        <button type="submit" class={`btn full${armado ? " danger armado" : ""}`} disabled={busy || !temPasskey() || !email || !conf} aria-describedby={!busy && (!email || !conf) ? "em-dica" : undefined}><Icon id="key" />{busy ? "Aguardando o Face ID…" : armado ? "Toque de novo: todas as sessões caem" : "Trocar com Face ID"}</button>
        {!busy && (!email || !conf) && <p id="em-dica" class="tiny sub">Preencha os dois e-mails iguais.</p>}
      </form>}
  </section>;
}
