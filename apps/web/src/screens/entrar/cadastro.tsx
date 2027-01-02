// #173 "Crie sua conta no Ciclo", enxuto: do link do convite a "conta criada", sem CPF e sem dado de saúde.
// Convite (/#convite/<código>): [convite: o que é, até quando vale] → [conta: e-mail do convite, nome, sobrenome] → #376 aceite em passos
// curtos, cada um com Voltar e caixas nunca marcadas (termos e privacidade · seus dados de saúde · transferência internacional · aviso de
// saúde e 18+ · medição opcional; aceite-passos.tsx) → [entrar: Turnstile e "Como você quer entrar?" Face ID ou Google] → [códigos de
// recuperação] → [#398 Personalize o seu tema, passo 2 de 3, fácil de pular] → cartão "2º jeito de entrar" → Primeiros passos (passo 3 de 3).
// As telas da conta formam o "Passo 1 de 3".
// Sexo e nascimento saíram daqui: os Primeiros passos pedem se faltarem. Reset de acesso: boas-vindas → Face ID → códigos.
// Primeiro acesso do dono: o CÓDIGO de configuração e o e-mail vêm SEMPRE antes de tudo (conferidos no servidor antes de avançar).
// Aberto dentro de Instagram/Facebook/TikTok…: só o aviso "abra no Safari/Chrome" (aviso-app.tsx). O botão fica logo abaixo dos campos
// (no fluxo da página): o teclado do iPhone não cobre.
// #433 (D-05, só o visual): o convite com a marca, a frase e um .pri de 56 px no terço de baixo; cada passo com Voltar, "Passo N de 3 · …"
// e ×; Continuar nunca fica apagado: com algo faltando, o erro aparece em linha embaixo do campo ou da caixa e a tela rola até o primeiro.
import { reterCache } from "../../lib/store/dono.ts"; // #739 o que está no aparelho pode ser da conta anterior
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, SERVER, api } from "../../lib/api/index.ts";
import { AvisoApp } from "./aviso-app.tsx";
import { CodigosPasso } from "./codigos.tsx";
import { SegundoJeito } from "./segundo-jeito.tsx";
import { Instalar } from "./instalar.tsx";
import { Tema } from "./tema.tsx";
import { appInstalado } from "./instalar-evento.ts";
import { Turnstile } from "./turnstile.tsx";
import { chaveDoConvite } from "@ciclo/core/entrar-retomar";
import { guardarPasso, limparPasso, passoGuardado } from "./passo.ts";
import { conviteRecusado, conviteSemSaida, erroCadastro, erroConferir, quandoVence, restante, seloPiloto } from "./convite.ts";
import { criarPasskey, temPasskey } from "./webauthn.ts";
import { CATALOGO, corpoDoCadastro, faltaNoPasso, passoPronto, passosVigentes } from "@ciclo/core/consentimento";
import type { Catalogo, Escolhas, ItemConsent, PassoAceite } from "@ciclo/core/consentimento";
import { useAceiteGoogle } from "./aceite-google.tsx"; // #642
import { ConteudoPasso, palavraPasso, tituloPasso } from "./aceite-passos.tsx";
import { FaltaControlador, useControladorDoAceite } from "../legal/controlador-do-aceite.tsx";
import { Casca, Dicas, ErroEn, FecharEn, FRASE, O_QUE_FAZ, TopoEn, useLargo } from "./casca.tsx";
import { IcEn } from "./en-icones.tsx";
import { Marca } from "../../lib/marca/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import "./entrar.css";
import { Botao } from "../../lib/ui/botao.tsx";

interface Preview { reset: boolean; admin?: boolean; nome: string | null; emailMascarado: string | null; por: string; expiresAt: number; fimTestes?: string | null }
type Etapa = "convite" | "boas" | "setup" | "conta" | PassoAceite | "entrar" | "faceid" | "codigos" | "tema" | "segundo" | "instalar";
/** #433 a palavra de cada etapa da conta no topo ("Passo 1 de 3 · Conta"). */
const PALAVRA: Partial<Record<Etapa, string>> = { setup: "Código", conta: "Conta", entrar: "Acesso", boas: "Acesso novo", faceid: "Acesso novo" };
function irPara(h: string) { limparPasso(); location.hash = h; reterCache(); location.reload(); }

