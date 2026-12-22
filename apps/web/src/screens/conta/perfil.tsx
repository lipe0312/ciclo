// #62 Conta → Perfil: nome, sobrenome, sexo, nascimento, altura e peso, todos editáveis (direito de correção, LGPD art. 18).
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import type { Account } from "./comum.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { loadServer } from "../../lib/store/index.ts";

const hoje = () => C.hojeCadastro(Date.now()); // #204 o dia de São Paulo, o mesmo do servidor
/** #316 Recusa do nascimento em frase para a pessoa, pelo motivo do core (não pelo texto do erro). Data pela metade no campo
 *  (o navegador entrega value="" com validity.badInput) é aviso próprio: nunca vira "apagar a data salva". */
const NASC = {
  menor: `Só maiores de ${C.IDADE_MINIMA} anos usam o Ciclo. Confira a data de nascimento.`,
  data: "Confira a data de nascimento.",
  incompleta: "Complete a data de nascimento ou apague o campo todo.",
} as const;
const avisoNasc = (valor: string, incompleta: boolean) => {
  if (incompleta) return NASC.incompleta;
  const motivo = C.recusaNascimento(valor, hoje());
  return motivo ? NASC[motivo] : "";
};

export function Perfil({ acc, onSalvo }: { acc: Account | null; onSalvo: (a: Account) => void }) {
  const [f, setF] = useState({ nome: "", sobrenome: "", sexo: "" as C.Sexo | "", nascimento: "", alturaCm: "", pesoKg: "" });
  const [erro, setErro] = useState("");
  const [erroNasc, setErroNasc] = useState("");
  const [nascIncompleta, setNascIncompleta] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (acc) setF({ nome: acc.name ?? "", sobrenome: acc.sobrenome ?? "", sexo: acc.sexo ?? "", nascimento: acc.nascimento ?? "", alturaCm: acc.alturaCm ? String(acc.alturaCm) : "", pesoKg: acc.pesoKg ? String(acc.pesoKg) : "" });
  }, [acc]);
  if (!acc) return <p class="small sub" aria-busy="true">Carregando…</p>;

  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
  const corpoDe = (x: typeof f) => ({ nome: x.nome, sobrenome: x.sobrenome, sexo: x.sexo, nascimento: x.nascimento || null, alturaCm: num(x.alturaCm), pesoKg: num(x.pesoKg) });
  // #204 só o que mudou vai no PATCH: um dado salvo com regra antiga (ex.: nascimento de 17 anos) não trava a correção de outro campo
  const salvo: typeof f = { nome: acc.name ?? "", sobrenome: acc.sobrenome ?? "", sexo: acc.sexo ?? "", nascimento: acc.nascimento ?? "", alturaCm: acc.alturaCm ? String(acc.alturaCm) : "", pesoKg: acc.pesoKg ? String(acc.pesoKg) : "" };
  const corpo = C.perfilAlterado(corpoDe(salvo), corpoDe(f));
  const { nascimento: _n, ...semNasc } = corpo as Record<string, unknown>;
  const v = C.validarPerfilConta(semNasc, hoje()); // o nascimento é conferido à parte, com a frase do avisoNasc
  const set = (k: keyof typeof f) => (e: Event) => setF((x) => ({ ...x, [k]: (e.currentTarget as HTMLInputElement).value }));

  /** #622 LGPD art. 18, III: peso, altura ou nascimento que já existia mudou → antes de gravar, pergunta se o antigo era um erro
   *  (aí ele sai também do perfil de treino e do histórico). Fechar a folha não grava nada. */
  const perguntar = (campos: string[]) => {
    const escolher = (eraErro: boolean) => { closeSheet(); void enviar(eraErro); };
    openSheet(() => <div class="stack">
      <SheetHead kicker="Perfil" title="Era um erro?" />
      <p class="small">Você mudou {new Intl.ListFormat("pt-BR").format(campos)}. Se o valor antigo estava errado, ele também é trocado no histórico. Se mudou de verdade, o histórico fica como está.</p>
      <Botao v="pri" cheio onClick={() => escolher(false)}>Mudou de verdade</Botao>
      <Botao cheio onClick={() => escolher(true)}>Era um erro</Botao>
    </div>);
  };
  const enviar = async (eraErro: boolean) => {
    setBusy(true);
    try {
      const r = await api<{ perfil: { nome: string; sobrenome: string | null; sexo: C.Sexo | null; nascimento: string | null; alturaCm: number | null; pesoKg: number | null } }>("PATCH", "/api/account/perfil", eraErro ? { ...corpo, eraErro } : corpo);
      onSalvo({ ...acc, name: r.perfil.nome, sobrenome: r.perfil.sobrenome, sexo: r.perfil.sexo, nascimento: r.perfil.nascimento, alturaCm: r.perfil.alturaCm, pesoKg: r.perfil.pesoKg });
      // o perfil de treino mudou no servidor: relê, para o valor errado não voltar no próximo salvamento deste aparelho
      if (eraErro) await loadServer().catch(() => {});
      toast(eraErro ? "Perfil e histórico corrigidos" : "Perfil salvo");
    } catch (e) {
      const nasc = e instanceof HttpError && "nascimento" in corpo ? avisoNasc(f.nascimento, false) : "";
      if (nasc) setErroNasc(nasc); else setErro(e instanceof HttpError ? e.message : "Sem conexão: nada foi salvo. Tente de novo.");
    } finally { setBusy(false); }
  };

  const salvar = () => {
    // #204 só confere o nascimento se ele mudou (um salvo com a regra antiga não trava os outros campos); data pela metade sempre para
    const nasc = nascIncompleta ? NASC.incompleta : "nascimento" in corpo ? avisoNasc(f.nascimento, false) : "";
    if (nasc) setErroNasc(nasc);
    if (!v.ok || nasc) { setErro(v.erros.join("; ")); return; } // a recusa do nascimento aparece só no campo
    setErro("");
    const campos = C.camposComValorAntigo(corpoDe(salvo), corpo);
    if (campos.length) perguntar(campos); else void enviar(false);
  };

  return <Cartao tag="form" cls="conta-sec conta-form" onSubmit={(e) => { e.preventDefault(); salvar(); }} noValidate>
    <label class="f" for="pf-nome">Nome</label>
    <input id="pf-nome" class="input" value={f.nome} onInput={set("nome")} autocomplete="given-name" maxLength={40} required />
    <label class="f" for="pf-sobre">Sobrenome</label>
    <input id="pf-sobre" class="input" value={f.sobrenome} onInput={set("sobrenome")} autocomplete="family-name" maxLength={60} required />
    <span class="f" id="pf-sexo">Sexo</span>
    <div class="chips" role="group" aria-labelledby="pf-sexo">{C.SEXOS.map((s) =>
      <button type="button" key={s} class="chip tall" aria-pressed={f.sexo === s} onClick={() => setF((x) => ({ ...x, sexo: s }))}>{C.SEXO_TEXTO[s]}</button>)}</div>
    <label class="f" for="pf-nasc">Nascimento (opcional, {C.IDADE_MINIMA} anos ou mais)</label>
    {/* #316 valida ao sair do campo: a recusa aparece embaixo dele, antes do Salvar */}
    <input id="pf-nasc" class="input" type="date" value={f.nascimento} autocomplete="bday" max={C.nascimentoMaximo(hoje())}
      onInput={(e) => { set("nascimento")(e); setNascIncompleta(e.currentTarget.validity.badInput); setErroNasc(""); }}
      aria-invalid={!!erroNasc} aria-describedby={erroNasc ? "pf-nasc-e" : undefined}
      onBlur={(e) => { const bad = e.currentTarget.validity.badInput; setNascIncompleta(bad); setErroNasc(avisoNasc(e.currentTarget.value, bad)); }} />
    {erroNasc && <p id="pf-nasc-e" class="small" role="alert" style="color:var(--warn);margin-top:4px">{erroNasc}</p>}
    <div class="conta-duas">
      <div><label class="f" for="pf-alt">Altura (cm, opcional)</label>
        <input id="pf-alt" class="input num" inputMode="numeric" value={f.alturaCm} onInput={set("alturaCm")} maxLength={3} /></div>
      <div><label class="f" for="pf-peso">Peso (kg, opcional)</label>
        <input id="pf-peso" class="input num" inputMode="decimal" value={f.pesoKg} onInput={set("pesoKg")} maxLength={5} /></div>
    </div>
    {acc.email && <p class="tiny sub">E-mail: {acc.email} (é o do convite; não muda aqui).</p>}
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    <Botao v="pri" cheio type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Botao>
  </Cartao>;
}
