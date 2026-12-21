// #482 "Seus próximos passos": o que saiu do caminho até o 1º valor (#481) volta aqui, no slot único de avisos da Hoje (um aviso por vez,
// #431). Até 3 linhas (regra no core, `proximosPassos`), cada uma some quando a resposta existe; nunca pergunta de novo o que já foi dito.
// Sem `.pri` (o da Hoje é o treino). "Lembrar depois" esconde por 7 dias (a regra do Perfil de treino).
import * as C from "@ciclo/core";
import { S, commit } from "../../lib/store/index.ts";
import { send } from "../../lib/api/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { DIET } from "../../lib/perfil-dados.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Escolha, GrupoEscolha } from "../../lib/ui/escolha.tsx";
import { adiarPerfil } from "./estado.ts";

let gravando = false;
async function escolherComida(modo: string) {
  if (gravando) return;
  gravando = true;
  const antes = S.profile.diet.mode;
  S.profile.diet.mode = modo as typeof S.profile.diet.mode; commit(); // a linha some na hora; volta se o servidor recusar
  try {
    await send("PATCH", "/api/profile", { data: C.patchDoPasso("comida", S.profile) });
    closeSheet();
  } catch {
    S.profile.diet.mode = antes; // o toast de erro já saiu do `send` (lib/aviso); a folha segue aberta para tentar de novo
  } finally { gravando = false; commit(); }
}

function abrirComida(e: Event) {
  openSheet(() => <>
    <SheetHead kicker="Seus próximos passos" title="Como você quer registrar a comida?" />
    <GrupoEscolha rotulo="Como quer registrar a comida">{DIET.map(([v, nm, d]) =>
      <Escolha key={v} on={S.profile.diet.mode === v} titulo={nm} sub={d} onClick={() => void escolherComida(v)} />)}</GrupoEscolha>
    <p class="small sub" style="margin-top:12px">Dá para mudar depois, em Perfil.</p>
  </>, undefined, { de: e.currentTarget as Element });
}

export default function ProximosPassos({ passos }: { passos: C.ProximoPasso[] }) {
  if (!passos.length) return null;
  return <Cartao tag="section" cls="hm-prox-passos" aria-label="Seus próximos passos">
    <div class="row between wrapx" style="gap:8px"><h2>Seus próximos passos</h2><span class="small sub num">{passos.length === 1 ? "1 passo" : `${passos.length} passos`}</span></div>
    <div class="linhas">{passos.map((p) => <Linha key={p.id} icone={p.icone} titulo={p.titulo} sub={p.texto}
      {...(p.href ? { href: p.href } : { onClick: abrirComida })} />)}</div>
    <Botao v="texto" cheio cls="hm-aviso-acao" onClick={adiarPerfil}>Lembrar depois</Botao>
  </Cartao>;
}
