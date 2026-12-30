// Base de alimentos (#43): os seus (mais usados primeiro) e os 30 comuns, com unidade caseira. Ajustar vale para os próximos registros.
import { ALIMENTOS_COMUNS, LIMITE_PROPRIO, MAX_ITENS_PESSOAIS, alimentoProprio, dadosDoProprio, dePorUnidade, ehProprio, porUnidade, validarProprio } from "@ciclo/core";
import type { Alimento, CampoProprio } from "@ciclo/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { commit } from "../../lib/store/index.ts";
import { FOODBASE, salvarAlimento, voltarAlimento } from "../../lib/store/regras.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { fmt, uid } from "../../lib/util.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { assinatura } from "@ciclo/core";
import { apagarRascunho, gravarSeMexeu, lerRascunho, rascunhosCom } from "../../lib/store/rascunhos.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";

const num = (s: string) => { const n = Number(s.replace(",", ".")); return s.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null; };
const f1 = (n: number) => fmt(n, Number.isInteger(n) ? 0 : 1);
const unTxt = (a: Alimento) => a.unidades.filter((u) => !u.semPeso).map((u) => `1 ${u.nome} = ${f1(u.g)} g`).join(" · ");

/** Folha de ajuste: valores de 1 unidade caseira (como no rótulo), gravados por 100 g. */
function abrirAjuste(a: Alimento, pessoal: boolean) {
  const u0 = a.unidades[0], v = porUnidade(a, u0);
  const base = { nome: a.nome, g: String(u0.g), kcal: String(v.kcal), prot: String(v.prot), carb: String(v.carb), gord: String(v.gord), outras: a.unidades.slice(1).map((u) => String(u.g)) };
  // #739 recarregou com o ajuste aberto: os valores voltam, enquanto o alimento for o mesmo de quando a folha abriu
  const chave = AJUSTE + a.key, de = JSON.stringify(base), marca = assinatura(base), antes = lerRascunho<{ de: string; d: typeof base }>(chave);
  const d = antes?.de === marca ? antes.d : { ...base, outras: [...base.outras] }, voltou = JSON.stringify(d) !== de;
  const guardar = () => gravarSeMexeu(chave, { de: marca, d }, JSON.stringify(d) === de);
  const salvar = () => {
    const g = num(d.g), m = { kcal: num(d.kcal), prot: num(d.prot), carb: num(d.carb), gord: num(d.gord) };
    if (!g || g > 1000) return toast("Gramas da unidade: de 1 a 1000");
    if (Object.values(m).some((x) => x == null)) return toast("Calorias e macros: só números");
    const per100 = dePorUnidade(g, m as { kcal: number; prot: number; carb: number; gord: number });
    if (per100.kcal > 900 || per100.prot > 100 || per100.carb > 100 || per100.gord > 100) return toast("Valores altos demais para essa porção");
    const outras = d.outras.map(num);
    if (outras.some((x) => !x || x > 1000)) return toast("Gramas das unidades: de 1 a 1000");
    const unidades = [{ ...u0, g }, ...a.unidades.slice(1).map((u, i) => ({ ...u, g: outras[i]! }))];
    salvarAlimento(a.key, d.nome.trim().slice(0, 60), per100, unidades); commit(); closeSheet(); toast("Alimento ajustado · vale para os próximos registros");
  };
  const campo = (id: string, label: string, k: "kcal" | "prot" | "carb" | "gord") =>
    <div><label class="f" for={id}>{label}</label><input id={id} class="input num" inputMode="decimal" value={d[k]} onInput={(e) => { d[k] = e.currentTarget.value; guardar(); }} /></div>;
  const view = () => <>
    <SheetHead kicker="Base de alimentos" title={`Ajustar: ${a.curto}`} />
    {voltou && <AvisoRascunho oQue="mudanças" onDescartar={closeSheet} />}
    <p class="small sub" style="margin:8px 0">Vale para os próximos registros; os antigos ficam como estão. {a.fonte === "rotulo" ? "Valor inicial: média de rótulos." : "Valor inicial: TACO."}</p>
    <label class="f" for="al-nome">Nome</label>
    <input id="al-nome" class="input" maxLength={60} value={d.nome} onInput={(e) => { d.nome = e.currentTarget.value; guardar(); }} />
    <label class="f" for="al-g" style="margin-top:10px;display:block">1 {u0.nome} tem quantos gramas?</label>
    <input id="al-g" class="input num" inputMode="decimal" value={d.g} onInput={(e) => { d.g = e.currentTarget.value; guardar(); }} />
    <p class="small" style="margin-top:12px"><b>Em 1 {u0.nome}</b></p>
    <div class="grid g2" style="margin-top:6px;gap:10px">
      {campo("al-kcal", "Calorias (kcal)", "kcal")}{campo("al-prot", "Proteína (g)", "prot")}
      {campo("al-carb", "Carboidrato (g)", "carb")}{campo("al-gord", "Gordura (g)", "gord")}
    </div>
    {a.unidades.slice(1).map((u, i) => <div key={u.nome} style="margin-top:10px">
      <label class="f" for={`al-u${i}`}>1 {u.nome} tem quantos gramas?</label>
      <input id={`al-u${i}`} class="input num" inputMode="decimal" value={d.outras[i]} onInput={(e) => { d.outras[i] = e.currentTarget.value; guardar(); }} />
    </div>)}
    <div class="row wrapx" style="margin-top:14px;gap:8px">
      <Botao v="pri" onClick={salvar}><Icon id="check" />Salvar</Botao>
      <Botao onClick={closeSheet}>Cancelar</Botao>
      {pessoal && a.fonte === "usuario" && <Botao onClick={() => { voltarAlimento(a.key); commit(); closeSheet(); toast("Voltou para a TACO"); }}>Voltar para a TACO</Botao>}
    </div>
  </>;
  openSheet(view, () => apagarRascunho(chave));
}

