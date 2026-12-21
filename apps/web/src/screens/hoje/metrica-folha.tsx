// #431/#544 Cartão de uma métrica da Hoje (baixa no 1º toque numa caixa ou numa linha das Médias). Abre SEMPRE, com ou sem dado do dia.
// #544 Como no preview d01: o box CRESCE numa folha de baixo (lib/folha padrão, #586; volta para o box ao fechar), com a pastilha e
// "Proteína · hoje", o número, o preenchimento, UMA frase-resumo (as refeições de hoje, o que dormiu, os copos), as 7 barras com a inicial
// do dia e UM botão: proteína abre a Comida de hoje (Registrar comida, não grava nada aqui); água soma 250 ml no checkout do dia do Diário (relido antes, só a água muda, até
// 10 L; regras em ./registro.ts); sono leva ao Diário e kcal à Comida (lá moram o check-in e as refeições). Dados da pessoa só como texto.
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { S, commit, today } from "../../lib/store/index.ts";
import { foodDoDia } from "../../lib/store/regras.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { D, bootDiario, checkinOf, emptyCheckout, hojeDiario, loadDiario, saveCheckout } from "../../lib/diario/estado.ts";
import { alcoolNoDia, respostaAlcool } from "../../lib/store/regras.ts";
import { aguaNoCheckout, cabeAgua } from "./registro.ts";
import { fraseDoBox, refeicoesDoDia } from "./met-frase.ts";
import { closeSheet } from "../../lib/folha/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { useProgresso } from "../../lib/ui/progresso.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { BarrasSemana } from "../../lib/grafico/index.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { DOW_NM, dowIdx, fmt } from "../../lib/util.ts";
import { Enche, FILL, ICONE, num, subDia, valorDia } from "./metricas.tsx";
import { H, ajustarHoje } from "./estado.ts";

const diaCurto = (iso: string) => `${DOW_NM[dowIdx(iso)]} ${Number(iso.slice(8, 10))}`;

/** Proteína: não grava nada aqui (decisão do dono): leva ao composer da Comida, no dia de hoje (`#comida` sem data). */
const Proteina = () => <div class="met-det-reg"><Botao v="pri" cheio href="#comida" onClick={() => closeSheet()}>Registrar comida</Botao></div>;

/** Garante o Diário carregado (a folha pode abrir antes de a faixa ou a tela do Diário pedir). */
function useDiario() { useEffect(() => { if (!D.loaded) void (SERVER ? loadDiario() : bootDiario()); }, []); }
/** Relê o Diário antes de gravar (o checkout e o check-in podem ter mudado em outro aparelho): false = não deu para conferir. */
async function releDiario() { if (!SERVER) return true; await loadDiario(); return !D.failed; }

/** Água: +250 ml no checkout do dia do Diário (vira às 07:00), relido antes de gravar; só a água muda e o limite é 10 L. */
function Agua250() {
  useDiario();
  const [gravando, set] = useState(false), feito = useProgresso(); // #517 gravou: "Pronto" no botão por 1,2 s, sem mudar de tamanho
  const dia = hojeDiario();
  const somar = async () => {
    set(true); const ok = await releDiario();
    if (!ok) { set(false); toast("Não deu para conferir o Diário agora. Confira a conexão e tente de novo.", "erro"); return; }
    const antes = D.checkouts[dia];
    const novo = aguaNoCheckout(antes, emptyCheckout(dia), { resposta: respostaAlcool(dia), dia: alcoolNoDia(dia)?.alcohol });
    if (!novo) { set(false); toast(LIMITE); return; }
    const gravou = saveCheckout(novo);
    ajustarHoje({ media: { id: "agua", v: (novo.waterMl ?? 0) / 1000, date: dia } }); // o tubo sobe na hora (o servidor confirma em seguida)
    const r = await gravou; set(false);
    // #517 o "Pronto" no botão é a confirmação (sem toast por cima do gráfico), e só depois do PUT ok
    if (r === "ok") void feito.pronto();
    else if (r === "fila") toast(`Água de hoje: ${fmt((novo.waterMl ?? 0) / 1000, 2)} L, salva no aparelho. Sobe quando a conexão voltar.`);
    else { await loadDiario(); ajustarHoje({ media: { id: "agua", v: (D.checkouts[dia]?.waterMl ?? antes?.waterMl ?? 0) / 1000, date: dia } }); } // recusou: o erro já saiu no toast; volta ao que o servidor tem
  };
  return <div class="met-det-reg">
    <Botao v="pri" cheio onClick={() => void somar()} carregando={gravando || (!D.loaded && !D.failed)} progresso={feito.valor}
      motivo={D.loaded && !cabeAgua(D.checkouts[dia]) ? LIMITE : !D.loaded && D.failed && "O Diário não carregou. Abra o checkout para registrar a água."}>Registrar 250 ml</Botao>
  </div>;
}
const LIMITE = "O limite é 10 L de água por dia.";

