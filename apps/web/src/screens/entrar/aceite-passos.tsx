// #376 Os passos do aceite no cadastro (L-06), montados do catálogo: só aparece caixa de item EM VIGOR (core passosVigentes), porque o servidor
// descarta o resto. Hoje: termos e privacidade (com a frase do consentimento de saúde na caixa dos termos, que o servidor grava) e o 18+.
// Ligados pelo dono, entram sozinhos: "Seus dados de saúde" em tela própria, a transferência internacional (quem recebe e o país), o aviso
// de saúde e a medição opcional ("Agora não" tão fácil quanto aceitar). Cada item numa caixa própria, nenhuma marcada ao abrir; o texto da
// caixa vem de rotuloDaCaixa (nome do catálogo, o mesmo do re-aceite e do selo). Também usado pelo re-aceite (Caixa).
import { CATALOGO, rotuloDaCaixa, textoDeRetirar } from "@ciclo/core/consentimento";
import type { Catalogo, DefPasso, Escolhas, ItemConsent } from "@ciclo/core/consentimento";
import { Seg } from "../../lib/ui/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Privacidade, Termos } from "../legal/index.tsx";

export type Marcar = (item: ItemConsent, v: boolean) => void;

/** Uma caixa por item, desmarcada até a pessoa tocar. `data-item` = alvo do foco quando falta marcar. */
/** `texto`: o texto da caixa que veio do servidor (re-aceite); sem ele, o do catálogo do pacote. */
export function Caixa({ item, esc, marcar, cat = CATALOGO, texto }: { item: ItemConsent; esc: Escolhas; marcar: Marcar; cat?: Catalogo; texto?: string }) {
  return <label class="cad-check">
    <input type="checkbox" data-item={item} checked={esc[item] === true} onChange={(e) => marcar(item, e.currentTarget.checked)} />
    <span>{texto ?? rotuloDaCaixa(item, cat)}</span>
  </label>;
}

const Lista = ({ linhas }: { linhas: string[] }) => <Cartao tag="section" cls="cad-lista"><ul>{linhas.map((l, k) => <li key={k}>{l}</li>)}</ul></Cartao>;
/** O que acontece ao recusar e ao retirar depois, pela regra do servidor (core textoDeRetirar: não revogável → só apagando a conta). */
const recusa = (item: ItemConsent, cat: Catalogo) => `Sem este aceite a conta não é criada. ${textoDeRetirar(item, cat)}`;

/** Título do passo (o aviso sem o item do aviso de saúde em vigor é só o 18+). */
export const tituloPasso = (p: DefPasso): string => ({
  termos: "Termos e privacidade", saude: "Seus dados de saúde", transferencia: "Seus dados fora do Brasil",
  aviso: p.itens.includes("aviso_saude") ? "Aviso de saúde" : "Sua idade", medicao: "Medição de uso",
})[p.passo];

export function ConteudoPasso({ p, esc, marcar, cat = CATALOGO }: { p: DefPasso; esc: Escolhas; marcar: Marcar; cat?: Catalogo }) {
  const caixas = (itens: readonly ItemConsent[]) => itens.map((i) => <Caixa key={i} item={i} esc={esc} marcar={marcar} cat={cat} />);
  if (p.passo === "termos") return <>
    <p class="sub">Leia os dois e marque cada um.{cat.saude_dados.vigente ? "" : " O app trata dados de saúde (peso, medidas, dores, exames, comida e treinos) só para montar o seu treino, e pede o seu consentimento para isso."}</p>
    <details class="cad-doc"><summary>Ler os {cat.termos.rotulo}</summary><Termos /></details>
    <details class="cad-doc"><summary>Ler a {cat.privacidade.rotulo}</summary><Privacidade /></details>
    {caixas(p.itens)}
    <p class="tiny sub">{recusa("termos", cat)}</p>
  </>;
  if (p.passo === "saude") return <>
    <p class="sub">Peso, medidas, dores, exames, comida e treinos são dados de saúde. A lei os trata como sensíveis.</p>
    <Lista linhas={[
      "Usamos só o que você registra, para montar e ajustar o seu treino e mostrar a sua evolução.",
      "Sem venda, sem anúncio e sem repassar para outros fins.",
      "Você pode baixar, corrigir e apagar tudo no app, quando quiser.",
      recusa("saude_dados", cat),
    ]} />
    {caixas(p.itens)}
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
    {caixas(p.itens)}
  </>;
  if (p.passo === "aviso") return <>
    {p.itens.includes("aviso_saude") && <Lista linhas={[
      "O app organiza e sugere treino com base no que você informa. Ele não substitui médico nem profissional de Educação Física.",
      "Antes de começar, converse com um médico e com um profissional de Educação Física.",
      "Pare o exercício se sentir dor forte ou que não passa, tontura ou dor no peito, e procure atendimento.",
      "Gestantes, quem tem doença crônica e quem usa medicação devem falar antes com um médico.",
    ]} />}
    {!p.itens.includes("aviso_saude") && <p class="sub">O app é só para quem tem 18 anos ou mais.</p>}
    {caixas(p.itens)}
  </>;
  const m = esc.medicao_detalhada;
  return <>
    <p class="sub">Opcional. Recusar não tira nenhuma função do app.</p>
    <Lista linhas={[
      "Registra como você usa o app (telas abertas, dias ativos e quantos treinos registrou) para a gente melhorar.",
      "Nunca peso, dor, comida, exame, mídia nem o que você digita.",
      "Fica ligado a um código da sua conta, não ao seu nome, e some em 90 dias.",
    ]} />
    <p class="f" id="cad-med">{cat.medicao_detalhada.rotulo}</p>
    <Seg<boolean> cls="cad-seg" label={cat.medicao_detalhada.rotulo} opts={[[true, "Aceitar"], [false, "Agora não"]]} value={m === true || m === false ? m : null}
      onPick={(v) => marcar("medicao_detalhada", v)} />
  </>;
}
