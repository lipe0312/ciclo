// #375 Consentimentos separados e prova forte do aceite (LGPD art. 8º, § 2º; art. 11, I; art. 33, VIII). Regra pura: o Worker só
// grava e lê. Cada ITEM (termos, aviso de saúde, dados de saúde, transferência internacional, 18+, medição) tem versão,
// obrigatório?, revogável? e efeito de revogar. O aceite é uma linha de INSERÇÃO (nunca UPDATE/DELETE): revogar é outra linha.
// Os textos dos itens novos são RASCUNHO v1 (docs/legal): `vigente: false` = o mecanismo está pronto e DESLIGADO. Publicar =
// ligar `vigente`, pôr a data em `TEXTOS_LEGAIS.publicadoEm` e subir a versão (passo a passo em docs/legal/README.md).
import { CONSENT_VERSAO, MAIOR18_VERSAO } from "./cadastro.ts";

export const ITENS_CONSENT = ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional", "maior18", "medicao_detalhada", "relogio", "relogio_transferencia"] as const;
export type ItemConsent = (typeof ITENS_CONSENT)[number];
/** Controle acionado: onde a pessoa deu o aceite (cadastro, tela de re-aceite, Conta → Privacidade). */
export const CONTROLES_ACEITE = ["cadastro", "reaceite", "privacidade"] as const;
export type ControleAceite = (typeof CONTROLES_ACEITE)[number];
export type DocTextoLegal = "termos" | "privacidade" | "saude" | "medicao";

/** Quem recebe dado fora do Brasil, para o aceite de transferência nomear (docs/legal/operadores.md §3 e §4). */
export interface Operador { nome: string; pais: string; para: string; quando: "sempre" | "se_usar" }
export const OPERADORES_TRANSFERENCIA: readonly Operador[] = [
  { nome: "Cloudflare", pais: "Estados Unidos e outros países onde mantém centros de dados", para: "hospedar o app e guardar a sua conta", quando: "sempre" },
  { nome: "Google", pais: "Estados Unidos e outros países onde opera", para: "entrar com a conta Google", quando: "se_usar" },
  { nome: "Anthropic", pais: "Estados Unidos", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "OpenAI", pais: "Estados Unidos", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "OpenRouter", pais: "Estados Unidos (repassa ao modelo que você escolher)", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "DeepSeek", pais: "China", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "Open Food Facts", pais: "França e Estados Unidos (a conferir)", para: "achar um alimento que a tabela local não tem (recebe só o texto do alimento)", quando: "se_usar" },
  { nome: "OpenStreetMap", pais: "fora do Brasil", para: "buscar academia e mostrar o mapa", quando: "se_usar" },
];

/** Um texto legal por versão. `sha256` é o do arquivo `docs/legal/<doc>.md` (cópia de docs/legal/gerado, conferida por teste);
 *  `publicadoEm` null = rascunho: ainda não vale como prova de aceite. `resumo` = "o que mudou" mostrado no re-aceite. */
