// #82 A divisão da pessoa ("Meu treino atual"): "Seguindo a sua divisão A/B/C/D" quando a semana segue, ou a sugestão
// (não imposição) "Manter minha divisão / Ajustar" quando ela deixa um músculo abaixo de 2× ou não fecha nos dias.
// "Manter" é respeitado (regra 5): a semana segue a divisão e só o risco fica à vista. Regra no core (divisao.ts).
// #139 Antes de Manter/Ajustar, uma prévia mostra o que muda nos dias que ainda não passaram e pede confirmação.
import * as C from "@ciclo/core";
import { S, commit, today } from "../../lib/store/index.ts";
import { SERVER, api, send } from "../../lib/api/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Card } from "../../lib/ui/index.tsx";
import { Esqueleto, Estado, toast } from "../../lib/aviso/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { garantirSemana, regenerar } from "./estado.ts";
import type { Semana } from "./estado.ts";
import { diaCurto, useGravarNaFolha } from "./folhas.tsx";

/** A escolha muda o desenho da semana (passa a seguir ou deixa de seguir a divisão)? Só aí os dias abertos são refeitos. */
const mudaSemana = (d: C.DivisaoSemana, escolha: C.EscolhaDivisao) => d.seguindo !== (d.compativel || escolha === "manter");

async function escolher(d: C.DivisaoSemana, escolha: C.EscolhaDivisao): Promise<boolean> {
  const divisaoEscolha: C.DivisaoEscolha = { escolha, assinatura: d.assinatura };
  const perfil = S.profile as C.PerfilApp & { divisaoEscolha?: C.DivisaoEscolha };
  const antes = perfil.divisaoEscolha;
  perfil.divisaoEscolha = divisaoEscolha;
  commit();
  try { await send("PATCH", "/api/profile", { data: { divisaoEscolha } }); }
  catch { perfil.divisaoEscolha = antes; commit(); toast("Não deu para salvar a escolha. Tente de novo.", "erro"); return false; }
  if (mudaSemana(d, escolha)) return regenerar(false);
  await garantirSemana(true);
  return true;
}

// ---------- prévia (o que muda) → confirmar ----------
// Fica aqui (chunk da Semana): estado.ts e folhas.tsx entram no JS inicial.
/** "Como ficaria" com a escolha: nada é salvo (servidor: regenerate sem apply; demonstração: o core no navegador). */
async function previaDivisao(divisaoEscolha: C.DivisaoEscolha): Promise<C.DayDiff[] | null> {
  try {
    return SERVER ? (await api<{ diff: C.DayDiff[] }>("POST", "/api/week/regenerate", { date: today, reset: false, divisaoEscolha })).diff
      : (await import("./demo.ts")).demo.regenerar(false, false, divisaoEscolha).diff;
  } catch { return null; }
}
function ListaDiff({ carregando, diff, tentar }: { carregando: boolean; diff: C.DayDiff[] | null; tentar: () => void }) {
  return <div class="sem-diff" aria-live="polite">{carregando ? <Esqueleto linhas={2} />
    : !diff ? <Estado tipo="erro" titulo="Não deu para calcular a prévia" acao={{ label: "Tentar de novo", onClick: tentar }} />
    : !diff.length ? <Dica estado="info">Os treinos desta semana ficam iguais. Só a sua escolha será salva.</Dica>
    : diff.map((x) => <div key={x.date} class="sem-diff-dia"><p class="small"><b>{diaCurto(x.date)}</b> · <span class="sub">{x.before}</span> → <b>{x.after}</b></p>
      {x.lines.length > 0 && <ul>{x.lines.map((l, i) => <li key={i} class={l.startsWith("+") ? "mais" : l.startsWith("−") ? "menos" : ""}>{l}</li>)}</ul>}</div>)}</div>;
}
const pv: { d: C.DivisaoSemana | null; escolha: C.EscolhaDivisao; diff: C.DayDiff[] | null; carregando: boolean } =
  { d: null, escolha: "manter", diff: null, carregando: false };
let pedidoPrevia = 0;
function calcularPrevia(d: C.DivisaoSemana, escolha: C.EscolhaDivisao) {
  const pedido = ++pedidoPrevia;
  Object.assign(pv, { d, escolha, diff: null, carregando: true });
  commit();
  const pronto = (diff: C.DayDiff[] | null) => { if (pedido === pedidoPrevia) { pv.diff = diff; pv.carregando = false; commit(); } };
  if (!mudaSemana(d, escolha)) pronto([]);
  else void previaDivisao({ escolha, assinatura: d.assinatura }).then(pronto);
}
function abrirPrevia(d: C.DivisaoSemana, escolha: C.EscolhaDivisao, de: Element) {
  calcularPrevia(d, escolha);
  openSheet(() => <Previa />, undefined, { de });
}
function Previa() {
  const { gravando, salvar } = useGravarNaFolha();
  const d = pv.d;
  if (!d) return null;
  const manter = pv.escolha === "manter";
  return <><SheetHead kicker={`Sua divisão · ${d.letras}`} title={manter ? "Manter minha divisão" : "Ajustar para 2×"} />
    <p class="small sub" style="margin:6px 0 12px">{manter
      ? "A semana passa a seguir a sua divisão, na ordem do seu treino atual. O risco de músculo abaixo de 2× fica à vista."
      : "A semana é montada pelo método, com os exercícios que você já faz, para cada músculo pegar 2× por semana."}
      {" "}Muda só os dias que ainda não passaram e substitui os treinos desses dias, inclusive os da IA.</p>
    <ListaDiff carregando={pv.carregando} diff={pv.diff} tentar={() => calcularPrevia(d, pv.escolha)} />
    <div class="sem-rodape">
      <button type="button" class="btn" onClick={closeSheet}>Cancelar</button>
      {pv.diff && <button type="button" class="btn pri lg" disabled={gravando} onClick={() => salvar(() => escolher(d, pv.escolha))}>
        {gravando ? "Salvando escolha…" : "Confirmar"}</button>}</div></>;
}

export function DivisaoCard({ s }: { s: Semana }) {
  const d = s.divisao;
  if (!d) return null;
  const frase = `Seguindo a sua divisão ${d.letras}`;
  if (d.seguindo) return <Card cls="sem-nota">
      <h2><Dica as="span" estado="feito">{frase}</Dica></h2>
      <p class="small sub">{d.tipo === "outra" ? "A sua divisão" : `Divisão ${d.nome}`}, na ordem do seu treino atual. O app só ajusta volume e exercícios.</p>
        {d.escolha === "manter" && d.avisos.length > 0 && <>
          <Dica estado="atencao">{d.avisos.join(" ")} Você escolheu manter assim.</Dica>
          <div class="sem-acts"><button type="button" class="btn" onClick={(e) => abrirPrevia(d, "ajustar", e.currentTarget)}>Ajustar para 2×</button></div>
        </>}
    </Card>;
  if (d.escolha === "ajustar") return null;
  return <Card cls="sem-nota">
    <h2>Sua divisão · {d.letras}</h2>
    {d.avisos.map((a) => <Dica key={a} estado="atencao">{a}</Dica>)}
    <p class="small sub">Ajustar monta a semana para 2× por músculo com os exercícios que você já faz. Veja a prévia antes de escolher.</p>
    <div class="sem-acts">
      <button type="button" class="btn" onClick={(e) => abrirPrevia(d, "manter", e.currentTarget)}>Manter minha divisão</button>
      <button type="button" class="btn" onClick={(e) => abrirPrevia(d, "ajustar", e.currentTarget)}>Ajustar para 2×</button>
    </div>
  </Card>;
}
