// #173 (docs/15 4.2.5) Depois dos códigos de recuperação: sugere um 2º jeito de entrar (outra passkey em outro aparelho, ou o
// Google além da passkey). "Agora não" fica sempre visível: nada aqui trava a conta recém-criada.
import { useState } from "preact/hooks";
import { api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { comFaceId, criarPasskey } from "./webauthn.ts";
import { erroCadastro } from "./convite.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { useAceiteGoogle } from "./aceite-google.tsx"; // #642

export function SegundoJeito({ google, onFim }: { google: boolean; onFim: () => void }) {
  const [busy, setBusy] = useState<"" | "passkey" | "google">("");
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState(false);
  const outraPasskey = async () => {
    setErro(""); setBusy("passkey");
    try { await comFaceId(() => criarPasskey({})); setFeito(true); } catch (e) { setErro(erroCadastro(e)); } finally { setBusy(""); }
  };
  const aceite = useAceiteGoogle();
  const comGoogle = async () => {
    if (!aceite.pronto()) return;
    setErro(""); setBusy("google");
    try {
      const r = await comFaceId(() => api<{ url: string }>("POST", "/auth/google/inicio", { intencao: "vincular", ...aceite.corpo() }));
      if (!r.url.startsWith("https://accounts.google.com/")) throw new Error("endereço inesperado");
      location.assign(r.url);
    } catch (e) { setErro(erroCadastro(e)); setBusy(""); }
  };
  if (feito) return <Cartao marcado cls="cad-form">
    <p class="kicker">Conta protegida</p>
    <h2>Pronto: agora você entra de dois jeitos</h2>
    <Botao v="pri" grande cheio onClick={onFim}>Continuar<Icon id="arrow" /></Botao>
  </Cartao>;
  return <Cartao marcado cls="cad-form">
    <p class="kicker">Conta criada</p>
    <h2>Adicione um 2º jeito de entrar</h2>
    <p class="small sub">Se você perder este aparelho, um segundo jeito evita ficar de fora. Leva menos de um minuto e dá para fazer depois, em Conta → Segurança.</p>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    <Botao v="pri" grande cheio disabled={!!busy} onClick={outraPasskey}><Icon id="key" />{busy === "passkey" ? "Aguardando o aparelho…" : "Criar passkey em outro aparelho"}</Botao>
    {google && aceite.no}
    {google && <Botao grande cheio disabled={!!busy} onClick={comGoogle} aria-describedby="av-google">{busy === "google" ? "Abrindo o Google…" : "Conectar o Google"}</Botao>}
    <Botao v="texto" cheio disabled={busy === "passkey"} onClick={onFim}>Agora não</Botao>
  </Cartao>;
}
