// #622 Correção de erro (LGPD art. 18, III e VI): "era um erro" troca o valor errado nas cópias do perfil de treino e do histórico;
// apagar o dado do cadastro pode apagar as cópias. Aqui só a regra (o que muda em qual linha); o SQL é do Worker. TS puro.
import { idade } from "./cadastro.ts";
import type { PerfilConta } from "./cadastro.ts";
import { IDADE_MINIMA } from "./perfil.ts";

export const CAMPOS_ERRO = ["peso", "altura", "nascimento"] as const;
export type CampoErro = (typeof CAMPOS_ERRO)[number];
/** O nome do campo no perfil de treino (lá o nascimento vira idade). */
export const CAMPO_DO_PERFIL = { peso: "weightKg", altura: "heightCm", nascimento: "age" } as const;
const CAMPO_DA_CONTA = { peso: "pesoKg", altura: "alturaCm", nascimento: "nascimento" } as const;
export type CampoCopiado = (typeof CAMPO_DO_PERFIL)[CampoErro];
export const NOME_DO_CAMPO: Record<CampoErro, string> = { peso: "o peso", altura: "a altura", nascimento: "o nascimento" };
type ValoresDaConta = Partial<Pick<PerfilConta, "pesoKg" | "alturaCm" | "nascimento">>;

/** O que a pessoa (ou a IA) pediu. `erro`: o valor antigo estava errado. `apagar`: tirar as cópias do campo apagado.
 *  `errado`: o valor errado informado (o primeiro) e, se a edição passou por outros antes de chegar no certo, eles também. */
export interface PedidoErro { erro: CampoErro[]; apagar: CampoErro[]; errado: Partial<Record<CampoErro, (number | string)[]>> }
/** Um toque do stepper por valor: do maior peso ao menor, de meio em meio quilo, cabe. */
const MAX_CAMINHO = 500;
export const SEM_CORRECAO: PedidoErro = { erro: [], apagar: [], errado: {} };

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const tem = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const lista = (v: unknown): CampoErro[] | null => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > CAMPOS_ERRO.length || new Set(v).size !== v.length) return null;
  return v.every((x) => (CAMPOS_ERRO as readonly unknown[]).includes(x)) ? (v as CampoErro[]) : null;
};
/** Na conta o nascimento é data; no perfil de treino é a idade (número). */
export function lerPedidoDeCorrecao(b: { eraErro?: unknown; apagarCopias?: unknown; valorErrado?: unknown }, origem: "conta" | "perfil"):
  { ok: true; pedido: PedidoErro } | { ok: false; erro: string } {
  const erro = lista(b.eraErro), apagar = lista(b.apagarCopias);
  if (!erro) return { ok: false, erro: "eraErro: lista sem repetir com peso, altura ou nascimento" };
  if (!apagar) return { ok: false, erro: "apagarCopias: lista sem repetir com peso, altura ou nascimento" };
  const errado: PedidoErro["errado"] = {};
  if (b.valorErrado !== undefined) {
    const v = obj(b.valorErrado);
    if (v !== b.valorErrado) return { ok: false, erro: "valorErrado deve ser um objeto" };
    for (const k of Object.keys(v)) {
      const campo = (erro as string[]).includes(k) ? (k as CampoErro) : null;
      if (!campo) return { ok: false, erro: "valorErrado: só campos que estão em eraErro" };
      const xs = Array.isArray(v[k]) ? (v[k] as unknown[]) : [v[k]];
      const data = campo === "nascimento" && origem === "conta";
      if (!xs.length || xs.length > MAX_CAMINHO || !xs.every((x) => (data ? typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) : typeof x === "number" && Number.isFinite(x))))
        return { ok: false, erro: `valorErrado.${campo} inválido` };
      // #565/#635 no perfil de treino o "nascimento" é a idade: a de menor (conta antiga pode ter no histórico) é aceita e descartada
      // aqui, então não volta na resposta nem é guardada; o plano já a trata como erro
      const fica = campo === "nascimento" && !data ? (xs as number[]).filter((x) => x >= IDADE_MINIMA) : (xs as (number | string)[]);
      if (fica.length) errado[campo] = fica;
    }
  }
  return { ok: true, pedido: { erro, apagar, errado } };
}