// ---------- #763 alimento próprio: quem não acha cadastra nome e os valores da porção do rótulo ----------
const semAcento = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
const meuComNome = (nome: string) => FOODBASE.itens.find((x) => ehProprio(x.key) && semAcento(x.nome) === semAcento(nome));
const CAMPOS_PROPRIO = [["kcal", "Calorias (kcal)"], ["prot", "Proteína (g)"], ["carb", "Carboidrato (g), opcional"], ["gord", "Gordura (g), opcional"]] as const;
type Proprio = { nome: string; kcal: string; prot: string; carb: string; gord: string; g: string };

/** Folha de cadastro e edição. `nome` já preenchido vem do "Não reconheci"; `aoSalvar` refaz a prévia de quem chamou. */
export function abrirProprio(inicial: { nome?: string; key?: string; aoSalvar?: () => void } = {}) {
  const meu = FOODBASE.itens.find((x) => x.key === inicial.key);
  const key = inicial.key ?? `meu-${uid().replace(/[^a-z0-9]/gi, "").toLowerCase().slice(-16)}`;
  const v = meu ? dadosDoProprio(meu) : null, txt = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
  const base: Proprio = v ? { nome: v.nome, kcal: txt(v.kcal), prot: txt(v.prot), carb: txt(v.carb), gord: txt(v.gord), g: txt(v.g) } : { nome: inicial.nome ?? "", kcal: "", prot: "", carb: "", gord: "", g: "" };
  const chave = AJUSTE + key, antes = lerRascunho<{ d: Proprio }>(chave); // #739 recarregou com a folha aberta: o que foi escrito volta
  const d: Proprio = antes?.d ?? { ...base }, voltou = JSON.stringify(d) !== JSON.stringify(base);
  const guardar = () => gravarSeMexeu(chave, { d }, JSON.stringify(d) === JSON.stringify(base));
  function Folha() {
    const [erros, setErros] = useState<Partial<Record<CampoProprio, string>>>({}), [falha, setFalha] = useState(""), [conf, setConf] = useState(false);
    const enviando = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(), campos = useRef<Partial<Record<CampoProprio, HTMLInputElement | null>>>({});
    useEffect(() => () => clearTimeout(timer.current), []);
    const salvar = async () => {
      const n = (s: string) => (s.trim() === "" ? null : num(s) ?? NaN);
      const r = validarProprio({ nome: d.nome, kcal: n(d.kcal), prot: n(d.prot), carb: n(d.carb), gord: n(d.gord), g: n(d.g) });
      setFalha("");
      if (!r.ok) { setErros(r.erros); return campos.current[r.campo]?.focus?.(); }
      setErros({});
      if (enviando.current) return;
      // mesmo nome de um já cadastrado: atualiza aquele (dois itens iguais deixariam a conta ambígua)
      const igual = meuComNome(r.dados.nome), k = meu ? key : igual?.key ?? key;
      if (!meu && !igual && FOODBASE.itens.length >= MAX_ITENS_PESSOAIS) return setFalha(`Até ${MAX_ITENS_PESSOAIS} alimentos na base`);
      enviando.current = true;
      try { if (SERVER) await api("PUT", `/api/food-items/${encodeURIComponent(k)}`, r.dados); }
      catch (e) { enviando.current = false; return setFalha(e instanceof Error && !/fetch|network|offline/i.test(e.message) ? e.message : "Sem conexão: cadastrar precisa de internet. O que você escreveu fica aqui."); }
      FOODBASE.itens = [...FOODBASE.itens.filter((x) => x.key !== k), { ...alimentoProprio(k, r.dados), usos: FOODBASE.itens.find((x) => x.key === k)?.usos ?? 0 }];
      apagarRascunho(chave); commit(); closeSheet(); toast(meu || igual ? "Alimento atualizado" : "Alimento cadastrado · já é reconhecido");
      inicial.aoSalvar?.();
    };
    // dois toques, como no "Apagar" do registro
    const apagar = () => {
      if (!conf) { setConf(true); timer.current = setTimeout(() => setConf(false), 3000); return; }
      voltarAlimento(meu!.key); apagarRascunho(chave); commit(); closeSheet(); toast("Alimento apagado. O que já foi registrado fica.");
    };
    const campo = (k: CampoProprio, label: string, extra: { class?: string; maxLength?: number; placeholder?: string } = {}) => <div>
      <label class="f" for={`pr-${k}`}>{label}</label>
      <input id={`pr-${k}`} ref={(el) => { campos.current[k] = el; }} class={extra.class ?? "input num"} inputMode={k === "nome" ? undefined : "decimal"} enterKeyHint="done" autocomplete="off" maxLength={extra.maxLength} placeholder={extra.placeholder} value={d[k]}
        aria-invalid={erros[k] ? true : undefined} aria-describedby={erros[k] ? `pr-${k}-er` : undefined}
        onInput={(e) => { d[k] = e.currentTarget.value; guardar(); if (erros[k]) setErros((x) => ({ ...x, [k]: undefined })); }} />
      {erros[k] && <p id={`pr-${k}-er`} class="small cm-pr-erro" role="alert">{erros[k]}</p>}
    </div>;
    return <form noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <SheetHead kicker="Base de alimentos" title={meu ? "Editar alimento" : "Cadastrar alimento"} />
      {voltou && <AvisoRascunho oQue="mudanças" onDescartar={closeSheet} />}
      <p class="small sub cm-pr-nota">Copie do rótulo os valores de 1 porção. Vale para os próximos registros.</p>
      {campo("nome", "Nome", { class: "input", maxLength: LIMITE_PROPRIO.nome, placeholder: "Ex.: coxinha" })}
      <div class="grid g2 cm-pr-campos">{CAMPOS_PROPRIO.map(([k, l]) => campo(k, l))}{campo("g", "Peso da porção (g), opcional")}</div>
      {falha && <p class="small cm-pr-erro" role="alert">{falha}</p>}
      <div class="row wrapx cm-pr-acoes">
        <Botao v="pri" type="submit"><Icon id="check" />Salvar</Botao>
        <Botao onClick={closeSheet}>Cancelar</Botao>
        {meu && <Botao v="perigo" onClick={apagar}>{conf ? "Confirmar: apagar" : "Apagar alimento"}</Botao>}
      </div>
    </form>;
  }
  const view = () => <Folha />;
  openSheet(view, () => apagarRascunho(chave));
}

