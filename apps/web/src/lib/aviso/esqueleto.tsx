// #452 Carregando: esqueleto com a forma da tela que vem (no JS inicial; o Estado fica à parte e baixa só quando precisa).
// #517 Passo 5 do vídeo · formas por tipo de conteúdo e a passagem esqueleto → conteúdo por máscara (dica 5), só CSS:
//   <ComEsqueleto pronto={!busy} forma="lista" linhas={4}>{() => lista}</ComEsqueleto>
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import "./aviso.css";

/** padrao: título e cartões de 96 px (a tela inteira) · lista: linhas de 56 px (a Linha) · cartao: cartões sem título (a tela já
 *  tem o dela) · detalhe: título grande, um bloco de gráfico de 160 px e linhas · texto: linhas de texto `.small` com a altura exata de
 *  uma frase (o resultado provável é "nada ainda" numa linha: o esqueleto reserva essa altura e nada salta). */
export type FormaEsqueleto = "padrao" | "lista" | "cartao" | "detalhe" | "texto";

/** Esqueleto no lugar de spinner: blocos com a forma da tela que vem, com um brilho curto que passa (estático com movimento reduzido). */
export function Esqueleto({ linhas = 3, forma = "padrao" }: { linhas?: number; forma?: FormaEsqueleto }) {
  if (forma === "texto") return <div class="esq-texto" role="status" aria-busy="true" aria-label="Carregando">
    {Array.from({ length: linhas }, (_, i) => <p key={i} class="small esq-p"><i class="esq-x" />{"\u00a0"}</p>)}
  </div>;
  const bloco = forma === "lista" || forma === "detalhe" ? "esq-l" : "esq-c";
  return <div class={`esq${forma === "padrao" ? "" : ` esq-${forma}`}`} role="status" aria-busy="true" aria-label="Carregando">
    {(forma === "padrao" || forma === "detalhe") && <i class="esq-t" />}
    {forma === "detalhe" && <i class="esq-g" />}
    {Array.from({ length: linhas }, (_, i) => <i key={i} class={bloco} />)}
  </div>;
}

/** O conteúdo que chega no lugar do esqueleto entra por máscara de cima para baixo (clip-path, 380 ms; 320 no Econômico; seco com
 *  reduzir movimento), sem salto: o esqueleto já tinha a forma. Só a primeira montagem anima. */
export const Revela = ({ children, cls }: { children: ComponentChildren; cls?: string }) =>
  <div class={`esq-revela${cls ? ` ${cls}` : ""}`}>{children}</div>;

/** Esqueleto enquanto não está pronto; depois, o conteúdo. Só revela por máscara quem passou pelo esqueleto (dado que já estava na
 *  memória aparece direto, sem animação à toa). `children` é função: o conteúdo só é montado quando o dado existe. */
export function ComEsqueleto({ pronto, forma, linhas, children }: { pronto: boolean; forma?: FormaEsqueleto; linhas?: number; children: () => ComponentChildren }) {
  const viu = useRef(false);
  if (!pronto) { viu.current = true; return <Esqueleto forma={forma} linhas={linhas} />; }
  return viu.current ? <Revela>{children()}</Revela> : <>{children()}</>;
}
