// Home "Hoje" (#29), desde a #431 igual ao preview d01. Primeira dobra: saudação com o primeiro nome + data + avatar; o cartão de destaque
// (anel "Foco da semana", treino de hoje e "Começar treino"); "Séries da semana"; as 4 métricas do dia (sono, proteína, água, kcal; o toque
// SEMPRE abre a folha); e o cartão Semana com a faixa dos dias. Abaixo, resumido (#525): UM aviso por vez (./avisos.tsx), Médias da semana (3 lado a lado) e
// "O caminho até aqui" (barra, próximo marco e os marcos num "Ver") em vidro. Atalhos, Objetivo, lacunas, painel de comida, medidas, resumo do treino e o cartão do Chat saíram daqui
// e moram nas próprias telas (pílula, Mais, #comida, #corpo, #treino/resumo, #chat). O lembrete do Diário entra no slot de avisos. Em tela larga, duas colunas sem buraco.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { C, S, today } from "../../lib/store/index.ts";
import { hourNow } from "../../lib/store/regras.ts";
import { SERVER } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { EstadoLento } from "../../lib/aviso/estado-lento.tsx";

import { href } from "../../lib/roteador/index.ts";
import { FaixaCheckup, estadoDoCheckup } from "../../lib/faixa-checkup/index.tsx";
import { AvisoFalta } from "../semana/aviso.tsx";
import { AvisoSemAcademia } from "../semana/aviso-sem-academia.tsx";
import { garantirSemana, getSemana, getVazio } from "../semana/estado.ts";
import { H, boasVindasVisivel, carregarHome, perfilAdiadoEm } from "./estado.ts";
import { BoasVindas, Caminho } from "./inicio.tsx";
import { Medias, Metricas } from "./metricas.tsx";
import { Hero, SemanaCartao, SeriesSemana } from "./topo.tsx";
import { Avisos, AvisoIa, Compensa, CompletePerfil, ConquistaNova, LembreteNoSlot, ProximosPassosNoSlot, passosDeAgora } from "./avisos.tsx";
import { AvatarMenu } from "../conta/avatar.tsx";
import "./hoje.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

/** #63 Conta sem treino: o Hoje fica vazio (nada é montado sozinho). "Montar" abre o 1º passo que falta do Perfil de treino
 *  (o mínimo para gerar a semana); "Completar" leva ao Perfil de treino inteiro. */
function ComecoVazio({ falta }: { falta: C.Falta[] }) {
  return <Cartao cls="hm-vazia hm-comeco"><p class="kicker">Comece por aqui</p><h2 style="margin-top:4px">Seu Hoje está vazio</h2>
    <p class="small sub" style="margin-top:6px">Nenhum treino é montado sem você. Responda o básico e o app monta a sua semana; o resto do Perfil de treino aprofunda depois.</p>
    {falta.length > 0 && <ul class="hm-passos" aria-label="O que falta para o primeiro treino">{falta.map((f) => <li key={f.rotulo}><Icon id="target" /><span class="small">{f.rotulo}</span></li>)}</ul>}
    <Botao v="pri" cheio href={href("primeiros-passos", [String(C.passoParaMontarTreino(falta))])}>Montar meu primeiro treino<Icon id="arrow" /></Botao>
    <Botao v="texto" cheio style="margin-top:6px" href="#perfil">Completar Perfil de treino</Botao></Cartao>;
}

/** #63 O Hoje está no começo guiado (sem treino)? A casca esconde a faixa do Diário para não disputar com o CTA. */
export const hojeVazio = () => getVazio() != null || (!!H.view?.vazio && (SERVER ? estadoDoCheckup() : "nunca") === "nunca");
/** Telas em que a casca não mostra a faixa do Diário (check-in/checkout): Perfil de treino e o Hoje vazio. */
export const esconderLembrete = (screen: string) => screen === "primeiros-passos" || screen === "hoje"; // #431 na Hoje ele é um aviso do slot

