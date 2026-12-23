// #133 As 2 escolhas de IA (Primeiros passos e Perfil → Sua IA): "Qual IA você usa?" e "Como você usa?".
// Aqui nunca se digita chave: só se declara. Os nomes vêm do core (seletor de IA: a marca pode aparecer).
import * as C from "@ciclo/core";
import { Icon } from "../ui/index.tsx";
import { Dica } from "../ui/dica.tsx";
import { Escolha, GrupoEscolha } from "../ui/escolha.tsx";
import { ACESSO_INFO, AVISO_TESTE_GRATIS, sugerirOutras } from "@ciclo/core/ia-guias";

type EscolhaProps = { valor: C.PerfilIa | undefined; onChange: (ia: C.PerfilIa) => void };

/** Tela 1 · "Qual IA você usa?" (pode marcar mais de uma; "Não uso IA" desmarca as outras). */
export function EscolhaIa({ valor: ia, onChange }: EscolhaProps) {
  const usa = ia?.usa ?? [];
  const tem = (p: C.IaId) => usa.some((u) => u.provedor === p);
  const semIa = !!ia && !usa.length;
  const toggle = (p: C.IaId) => {
    const novo = tem(p) ? usa.filter((u) => u.provedor !== p) : [...usa, { provedor: p, acesso: [] as C.AcessoIa[] }];
    const principal = ia?.principal && novo.some((u) => u.provedor === ia.principal) ? ia.principal : null;
    onChange({ usa: novo, principal });
  };
  const outra = usa.find((u) => u.provedor === "outra");
  const nomeOutra = (v: string) => {
    const nome = v.replace(/\s+/g, " ").slice(0, 40);
    const novo = usa.map((u) => (u.provedor === "outra" ? { ...u, nome: nome.trim() || undefined } : u));
    onChange({ usa: novo, principal: ia?.principal ?? null });
  };
  return <>
    <GrupoEscolha tipo="checkbox" cls="sia-duas" rotulo="Qual IA você usa (pode marcar mais de uma)">
      {C.IAS_CARD.map((p) => <Escolha key={p} tipo="checkbox" on={tem(p)} titulo={C.PROVEDORES_IA_APP[p].nome} onClick={() => toggle(p)} />)}
      <Escolha tipo="checkbox" on={tem("outra")} titulo="Outra" onClick={() => toggle("outra")} />
      <Escolha tipo="checkbox" on={semIa} titulo="Não uso IA" onClick={() => onChange({ usa: [], testarGratis: ia?.testarGratis ?? false })} />
    </GrupoEscolha>
    {outra && <div class="sia-outra">
      <label class="f" for="sia-outra">Qual?</label>
      <input id="sia-outra" class="input" list="sia-outras" maxLength={40} autocomplete="off" value={outra.nome ?? ""} placeholder="Ex.: Kimi"
        onChange={(e) => nomeOutra((e.currentTarget as HTMLInputElement).value)} />
      <datalist id="sia-outras">{sugerirOutras("", 20).map((n) => <option key={n} value={n} />)}</datalist>
    </div>}
    {semIa && <div class="sia-sem"><GrupoEscolha rotulo="Sem IA">
      <Escolha on={!!ia?.testarGratis} titulo="Quero testar grátis" sub="O caminho grátis mais simples, em 2 min" onClick={() => onChange({ usa: [], testarGratis: true })} />
      <Escolha on={!ia?.testarGratis} titulo="Seguir sem IA" sub="O algoritmo do app gera tudo" onClick={() => onChange({ usa: [], testarGratis: false })} />
    </GrupoEscolha>
      {ia?.testarGratis && <Dica estado="atencao" role="note">{AVISO_TESTE_GRATIS}</Dica>}</div>}
    {usa.length > 1 && <div class="sia-principal">
      <span class="f">Qual é a principal? <span class="sub">(a que o Chat usa primeiro)</span></span>
      <div class="chips">{usa.map((u) => <button type="button" key={u.provedor} class="chip tall" aria-pressed={ia?.principal === u.provedor}
        onClick={() => onChange({ ...ia!, principal: u.provedor })}>{C.nomeIa(u)}</button>)}</div>
    </div>}
  </>;
}

/** Tela 2 · "Como você usa?" (para cada IA marcada; pode marcar mais de um acesso). "Não sei" desmarca os outros. */
export function ComoUsa({ valor: ia, onChange }: EscolhaProps) {
  if (!ia) return <p class="small sub">Volte uma tela e escolha a sua IA (ou "Não uso IA").</p>;
  if (!ia.usa.length) return <p class="small sub">{ia.testarGratis ? "Você vai testar com uma IA grátis: o guia mostra o caminho." : "Sem IA: o algoritmo do app gera a semana e os treinos."}</p>;
  const toggle = (p: C.IaId, a: C.AcessoIa) => {
    const usa = ia.usa.map((u) => {
      if (u.provedor !== p) return u;
      const on = u.acesso.includes(a);
      const acesso = a === "nao_sei" ? (on ? [] : ["nao_sei"] as C.AcessoIa[]) : on ? u.acesso.filter((x) => x !== a) : [...u.acesso.filter((x) => x !== "nao_sei"), a];
      return { ...u, acesso };
    });
    onChange({ ...ia, usa });
  };
  return <div class="sia-como">{ia.usa.map((u) => <fieldset key={u.provedor} class="sia-ia">
    <legend><b>{C.nomeIa(u)}</b></legend>
    {u.acesso.includes("gratis") && u.acesso.includes("assinatura") && <div class="note warn" role="note"><Icon id="warn" /><span>Você marcou acesso gratuito e assinatura para {C.nomeIa(u)}. Esses acessos se excluem: confirme se tem duas contas ou escolha apenas um.</span></div>}
    <GrupoEscolha tipo="checkbox" cls="sia-duas" rotulo={`Como você usa: ${C.nomeIa(u)}`}>{C.ACESSOS_IA.map((a) => <Escolha key={a} tipo="checkbox" on={u.acesso.includes(a)} titulo={ACESSO_INFO[a].nm} sub={ACESSO_INFO[a].desc} onClick={() => toggle(u.provedor, a)} />)}</GrupoEscolha>
  </fieldset>)}</div>;
}