export interface TextoLegal { doc: DocTextoLegal; versao: string; sha256: string; publicadoEm: string | null; resumo: readonly string[] }
export const TEXTOS_LEGAIS: readonly TextoLegal[] = [
  {
    doc: "termos", versao: "2026-12-12", sha256: "c6f6a67ffb2d73853d914c8fe741c9405bd285125ba10ff21703f492de8cc10a", publicadoEm: null,
    resumo: [
      "O Myko Health é um piloto gratuito e sem fins financeiros, em fase de teste, só para quem foi convidado e tem 18 anos ou mais.",
      "O app organiza e sugere treino e hábitos a partir do que você informa. Ele não prescreve, não diagnostica e não promete resultado.",
      "O controlador responde pelo dano que a lei não permite excluir: dolo, culpa grave e os seus direitos de consumidor continuam valendo.",
      "Você pode exportar seus dados e apagar a conta quando quiser. Se o piloto acabar, avisamos com 30 dias de antecedência.",
      "Mudou o texto, você aceita de novo antes de continuar. Dúvidas: {{CONTATO}}.",
    ],
  },
  {
    doc: "privacidade", versao: "2026-12-12", sha256: "2d305d66ee167e44432d02a3cf05d937a9dadf5ba7cbe58059a26cf4b5a5d059", publicadoEm: null,
    resumo: [
      "Guardamos o que você informa (cadastro, treino, comida, medidas, dores, exames) só para montar e acompanhar o seu treino. Sem venda, sem anúncio, sem compartilhar com terceiros para outros fins.",
      "Esses dados são de saúde, e a lei os trata como sensíveis: só os usamos com o seu consentimento específico, que você pode retirar.",
      "Usamos a Cloudflare, que guarda dados fora do Brasil; por isso pedimos a sua autorização específica para essa transferência.",
      "Você pode ver, baixar, corrigir e apagar seus dados no app, sem custo. Pelo contato, respondemos em até 15 dias.",
      "Não pedimos CPF, RG, cartão do SUS nem endereço. Contato: {{CONTATO}}.",
    ],
  },
  {
    doc: "saude", versao: "2026-12-12", sha256: "110e0edf64006a852bfc85f96294fad17c0378987085a2fc3a8e9ddabf2f1328", publicadoEm: null,
    resumo: [
      "O Myko Health organiza e sugere treino e hábitos com base no que você informa. Ele não substitui médico nem profissional de Educação Física.",
      "Antes de começar, converse com um médico e com um profissional de Educação Física.",
      "Seu formulário de aptidão (PAR-Q) é uma declaração sua, não uma avaliação do app.",
      "Pare o exercício se sentir dor forte ou que não passa, tontura ou dor no peito, e procure atendimento.",
      "Gestantes, quem tem doença crônica e quem usa medicação devem falar antes com um médico.",
    ],
  },
  {
    doc: "medicao", versao: "2026-12-12", sha256: "34c0f3fad97beebd8f64694f8880beb224bc2b366c356b73cf5040ff08c27a5d", publicadoEm: null,
    resumo: [
      "Só há cookies necessários: o de sessão (continuar logado) e, no login com Google, um temporário de 10 minutos.",
      "A medição padrão é uma contagem agregada que não identifica ninguém (por isso não é dado pessoal).",
      "A medição detalhada é opcional, ligada só se você aceitar, e é pseudonimizada (não é anônima). Dura 90 dias, e retirar o aceite apaga os detalhes.",
      "Não usamos serviço de terceiros de medição, nem anúncio.",
      "Recusar não tira nenhuma função do app.",
    ],
  },
] as const;

export type EfeitoRevogar = "so_le_exporta_apaga" | "nenhum" | "apagar_conta";
export interface DefConsent {
  item: ItemConsent;
  rotulo: string;
  /** Texto legal que o aceite mostra (e de onde vem o hash). null = sem texto próprio (caixa do cadastro ou item previsto). */
  doc: DocTextoLegal | null;
  versao: string;
  /** false = previsto, sem tela: o servidor não pede nem aceita. Liga quando o dono publicar os textos. */
  vigente: boolean;
  obrigatorio: boolean;
  revogavel: boolean;
  /** Versão nova de item obrigatório bloqueia a escrita até aceitar de novo (o 18+ não: só vale no cadastro). */
  reaceita: boolean;
  /** Revogar equivale a parar de usar: pede Face ID recente. */
  faceIdAoRevogar: boolean;
  /** "so_le_exporta_apaga": obrigatório revogado = a conta só lê, exporta e apaga. "apagar_conta": não revoga (só apagando a conta). */
  efeitoRevogar: EfeitoRevogar;
  operadores?: readonly Operador[];
}
export type Catalogo = Record<ItemConsent, DefConsent>;

