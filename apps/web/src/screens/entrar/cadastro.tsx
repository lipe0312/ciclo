// #173 "Crie sua conta no Ciclo", enxuto: do link do convite a "conta criada" em 3 telas, sem CPF e sem dado de saúde.
// Convite (/#convite/<código>): [1 convite: o que é, até quando vale] → [2 conta: e-mail do convite, nome, sobrenome, 18+, aceite, Turnstile,
// "Como você quer entrar?" Face ID ou Google] → [3 códigos de recuperação] → [#398 Personalize o seu tema, passo 2 de 3, fácil de pular]
// → cartão "2º jeito de entrar" → Primeiros passos (passo 3 de 3). As 3 telas da conta formam o "Passo 1 de 3".
// Sexo e nascimento saíram daqui: os Primeiros passos pedem se faltarem. Reset de acesso: boas-vindas → Face ID → códigos.
// Primeiro acesso do dono: o CÓDIGO de configuração e o e-mail vêm SEMPRE antes de tudo (conferidos no servidor antes de avançar).
// Aberto dentro de Instagram/Facebook/TikTok…: só o aviso "abra no Safari/Chrome" (aviso-app.tsx). O botão fica logo abaixo dos campos
// (no fluxo da página): o teclado do iPhone não cobre.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { AvisoApp } from "./aviso-app.tsx";
import { Codigos } from "./codigos.tsx";
import { SegundoJeito } from "./segundo-jeito.tsx";
import { Instalar } from "./instalar.tsx";
import { Tema } from "./tema.tsx";
import { appInstalado } from "./instalar-evento.ts";
import { Turnstile } from "./turnstile.tsx";
import { conviteSemSaida, erroCadastro, erroConferir, quandoVence, restante, seloPiloto } from "./convite.ts";
import { criarPasskey, temPasskey } from "./webauthn.ts";
import { Privacidade, Termos } from "../legal/index.tsx";
import "./entrar.css";

interface Preview { reset: boolean; admin?: boolean; nome: string | null; emailMascarado: string | null; por: string; expiresAt: number; fimTestes?: string | null }
type Etapa = "convite" | "boas" | "setup" | "conta" | "faceid" | "codigos" | "tema" | "segundo" | "instalar";
function irPara(h: string) { location.hash = h; location.reload(); }

