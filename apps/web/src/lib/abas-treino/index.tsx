// #77 Vistas do espaço Treino: Hoje · Semana · Exercícios · Histórico · Cardio. O mesmo topo no Treino e na Semana.
// #557 (D-17) Não é mais uma fileira de abas: o título "Treino" vira um seletor (lib/ui/titulo-seletor.tsx) que abre o menu das vistas;
// escolher uma é só trocar de tela (nunca abre folha) e a atual fica marcada.
import { go } from "../roteador/index.ts";
import { TituloSeletor } from "../ui/titulo-seletor.tsx";

export type AbaTreino = "hoje" | "semana" | "ex" | "hist" | "cardio";
const ABAS: [AbaTreino, string, string][] = [
  ["hoje", "Hoje", "#treino"], ["semana", "Semana", "#semana"], ["ex", "Exercícios", "#treino/exercicios"],
  ["hist", "Histórico", "#treino/historico"], ["cardio", "Cardio", "#treino/cardio"],
];

export function AbasTreino({ atual }: { atual: AbaTreino }) {
  return <TituloSeletor como="h1" cls="abas-treino" titulo="Treino" rotulo="Vistas do Treino" atual={atual} vistas={ABAS.map(([id, rotulo]) => ({ id, rotulo }))}
    onEscolher={(id) => go(ABAS.find(([a]) => a === id)![2])} />;
}