/** Uma correção por campo do perfil de treino. `para` null = tirar. `nascimento`: a idade é calculada linha a linha. `todas`: apagar. */
export interface Correcao { campo: CampoCopiado; para: number | null; de?: number; passou?: number[]; nascimento?: { errado: string; certo: string | null }; todas?: true }
const FAIXA = { weightKg: [30, 250], heightCm: [120, 230], age: [IDADE_MINIMA, 90] } as const;
const naFaixa = (campo: CampoCopiado, v: number | null) => (v != null && v >= FAIXA[campo][0] && v <= FAIXA[campo][1] ? v : null);

/** Conta → Perfil. O valor errado é o informado ou o que o cadastro tinha antes desta mudança. */
export function correcoesDaConta(antes: ValoresDaConta, depois: PerfilConta, p: PedidoErro): Correcao[] {
  const novo = (c: CampoErro) => {
    const k = CAMPO_DA_CONTA[c];
    return (tem(depois, k) ? depois[k] : antes[k]) ?? null;
  };
  const out: Correcao[] = [];
  for (const c of p.erro) {
    if (p.apagar.includes(c)) continue;
    const k = CAMPO_DA_CONTA[c], campo = CAMPO_DO_PERFIL[c], certo = novo(c);
    const de = p.errado[c]?.[0] ?? (tem(depois, k) && antes[k] != null && (depois[k] ?? null) !== antes[k] ? antes[k]! : null);
    if (de == null || de === certo) continue;
    if (c === "nascimento") out.push({ campo, para: null, nascimento: { errado: de as string, certo: certo as string | null } });
    else out.push({ campo, de: de as number, passou: (p.errado[c]?.slice(1) ?? []) as number[], para: naFaixa(campo, certo as number | null) });
  }
  // apagar as cópias só vale com o dado fora do cadastro
  for (const c of p.apagar) if (novo(c) == null) out.push({ campo: CAMPO_DO_PERFIL[c], para: null, todas: true });
  return out;
}

/** PUT/PATCH /api/profile e MCP. `novo`: o perfil depois do patch (quem não muda é o valor certo atual). */
export function correcoesDoPerfil(atual: Record<string, unknown> | null | undefined, novo: Record<string, unknown>, p: PedidoErro): Correcao[] {
  return p.erro.flatMap((c): Correcao[] => {
    const campo = CAMPO_DO_PERFIL[c], antes = atual?.[campo];
    let para = numero(novo[campo]);
    const de = (p.errado[c]?.[0] as number | undefined) ?? (typeof antes === "number" && antes !== para ? antes : undefined);
    const passou = (p.errado[c]?.slice(1) ?? []) as number[];
    if (campo !== "age") return de === undefined || de === para ? [] : [{ campo, de, passou, para }];
    // #635 a idade sempre entra no plano (a de menor antiga é erro, com ou sem `de`); de menor nunca é gravada nem devolvida
    if (deMenor(para)) para = null;
    return [{ campo, ...(de === undefined || de === para || deMenor(de) ? {} : { de }), passou, para }];
  });
}

const numero = (v: unknown) => (typeof v === "number" ? v : null);
const deMenor = (idade: number | null) => idade != null && idade < IDADE_MINIMA;
const COPIADOS: readonly CampoCopiado[] = Object.values(CAMPO_DO_PERFIL);

/** #630 Campo que não foi gravado: a pessoa mudou `de` para `digitado`, mas o salvo já era outro (`salvo`), ou o campo foi
 *  corrigido depois desta escrita. Sem `de`: app antigo. */
