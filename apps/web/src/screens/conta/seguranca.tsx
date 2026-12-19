// #54/#62 Conta → Segurança: aviso de login em aparelho novo ("Fui eu" / "Não fui eu"), aparelhos com último acesso
// (encerrar cada um), passkeys, Google (#170: conectar e desconectar), códigos de recuperação e "Sair de todos". "Fui eu", adicionar/apagar passkey, ver códigos e sair de todos pedem Face ID.
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core/google";
import { HttpError, api } from "../../lib/api/index.ts";
import { replace } from "../../lib/roteador/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Codigos } from "../entrar/codigos.tsx";
import { comFaceId, criarPasskey, erroPasskey, faceIdDeNovo, temPasskey } from "../entrar/webauthn.ts";
import { dia, limparNavegador } from "./comum.tsx";
import { TrocaEmail } from "./troca-email.tsx";
import type { InfoAdmin } from "./troca-email.tsx";
import { BotaoPerigo } from "./dois-toques.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Menu } from "../../lib/ui/menu.tsx";
import { Grupo } from "./grupo.tsx";

interface Sessao { id: string; aparelho: string; createdAt: number; lastSeenAt: number | null; via: string; atual: boolean; aviso: boolean }
interface Passkey { id: string; createdAt: number; lastUsedAt: number | null; sincronizada: boolean }
interface Google { disponivel: boolean; conectado: boolean; email: string | null; desde: number | null; ultimoUso: number | null }
interface Devices { sessions: Sessao[]; passkeys: Passkey[]; codigosRestantes: number; google?: Google; admin?: InfoAdmin /* #288 só a administração */ }
const VIA: Record<string, string> = { recuperacao: " (código)", google: " (Google)" };

const paraLogin = () => { limparNavegador(); location.hash = "#entrar"; location.reload(); };

