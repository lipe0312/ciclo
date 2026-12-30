// Entrada do app (Vite + Preact). Modos: DEMO (?demo) guarda tudo no navegador com dados fictícios;
// SERVIDOR (Worker) lê /api/state e grava pela API, com fila offline para a academia sem sinal.
import { render } from "preact";
import "./app.css";
import "./lib/onda/molas.css"; // #401 molas do kit em linear() (gerado: npm run molas)
import "./lib/onda/onda.css"; // #401 apertar, puxar, gráficos com mola e o lugar dos canvas da Onda
import { App } from "./app.tsx";
import { C, S, calc, commit, loadLocal, loadServer, seedDemo, today } from "./lib/store/index.ts";
import { defaultGymFor } from "./lib/store/regras.ts";
import { SERVER, abrirAdministracao, ehContaAdmin, ehContaEmRevisao, souContaAdmin, souContaEmRevisao, paraEntrar, rotaPublica, setHttpErrorHandler } from "./lib/api/index.ts";
import { toast } from "./lib/aviso/index.tsx";
import { semSincronizar } from "./lib/faixa/conexao.tsx";
import { autoClose, running } from "./screens/treino/sessao.ts";
import { iniciarAtualizacao } from "./lib/atualizar/index.ts";
import { loadFood } from "./lib/store/regras.ts";
import { carregarHome } from "./screens/hoje/estado.ts";
import { garantirSemana } from "./screens/semana/estado.ts";
import { aplicarDoAparelho, rotaDeConvite } from "./lib/aparencia/aplicar.ts";
import { recarregarPorChunk, setAvisoRecarga, setPodeRecarregar } from "./lib/tela-lenta/recarga.ts";
import { saidaPendente } from "./lib/saida/marca.ts";
import { carregarClipes } from "./lib/clipe/dados.ts";
import { iniciarCaptura, relatarErro } from "./lib/erro-app/captura.ts";

iniciarCaptura(); // #744 antes de tudo: o que o boot() soltar também é visto

