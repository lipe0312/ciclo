// #625 O pedido de autorização: o que vai, para quem, para quê, em que país e a frase que será gravada; Aceitar ou Agora não. Em
// linha (mapa, chave) ou em folha (ditado, Chat). Recusar não tira nada: quem chama segue pelo caminho manual, e o "Agora não" fica
// lembrado, com um "Autorizar" discreto para quem mudar de ideia.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { AvisoEnvio, PedidoTela, SituacaoEnvio } from "@ciclo/core/envio-terceiros";
import { DADOS_SAUDE_IA } from "@ciclo/core/dados-ia";
import { closeSheet, isSheetOpen, openSheet, SheetHead } from "../folha/index.tsx";
import { Botao } from "../ui/botao.tsx";
import { aceitarEnvio, aoMudarEnvios, consultarEnvio, lembrarRecusa, recusou } from "./index.ts";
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
      <dt>Para quê</dt>
      <dd>{aviso.quem.map((q) => q.para).join("; ")}</dd>
    </dl>
    <p class="small sub">É opcional. Sem aceitar, o resto do app segue igual. Dá para retirar depois em Conta, Privacidade.</p>
    <p class="small">Ao tocar em Aceitar, você marca: “{aviso.frase}”.</p>
    <a class="link44" href="#privacidade?secao=operadores">Ler o texto</a>{/* linha própria: caixa de 44 px de verdade (não o .tx de link no meio do texto) */}
    <div class="aut-b">
      <Botao onClick={() => { lembrarRecusa(aviso); onRecusar(); }} disabled={busy}>Agora não</Botao>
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

/** Antes de usar: pede se faltar (quem já disse "agora não" não é perguntado de novo). "ok" = pode; o resto = não dá. */
export async function garantirEnvio(pedido: PedidoTela): Promise<"ok" | "recusado" | "desligado" | "sem_conexao"> {
  const s = await consultarEnvio(pedido);
  if (!s) return "sem_conexao";
  if (s.estado === "ok") return "ok";
  if (s.estado !== "sem_aceite" || !s.disponivel) return "desligado";
  return !recusou(s.aviso) && (await pedirNaFolha(s.aviso)) ? "ok" : "recusado";
}

/** A situação de um pedido para a tela. undefined = conferindo; null = sem resposta. Relê quando a pessoa decide e quando a tela
 *  volta ao foco (o aceite pode ter sido retirado em outra aba ou aparelho). */
export function useEnvio(pedido: PedidoTela): SituacaoEnvio | null | undefined {
  const [s, set] = useState<SituacaoEnvio | null>();
  const [, redesenhar] = useState(0);
  useEffect(() => {
    let vivo = true;
    const ler = () => void consultarEnvio(pedido).then((x) => { if (vivo) { set(x); redesenhar((n) => n + 1); } });
    ler();
    const sair = aoMudarEnvios(ler);
    globalThis.addEventListener?.("focus", ler);
    return () => { vivo = false; sair(); globalThis.removeEventListener?.("focus", ler); };
  }, [pedido]);
  return s;
}

/** O "Autorizar" discreto de quem disse agora não: só aparece enquanto falta o aceite. */
export function Autorizar({ pedido, onAceito }: { pedido: PedidoTela; onAceito?: () => void }) {
  const s = useEnvio(pedido);
  if (s?.estado !== "sem_aceite" || !s.disponivel || !recusou(s.aviso)) return null;
  return <Botao v="texto" cls="aut-de-novo" onClick={() => void pedirNaFolha(s.aviso).then((ok) => { if (ok) onAceito?.(); })}>Autorizar</Botao>;
}

/** IA da própria pessoa enquanto o item não vale: diz para onde vai, o país e que há dado de saúde. Só aviso: nada é gravado. */
export function AvisoIaPropria({ s, nome }: { s: SituacaoEnvio; nome?: string }) {
  const quem = s.aviso.quem.filter((q) => !nome || q.nome === nome);
  return <p class="small aut-info">{nome ? "Com essa chave" : "Ao conectar"}, o que você pedir vai para {quem.map((q) => `${q.nome} (${q.pais})`).join(", ")}, fora do Brasil, com dados de saúde: {DADOS_SAUDE_IA}.</p>;
}
