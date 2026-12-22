// #62 Cadastro por convite e dados da conta: nome, sobrenome, sexo (com "prefiro não dizer") e nascimento (#173: opcionais,
// pedidos nos Primeiros passos; o cadastro exige a confirmação 18+), aceite LGPD versionado, Face ID de novo (ausência longa
// e ações sensíveis), conta nova vazia e iniciais do avatar. Regras puras: o Worker valida com elas e o app mostra com elas.
import { IDADE_MINIMA, OPCIONAIS_PERFIL, perfilVazio } from "./perfil.ts";
import type { PerfilApp, PerfilRascunho } from "./perfil.ts";
import { nomeValido } from "./conta.ts";
import type { ItemConsent } from "./consentimento.ts";

const DIA = 86_400_000;

// ---- sexo (decisão A da #62) ----
export const SEXOS = ["feminino", "masculino", "nao_informado"] as const;
export type Sexo = (typeof SEXOS)[number];
export const SEXO_TEXTO: Record<Sexo, string> = { feminino: "Feminino", masculino: "Masculino", nao_informado: "Prefiro não dizer" };
export const sexoValido = (v: unknown): Sexo | null => (typeof v === "string" && (SEXOS as readonly string[]).includes(v) ? (v as Sexo) : null);

/** Sobrenome: 1–60 caracteres, sem controle, espaços normalizados. null = inválido. */
export function sobrenomeValido(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const n = v.replace(/[\u0000-\u001f\u007f]/g, "").trim().replace(/\s+/g, " ");
  return n.length >= 1 && n.length <= 60 ? n : null;
}

/** E-mail normalizado (minúsculo, sem espaço nas pontas) ou null. */
export function emailValido(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length >= 3 && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}
/** Na prévia pública só o domínio ajuda a lembrar o endereço. A dica não é um e-mail válido para cadastro. */
export function emailMascarado(valor: string | null): string | null {
  const email = emailValido(valor);
  return email ? `… ${email.slice(email.indexOf("@"))}` : null;
}
/** Mesmo e-mail (o do convite e o informado; o do dono e o do secret OWNER_EMAIL)? Vazio nunca confere. */
export function mesmoEmail(a: unknown, b: unknown): boolean {
  const x = emailValido(a), y = emailValido(b);
  return !!x && x === y;
}

/** #204 Dia (AAAA-MM-DD) de um instante em America/Sao_Paulo (UTC−3, sem horário de verão desde 2019): a idade do cadastro e
 *  do Perfil conta por ele, não pelo dia UTC (às 21h UTC−3 o UTC já virou o dia e daria um ano a mais a quem faz aniversário amanhã). */
export const hojeCadastro = (ms: number): string => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Idade em anos completos em `hoje` (AAAA-MM-DD). */
export function idade(nascimento: string, hoje: string): number {
  const [a, m, d] = nascimento.split("-").map(Number), [ha, hm, hd] = hoje.split("-").map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}
