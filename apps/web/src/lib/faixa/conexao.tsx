// #504 Conexão: a pílula de status e a faixa "Sem conexão" viraram uma peça só, leve, no cabeçalho. Só aparece quando há o que dizer:
// sem rede (ou com alterações na fila), o servidor não respondeu ao abrir ("Não sincronizou", toque tenta de novo), "De volta online"
// por 3 s quando o sinal volta, e "Demonstração" no ?demo. #740 com a rede de pé e alterações na fila: enviando, pendente ou falhou (nunca "salvo"). Sem vidro, brilho nem emoji. No celular o texto quebra em duas linhas curtas.
import type { FunctionComponent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { SERVER, estadoDaFila, queue, tentarDeNovo } from "../api/index.ts";
import type { Q } from "../api/index.ts";

export type TomConexao = "demo" | "fora" | "sync" | "ok" | "enviando" | "pendente" | "falhou";
const alteracoes = (n: number) => `${n} ${n === 1 ? "alteração" : "alterações"}`;
/** Texto da peça (puro): [tom, 1ª parte, 2ª parte visível, parte só para o leitor de tela] ou null = nada a dizer. */
export function textoConexao(servidor: boolean, online: boolean, fila: number, voltou: boolean, semSync = false, e: { enviando?: boolean; falhas?: number; semQueda?: boolean } = {}): [TomConexao, string, string, string] | null {
  if (!servidor) return ["demo", "Demonstração", "", ""];
  if (!online) return ["fora", "Sem conexão", "salvo no aparelho", fila ? `${alteracoes(fila)} na fila` : ""];
  if (fila && e.enviando) return ["enviando", "Enviando", alteracoes(fila), ""];
  if (fila && e.falhas) return ["falhou", `${e.falhas} não ${e.falhas === 1 ? "foi salva" : "foram salvas"}`, "tentar de novo", `${alteracoes(fila)} na fila`];
  if (fila) return ["pendente", `${fila} ${fila === 1 ? "pendente" : "pendentes"}`, "enviar agora", ""];
  if (semSync) return ["sync", "Não sincronizou", "tentar de novo", ""];
  return voltou ? ["ok", e.semQueda ? "Tudo enviado" : "De volta online", "", ""] : null;
}

/** #740 O que o leitor de tela ouve (puro): só quando o estado muda para a pessoa. null = mantém o que já foi dito: a tentativa automática
 *  não fala; a do toque, sim. Sem o total que cresce a cada registro. */
export function anuncioConexao(tom: TomConexao | undefined, falhas: number, texto: string, toque: boolean): string | null {
  if (!tom || tom === "demo") return "";
  if (tom === "enviando") return toque ? "Enviando" : null;
  if (tom === "pendente") return "Há registros neste aparelho esperando o envio";
  if (tom === "falhou") return `${alteracoes(falhas)} não ${falhas === 1 ? "foi salva" : "foram salvas"}`;
  return tom === "fora" ? "Sem conexão. O que você registrar fica no aparelho" : texto;
}

// a região viva é uma só (a da peça); a pergunta dos registros sem dono fala por ela
let falar = (_: string) => {};
/** #739 Registros feitos sem se saber de quem era o aparelho: a pergunta (./orfaos.tsx) baixa só quando há algum. */
export function Orfaos() {
  const [Pergunta, setPergunta] = useState<FunctionComponent<{ dizer: (t: string) => void }> | null>(null);
  const ha = estadoDaFila().orfaos > 0;
  useEffect(() => { if (ha && !Pergunta) import("./orfaos.tsx").then((m) => setPergunta(() => m.Pergunta), () => {}); }, [ha]);
  return ha && Pergunta ? <Pergunta dizer={(t) => falar(t)} /> : null;
}

// o arranque (main.tsx) marca quando /api/state falhou com a rede de pé; o toque tenta de novo pela função que ele passou
let tentar: (() => Promise<unknown>) | null = null, avisar = () => {};
export function semSincronizar(f: (() => Promise<unknown>) | null) { tentar = f; avisar(); }

export function Conexao() {
  const [, setT] = useState(0), [voltou, setVoltou] = useState(false), [tentando, setTentando] = useState(false);
  const [Descartar, setDescartar] = useState<FunctionComponent | null>(null);
  const recusadas = useRef<Set<Q> | null>(null);
  recusadas.current ??= new Set(queue.filter((x) => x.falha)); // o que já estava recusado ao abrir não vira aviso de novo
  const q = estadoDaFila(), fora = !!SERVER && (!navigator.onLine || q.total > 0), antes = useRef(fora), caiu = useRef(false);
  if (!navigator.onLine) caiu.current = true; // #740 a fila que esperou só o servidor termina em "Tudo enviado"
  useEffect(() => { const f = () => setT((x) => x + 1); avisar = f; addEventListener("online", f); addEventListener("offline", f); return () => { avisar = () => {}; removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  useEffect(() => { const era = antes.current; antes.current = fora; if (!era || fora) return; setVoltou(true); const t = setTimeout(() => { setVoltou(false); caiu.current = false; }, 3000); return () => clearTimeout(t); }, [fora]);
  useEffect(() => {
    if (!q.falhas) return void recusadas.current!.clear(); // saiu tudo (ou voltou a tentar): uma nova recusa avisa de novo
    import("./descartar.tsx").then((m) => { setDescartar(() => m.Descartar); m.avisarSeries(recusadas.current!); }, () => {});
  }, [q.falhas, q.recusados]);
  const c = textoConexao(!!SERVER, navigator.onLine, q.total, voltou && !fora && !q.recusou, !!tentar, { ...q, semQueda: !caiu.current });
  const [toque, setToque] = useState(false), [dito, setDito] = useState("");
  const fala = anuncioConexao(c?.[0], q.falhas, c?.[1] ?? "", toque);
  useEffect(() => { if (fala !== null) setDito(fala); }, [fala]);
  useEffect(() => { falar = setDito; return () => { falar = () => {}; }; }, []);
  // a região viva é uma só e já está na tela antes de haver o que dizer; a peça não fala por conta própria
  const regiao = <span class="sr" role="status" key="fala">{dito}</span>;
  if (!c) return <>{regiao}</>;
  const [tom, a, b, sr] = c;
  const dentro = <><i aria-hidden="true" /><span class="cx-t"><span>{a}</span>{b && <span class="cx-b"><span class="cx-sep"> · </span>{b}</span>}{sr && <span class="sr"> · {sr}</span>}</span></>;
  if (tom === "pendente" || tom === "falhou") return <>{regiao}<div class="conexao-par">
    <button type="button" class={`conexao ${tom}`} onClick={() => { setToque(true); void tentarDeNovo().finally(() => setToque(false)); }}>{dentro}</button>
    {tom === "falhou" && Descartar && <Descartar />}</div></>;
  if (tom === "sync") return <>{regiao}<button type="button" class="conexao sync" aria-busy={tentando || undefined} disabled={tentando}
    onClick={() => { const f = tentar; if (!f) return; setTentando(true); void f().then(() => semSincronizar(null), () => {}).finally(() => setTentando(false)); }}>{dentro}</button></>;
  return <>{regiao}<p class={`conexao ${tom}`}>{dentro}</p></>;
}
