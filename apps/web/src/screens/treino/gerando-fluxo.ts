// #606 "Gerando seu treino": o ritmo das 6 etapas reais e o ciclo de vida da geração (sem desenho: o desenho é ./gerando.tsx).
// Cada etapa fica ao menos MIN_ETAPA_MS na tela depois de ter o seu achado (a resposta do servidor); sem resposta, a etapa de agora
// segue "viva" e nada é inventado (nem etapa adiantada, nem porcentagem). Fechar a folha não cancela: o servidor termina de qualquer jeito.
import { ETAPAS_PROFUNDAS } from "@ciclo/core";
import { textoDoErro } from "../../lib/aviso/texto.ts";

export const MIN_ETAPA_MS = 800;
export const MIN_PRONTO_MS = 600;
/** Depois do check da última etapa, o tempo de ver "Tudo pronto" (check final + anel completo) antes de a folha sair. */
export const FIM_MS = 900;
export const ERRO_GERAR = "Não deu para gerar agora. Tente de novo.";
export interface Etapa { id: string; titulo: string; achado: string }
export type FaseGeracao = "gerando" | "pronto" | "erro";
type Agendar = (ms: number, f: () => void) => () => void;
const agendarPadrao: Agendar = (ms, f) => { const t = setTimeout(f, ms); return () => clearTimeout(t); };

/** As 6 etapas na ordem do core, com o achado do servidor por id (≤ 90 caracteres; qualquer outra coisa vira vazio). */
export function normalizarEtapas(resposta: unknown, titulos: Partial<Record<string, string>> = {}): Etapa[] {
  const lista = Array.isArray(resposta) ? resposta as { id?: unknown; achado?: unknown }[] : [];
  return ETAPAS_PROFUNDAS.map((e) => {
    const a = lista.find((x) => x?.id === e.id)?.achado;
    return { id: e.id, titulo: titulos[e.id] ?? e.titulo, achado: typeof a === "string" ? a.slice(0, 90) : "" };
  });
}

/** Etapas fictícias da demonstração (?demo), no mesmo formato do servidor. */
export const etapasDeDemo = (): Etapa[] => normalizarEtapas([
  { id: "rotina", achado: "4 dias por semana, 60 min, academia do centro" },
  { id: "historico", achado: "Você treinou peito e costas 2× nas últimas 3 semanas" },
  { id: "volume", achado: "Faltam 6 séries de pernas para fechar a semana" },
  { id: "cuidados", achado: "Ombro direito em atenção: sem desenvolvimento por trás" },
  { id: "escolha", achado: "6 exercícios, com o que sua academia tem livre" },
  { id: "pronto", achado: "" },
]);

export interface EstadoGeracao { fase: FaseGeracao; /** etapa de agora (0…5) */ atual: number; /** quantas já têm o check */ feitas: number; etapas: Etapa[]; /** o servidor já respondeu */ achados: boolean; erro: string | null; aberto: boolean; /** título da folha quando o erro não é "não gerou" */ tituloErro?: string }
export interface Ui {
  /** abre (ou traz de volta) a folha */ abrir(): void;
  /** fecha a folha por conta própria (geração pronta) */ fechar(): void;
  /** o estado mudou: redesenhar */ mudou(): void;
  toast(texto: string, o?: { tom?: "erro"; acao?: { rotulo: string; fn: () => void } }): void;
  /** vai para o dia gerado */ ver(): void;
}
export interface Deps {
  pedir(): Promise<{ week: unknown; etapas?: unknown }>;
  /** a semana nova passa a valer (só quando a geração termina de ser mostrada) */ adotar(week: unknown): void;
  /** marca/desmarca o dia como "gerando" (para as telas do dia) */ pendente(on: boolean): void;
  /** a folha acabou de fechar sozinha: o treino entra em cascata na tela do dia */ cascata(): void;
  /** o que impede pedir agora (a trava de idade, uma resposta que falta, outra geração): olhado em toda tentativa */
  impedimento?(): { motivo: string; ir(): void } | null;
  /** títulos próprios desta folha, por id de etapa (sem eles, os fixos do core) */
  titulos?: Partial<Record<string, string>>;
}

export function criarGeracao(deps: Deps, ui: Ui, agendar: Agendar = agendarPadrao) {
  const e: EstadoGeracao = { fase: "gerando", atual: 0, feitas: 0, etapas: normalizarEtapas([], deps.titulos), achados: false, erro: null, aberto: true };
  let week: unknown = null, parar: (() => void) | null = null, tentativa = 0;
  const ultima = e.etapas.length - 1;
  const mudou = () => ui.mudou();

  function mostrarAchado() {
    parar = agendar(e.atual === ultima ? MIN_PRONTO_MS : MIN_ETAPA_MS, concluir);
  }
  function concluir() {
    e.feitas = e.atual + 1;
    if (e.atual === ultima) { mudou(); parar = agendar(FIM_MS, terminar); return; }
    e.atual++; mudou(); mostrarAchado();
  }
  function terminar() {
    deps.adotar(week); deps.pendente(false); e.fase = "pronto";
    if (e.aberto) { e.aberto = false; ui.fechar(); deps.cascata(); }
    else ui.toast("Seu treino está pronto", { acao: { rotulo: "Ver", fn: ui.ver } });
    mudou();
  }
  function falhou(err: unknown) {
    parar?.(); parar = null; deps.pendente(false);
    e.fase = "erro"; e.tituloErro = (err as { titulo?: string } | null)?.titulo;
    e.erro = (err as { data?: { code?: string } } | null)?.data?.code === "gerar_falhou" ? ERRO_GERAR : textoDoErro(err, ERRO_GERAR);
    if (e.aberto) mudou();
    else ui.toast(e.erro, { tom: "erro", acao: { rotulo: "Tentar de novo", fn: tentarDeNovo } });
  }
  /** Barrada: nada é pedido; a folha sai, o aviso diz o motivo e a pessoa vai aonde se resolve. */
  function barrada() {
    const b = deps.impedimento?.();
    if (!b) return false;
    tentativa++; // a marca de "gerando" já saiu na falha; a de agora pode ser de outra geração
    Object.assign(e, { fase: "erro", erro: b.motivo, tituloErro: undefined });
    if (e.aberto) { e.aberto = false; ui.fechar(); }
    ui.toast(b.motivo, { tom: "erro" }); b.ir(); mudou();
    return true;
  }
  function iniciar() {
    if (barrada()) return;
    const minha = ++tentativa;
    Object.assign(e, { fase: "gerando", atual: 0, feitas: 0, etapas: normalizarEtapas([], deps.titulos), achados: false, erro: null, tituloErro: undefined });
    deps.pendente(true); mudou();
    deps.pedir().then((r) => {
      if (minha !== tentativa) return;
      week = r.week; e.etapas = normalizarEtapas(r.etapas, deps.titulos); e.achados = true; mudou(); mostrarAchado();
    }, (err) => { if (minha === tentativa) falhou(err); });
  }
  function tentarDeNovo() { parar?.(); parar = null; if (barrada()) return; e.aberto = true; ui.abrir(); iniciar(); }
  /** "Continuar usando o app", × ou toque fora: a folha sai e a geração segue (nada é cancelado). */
  function fecharFolha() { e.aberto = false; }
  function reabrir() { e.aberto = true; ui.abrir(); mudou(); }
  return { estado: e, iniciar, fecharFolha, reabrir, tentarDeNovo };
}
export type Geracao = ReturnType<typeof criarGeracao>;
