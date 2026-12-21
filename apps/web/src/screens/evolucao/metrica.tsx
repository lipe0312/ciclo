// #147 O cartão de um número da Evolução (valor grande, comparação com o período anterior e com o começo, cobertura do registro e gráfico).
// #610 Saiu do index.tsx para as abas Treino/Comida/Saúde/Corpo e a aba Músculos usarem o mesmo cartão.
import { useRef } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { difTextoEvo } from "@ciclo/core/evolucao";
import type { Balde, Cob, EvolucaoView, Grupo, JanelaEvo, SerieEvo } from "@ciclo/core/evolucao";
import { today } from "../../lib/store/index.ts";
import { fmt } from "../../lib/util.ts";
import { CartaoGrafico, Colunas, Linha } from "../../lib/grafico/solido.tsx";
import { dataCurta } from "./datas.ts";
import { VazioGrafico } from "./vazio.tsx";

export const GRUPO_NM: Record<Grupo, string> = { dia: "por dia", semana: "por semana", mes: "por mês" };
const ANDAMENTO: Record<Grupo, string> = { dia: "hoje", semana: "semana em andamento", mes: "mês em andamento" };
/** #587 A aba sem nenhum dado: título, convite, ação (e a meta que o gráfico fantasma já desenha). */
const ano = today.slice(0, 4);
export const dm = (iso: string) => dataCurta(iso, ano); // sem Intl.DateTimeFormat: o Safari do iOS 16 já falhou aqui (#506)
export const faixa = (a: string, b: string) => (a === b ? dm(a) : `${dm(a)} a ${dm(b)}`);
export const pl = (n: number | null, s: string, p: string) => (n === 1 ? s : p);
export const val = (v: number | null, casas = 0, unit = "") => (v == null ? "—" : `${fmt(v, casas)}${unit}`);
export const rotLongo = (b: Balde, g: Grupo) => `${g === "semana" ? faixa(b.inicio, b.fim) : g === "dia" ? dm(b.inicio) : b.rotulo}${b.andamento ? " (em andamento)" : ""}`;

