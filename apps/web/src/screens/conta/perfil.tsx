// #62 Conta → Perfil: nome, sobrenome, sexo, nascimento, altura e peso, todos editáveis (direito de correção, LGPD art. 18).
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import type { Account } from "./comum.tsx";
import { ConfirmaIdade } from "../../lib/ui/confirma-idade.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { S } from "../../lib/store/index.ts";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { esvaziarPerfil, perguntarAntesDeSalvar, valerNoAparelho, type Resposta, type Treino } from "../../lib/era-erro/index.tsx";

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
  const [confirmaMenor, setConfirmaMenor] = useState(false); // #565 data de menor: só o "Sim" envia
  const [busy, setBusy] = useState(false);
  const campoNasc = useRef<HTMLInputElement>(null);
  const botao = useRef<HTMLElement>(null);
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

  /** #622 `resposta`: o que a pessoa disse sobre os registros antigos; `perguntou` = veio da folha (devolve o foco). */
  const enviar = async ({ eraErro, apagarCopias }: Resposta, perguntou = false) => {
    const campos = [...eraErro, ...apagarCopias];
    setBusy(true);
    try {
      if (campos.length) await esvaziarPerfil();
      const r = await api<{ perfil: { nome: string; sobrenome: string | null; sexo: C.Sexo | null; nascimento: string | null; alturaCm: number | null; pesoKg: number | null }; copiasCorrigidas?: number; perfilTreino?: Treino }>(
        "PATCH", "/api/account/perfil", { ...corpo, ...(eraErro.length ? { eraErro } : {}), ...(apagarCopias.length ? { apagarCopias } : {}), // #630 o que esta tela tinha: se já mudou em outro lugar, o servidor recusa a correção
          ...(campos.length ? { de: Object.fromEntries(Object.keys(corpo).map((k) => [k, corpoDe(salvo)[k as keyof typeof corpo]])) } : {}) });
      onSalvo({ ...acc, name: r.perfil.nome, sobrenome: r.perfil.sobrenome, sexo: r.perfil.sexo, nascimento: r.perfil.nascimento, alturaCm: r.perfil.alturaCm, pesoKg: r.perfil.pesoKg });
      // o perfil de treino mudou no servidor: o valor errado não pode voltar num salvamento deste aparelho
      const atualizou = r.perfilTreino && S.account ? await valerNoAparelho(S.account.id, campos, r.perfilTreino) : true;
      if (!atualizou) setErro("Salvo. A tela não atualizou: recarregue o app antes de mudar o perfil de treino.");
      toast(!campos.length ? "Perfil salvo" : r.copiasCorrigidas ? "Perfil e histórico corrigidos" : "Perfil salvo. Não havia cópia para mudar");
    } catch (e) {
      const nasc = e instanceof HttpError && "nascimento" in corpo ? avisoNasc(f.nascimento, false) : "";
      if (nasc) setErroNasc(nasc); else setErro(e instanceof HttpError ? e.message : "Sem conexão: nada foi salvo. Tente de novo.");
    } finally {
      setBusy(false);
      if (perguntou) setTimeout(() => botao.current?.focus({ preventScroll: true }), 350);
    }
  };

  const salvar = () => {
    if (confirmaMenor) return; // #565 com a pergunta aberta, só ela responde
    // #565 data nova de menor de idade: pergunta antes, e só a pergunta fala (quem tem 0 anos ou menos digitou errado)
    if ("nascimento" in corpo && !nascIncompleta && C.nascimentoDeMenor(f.nascimento, hoje()) && C.idade(f.nascimento, hoje()) > 0) {
      setErro(""); setErroNasc(""); setConfirmaMenor(true); return;
    }
    // #204 só confere o nascimento se ele mudou (um salvo com a regra antiga não trava os outros campos); data pela metade sempre para
    const nasc = nascIncompleta ? NASC.incompleta : "nascimento" in corpo ? avisoNasc(f.nascimento, false) : "";
    if (nasc) setErroNasc(nasc);
    if (!v.ok || nasc) { setErro(v.erros.join("; ")); return; } // a recusa do nascimento aparece só no campo
    setErro("");
    // peso, altura ou nascimento que já existia mudou ou vai ser apagado: pergunta antes de gravar (fechar não grava nada)
    const itens = C.camposAPerguntar(corpoDe(salvo), corpo);
    if (itens.length) perguntarAntesDeSalvar(itens, (r) => void enviar(r, true)); else void enviar({ eraErro: [], apagarCopias: [] });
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
    <input id="pf-nasc" ref={campoNasc} class="input" type="date" value={f.nascimento} autocomplete="bday" max={C.nascimentoMaximo(hoje())}
      onInput={(e) => { set("nascimento")(e); setNascIncompleta(e.currentTarget.validity.badInput); setErroNasc(""); setConfirmaMenor(false); }}
      aria-invalid={!!erroNasc} aria-describedby={erroNasc && !confirmaMenor ? "pf-nasc-e" : undefined}
      onBlur={(e) => { const bad = e.currentTarget.validity.badInput; setNascIncompleta(bad); setErroNasc(avisoNasc(e.currentTarget.value, bad)); }} />
    {erroNasc && !confirmaMenor && <p id="pf-nasc-e" class="small" role="alert" style="color:var(--warn);margin-top:4px">{erroNasc}</p>}
    {confirmaMenor && <ConfirmaIdade focar anos={C.idade(f.nascimento, hoje())} onCorrigir={() => { setConfirmaMenor(false); campoNasc.current?.focus?.(); }}
      enviar={() => api("PATCH", "/api/account/perfil", { nascimento: f.nascimento, confirmado: true })} />}
    <div class="conta-duas">
      <div><label class="f" for="pf-alt">Altura (cm, opcional)</label>
        <input id="pf-alt" class="input num" inputMode="numeric" value={f.alturaCm} onInput={set("alturaCm")} maxLength={3} /></div>
      <div><label class="f" for="pf-peso">Peso (kg, opcional)</label>
        <input id="pf-peso" class="input num" inputMode="decimal" value={f.pesoKg} onInput={set("pesoKg")} maxLength={5} /></div>
    </div>
    {acc.email && <p class="tiny sub">E-mail: {acc.email} (é o do convite; não muda aqui).</p>}
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    <Botao v="pri" cheio type="submit" disabled={busy || confirmaMenor} refEl={botao}>{busy ? "Salvando…" : "Salvar"}</Botao>
  </Cartao>;
}
