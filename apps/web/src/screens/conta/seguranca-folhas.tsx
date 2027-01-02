// #558 (D-06) Segurança: o detalhe de cada Linha do grupo "Entrar" abre numa folha. A folha re-renderiza junto com o app, não com a
// tela, então cada uma guarda o próprio estado e relê os aparelhos ao mudar. O fluxo não muda: apagar passkey é BotaoPerigo
// (segurar ou 2 toques) + Face ID e nunca deixa a conta sem passkey; adicionar pede o Face ID recente; o Google conecta e desconecta
// como antes (desconectar em 2 toques + Face ID, travado sem passkey). #642 o aviso (e o aceite, quando valer) fica junto do Conectar.
import { useEffect, useState } from "preact/hooks";
import { HttpError, api } from "../../lib/api/index.ts";
import { SheetHead, closeSheet } from "../../lib/folha/index.tsx";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { comFaceId, criarPasskey, erroPasskey, faceIdDeNovo, temPasskey } from "../entrar/webauthn.ts";
import { PasskeyAntes, faltaPasskey, useAceiteGoogle } from "../entrar/aceite-google.tsx";
import { dia } from "./comum.tsx";
import { BotaoPerigo } from "./dois-toques.tsx";
import { Grupo } from "./grupo.tsx";

export interface Passkey { id: string; createdAt: number; lastUsedAt: number | null; sincronizada: boolean }
export interface Google { disponivel: boolean; conectado: boolean; email: string | null; desde: number | null; ultimoUso: number | null }

/** Adicionar a passkey deste aparelho (#62 Face ID recente; #288 a administração que entrou por código confirma com ela). */
export async function adicionarPasskey(soPasskey: boolean) {
  await comFaceId(() => criarPasskey({}));
  if (soPasskey) await faceIdDeNovo();
  toast("Passkey criada neste aparelho");
}

/** O botão fica ocupado (travado) até a ação E a releitura terminarem: nada é liberado com uma contagem velha. */
function useAcao(onMudou: () => Promise<void>) {
  const [busy, setBusy] = useState("");
  const [erro, setErro] = useState("");
  const act = async (id: string, f: () => Promise<void>) => {
    setErro(""); setBusy(id);
    try { await f(); await onMudou().catch(() => {}); } catch (e) { setErro(erroPasskey(e)); } finally { setBusy(""); }
  };
  return { busy, erro, act };
}

/** O que a tela de trás sabe agora (a folha lê na hora de desenhar, nunca o valor de quando abriu). */
export interface EstadoSeguranca { soPasskey: boolean; minimo?: number; google?: Google; passkeys: number }

