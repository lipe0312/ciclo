// Home "Hoje" de evolução (#29): responde em 5 s "estou indo bem no objetivo? o que não registro? o que faço hoje?".
// #73 Ordem: avisos → treino de hoje (carrossel, sempre no topo) → resumo de treino (#159) → boas-vindas → caminho de evolução → médias de 7 dias → atalhos →
// objetivo → o que falta registrar → comida → peso e medidas (#159, só com dado) → Chat. Nada de formulário aberto aqui:
// cada card tem um CTA para alterar e outro para ver o detalhe. O lembrete do Diário (check-in/checkout) é a faixa fina do shell.
import type { ComponentChildren, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { C, S, today } from "../../lib/store/index.ts";
import { mName } from "../../lib/store/regras.ts";
import { SERVER } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { EstadoLento } from "../../lib/aviso/estado-lento.tsx";
import { longDate } from "../../lib/util.ts";
import { href } from "../../lib/roteador/index.ts";
import { FaixaCheckup, estadoDoCheckup } from "../../lib/faixa-checkup/index.tsx";
import { AvisoFalta } from "../semana/aviso.tsx";
import { AvisoSemAcademia } from "../semana/aviso-sem-academia.tsx";
import { garantirSemana, getSemana, getVazio } from "../semana/estado.ts";
import { FaixaAneis } from "../../lib/aneis/index.tsx";
import { SemanaCarrossel } from "./carrossel-semana.tsx";
import { AvisoIa, ClaudeCard, ComidaPainel } from "./comida-claude.tsx";
import { H, adiarPerfil, boasVindasVisivel, carregarHome, perfilAdiadoEm } from "./estado.ts";
import { Atalhos, BoasVindas, Caminho, Descanso, Medias } from "./inicio.tsx";
import { Lacunas } from "./lacunas.tsx";
import { MedidasResumo, Objetivo } from "./paineis.tsx";
import { ResumoTreino } from "./resumo-treino.tsx";
import { AvatarMenu } from "../conta/avatar.tsx";
import "./hoje.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

/** Sobrou só hoje? Quem decide é a regra da semana (core). A oferta é um aviso com CTA, não um formulário. */
function Compensa() {
  const sw = getSemana();
  if (sw) {
    const o = sw.offer; if (!o || o.date !== today) return null;
    return <Cartao marcado><div class="row start"><Icon id="info" style="color:var(--acc);margin-top:2px" /><div style="flex:1">
      <h3>Só sobrou hoje?</h3><p class="small sub" style="margin-top:4px">{o.muscles.map(mName).slice(0, 4).join(", ")} ficam sem o 2º estímulo. Sem compensatório, {o.outWithout} séries ficam de fora; com ele, {o.outWith}.</p>
      <Botao v="pri" style="margin-top:10px" href="#semana">Ver as opções</Botao></div></div></Cartao>;
  }
  return null;
}

/** #63 Conta sem treino: o Hoje fica vazio (nada é montado sozinho). "Montar" abre o 1º passo que falta do Perfil de treino
 *  (o mínimo para gerar a semana); "Completar" leva ao Perfil de treino inteiro. */
function ComecoVazio({ falta }: { falta: C.Falta[] }) {
  return <Cartao cls="hm-vazia hm-comeco"><p class="kicker">Comece por aqui</p><h2 style="margin-top:4px">Seu Hoje está vazio</h2>
    <p class="small sub" style="margin-top:6px">Nenhum treino é montado sem você. Responda o básico e o app monta a sua semana; o resto do Perfil de treino aprofunda depois.</p>
    {falta.length > 0 && <ul class="hm-passos" aria-label="O que falta para o primeiro treino">{falta.map((f) => <li key={f.rotulo}><Icon id="target" /><span class="small">{f.rotulo}</span></li>)}</ul>}
    <Botao v="pri" cheio href={href("primeiros-passos", [String(C.passoParaMontarTreino(falta))])}>Montar meu primeiro treino<Icon id="arrow" /></Botao>
    <Botao v="texto" cheio style="margin-top:6px" href="#perfil">Completar Perfil de treino</Botao></Cartao>;
}

/** #71 Pulou o Perfil de treino: o que falta para o app montar a semana e o caminho de volta. #73: aparece enquanto faltar
 *  algo; "Lembrar depois" esconde por 7 dias (no servidor). */
function CompletePerfil({ falta }: { falta: C.Falta[] }) {
  const primeiro = falta[0]?.passo ? C.PASSOS_PP.indexOf(falta[0].passo) : 0;
  return <Cartao cls="hm-vazia"><p class="kicker">Perfil de treino</p><h2 style="margin-top:4px">Complete o Perfil de treino</h2>
    <p class="small sub" style="margin-top:6px">Você pulou algumas perguntas. O que já respondeu está salvo; falta pouco para o app montar a sua semana.</p>
    {falta.length > 0 && <ul class="hm-passos">{falta.map((f) => <li key={f.rotulo}><Icon id="target" /><span class="small">{f.rotulo}</span></li>)}</ul>}
    <Botao v="pri" cheio href={`#primeiros-passos/${Math.max(0, primeiro)}`}>Continuar de onde parei<Icon id="arrow" /></Botao>
    <Botao v="texto" cheio style="margin-top:6px" onClick={adiarPerfil}>Lembrar depois</Botao></Cartao>;
}

/** #63 O Hoje está no começo guiado (sem treino)? A casca esconde a faixa do Diário para não disputar com o CTA. */
export const hojeVazio = () => getVazio() != null || (!!H.view?.vazio && (SERVER ? estadoDoCheckup() : "nunca") === "nunca");
/** Telas em que a casca não mostra a faixa do Diário (check-in/checkout): Perfil de treino e o Hoje vazio. */
export const esconderLembrete = (screen: string) => screen === "primeiros-passos" || (screen === "hoje" && hojeVazio());

/** #147 Conquista nova da Evolução: o cartão e a conta baixam à parte (o JS inicial está no teto). */
function ConquistaNova() {
  const [D, set] = useState<FunctionComponent | null>(null);
  useEffect(() => { import("../evolucao/destaque.tsx").then((m) => set(() => m.default), () => {}); }, []);
  return D ? <D /> : null;
}

const Esqueleto = () => <div class="stack" aria-busy="true" aria-label="Carregando a Home"><div class="hm-esq" style="height:210px" /><div class="hm-esq" style="height:150px" /><div class="hm-esq" style="height:130px" /></div>;

/** Em tela larga, duas colunas independentes (sem buracos de linha); no celular, uma só, na ordem de importância. */
function useLarga() {
  const [w, set] = useState(() => matchMedia("(min-width:1100px)").matches);
  useEffect(() => { const m = matchMedia("(min-width:1100px)"), f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}

export default function Hoje() {
  useEffect(() => { void garantirSemana(); void carregarHome(true); }, []);
  const larga = useLarga();
  const v = H.view;
  const cab = <div class="row between" style="margin-bottom:14px"><div><p class="kicker">{longDate(today)}{SERVER ? "" : " · demonstração"}</p><h1>Hoje</h1></div><AvatarMenu /></div>;
  const checkup = SERVER ? estadoDoCheckup() : "nunca";
  // quem pulou o checkup vê o "Complete o perfil" (adiável) no lugar da faixa, enquanto faltar algo
  const falta = checkup === "pulado" ? C.faltaParaGerar(S.profile) : [];
  const perfil = v && C.cartaoCompletePerfil({ falta: falta.length, adiadoEm: perfilAdiadoEm(v), hoje: today }) === "mostrar";
  const topo = <>{!falta.length && <FaixaCheckup />}<AvisoFalta />{getSemana() && <AvisoSemAcademia />}<AvisoIa /></>; // #140 o aviso de IA no topo, não no fim da página
  // #63 sem treino (o servidor não gerou a semana; demonstração `?demo&vazio`): só o começo guiado, sem treino aleatório
  if (hojeVazio()) return <>{cab}<AvisoFalta /><ComecoVazio falta={C.faltaParaGerar(S.profile)} /></>;
  if (!v) return <>{cab}{topo}{H.erro
    ? <EstadoLento tipo="erro" titulo="Não deu para carregar" acao={{ label: "Tentar de novo", onClick: () => void carregarHome(true) }}>Sem conexão ou o servidor não respondeu. Seus registros estão salvos.{H.ref && ` Código ${H.ref}.`}</EstadoLento>
    : <Esqueleto />}</>;
  const sem = <><FaixaAneis /><Descanso /><SemanaCarrossel /></>, obj = <Objetivo view={v} />, lac = <Lacunas gaps={v.gaps} />, com = <ComidaPainel c={v.comida} />, cla = <ClaudeCard />;
  const boas = checkup === "feito" && boasVindasVisivel(v) ? <BoasVindas /> : perfil ? <CompletePerfil falta={falta} /> : null;
  const cam = v.marcos?.length ? <Caminho marcos={v.marcos} /> : null, med = v.medias?.length ? <Medias medias={v.medias} /> : null, ata = <Atalhos view={v} />;
  const resumo = v.vazio ? null : <ResumoTreino view={v} />, medidas = v.vazio ? null : <MedidasResumo view={v} />;
  const comp = <Compensa />, conq = v.vazio ? null : <ConquistaNova />;
  const col = (xs: ComponentChildren[]) => <div class="stack hm-col">{xs.map((x, i) => <div key={i}>{x}</div>)}</div>;
  // #77 médias na coluna larga: na estreita os 3 cartões ficavam apertados, com o texto em 5 linhas
  const A = [comp, sem, conq, resumo, boas, cam, med, ...(v.vazio ? [] : [obj])], B = [ata, lac, com, medidas, cla];
  return <>{cab}{topo}
    {larga ? <div class="grid dash">{col(A)}{col(B)}</div>
      : col([comp, sem, conq, resumo, boas, cam, med, ata, ...(v.vazio ? [] : [obj]), lac, com, medidas, cla])}</>;
}