// #452 erro HTTP vira toast de erro (a frase já vem do mapa único); 409/412 oferecem "Recarregar". Sem `e` é aviso (dado pessoal removido).
// #633 401 sem sessão não vira aviso (a tela vai para #entrar); só o da sessão renovada em outra aba pede para tentar de novo
setHttpErrorHandler((msg, e) => { if (e?.status === 401 && (e.data as { code?: string } | null)?.code !== "sessao_renovada") return; toast(msg, e ? { tom: "erro", recarregar: e.status === 409 || e.status === 412 } : undefined); });
async function boot() {
  const aviso = document.getElementById("falha-abrir"); // #744 o JS rodou: o aviso por atraso do index.html sai de cena
  if (aviso) aviso.hidden = true;
  aplicarDoAparelho(); // #398/#400 tema, modo, vidro e nível gráfico no <html> antes da primeira tela (a preferência da conta chega depois)
  // #506 chunk que sumiu num deploy: 1 recarga (lib/tela-lenta/recarga.ts); com treino em andamento ou texto sendo digitado, só avisa.
  // Antes de qualquer await e também na demonstração: o 1º import() pode falhar antes do servidor responder.
  setPodeRecarregar(() => !running());
  const avisarVersao = () => toast("Nova versão do app", { tom: "info", acao: { rotulo: "Recarregar", fn: () => location.reload() } });
  setAvisoRecarga(avisarVersao);
  addEventListener("vite:preloadError", () => { recarregarPorChunk(); });
  let comSessao = false; // #398 a preferência da conta só se busca com a sessão confirmada (sem ela, /api/preferencias daria 401 à toa)
  if (!SERVER) { seedDemo(); loadLocal(); }
  else {
    // #626 saída por terminar: o logout vem antes de qualquer dado. A tela baixa à parte; sem ela em cache, fica só o aviso.
    if (saidaPendente() && !await import("./lib/saida/tela.tsx").then((m) => m.abrirComSaidaPendente(), () => {
      document.getElementById("sem-tela")!.hidden = false; // o texto e o "Tentar de novo" vêm no index.html
      addEventListener("online", () => location.reload());
    })) return;
    // #626 saiu noutra aba (toda saída grava `ciclo:v1:saiu`; o evento chega mesmo com a marca já apagada) ou a aba voltou do
    // cache: a conta some e a página recarrega. Aqui, no pacote inicial: não há o que baixar (/autorizar: lib/saida/vigia.ts).
    onstorage = onpageshow = (e: any) => { if (e.persisted || /saiu/.test(e.key)) { document.body.hidden = true; location.reload(); } };
    loadLocal();
    // #679 abrindo direto no Treino, a lista dos clipes sai junto com os dados: o detalhe quase sempre já monta com ela
    if (location.hash.startsWith("#treino")) void carregarClipes();
    // #633 rota pública: nenhuma chamada de dado, com ou sem sessão. Ao sair dela, o app abre do zero e carrega a conta.
    const publica = rotaPublica();
    if (publica) for (const ev of ["hashchange", "rota"]) addEventListener(ev, () => { if (!rotaPublica()) location.reload(); });
    // #311 a administração (o servidor já disse) não pede o treino: confere o papel e abre Pessoas
    else try { if (!(souContaAdmin() && await abrirAdministracao())) await loadServer(); comSessao = true; }
    catch (e: any) {
      if (e?.status === 401) paraEntrar(); // #54: sem faixa; a tela #entrar faz o login e volta
      // #234/#287 a conta de administração não tem treino: o api() já abriu Pessoas (paraAdministracao); sem a faixa de "sem conexão"
      else if (ehContaAdmin(e)) { comSessao = true; /* não é falta de rede; a aparência vale também para a administração */ }
      else if (ehContaEmRevisao(e)) { /* #565 o api() já abriu a tela da revisão: não é falta de rede */ }
      else if (souContaEmRevisao()) paraEntrar("revisao"); // #565 conta marcada sem rede (ou servidor fora): o aviso, nunca o treino salvo
      // sem rede: a peça Conexao da casca (lib/faixa/conexao.tsx, #504) diz "Sem conexão · salvo no aparelho"; com a rede de pé (503,
      // servidor fora), diz "Não sincronizou" e o toque busca de novo
      else if (navigator.onLine) semSincronizar(() => loadServer().then(commit));
    }
    // #62 service worker novo: fora do JS inicial (lib/atualizar/sw.ts)
    if ("serviceWorker" in navigator) void import("./lib/atualizar/sw.ts").then((m) => m.registrarSw(running, avisarVersao), () => {});
    // #114 versão da conta: voltar à aba, a cada poucos segundos com a aba visível e depois de cada escrita deste aparelho.
    // Mudou (o Claude pelo MCP, a caixa, outro aparelho) → busca tudo de novo no lugar (sem piscar, sem perder a rolagem) + "Atualizado".
    iniciarAtualizacao(async () => {
      if (souContaEmRevisao()) return; // #565 conta barrada: nada a recarregar
      if (souContaAdmin()) return; // #268 a administração não tem treino para recarregar
      await loadServer(); commit();
      // #543 Diário e Comida baixam à parte (só pesam quando a versão da conta muda); o import() é só dentro da busca.
      await Promise.allSettled([carregarHome(true), garantirSemana(true),
        loadFood().then(async () => (await import("./screens/comida/dia.tsx")).recarregarDiasBuscados()),
        import("./lib/diario/estado.ts").then((m) => (m.D.loaded ? m.loadDiario() : undefined))]);
    }, running);
  }
  S.ui.gymId = S.ui.gymId && S.gyms.some((g) => g.id === S.ui.gymId) ? S.ui.gymId : defaultGymFor(today);
  if (!S.ui.minutesSet) { S.ui.minutes = calc().minutes; S.ui.minutesSet = true; S.ui.format = calc().dynamics; }
  if (!(SERVER && rotaPublica()) && S.session && !S.session.finishedAt && C.resolveSession(S.session, Date.now()).status === "fechado_auto") autoClose();
  render(<App />, document.getElementById("app")!);
  // #398/#400/#401 depois de pintar: a preferência da conta (só com sessão), o teste de fps do automático e a Onda, fora do JS inicial (#64)
  void import("./lib/onda/index.ts").then((m) => m.iniciar(comSessao && !rotaDeConvite())); // no convite fica Reishi escuro até a conta nova existir
}
// #744 exceção antes do 1º desenho nunca deixa #app vazio: o aviso estático do index.html; recarregar é só no toque (sem laço)
boot().catch((e) => {
  const aviso = document.getElementById("falha-abrir");
  if (aviso) { aviso.setAttribute("class", "entrar-app"); aviso.hidden = false; aviso.focus(); }
  relatarErro(e);
});
