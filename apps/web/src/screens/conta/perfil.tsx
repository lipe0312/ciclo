// #62 Conta → Perfil: nome, sobrenome, sexo, nascimento, altura e peso, todos editáveis (direito de correção, LGPD art. 18).
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api, ehContaEmRevisao } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import type { Account } from "./comum.tsx";
import { ConfirmaIdade } from "../../lib/ui/confirma-idade.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { S, rascunhoPP } from "../../lib/store/index.ts";
import { perguntar } from "../../lib/conflito/index.tsx";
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

const doFormulario = (a: Account) => ({ nome: a.name ?? "", sobrenome: a.sobrenome ?? "", sexo: (a.sexo ?? "") as C.Sexo | "", nascimento: a.nascimento ?? "", alturaCm: a.alturaCm ? String(a.alturaCm) : "", pesoKg: a.pesoKg ? String(a.pesoKg) : "" });
/** #630 Os campos do cadastro que só gravam sobre o valor que a tela tinha. */
const COLUNAS = [["pesoKg", "peso", "peso", "kg"], ["alturaCm", "altura", "altura", "cm"], ["nascimento", "nascimento", "data de nascimento", ""]] as const;

export function Perfil({ acc, onSalvo }: { acc: Account | null; onSalvo: (a: Account) => void }) {
  const [f, setF] = useState({ nome: "", sobrenome: "", sexo: "" as C.Sexo | "", nascimento: "", alturaCm: "", pesoKg: "" });
  const [erro, setErro] = useState("");
  const [erroNasc, setErroNasc] = useState("");
  const [nascIncompleta, setNascIncompleta] = useState(false);
  const [confirmaMenor, setConfirmaMenor] = useState(false); // #565 data de menor: só o "Sim" envia
  const [busy, setBusy] = useState(false);
  const campoNasc = useRef<HTMLInputElement>(null);
  const botao = useRef<HTMLElement>(null);
  const manter = useRef(false); // #630 releitura do conflito: o que está digitado fica na tela
  useEffect(() => {
    if (acc && !manter.current) setF(doFormulario(acc));
    manter.current = false;
  }, [acc]);
  if (!acc) return <p class="small sub" aria-busy="true">Carregando…</p>;

  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
  const corpoDe = (x: typeof f) => ({ nome: x.nome, sobrenome: x.sobrenome, sexo: x.sexo, nascimento: x.nascimento || null, alturaCm: num(x.alturaCm), pesoKg: num(x.pesoKg) });
  // #204 só o que mudou vai no PATCH: um dado salvo com regra antiga (ex.: nascimento de 17 anos) não trava a correção de outro campo
  const salvo: typeof f = doFormulario(acc);
  const corpo = C.perfilAlterado(corpoDe(salvo), corpoDe(f));
  const { nascimento: _n, ...semNasc } = corpo as Record<string, unknown>;
  const v = C.validarPerfilConta(semNasc, hoje()); // o nascimento é conferido à parte, com a frase do avisoNasc
  const set = (k: keyof typeof f) => (e: Event) => setF((x) => ({ ...x, [k]: (e.currentTarget as HTMLInputElement).value }));

  /** #622 `resposta`: o que a pessoa disse sobre os registros antigos; `perguntou` = veio da folha (devolve o foco). */
  const enviar = async ({ eraErro, apagarCopias }: Resposta, perguntou = false, envio: Record<string, unknown> = corpo, base: Account = acc, ficaram = false) => {
    const campos = [...eraErro, ...apagarCopias];
    const antes = corpoDe(doFormulario(base)) as Record<string, unknown>;
    let conflito = false;
    setBusy(true);
    try {
      if (campos.length) await esvaziarPerfil();
      const de = Object.fromEntries(COLUNAS.filter(([k]) => k in envio).map(([k]) => [k, antes[k]])); // #630 o que esta tela tinha: se já mudou em outro lugar, o servidor recusa
      const r = await api<{ perfil: { nome: string; sobrenome: string | null; sexo: C.Sexo | null; nascimento: string | null; alturaCm: number | null; pesoKg: number | null }; copiasCorrigidas?: number; perfilTreino?: Treino }>(
        "PATCH", "/api/account/perfil", { ...envio, ...(eraErro.length ? { eraErro } : {}), ...(apagarCopias.length ? { apagarCopias } : {}), ...(Object.keys(de).length ? { de } : {}) });
      if (envio.nascimento) rascunhoPP.prenderIdade(false); // #659 o servidor só grava 18 ou mais: responde a pergunta dos Primeiros passos
      onSalvo({ ...base, name: r.perfil.nome, sobrenome: r.perfil.sobrenome, sexo: r.perfil.sexo, nascimento: r.perfil.nascimento, alturaCm: r.perfil.alturaCm, pesoKg: r.perfil.pesoKg });
      // o perfil de treino mudou no servidor: o valor errado não pode voltar num salvamento deste aparelho
      const atualizou = r.perfilTreino && S.account ? await valerNoAparelho(S.account.id, campos, r.perfilTreino) : true;
      if (!atualizou) setErro("Salvo. A tela não atualizou: recarregue o app antes de mudar o perfil de treino.");
      toast(!campos.length ? (ficaram ? "Perfil salvo. Os registros antigos ficaram como estavam" : "Perfil salvo") : r.copiasCorrigidas ? "Perfil e histórico corrigidos" : "Perfil salvo. Não havia cópia para mudar");
    } catch (e) {
      conflito = e instanceof HttpError && (e.data as { code?: string } | null)?.code === "mudou" && await qualVale(envio, antes, { eraErro, apagarCopias }).catch(() => false);
      if (conflito) return;
      const nasc = e instanceof HttpError && "nascimento" in envio ? avisoNasc(f.nascimento, false) : "";
      if (nasc) setErroNasc(nasc); else setErro(e instanceof HttpError ? e.message : "Sem conexão: nada foi salvo. Tente de novo.");
    } finally {
      setBusy(false);
      if (perguntou && !conflito) setTimeout(() => botao.current?.focus({ preventScroll: true }), 350);
    }
  };

  /** #630 Recusado porque o cadastro já é outro: relê a conta e pergunta campo a campo, como no perfil de treino. O resto do que
   *  seria salvo vai junto depois da última escolha. `false`: não era nenhum dos três campos. */
  const qualVale = async (envio: Record<string, unknown>, antes: Record<string, unknown>, r: Resposta): Promise<boolean> => {
    const { account: novo } = await api<{ account: Account }>("GET", "/api/account");
    const agora = corpoDe(doFormulario(novo)) as Record<string, unknown>;
    const outros = COLUNAS.filter(([k]) => k in envio && agora[k] !== antes[k] && agora[k] !== envio[k]);
    if (!outros.length) return false;
    manter.current = true; onSalvo(novo); // Fechar sem escolher: o digitado fica no campo e o próximo Salvar pergunta de novo
    setErro(`Nada foi salvo: ${outros.map(([, , nome]) => nome).join(" e ")} mudou em outro lugar.`);
    const resto = { ...envio };
    let eraErro = r.eraErro, apagarCopias = r.apagarCopias, faltam = outros.length, ficaram = false;
    const decidido = (campo: C.CampoErro) => {
      // "era um erro" falava do valor que a pessoa via, não do que está salvo agora
      eraErro = eraErro.filter((c) => c !== campo); apagarCopias = apagarCopias.filter((c) => c !== campo);
      if (--faltam) return;
      setErro("");
      if (Object.keys(resto).length) void enviar({ eraErro, apagarCopias }, true, resto, novo, ficaram);
    };
    const txt = (v: unknown, unidade: string) => v == null ? null : unidade ? `${String(v).replace(".", ",")} ${unidade}` : String(v).split("-").reverse().join("/");
    perguntar(outros.map(([k, campo, nome, unidade]) => ({
      nome, digitado: txt(envio[k], unidade), salvo: txt(agora[k], unidade),
      ficar: () => { delete resto[k]; setF((x) => ({ ...x, [k]: doFormulario(novo)[k] })); decidido(campo); },
      trocar: () => { ficaram ||= eraErro.includes(campo) || apagarCopias.includes(campo); decidido(campo); },
    })));
    return true;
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
      enviar={() => api("PATCH", "/api/account/perfil", { nascimento: f.nascimento, confirmado: true })
        .catch((e) => { if (ehContaEmRevisao(e)) rascunhoPP.marcarIdade(false); throw e; })} />}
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
