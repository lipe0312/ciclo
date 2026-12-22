// #379 Conta → Uso e conformidade (só a conta de administração; o servidor confere o papel e o Face ID recente, como em Pessoas).
// Só números da turma, em semanas inteiras: telas mais vistas, pessoas ativas, IA conectada, semanas geradas por origem; e a
// conformidade (aceites da versão vigente, medição detalhada, pedidos do titular reservados para a #218, registro de incidentes).
// Grupo com menos de 5 pessoas aparece como "< 5". Botões e o funil dos Primeiros passos (#483) ficam fora. Exportar = CSV sem
// dado de pessoa, montado no core (com a proteção contra fórmula). Estados: carregando, erro (Face ID de novo), vazio e normal.
import { useEffect, useState } from "preact/hooks";
import type { Contagem, Conformidade, PainelUso, PeriodoUso } from "@ciclo/core/uso-painel";
import { csvDoPainel } from "@ciclo/core/uso-painel";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { REPO } from "../seguranca/textos.ts";
import { versaoBR } from "./comum.tsx";
import "./uso.css";

export interface RespostaUso { uso: PainelUso; conformidade: Conformidade }
const INCIDENTES = `${REPO}/blob/main/docs/legal/plano-de-incidente.md#6-registro-de-incidentes-guardar-por-5-anos`;
const TELA: Record<string, string> = {
  hoje: "Hoje", treino: "Treino", chat: "Chat", academias: "Academias", perfil: "Perfil", conta: "Conta", vida: "Vida", semana: "Semana",
  evolucao: "Evolução", mais: "Mais", "primeiros-passos": "Perfil de treino", entrar: "Entrar", outros: "Outras telas (juntas)",
};
const ACAO: Record<string, string> = {
  iniciar_treino: "Iniciar treino", concluir_treino: "Concluir treino", registrar_serie: "Registrar série", trocar_exercicio: "Trocar exercício",
  pular_exercicio: "Pular exercício", gerar_semana: "Gerar semana", trocar_dia: "Trocar dia", marcar_presenca: "Marcar presença",
  abrir_chat: "Abrir o Chat", enviar_chat: "Enviar no Chat", conectar_ia: "Conectar IA", instalar_app: "Instalar o app",
  exportar_dados: "Exportar dados", outros: "Outras ações (juntas)",
};
const ORIGEM: Record<string, string> = { primeiros_passos: "Perfil de treino", app: "App", chat: "Chat", mcp: "IA conectada (MCP)", outros: "Outras (juntas)" };
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const faixa = (de: string, ate: string) => `${dm(de)} a ${dm(ate)}`;
const n = (c: Contagem) => String(c);

function baixarCsv(r: RespostaUso) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + csvDoPainel(r.uso, r.conformidade)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `uso-e-conformidade-${r.uso.periodo.de}-a-${r.uso.periodo.ate}.csv`; a.rel = "noopener"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("CSV baixado");
}

type Item = { chave: string; pessoasDia: number; vezes: number };
function Ranking({ id, titulo, sub, vazio, itens, nomes, cls }: { id: string; titulo: string; sub: string; vazio: string; itens: Item[]; nomes: Record<string, string>; cls?: string }) {
  const max = Math.max(1, ...itens.map((t) => t.pessoasDia)), nome = (c: string) => nomes[c] ?? c;
  return <Cartao tag="section" cls={`conta-sec uso-telas${cls ? ` ${cls}` : ""}`} aria-labelledby={id}>
    <h2 id={id}>{titulo}</h2>
    <p class="tiny sub">{sub}</p>
    {itens.length === 0 ? <p class="small sub">{vazio}</p>
      : <ol class="uso-lista">{itens.map((t) => <li key={t.chave}>
        <span class="uso-nome">{nome(t.chave)}</span>
        <Barra pct={Math.round((100 * t.pessoasDia) / max)} rotulo={`${nome(t.chave)}: ${t.pessoasDia} pessoas-dia`} fina />
        <span class="num uso-val">{t.pessoasDia}<span class="tiny sub"> · {t.vezes} vezes</span></span>
      </li>)}</ol>}
  </Cartao>;
}
const Telas = ({ u }: { u: PainelUso }) => <Ranking id="uso-telas" titulo="Telas mais vistas" sub="Soma das pessoas de cada dia (pessoas-dia) e quantas vezes a tela abriu."
  vazio="Nenhuma tela com 5 pessoas ou mais num dia do período." itens={u.telas} nomes={TELA} />;