/** "Quinta, 17 de dezembro" (preview d01): o dia da semana sem o "-feira", o mês por extenso. */
const dataCurta = (iso: string) => {
  const t = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace("-feira", "");
};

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
  const nome = SERVER ? (S.account as { name?: string | null } | null)?.name : "Rafa"; // demonstração: o nome fictício do preview
  const cab = <div class="row between start hm-cab"><div><p class="hm-data">{dataCurta(today)}{SERVER ? "" : " · demonstração"}</p><h1>{C.saudacao(hourNow(), nome)}</h1></div><AvatarMenu /></div>;
  const checkup = SERVER ? estadoDoCheckup() : "nunca";
  // quem pulou o checkup vê o "Complete o perfil" (adiável) no lugar da faixa, enquanto faltar algo
  const falta = checkup === "pulado" ? C.faltaParaGerar(S.profile) : [];
  const perfil = v && C.cartaoCompletePerfil({ falta: falta.length, adiadoEm: perfilAdiadoEm(v), hoje: today }) === "mostrar";
  // #63 sem treino (o servidor não gerou a semana; demonstração `?demo&vazio`): só o começo guiado, sem treino aleatório
  if (hojeVazio()) return <>{cab}<AvisoFalta secundario /><ComecoVazio falta={C.faltaParaGerar(S.profile)} /></>;
  // #544 os avisos (lembrete do Diário) vêm DEPOIS da grade, em qualquer estado (carregando, erro ou pronto): nunca no topo da coluna
  if (!v) return <>{cab}{H.erro
    ? <EstadoLento tipo="erro" titulo="Não deu para carregar" acao={{ label: "Tentar de novo", onClick: () => void carregarHome(true) }}>Sem conexão ou o servidor não respondeu. Seus registros estão salvos.{H.ref && ` Código ${H.ref}.`}</EstadoLento>
    : <Esqueleto />}<div class="hm-resto"><Avisos itens={[<AvisoFalta secundario />, !falta.length && <FaixaCheckup secundario />, <LembreteNoSlot />, <AvisoIa />]} /></div></>;
  // #482 os próximos passos (IA, aparelhos, comida, Perfil) trocam o "Sua semana está pronta": o mesmo lugar, o mesmo slot
  const passos = passosDeAgora(checkup, !getSemana(), perfilAdiadoEm(v));
  // um aviso por vez, nesta ordem (o 1º com conteúdo vence)
  const avisos = <Avisos itens={[<Compensa />, <AvisoFalta secundario />, getSemana() && <AvisoSemAcademia />,
    perfil ? <CompletePerfil falta={falta} /> : !falta.length && <FaixaCheckup secundario />,
    passos.length ? <ProximosPassosNoSlot passos={passos} /> : checkup === "feito" && boasVindasVisivel(v) && <BoasVindas />, <LembreteNoSlot />, <AvisoIa />, !v.vazio && <ConquistaNova />]} />;
  const medias = v.medias?.length ? <Medias medias={v.medias} /> : null, caminho = v.marcos?.length ? <Caminho marcos={v.marcos} /> : null;
  const col = (xs: ComponentChildren[]) => <div class="stack hm-col">{xs.map((x, i) => <div key={i}>{x}</div>)}</div>;
  // celular: uma coluna na ordem do preview (destaque, séries, 2×2, semana) e, abaixo, o resumido. Largo (#525): esquerda com destaque e séries,
  // direita com o 2×2 e a Semana (como o preview); o resumido (avisos, médias, caminho) corre embaixo, em 2 colunas.
  return <>{cab}{larga
    ? <><div class="grid dash">{col([<Hero view={v} />, <SeriesSemana view={v} />])}{col([<Metricas view={v} />, <SemanaCartao />])}</div>
      <div class="hm-resto">{col([avisos])}{(medias || caminho) && <div class="grid g2">{medias}{caminho}</div>}</div></>
    : col([<Hero view={v} />, <SeriesSemana view={v} />, <Metricas view={v} />, <SemanaCartao />, avisos, medias, caminho])}</>;
}
