// Vida: para onde o app cresce (módulos). Duas listas de Linha dentro de Cartao: o que já está no ar e o que vem depois.
// O estado de cada módulo é a Dica (ícone + palavra), nunca só a cor.
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import "../conta/linhas.css";
import "./vida.css";

type Modulo = [nome: string, icone: string, estado: string, descricao: string];
const NO_AR: Modulo[] = [
  ["Treino", "dumb", "ativo", "semana flexível, cronômetro, cargas"],
  ["Comida", "food", "ativo", "registro por voz, meta adaptativa, proteína"],
  ["Corpo", "body", "ativo", "mapa de dor, medidas, peso"],
  ["Sono e energia", "moon", "via check-in", "já coletado todo dia; vira gráfico"],
];
const DEPOIS: Modulo[] = [
  ["Hábitos", "check", "depois", "água, passos, leitura — sem culpa"],
  ["Agenda", "cal", "depois", "Google Calendar: encaixa o treino na semana"],
  ["Finanças", "target", "depois", "gastos, metas, alertas"],
  ["Estudos / projetos", "spark", "depois", "tarefas e sessões de foco"],
  ["Diário", "book", "depois", "1 linha por dia; o Chat resume o mês"],
];

const Lista = ({ titulo, mods, no }: { titulo: string; mods: Modulo[]; no: boolean }) =>
  <section class="vida-sec" aria-labelledby={`vida-${no ? "no" : "depois"}`}>
    <h2 class="kicker" id={`vida-${no ? "no" : "depois"}`}>{titulo}</h2>
    <Cartao tag="div" cls="linhas vida-lista">{mods.map(([n, ic, s, d]) =>
      <Linha key={n} alta icone={ic} titulo={n} sub={d} valor={<Dica estado={no ? "feito" : "falta"} as="span">{s}</Dica>} />)}</Cartao>
  </section>;

export default function Vida() {
  return <><p class="kicker">Para onde o app cresce</p><h1 style="margin-bottom:6px">Vida em módulos</h1>
    <p class="sub vida-intro">Cada área é um módulo com tabelas, ferramentas para a sua IA e um card no “Hoje”. Um único conector; o Chat cruza os dados (ex.: 3 noites ruins → semana de manutenção).</p>
    <div class="vida-grade"><Lista titulo="No ar" mods={NO_AR} no /><Lista titulo="Vem aí" mods={DEPOIS} no={false} /></div></>;
}
