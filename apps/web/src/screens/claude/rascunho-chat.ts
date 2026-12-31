// #757 O que foi escrito no Chat e ainda não saiu sobrevive a recarregar: fica no rascunho preso à conta (lib/store/rascunhos.ts), com a
// conversa aberta e a posição da rolagem. A memória (S.ui.inboxDraft) também tem dono: trocou a conta, nada dela fica para a próxima.
import { useEffect, useState } from "preact/hooks";
import { S, commit } from "../../lib/store/index.ts";
import { toast } from "../../lib/ui/index.tsx";
import { apagarRascunho, apagarSeEnviado, contaDoRascunho, descarregar, gravarRascunho, lerRascunho, mexidoHa } from "../../lib/store/rascunhos.ts";
import { aoSair } from "../../lib/ciclo-vida/index.ts";
import { abrirConversa, chat, novaConversa } from "./conversa.ts";

const ID = "chat";
/** `c`: a conversa aberta; `r`: quanto a rolagem estava acima do fim (px). */
interface Guardado { t: string; c?: string; r?: number }
let dona = "";

/** A conta de agora é a do texto em memória? Trocou, ele some (junto com a conversa) antes de ser mostrado ou gravado. */
function daConta(): boolean {
  const c = contaDoRascunho();
  if (!c) return false;
  if (dona && dona !== c) { S.ui.inboxDraft = ""; novaConversa(); }
  dona = c;
  return true;
}

// no computador a conversa rola dentro do painel; no celular, na página
const rolador = () => { const el = document.querySelector?.<HTMLElement>(".ch .cv-painel-rola"); return el && el.scrollHeight > el.clientHeight + 1 ? el : document.documentElement; };
function acimaDoFim(): number {
  const el = rolador();
  const r = Math.round(el.scrollHeight - el.scrollTop - el.clientHeight);
  return r > 40 ? r : 0;
}
function voltarRolagem(r: number) {
  const el = rolador();
  el.scrollTop = el.scrollHeight - el.clientHeight - r;
}

/** Cada mexida no texto. Vazio apaga. */
export function guardarChat(texto: string) {
  if (!daConta()) return;
  if (!texto.trim()) return apagarRascunho(ID);
  const r = acimaDoFim();
  gravarRascunho(ID, { t: texto, ...(chat.conversaId ? { c: chat.conversaId } : {}), ...(r ? { r } : {}) } satisfies Guardado);
}
/** Enviado (ou já na fila): sai, a não ser que outra coisa tenha sido escrita enquanto isso. */
export function chatEnviado(texto: string) {
  apagarSeEnviado<Guardado | undefined>(ID, (g) => g?.t.trim() === texto);
}
export function descartarChat() { S.ui.inboxDraft = ""; apagarRascunho(ID); commit(); }
/** `#chat?texto=`: o texto do link entra no composer; o que estava por enviar não some calado. */
export function trocarChat(texto: string) {
  const salvo = daConta() ? lerRascunho<Guardado>(ID)?.t : "", antes = S.ui.inboxDraft || salvo, de = contaDoRascunho();
  const por = (t: string) => { S.ui.inboxDraft = t; guardarChat(t); commit(); };
  por(texto);
  if (!antes?.trim() || antes.trim() === texto) return;
  toast("Sua mensagem não enviada foi trocada pelo texto do link", { tom: "info", acao: { rotulo: "Desfazer", fn: () => {
    if (contaDoRascunho() === de && (!S.ui.inboxDraft || S.ui.inboxDraft === texto)) por(antes); // o que foi escrito depois fica
  } } });
}

/** Na tela do Chat: traz de volta o que não foi enviado. Devolve se é um rascunho recuperado (para o aviso com o "Descartar") e como
 *  deixar de dizer isso (o texto foi trocado). */
export function useRascunhoChat(): [boolean, () => void] {
  const [recuperado, setRecuperado] = useState(false);
  const conta = contaDoRascunho();
  useEffect(() => {
    if (!daConta() || S.ui.inboxDraft) return;
    const g = lerRascunho<Guardado>(ID);
    if (!g?.t) return;
    S.ui.inboxDraft = g.t; setRecuperado(true); commit();
    if (g.c && (!chat.conversaId || chat.conversaId === g.c) && !chat.msgs.length) {
      void abrirConversa(g.c, true).then(() => { if (g.r) setTimeout(() => voltarRolagem(g.r!), 100); });
    }
  }, [conta]);
  // enviado ou apagado: o que for escrito depois não é "recuperado"
  useEffect(() => { if (recuperado && !S.ui.inboxDraft) setRecuperado(false); });
  // sair da frente guarda onde a rolagem parou, sem renovar o prazo do rascunho
  useEffect(() => aoSair(() => {
    const g = daConta() ? lerRascunho<Guardado>(ID) : undefined;
    if (!g) return;
    const { r: _, ...resto } = g, r = acimaDoFim();
    gravarRascunho(ID, r ? { ...resto, r } : resto, Date.now() - mexidoHa(ID));
    descarregar();
  }), []);
  return [recuperado && !!S.ui.inboxDraft, () => setRecuperado(false)];
}
