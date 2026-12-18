// #376 Os passos do aceite no cadastro (L-06): (a) termos e privacidade, (b) "Seus dados de saúde" em tela própria, (c) transferência
// internacional com quem recebe e o país, (d) aviso de saúde e 18+, (e) medição detalhada opcional ("Agora não" tão fácil quanto aceitar).
// Cada item numa caixa própria, nenhuma marcada ao abrir. O texto da caixa é o RÓTULO do catálogo (core/consentimento): é ele que o selo
// do aceite cobre. A regra (o que cada passo pede e o corpo enviado) é do core; aqui só a tela. Também usado pelo re-aceite (Caixa).
import { CATALOGO, type DefPasso, type Escolhas, type ItemConsent } from "@ciclo/core/consentimento";
import { Seg } from "../../lib/ui/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Privacidade, Termos } from "../legal/index.tsx";

export type Marcar = (item: ItemConsent, v: boolean) => void;

/** Uma caixa por item, desmarcada até a pessoa tocar. `rotulo` só para termos e privacidade (sem selo de rótulo); o resto usa o do catálogo. */
export function Caixa({ item, esc, marcar, rotulo }: { item: ItemConsent; esc: Escolhas; marcar: Marcar; rotulo?: string }) {
  return <label class="cad-check">
    <input type="checkbox" checked={esc[item] === true} onChange={(e) => marcar(item, e.currentTarget.checked)} />
    <span>{rotulo ?? CATALOGO[item].rotulo}</span>
  </label>;
}

const Lista = ({ linhas }: { linhas: string[] }) => <Cartao tag="section" cls="cad-lista"><ul>{linhas.map((l) => <li key={l}>{l}</li>)}</ul></Cartao>;

/** Título e conteúdo de cada passo. O h1 recebe o foco ao trocar de passo (quem chama passa o ref). */
export const TITULO_PASSO: Record<DefPasso["passo"], string> = {
  termos: "Termos e privacidade", saude: "Seus dados de saúde", transferencia: "Seus dados fora do Brasil", aviso: "Aviso de saúde", medicao: "Medição de uso",
};

export function ConteudoPasso({ passo, esc, marcar }: { passo: DefPasso["passo"]; esc: Escolhas; marcar: Marcar }) {
  if (passo === "termos") return <>
    <p class="sub">Leia os dois e marque cada um.</p>
    <details class="cad-doc"><summary>Ler os termos de uso</summary><Termos /></details>
    <details class="cad-doc"><summary>Ler a privacidade</summary><Privacidade /></details>
    <Caixa item="termos" esc={esc} marcar={marcar} rotulo="Li e aceito os termos de uso" />
    <Caixa item="privacidade" esc={esc} marcar={marcar} rotulo="Li e aceito a política de privacidade" />
  </>;
  if (passo === "saude") return <>
    <p class="sub">Peso, medidas, dores, exames, comida e treinos são dados de saúde. A lei os trata como sensíveis.</p>
    <Lista linhas={[
      "Usamos só o que você registra, para montar e ajustar o seu treino e mostrar a sua evolução.",
      "Sem venda, sem anúncio e sem repassar para outros fins.",
      "Você pode baixar, corrigir e apagar tudo no app, quando quiser.",
      "Sem este consentimento o app não funciona: a conta passa a só ler, exportar e apagar.",
    ]} />
    <Caixa item="saude_dados" esc={esc} marcar={marcar} />
  </>;
  if (passo === "transferencia") return <>
    <p class="sub">O app fica hospedado fora do Brasil. Para funcionar, seus dados vão para:</p>
    <Cartao tag="section" cls="linhas" aria-label="Quem recebe os seus dados">
      {(CATALOGO.transferencia_internacional.operadores ?? []).map((o) => <Linha key={o.nome} titulo={o.nome} sub={`${o.pais}. Para ${o.para}.`} alta />)}
    </Cartao>
    <h2 class="cad-sub">Os riscos, em poucas palavras</h2>
    <Lista linhas={[
      "Lá fora valem as leis de proteção de dados de cada país, que podem proteger menos que a lei brasileira.",
      "Autoridades desses países podem pedir acesso aos dados, pelas leis de lá.",
      "Se você retirar esta autorização, a conta passa a só ler, exportar e apagar.",
    ]} />
    <Caixa item="transferencia_internacional" esc={esc} marcar={marcar} />
  </>;
  if (passo === "aviso") return <>
    <Lista linhas={[
      "O app organiza e sugere treino com base no que você informa. Ele não substitui médico nem profissional de Educação Física.",
      "Antes de começar, converse com um médico e com um profissional de Educação Física.",
      "Pare o exercício se sentir dor forte ou que não passa, tontura ou dor no peito, e procure atendimento.",
      "Gestantes, quem tem doença crônica e quem usa medicação devem falar antes com um médico.",
    ]} />
    <Caixa item="aviso_saude" esc={esc} marcar={marcar} />
    <Caixa item="maior18" esc={esc} marcar={marcar} />
  </>;
  const m = esc.medicao_detalhada;
  return <>
    <p class="sub">Opcional. Recusar não tira nenhuma função do app.</p>
    <Lista linhas={[
      "Registra como você usa o app (telas abertas, dias ativos e quantos treinos registrou) para a gente melhorar.",
      "Nunca peso, dor, comida, exame, mídia nem o que você digita.",
      "Fica ligado a um código da sua conta, não ao seu nome, e some em 90 dias.",
    ]} />
    <p class="f" id="cad-med">{CATALOGO.medicao_detalhada.rotulo}</p>
    <Seg<boolean> cls="cad-seg" label={CATALOGO.medicao_detalhada.rotulo} opts={[[true, "Aceitar"], [false, "Agora não"]]} value={m === true || m === false ? m : null}
      onPick={(v) => marcar("medicao_detalhada", v)} />
  </>;
}
