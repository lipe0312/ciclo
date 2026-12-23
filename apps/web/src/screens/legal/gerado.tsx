// #633 O texto gerado de docs/legal (versão, "Em 5 linhas" e blocos) vira elemento por código: nada de HTML cru.
import type { ComponentChildren } from "preact";
import type { Bloco, DocTexto, Inline } from "../../../../../docs/legal/tipos.ts";
import { useControlador } from "./textos.ts";
import type { Controlador } from "./textos.ts";

/** Só rota do app ou https (o gerador já recusa o resto; aqui é a segunda barreira). */
const LINK = /^(#[a-z0-9/-]*|https:\/\/[^\s)]+)$/;
/** `?secao=` dos links do app → a seção do texto gerado. */
const SECAO: Record<string, string> = { "que-dados-coletamos": "dados", "com-quem-os-dados-ficam-operadores": "operadores" };
export const dataBR = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

/** `fora`: dentro do cadastro, o link abre em outra aba para não perder o que foi preenchido. */
function linha(c: Inline[], ctl: Controlador | null, fora: boolean): ComponentChildren {
  return c.map((i) => {
    if (i.k === "t") return i.v;
    if (i.k === "b") return <b>{linha(i.c, ctl, fora)}</b>;
    if (i.k === "c") return <code>{i.v}</code>;
    if (i.k === "a") return !LINK.test(i.href) ? i.v
      : <a class="link44 tx" href={i.href} {...(fora || !i.href.startsWith("#") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{i.v}</a>;
    if (i.v === "CONTROLADOR") return ctl?.nome ?? "quem administra este app";
    return ctl?.email ? <a class="link44 tx" href={`mailto:${ctl.email}`}>{ctl.email}</a> : "fale com quem te convidou";
  });
}

function bloco(b: Bloco, ctl: Controlador | null, fora: boolean) {
  const l = (c: Inline[]) => linha(c, ctl, fora);
  if (b.k === "h2") return <h2 id={`lg-${SECAO[b.id] ?? b.id}`}>{b.t}</h2>;
  if (b.k === "p") return <p>{l(b.c)}</p>;
  if (b.k === "q") return <blockquote>{l(b.c)}</blockquote>;
  if (b.k === "tab") return <table>
    <thead><tr>{b.cab.map((c) => <th scope="col">{c}</th>)}</tr></thead>
    <tbody>{b.linhas.map((r) => <tr>{r.map((c, k) => <td data-rot={b.cab[k]}>{l(c)}</td>)}</tr>)}</tbody>
  </table>;
  const Lista = b.k;
  return <Lista>{b.li.map((c) => <li>{l(c)}</li>)}</Lista>;
}

export function TextoGerado({ t, controlador, fora = false }: { t: DocTexto; controlador?: Controlador | null; fora?: boolean }) {
  const ctl = useControlador(controlador);
  return <div class="legal-txt">
    <p class="tiny sub">Versão de {dataBR(t.versao)}</p>
    <section class="legal-resumo" aria-label="Em 5 linhas">
      <h2>Em 5 linhas</h2>
      <ul>{t.resumo.map((c) => <li>{linha(c, ctl, fora)}</li>)}</ul>
    </section>
    {t.blocos.map((b) => bloco(b, ctl, fora))}
  </div>;
}