const AJUSTE = "comida:al:";
/** #739 A folha de ajuste que ficou aberta quando a página recarregou volta. Devolve se abriu. */
export function reabrirAjuste(): boolean {
  const key = rascunhosCom(AJUSTE)[0]?.slice(AJUSTE.length);
  if (ehProprio(key)) { abrirProprio({ key }); return true; }
  const meu = FOODBASE.itens.find((x) => x.key === key), a = meu ?? ALIMENTOS_COMUNS.find((x) => x.key === key);
  if (a) abrirAjuste(a, !!meu);
  return !!a;
}

function LinhaAlimento({ a, pessoal }: { a: Alimento & { usos?: number }; pessoal: boolean }) {
  const v = porUnidade(a, a.unidades[0]);
  const proprio = ehProprio(a.key);
  return <Linha alta cls="cm-ali-l" onClick={() => (proprio ? abrirProprio({ key: a.key }) : abrirAjuste(a, pessoal))}
    titulo={<><span class="sr">Ajustar </span>{a.nome}{a.fonte === "usuario" && <span class="sub"> · {proprio ? "cadastrado" : "ajustado"} por você</span>}</>}
    sub={<span class="num">1 {a.unidades[0].nome}: {fmt(v.kcal)} kcal · {f1(v.prot)} g prot{a.unidades[0].semCarb ? "" : ` · ${f1(v.carb)} g carbo`}{a.unidades[0].semGord ? "" : ` · ${f1(v.gord)} g gord`}{pessoal && a.usos ? ` · ${a.usos}×` : ""}<br />{unTxt(a)}</span>} />;
}

