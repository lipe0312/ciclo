// #54/#62 Tela inicial = login. Sem sessão, qualquer rota cai aqui (?volta=<rota>): logo, "Entrar com Face ID", "Tenho um convite"
// e "Acesso só por convite · X de 10 vagas usadas". Não há cadastro aberto: sem convite, "Peça um convite a quem administra o app".
// Modos extras: código de recuperação, Face ID de novo (app fechado há mais de 7 dias, sem deslogar), re-aceite (#376, reaceite.tsx:
// o que mudou em cada item pendente, uma caixa por item, exportar e apagar) e o primeiro acesso do dono (que SEMPRE pede o código antes do Face ID, em cadastro.tsx).
// O link do convite (/#convite/<código>) abre o "Crie sua conta no Ciclo" (cadastro.tsx).
// #433 (D-05): "Que bom te ver de novo" com as abas Entrar | Recuperar acesso; Face ID é o .pri e o Google, secundário; o erro aparece
// embaixo do botão (ou do campo do código) que falhou; tudo na casca (casca.tsx): uma coluna no iPhone, duas metades no computador.
import { reterCache } from "../../lib/store/dono.ts"; // #739 o que está no aparelho pode ser da conta anterior
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { destinoInterno, destinoSemTexto } from "@ciclo/core/entrar-retomar";
import { go, href, replace } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { HttpError, SERVER, api, contaDoAparelho } from "../../lib/api/index.ts";
import { erroHumano } from "../../lib/aviso/texto.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { Casca, Dicas, ErroEn, TopoEn, useLargo } from "./casca.tsx";
import { IcEn } from "./en-icones.tsx";
import { erroCodigoRecuperacao } from "./convite.ts";
import { abrirPasso, guardarPasso, limparPasso, passoGuardado } from "./passo.ts";
import { Tarde } from "./tarde.tsx";
import { AvisoGoogle } from "./aviso-google.tsx"; // #642
import { corpoAvisoGoogle } from "@ciclo/core/aviso-google";
import { entrarComPasskey, erroPasskey, faceIdDeNovo, temPasskey } from "./webauthn.ts";
import { Turnstile } from "./turnstile.tsx";
import { appInstalado } from "./instalar-evento.ts"; // #175 também guarda o beforeinstallprompt desde o pacote inicial
import "./entrar.css";
import { Marca } from "../../lib/marca/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { sair } from "../conta/comum.tsx";

/** #173 o cadastro (e o que vem com ele: termos, aviso de app, 2º jeito) só baixa ao abrir um convite ou o primeiro acesso do dono. */
const carregarCadastro = () => import("./cadastro.tsx").then((m) => m.Cadastro);
/** #565 a tela da conta em revisão só baixa quando a conta está marcada. */
const carregarRevisao = () => import("./revisao.tsx").then((m) => m.Revisao);
/** #376 o re-aceite (o que mudou, item por item, exportar e apagar) só baixa quando a conta tem aceite pendente. */
const carregarReaceite = () => import("./reaceite.tsx").then((m) => m.Reaceite);

/** #620 a conta em exclusão (ou bloqueada a pedido) e a consulta pública do pedido: cada tela só baixa para quem precisa dela. */
const carregarCarencia = () => import("./carencia.tsx").then((m) => m.Carencia);
const carregarPedido = () => import("./pedido.tsx").then((m) => m.Pedido);

type Modo = "inicio" | "convite" | "recuperar" | "dono" | "faceid" | "aceite" | "revisao" | "carencia" | "criada";
interface Status { bootstrap: boolean; turnstile?: string | null; vagas?: { usadas: number; max: number }; google?: boolean }

function irPara(h: string, como?: "mesma") { limparPasso(); location.hash = h; reterCache(como); location.reload(); }

