// #373 Formato dos documentos legais gerados de docs/legal/*.md (ver docs/legal/gerar.ts). Só dado: a tela monta os elementos.
export type Inline = { k: "t"; v: string } | { k: "b"; c: Inline[] } | { k: "c"; v: string } | { k: "a"; v: string; href: string } | { k: "var"; v: "CONTATO" | "CONTROLADOR" };
export type Bloco =
  | { k: "h2"; id: string; t: string }
  | { k: "p"; c: Inline[] }
  | { k: "ul"; li: Inline[][] }
  | { k: "ol"; li: Inline[][] }
  | { k: "q"; c: Inline[] }
  | { k: "tab"; cab: string[]; linhas: Inline[][][] };
export type DocId = "termos" | "privacidade" | "saude" | "medicao";
export interface DocTexto { id: DocId; rota: string; curto: string; titulo: string; versao: string; vigor: string; hash: string; resumo: Inline[][]; blocos: Bloco[] }