export function BaseAlimentos() {
  const meus = FOODBASE.itens, tem = new Set(meus.map((x) => x.key));
  const resto = ALIMENTOS_COMUNS.filter((x) => !tem.has(x.key));
  return <div class="grade-cartoes cm-ali">
    <Cartao tag="section" aria-labelledby="ali-meus">
      <p class="kicker">Base de alimentos</p>
      <h2 id="ali-meus">Seus alimentos</h2>
      <p class="small sub">O que você registra entra aqui e é reconhecido primeiro (“3 ovos e 2 pães”). Ajuste a porção ou os valores: vale para os próximos registros.</p>
      {meus.length === 0 ? <p class="small sub">Nada ainda. Registre uma refeição e os alimentos aparecem aqui.</p>
        : <div class="cm-ali-lista">{meus.map((x) => <LinhaAlimento key={x.key} a={x} pessoal />)}</div>}
      <Botao onClick={() => abrirProprio()}><Icon id="plus" />Cadastrar alimento</Botao>
    </Cartao>
    {resto.length > 0 && <Cartao tag="section" aria-labelledby="ali-comuns">
      <p class="kicker">Comuns</p>
      <h2 id="ali-comuns">Outros {resto.length} alimentos</h2>
      <div class="cm-ali-lista">{resto.map((x) => <LinhaAlimento key={x.key} a={x} pessoal={false} />)}</div>
      <p class="tiny sub">Valores por unidade caseira, da TACO (NEPA/UNICAMP); whey pela média de rótulos.</p>
    </Cartao>}
  </div>;
}