const Acoes = ({ u }: { u: PainelUso }) => <Ranking id="uso-acoes" titulo="Ações mais usadas" sub="Botões da lista fechada (sem dor nem comida), em pessoas-dia e vezes." cls="uso-largo"
  vazio="Nenhuma ação com 5 pessoas ou mais num dia do período." itens={u.acoes} nomes={ACAO} />;

function Turma({ u }: { u: PainelUso }) {
  return <Cartao tag="section" cls="conta-sec" aria-labelledby="uso-ativos">
    <h2 id="uso-ativos">Pessoas ativas</h2>
    <p class="tiny sub">Média por dia de cada semana, só dos dias com 5 pessoas ou mais.</p>
    <ul class="uso-pares">{u.ativos.map((a) => <li key={a.de}>
      <span>{faixa(a.de, a.ate)}</span><span class="num"><strong>{n(a.mediaDia)}</strong><span class="tiny sub"> por dia · {a.dias} {a.dias === 1 ? "dia" : "dias"}</span></span>
    </li>)}</ul>
    <h3 class="uso-h3" id="uso-ia">IA conectada</h3>
    <ul class="uso-pares" aria-labelledby="uso-ia">
      <li><span>Com IA</span><span class="num"><strong>{n(u.ia.sim)}</strong>{u.ia.pct != null && <span class="tiny sub"> · {u.ia.pct}%</span>}</span></li>
      <li><span>Sem IA</span><span class="num"><strong>{n(u.ia.nao)}</strong></span></li>
    </ul>
    <h3 class="uso-h3" id="uso-sem">Semanas geradas por origem</h3>
    <ul class="uso-pares" aria-labelledby="uso-sem">{u.semanasGeradas.map((s) => <li key={s.origem}><span>{ORIGEM[s.origem] ?? s.origem}</span><span class="num"><strong>{n(s.pessoasDia)}</strong></span></li>)}</ul>
    <p class="tiny sub">IA e semanas em pessoas-dia, somadas no período. A IA conta só os dias com 5 pessoas ou mais nos dois lados.</p>
  </Cartao>;
}

function Aceites({ c }: { c: Conformidade }) {
  return <Cartao tag="section" cls="conta-sec uso-largo" aria-labelledby="uso-conf">
    <h2 id="uso-conf">Aceites da versão vigente</h2>
    <p class="small num">Foto de {dm(c.foto)}, fim da última semana fechada.</p>
    <p class="tiny sub">Contas de treino. Saúde, transferências e medição aparecem só em múltiplos de 5, e "—" é um número escondido. Quando um lado tem de 1 a 4 pessoas, ele aparece como "{"<\u00a05"}" e o outro é arredondado para baixo.</p>
    {c.documentos.length === 0 ? <p class="small sub">Nenhum documento em vigor ainda.</p>
      : <ul class="uso-docs">{c.documentos.map((d) => <li key={d.item}>
        <div><strong>{d.rotulo}</strong><p class="tiny sub">versão {versaoBR(d.versao)}{d.obrigatorio ? "" : " · opcional"}</p></div>
        <p class="num uso-doc-n"><span><strong>{n(d.aceitos)}</strong> aceitaram</span><span class={d.pendentes === 0 || d.pendentes === "—" ? "" : "uso-pend"}><strong>{n(d.pendentes)}</strong> {d.obrigatorio ? "pendentes" : "sem aceite"}</span></p>
      </li>)}</ul>}
  </Cartao>;
}

