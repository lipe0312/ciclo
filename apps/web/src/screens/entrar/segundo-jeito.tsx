// #173 (docs/15 4.2.5) Depois dos códigos de recuperação: sugere um 2º jeito de entrar (outra passkey em outro aparelho, ou o
// Google além da passkey). "Agora não" fica sempre visível: nada aqui trava a conta recém-criada.
import { useState } from "preact/hooks";
import { api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { comFaceId, criarPasskey } from "./webauthn.ts";
import { erroCadastro } from "./convite.ts";

export function SegundoJeito({ google, onFim }: { google: boolean; onFim: () => void }) {
  const [busy, setBusy] = useState<"" | "passkey" | "google">("");
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState(false);
  const outraPasskey = async () => {
    setErro(""); setBusy("passkey");
    try { await comFaceId(() => criarPasskey({})); setFeito(true); } catch (e) { setErro(erroCadastro(e)); } finally { setBusy(""); }
  };
  const comGoogle = async () => {
    setErro(""); setBusy("google");
    try {
      const r = await comFaceId(() => api<{ url: string }>("POST", "/auth/google/inicio", { intencao: "vincular" }));
      if (!r.url.startsWith("https://accounts.google.com/")) throw new Error("endereço inesperado");
      location.assign(r.url);
    } catch (e) { setErro(erroCadastro(e)); setBusy(""); }
  };
  if (feito) return <div class="card hl cad-form">
    <p class="kicker">Conta protegida</p>
    <h2>Pronto: agora você entra de dois jeitos</h2>
    <button type="button" class="btn pri lg full" onClick={onFim}>Continuar<Icon id="arrow" /></button>
  </div>;
  return <div class="card hl cad-form">
    <p class="kicker">Conta criada</p>
    <h2>Adicione um 2º jeito de entrar</h2>
    <p class="small sub">Se você perder este aparelho, um segundo jeito evita ficar de fora. Leva menos de um minuto e dá para fazer depois, em Conta → Segurança.</p>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    <button type="button" class="btn pri lg full" disabled={!!busy} onClick={outraPasskey}><Icon id="key" />{busy === "passkey" ? "Aguardando o aparelho…" : "Criar passkey em outro aparelho"}</button>
    {google && <button type="button" class="btn lg full" disabled={!!busy} onClick={comGoogle}>{busy === "google" ? "Abrindo o Google…" : "Conectar o Google"}</button>}
    <button type="button" class="btn ghost full" disabled={busy === "passkey"} onClick={onFim}>Agora não</button>
  </div>;
}
