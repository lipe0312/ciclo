// #504 As classes das peças, para quem não pode montar o componente: o <label> que abre o arquivo, o <span> dentro de um link e a página
// /autorizar (entrada própria do build: importar o componente puxaria o JS do app para lá). O desenho continua só em ./ui.css.
import "./ui.css";

export type VarBotao = "pri" | "sec" | "texto" | "perigo";
export interface BaseBotao { v?: VarBotao; grande?: boolean; cheio?: boolean; cls?: string }
export const classeBotao = ({ v = "sec", grande, cheio, cls }: BaseBotao) =>
  `botao${v === "sec" ? "" : ` ${v}`}${grande ? " grande" : ""}${cheio ? " cheio" : ""}${cls ? ` ${cls}` : ""}`;
export const classeCartao = ({ vidro, marcado, toque, cls }: { vidro?: boolean; marcado?: boolean; toque?: boolean; cls?: string }) =>
  `cartao${vidro ? " vidro" : ""}${marcado ? " marcado" : ""}${toque ? " toque" : ""}${cls ? ` ${cls}` : ""}`;
