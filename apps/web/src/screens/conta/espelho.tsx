// #186 "Carregar espelho" (só no staging): o dono escolhe .espelho/espelho.json e o navegador dele envia para
// POST /api/dev/espelho (sessão + Face ID recente; nada de token ou cookie em arquivo). Mostra só as contagens devolvidas.
// Produção, túnel e local: o componente não renderiza nada (e a rota responde 404 lá).
import { useEffect, useRef, useState } from "preact/hooks";
import { HttpError, SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { enviarEspelho, espelhoVisivel } from "./espelho-regras.ts";

const MAX_ENTRADA = 64 * 1024 * 1024; // só evita ler arquivo absurdo; o teto de 2 MB vale para o corpo sanitizado

export function CarregarEspelho() {
  const [visivel, setVisivel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState(false); // limpar pede um 2º toque (nunca confirm() do navegador)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const desde = useRef(0);
  useEffect(() => {
    if (!SERVER) return;
    fetch("/api/health", { credentials: "same-origin" }).then((r) => r.json()).then((h: { ambiente?: unknown }) => setVisivel(espelhoVisivel(h.ambiente))).catch(() => {});
  }, []);
  if (!visivel) return null;

  const falhou = (e: unknown) => setMsg({ ok: false, t: e instanceof HttpError ? e.message : (e as { name?: string })?.name ? erroPasskey(e) : "Sem conexão: nada foi alterado. Tente de novo." });
  const enviar = async (arq: File | undefined) => {
    if (!arq || busy) return;
    setConfirmando(false); setMsg(null);
    if (arq.size > MAX_ENTRADA) { setMsg({ ok: false, t: "O arquivo é grande demais para ler aqui: gere o espelho de novo com npm run espelho." }); return; }
    setBusy(true);
    try {
      // allowlist no navegador: notas, e-mail e exames não saem daqui
      // #215 espelho grande vai em lotes: mesma rota, um de cada vez (o 1º substitui; se um falhar, carregue de novo)
      setMsg(await enviarEspelho(await arq.text(), (corpo, l) => comFaceId(() => api("POST", l.de > 1
        ? `/api/dev/espelho?lote=${l.n}&de=${l.de}${l.carga ? `&carga=${encodeURIComponent(l.carga)}` : ""}` : "/api/dev/espelho", corpo))));
    } catch (e) { falhou(e); }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };
  const limpar = async () => {
    if (busy) return;
    if (!confirmando) { setMsg(null); desde.current = Date.now(); return setConfirmando(true); }
    if (Date.now() - desde.current < 400) return; // duplo toque acidental não confirma
    setConfirmando(false); setMsg(null); setBusy(true);
    try { await comFaceId(() => api("DELETE", "/api/dev/espelho")); setMsg({ ok: true, t: "Dados do espelho apagados do staging." }); } catch (e) { falhou(e); }
    setBusy(false);
  };

  return <>
    <h3 style="margin-top:8px">Espelho de testes (só no staging)</h3>
    <p class="small sub">Escolha o arquivo gerado por <b>npm run espelho</b> no Mac (.espelho/espelho.json). Ele <b>substitui</b> os dados de treino, diário, medidas e comida desta conta de testes. Pede o Face ID.</p>
    <input ref={ref} id="ct-espelho" type="file" accept="application/json,.json" hidden onChange={(e) => void enviar(e.currentTarget.files?.[0])} />
    <button type="button" class="btn full" disabled={busy} style="min-height:44px" onClick={() => ref.current?.click()}><Icon id="arrow" />{busy ? "Enviando…" : "Carregar espelho"}</button>
    {confirmando && <p class="small" role="alert" style="margin-top:8px">Apagar do staging os dados do espelho (treino, diário, medidas, comida, metas, modelos de refeição e dor)? Isso não desfaz.</p>}
    <div class="row wrapx" style="gap:8px">
      <button type="button" class={confirmando ? "btn danger" : "btn"} disabled={busy} style="min-height:44px;flex:1" onClick={() => void limpar()}>{confirmando ? "Confirmar limpeza" : "Limpar espelho do staging"}</button>
      {confirmando && <button type="button" class="btn ghost" style="min-height:44px" onClick={() => setConfirmando(false)}>Cancelar</button>}
    </div>
    {msg && <div class={msg.ok ? "note" : "note entrar-erro"} role={msg.ok ? "status" : "alert"}><Icon id={msg.ok ? "check" : "warn"} />{msg.t}</div>}
  </>;
}