export interface Conflito { campo: CampoCopiado; digitado: number | null; salvo: number | null; de?: number | null }

/** #630 Peso, altura e idade são escrita condicional, campo a campo: grava se o salvo ainda é o `de` (o que o aparelho ou o Claude
 *  tinha antes de mudar) ou se já é o novo; o resto da escrita vale. Sem `de` (app antigo ou fila anterior) só preenche campo vazio.
 *  Campo que a pessoa não mudou (`digitado` = `de`) não vira conflito, salvo em `sempre` ("era um erro", que mexe no histórico).
 *  `inteiro`: PUT do perfil todo, em que campo ausente seria apagado. Idade de menor salva conta como vazia: nunca volta.
 *  `corrigidos`: campos corrigidos depois que esta escrita foi feita (fila). O salvo pode ter voltado a ser igual ao `de`
 *  (90 → 200 → 90), então `de` não basta: só passa o que já é igual ao salvo. */
export function conferirCampos(patch: unknown, atual: Record<string, unknown> | null | undefined, de: unknown, inteiro: boolean, sempre: readonly CampoCopiado[] = [], corrigidos: readonly CampoCopiado[] = []):
  { patch: unknown; conflitos: Conflito[] } {
  const conflitos: Conflito[] = [];
  if (obj(patch) !== patch) return { patch, conflitos };
  const out: Record<string, unknown> = { ...obj(patch) };
  for (const campo of COPIADOS) {
    const bruto = numero(atual?.[campo]), salvo = campo === "age" && deMenor(bruto) ? null : bruto;
    const digitado = out[campo] ?? null;
    if (!tem(out, campo)) { if (inteiro && salvo !== null) out[campo] = salvo; continue; }
    if (digitado === salvo || (digitado !== null && typeof digitado !== "number")) continue; // o tipo errado é da validação
    const antes = de === undefined ? undefined : numero(obj(de)[campo]);
    if (!corrigidos.includes(campo) && (antes === undefined ? salvo === null : antes === salvo)) continue;
    delete out[campo];
    if (inteiro && salvo !== null) out[campo] = salvo;
    if (antes !== digitado || sempre.includes(campo)) conflitos.push({ campo, digitado, salvo, ...(antes === undefined ? {} : { de: campo === "age" && deMenor(antes) ? null : antes }) });
  }
  return { patch: out, conflitos };
}

/** #772 Campos que vieram na escrita, não valeram e não pedem escolha (a pessoa não os mudou): o aparelho está com um valor velho e relê. */
export const naoGravados = (patch: unknown, gravado: Record<string, unknown>, conflitos: readonly Conflito[]): CampoCopiado[] =>
  COPIADOS.filter((c) => tem(obj(patch), c) && (obj(patch)[c] ?? null) !== (gravado[c] ?? null) && !conflitos.some((x) => x.campo === c));

/** Uma versão do perfil de treino no histórico (ordem cronológica), só com o que se corrige. `dia`: o de São Paulo. */
export interface LinhaCopia { id: number; dia: string; weightKg?: number | null; heightCm?: number | null; age?: number | null }
export interface PlanoCopias {
  linhas: { campo: CampoCopiado; para: number | null; ids: number[] }[];
  atual: { campo: CampoCopiado; para: number | null }[];
  /** quantas cópias mudam de fato (versões do histórico e o perfil atual, por campo) */
  copias: number;
}

/** O trecho contíguo mais recente com o valor errado (LIMITE de propósito: o mesmo valor num trecho anterior pode ter sido real).
 *  `passagem`: valores por onde a edição passou depois do errado; o trecho segue por eles e começa no errado mais antigo (passagem
 *  anterior a ele pode ter sido real). */
function trecho(n: number, errado: (i: number) => boolean, passagem: (i: number) => boolean): number[] {
  let i = n - 1;
  while (i >= 0 && !errado(i) && !passagem(i)) i--;
  const out: number[] = [];
  let ate = 0;
  while (i >= 0 && (errado(i) || passagem(i))) { if (errado(i)) ate = out.length + 1; out.push(i--); }
  return ate ? out.slice(0, ate) : out;
}

