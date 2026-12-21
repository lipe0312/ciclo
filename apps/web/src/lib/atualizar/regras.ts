// #114 Atualização sozinha: confere a "versão da conta" no servidor e, se mudou, busca os dados de novo.
// Aqui só a regra (sem DOM nem fetch): o controlador recebe as dependências, para testar sem navegador.
export const INTERVALO_MS = 30_000; // com a aba visível; oculta = nenhuma chamada
export const JANELA_PROPRIA_MS = 4000; // escrita feita neste aparelho há pouco: se ainda assim precisar recarregar, sem o aviso
export const DEBOUNCE_ESCRITA_MS = 600; // várias escritas seguidas (toques no stepper) viram uma conferência só
export const CONFIRMAR_MS = 1500; // #341 versão subiu sem explicação: espera a resposta de uma escrita nossa ainda em voo e confere de novo

export interface Deps {
  /** Versão atual no servidor, ou null sem rede/sem sessão. */
  buscarVersao(): Promise<number | null>;
  /** Busca os dados de novo (estado, Hoje, Semana, Comida…); a versão vista é gravada de volta por `marcar`. */
  recarregar(): Promise<void>;
  /** Treino em andamento: não mexe na tela por baixo da pessoa (tenta de novo quando acabar). */
  ocupado(): boolean;
  agora(): number;
  avisar(texto: string): void;
  /** #341 Pausa antes da conferência de confirmação. Sem ela (testes antigos) a versão sem explicação recarrega direto. */
  esperar?(ms: number): Promise<void>;
}

export type Conferencia = "mudou" | "igual" | "falhou";

export function criarAtualizador(d: Deps) {
  let vista: number | null = null;
  let emVoo = false;
  let ultimaEscrita = -Infinity;
  let proprias = 0; // escritas deste aparelho aceitas pelo servidor desde a última sincronização (cada uma sobe a versão em +1)

  /** A versão que veio junto com os dados (GET /api/state) passa a ser a "vista". */
  const marcar = (v: unknown) => { if (typeof v === "number" && Number.isFinite(v)) vista = v; };
  const escreveu = () => { ultimaEscrita = d.agora(); proprias++; };

  /** Confere e, se a versão mudou, recarrega. Distingue "mudou" (recarregou), "igual" (nada a fazer) e "falhou" (sem rede/sessão ou erro: vale repetir). Nunca lança. */
  async function tentar(): Promise<Conferencia> {
    if (emVoo) return "igual";
    emVoo = true;
    try {
      let atual = await d.buscarVersao();
      if (atual == null) return "falhou";
      if (atual === vista) return "igual";
      // só escritas deste aparelho (a tela já está certa, otimista): adota a versão e segue, sem buscar nada de novo nem piscar
      const soNossas = (v: number) => vista != null && proprias > 0 && v > vista && v - vista <= proprias;
      if (soNossas(atual)) { vista = atual; proprias = 0; return "igual"; }
      // #341 O servidor aceita a escrita antes de a resposta voltar ao aparelho, e só então `escreveu` conta: se a conferência cai nesse
      // intervalo, a versão "sobe sem explicação" e viraria um recarregamento por cima da tela. Confirma uma vez depois da espera.
      if (vista != null && atual > vista && d.esperar) {
        await d.esperar(CONFIRMAR_MS);
        atual = await d.buscarVersao();
        if (atual == null) return "falhou";
        if (atual === vista) return "igual";
        if (soNossas(atual)) { vista = atual; proprias = 0; return "igual"; }
      }
      if (d.ocupado()) return "igual"; // fica `vista` antiga: recarrega quando o treino acabar
      const primeira = vista == null; // abriu sem sinal: ainda não há dados do servidor na tela
      const propria = d.agora() - ultimaEscrita < JANELA_PROPRIA_MS;
      proprias = 0;
      await d.recarregar();
      if (!propria && !primeira) d.avisar("Atualizado");
      return "mudou";
    } catch { return "falhou"; }
    finally { emVoo = false; }
  }
  /** Compatível: true só se recarregou. */
  const conferir = async () => (await tentar()) === "mudou";
  return { marcar, escreveu, conferir, tentar, vista: () => vista };
}

export const REPIQUE_MS = 1000; // visibilitychange + focus + online chegam quase juntos ao voltar: uma conferência só

export interface DepsAgenda {
  /** Pode devolver (ou resolver) "falhou" (repete na próxima chance), "parar" (sessão sem reauth/401: encerra a agenda) ou qualquer outra coisa (ok). */
  conferir(): unknown;
  oculta(): boolean;
  agora(): number;
  setIntervalo(f: () => void, ms: number): unknown;
  limparIntervalo(t: unknown): void;
  intervaloMs?: number;
}
/** #206 Agenda da conferência: a cada INTERVALO_MS só com a aba visível; oculta = zero chamadas e sem timer; volta/focus/online confere uma vez.
 *  #284 sem `ligar()` não há intervalo (só eventos de volta do usuário). */
export function criarAgenda(d: DepsAgenda) {
  let timer: unknown;
  let ultima = -Infinity; // início da última conferência
  let escritaEm = -Infinity; // última escrita deste aparelho
  let voo = false, refazer = false, encerrada = false;
  const rodar = (): void => {
    if (encerrada) return;
    ultima = d.agora(); voo = true;
    void Promise.resolve(d.conferir()).then((r) => {
      if (r === "falhou") ultima = -Infinity; // falha: a janela não vale; "sem mudança" mantém
      if (r === "parar") { encerrada = true; parar(); }
    }, () => { ultima = -Infinity; }).finally(() => { voo = false; if (refazer) { refazer = false; rodar(); } });
  };
  const parar = () => { if (timer !== undefined) { d.limparIntervalo(timer); timer = undefined; } };
  const ligar = () => {
    if (d.oculta() || encerrada) return;
    if (d.agora() - ultima >= REPIQUE_MS) rodar();
    if (timer === undefined) timer = d.setIntervalo(() => { if (!d.oculta()) rodar(); }, d.intervaloMs ?? INTERVALO_MS);
  };
  const aoVisibilidade = () => { if (d.oculta()) parar(); else ligar(); };
  // focus/online/visível: uma conferência só na janela de 1 s; falha anterior zera a janela, então `online` depois de falha repete
  const aoVoltar = () => { if (!d.oculta() && d.agora() - ultima >= REPIQUE_MS) rodar(); };
  /** Escrita aceita neste aparelho (chame na hora). */
  const escreveu = () => { escritaEm = d.agora(); };
  /** Fim do debounce da escrita: confere, a menos que uma conferência iniciada depois da escrita já a cobre. */
  const aoEscrita = () => {
    if (d.oculta() || encerrada) return;
    if (escritaEm > ultima) { if (voo) refazer = true; else rodar(); return; } // a última conferência começou antes da escrita
    aoVoltar();
  };
  return { ligar, parar, aoVisibilidade, aoFocus: aoVoltar, aoOnline: aoVoltar, escreveu, aoEscrita, ativo: () => timer !== undefined, encerrada: () => encerrada };
}
