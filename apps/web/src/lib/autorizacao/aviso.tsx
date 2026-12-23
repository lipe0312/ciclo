// #625 O pedido de autorização: o que vai, para quem e em que país; Aceitar ou Agora não. Em linha (mapa, chave) ou em folha
// (ditado, Chat). Recusar não tira nada: quem chama segue pelo caminho manual.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { AvisoEnvio, RecursoEnvio, SituacaoEnvio } from "@ciclo/core/envio-terceiros";
import { closeSheet, isSheetOpen, openSheet, SheetHead } from "../folha/index.tsx";
import { Botao } from "../ui/botao.tsx";
import { aceitarEnvio, aoMudarEnvios, consultarEnvio } from "./index.ts";
import "./autorizacao.css";

/** `solto` = fora de uma folha: o título vai junto. */
export function PedidoEnvio({ aviso, onAceito, onRecusar, solto }: { aviso: AvisoEnvio; onAceito?: () => void; onRecusar: () => void; solto?: boolean }) {
  const [busy, setBusy] = useState(false), [erro, setErro] = useState("");
  const aceitar = async () => {
    if (busy) return;
    setBusy(true); setErro("");
    try { await aceitarEnvio(aviso); onAceito?.(); }
    catch (e: any) { setErro(e?.status === 409 ? "O texto mudou. Feche e abra de novo." : "Não deu para gravar a autorização. Nada foi enviado."); }
    setBusy(false);
  };
  return <div class="aut" role="group" aria-label={aviso.titulo}>
    {solto && <p class="aut-t"><b>{aviso.titulo}</b></p>}
    <dl>
      <dt>O que vai</dt><dd>{aviso.vai}</dd>
      <dt>Para quem e em que país</dt>
      <dd><ul>{aviso.quem.map((q) => <li key={q.nome}><b>{q.nome}</b>: {q.pais}</li>)}</ul></dd>
    </dl>
    <p class="small sub">É opcional. Sem aceitar, o resto do app segue igual. Dá para retirar depois em Conta, Privacidade.</p>
    <a class="link44 tx" href="#privacidade?secao=operadores">Ler o texto</a>
    <div class="aut-b">
      <Botao onClick={onRecusar} disabled={busy}>Agora não</Botao>
      <Botao onClick={() => void aceitar()} disabled={busy}>{busy ? "Gravando…" : "Aceitar"}</Botao>{/* mesmo peso do "Agora não" */}
    </div>
    {erro && <p class="small aut-e" role="alert">{erro}</p>}
  </div>;
}

/** Pede e espera a resposta: true = aceitou agora; fechar de qualquer jeito = "Agora não". */
export function pedirNaFolha(aviso: AvisoEnvio): Promise<boolean> {
  if (isSheetOpen()) return pedirPorCima(aviso);
  return new Promise((resolver) => {
    let aceitou = false;
    openSheet(() => <><SheetHead kicker="Sua autorização" title={aviso.titulo} />
      <PedidoEnvio aviso={aviso} onAceito={() => { aceitou = true; closeSheet(); }} onRecusar={closeSheet} /></>, () => resolver(aceitou));
  });
}

/** Já há uma folha aberta (há uma só): o pedido vai num diálogo por cima, sem desmontar o que a pessoa estava escrevendo. */
function pedirPorCima(aviso: AvisoEnvio): Promise<boolean> {
  return new Promise((resolver) => {
    const d = document.createElement("dialog"), antes = document.activeElement as HTMLElement | null;
    let aceitou = false;
    d.className = "aut-dlg";
    d.setAttribute("aria-label", aviso.titulo);
    const sair = () => d.close();
    for (const t of ["keydown", "pointerdown", "touchstart"]) d.addEventListener(t, (e) => e.stopPropagation()); // Esc, Tab e arrasto são do diálogo, não da folha de baixo
    d.addEventListener("close", () => { removeEventListener("hashchange", sair); render(null, d); d.remove(); antes?.focus?.({ preventScroll: true }); resolver(aceitou); });
    addEventListener("hashchange", sair); // voltar = Agora não
    (document.querySelector(".sheet") ?? document.body).appendChild(d); // dentro da folha: o foco não é puxado de volta
    render(<PedidoEnvio aviso={aviso} solto onAceito={() => { aceitou = true; sair(); }} onRecusar={sair} />, d);
    d.showModal();
  });
}

/** Antes de usar: pede se faltar. "ok" = pode; "recusado" = a pessoa disse agora não; o resto = não dá (desligado ou sem conexão). */
export async function garantirEnvio(recurso: RecursoEnvio): Promise<"ok" | "recusado" | "desligado" | "sem_conexao"> {
  const s = await consultarEnvio(recurso);
  if (!s) return "sem_conexao";
  if (s.estado === "ok") return "ok";
  if (s.estado !== "sem_aceite" || !s.disponivel) return "desligado";
  return (await pedirNaFolha(s.aviso)) ? "ok" : "recusado";
}

/** A situação de um recurso para a tela. undefined = conferindo; null = sem resposta. Relê quando a pessoa aceita. */
export function useEnvio(recurso: RecursoEnvio): SituacaoEnvio | null | undefined {
  const [s, set] = useState<SituacaoEnvio | null>();
  useEffect(() => {
    let vivo = true;
    const ler = () => void consultarEnvio(recurso).then((x) => { if (vivo) set(x); });
    ler();
    const sair = aoMudarEnvios(ler);
    return () => { vivo = false; sair(); };
  }, [recurso]);
  return s;
}
