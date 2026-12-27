// Base de alimentos (#43): os seus (mais usados primeiro) e os 30 comuns, com unidade caseira. Ajustar vale para os próximos registros.
import { ALIMENTOS_COMUNS, dePorUnidade, porUnidade } from "@ciclo/core";
import type { Alimento } from "@ciclo/core";
import { commit } from "../../lib/store/index.ts";
import { FOODBASE, salvarAlimento, voltarAlimento } from "../../lib/store/regras.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { fmt } from "../../lib/util.ts";
import { assinatura } from "@ciclo/core";
import { apagarRascunho, gravarSeMexeu, lerRascunho, rascunhosCom } from "../../lib/store/rascunhos.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";

const num = (s: string) => { const n = Number(s.replace(",", ".")); return s.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null; };
const f1 = (n: number) => fmt(n, Number.isInteger(n) ? 0 : 1);
const unTxt = (a: Alimento) => a.unidades.map((u) => `1 ${u.nome} = ${f1(u.g)} g`).join(" · ");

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

const AJUSTE = "comida:al:";
/** #739 A folha de ajuste que ficou aberta quando a página recarregou volta. Devolve se abriu. */
export function reabrirAjuste(): boolean {
  const key = rascunhosCom(AJUSTE)[0]?.slice(AJUSTE.length);
  const meu = FOODBASE.itens.find((x) => x.key === key), a = meu ?? ALIMENTOS_COMUNS.find((x) => x.key === key);
  if (a) abrirAjuste(a, !!meu);
  return !!a;
}

function LinhaAlimento({ a, pessoal }: { a: Alimento & { usos?: number }; pessoal: boolean }) {
  const v = porUnidade(a, a.unidades[0]);
  return <Linha alta cls="cm-ali-l" onClick={() => abrirAjuste(a, pessoal)}
    titulo={<><span class="sr">Ajustar </span>{a.nome}{a.fonte === "usuario" && <span class="sub"> · ajustado por você</span>}</>}
    sub={<span class="num">1 {a.unidades[0].nome}: {fmt(v.kcal)} kcal · {f1(v.prot)} g prot · {f1(v.carb)} g carbo · {f1(v.gord)} g gord{pessoal && a.usos ? ` · ${a.usos}×` : ""}<br />{unTxt(a)}</span>} />;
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
    </Cartao>
    {resto.length > 0 && <Cartao tag="section" aria-labelledby="ali-comuns">
      <p class="kicker">Comuns</p>
      <h2 id="ali-comuns">Outros {resto.length} alimentos</h2>
      <div class="cm-ali-lista">{resto.map((x) => <LinhaAlimento key={x.key} a={x} pessoal={false} />)}</div>
      <p class="tiny sub">Valores por unidade caseira, da TACO (NEPA/UNICAMP); whey pela média de rótulos.</p>
    </Cartao>}
  </div>;
}