// ---------- um número com comparação, cobertura e (se couber) gráfico ----------
export interface MetricaP {
  v: EvolucaoView; titulo: string; sub?: string; valor: string; s: SerieEvo; un: readonly [string, string]; casas?: number; unit: string;
  grafico?: "colunas" | "linha" | null; meta?: number; metaTxt?: string; max?: number;
  /** como ler a cobertura de cada barra (tabela e, com `cobNaBarra`, a linha embaixo das barras) */ cob: (c: Cob) => string; cobLeg?: string; resumo: string;
  /** false = a cobertura fica só na tabela (ex.: cada semana vale 1, a linha embaixo não diz nada) */ cobNaBarra?: boolean;
  extra?: ComponentChildren;
  /** #587 o convite do estado de poucos dados (sem gráfico para desenhar) */ convite?: string;
}
function Comparacao({ s, un, casas = 0, unit, j }: { s: SerieEvo; un: readonly [string, string]; casas?: number; unit: string; j: JanelaEvo }) {
  const tudo = j.periodo === "tudo", temAnt = !tudo && s.difAnterior != null, temCom = s.difComeco != null;
  // #587 comparação só com base: sem dado no período atual ou no de comparação, nada de "subiu/caiu"
  if (!temAnt && !temCom) return null; // a linha do topo já diz "ainda sem base para comparar" (uma vez só, não em cada cartão)
  return <ul class="evo-cmp small">
    {temAnt && <li>{difTextoEvo(s.difAnterior, un, "anterior", casas)}{s.anterior != null && <span class="sub"> · antes {val(s.anterior, casas, unit)}</span>}</li>}
    {temCom && <li>{tudo && "Mês atual: "}{difTextoEvo(s.difComeco, un, "comeco", casas)}{s.comeco != null && <span class="sub"> · no começo {val(s.comeco, casas, unit)}</span>}</li>}
  </ul>;
}
let ordemCartao = 0;
/** Cada tela recomeça a ordem de entrada dos cartões (a cascata) do zero. */
export const reiniciarOrdem = () => { ordemCartao = 0; };
export function Metrica(m: MetricaP) {
  const { v, s, casas = 0 } = m, j = v.janela, n = v.baldes.length, rot = v.baldes.map((b) => b.rotulo);
  // #424 a linha de cobertura embaixo das barras só aparece quando diz algo (algum balde com buraco; por dia cada barra já é um dia)
  const naBarra = m.cobNaBarra !== false && j.grupo !== "dia" && s.cobertura.some((c) => c.registrados < c.dias);
  // "1 dia", não "1 dias": a unidade escrita vai no singular quando o valor é 1
  const uni = (x: number | null) => (x === 1 && m.unit.trim() === m.un[1] && m.un[0] !== m.un[1] ? ` ${m.un[0]}` : m.unit);
  const ordem = useRef(-1); if (ordem.current < 0) ordem.current = ordemCartao++;
  const longos = v.baldes.map((b) => rotLongo(b, j.grupo)), cobs = naBarra ? s.cobertura.map(m.cob) : undefined;
  // #587 menos de 2 pontos com valor: o gráfico não vira tracinho; mostra o gráfico fantasma com o convite
  const pontos = s.baldes.filter((x, i) => x != null && s.cobertura[i].registrados > 0).length, desenha = !!m.grafico && n >= 2 && pontos >= 2, fantasma = !!m.grafico && !desenha;
  return <CartaoGrafico cls="evo-bloco" titulo={m.titulo} valor={m.valor} sub={m.sub} nome={m.titulo} ordem={ordem.current} soTabela={!desenha && !fantasma}
    tabela={n > 0 && !fantasma ? { legenda: `${m.titulo} ${GRUPO_NM[j.grupo]}`, colunas: [j.grupo === "dia" ? "Dia" : j.grupo === "semana" ? "Semana" : "Mês", "Valor", "Registro"],
      linhas: v.baldes.map((b, i) => [rotLongo(b, j.grupo), s.baldes[i] == null ? "sem registro" : val(s.baldes[i], casas, uni(s.baldes[i])), m.cob(s.cobertura[i])]) } : undefined}
    antes={<><Comparacao s={s} un={m.un} casas={casas} unit={m.unit} j={j} />{m.extra}</>}
    depois={<p class="tiny sub evo-cob">{m.resumo}</p>}>
    {fantasma && <VazioGrafico titulo={pontos ? "Falta mais um registro para a curva" : "A curva começa no 1º registro"} meta={m.meta != null ? m.metaTxt : undefined}
      convite={m.convite ?? (pontos ? `Já há ${pontos} ${pl(pontos, "registro", "registros")}. Com mais um, a curva aparece aqui.` : "Faça o 1º registro e a curva aparece aqui.")} />}
    {desenha && (m.grafico === "linha"
      ? <Linha values={s.baldes} rotulos={rot} rotulosLongos={longos} nome={m.titulo} unit={m.unit} casas={casas} />
      : <Colunas values={s.baldes} rotulos={rot} rotulosLongos={longos} nome={m.titulo} unit={m.unit} casas={casas} formato={(x) => val(x, casas, uni(x))} meta={m.meta} metaTxt={m.metaTxt} max={m.max}
        atual={!!v.baldes[n - 1]?.andamento} atualTxt={ANDAMENTO[j.grupo]} cobertura={cobs} cobTxt={m.cobLeg} />)}
  </CartaoGrafico>;
}
export const diasDe = (c: Cob) => `${c.registrados}/${c.dias}`;
export const resumoDias = (s: SerieEvo, o: string) => `Registro em ${s.registrados} de ${s.dias} ${pl(s.dias, "dia", "dias")} ${o}.`;