export default function Entrar({ route }: { route: Route }) {
  const q = route.query;
  // /#convite/<código> (e o formato antigo #entrar?convite=) abrem o cadastro; o código sai da URL assim que é lido
  const codigoUrl = route.screen === "convite" ? route.parts[0] ?? "" : q.convite ?? "";
  const [codigoConvite, setCodigoConvite] = useState(codigoUrl);
  const [guardado] = useState(() => (codigoUrl || q.modo ? null : passoGuardado())); // #741 a página recarregou no meio: volta para o mesmo passo
  const inicial: Modo = codigoUrl ? "convite" : q.modo === "faceid" ? "faceid" : q.modo === "aceite" ? "aceite" : q.modo === "revisao" || q.modo === "carencia" ? q.modo : !guardado || guardado.passo === "google" ? "inicio" : guardado.passo;
  const [modo, setModo] = useState<Modo>(inicial);
  const [abrirCadastro, setAbrirCadastro] = useState(!!codigoUrl);
  useEffect(() => { if (q.modo === "revisao" || q.modo === "carencia") setModo(q.modo); }, [q.modo]); // #565 marcada com o #entrar já aberto
  const [digitado, setDigitado] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [onde, setOnde] = useState<"padrao" | "google">("google"); // #433 o erro aparece embaixo do botão que falhou
  const [erroCampo, setErroCampo] = useState(""); // #433 formato do código (convite ou recuperação), em linha embaixo do campo
  const largo = useLargo();
  const campoRec = useRef<HTMLInputElement>(null);
  const [acao, setAcao] = useState<"padrao" | "google" | null>(null);
  const busy = acao !== null;
  const [st, setSt] = useState<Status | null>(null);
  // #320 formulário de convite aberto: foco no campo de código só na abertura (não a cada render)
  const campoConvite = useRef<HTMLInputElement>(null);
  useEffect(() => { if (modo === "convite") campoConvite.current?.focus(); }, [modo]);
  // #56 Turnstile: só com a chave do servidor; no login, quando o servidor pedir (depois de 3 falhas)
  const [pedeRobo, setPedeRobo] = useState(false);
  const [token, setToken] = useState("");
  const [tsVez, setTsVez] = useState(0);
  // #741 `volta` inteira só vale para a mesma conta; para o Google, o código de recuperação ou outra conta, vai sem texto livre
  const volta = destinoInterno(q.volta ?? guardado?.volta), voltaLimpa = destinoSemTexto(volta);
  /** Entrou: `conta` é quem o servidor disse que entrou. Outra conta (ou resposta sem dizer) nunca recebe o que a anterior escreveu. */
  const entrou = (r: { conta?: string } | null, antes: string | null, como?: "mesma") => irPara(r?.conta && r.conta === antes ? volta : voltaLimpa, como);
  // #741 mandado para cá num aparelho que já abriu uma conta (sair limpa essa marca): diz por que está pedindo para entrar
  const [caiu] = useState(() => inicial === "inicio" && !!q.volta && !!contaDoAparelho());
  useEffect(() => { if (modo === "inicio") limparPasso(); else if (modo === "convite" || modo === "recuperar" || modo === "dono") abrirPasso(modo); }, [modo]);
  // #741 aviso que já está na tela ao abrir não é anunciado sozinho: o foco vai a quem o descreve (título ou campo)
  const titulo = useRef<HTMLHeadingElement>(null), botPadrao = useRef<HTMLElement>(null), botGoogle = useRef<HTMLElement>(null);
  const focar = (el: () => { focus(): void } | null | undefined) => setTimeout(() => el()?.focus(), 0);
  useEffect(() => { if (caiu || modo === "criada") titulo.current?.focus(); else if (guardado?.passo === "recuperar") campoRec.current?.focus(); }, []);

  // #175 app instalado (ícone da tela de início) sem sessão: "Bem-vindo de volta", sem convite, vagas nem tutorial (convite com código segue valendo)
  const [instalado] = useState(appInstalado);
  const bemVindo = C.entradaNoApp({ instalado, comConvite: !!codigoUrl }) === "bem-vindo";
  const siteKey = st?.turnstile ?? null;

  // o código sai da URL assim que é lido; um link de convite aberto com o app já aberto (só o hash muda) também abre o cadastro
  useEffect(() => {
    if (!codigoUrl) return;
    setCodigoConvite(codigoUrl); setModo("convite"); setAbrirCadastro(true);
    replace(route.screen === "convite" ? "#convite" : href("entrar", [], { volta: q.volta }));
  }, [codigoUrl]);
  useEffect(() => { if (SERVER) api<Status>("GET", "/auth/status").then(setSt).catch(() => {}); }, []);
  // #170 volta do Google com um motivo (?google=<código>): só os códigos conhecidos viram texto (nunca o que veio na URL).
  // Os textos vêm sob demanda (fora do JS inicial) e a URL fica limpa.
  useEffect(() => {
    if (!q.google) return;
    import("@ciclo/core/google").then((G) => { const c = G.codigoGoogle(q.google); if (c && c !== "conectado") setErro(G.GOOGLE_ERRO_MSG[c]); }).catch(() => {});
    replace(href("entrar", [], { volta: q.volta ?? guardado?.volta })); // #741 o pedido no servidor pode ter vencido: vale o destino guardado aqui
  }, []);

  const robo = !!siteKey && pedeRobo;
  const ts = () => (robo && token ? { turnstile: token } : {});
  const modoAgora = useRef(modo);
  modoAgora.current = modo;
  const run = async (f: () => Promise<void>, tipo: "padrao" | "google" = "padrao") => {
    setErro(""); setErroCampo(""); setAcao(tipo); setOnde(tipo);
    try { await f(); } catch (e) {
      const pediuRobo = e instanceof HttpError && e.status === 403 && (e.data as { code?: string } | null)?.code === "turnstile";
      if (pediuRobo) setPedeRobo(true);
      if (tipo !== "google") setErro(erroPasskey(e));
      else if (pediuRobo) setErro("Complete a verificação contra robôs e tente de novo.");
      else if (e instanceof HttpError && e.status === 429) setErro("Muitas tentativas agora. Espere um pouco e tente de novo.");
      else if (e instanceof TypeError) setErro("Confira a conexão com a internet e tente de novo.");
      else if (e instanceof HttpError && (e.data as { code?: string } | null)?.code === "aviso_google") setErro(e.message); // #642 app de antes do texto novo
      else setErro("Não deu para abrir o Google. Tente de novo.");
      // o botão travou durante o pedido e perdeu o foco: ele volta a quem falhou (ou ao título, se a tela mudou)
      focar(() => (modoAgora.current !== modo ? titulo.current : modo === "recuperar" ? campoRec.current : (tipo === "google" ? botGoogle : botPadrao).current));
    } finally {
      setAcao(null);
      if (robo) { setToken(""); setTsVez((n) => n + 1); }
    }
  };
  const entrarComGoogle = () => run(async () => {
    const r = await api<{ url: string }>("POST", "/auth/google/inicio", { intencao: "entrar", ...(voltaLimpa !== "#hoje" ? { volta: voltaLimpa } : {}), ...corpoAvisoGoogle(), ...ts() });
    if (typeof r?.url !== "string" || !r.url.startsWith("https://accounts.google.com/")) throw new Error("endereço inesperado");
    if (voltaLimpa !== "#hoje") guardarPasso("google", { volta: voltaLimpa });
    location.assign(r.url);
  }, "google");
  const faltaRobo = robo && !token;
  const verificacao = robo && siteKey && <Turnstile key={tsVez} siteKey={siteKey} onToken={setToken} onErro={() => setErro("Não deu para carregar a verificação contra robôs. Confira a internet e tente de novo.")} />;
  const sem = !SERVER ? "Na demonstração não há login: os dados ficam só neste navegador." : !temPasskey() ? "Este navegador não tem passkey. Use o Safari do iPhone ou um navegador atualizado." : "";
  const inicio = () => { setErro(""); setErroCampo(""); setModo("inicio"); setAbrirCadastro(false); if (route.screen === "convite") go("#entrar"); };

  if (route.screen === "pedido") return <Casca lado={false}><Tarde key="pedido" carregar={carregarPedido} /></Casca>;
  if (modo === "convite" && abrirCadastro && codigoConvite) return <Tarde key={codigoConvite} carregar={carregarCadastro} modo="convite" codigo={codigoConvite} siteKey={siteKey} google={!!st?.google} onSair={inicio} />;
  if (modo === "dono") return <Tarde carregar={carregarCadastro} modo="dono" siteKey={siteKey} onSair={inicio} />;

  const rodape = <p class="entrar-rodape small sub"><a class="link44 tx" href="#termos">Termos</a> · <a class="link44 tx" href="#privacidade">Privacidade</a> · <a class="link44 tx" href="#pedido">Consultar exclusão</a></p>;
  const marca = !largo && <Marca cls="en-marca" />;
  const errou = (tipo: "padrao" | "google") => erro && onde === tipo && <ErroEn id={`er-${tipo}`}>{erro}</ErroEn>;
  const ir = (m: Modo) => () => { setErro(""); setErroCampo(""); setModo(m); };
  const faceId = (label: string) => <>{acao === "padrao" ? <IcEn nome="carregando" cls="gira" /> : <IcEn nome="rosto" />}{acao === "padrao" ? "Aguardando o Face ID…" : label}</>;
  // #433 Entrar | Recuperar acesso: abas de texto com o traço embaixo da escolhida (D-05, opção 2); setas trocam de aba (padrão de tablist)
  const abas = (modo === "inicio" || modo === "recuperar") && <div class="en-abas" role="tablist" aria-label="Como entrar"
    onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const m = modo === "inicio" ? "recuperar" : "inicio"; ir(m)(); setTimeout(() => document.getElementById(`tab-${m}`)?.focus(), 0); } }}>
    {([["inicio", "Entrar"], ["recuperar", "Recuperar acesso"]] as [Modo, string][]).map(([m, t]) =>
      <button key={m} type="button" role="tab" id={`tab-${m}`} aria-selected={modo === m} aria-controls="painel-entrar" tabIndex={modo === m ? 0 : -1} onClick={ir(m)}>{t}</button>)}
  </div>;
  const enviarRecuperar = (e: Event) => {
    e.preventDefault();
    const msg = erroCodigoRecuperacao(codigo, C.RECOVERY_LEN, !!C.normalizeCode(codigo, C.RECOVERY_LEN));
    if (msg) { setErroCampo(msg); setTimeout(() => campoRec.current?.focus(), 0); return; }
    setErroCampo("");
    run(async () => { await api("POST", "/auth/recover", { codigo, ...ts() }); irPara(/^#(hoje|conta\/seguranca)$/.test(voltaLimpa) ? "#conta/seguranca" : `#conta/seguranca?volta=${encodeURIComponent(voltaLimpa)}`); });
  };
  const enviarConvite = (e: Event) => {
    e.preventDefault();
    const c = C.normalizeCode(digitado, C.INVITE_LEN);
    if (!c) { setErroCampo("Código no formato XXXX-XXXX-XXXX-XXXX."); setTimeout(() => campoConvite.current?.focus(), 0); return; }
    setCodigoConvite(c); setAbrirCadastro(true);
  };

  if (modo === "criada") return <Casca>
    {marca}
    <div class="en-intro"><h1 ref={titulo} tabIndex={-1} aria-describedby="en-aviso">Seu acesso já está criado</h1>
      <p class="sub" id="en-aviso">A página recarregou, e os códigos de recuperação só aparecem uma vez. Se não deu tempo de guardar, gere outros em Conta → Segurança.</p></div>
    <div class="en-pe"><Botao v="pri" grande cheio onClick={() => irPara("#hoje", "mesma")}>Abrir o app</Botao></div>
  </Casca>;
  // a `key` troca a tela: sem ela, ir da carência para a consulta (ou da revisão para a carência) mudava só a URL
  const tela = { revisao: carregarRevisao, carencia: carregarCarencia, aceite: carregarReaceite }[modo as string];
  if (tela) return <Casca lado={false}><Tarde key={modo} carregar={tela} volta={volta} /></Casca>;

  if (modo === "convite") return <Casca>
    <TopoEn voltar={inicio} rotulo="Convite" />
    <form class="cad-form" noValidate onSubmit={enviarConvite}>
      <div class="en-intro"><h1>Tenho um convite</h1>
        <p class="sub">Abra o link que você recebeu ou cole o código. O convite vale uma vez, por 7 dias, para o e-mail de quem foi convidado.</p></div>
      {errou("google")}
      {guardado?.passo === "convite" && <Dica estado="info" texto id="en-aviso">A página recarregou. Por segurança, o convite não fica guardado: abra o link ou cole o código de novo.{guardado.cad ? " O que você já preencheu volta em seguida." : ""}</Dica>}
      <div class={`en-campo${erroCampo ? " inv" : ""}`}>
        <label class="f" for="en-conv">Código do convite</label>
        <input id="en-conv" ref={campoConvite} class="input mono" value={digitado} onInput={(e) => setDigitado(e.currentTarget.value)} autocomplete="off" autocapitalize="characters" spellcheck={false} required maxLength={24} placeholder="XXXX-XXXX-XXXX-XXXX" enterkeyhint="go"
          aria-invalid={erroCampo ? true : undefined} aria-describedby={erroCampo ? "en-conv-er" : guardado?.passo === "convite" ? "en-aviso" : undefined} />
        {erroCampo && <ErroEn id="en-conv-er">{erroCampo}</ErroEn>}
      </div>
      <div class="en-pe"><Botao v="pri" grande cheio type="submit" disabled={!digitado.trim()}>Continuar</Botao></div>
    </form>
  </Casca>;

  if (modo === "faceid") return <Casca>
    {marca}
    <div class="en-intro"><h1>Confirme que é você</h1>
      <p class="sub">O app ficou mais de 7 dias fechado. Você continua conectado: só falta o Face ID.</p></div>
    {sem && <Dica estado="info" texto>{sem}</Dica>}
    <div class="en-pe">
      <Botao v="pri" grande cheio refEl={botPadrao} aria-describedby={erro ? "er-padrao" : undefined} disabled={busy || !!sem} onClick={() => run(async () => {
        const antes = contaDoAparelho();
        let r;
        try { r = await faceIdDeNovo(); } catch (e) { if (e instanceof HttpError && e.status === 401 && (e.data as { code?: string } | null)?.code === "entrar") { setModo("inicio"); throw erroHumano(new Error("Sua sessão terminou: entre de novo.")); } throw e; }
        entrou(r, antes, "mesma"); // #739 Face ID de novo não abre sessão nova
      })}>{faceId("Continuar com Face ID")}</Botao>
      {errou("padrao")}
      {/* #741 conta só com Google, ou Face ID que não passa: sem isto o único caminho era sair */}
      <Botao v="texto" cheio disabled={busy} onClick={() => { replace(href("entrar", [], { volta: q.volta })); ir("inicio")(); focar(() => titulo.current); }}>Entrar de outro jeito</Botao>
      <Botao v="texto" cheio onClick={() => run(sair)}>Sair desta conta</Botao>
    </div>
  </Casca>;

  return <Casca>
    {marca}
    <div class="en-intro"><h1 ref={titulo} tabIndex={-1} aria-describedby={caiu && !erro && modo === "inicio" ? "en-aviso" : undefined}>{bemVindo ? "Bem-vindo de volta" : "Que bom te ver de novo"}</h1></div>
    {abas}

    {modo === "inicio" && <div class="cad-form" role="tabpanel" id="painel-entrar" aria-labelledby="tab-inicio">
      {caiu && !erro && <Dica estado="info" texto id="en-aviso">Sua sessão terminou por segurança: ficou muito tempo sem uso, chegou ao prazo máximo ou foi encerrada em outro aparelho. Entre de novo para voltar aonde estava.</Dica>}
      <p class="sub">{bemVindo ? "Toque para entrar." : "Use o mesmo jeito com que criou a conta."}</p>
      <Dicas itens={[["rosto", "O Face ID fica no aparelho: o Myko nunca vê o seu rosto."], ["chave", "Perdeu o aparelho? Use um código em “Recuperar acesso”."]]} />
      {sem && <Dica estado="info" texto>{sem}</Dica>}
      <div class="en-pe">
        {verificacao}
        <Botao v="pri" grande cheio refEl={botPadrao} disabled={busy || !!sem || faltaRobo} aria-describedby={erro && onde === "padrao" ? "er-padrao" : undefined}
          onClick={() => run(async () => { const antes = contaDoAparelho(); entrou(await entrarComPasskey(ts()), antes); })}>{faceId(bemVindo ? "Face ID / digital" : "Entrar com Face ID")}</Botao>
        {errou("padrao")}
        {st?.google && <AvisoGoogle id="av-google" />}
        {st?.google && <Botao grande cheio refEl={botGoogle} disabled={busy || faltaRobo} onClick={entrarComGoogle} aria-describedby={erro && onde === "google" ? "er-google" : "av-google"}>
          {acao === "google" ? <IcEn nome="carregando" cls="gira" /> : <span class="en-g" aria-hidden="true" />}{acao === "google" ? "Abrindo o Google…" : "Continuar com o Google"}</Botao>}
        {errou("google")}
        {!bemVindo && <p class="small sub en-centro" role="note">O piloto é só por convite.</p>}
        <div class="entrar-mais">
          <Botao v="texto" onClick={ir("convite")}>Tenho um convite</Botao>
          {st?.bootstrap && <Botao v="texto" onClick={ir("dono")}>Primeiro acesso (dono do app)</Botao>}
          {rodape}
        </div>
      </div>
    </div>}

    {modo === "recuperar" && <form class="cad-form" role="tabpanel" id="painel-entrar" aria-labelledby="tab-recuperar" noValidate onSubmit={enviarRecuperar}>
      <p class="sub">Perdeu o aparelho? Use um dos códigos que você guardou no cadastro. Cada código entra uma vez. Depois, em Conta → Segurança, crie uma passkey nova neste aparelho.</p>
      {guardado?.passo === "recuperar" && <Dica estado="info" texto id="en-aviso">A página recarregou. Por segurança, o código não fica guardado: digite de novo.</Dica>}
      <div class={`en-campo${erroCampo || (erro && onde === "padrao") ? " inv" : ""}`}>
        <label class="f" for="en-rec">Código de recuperação</label>
        <input id="en-rec" ref={campoRec} class="input mono" value={codigo} onInput={(e) => setCodigo(e.currentTarget.value)} autocomplete="one-time-code" autocapitalize="characters" spellcheck={false} required maxLength={16} placeholder="XXXX-XXXX-XX" enterkeyhint="go"
          aria-invalid={erroCampo || (erro && onde === "padrao") ? true : undefined} aria-describedby={erroCampo ? "en-rec-er" : erro && onde === "padrao" ? "er-padrao" : guardado?.passo === "recuperar" ? "en-aviso" : undefined} />
        {erroCampo ? <ErroEn id="en-rec-er">{erroCampo}</ErroEn> : errou("padrao")}
      </div>
      <div class="en-pe">
        {verificacao}
        <Botao v="pri" grande cheio type="submit" disabled={busy || !SERVER || faltaRobo}>{busy ? "Entrando…" : "Entrar com o código"}</Botao>
        {rodape}
      </div>
    </form>}
  </Casca>;
}
