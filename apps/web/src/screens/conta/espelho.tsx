// #186 "Carregar espelho" (só no staging): o dono escolhe .espelho/espelho.json e o navegador dele envia para
// POST /api/dev/espelho (sessão + Face ID recente; nada de token ou cookie em arquivo). Mostra só as contagens devolvidas.
// Produção, túnel e local: o componente não renderiza nada (e a rota responde 404 lá).
import { useEffect, useRef, useState } from "preact/hooks";
import { HttpError, SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { espelhoVisivel, prepararEspelho, resumoEspelho } from "./espelho-regras.ts";

const MAX = 2 * 1024 * 1024; // o mesmo teto do servidor

export function CarregarEspelho() {
  const [visivel, setVisivel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState(false); // limpar pede um 2º toque (nunca confirm() do navegador)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!SERVER) return;
    fetch("/api/health", { credentials: "same-origin" }).then((r) => r.json()).then((h: { ambiente?: unknown }) => setVisivel(espelhoVisivel(h.ambiente))).catch(() => {});
  }, []);
  if (!visivel) return null;

  const falhou = (e: unknown) => setMsg({ ok: false, t: e instanceof HttpError ? e.message : (e as { name?: string })?.name ? erroPasskey(e) : "Sem conexão: nada foi alterado. Tente de novo." });
  const enviar = async (arq: File | undefined) => {
    if (!arq || busy) return;
    setMsg(null);
    if (arq.size > MAX) { setMsg({ ok: false, t: "O arquivo passa de 2 MB: gere o espelho de novo com npm run espelho." }); return; }
    setBusy(true);
    try {
      const p = prepararEspelho(await arq.text()); // allowlist no navegador: notas, e-mail e exames não saem daqui
      if (!p.ok) setMsg({ ok: false, t: p.t });
      else setMsg({ ok: true, t: resumoEspelho(await comFaceId(() => api("POST", "/api/dev/espelho", p.corpo))) });
    } catch (e) { falhou(e); }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };
  const limpar = async () => {
    if (busy) return;
    if (!confirmando) { setMsg(null); return setConfirmando(true); }
    setConfirmando(false); setMsg(null); setBusy(true);
    try { await comFaceId(() => api("DELETE", "/api/dev/espelho")); setMsg({ ok: true, t: "Dados de treino do staging apagados." }); } catch (e) { falhou(e); }
    setBusy(false);
  };

  return <>
    <h3 style="margin-top:8px">Espelho de testes (só no staging)</h3>
    <p class="small sub">Escolha o arquivo gerado por <b>npm run espelho</b> no Mac (.espelho/espelho.json). Ele <b>substitui</b> os dados de treino desta conta de testes. Pede o Face ID.</p>
    <input ref={ref} id="ct-espelho" type="file" accept="application/json,.json" hidden onChange={(e) => void enviar(e.currentTarget.files?.[0])} />
    <button type="button" class="btn full" disabled={busy} style="min-height:44px" onClick={() => ref.current?.click()}><Icon id="arrow" />{busy ? "Enviando…" : "Carregar espelho"}</button>
    {confirmando && <p class="small" role="alert" style="margin-top:8px">Apagar os dados de treino do staging? Isso não desfaz.</p>}
    <div class="row wrapx" style="gap:8px">
      <button type="button" class={confirmando ? "btn danger" : "btn"} disabled={busy} style="min-height:44px;flex:1" onClick={() => void limpar()}>{confirmando ? "Confirmar limpeza" : "Limpar espelho do staging"}</button>
      {confirmando && <button type="button" class="btn ghost" style="min-height:44px" onClick={() => setConfirmando(false)}>Cancelar</button>}
    </div>
    {msg && <div class={msg.ok ? "note" : "note entrar-erro"} role={msg.ok ? "status" : "alert"}><Icon id={msg.ok ? "check" : "warn"} />{msg.t}</div>}
  </>;
}
