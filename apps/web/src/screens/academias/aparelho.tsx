// Página do aparelho (dentro de um lugar): imagem de referência, exercícios que usam, e a SUA mídia (vídeo de 10–15 s / fotos da
// regulagem: pino, banco, pegada) com nota. É aqui que a mídia mora; no treino ela aparece como "Sua academia · regulagem".
import { useState } from "preact/hooks";
import { C } from "../../lib/store/index.ts";
import type { Gym, GymMedia } from "../../lib/store/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { href } from "../../lib/roteador/index.ts";
import { MiniClipe } from "../../lib/clipe/index.tsx";
import { FotoAparelho } from "../../lib/grade-aparelhos/index.tsx";
import { enviarMidia, midiaDoAparelho } from "../../lib/lugares/index.ts";
import "./academias.css";
import { Estado } from "../../lib/aviso/index.tsx";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Painel } from "../../lib/ui/painel.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { classeBotao } from "../../lib/ui/botao.tsx";

function Item({ m }: { m: GymMedia }) {
  return <li class="lug-midia">
    {m.url ? (m.kind === "video" ? <video src={m.url} controls playsInline preload="metadata" aria-label={`Vídeo da regulagem${m.note ? ": " + m.note : ""}`} />
      : <img src={m.url} alt={`Foto da regulagem${m.note ? ": " + m.note : ""}`} loading="lazy" />)
      : <span class="mbox"><Icon id={m.kind === "video" ? "play" : "cam"} /></span>}
    <p class="small">{m.note || <span class="sub">sem anotação</span>}</p></li>;
}

export function PaginaAparelho({ gym, eqId }: { gym: Gym; eqId: string }) {
  const eq = C.EQUIPMENT_BY_ID[eqId];
  const [nota, setNota] = useState(""), [status, setStatus] = useState(""), [busy, setBusy] = useState(false);
  if (!eq) return <Estado tipo="vazio" titulo="Aparelho não encontrado" acao={{ label: gym.name, href: href("academias", [gym.id]) }} />;
  const midia = midiaDoAparelho(gym.id, eqId);
  const usa = C.EXERCISES.filter((e) => e.eq.includes(eqId));
  const tem = gym.equipment.includes(eqId);

  const pegar = async (e: Event) => {
    const t = e.currentTarget as HTMLInputElement, f = t.files?.[0]; t.value = "";
    if (!f) return;
    setBusy(true); setStatus("");
    try {
      const r = await enviarMidia(f, gym.id, eqId, nota, setStatus);
      setNota(""); setStatus(r.aviso ? `Salvo. ${r.aviso}` : "Salvo."); toast("Mídia salva");
    } catch (err) { setStatus(""); toast(textoDoErro(err, "Não consegui enviar; tente no Wi-Fi"), "erro"); setStatus(textoDoErro(err, "Falhou o envio.")); }
    finally { setBusy(false); }
  };

  return <>
    <p class="kicker">{gym.name} · aparelho</p><h1 style="margin:2px 0 14px">{eq.nm}</h1>
    <div class="grid dash"><div class="stack">
      <Cartao><div class="exim big ap-big"><FotoAparelho eq={eq} w={480} h={320} /></div>
        {!tem && <Dica estado="atencao" texto cls="dica-bloco">Este aparelho não está marcado em {gym.name}.{C.MIDIA_APARELHO_ATIVA ? " Dá para guardar a mídia mesmo assim." : ""}</Dica>}</Cartao>
      {C.MIDIA_APARELHO_ATIVA && <Painel titulo="Sua mídia">
        <p class="small sub" style="margin:0 0 12px">Vídeo de 10 a 15 s ou fotos da regulagem (pino, banco, pegada). No treino aparece como “Sua academia · regulagem”.</p>
        {midia.length ? <ul class="lug-midias">{midia.map((m) => <Item key={m.id} m={m} />)}</ul> : <p class="small sub">Ainda não tem mídia deste aparelho aqui.</p>}
        <div style="margin-top:14px"><label class="f" for="lug-nota">Nota da regulagem (opcional)</label>
          <input id="lug-nota" class="input" value={nota} maxLength={120} placeholder="Ex.: banco no furo 3, pino 4" onInput={(e) => setNota(e.currentTarget.value)} /></div>
        <div class="row wrapx" style="gap:8px;margin-top:10px">
          <label class={classeBotao({ v: "pri", cls: busy ? "off" : "" })}><Icon id="cam" />Gravar<input type="file" accept="video/*,image/*" capture="environment" class="sr" disabled={busy} onChange={pegar} /></label>
          <label class={classeBotao({ cls: busy ? "off" : "" })}>Da galeria<input type="file" accept="video/*,image/*" class="sr" disabled={busy} onChange={pegar} /></label></div>
        <p class="small" role="status" aria-live="polite" style="margin-top:10px">{status}</p></Painel>}
    </div><div class="stack">
      {eq.cardio && C.CARDIO_BY_ID[eq.cardio] && <Painel titulo="Cardio" acoes={<Botao v="pri" cheio href="#treino/cardio"><Icon id="plus" />Registrar cardio</Botao>}>
        <p class="small sub">Conta como “{C.CARDIO_BY_ID[eq.cardio].nm}” no registro de cardio.</p></Painel>}
      <Painel titulo="Exercícios que usam" acoes={usa.length > 14 ? <Botao cheio href={href("treino", ["exercicios"], { eq: eqId })}>Ver os {usa.length} exercícios</Botao> : undefined}>
        {usa.length ? <nav class="lug-usa" aria-label="Exercícios que usam este aparelho">{usa.slice(0, 14).map((e) => <Linha key={e.id} href={href("treino", ["exercicio", e.id])}
          icone={<MiniClipe id={e.id} />} titulo={e.nm} sub={C.MUSCLES[e.m].nm} />)}</nav>
          : <p class="small sub">Nenhum exercício do catálogo usa este aparelho.</p>}</Painel>
    </div></div></>;
}
