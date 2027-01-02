// #376 Os passos do aceite no cadastro (L-06), montados do catálogo: só aparece caixa de item EM VIGOR (core passosVigentes), porque o servidor
// descarta o resto. Hoje: termos e privacidade (com a frase do consentimento de saúde na caixa dos termos, que o servidor grava) e o 18+.
// Ligados pelo dono, entram sozinhos: "Seus dados de saúde" em tela própria, a transferência internacional (quem recebe e o país), o aviso
// de saúde e a medição opcional ("Agora não" tão fácil quanto aceitar). Cada item numa caixa própria, nenhuma marcada ao abrir; o texto da
// caixa vem de rotuloDaCaixa (nome do catálogo, o mesmo do re-aceite e do selo). Também usado pelo re-aceite (Caixa).
// #433 Só o visual (D-05): as caixas e o Continuar ficam no rodapé, o texto completo abre numa folha que nasce do link, a frase de saúde
// fica em destaque e o que falta aparece em linha embaixo da caixa ("Marque para continuar.") depois de tocar em Continuar.
import type { ComponentChildren } from "preact";
import { CATALOGO, rotuloDaCaixa, textoDeRetirar } from "@ciclo/core/consentimento";
import type { Catalogo, DefPasso, Escolhas, ItemConsent } from "@ciclo/core/consentimento";
import { Seg } from "../../lib/ui/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Privacidade, Termos } from "../legal/index.tsx";
import type { Controlador } from "../legal/textos.ts";
import { ErroEn, abrirTexto } from "./casca.tsx";
import { IcEn } from "./en-icones.tsx";

export type Marcar = (item: ItemConsent, v: boolean) => void;

/** Uma caixa por item, desmarcada até a pessoa tocar. `data-item` = alvo do foco quando falta marcar. */
/** `texto`: o texto da caixa que veio do servidor (re-aceite); sem ele, o do catálogo do pacote. `erro`: falta marcar (mostra em linha). */
export function Caixa({ item, esc, marcar, cat = CATALOGO, texto, erro = false }: { item: ItemConsent; esc: Escolhas; marcar: Marcar; cat?: Catalogo; texto?: string; erro?: boolean }) {
  return <CaixaEn id={item} marcada={esc[item] === true} onMuda={(v) => marcar(item, v)} erro={erro}>{texto ?? rotuloDaCaixa(item, cat)}</CaixaEn>;
}
/** #433 A caixa do D-05 (24 px, desenho próprio, linha inteira de ≥ 52 px) com o erro em linha logo abaixo. */
export function CaixaEn({ id, marcada, onMuda, erro = false, children }: { id: string; marcada: boolean; onMuda: (v: boolean) => void; erro?: boolean; children: ComponentChildren }) {
  const er = `er-${id}`;
  return <>
    <label class={`cad-check${erro ? " inv" : ""}`}>
      <input type="checkbox" data-item={id} checked={marcada} aria-invalid={erro || undefined} aria-describedby={erro ? er : undefined}
        onChange={(e) => onMuda(e.currentTarget.checked)} />
      <span>{children}</span>
    </label>
    {erro && <ErroEn id={er}>Marque para continuar.</ErroEn>}
  </>;
}

const Lista = ({ linhas }: { linhas: string[] }) => <Cartao tag="section" cls="cad-lista"><ul>{linhas.map((l, k) => <li key={k}>{l}</li>)}</ul></Cartao>;
/** O que acontece ao recusar e ao retirar depois, pela regra do servidor (core textoDeRetirar: não revogável → só apagando a conta). */
const recusa = (item: ItemConsent, cat: Catalogo) => `Sem este aceite a conta não é criada. ${textoDeRetirar(item, cat)}`;

/** Título do passo (o aviso sem o item do aviso de saúde em vigor é só o 18+). */
export const tituloPasso = (p: DefPasso): string => ({
  termos: "Termos e privacidade", saude: "Seus dados de saúde", transferencia: "Seus dados fora do Brasil",
  aviso: p.itens.includes("aviso_saude") ? "Aviso de saúde" : "Sua idade", medicao: "Medição de uso",
})[p.passo];
/** #433 a palavra do passo no topo ("Passo 1 de 3 · Termos"). */
export const palavraPasso = (p: DefPasso): string => ({
  termos: "Termos", saude: "Saúde", transferencia: "Dados", aviso: p.itens.includes("aviso_saude") ? "Aviso" : "Idade", medicao: "Medição",
})[p.passo];

/** #644 o texto inteiro em outra aba: o que já foi preenchido no cadastro não se perde. */
const TextoInteiro = ({ href, children }: { href: string; children: string }) => <a class="link44" href={href} target="_blank" rel="noopener">{children}</a>;

/** `faltando`: os itens que faltam e já devem mostrar o erro (depois de tocar em Continuar). `pe`: o Continuar, no rodapé com as caixas. `controlador`: só no
 *  primeiro acesso do dono, que ainda não está em /auth/legal (#644). */
