// #30 Status honesto da fila (online agora / na fila · ~N min), checklist "Chat ligado" e a memória do Chat
// (o dono vê, edita e apaga). #507: Painel e Linha da #504, sem cartão nem botão próprios. No servidor: GET /api/claude; no demo, dados fictícios em memória.
import { useEffect, useState } from "preact/hooks";
import { C } from "../../lib/store/index.ts";
import { SERVER, api, send } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Painel } from "../../lib/ui/painel.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { BotaoPerigo } from "../conta/dois-toques.tsx"; // #517 apagar o fato: segurar ou 2 toques

export interface Fato { id: string; fato: string; fonte: string; criadoEm: number; expiraEm: number | null }
export interface ClaudeInfo { status: { modo: C.ModoClaude; texto: string; checklist: { connector: boolean; rotina: boolean; vigia: boolean } }; pendentes: number; memoria: Fato[]; limite: number; openai?: boolean; /** #81 última passada da rotina (ms) */ rotinaEm?: number | null }

const DEMO: ClaudeInfo = {
  status: C.statusClaude({ agora: Date.now(), rotinaEm: Date.now() - 150 * 60e3, connectorEm: Date.now() - 3600e3, pendentes: 1 }),
  pendentes: 1, limite: C.MEMORIA.max,
  memoria: [
    { id: "f1", fato: "prefere halteres quando a academia lota", fonte: "claude", criadoEm: Date.now() - 864e5, expiraEm: null },
    { id: "f2", fato: "joelho direito incomoda em agachamento profundo", fonte: "claude", criadoEm: Date.now() - 5 * 864e5, expiraEm: null },
  ],
};
let cache: ClaudeInfo | null = SERVER ? null : structuredClone(DEMO);
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());

export async function loadClaude() {
  if (!SERVER) return;
  try { cache = await api<ClaudeInfo>("GET", "/api/claude"); changed(); } catch { /* offline: mantém o que tinha */ }
}
export function useClaude(): ClaudeInfo | null {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); if (!cache) loadClaude(); return () => { subs.delete(f); }; }, []);
  return cache;
}

export function StatusFila({ info }: { info: ClaudeInfo | null }) {
  if (!info) return <span class="badge">carregando…</span>;
  const cls = info.status.modo === "online" ? "ok" : info.status.modo === "fila" ? "warn" : "";
  return <span class={`badge ${cls}`} role="status"><Icon id={info.status.modo === "online" ? "check" : "clock"} cls="ch-badge-ic" />{info.status.texto}</span>;
}

export function ClaudeLigado({ info }: { info: ClaudeInfo | null }) {
  const c = info?.status.checklist;
  // #507 cada item é uma Linha: ícone + "ok"/"não" escrito (a cor nunca é o único sinal)
  const linha = (on: boolean | undefined, nm: string, dica: string) =>
    <Linha alta icone={<Icon id={on ? "check" : "warn"} cls={`lin-ic ch-chk${on ? " on" : ""}`} />} titulo={`${nm}: ${on ? "ok" : "não"}`} sub={dica} />;
  // #66/#133: conexão pela URL + Face ID (guia em Perfil → Sua IA); a rotina na nuvem responde sem computador; o vigia é opcional.
  return <Painel titulo="Chat ligado" acoes={<Botao cheio href="#perfil/ia"><Icon id="key" />Sua IA: guia e conexões</Botao>}>
    {linha(c?.connector, "Conexão responde", "URL do Ciclo + Face ID: o guia está em Perfil → Sua IA (a chave manual é o plano B)")}
    {linha(c?.rotina, "Rotina rodou nas últimas 3 h", "rotina na nuvem: responde os pedidos com o celular e o computador desligados")}
    {linha(c?.vigia, "Vigia no computador (opcional)", "responde em segundos, só se você quiser deixar um computador ligado")}
    {info?.openai && <Dica estado="atencao" texto>IA de reserva ligada pelo dono do app: pedidos para gerar ou ajustar treino enviam dados de treino e saúde ao fornecedor dela ({C.NOME_PROVEDOR.openai}).</Dica>}
  </Painel>;
}

