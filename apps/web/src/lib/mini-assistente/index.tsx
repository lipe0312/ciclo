// Mini-assistente de 1ª vez (#41): 2 a 4 passos no estilo do quiz, para as telas de cadastro mais fundo (Academias, Comida, Diário, Corpo).
// Cada tela só passa os passos; aqui ficam a barra, o Voltar/Continuar, o "Fazer manual" (quem prefere o formulário atual) e o estado
// "visto" por tela, guardado no perfil (meta.assistentes), então vale em todos os aparelhos. Nunca bloqueia: sempre dá para sair.
import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { S, commit } from "../store/index.ts";
import { profileChanged } from "../store/regras.ts";
import { Icon, toast } from "../ui/index.tsx";
import { textoDoErro } from "../aviso/texto.ts";
import { Botao } from "../ui/botao.tsx";
import { Barra } from "../ui/barra.tsx";

export interface PassoMini {
  id: string; title: string; sub?: string;
  /** o "Continuar" só liga quando é verdadeiro (padrão: sempre) */
  ok?: boolean;
  /** passo opcional: o botão diz "Pular" em vez de "Continuar" enquanto não há resposta */
  pular?: boolean;
  /** a tela do passo (o estado das respostas fica com quem chama). #79 é chamada como função, nunca como <Componente />:
   *  uma função nova a cada render viraria outro componente e o Preact remontaria o <input> (o teclado fecha a cada letra). */
  tela: () => ComponentChildren;
}

/** O assistente desta tela já foi visto (concluído ou dispensado com "Fazer manual")? */
export const assistenteVisto = (tela: string): boolean => S.profile.meta?.assistentes?.[tela] === true;
/** Marca como visto e grava no perfil (some nas próximas vezes, em qualquer aparelho). */
export function marcarAssistente(tela: string) {
  if (assistenteVisto(tela)) return;
  S.profile.meta = { ...S.profile.meta, assistentes: { ...S.profile.meta?.assistentes, [tela]: true } };
  profileChanged(); commit();
}

export function MiniAssistente({ tela, passos, concluir = "Concluir", onFim, onManual, passoInicial = 0, onPasso }: {
  tela: string; passos: PassoMini[]; concluir?: string;
  /** roda no último passo; se der erro, o assistente fica aberto e mostra a mensagem */
  onFim: () => void | Promise<void>;
  /** "Fazer manual": segue para o formulário de sempre */
  onManual: () => void;
  /** #739 retomar de onde parou e saber onde está (rascunho de quem chama) */ passoInicial?: number; onPasso?: (i: number) => void;
}) {
  const [i, setIdx] = useState(passoInicial), [busy, setBusy] = useState(false);
  const setI = (n: number) => { setIdx(n); onPasso?.(n); };
  const n = passos.length, step = Math.min(i, n - 1), P = passos[step], ultimo = step === n - 1;
  const pct = Math.round(((step + 1) / n) * 100);
  const manual = () => { marcarAssistente(tela); onManual(); };
  const fim = async () => {
    setBusy(true);
    try { await onFim(); marcarAssistente(tela); }
    catch (e: any) { toast(textoDoErro(e, "Não deu para salvar agora. Tente de novo."), "erro"); }
    finally { setBusy(false); }
  };
  return <div class="pp mini-ass" data-assistente={tela}>
    <div class="pp-top"><Botao disabled={step === 0} onClick={() => setI(step - 1)} aria-label="Voltar um passo"><Icon id="back" />Voltar</Botao>
      <span class="small sub num" aria-hidden="true">{step + 1} de {n}</span>
      <Botao v="texto" disabled={busy} onClick={manual}>Fazer manual</Botao></div>
    <Barra pct={pct} rotulo="Progresso do assistente" />
    <h1 class="pp-q">{P.title}</h1>{P.sub && <p class="sub pp-sub">{P.sub}</p>}
    <div class="pp-body">{P.tela()}</div>
    <div class="pp-cta">{ultimo
      ? <Botao v="pri" grande cheio disabled={busy || P.ok === false} onClick={fim}><Icon id="check" />{busy ? "Salvando…" : concluir}</Botao>
      : <Botao v="pri" grande cheio disabled={P.ok === false} onClick={() => setI(step + 1)}>{P.pular ? "Pular" : "Continuar"}<Icon id="arrow" /></Botao>}</div>
  </div>;
}
