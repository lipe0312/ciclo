// #216 Cópia semanal para o staging (Conta → Privacidade e dados, só na conta de treino com o espelho autorizado pela
// administração): gerar o token "espelho:ler" (Face ID; aparece uma vez), ver até quando vale e o último uso, e revogar.
// O token só lê a cópia sanitizada desta conta (nenhum nome, e-mail nem texto livre) e vence em 90 dias.
import { useEffect, useState } from "preact/hooks";
import { HttpError, api, souContaEmRevisao } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { dia } from "./comum.tsx";
import { Botao } from "../../lib/ui/botao.tsx";

interface Tok { id: string; createdAt: number; expiresAt: number; revokedAt: number | null; lastUsedAt: number | null; estado: "ativo" | "vencido" | "revogado" }
interface Estado { autorizado: boolean; tokens: Tok[] }

export function TokenEspelho() {
  const [st, setSt] = useState<Estado | null>(null);
  const [novo, setNovo] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState(false); // revogar pede um 2º toque
  const [erro, setErro] = useState("");
  const load = async () => setSt(await api<Estado>("GET", "/api/account/espelho-token"));
  useEffect(() => { if (!souContaEmRevisao()) load().catch(() => {}); }, []); // #565 em revisão a rota é barrada: não pede
  const ativo = st?.tokens.find((t) => t.estado === "ativo") ?? null;
  if (!st || (!st.autorizado && !ativo)) return null;

  const falhou = (e: unknown) => setErro(e instanceof HttpError ? e.message : (e as { name?: string })?.name ? erroPasskey(e) : "Sem conexão: nada mudou. Tente de novo.");
  const gerar = async () => {
    if (busy) return;
    setErro(""); setConfirmando(false); setBusy(true);
    try { const r = await comFaceId(() => api<{ token: string }>("POST", "/api/account/espelho-token", {})); setNovo(r.token); await load(); } catch (e) { falhou(e); }
    setBusy(false);
  };
  const revogar = async () => {
    if (!ativo || busy) return;
    if (!confirmando) { setErro(""); return setConfirmando(true); }
    setConfirmando(false); setBusy(true);
    try { await api("DELETE", `/api/account/espelho-token/${encodeURIComponent(ativo.id)}`); setNovo(""); await load(); toast("Token revogado"); } catch (e) { falhou(e); }
    setBusy(false);
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(novo); toast("Token copiado"); } catch { toast("Copie o token acima", { tom: "info" }); } };

  return <>
    <h3 style="margin-top:8px">Cópia semanal para o staging</h3>
    <p class="small sub">Todo domingo de madrugada o ambiente de testes copia esta conta sozinho: só números e estrutura, sem nome, e-mail nem texto que você escreveu. O token só lê essa cópia e vence em 90 dias.</p>
    <p class="small" role="status">{ativo ? <>Token ativo até <b>{dia(ativo.expiresAt)}</b> · último uso: {dia(ativo.lastUsedAt)}</> : "Nenhum token ativo: a cópia semanal está parada."}</p>
    {novo && <div class="note" role="status"><Icon id="key" /><span class="conta-quebra">Copie agora e guarde no staging (o passo a passo está no guia de deploy). Ele não aparece de novo e o anterior foi revogado.<br /><code class="mono conta-quebra">{novo}</code></span></div>}
    {novo && <Botao cheio style="min-height:44px" onClick={() => void copiar()}>Copiar token</Botao>}
    {confirmando && <p class="small" role="alert" style="margin-top:8px">Revogar o token? A cópia de domingo para até você gerar outro.</p>}
    <div class="row wrapx" style="gap:8px">
      <Botao disabled={busy || !st.autorizado} style="min-height:44px;flex:1" onClick={() => void gerar()}><Icon id="key" />{ativo ? "Gerar outro" : "Gerar token"}</Botao>
      {ativo && <Botao v={confirmando ? "perigo" : "sec"} disabled={busy} style="flex:1" onClick={() => void revogar()}>{confirmando ? "Confirmar revogação" : "Revogar"}</Botao>}
      {confirmando && <Botao v="texto" style="min-height:44px" onClick={() => setConfirmando(false)}>Cancelar</Botao>}
    </div>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
  </>;
}