export function Cadastro({ modo, codigo, siteKey, google = false, onSair }: { modo: "convite" | "dono"; codigo?: string; siteKey: string | null; google?: boolean; onSair: () => void }) {
  // #204 o Ciclo instalado (aberto pelo ícone) nunca é navegador de app: no iPhone o UA dele também vem sem `Safari/`
  const noApp = modo === "convite" ? C.navegadorDeApp(typeof navigator === "undefined" ? "" : navigator.userAgent, appInstalado(), typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints) : ({ app: false } as const);
  const [prev, setPrev] = useState<Preview | null>(null);
  const [erro, setErro] = useState("");
  const [fatal, setFatal] = useState("");
  const [busy, setBusy] = useState(false);
  const [etapa, setEtapa] = useState<Etapa>(modo === "dono" ? "setup" : "convite");
  const [f, setF] = useState({ setup: "", email: "", nome: "", sobrenome: "", maior18: false, aceite: false });
  const [codigos, setCodigos] = useState<string[]>([]);
  const [contaNova, setContaNova] = useState<string | undefined>(); // #398 a conta que acabou de ser criada: dona da preferência do passo 2
  const [token, setToken] = useState(""), [tsVez, setTsVez] = useState(0);
  const [pedeRoboSetup, setPedeRoboSetup] = useState(false); // o servidor pediu a verificação no passo do código (depois de 3 falhas)
  const [agora, setAgora] = useState(Date.now());
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (modo !== "convite" || !codigo || noApp.app) return;
    api<Preview>("POST", "/auth/convite", { convite: codigo }).then((p) => { setPrev(p); setEtapa(p.reset ? "boas" : "convite"); setF((x) => ({ ...x, nome: p.reset ? "" : p.nome ?? "" })); })
      .catch((e) => setFatal(e instanceof HttpError && e.status < 500 && e.status !== 429 ? e.message : e instanceof HttpError ? erroCadastro(e) : "Sem conexão. Abra o link de novo quando tiver internet."));
  }, [codigo]);
  useEffect(() => { titulo.current?.focus(); setErro(""); }, [etapa]);
  // a contagem do convite anda sozinha (a cada 30 s basta: ela mostra dias, horas e minutos)
  useEffect(() => {
    if (modo !== "convite" || noApp.app) return;
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const reset = !!prev?.reset;
  const etapas: Etapa[] = modo === "dono" ? ["setup", "conta", "codigos"] : reset ? ["boas", "faceid", "codigos"] : ["convite", "conta", "codigos"];
  const i = Math.max(0, etapa === "tema" || etapa === "segundo" || etapa === "instalar" ? etapas.length - 1 : etapas.indexOf(etapa)), pct = reset ? Math.round(((i + 1) / etapas.length) * 100) : 33; // #398 criar conta = passo 1 de 3; a recuperação tem os passos dela
  const proxima = () => setEtapa(etapas[Math.min(etapas.length - 1, i + 1)]);
  const anterior = () => (i === 0 ? onSair() : setEtapa(etapas[i - 1]));
  const set = (k: "setup" | "email" | "nome" | "sobrenome") => (e: Event) => setF((x) => ({ ...x, [k]: (e.currentTarget as HTMLInputElement).value }));
  const marcar = (k: "maior18" | "aceite") => (e: Event) => setF((x) => ({ ...x, [k]: (e.currentTarget as HTMLInputElement).checked }));

  const robo = (modo === "convite" && !!siteKey) || (pedeRoboSetup && !!siteKey);
  const tokenBody = robo && token ? { turnstile: token } : {};
  const vencido = !!prev && prev.expiresAt - agora <= 0;
  const nomeOk = !!C.nomeValido(f.nome) && !!C.sobrenomeValido(f.sobrenome);
  const falta = [!C.emailValido(f.email) && "o e-mail", !nomeOk && "nome e sobrenome", !f.maior18 && "a caixa de 18 anos", !f.aceite && "o aceite dos termos"].filter(Boolean) as string[];
  const contaPronta = falta.length === 0 && (!robo || !!token);
  const pode: Record<Etapa, boolean> = {
    convite: !!prev && !vencido, boas: !!prev, setup: f.setup.trim().length >= 16 && !!C.emailValido(f.email), conta: contaPronta, faceid: true, codigos: true, tema: true, segundo: true, instalar: true,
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
    const base = { nome: f.nome, sobrenome: f.sobrenome, maior18: true, aceite: { ...C.CONSENT_VERSAO } };
    const body = modo === "dono" ? { setup: f.setup, email: f.email, ...base, ...tokenBody }
      : reset ? { convite: codigo, ...tokenBody } : { convite: codigo, email: f.email, ...base, ...tokenBody };
    try {
      const r = await criarPasskey(body);
      setContaNova(r.conta);
      if (r.codigos?.length) { setCodigos(r.codigos); setEtapa("codigos"); } else irPara("#hoje");
    } catch (e) {
      const code = (e instanceof HttpError ? (e.data as { code?: string } | null)?.code : null) ?? "";
      if (conviteSemSaida(e)) { setFatal(erroCadastro(e)); return; }
      setErro(erroCadastro(e));
      if (code === "setup_errado") setEtapa("setup"); // o código ou o e-mail estavam errados: volta para eles
    } finally { setBusy(false); novoToken(); }
  };

  // #170 criar com Google: o cadastro vai no corpo (nunca na URL); o servidor confere o convite e devolve o endereço do Google
  const comGoogle = modo === "convite" && google && !reset && SERVER;
  const criarComGoogle = async () => {
    setErro(""); setBusy(true);
    try {
      const r = await api<{ url: string }>("POST", "/auth/google/inicio", { intencao: "criar", convite: codigo, email: f.email, nome: f.nome, sobrenome: f.sobrenome, maior18: true,
        aceite: { ...C.CONSENT_VERSAO }, ...tokenBody });
      if (!r.url.startsWith("https://accounts.google.com/")) throw new Error("endereço inesperado");
      location.assign(r.url);
    } catch (e) {
      if (conviteSemSaida(e)) { setFatal(erroCadastro(e)); return; }
      setErro(erroCadastro(e)); setBusy(false); novoToken();
    }
  };

  if (noApp.app) return <AvisoApp info={noApp} link={`${location.origin}/${codigo ? `#convite/${codigo}` : ""}`} />;
  if (fatal) return <div class="entrar"><div class="note entrar-erro" role="alert"><Icon id="warn" />{fatal}</div>
    <p class="sub">Sem convite válido? Peça um novo a quem administra o app.</p>
    <button type="button" class="btn" onClick={onSair}><Icon id="back" />Voltar ao início</button></div>;
  if (modo === "convite" && !prev) return <div class="entrar" aria-busy="true"><p class="sub">Abrindo o convite…</p></div>;

  const aviso = erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>;
  const verificacao = robo && siteKey && <Turnstile key={tsVez} siteKey={siteKey} invisivel onToken={setToken} onErro={() => setErro("Não deu para carregar a verificação contra robôs. Confira a internet e tente de novo.")} />;
  const cta = (label = "Continuar") => <button type="submit" class="btn pri lg full" disabled={busy || !pode[etapa]}>{label}<Icon id="arrow" /></button>;
  const form = (onOk: () => void, conteudo: ComponentChildren) =>
    <form class="cad-form" onSubmit={(e) => { e.preventDefault(); if (pode[etapa] && !busy) onOk(); }} noValidate>{conteudo}</form>;

  // #398 passo 2 de 3: tela própria (cabeçalho, prévia e rodapé de vidro), logo depois dos códigos; Pular e Continuar seguem para o 2º jeito
  if (etapa === "tema") return <Tema conta={contaNova} onFim={() => setEtapa("segundo")} />;

  return <div class="entrar cad">
    <div class="cad-top">
      <button type="button" class="btn ghost" onClick={anterior} disabled={busy || etapa === "codigos" || etapa === "segundo" || etapa === "instalar"}><Icon id="back" />Voltar</button>
      <span class="small sub num" aria-hidden="true">{reset ? `${i + 1} de ${etapas.length}` : "Passo 1 de 3"}</span>
    </div>
    <div class="pp-bar" role="progressbar" aria-label={reset ? "Progresso da recuperação" : "Cadastro: passo 1 de 3"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={`width:${pct}%`} /></div>
    <p class="kicker cad-kicker">{modo === "dono" ? "Primeiro acesso" : reset ? "Recupere o acesso" : prev?.admin ? "Conta de administração" : "Crie sua conta no Ciclo"}</p>

    {etapa === "convite" && prev && form(proxima, <>
      <h1 ref={titulo} tabIndex={-1}>Você foi convidado para o piloto do Ciclo</h1>
      <p class="sub"><b>{prev.por}</b> te convidou{prev.nome ? `, ${prev.nome}` : ""}. {seloPiloto(prev.fimTestes)}.</p>
      <div class="cad-validade" role="timer" aria-label="Validade do convite">
        <p>Este convite vale até <b>{quandoVence(prev.expiresAt)}</b></p>
        <p class={`small num ${vencido ? "entrar-erro" : "sub"}`}>{vencido ? "O convite venceu. Peça um novo a quem te convidou." : `Faltam ${restante(prev.expiresAt, agora)}`}</p>
      </div>
      <ul class="cad-frases">
        <li>O Ciclo monta a sua semana de treino e ajusta quando a sua rotina muda.</li>
        <li>Você registra treino, comida e dores, e acompanha a sua evolução.</li>
        <li>Seus dados de saúde servem só para o seu treino: sem venda e sem anúncio.</li>
      </ul>
      <p class="small"><a class="link44" href="#seguranca" target="_blank" rel="noopener">Por que é seguro</a></p>
      {cta("Criar minha conta")}
    </>)}

    {etapa === "boas" && prev && form(proxima, <>
      <h1 ref={titulo} tabIndex={-1}>{`Oi${prev.nome ? `, ${prev.nome}` : ""}`}</h1>
      <p class="sub">{prev.por} liberou um acesso novo para a sua conta. Seus dados continuam lá: só falta criar o Face ID neste aparelho.</p>
      <p class="tiny sub">O convite vale uma vez, até {quandoVence(prev.expiresAt)}.</p>
      {cta("Começar")}
    </>)}

    {etapa === "setup" && form(conferir, <>
      <h1 ref={titulo} tabIndex={-1}>Código de configuração</h1>
      <p class="sub">Primeiro o código (OWNER_SETUP_CODE) e o seu e-mail de dono (OWNER_EMAIL). Sem os dois, a conta de dono não é criada.</p>
      <label class="f" for="cad-setup">Código de configuração</label>
      <input id="cad-setup" class="input mono" type="password" value={f.setup} onInput={set("setup")} autocomplete="off" required minLength={16} maxLength={200} enterkeyhint="next" aria-describedby="cad-setup-d" />
      <p id="cad-setup-d" class="tiny sub">O código tem pelo menos 16 caracteres.</p>
      <label class="f" for="cad-email">Seu e-mail</label>
      <input id="cad-email" class="input" type="email" value={f.email} onInput={set("email")} autocomplete="email" required maxLength={254} enterkeyhint="next" />
      {verificacao}
      {aviso}
      {cta(busy ? "Conferindo…" : "Continuar")}
    </>)}

    {etapa === "conta" && form(criar, <>
      <h1 ref={titulo} tabIndex={-1}>Crie sua conta</h1>
      {modo === "dono" ? <div class="cad-email"><span class="tiny sub">E-mail do dono (não muda)</span><span class="mono">{f.email}</span></div> : <>
        <label class="f" for="cad-email">Seu e-mail</label>
        <input id="cad-email" class="input" type="email" value={f.email} onInput={set("email")} autocomplete="email" required maxLength={254} enterkeyhint="next" aria-describedby="cad-email-d" />
        <p id="cad-email-d" class="tiny sub">Digite o e-mail usado no convite{prev?.emailMascarado ? ` (${prev.emailMascarado})` : ""}.</p>
      </>}
      <label class="f" for="cad-nome">Nome</label>
      <input id="cad-nome" class="input" value={f.nome} onInput={set("nome")} autocomplete="given-name" required maxLength={40} enterkeyhint="next" />
      <label class="f" for="cad-sobre">Sobrenome</label>
      <input id="cad-sobre" class="input" value={f.sobrenome} onInput={set("sobrenome")} autocomplete="family-name" required maxLength={60} enterkeyhint="next" />
      <label class="cad-check">
        <input type="checkbox" checked={f.maior18} onChange={marcar("maior18")} />
        <span>Tenho 18 anos ou mais</span>
      </label>
      <details class="cad-doc"><summary>Ler os termos de uso</summary><Termos /></details>
      <details class="cad-doc"><summary>Ler a privacidade</summary><Privacidade /></details>
      <label class="cad-check">
        <input type="checkbox" checked={f.aceite} onChange={marcar("aceite")} />
        <span>Li e aceito os <a class="link44" href="#termos" target="_blank" rel="noopener">termos</a> e a <a class="link44" href="#privacidade" target="_blank" rel="noopener">privacidade</a>, e consinto com o uso dos meus dados de saúde para montar o meu treino.</span>
      </label>
      {verificacao}
      <h2 class="cad-como">Como você quer entrar?</h2>
      {sem && <div class="note"><Icon id="info" />{sem}</div>}
      {aviso}
      <button type="submit" class="btn pri lg full" disabled={busy || !!sem || !contaPronta}><Icon id="key" />{busy ? "Aguardando o Face ID…" : "Face ID / digital"}</button>
      <p class="tiny sub cad-ou">Sugerido: sem senha, a chave fica no seu aparelho.</p>
      {comGoogle && <button type="button" class="btn lg full" disabled={busy || !contaPronta} onClick={criarComGoogle}>Continuar com Google</button>}
      {!contaPronta && <p class="tiny sub cad-ou" role="status">{falta.length ? `Falta: ${falta.join(", ")}.` : "Esperando a verificação contra robôs…"}</p>}
    </>)}

    {etapa === "faceid" && <div class="cad-form">
      <h1 ref={titulo} tabIndex={-1}>Face ID</h1>
      <p class="sub">Sem senha: a passkey fica no iCloud Keychain (ou no Gerenciador de senhas do Google) e vale no Mac e no iPad da sua conta.</p>
      {sem && <div class="note"><Icon id="info" />{sem}</div>}
      {verificacao}
      {aviso}
      <button type="button" class="btn pri lg full" disabled={busy || !!sem || (robo && !token)} onClick={criar}><Icon id="key" />{busy ? "Aguardando o Face ID…" : "Criar Face ID neste aparelho"}</button>
    </div>}

    {etapa === "codigos" && <Codigos codigos={codigos} okLabel={reset ? "Já guardei, abrir o app" : "Já guardei, continuar"} onOk={() => (reset ? irPara("#hoje") : setEtapa("tema"))} />}
    {etapa === "segundo" && <SegundoJeito google={google && SERVER} onFim={() => (appInstalado() ? irPara("#hoje") : setEtapa("instalar"))} />}
    {etapa === "instalar" && <Instalar contexto="cadastro" onFim={() => irPara("#hoje")} />}
  </div>;
}