/** #316 Nascimento mais recente que ainda tem IDADE_MINIMA em `hoje` (AAAA-MM-DD): o `max` do campo de data. 29/02 vira 28/02. */
export function nascimentoMaximo(hoje: string): string {
  const [a, m, d] = hoje.split("-").map(Number), ano = a - IDADE_MINIMA;
  const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return `${String(ano).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}
export type Campo<T> ={ ok: true; valor: T } | { ok: false; erro: string };
/** Nascimento opcional: vazio = não informado; senão AAAA-MM-DD de verdade e idade de 18 (#204) a 110 anos. */
export function nascimentoValido(v: unknown, hoje: string): Campo<string | null> {
  if (v == null || v === "") return { ok: true, valor: null };
  const m = typeof v === "string" ? ISO.exec(v) : null;
  const dt = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!m || !dt || dt.getUTCFullYear() !== +m[1] || dt.getUTCMonth() !== +m[2] - 1 || dt.getUTCDate() !== +m[3]) return { ok: false, erro: "nascimento deve ser uma data AAAA-MM-DD" };
  const anos = idade(v as string, hoje);
  return anos >= IDADE_MINIMA && anos <= 110 ? { ok: true, valor: v as string } : { ok: false, erro: `nascimento: idade de ${IDADE_MINIMA} a 110 anos` };
}

/** #316 Por que o nascimento foi recusado, sem depender do texto do erro: "menor" = abaixo de IDADE_MINIMA; "data" = formato,
 *  data inexistente, futuro ou mais de 110 anos. null = vale (ou vazio). */
export function recusaNascimento(v: unknown, hoje: string): "menor" | "data" | null {
  if (nascimentoValido(v, hoje).ok) return null;
  return typeof v === "string" && ISO.test(v) && v <= hoje && idade(v, hoje) < IDADE_MINIMA ? "menor" : "data";
}

/** `aceites` (#375): os itens de consentimento que a pessoa marcou no cadastro; o fim da cerimônia grava exatamente estes, na mesma batch da conta. */
export interface Cadastro { nome: string; sobrenome: string; sexo: Sexo | null; nascimento: string | null; aceites?: ItemConsent[] }
export const ERRO_MAIOR18 = "confirme que você tem 18 anos ou mais";
/** Cadastro enxuto (#173) do "Crie sua conta no Ciclo" (o mesmo vale para o setup do dono): nome, sobrenome e a caixa
 *  "Tenho 18 anos ou mais" (`maior18: true`, só o booleano). Sexo e nascimento saíram (os Primeiros passos pedem se faltarem);
 *  se vierem (app antigo), valem com a mesma validação e vazio = não informado. */
export function validarCadastro(b: Record<string, unknown>, hoje: string): { ok: boolean; valor: Cadastro | null; erros: string[] } {
  const erros: string[] = [];
  const nome = nomeValido(b.nome); if (!nome) erros.push("nome de 1 a 40 letras");
  const sobrenome = sobrenomeValido(b.sobrenome); if (!sobrenome) erros.push("sobrenome de 1 a 60 letras");
  const semSexo = b.sexo == null || b.sexo === "";
  const sexo = semSexo ? null : sexoValido(b.sexo); if (!semSexo && !sexo) erros.push("sexo: feminino, masculino ou prefiro não dizer");
  const nasc = nascimentoValido(b.nascimento, hoje); if (!nasc.ok) erros.push(nasc.erro);
  if (b.maior18 !== true) erros.push(ERRO_MAIOR18);
  return erros.length ? { ok: false, valor: null, erros } : { ok: true, valor: { nome: nome!, sobrenome: sobrenome!, sexo, nascimento: nasc.ok ? nasc.valor : null }, erros };
}

/** #204 O cadastro guardado no início da cerimônia (passkey ou Google) ainda vale no fim? Confere de novo a idade: um cadastro
 *  começado com outra regra (ou noutro dia) não cria conta com nascimento fora da faixa. */
export function cadastroAindaValido(cad: Cadastro | null | undefined, hoje: string): boolean {
  return !!cad && nascimentoValido(cad.nascimento, hoje).ok;
}

export interface PerfilConta { nome?: string; sobrenome?: string; sexo?: Sexo; nascimento?: string | null; alturaCm?: number | null; pesoKg?: number | null }
/** Conta → Perfil: patch parcial. Nome, sobrenome e sexo não podem ficar vazios; nascimento, altura e peso aceitam null (apagar). */
export function validarPerfilConta(b: Record<string, unknown>, hoje: string): { ok: boolean; valor: PerfilConta; erros: string[] } {
  const erros: string[] = [], valor: PerfilConta = {};
  const tem = (k: string) => Object.prototype.hasOwnProperty.call(b, k);
  if (tem("nome")) { const v = nomeValido(b.nome); if (v) valor.nome = v; else erros.push("nome de 1 a 40 letras"); }
  if (tem("sobrenome")) { const v = sobrenomeValido(b.sobrenome); if (v) valor.sobrenome = v; else erros.push("sobrenome de 1 a 60 letras"); }
  // #173: sexo "" = não mexer (conta criada sem sexo); null ou valor fora da lista = erro (sexo salvo não fica vazio)
  if (tem("sexo") && b.sexo !== "") { const v = sexoValido(b.sexo); if (v) valor.sexo = v; else erros.push("sexo: feminino, masculino ou prefiro não dizer"); }
  if (tem("nascimento")) { const v = nascimentoValido(b.nascimento, hoje); if (v.ok) valor.nascimento = v.valor; else erros.push(v.erro); }
  const numero = (k: "alturaCm" | "pesoKg", lo: number, hi: number, inteiro: boolean) => {
    if (!tem(k)) return;
    const v = b[k];
    if (v === null) { valor[k] = null; return; }
    if (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi && (!inteiro || Number.isInteger(v))) valor[k] = inteiro ? v : Math.round(v * 10) / 10;
    else erros.push(`${k === "alturaCm" ? "altura" : "peso"} fora de ${lo}..${hi}`);
  };
  numero("alturaCm", 100, 250, true);
  numero("pesoKg", 25, 350, false);
  return { ok: !erros.length, valor, erros };
}

/** #204 Conta → Perfil: só os campos que mudaram em relação ao salvo vão no PATCH. Assim um dado salvo com uma regra antiga (ex.:
 *  nascimento de 17 anos) não impede de corrigir outro campo; mudar o próprio campo continua validado. */
export function perfilAlterado<T extends Record<string, unknown>>(salvo: T, atual: T): Partial<T> {
  const r: Partial<T> = {};
  for (const k of Object.keys(atual) as (keyof T)[]) if (JSON.stringify(atual[k] ?? null) !== JSON.stringify(salvo[k] ?? null)) r[k] = atual[k];
  return r;
}

// ---- #622 correção de erro (LGPD art. 18, III): "era um erro" troca o valor errado também nas cópias do perfil de treino ----
export type CampoCopiado = "weightKg" | "heightCm" | "age";
/** `de`: o valor errado nas cópias; `para`: o certo, ou null = tirar (apagado, ou fora da faixa do perfil de treino). */
export interface TrocaCopia { campo: CampoCopiado; de: number; para: number | null }
type ValoresDaConta = Partial<Pick<PerfilConta, "pesoKg" | "alturaCm" | "nascimento">>;
const COPIADOS = [["pesoKg", "o peso"], ["alturaCm", "a altura"], ["nascimento", "o nascimento"]] as const;
const naFaixa = (v: number | null | undefined, lo: number, hi: number) => (v != null && v >= lo && v <= hi ? v : null);
const mudouValor = (salvo: ValoresDaConta, novo: Record<string, unknown>, k: keyof ValoresDaConta) =>
  Object.prototype.hasOwnProperty.call(novo, k) && salvo[k] != null && (novo[k] ?? null) !== salvo[k];

/** Peso, altura e nascimento que já tinham valor e ganham OUTRO (o nome que a tela usa): só aí ela pergunta "era um erro?".
 *  Apagar o campo não é correção: segue sem pergunta. */
export function camposComValorAntigo(salvo: object, novo: object): string[] {
  const n = novo as Record<string, unknown>;
  return COPIADOS.filter(([k]) => mudouValor(salvo as ValoresDaConta, n, k) && n[k] != null).map(([, nome]) => nome);
}

/** Conta → Perfil. O perfil de treino guarda idade, não nascimento: a errada é a que o nascimento errado dava em cada dia de
 *  `dias` (AAAA-MM-DD das versões do histórico e hoje). Idade digitada à mão que não bate com essa conta fica como está. */
export function trocasDaConta(antes: ValoresDaConta, depois: PerfilConta, dias: readonly string[]): TrocaCopia[] {
  const d = depois as Record<string, unknown>, trocas: TrocaCopia[] = [];
  if (mudouValor(antes, d, "pesoKg")) trocas.push({ campo: "weightKg", de: antes.pesoKg!, para: naFaixa(depois.pesoKg, 30, 250) });
  if (mudouValor(antes, d, "alturaCm")) trocas.push({ campo: "heightCm", de: antes.alturaCm!, para: naFaixa(depois.alturaCm, 120, 230) });
  if (mudouValor(antes, d, "nascimento")) {
    const vistas = new Set<number>();
    for (const dia of [...new Set(dias)].sort()) {
      const de = idade(antes.nascimento!, dia);
      if (vistas.has(de)) continue;
      vistas.add(de);
      const para = depois.nascimento ? naFaixa(idade(depois.nascimento, dia), IDADE_MINIMA, 90) : null;
      if (para !== de) trocas.push({ campo: "age", de, para });
    }
  }
  return trocas;
}

/** Patch do perfil de treino (MCP): o que de fato muda de peso, altura e idade. Campo não respondido (null) não é troca. */
export function trocasDoPerfil(atual: Record<string, unknown> | null | undefined, patch: unknown): TrocaCopia[] {
  const p = obj(patch);
  return (["weightKg", "heightCm", "age"] as const).flatMap((campo) => {
    const de = atual?.[campo], para = p[campo];
    return typeof de === "number" && typeof para === "number" && de !== para ? [{ campo, de, para }] : [];
  });
}

// ---- aceite LGPD (consent versionado) ----
export const CONSENT_DOCS = ["termos", "privacidade"] as const;
export type DocLegal = (typeof CONSENT_DOCS)[number];
/** Versão vigente de cada documento. Mudou o texto de forma relevante = nova data aqui → todos aceitam de novo antes de usar. */
export const CONSENT_VERSAO: Record<DocLegal, string> = { termos: "2026-11-14", privacidade: "2026-11-14" };
/** Documentos cuja versão vigente a pessoa ainda não aceitou. */
export function consentPendente(aceitos: { doc: string; versao: string }[], atual: Record<DocLegal, string> = CONSENT_VERSAO): DocLegal[] {
  return CONSENT_DOCS.filter((d) => !aceitos.some((a) => a.doc === d && a.versao === atual[d]));
}
/** #204 A caixa "Tenho 18 anos ou mais" do cadastro fica registrada na `consent` (doc `maior18`, versão do texto e data) e sai no
 *  export. Só o cadastro grava: não entra no `consentPendente` (conta antiga sem a linha não é barrada nem pede de novo). */
export const MAIOR18_VERSAO = "2026-12-10";
/** O que o cadastro grava na `consent`: termos, privacidade e a confirmação 18+. */
export const CONSENT_CADASTRO = [...CONSENT_DOCS, "maior18"] as const;
export type DocConsent = (typeof CONSENT_CADASTRO)[number];
export const VERSAO_DOC: Record<DocConsent, string> = { ...CONSENT_VERSAO, maior18: MAIOR18_VERSAO };

// ---- Face ID de novo ----
/** App fechado por mais de 7 dias: pede o Face ID de novo, sem deslogar. */
export const REAUTH_AUSENCIA_MS = 7 * DIA;
/** Ação sensível (chave do Chat, convidar, apagar conta, códigos de recuperação, sair de todos): Face ID nos últimos 5 min. */
export const REAUTH_SENSIVEL_MS = 5 * 60_000;
export const precisaFaceId = (s: { lastSeenAt: number | null; createdAt: number }, now: number) => now - (s.lastSeenAt ?? s.createdAt) > REAUTH_AUSENCIA_MS;
/** `janelaMs` (#138): as ações que aumentam risco no cofre de chaves usam uma janela mais curta (60 s). */
export const faceIdRecente = (reauthAt: number | null | undefined, now: number, janelaMs = REAUTH_SENSIVEL_MS) =>
  reauthAt != null && reauthAt <= now + 60_000 && now - reauthAt <= janelaMs;

// ---- conta nova = vazia ----
/** O que uma conta recém-criada pode ter além da linha em `user`: credenciais, a sessão do cadastro e o aceite. Nada de seed. */
export const TABELAS_CONTA_NOVA = ["passkeys", "sessions", "recovery_codes", "consent"] as const;
/** Tabelas (por contagem de linhas da conta) que deveriam estar vazias e não estão. */
export function contaNovaVazia(contagem: Record<string, number>, permitidas: readonly string[] = TABELAS_CONTA_NOVA): string[] {
  return Object.keys(contagem).filter((t) => contagem[t] > 0 && !permitidas.includes(t)).sort();
}

/** #71 O que o cadastro já sabe para o perfil de treino (sexo, idade, altura, peso), quando a pessoa informou. Nada do DEFAULT_PROFILE.
 *  Nos Primeiros passos isto aparece como SUGESTÃO ("Usar do cadastro"), nunca como resposta já marcada. */
export function perfilContaNova(conta: { sexo?: string | null; nascimento?: string | null; alturaCm?: number | null; pesoKg?: number | null }, hoje: string): PerfilRascunho {
  const p: PerfilRascunho = {};
  if (conta.sexo === "feminino") p.sex = "f"; else if (conta.sexo === "masculino") p.sex = "m";
  if (conta.nascimento && nascimentoValido(conta.nascimento, hoje).ok) p.age = idade(conta.nascimento, hoje);
  if (conta.alturaCm) p.heightCm = conta.alturaCm;
  if (conta.pesoKg) p.weightKg = conta.pesoKg;
  return p;
}

const obj = (v: unknown): Record<string, any> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, any>) : {});
/**
 * #71 O perfil que o app usa: vazio (sem resposta marcada) + o que está salvo no servidor. Substitui o `{ ...DEFAULT_PROFILE, ...salvo }`
 * antigo, que misturava o padrão do dono com os dados da pessoa. O cadastro não entra aqui (é sugestão: `perfilContaNova`).
 */
export function montarPerfilApp(salvo: Record<string, unknown> | null | undefined): PerfilApp {
  const base = perfilVazio() as Record<string, any>;
  const s = obj(salvo);
  for (const k of Object.keys(s)) {
    if (s[k] == null || !(k in base)) continue;
    if (k === "goal") base.goal = { ...base.goal, ...obj(s.goal), metrics: { ...base.goal.metrics, ...obj(obj(s.goal).metrics) } };
    else if (["diet", "mobility", "meta", "prefs", "pinned", "dayGym", "tiers"].includes(k)) base[k] = { ...base[k], ...obj(s[k]) };
    else if (Array.isArray(base[k]) !== Array.isArray(s[k])) continue;
    else base[k] = structuredClone(s[k]);
  }
  for (const [k, forma] of Object.entries(OPCIONAIS_PERFIL)) {
    const valor = s[k];
    if (valor != null && typeof valor === "object" && Array.isArray(valor) === (forma === "lista")) base[k] = structuredClone(valor);
  }
  return base as PerfilApp;
}

/** Iniciais do avatar: primeira letra do nome e do sobrenome (ou das duas primeiras palavras do nome). */
export function iniciais(nome: string | null | undefined, sobrenome?: string | null): string {
  const partes = [...(nome ?? "").trim().split(/\s+/), ...(sobrenome ?? "").trim().split(/\s+/)].filter(Boolean);
  const pega = sobrenome?.trim() ? [partes[0], (sobrenome ?? "").trim()] : partes.slice(0, 2);
  const s = pega.filter(Boolean).map((p) => [...p][0].toUpperCase()).join("");
  return s || "?";
}