const VERSAO_RASCUNHO = "2026-12-12";
const base = { vigente: false, obrigatorio: false, revogavel: false, reaceita: false, faceIdAoRevogar: false, efeitoRevogar: "apagar_conta" as EfeitoRevogar };
export const CATALOGO: Catalogo = {
  termos: { ...base, item: "termos", rotulo: "Termos do piloto", doc: "termos", versao: CONSENT_VERSAO.termos, vigente: true, obrigatorio: true, reaceita: true },
  privacidade: { ...base, item: "privacidade", rotulo: "Política de privacidade", doc: "privacidade", versao: CONSENT_VERSAO.privacidade, vigente: true, obrigatorio: true, reaceita: true },
  aviso_saude: { ...base, item: "aviso_saude", rotulo: "Aviso de saúde: li e entendi", doc: "saude", versao: VERSAO_RASCUNHO, obrigatorio: true, reaceita: true },
  saude_dados: { ...base, item: "saude_dados", rotulo: "Tratar meus dados de saúde para organizar meu treino", doc: "privacidade", versao: VERSAO_RASCUNHO,
    obrigatorio: true, revogavel: true, reaceita: true, faceIdAoRevogar: true, efeitoRevogar: "so_le_exporta_apaga" },
  transferencia_internacional: { ...base, item: "transferencia_internacional", rotulo: "Transferência dos meus dados para fora do Brasil", doc: "privacidade", versao: VERSAO_RASCUNHO,
    obrigatorio: true, revogavel: true, reaceita: true, faceIdAoRevogar: true, efeitoRevogar: "so_le_exporta_apaga", operadores: OPERADORES_TRANSFERENCIA },
  maior18: { ...base, item: "maior18", rotulo: "Tenho 18 anos ou mais", doc: null, versao: MAIOR18_VERSAO, vigente: true, obrigatorio: true },
  medicao_detalhada: { ...base, item: "medicao_detalhada", rotulo: "Medição detalhada de uso, para melhorar o app", doc: "medicao", versao: VERSAO_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum" },
  // previstos (sem tela, sem texto): o relógio como fonte de dado e a transferência dele, cada um com o seu aceite
  relogio: { ...base, item: "relogio", rotulo: "Ler dados do meu relógio", doc: null, versao: VERSAO_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum" },
  relogio_transferencia: { ...base, item: "relogio_transferencia", rotulo: "Transferência dos dados do relógio para fora do Brasil", doc: null, versao: VERSAO_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum" },
};

/** O que o cadastro precisa ter aceitado (todos na mesma batch da conta): vigentes e obrigatórios. */
export const itensExigidosNoCadastro = (cat: Catalogo = CATALOGO): ItemConsent[] => ITENS_CONSENT.filter((i) => cat[i].vigente && cat[i].obrigatorio);
const ehItem = (k: string): k is ItemConsent => (ITENS_CONSENT as readonly string[]).includes(k);
const objeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Uma linha do histórico de aceites (em ordem de gravação). */
export interface EventoAceite { item: string; acao: "aceito" | "revogado"; versao: string; em: number; hash?: string | null }
export interface EstadoItem { estado: "nunca" | "aceito" | "revogado"; versao: string | null; aceitoEm: number | null; revogadoEm: number | null }
/** Estado de cada item: vale o ÚLTIMO evento (revogar é linha nova; aceitar de novo volta a valer). Item desconhecido é ignorado. */
export function estadoConsent(eventos: readonly EventoAceite[], _cat: Catalogo = CATALOGO): Record<ItemConsent, EstadoItem> {
  const r = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { estado: "nunca", versao: null, aceitoEm: null, revogadoEm: null } as EstadoItem])) as Record<ItemConsent, EstadoItem>;
  for (const e of eventos) {
    if (!ehItem(e.item)) continue;
    const s = r[e.item];
    if (e.acao === "aceito") { s.estado = "aceito"; s.versao = e.versao; s.aceitoEm = e.em; s.revogadoEm = null; }
    else if (e.acao === "revogado") { s.estado = "revogado"; s.versao = e.versao; s.revogadoEm = e.em; }
  }
  return r;
}
/** Itens vigentes e obrigatórios com re-aceite cujo aceite na versão vigente não existe ou foi revogado. Não vazio = escrita bloqueada
 *  (ler a conta, exportar, apagar e aceitar continuam livres). O 18+ e os opcionais nunca entram. */
export function itensPendentes(eventos: readonly EventoAceite[], cat: Catalogo = CATALOGO): ItemConsent[] {
  const est = estadoConsent(eventos, cat);
  return itensDeReaceite(cat).filter((i) => !(est[i].estado === "aceito" && est[i].versao === cat[i].versao));
}
/** Os itens que, sem aceite na versão vigente, bloqueiam a escrita: vigentes, obrigatórios e com re-aceite. */
export const itensDeReaceite = (cat: Catalogo = CATALOGO): ItemConsent[] => ITENS_CONSENT.filter((i) => cat[i].vigente && cat[i].obrigatorio && cat[i].reaceita);

/** SHA-256 do texto que o aceite mostra, na versão vigente do item. null = sem prova de texto (versão antiga sem hash, rascunho, sem texto). */
export function hashDoItem(item: ItemConsent, cat: Catalogo = CATALOGO, textos: readonly TextoLegal[] = TEXTOS_LEGAIS): string | null {
  const d = cat[item];
  return (d.doc && textos.find((t) => t.doc === d.doc && t.versao === d.versao && t.publicadoEm != null)?.sha256) || null;
}
/** "O que mudou" (5 linhas) do texto vigente do item, para o re-aceite. Vazio se não houver texto publicado dessa versão. */
export function resumoDoQueMudou(item: ItemConsent, cat: Catalogo = CATALOGO, textos: readonly TextoLegal[] = TEXTOS_LEGAIS): string[] {
  const d = cat[item];
  return d.doc ? [...(textos.find((t) => t.doc === d.doc && t.versao === d.versao && t.publicadoEm != null)?.resumo ?? [])] : [];
}