/** Sono e kcal não se registram aqui (o check-in mora no Diário, a comida na Comida): o botão leva ao lugar. */
function Sono() {
  useDiario();
  const dia = hojeDiario(), tem = !!checkinOf(dia);
  // o Diário lembra o dia que ficou selecionado: o botão fala do check-in de HOJE, então seleciona hoje antes de ir
  const ir = () => { if (D.sel !== dia) { D.sel = dia; commit(); } closeSheet(); };
  return <div class="met-det-reg"><Botao v="pri" cheio href="#diario" onClick={ir}>{tem ? "Ver o Diário" : "Fazer check-in"}</Botao></div>;
}
const Kcal = () => <div class="met-det-reg"><Botao v="pri" cheio href="#comida" onClick={() => closeSheet()}>Abrir a Comida</Botao></div>;

/** O número que cada caixa mostra, na forma da frase (valorDia dá "96 g", "1,6 L", "7h12"). */
const mediaTexto = (id: C.MetricaId, m: number | null) => (m == null ? null : id === "agua" ? `${fmt(m, 1)} L` : valorDia(id, m));

/** Lê só a comida de hoje e ACRESCENTA ao que o aparelho já tem (nunca troca nem apaga): uma linha local que ainda está na fila de escrita
 *  não existe no servidor e não pode sumir. Linha do servidor que já está aqui (mesmo id, ou mesma refeição e texto de uma linha local
 *  que acabou de subir) não entra duas vezes. */
export async function lerComidaDeHoje() {
  try {
    const r = await api<{ entries: typeof S.food }>("GET", `/api/food?from=${today}&to=${today}`);
    const tem = S.food as { id: string; date: string; meal?: string | null; text?: string }[];
    const novas = (r.entries as typeof tem).filter((e) => !tem.some((l) => l.id === e.id || (l.date === e.date && l.meal === e.meal && l.text === e.text)));
    if (novas.length) { S.food = [...S.food, ...novas]; commit(); }
  } catch { /* offline: fica o que há */ }
}

export function Folha({ id }: { id: C.MetricaId }) {
  const v = H.view;
  // #544 a frase lista as refeições de hoje: na Hoje o aparelho ainda não tem a comida do dia (só a Comida a carrega), então lê só hoje
  useEffect(() => { if ((id === "prot" || id === "kcal") && SERVER) void lerComidaDeHoje(); }, [id]);
  if (!v) return null;
  const m = C.metricasDoDia({ hoje: today, medias: v.medias, comida: v.comida }).find((x) => x.id === id);
  if (!m) return null;
  const s = m.semana, vals = s.dias.map((d) => d.v ?? 0), teto = Math.max(s.meta ?? 0, ...vals) || 1;
  // as 7 barras com a inicial do dia embaixo (sem número); o valor de cada dia fica só no nome acessível
  const dias = s.dias.map((d) => ({ rotulo: DOW_NM[dowIdx(d.date)].charAt(0), valor: "", vazio: d.v == null, hoje: d.date === today,
    pct: d.v == null ? 4 : Math.max(6, Math.round((d.v / teto) * 100)) }));
  const desc = s.dias.map((d) => `${diaCurto(d.date)}: ${d.v == null ? "sem registro" : `${num(id, d.v)} ${m.un}`}`).join(", ");
  // #544 UMA frase (as refeições de hoje, o que dormiu, os copos), as 7 barras e UM botão (preview d01)
  const frase = fraseDoBox({ id, valor: valorDia(id, m.hoje), dica: m.dica.texto, media: mediaTexto(id, s.media), litros: m.hoje ?? 0,
    refeicoes: id === "prot" || id === "kcal" ? refeicoesDoDia(foodDoDia(today)) : [] });
  return <div class="met-det">
    <div class="row between start met-cab"><span class="met-top"><span class="met-ic" aria-hidden="true"><Lucide nome={ICONE[id]} tam={18} /></span>
      <h2 id="sheetTitle" class="kicker">{m.nome} · hoje</h2></span><BotaoIcone rotulo="Fechar" icone="x" onClick={closeSheet} /></div>
    {m.hoje != null && <>{/* #586 vazio: só a frase (uma mensagem), sem número nem medidor vazios */}
      <div class="met-det-topo">
        <span class="met-v"><b class="num">{valorDia(id, m.hoje)}</b><span class="sub small num">{subDia(m)}</span></span>
        {FILL[id] !== "barra" && <Enche m={m} grande />}
      </div>
      {FILL[id] === "barra" && <Enche m={m} />}</>}
    <Dica estado={m.dica.estado} texto role="note">{frase}</Dica>
    <BarrasSemana dias={dias} metaPct={s.meta != null ? Math.round((s.meta / teto) * 100) : null} rotulo={`${m.nome} nos últimos 7 dias. ${desc}`} />
    {id === "prot" ? <Proteina /> : id === "agua" ? <Agua250 /> : id === "kcal" ? <Kcal /> : <Sono />}
  </div>;
}