export function ConteudoPasso({ p, esc, marcar, cat = CATALOGO, faltando = [], pe, controlador }: { p: DefPasso; esc: Escolhas; marcar: Marcar; cat?: Catalogo; faltando?: readonly ItemConsent[]; pe?: ComponentChildren; controlador?: Controlador }) {
  const caixas = (itens: readonly ItemConsent[]) => itens.map((i) => <Caixa key={i} item={i} esc={esc} marcar={marcar} cat={cat} erro={faltando.includes(i)} />);
  const rodape = (conteudo: ComponentChildren) => <div class="en-pe">{conteudo}{pe}</div>;
  if (p.passo === "termos") return <>
    <p class="sub">Leia os dois e marque cada um.</p>
    {!cat.saude_dados.vigente && <Cartao tag="section" cls="en-saude" data-destaque=""><IcEn nome="coracao" /><p>O app trata dados de saúde (peso, medidas, dores, exames, comida e treinos) só para montar o seu treino, e pede o seu consentimento para isso.</p></Cartao>}
    <div class="en-links">
      <Botao v="texto" cls="en-link" onClick={(e) => abrirTexto(e.currentTarget as Element, "Texto completo", cat.termos.rotulo, Termos)}>{`Ler os ${cat.termos.rotulo}`}</Botao>
      <Botao v="texto" cls="en-link" onClick={(e) => abrirTexto(e.currentTarget as Element, "Texto completo", cat.privacidade.rotulo, () => <Privacidade controlador={controlador} />)}>{`Ler a ${cat.privacidade.rotulo}`}</Botao>
    </div>
    <p class="small sub">{recusa("termos", cat)}</p>
    {rodape(caixas(p.itens))}
  </>;
  if (p.passo === "saude") return <>
    <p class="sub">Peso, medidas, dores, exames, comida e treinos são dados de saúde. A lei os trata como sensíveis.</p>
    <Lista linhas={[
      "Usamos só o que você registra, para montar e ajustar o seu treino e mostrar a sua evolução.",
      "Sem venda, sem anúncio e sem repassar para outros fins.",
      "Você pode baixar, corrigir e apagar tudo no app, quando quiser.",
      recusa("saude_dados", cat),
    ]} />
    {rodape(caixas(p.itens))}
  </>;
  if (p.passo === "transferencia") return <>
    <p class="sub">O app fica hospedado fora do Brasil. Para funcionar, seus dados vão para:</p>
    <Cartao tag="section" cls="linhas" aria-label="Quem recebe os seus dados">
      {(cat.transferencia_internacional.operadores ?? []).map((o) => <Linha key={o.nome} titulo={o.nome} sub={`${o.pais}. Para ${o.para}.`} alta />)}
    </Cartao>
    <h2 class="cad-sub">Os riscos, em poucas palavras</h2>
    <Lista linhas={[
      "Lá fora valem as leis de proteção de dados de cada país, que podem proteger menos que a lei brasileira.",
      "Autoridades desses países podem pedir acesso aos dados, pelas leis de lá.",
      recusa("transferencia_internacional", cat),
    ]} />
    {rodape(caixas(p.itens))}
  </>;
  if (p.passo === "aviso") return <>
    {p.itens.includes("aviso_saude") && <Lista linhas={[
      "O app organiza e sugere treino com base no que você informa. Ele não substitui médico nem profissional de Educação Física.",
      "Antes de começar, converse com um médico e com um profissional de Educação Física.",
      "Pare o exercício se sentir dor forte ou que não passa, tontura ou dor no peito, e procure atendimento.",
      "Gestantes, quem tem doença crônica e quem usa medicação devem falar antes com um médico.",
    ]} />}
    {p.itens.includes("aviso_saude") && <TextoInteiro href="#termos/saude">Ler o Aviso de saúde completo</TextoInteiro>}
    {!p.itens.includes("aviso_saude") && <p class="sub">O app é só para quem tem 18 anos ou mais.</p>}
    {rodape(caixas(p.itens))}
  </>;
  const m = esc.medicao_detalhada;
  return <>
    <p class="sub">Opcional. Recusar não tira nenhuma função do app.</p>
    <Lista linhas={[
      "Registra como você usa o app (telas abertas, dias ativos e quantos treinos registrou) para a gente melhorar.",
      "Nunca peso, dor, comida, exame, mídia nem o que você digita.",
      "Fica ligado a um código da sua conta, não ao seu nome, e some em 90 dias.",
    ]} />
    <TextoInteiro href="#termos/medicao">Ler o texto de Medição e cookies completo</TextoInteiro>
    {rodape(<>
      <p class="f" id="cad-med">{cat.medicao_detalhada.rotulo}</p>
      <Seg<boolean> cls="cad-seg" label={cat.medicao_detalhada.rotulo} opts={[[true, "Aceitar"], [false, "Agora não"]]} value={m === true || m === false ? m : null}
        onPick={(v) => marcar("medicao_detalhada", v)} />
      {faltando.includes("medicao_detalhada") && <ErroEn id="er-medicao_detalhada">Escolha Aceitar ou Agora não para continuar.</ErroEn>}
    </>)}
  </>;
}