/** Face ID e passkeys: a lista (cada uma com o Apagar embaixo, fora da linha) e Adicionar. `onMudou` relê a tela de trás. */
export function FolhaPasskeys({ estado, onMudou }: { estado: () => EstadoSeguranca; onMudou: () => Promise<void> }) {
  const [lista, setLista] = useState<Passkey[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const ler = async () => {
    try { setLista((await api<{ passkeys: Passkey[] }>("GET", "/api/account/devices")).passkeys); setFalhou(false); } catch (e) {
      if (e instanceof HttpError && (e.data as { code?: string } | null)?.code === "admin_passkey") { setLista([]); setFalhou(false); return; } // #288 só recadastra
      setLista(null); setFalhou(true); // outro erro: não finge lista vazia
    }
  };
  const { busy, erro, act } = useAcao(async () => { await onMudou(); await ler(); });
  useEffect(() => { void ler(); }, []);
  const { soPasskey, minimo } = estado();
  const n = lista?.length ?? 0;
  return <div class="aj seg-folha">
    <SheetHead kicker="Segurança" title="Face ID e passkeys" />
    <p class="small sub">Com o iCloud Keychain, a passkey do iPhone já vale no Mac e no iPad. Adicione outra se usar um aparelho fora dele.</p>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {minimo != null && n < minimo && <div class="note" role="note"><Icon id="info" /><span>A administração convida só com {minimo} passkeys: adicione a do aparelho reserva. Perder um aparelho não tranca a conta.</span></div>}
    {falhou ? <p class="small sub" role="status">Lista indisponível agora.</p> : lista === null ? <p class="small sub" aria-busy="true">Carregando…</p> : lista.map((p, i) => <section key={p.id} class="seg-pk" aria-label={`Passkey ${i + 1}`}>
      <Grupo rotulo={`Passkey ${i + 1}`}>
        <Linha icone="key" titulo={`Passkey ${i + 1}`} sub={`Criada em ${dia(p.createdAt)} · último uso ${dia(p.lastUsedAt)}`}
          valor={p.sincronizada ? <Dica as="span" estado="feito">sincronizada</Dica> : undefined} />
      </Grupo>
      <BotaoPerigo cls="full" nome={`Apagar passkey ${i + 1}`} rotulo={busy === "p" + p.id ? "Aguardando o Face ID…" : `Apagar passkey ${i + 1}`} armado="Toque de novo: o aparelho não entra mais"
        aviso="O aparelho desta passkey não entra mais. Toque de novo em 3 s." disabled={!!busy || n < 2} onConfirmar={() =>
          act("p" + p.id, async () => { await comFaceId(() => api("DELETE", `/api/account/passkeys/${encodeURIComponent(p.id)}`)); toast("Passkey apagada"); })} />
    </section>)}
    {!falhou && n === 1 && <p class="small sub">Mantenha ao menos uma: para apagar esta, adicione outra antes.</p>}
    <Botao v="pri" cheio disabled={!!busy || falhou || lista === null || !temPasskey()} onClick={() => act("nova", () => adicionarPasskey(soPasskey))}>
      <Icon id="plus" />{busy === "nova" ? "Aguardando o Face ID…" : "Adicionar passkey neste aparelho"}</Botao>
  </div>;
}

/** Google (#170): conectar abre o Google; desconectar em 2 toques + Face ID, travado quando é o único jeito de entrar. */
export function FolhaGoogle({ estado, onMudou }: { estado: () => EstadoSeguranca; onMudou: () => Promise<void> }) {
  const { busy, erro, act } = useAcao(onMudou);
  const aceite = useAceiteGoogle();
  const [perdida, setPerdida] = useState(false); // #642 tem passkey na conta, mas não neste aparelho
  const { google, passkeys } = estado();
  if (!google) return <div class="aj seg-folha"><SheetHead kicker="Segurança" title="Entrar com o Google" /><p class="small sub" role="status">Indisponível agora.</p></div>;
  return <div class="aj seg-folha">
    <SheetHead kicker="Segurança" title="Entrar com o Google" />
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {google.conectado ? <>
      <p class="small sub">Conectado com <b class="conta-quebra">{google.email}</b> desde {dia(google.desde)}. Você também entra com ele, em qualquer aparelho.</p>
      {(passkeys === 0 || perdida) && <PasskeyAntes motivo={passkeys === 0 ? "unico" : "perdida"} onFeito={async () => { toast("Passkey criada neste aparelho"); setPerdida(false); await onMudou(); }} />}
      <BotaoPerigo cls="full" aviso="Você continua entrando com a passkey. Toque de novo em 3 s." rotulo={busy === "g" ? "Aguardando o Face ID…" : "Desconectar Google"} armado="Toque de novo: você segue com a passkey" disabled={!!busy || passkeys === 0} onConfirmar={() =>
        act("g", async () => { await comFaceId(() => api("DELETE", "/api/account/google")).catch((e) => { setPerdida(faltaPasskey(e) === "perdida"); throw e; }); toast("Google desconectado"); closeSheet(); })} />
    </> : <>
      <p class="small sub">Entre também com a sua conta Google, em aparelhos sem Face ID (Android, PC).</p>
      {aceite.no}
      <Botao v="pri" cheio disabled={!!busy} aria-describedby="av-google" onClick={() => aceite.pronto() && act("g", async () => {
        const r = await comFaceId(() => api<{ url: string }>("POST", "/auth/google/inicio", { intencao: "vincular", ...aceite.corpo() }));
        if (!r.url.startsWith("https://accounts.google.com/")) throw new Error("endereço inesperado");
        location.assign(r.url);
      })}>{busy === "g" ? "Abrindo o Google…" : "Conectar Google"}</Botao>
    </>}
  </div>;
}