const soCampos = ({ email, nome, sobrenome }: { email: string; nome: string; sobrenome: string }) => ({ email, nome, sobrenome });

/** `catalogo` só os testes trocam (o "depois de publicar"): em produção é o do core, o mesmo do servidor. */
export function Cadastro({ modo, codigo, siteKey, google = false, onSair, catalogo = CATALOGO }: { modo: "convite" | "dono"; codigo?: string; siteKey: string | null; google?: boolean; onSair: () => void; catalogo?: Catalogo }) {
  // #376 só os passos com item EM VIGOR (o servidor descarta o resto): hoje termos e privacidade + 18+; a saúde ganha tela própria ao ligar
  const passos = passosVigentes(catalogo), PASSOS: Etapa[] = passos.map((p) => p.passo);
  const defPasso = (e: Etapa) => passos.find((p) => p.passo === e);
  // #204 o Ciclo instalado (aberto pelo ícone) nunca é navegador de app: no iPhone o UA dele também vem sem `Safari/`
  const noApp = modo === "convite" ? C.navegadorDeApp(typeof navigator === "undefined" ? "" : navigator.userAgent, appInstalado(), typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints) : ({ app: false } as const);
  const [prev, setPrev] = useState<Preview | null>(null);
  const [erro, setErro] = useState("");
  const [fatal, setFatal] = useState("");
  const [busy, setBusy] = useState(false);
  const [etapa, setEtapa] = useState<Etapa>(modo === "dono" ? "setup" : "convite");
  // #741 recarregou no meio: o rascunho só volta para o mesmo convite (ou para o primeiro acesso do dono), sem código e sem as caixas
  const chave = useMemo(() => (modo === "dono" ? "dono" : chaveDoConvite(codigo ?? "")), [modo, codigo]);
  const [guardado] = useState(() => {
    const g = passoGuardado(), cad = g?.passo === modo && g.cad?.chave === chave ? g.cad : undefined;
    if (g?.cad && !cad) guardarPasso(modo); // de outro convite: sai do aparelho já, antes de o servidor responder
    return cad;
  });
  const [f, setF] = useState(() => ({ setup: "", email: "", nome: "", sobrenome: "", ...(modo === "dono" && guardado ? soCampos(guardado) : {}) }));
  const [esc, setEsc] = useState<Escolhas>({}); // #376 cada caixa do aceite: nada marcado ao abrir
  const [codigos, setCodigos] = useState<string[]>([]);
  const [contaNova, setContaNova] = useState<string | undefined>(); // #398 a conta que acabou de ser criada: dona da preferência do passo 2
  const [token, setToken] = useState(""), [tsVez, setTsVez] = useState(0);
  const [pedeRoboSetup, setPedeRoboSetup] = useState(false); // o servidor pediu a verificação no passo do código (depois de 3 falhas)
  const [agora, setAgora] = useState(Date.now());
  const titulo = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null), botFace = useRef<HTMLElement>(null);
  const [sair, setSair] = useState(false); // #376 o × pede confirmação: o que foi preenchido se perde
  const [tentou, setTentou] = useState(false); // #433 tocou em Continuar com algo faltando: o erro aparece em linha, embaixo do que falta
  const largo = useLargo();

  const [semPrevia, setSemPrevia] = useState(""), [vez, setVez] = useState(0); // #741 a prévia não veio (limite, servidor ou rede): dá para tentar de novo
  /** O convite não segue nesta tela. O rascunho só sai do aparelho se a recusa é definitiva. */
  const encerrar = (e: unknown, t = erroCadastro(e)) => { if (conviteRecusado(e)) limparPasso(); setFatal(t); };
  useEffect(() => {
    if (modo !== "convite" || !codigo || noApp.app) return;
    setSemPrevia("");
    api<Preview>("POST", "/auth/convite", { convite: codigo }).then((p) => {
      const g = p.reset ? null : guardado;
      setPrev(p); setEtapa(p.reset ? "boas" : g?.etapa === "conta" ? "conta" : g?.etapa === "aceite" ? PASSOS[0] ?? "entrar" : "convite");
      setF((x) => ({ ...x, nome: p.reset ? "" : p.nome ?? "", ...(g ? soCampos(g) : {}) }));
    })
      .catch((e) => (e instanceof HttpError && e.status < 500 && e.status !== 429 ? encerrar(e, e.message) : setSemPrevia(erroCadastro(e))));
  }, [codigo, vez]);
  useEffect(() => { titulo.current?.focus({ preventScroll: true } as FocusOptions); setErro(""); setSair(false); setTentou(false); }, [etapa]);
  // #741 a cada mudança, o passo e os campos não secretos ficam guardados nesta aba (recuperar o acesso não tem campo: só o passo)
  useEffect(() => {
    if (codigos.length || (modo === "convite" && !prev)) return;
    if (prev?.reset) return guardarPasso(modo);
    guardarPasso(modo, { cad: { chave, etapa: etapa === "convite" || etapa === "setup" ? "inicio" : etapa === "conta" ? "conta" : "aceite", email: f.email, nome: f.nome, sobrenome: f.sobrenome } });
  }, [etapa, f.email, f.nome, f.sobrenome, prev]);
  // a contagem do convite anda sozinha (a cada 30 s basta: ela mostra dias, horas e minutos)
  useEffect(() => {
    if (modo !== "convite" || noApp.app) return;
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const reset = !!prev?.reset;
  const etapas: Etapa[] = modo === "dono" ? ["setup", "conta", ...PASSOS, "entrar", "codigos"] : reset ? ["boas", "faceid", "codigos"] : ["convite", "conta", ...PASSOS, "entrar", "codigos"];
  const i = Math.max(0, etapa === "tema" || etapa === "segundo" || etapa === "instalar" ? etapas.length - 1 : etapas.indexOf(etapa)), pct = reset ? Math.round(((i + 1) / etapas.length) * 100) : 33; // #398 criar conta = passo 1 de 3; a recuperação tem os passos dela
  const proxima = () => setEtapa(etapas[Math.min(etapas.length - 1, i + 1)]);
  const anterior = () => (i === 0 ? onSair() : setEtapa(etapas[i - 1]));
  const set = (k: "setup" | "email" | "nome" | "sobrenome") => (e: Event) => setF((x) => ({ ...x, [k]: (e.currentTarget as HTMLInputElement).value }));
  const marcar = (item: ItemConsent, v: boolean) => setEsc((x) => ({ ...x, [item]: v }));

  const robo = (modo === "convite" && !!siteKey) || (pedeRoboSetup && !!siteKey);
  const tokenBody = robo && token ? { turnstile: token } : {};
  const vencido = !!prev && prev.expiresAt - agora <= 0;
  const nomeOk = !!C.nomeValido(f.nome) && !!C.sobrenomeValido(f.sobrenome);
  const dadosOk = !!C.emailValido(f.email) && nomeOk;
  /** #433 os campos que faltam na etapa, na ordem da tela: [id do campo, o que fazer]. O erro aparece em linha depois de tocar em Continuar. */
  const invalidos: [string, string][] = etapa === "setup" ? [
    ...(f.setup.trim().length < 16 ? [["cad-setup", "O código tem pelo menos 16 caracteres."] as [string, string]] : []),
    ...(!C.emailValido(f.email) ? [["cad-email", "Digite o seu e-mail de dono."] as [string, string]] : []),
  ] : etapa === "conta" ? [
    ...(modo !== "dono" && !C.emailValido(f.email) ? [["cad-email", "Digite o e-mail que recebeu o convite."] as [string, string]] : []),
    ...(!C.nomeValido(f.nome) ? [["cad-nome", "Digite o seu nome."] as [string, string]] : []),
    ...(!C.sobrenomeValido(f.sobrenome) ? [["cad-sobre", "Digite o seu sobrenome."] as [string, string]] : []),
  ] : [];
  const aceiteOk = passos.every((p) => passoPronto(p, esc));
  const contaPronta = dadosOk && aceiteOk && (!robo || !!token);
  // #633 passo de texto publicado: sem quem responde pelos dados não há Continuar
  const daRota = useControladorDoAceite(defPasso(etapa)?.itens.map((x) => catalogo[x].doc) ?? []);
  // #644 primeiro acesso em banco novo: quem responde pelos dados é o próprio dono, que acabou de digitar o nome; da rota basta o contato
  const quem = modo === "dono" && nomeOk && daRota.controlador?.email ? { ...daRota, ok: true, controlador: { nome: `${C.nomeValido(f.nome)} ${C.sobrenomeValido(f.sobrenome)}`, email: daRota.controlador.email } } : daRota;
  const passoOk = (e: Etapa) => { const d = defPasso(e); return !!d && passoPronto(d, esc); };
  const pode: Record<Etapa, boolean> = {
    convite: !!prev && !vencido, boas: !!prev, setup: f.setup.trim().length >= 16 && !!C.emailValido(f.email), conta: dadosOk,
    termos: passoOk("termos"), saude: passoOk("saude"), transferencia: passoOk("transferencia"), aviso: passoOk("aviso"), medicao: passoOk("medicao"),
    entrar: contaPronta, faceid: true, codigos: true, tema: true, segundo: true, instalar: true,
  };
  const sem = !SERVER ? "Na demonstração não há conta: os dados ficam só neste navegador." : !temPasskey() ? "Este navegador não tem passkey. Use o Safari do iPhone ou um navegador atualizado." : "";
  const novoToken = () => { if (robo) { setToken(""); setTsVez((n) => n + 1); } };

  // Passo 1 do dono: o servidor confere o código e o e-mail ANTES de avançar (POST /auth/setup/conferir)
  const conferir = async () => {
    setErro(""); setBusy(true);
    try {
      const r = await api<{ ok: boolean }>("POST", "/auth/setup/conferir", { setup: f.setup, email: f.email, ...tokenBody });
      if (r.ok) proxima(); else setErro("Código ou e-mail não conferem. Confira os dois e tente de novo.");
    } catch (e) {
      const r = erroConferir(e);
      if (r.robo) setPedeRoboSetup(true);
      setErro(r.texto);
    } finally { setBusy(false); novoToken(); }
  };

  const criar = async () => {
    setErro(""); setBusy(true);
    const base = { nome: f.nome, sobrenome: f.sobrenome, ...corpoDoCadastro(esc, catalogo) }; // #376 cada item marcado, com a versão exibida
    const body = modo === "dono" ? { setup: f.setup, email: f.email, ...base, ...tokenBody }
      : reset ? { convite: codigo, ...tokenBody } : { convite: codigo, email: f.email, ...base, ...tokenBody };
    try {
      const r = await criarPasskey(body);
      setContaNova(r.conta);
      if (r.codigos?.length) { guardarPasso("criada"); setCodigos(r.codigos); setEtapa("codigos"); } else irPara("#hoje");
    } catch (e) {
      const code = (e instanceof HttpError ? (e.data as { code?: string } | null)?.code : null) ?? "";
      if (conviteSemSaida(e)) { encerrar(e); return; }
      setErro(erroCadastro(e));
      if (code === "setup_errado") setEtapa("setup"); // o código ou o e-mail estavam errados: volta para eles
      else if (code === "cadastro") setEtapa("conta"); // nome ou sobrenome recusados pelo servidor: volta para eles
      else setTimeout(() => botFace.current?.focus(), 0); // #741 o botão ficou travado durante o Face ID e perdeu o foco
    } finally { setBusy(false); novoToken(); }
  };

  // #170 criar com Google: o cadastro vai no corpo (nunca na URL); o servidor confere o convite e devolve o endereço do Google
  const comGoogle = modo === "convite" && google && !reset && SERVER;
  const aceiteGoogle = useAceiteGoogle(catalogo.transferencia_google);
  const criarComGoogle = async () => {
    if (!aceiteGoogle.pronto()) return;
    setErro(""); setBusy(true);
    try {
      const base = corpoDoCadastro(esc, catalogo), g = aceiteGoogle.corpo();
      const r = await api<{ url: string }>("POST", "/auth/google/inicio", { intencao: "criar", convite: codigo, email: f.email, nome: f.nome, sobrenome: f.sobrenome,
        ...base, ...(g.itens ? { itens: { ...base.itens, ...g.itens }, versoes: { ...base.versoes, ...g.versoes } } : {}), ...tokenBody });
      if (!r.url.startsWith("https://accounts.google.com/")) throw new Error("endereço inesperado");
      location.assign(r.url);
    } catch (e) {
      if (conviteSemSaida(e)) { encerrar(e); return; }
      setErro(erroCadastro(e)); setBusy(false); novoToken();
    }
  };


  if (noApp.app) return <Casca><AvisoApp info={noApp} link={`${location.origin}/${codigo ? `#convite/${codigo}` : ""}`} /></Casca>;
  if (fatal) return <Casca><div class="en-intro"><h1>Este convite não abre</h1><ErroEn>{fatal}</ErroEn>
    <p class="sub">Sem convite válido? Peça um novo a quem administra o app.</p></div>
    <div class="en-pe"><Botao grande cheio onClick={onSair}><IcEn nome="voltar" />Voltar ao início</Botao></div></Casca>;
  if (semPrevia) return <Casca><div class="en-intro"><h1>Não deu para abrir o convite agora</h1><ErroEn>{semPrevia}</ErroEn>
    <p class="sub">{guardado ? "Isto não gasta o convite, e o que você preencheu está guardado." : "Isto não gasta o convite."}</p></div>
    <div class="en-pe"><Botao v="pri" grande cheio onClick={() => setVez((n) => n + 1)}>Tentar de novo</Botao><Botao v="texto" cheio onClick={onSair}>Voltar ao início</Botao></div></Casca>;
  if (modo === "convite" && !prev) return <Casca><div class="en-intro" aria-busy="true"><p class="sub">Abrindo o convite…</p></div></Casca>;

  const aviso = erro && <ErroEn id="cad-erro">{erro}</ErroEn>;
  const verificacao = robo && siteKey && <Turnstile key={tsVez} siteKey={siteKey} invisivel onToken={setToken} onErro={() => setErro("Não deu para carregar a verificação contra robôs. Confira a internet e tente de novo.")} />;
  /** #376/#433 Continuar com algo faltando: rola e põe o foco no primeiro campo ou caixa (ou escolha) que falta. Roda depois de o erro aparecer. */
  const focarFalta = () => setTimeout(() => {
    const d = defPasso(etapa), item = d && faltaNoPasso(d, esc)[0];
    const raiz = formRef.current as (HTMLFormElement & { querySelector?: HTMLFormElement["querySelector"] }) | null;
    const sel = item ? (item === "medicao_detalhada" ? ".cad-seg button" : `input[data-item="${item}"]`) : invalidos[0] ? `#${invalidos[0][0]}` : null;
    const el = sel ? raiz?.querySelector?.<HTMLElement>(sel) : null;
    el?.scrollIntoView?.({ block: "center" }); el?.focus?.();
  }, 0);
  const cta = (label = "Continuar") => <Botao v="pri" grande cheio type="submit" disabled={busy}>{label}</Botao>;
  /** O formulário de cada etapa: Continuar nunca fica apagado (P9); com algo faltando, mostra o erro em linha e leva até ele. */
  const form = (onOk: () => void, conteudo: ComponentChildren) =>
    <form ref={formRef} class="cad-form" noValidate onSubmit={(e) => { e.preventDefault(); if (busy) return; if (pode[etapa]) onOk(); else if (invalidos.length || defPasso(etapa)) { setTentou(true); focarFalta(); } }}>{conteudo}</form>;
  /** Um campo de 16 px com o rótulo em cima e o erro em linha embaixo. */
  const campo = (id: string, rotulo: string, input: (p: { id: string; class: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ComponentChildren, dica?: ComponentChildren) => {
    const msg = tentou ? invalidos.find(([i]) => i === id)?.[1] : undefined;
    return <div class={`en-campo${msg ? " inv" : ""}`}>
      <label class="f" for={id}>{rotulo}</label>
      {input({ id, class: "input", "aria-invalid": msg ? true : undefined, "aria-describedby": msg ? `${id}-er` : dica ? `${id}-d` : undefined })}
      {dica && !msg && <p id={`${id}-d`} class="small sub">{dica}</p>}
      {msg && <ErroEn id={`${id}-er`}>{msg}</ErroEn>}
    </div>;
  };

  // #398 passo 2 de 3: tela própria (cabeçalho, prévia e rodapé de vidro), logo depois dos códigos; Pular e Continuar seguem para o 2º jeito
  // #376 o × de sair do cadastro só antes de a conta existir (dos códigos em diante não há o que perder)
  if (etapa === "tema") return <Tema conta={contaNova} onFim={() => setEtapa("segundo")} onVoltar={() => setEtapa("codigos")} />;
  if (etapa === "segundo") return <Casca etapa={2}><SegundoJeito google={google && SERVER} onFim={() => (appInstalado() ? irPara("#hoje") : setEtapa("instalar"))} /></Casca>;
  if (etapa === "instalar") return <Casca etapa={2}><Instalar contexto="cadastro" onFim={() => irPara("#hoje")} /></Casca>;
  // #376 nos códigos a conta já existe: o × leva ao app (não apaga nada), só depois de a pessoa marcar que guardou os códigos
  if (etapa === "codigos") return <Casca etapa={1}><CodigosPasso codigos={codigos} rotulo={reset ? "Acesso recuperado" : "Conta criada"} okLabel={reset ? "Abrir o app" : "Continuar"}
    onOk={() => (reset ? irPara("#hoje") : setEtapa("tema"))} onFechar={() => irPara("#hoje")} /></Casca>;

  // O convite (link aberto, conta nova): marca, a frase, o que o app faz, a validade e um .pri de 56 px no terço de baixo
  if (etapa === "convite" && prev) {
    const comGoogleTxt = google && SERVER ? "entra com Face ID, digital ou Google" : "entra com Face ID ou digital";
    const falta = <span class={vencido ? "entrar-erro" : undefined}>{vencido ? "O convite venceu. Peça um novo a quem te convidou." : `Faltam ${restante(prev.expiresAt, agora)}`}</span>;
    return <Casca>{form(proxima, <>
      {!largo && <Marca cls="en-marca-g" />}
      <div class="en-intro en-conv">
        <p class="kicker">{prev.admin ? "Convite para a administração" : "Convite para o piloto"}</p>
        <h1 ref={titulo} tabIndex={-1}>{largo ? "Você recebeu um convite" : FRASE}</h1>
        <p class="sub"><b>{prev.por}</b>{` convidou você${prev.nome ? `, ${prev.nome}` : ""}. ${largo ? "" : `O convite vale até ${quandoVence(prev.expiresAt)}.`}`}</p>
      </div>
      {largo ? <Cartao tag="section" cls="linhas en-conv-c" role="timer" aria-label="Validade do convite">
        <Linha icone={<IcEn nome="calendario" />} titulo={`Vale até ${quandoVence(prev.expiresAt)}`} sub={<>{falta} · um convite, uma conta</>} />
        <Linha icone={<IcEn nome="relogio" />} titulo="Cerca de 2 minutos" sub="conta, tema e perfil de treino" />
        <Linha icone={<IcEn nome="cadeado" />} titulo="Sem senha" sub={comGoogleTxt} />
      </Cartao> : <>
        <p class="small sub num en-falta" role="timer" aria-label="Validade do convite">{falta}</p>
        <Dicas itens={O_QUE_FAZ} />
      </>}
      <p class="small sub">{seloPiloto(prev.fimTestes)}.</p>
      <p class="small"><a class="link44 tx" href="#seguranca" target="_blank" rel="noopener">Por que é seguro</a></p>
      <div class="en-pe">
        {vencido && <ErroEn>O convite venceu. Peça um novo a quem te convidou.</ErroEn>}
        <Botao v="pri" grande cheio type="submit" disabled={busy || vencido}>Aceitar o convite</Botao>
        <Botao v="texto" cheio cls="en-centro" onClick={onSair}>Já tenho conta · Entrar</Botao>
      </div>
    </>)}</Casca>;
  }

  // O resto da conta (passo 1 de 3): topo com Voltar, a contagem e a barra, e o ×
  const passo1: Etapa[] = etapas.filter((e) => e !== "convite" && e !== "codigos" && e !== "boas" && e !== "faceid");
  const k = passo1.indexOf(etapa), dp = defPasso(etapa);
  const rotulo = reset ? `Passo ${i + 1} de ${etapas.length} · ${PALAVRA[etapa] ?? "Acesso novo"}` : `Passo 1 de 3 · ${dp ? palavraPasso(dp) : PALAVRA[etapa] ?? "Conta"}`;
  const topo = <TopoEn voltar={anterior} voltarOff={busy} n={reset ? undefined : 1} frac={k < 0 ? 100 : ((k + 1) / passo1.length) * 100} rotulo={rotulo}
    rotuloBarra={reset ? "Progresso da recuperação" : "Cadastro: passo 1 de 3"}
    direita={<FecharEn rotulo="Sair do cadastro" onClick={() => setSair(true)} disabled={busy} />} />;
  const confirmaSair = sair && <Cartao cls="en-sair" role="alertdialog" aria-label="Sair do cadastro">
    <p>Sair agora? O que você preencheu e marcou se perde. O convite continua valendo.</p>
    <div class="en-sair-bt"><Botao v="perigo" onClick={onSair}>Sair e perder o progresso</Botao><Botao v="texto" onClick={() => setSair(false)}>Continuar o cadastro</Botao></div>
  </Cartao>;
  const faceId = (label: string) => <>{busy ? <IcEn nome="carregando" cls="gira" /> : <IcEn nome="rosto" />}{busy ? "Aguardando o Face ID…" : label}</>;

  return <Casca etapa={1}>
    {topo}
    {confirmaSair}

    {etapa === "boas" && prev && form(proxima, <>
      <div class="en-intro"><h1 ref={titulo} tabIndex={-1}>{`Oi${prev.nome ? `, ${prev.nome}` : ""}`}</h1>
        <p class="sub">{prev.por} liberou um acesso novo para a sua conta. Seus dados continuam lá: só falta criar o Face ID neste aparelho.</p></div>
      <p class="small sub">O convite vale uma vez, até {quandoVence(prev.expiresAt)}.</p>
      <div class="en-pe">{cta("Começar")}</div>
    </>)}

    {etapa === "setup" && form(conferir, <>
      <div class="en-intro"><h1 ref={titulo} tabIndex={-1}>Código de configuração</h1>
        <p class="sub">Primeiro o código (OWNER_SETUP_CODE) e o seu e-mail de dono (OWNER_EMAIL). Sem os dois, a conta de dono não é criada.</p></div>
      {campo("cad-setup", "Código de configuração", (p) => <input {...p} class="input mono" type="password" value={f.setup} onInput={set("setup")} autocomplete="off" required minLength={16} maxLength={200} enterkeyhint="next" />, "O código tem pelo menos 16 caracteres.")}
      {campo("cad-email", "Seu e-mail", (p) => <input {...p} type="email" value={f.email} onInput={set("email")} autocomplete="email" required maxLength={254} enterkeyhint="next" />)}
      <div class="en-pe">{verificacao}{cta(busy ? "Conferindo…" : "Continuar")}{aviso}</div>
    </>)}

    {etapa === "conta" && form(proxima, <>
      <div class="en-intro"><h1 ref={titulo} tabIndex={-1}>Crie sua conta</h1></div>
      {modo === "dono" ? <div class="cad-email"><span class="small sub">E-mail do dono (não muda)</span><span class="mono">{f.email}</span></div>
        : campo("cad-email", "Seu e-mail", (p) => <input {...p} type="email" value={f.email} onInput={set("email")} autocomplete="email" required maxLength={254} enterkeyhint="next" />,
          `Digite o e-mail usado no convite${prev?.emailMascarado ? ` (${prev.emailMascarado})` : ""}.`)}
      {campo("cad-nome", "Nome", (p) => <input {...p} value={f.nome} onInput={set("nome")} autocomplete="given-name" required maxLength={40} enterkeyhint="next" />)}
      {campo("cad-sobre", "Sobrenome", (p) => <input {...p} value={f.sobrenome} onInput={set("sobrenome")} autocomplete="family-name" required maxLength={60} enterkeyhint="next" />)}
      <div class="en-pe">{cta()}{aviso}</div>
    </>)}

    {dp && form(quem.ok ? proxima : () => {}, <>
      <div class="en-intro"><h1 ref={titulo} tabIndex={-1}>{tituloPasso(dp)}</h1></div>
      <ConteudoPasso p={dp} esc={esc} marcar={marcar} cat={catalogo} controlador={modo === "dono" && quem.controlador?.nome ? quem.controlador : undefined} faltando={tentou ? faltaNoPasso(dp, esc) : []} pe={quem.ok ? cta() : <FaltaControlador a={quem} />} />
    </>)}

    {etapa === "entrar" && form(criar, <>
      <div class="en-intro"><h1 ref={titulo} tabIndex={-1}>Como você quer entrar?</h1>
        <p class="sub">Falta só criar o seu jeito de entrar. Depois você guarda os códigos de recuperação.</p></div>
      <Dicas itens={[["rosto", "O Face ID fica no aparelho: o Myko nunca vê o seu rosto."], ["chave", "Sem senha: a chave fica no seu aparelho."]]} />
      {sem && <Dica estado="info" texto>{sem}</Dica>}
      <div class="en-pe">
        {verificacao}
        <Botao v="pri" grande cheio type="submit" refEl={botFace} aria-describedby={erro ? "cad-erro" : undefined} disabled={busy || !!sem || !contaPronta}>{faceId("Criar conta com Face ID")}</Botao>
        {aviso}
        {comGoogle && aceiteGoogle.no}
        {comGoogle && <Botao grande cheio disabled={busy || !contaPronta} onClick={criarComGoogle} aria-describedby="av-google"><span class="en-g" aria-hidden="true" />Continuar com o Google</Botao>}
        {!contaPronta ? <Dica estado="falta" role="status" cls="en-centro">{!dadosOk || !aceiteOk ? "Volte e complete os passos anteriores." : "Esperando a verificação contra robôs…"}</Dica>
          : <p class="small sub en-centro">O aparelho pede o Face ID ou a digital.</p>}
      </div>
    </>)}

    {etapa === "faceid" && <div class="cad-form">
      <div class="en-intro"><h1 ref={titulo} tabIndex={-1}>Face ID</h1>
        <p class="sub">Sem senha: a passkey fica no iCloud Keychain (ou no Gerenciador de senhas do Google) e vale no Mac e no iPad da sua conta.</p></div>
      {sem && <Dica estado="info" texto>{sem}</Dica>}
      <div class="en-pe">
        {verificacao}
        <Botao v="pri" grande cheio refEl={botFace} aria-describedby={erro ? "cad-erro" : undefined} disabled={busy || !!sem || (robo && !token)} onClick={criar}>{faceId("Criar Face ID neste aparelho")}</Botao>
        {aviso}
      </div>
    </div>}
  </Casca>;
}