export function planoDeCorrecao(linhas: readonly LinhaCopia[], atual: Omit<LinhaCopia, "id" | "dia"> | null, correcoes: readonly Correcao[], hoje: string): PlanoCopias {
  const plano: PlanoCopias = { linhas: [], atual: [], copias: 0 };
  for (const c of correcoes) {
    const valor = (i: number) => linhas[i]![c.campo] ?? null, agora = atual?.[c.campo] ?? null;
    const grupos = new Map<number | null, number[]>(), feitas = new Set<number>();
    const troca = (i: number, para: number | null) => {
      if (feitas.has(i) || para === valor(i)) return;
      feitas.add(i);
      grupos.set(para, [...(grupos.get(para) ?? []), linhas[i]!.id]);
      plano.copias++;
    };
    let novoAtual: number | null | undefined;
    if (c.todas) {
      linhas.forEach((_, i) => troca(i, null));
      novoAtual = null;
    } else if (c.nascimento) {
      const { errado, certo } = c.nascimento;
      const idadeCerta = (dia: string) => (certo ? naFaixa("age", idade(certo, dia)) : null);
      // a idade guardada é a do dia em que foi preenchida e segue igual nas versões seguintes
      const veioDoErro: boolean[] = [];
      linhas.forEach((l, i) => veioDoErro.push(valor(i) != null && (valor(i) === idade(errado, l.dia) || (i > 0 && veioDoErro[i - 1]! && valor(i) === valor(i - 1)))));
      const t = trecho(linhas.length, (i) => veioDoErro[i]!, () => false);
      for (const i of [...t].reverse()) troca(i, idadeCerta(linhas[i]!.dia));
      const copiaDaUltima = t.includes(linhas.length - 1) && agora === valor(linhas.length - 1);
      if (agora != null && (agora === idade(errado, hoje) || copiaDaUltima)) novoAtual = idadeCerta(hoje);
    } else {
      const passou = new Set(c.passou ?? []);
      const t = trecho(linhas.length, (i) => valor(i) === c.de, (i) => passou.has(valor(i) as number));
      for (const i of t.reverse()) troca(i, c.para);
      if (agora != null && (agora === c.de || passou.has(agora))) novoAtual = c.para;
    }
    // #635 idade de menor antiga (conta que hoje é de adulto) é erro onde estiver, não só no trecho
    if (c.campo === "age" && !c.todas) {
      const certa = (dia: string) => (c.nascimento ? (c.nascimento.certo ? naFaixa("age", idade(c.nascimento.certo, dia)) : null) : c.para);
      linhas.forEach((l, i) => { if (deMenor(valor(i))) troca(i, certa(l.dia)); });
      if (deMenor(agora)) novoAtual = certa(hoje);
    }
    for (const [para, ids] of grupos) plano.linhas.push({ campo: c.campo, para, ids });
    if (novoAtual !== undefined && novoAtual !== agora) { plano.atual.push({ campo: c.campo, para: novoAtual }); plano.copias++; }
  }
  return plano;
}

/** A tela: por campo que já tinha valor no cadastro, pergunta se o antigo era erro (trocou) ou se tira as cópias (apagou). */
export function camposAPerguntar(salvo: object, novo: object): { campo: CampoErro; tipo: "erro" | "apagar" }[] {
  const s = salvo as ValoresDaConta, n = novo as Record<string, unknown>;
  return CAMPOS_ERRO.flatMap((campo) => {
    const k = CAMPO_DA_CONTA[campo];
    if (!tem(n, k) || s[k] == null || (n[k] ?? null) === s[k]) return [];
    return [{ campo, tipo: n[k] == null ? "apagar" as const : "erro" as const }];
  });
}