function Medicao({ c }: { c: Conformidade }) {
  return <Cartao tag="section" cls="conta-sec" aria-labelledby="uso-med">
    <h2 id="uso-med">Medição detalhada</h2>
    <p class="small">{c.medicao.vigente ? `Em vigor (versão ${versaoBR(c.medicao.versao)}).` : "Desligada: o texto ainda não está em vigor, então ninguém pode optar."}</p>
    <ul class="uso-pares">
      <li><span>Optaram</span><span class="num"><strong>{n(c.medicao.optaram)}</strong></span></li>
      <li><span>Não optaram</span><span class="num"><strong>{n(c.medicao.naoOptaram)}</strong></span></li>
    </ul>
    <p class="tiny sub">Este painel não lê a medição detalhada: só conta quem optou.</p>
  </Cartao>;
}

function Titular() {
  return <Cartao tag="section" cls="conta-sec" aria-labelledby="uso-tit">
    <h2 id="uso-tit">Pedidos e incidentes</h2>
    <p class="small">Pedidos do titular (acesso, correção, eliminação): o contador ainda não está disponível aqui.</p>
    <a class="link44 uso-link" href={INCIDENTES} target="_blank" rel="noopener noreferrer"><Icon id="book" />Modelo do registro de incidentes (o registro fica fora do git, em arquivo seu)</a>
  </Cartao>;
}

export function Uso() {
  const [dias, setDias] = useState<PeriodoUso>(7);
  const [r, setR] = useState<RespostaUso | null>(null);
  const [erro, setErro] = useState("");
  const [pedeFaceId, setPedeFaceId] = useState(false);
  const [busy, setBusy] = useState(true);
  const load = async (d: PeriodoUso) => {
    setBusy(true); setErro("");
    try { setR(await comFaceId(() => api<RespostaUso>("GET", `/api/admin/uso?dias=${d}`))); }
    catch (e) {
      // só o Face ID vencido (403 reauth/admin_passkey) ou o Face ID cancelado pedem o Face ID; rede e 500 pedem só tentar de novo
      const codigo = e instanceof HttpError ? (e.data as { code?: string } | null)?.code : undefined;
      const faceId = e instanceof HttpError ? e.status === 403 && (codigo === "reauth" || codigo === "admin_passkey") : (e as { name?: string })?.name === "NotAllowedError";
      setPedeFaceId(faceId);
      setErro(faceId ? "Confirme com o Face ID para ver os números." : e instanceof HttpError && e.status < 500 ? erroPasskey(e) : "O servidor não respondeu. Tente de novo.");
    }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(dias); }, [dias]);

  if (erro && !r) return <Estado tipo="erro" titulo="Não deu para carregar o painel" acao={{ label: pedeFaceId ? "Tentar com Face ID" : "Tentar de novo", onClick: () => void load(dias) }}>{erro}</Estado>;
  if (!r) return <Esqueleto forma="cartao" linhas={4} />;
  const u = r.uso;
  return <div class="uso" aria-busy={busy}>
    <div class="uso-topo">
      <Seg<PeriodoUso> label="Período" opts={[[7, "Última semana"], [30, "Últimas 4 semanas"]]} value={dias} onPick={(v) => { if (!busy) setDias(v); }} desliza />
      <Botao onClick={() => baixarCsv(r)} disabled={busy}><Icon id="copy" />Exportar CSV</Botao>
    </div>
    <p class="small sub uso-nota"><span class="num">{faixa(u.periodo.de, u.periodo.ate)}</span> · só números da turma, em semanas inteiras. Grupo com menos de 5 pessoas aparece como "{"<\u00a05"}". O funil do perfil de treino fica fora.</p>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    <div class="uso-grade">
      {u.vazio
        ? <Cartao tag="section" cls="conta-sec uso-largo" aria-label="Uso"><Estado tipo="vazio" titulo="Ainda sem números de uso neste período">
          A contagem fecha por dia e só entra com 5 pessoas ou mais. Quando a semana fechar, os números aparecem aqui. Troque para "Últimas 4 semanas" para ver mais.
        </Estado></Cartao>
        : <><Telas u={u} /><Turma u={u} /><Acoes u={u} /></>}
      <Aceites c={r.conformidade} />
      <Medicao c={r.conformidade} />
      <Titular />
    </div>
  </div>;
}