function FatoItem({ f, onSave, onDel }: { f: Fato; onSave: (t: string) => void; onDel: () => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  if (edit != null) return <div class="ch-fato-edita">
    <input class="input" value={edit} maxLength={C.MEMORIA.fatoMax} aria-label="Editar fato" onInput={(e) => setEdit(e.currentTarget.value)} />
    <div class="row ch-acoes"><Botao v="pri" onClick={() => { onSave(edit); setEdit(null); }}><Icon id="check" />Salvar</Botao>
      <Botao onClick={() => setEdit(null)}>Cancelar</Botao></div></div>;
  return <Linha alta titulo={<span class="ch-fato">{f.fato}</span>}
    sub={`${f.fonte === "claude" ? "anotado pelo Chat" : "anotado por você"}${f.expiraEm ? ` · vale até ${new Date(f.expiraEm).toLocaleDateString("pt-BR")}` : ""}`}
    valor={<span class="row ch-fato-acoes">
      <BotaoIcone icone="edit" rotulo={`Editar: ${f.fato}`} onClick={() => setEdit(f.fato)} />
      <BotaoPerigo cls="sm" nome={`Apagar: ${f.fato}`} rotulo={<Icon id="x" />} armado="Apagar?" aviso="Apaga o fato da memória do Chat. Toque de novo em 3 s."
        onConfirmar={onDel} /></span>} />;
}

export function MemoriaCard({ info }: { info: ClaudeInfo | null }) {
  const [novo, setNovo] = useState("");
  const fatos = info?.memoria ?? [];
  const valida = (t: string) => { const v = C.validarMemoria({ fato: t }, Date.now()); if (!v.ok) toast(v.erro); return v.ok ? v.value.fact : null; };
  const add = async () => {
    const fact = valida(novo); if (!fact || !info) return;
    if (fatos.length >= info.limite) return toast(`Memória cheia (${info.limite}). Apague algum fato.`);
    const r = SERVER ? await send<{ id: string }>("POST", "/api/claude/memoria", { fato: fact }).catch(() => null) : { id: String(Date.now()) };
    if (!r) return;
    info.memoria = [{ id: r.id, fato: fact, fonte: "app", criadoEm: Date.now(), expiraEm: null }, ...fatos]; setNovo(""); changed();
  };
  const save = async (f: Fato, t: string) => {
    const fact = valida(t); if (!fact) return;
    if (SERVER && !(await send("PUT", `/api/claude/memoria/${encodeURIComponent(f.id)}`, { fato: fact }).catch(() => null))) return;
    f.fato = fact; f.expiraEm = null; changed();
  };
  const del = async (f: Fato) => {
    if (SERVER && !(await send("DELETE", `/api/claude/memoria/${encodeURIComponent(f.id)}`).catch(() => null))) return;
    if (info) info.memoria = fatos.filter((x) => x.id !== f.id); changed(); toast("Fato apagado");
  };
  return <Painel titulo="Memória do Chat" resumo={<span class="badge num">{fatos.length}/{info?.limite ?? C.MEMORIA.max}</span>}>
    <p class="small sub ch-nota">O que o Chat aprendeu sobre você e usa para decidir. Corrija ou apague o que não vale mais.</p>
    {fatos.length ? <div class="ch-fatos">{fatos.map((f) => <FatoItem key={f.id} f={f} onSave={(t) => save(f, t)} onDel={() => del(f)} />)}</div>
      : <p class="small sub">Nada anotado ainda.</p>}
    <div class="row ch-novo-fato"><input class="input" value={novo} maxLength={C.MEMORIA.fatoMax} placeholder="ex.: prefiro treinar de manhã" aria-label="Novo fato para o Chat"
      onInput={(e) => setNovo(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
      <BotaoIcone icone="plus" rotulo="Adicionar fato" onClick={add} /></div>
  </Painel>;
}