export interface ResultadoAceite { ok: boolean; itens: ItemConsent[]; erros: string[] }
/** Aceite de itens: cada um tem de vir `=== true` (nada de "true", 1, versão, objeto). Um ruim derruba o pedido todo. Só item vigente. */
export function validarAceite(entrada: unknown, cat: Catalogo = CATALOGO): ResultadoAceite {
  if (!objeto(entrada)) return { ok: false, itens: [], erros: ["envie os itens que você aceita"] };
  const chaves = Object.keys(entrada), erros: string[] = [];
  if (!chaves.length) erros.push("nenhum item para aceitar");
  for (const k of chaves) {
    if (!ehItem(k)) erros.push(`item desconhecido: ${k.slice(0, 40)}`);
    else if (entrada[k] !== true) erros.push(`${k}: marque o item de forma explícita`);
    else if (!cat[k].vigente) erros.push(`${k}: ainda não está em vigor`);
  }
  return erros.length ? { ok: false, itens: [], erros } : { ok: true, itens: ITENS_CONSENT.filter((i) => entrada[i] === true), erros };
}

/** Corpo antigo do aceite (app anterior à #375): `aceite: true` ou `{ termos, privacidade }` com a versão vigente, e `maior18: true`.
 *  Vira o mapa item → true. Versão que não é a vigente não vale. O formato novo é `itens: { item: true }`. */
export function aceiteLegado(b: Record<string, unknown>): Partial<Record<ItemConsent, true>> {
  const r: Partial<Record<ItemConsent, true>> = {};
  const a = b.aceite;
  if (a === true) { r.termos = true; r.privacidade = true; }
  else if (objeto(a) || (!("aceite" in b) && ("termos" in b || "privacidade" in b))) {
    const o = objeto(a) ? a : b;
    for (const d of ["termos", "privacidade"] as const) if (o[d] === CONSENT_VERSAO[d]) r[d] = true;
  }
  if (b.maior18 === true) r.maior18 = true;
  return r;
}

/** Cadastro: todos os obrigatórios vigentes têm de estar true (formato novo `itens` ou o legado), senão a conta não nasce.
 *  `itens` devolve o que gravar: os obrigatórios + os opcionais vigentes que a pessoa marcou. */
export function aceiteDoCadastro(b: Record<string, unknown>, cat: Catalogo = CATALOGO): { ok: boolean; itens: ItemConsent[]; faltam: ItemConsent[] } {
  const novos = objeto(b.itens) ? b.itens : {};
  const marcado = (i: ItemConsent) => novos[i] === true || (aceiteLegado(b) as Record<string, unknown>)[i] === true;
  const exigidos = itensExigidosNoCadastro(cat);
  const faltam = exigidos.filter((i) => !marcado(i));
  const itens = ITENS_CONSENT.filter((i) => cat[i].vigente && (exigidos.includes(i) || (!cat[i].obrigatorio && novos[i] === true)) && marcado(i));
  return { ok: !faltam.length, itens, faltam };
}

export interface ResultadoRevogacao { ok: boolean; itens: ItemConsent[]; precisaFaceId: boolean; bloqueia: ItemConsent[]; erros: string[] }
/** Revogar: só item revogável e que está aceito agora (true explícito). `bloqueia` = os que, revogados, deixam a conta só lendo, exportando e apagando. */
export function validarRevogacao(entrada: unknown, estado: Record<ItemConsent, EstadoItem>, cat: Catalogo = CATALOGO): ResultadoRevogacao {
  const falha = (erros: string[]): ResultadoRevogacao => ({ ok: false, itens: [], precisaFaceId: false, bloqueia: [], erros });
  if (!objeto(entrada)) return falha(["envie os itens que você quer revogar"]);
  const chaves = Object.keys(entrada), erros: string[] = [];
  if (!chaves.length) erros.push("nenhum item para revogar");
  for (const k of chaves) {
    if (!ehItem(k)) erros.push(`item desconhecido: ${k.slice(0, 40)}`);
    else if (entrada[k] !== true) erros.push(`${k}: marque o item de forma explícita`);
    else if (!cat[k].revogavel) erros.push(`${k}: só se revoga apagando a conta`);
    else if (estado[k].estado !== "aceito") erros.push(`${k}: não há aceite para revogar`);
  }
  if (erros.length) return falha(erros);
  const itens = ITENS_CONSENT.filter((i) => entrada[i] === true);
  return { ok: true, itens, precisaFaceId: itens.some((i) => cat[i].faceIdAoRevogar), bloqueia: itens.filter((i) => itensDeReaceite(cat).includes(i)), erros: [] };
}