export function Seguranca() {
  const [dev, setDev] = useState<Devices | null>(null);
  const [codigos, setCodigos] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState("");
  const [Outro, setOutro] = useState<ComponentType | null>(null); // #83: texto de ajuda em chunk à parte (orçamento de JS inicial)
  useEffect(() => { import("./outro-aparelho.tsx").then((m) => setOutro(() => m.OutroAparelho)).catch(() => {}); }, []);
  // #288 administração que entrou com código de recuperação: só recadastra a passkey; o Face ID por ela libera o resto
  const [soPasskey, setSoPasskey] = useState(false);
  const load = async () => {
    try { setDev(await api<Devices>("GET", "/api/account/devices")); setSoPasskey(false); } catch (e) {
      if (e instanceof HttpError && (e.data as { code?: string } | null)?.code === "admin_passkey") { setSoPasskey(true); return; }
      throw e;
    }
  };
  useEffect(() => { load().catch(() => setErro("Não deu para carregar os aparelhos.")); }, []);
  // #170 volta do Google (?google=<código>): só códigos conhecidos viram texto; a URL fica limpa
  useEffect(() => {
    const c = C.codigoGoogle(new URLSearchParams(location.hash.split("?")[1] ?? "").get("google"));
    if (!c) return;
    if (c === "conectado") toast(C.GOOGLE_ERRO_MSG.conectado); else setErro(C.GOOGLE_ERRO_MSG[c]);
    replace("#conta/seguranca");
  }, []);
  const act = async (id: string, f: () => Promise<void>) => {
    setErro(""); setBusy(id);
    try { await f(); } catch (e) { setErro(erroPasskey(e)); } finally { setBusy(""); }
  };
  const sairDeTodos = () => act("todos", async () => { await comFaceId(() => api("POST", "/api/account/logout-all", {})); paraLogin(); });
  const avisos = dev?.sessions.filter((s) => s.aviso) ?? [];

  // #558 (D-06) grupos Aparelhos, Entrar e Se perder o aparelho (Linhas num Cartao de vidro); cada ação pede o mesmo de antes
  return <div class="aj">
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {codigos.length > 0 && <Codigos codigos={codigos} onOk={() => setCodigos([])} />}
    {soPasskey && <div class="note" role="alert"><Icon id="info" /><span>Você entrou com um código de recuperação. A administração entra só com passkey: crie a passkey deste aparelho abaixo e confirme com o Face ID. Por 24 h depois disso, trocar o e-mail, apagar passkey e gerar códigos ficam travados.</span></div>}

    {avisos.map((s) => <Cartao tag="section" cls="conta-sec conta-aviso" key={s.id} role="alert" aria-labelledby={`av-${s.id}`}>
      <h2 id={`av-${s.id}`}><Icon id="warn" />Login em aparelho novo</h2>
      <p class="small">{s.aparelho} entrou em {dia(s.createdAt)}{s.via === "recuperacao" ? " com um código de recuperação" : ""}.</p>
      <div class="conta-duas">
        <Botao disabled={!!busy} onClick={() => act("ok" + s.id, async () => { await comFaceId(() => api("POST", `/api/account/sessions/${encodeURIComponent(s.id)}/ok`, {})); await load(); })}>Fui eu</Botao>
        <BotaoPerigo rotulo="Não fui eu" aviso="Encerra todas as sessões, inclusive esta; você entra de novo com o Face ID. Toque de novo em 3 s." armado="Toque de novo: encerra tudo" disabled={!!busy} onConfirmar={sairDeTodos} />
      </div>
    </Cartao>)}

    {/* #558 (D-06) Aparelhos: uma Linha por sessão; as ações do aparelho num Menu ⋯ (Encerrar / Sair deste aparelho, como antes) */}
    <Grupo titulo="Aparelhos" nota="Cada aparelho fica conectado enquanto você usa o app: 30 dias sem abrir encerram a sessão, e a cada 180 dias o Face ID é pedido de novo.">
      {!dev && <Linha icone="clock" titulo={erro ? "Lista indisponível agora." : "Carregando…"} />}
      {dev?.sessions.map((s) => <Linha key={s.id} icone="clock" titulo={s.aparelho} sub={<>{s.atual ? "este aparelho · " : ""}entrou em {dia(s.createdAt)}{VIA[s.via] ?? ""} · último acesso {dia(s.lastSeenAt)}</>}
        valor={<Menu rotulo={`Opções de ${s.aparelho}`} itens={[{ id: "encerrar", rotulo: s.atual ? "Sair deste aparelho" : "Encerrar", onEscolher: () => void act("s" + s.id, async () => {
          try { await api("DELETE", `/api/account/sessions/${encodeURIComponent(s.id)}`); } catch (e) {
            // #237 o Face ID de lá gira o id da sessão: 404 = lista velha; recarrega em vez de só mostrar o erro
            if (!(e instanceof HttpError && e.status === 404)) throw e;
            toast("A lista de aparelhos mudou. Confira e tente de novo."); await load(); return;
          }
          if (s.atual) paraLogin(); else { toast("Aparelho desconectado"); await load(); }
        }) }]}
          gatilho={(g) => <BotaoIcone {...g} rotulo={`Opções de ${s.aparelho}`} icone="ellip" disabled={!!busy} />} />} />)}
    </Grupo>
    <BotaoPerigo cls="full" rotulo={busy === "todos" ? "Aguardando o Face ID…" : dev && !dev.sessions.length ? "Sem sessões para encerrar" : "Sair de todos"} armado="Toque de novo: sai de todos, inclusive deste"
      aviso="Quem estiver com uma sessão sua perde o acesso na hora. Você entra de novo com o Face ID." disabled={!!busy || !dev?.sessions.length} onConfirmar={sairDeTodos} />

    <Grupo titulo="Entrar com Face ID e passkeys" nota={<>Com o iCloud Keychain, a passkey do iPhone já vale no Mac e no iPad. Adicione outra se usar um aparelho fora dele.{dev?.passkeys.length === 1 && " Mantenha ao menos uma: para apagar esta, adicione outra antes."}</>}>
      {!dev?.passkeys.length && <Linha icone="key" titulo="Nenhuma passkey ainda" />}
      {dev?.passkeys.map((p, i) => <Linha key={p.id} icone="key" titulo={<>Passkey {i + 1}{p.sincronizada && <Dica as="span" estado="feito" cls="dica-ml">sincronizada</Dica>}</>}
        sub={`Criada em ${dia(p.createdAt)} · último uso ${dia(p.lastUsedAt)}`}
        valor={<BotaoPerigo cls="sm" nome={`Apagar passkey ${i + 1}`} rotulo="Apagar" armado="Toque de novo: o aparelho não entra mais" aviso="O aparelho desta passkey não entra mais. Toque de novo em 3 s." disabled={!!busy || (dev?.passkeys.length ?? 0) < 2} onConfirmar={() =>
          act("p" + p.id, async () => { await comFaceId(() => api("DELETE", `/api/account/passkeys/${encodeURIComponent(p.id)}`)); toast("Passkey apagada"); await load(); })} />} />)}
    </Grupo>
    {dev?.admin && dev.passkeys.length < dev.admin.passkeysMin && <div class="note" role="note"><Icon id="info" /><span>A administração convida só com {dev.admin.passkeysMin} passkeys: adicione a do aparelho reserva. Perder um aparelho não tranca a conta.</span></div>}
    <Botao v="pri" cheio disabled={!!busy || !temPasskey()} onClick={() => act("nova", async () => {
      await comFaceId(() => criarPasskey({})); // #62: pede Face ID recente
      if (soPasskey) await faceIdDeNovo(); // #288 a passkey nova confirma a administração nesta sessão
      toast("Passkey criada neste aparelho"); await load();
    })}><Icon id="plus" />{busy === "nova" ? "Aguardando o Face ID…" : "Adicionar passkey neste aparelho"}</Botao>

    {dev?.google?.disponivel && <Cartao tag="section" cls="conta-sec" aria-labelledby="ct-gg">
      <h2 id="ct-gg">Google</h2>
      {dev.google.conectado ? <>
        <p class="small sub">Conectado com <b class="conta-quebra">{dev.google.email}</b> desde {dia(dev.google.desde)}. Você também entra com ele, em qualquer aparelho.</p>
        {dev.passkeys.length === 0 && <p class="small sub">É o seu único jeito de entrar: adicione uma passkey antes de desconectar.</p>}
        <BotaoPerigo cls="full" aviso="Você continua entrando com a passkey. Toque de novo em 3 s." rotulo={busy === "g" ? "Aguardando o Face ID…" : "Desconectar Google"} armado="Toque de novo: você segue com a passkey" disabled={!!busy || dev.passkeys.length === 0} onConfirmar={() =>
          act("g", async () => { await comFaceId(() => api("DELETE", "/api/account/google")); toast("Google desconectado"); await load(); })} />
      </> : <>
        <p class="small sub">Entre também com a sua conta Google, em aparelhos sem Face ID (Android, PC). O Google fica sabendo quando você entra no Ciclo.</p>
        <Botao cheio disabled={!!busy} onClick={() => act("g", async () => {
          const r = await comFaceId(() => api<{ url: string }>("POST", "/auth/google/inicio", { intencao: "vincular" }));
          if (!r.url.startsWith("https://accounts.google.com/")) throw new Error("endereço inesperado");
          location.assign(r.url);
        })}>{busy === "g" ? "Abrindo o Google…" : "Conectar Google"}</Botao>
      </>}
    </Cartao>}

    {dev?.admin && <TrocaEmail info={dev.admin} />}

    {Outro && <Outro />}

    <Grupo titulo="Se perder o aparelho" nota="Ver códigos novos pede o Face ID e invalida os antigos.">
      <Linha icone="key" titulo="Códigos de recuperação" valor={dev ? <span class="num">{dev.codigosRestantes} de 8</span> : undefined} />
    </Grupo>
    <BotaoPerigo cls="full" direto={!dev?.codigosRestantes} aviso="Gera 8 códigos novos e os antigos deixam de valer. Toque de novo em 3 s." rotulo={busy === "rc" ? "Aguardando o Face ID…" : "Ver códigos novos"} armado="Toque de novo: os antigos deixam de valer" disabled={!!busy} onConfirmar={() =>
      act("rc", async () => { setCodigos((await comFaceId(() => api<{ codigos: string[] }>("POST", "/api/account/recovery-codes", {}))).codigos); await load(); })} />
  </div>;
}
