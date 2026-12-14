// #506 PWA aberto por dias: depois de um deploy, a página antiga pede um pedaço (chunk) com hash que não existe mais e o import()
// falha. Um recarregamento pega o index novo. Limites: 1 por janela de 60 s e 2 por aba (sessionStorage), para não entrar em laço;
// sem sinal não adianta; com treino em andamento ou texto sendo digitado não recarrega (apagaria o que a pessoa escreve): avisa
// ("Nova versão do app · Recarregar") e deixa o toque decidir. Se repetir, a tela mostra o erro com "Tentar de novo".
const CHAVE = "ciclo:v1:recarga-chunk", CHAVE_N = "ciclo:v1:recarga-chunk-n", JANELA = 60_000, MAX_POR_ABA = 2;
type Armazem = Pick<Storage, "getItem" | "setItem">;
let pode = () => true;
let avisa: () => void = () => {};
let avisou = false;
/** O app diz quando recarregar é seguro (ex.: sem treino em andamento). */
export const setPodeRecarregar = (f: () => boolean) => { pode = f; };
/** Como o app avisa que há versão nova quando não pode recarregar sozinho (toast com "Recarregar"). */
export const setAvisoRecarga = (f: () => void) => { avisa = f; avisou = false; };

const SO_CLICK = new Set(["button", "submit", "reset", "hidden", "checkbox", "radio", "range", "file", "image", "color"]);
type Campo = { localName?: string; type?: string; value?: string; defaultValue?: string; isContentEditable?: boolean };
type Doc = { activeElement?: Campo | null; querySelectorAll: (s: string) => ArrayLike<Campo> };
const digitavel = (e: Campo) => (e.localName === "input" && !SO_CLICK.has((e.type ?? "text").toLowerCase())) || e.localName === "textarea" || e.isContentEditable === true;
/** Há campo de texto com foco ou com valor diferente do original? (conservador: na dúvida, é "sim"). */
export function editando(doc: Doc | null = typeof document === "undefined" ? null : (document as unknown as Doc)): boolean {
  if (!doc) return false;
  const a = doc.activeElement;
  if (a && (digitavel(a) || a.localName === "select")) return true;
  return Array.from(doc.querySelectorAll("input,textarea,[contenteditable]")).some((e) => digitavel(e) && (e.isContentEditable || (e.value ?? "") !== (e.defaultValue ?? "")));
}

/** Recarrega, se for seguro e dentro dos limites; devolve se recarregou. Tudo injetável para teste. */
export function recarregarPorChunk(o: { agora?: number; armazem?: Armazem | null; online?: boolean; recarregar?: () => void; doc?: Doc | null; avisar?: () => void } = {}): boolean {
  const agora = o.agora ?? Date.now(), online = o.online ?? (typeof navigator === "undefined" ? true : navigator.onLine);
  if (!online || !pode()) return false;
  let ar: Armazem | null = null;
  try { ar = o.armazem === undefined ? sessionStorage : o.armazem; } catch { ar = null; }
  if (!ar) return false; // sem como guardar a guarda, não arrisca laço
  try {
    const ultima = Number(ar.getItem(CHAVE)), n = Number(ar.getItem(CHAVE_N)) || 0;
    if (n >= MAX_POR_ABA) return false;
    if (Number.isFinite(ultima) && ultima > 0 && agora - ultima < JANELA) return false;
    if (editando(o.doc === undefined ? undefined : o.doc)) { if (!avisou) { avisou = true; (o.avisar ?? avisa)(); } return false; }
    ar.setItem(CHAVE, String(agora)); ar.setItem(CHAVE_N, String(n + 1));
  } catch { return false; }
  (o.recarregar ?? (() => location.reload()))();
  return true;
}
