// #375 Consentimentos separados e prova forte do aceite (LGPD art. 8º, § 2º; art. 11, I; art. 33, VIII). Regra pura: o Worker só
// grava e lê. Cada ITEM (termos, aviso de saúde, dados de saúde, transferência internacional, 18+, medição) tem versão,
// obrigatório?, revogável? e efeito de revogar. O aceite é uma linha de INSERÇÃO (nunca UPDATE/DELETE): revogar é outra linha.
// Os textos dos itens novos são RASCUNHO v1 (docs/legal): `vigente: false` = o mecanismo está pronto e DESLIGADO. Publicar =
// ligar `vigente`, pôr a data em `TEXTOS_LEGAIS.publicadoEm` e subir a versão (passo a passo em docs/legal/README.md).
import { ENVIO_GOOGLE, OPERADOR_GOOGLE } from "./aviso-google.ts";
import { DADOS_SAUDE_IA } from "./dados-ia.ts";
import { CONSENT_VERSAO, MAIOR18_VERSAO } from "./cadastro.ts";
import { sha256Hex } from "./sha256.ts";

export const ITENS_CONSENT = ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional", "transferencia_google", "transferencia_ia", "transferencia_off", "transferencia_osm", "maior18", "medicao_detalhada", "relogio", "relogio_transferencia", "transferencia_app_openai", "transferencia_app_anthropic", "transferencia_app_cloudflare", "transferencia_voz_navegador", "transferencia_voz_cloudflare"] as const;
export type ItemConsent = (typeof ITENS_CONSENT)[number];
/** Controle acionado: onde a pessoa deu o aceite (cadastro, tela de re-aceite, Conta → Privacidade). */
export const CONTROLES_ACEITE = ["cadastro", "reaceite", "privacidade", "na_hora"] as const; // #625 na_hora = pedido ao usar o recurso
export type ControleAceite = (typeof CONTROLES_ACEITE)[number];
export type DocTextoLegal = "termos" | "privacidade" | "saude" | "medicao";

/** Quem recebe dado fora do Brasil, para o aceite de transferência nomear (docs/legal/operadores.md §3 e §4). */
export interface Operador { nome: string; pais: string; para: string; quando: "sempre" | "se_usar" }
export const OPERADORES_TRANSFERENCIA: readonly Operador[] = [
  { nome: "Cloudflare", pais: "Estados Unidos e outros países onde mantém centros de dados", para: "hospedar o app e guardar a sua conta", quando: "sempre" },
  OPERADOR_GOOGLE, // #642
  { nome: "Anthropic", pais: "Estados Unidos", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "OpenAI", pais: "Estados Unidos", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "Google Gemini", pais: "Estados Unidos e outros países onde opera", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "OpenRouter", pais: "Estados Unidos (repassa ao modelo que você escolher)", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "DeepSeek", pais: "China", para: "a IA que você conectar ou usar no Chat", quando: "se_usar" },
  { nome: "Open Food Facts", pais: "França e Estados Unidos (a conferir)", para: "achar um alimento que a tabela local não tem ou um produto pelo código de barras (recebe só o nome do alimento ou o código)", quando: "se_usar" },
  { nome: "OpenStreetMap", pais: "fora do Brasil", para: "buscar academia e mostrar o mapa", quando: "se_usar" },
];

const operadoresDe = (...nomes: string[]): readonly Operador[] => OPERADORES_TRANSFERENCIA.filter((o) => nomes.includes(o.nome));

/** Um texto legal por versão. `sha256` é o do arquivo `docs/legal/<doc>.md` (cópia de docs/legal/gerado, conferida por teste);
 *  `publicadoEm` null = rascunho: ainda não vale como prova de aceite. `resumo` = "o que mudou" mostrado no re-aceite. */
export interface TextoLegal { doc: DocTextoLegal; versao: string; sha256: string; publicadoEm: string | null; situacao: string; resumo: readonly string[] }
/** #633 A linha **Situação:** de um texto que ainda não pode valer. */
export const situacaoDeRascunho = (situacao: string): boolean => /rascunho|n[ãa]o publicado/i.test(situacao);
export const TEXTOS_LEGAIS: readonly TextoLegal[] = [
  {
    doc: "termos", versao: "2026-12-22", sha256: "32183fec7edaec3e4b070eb063436f4b7e5c28c35b82b5746fe6a6016bc73205", publicadoEm: null, situacao: "Rascunho v2 — não publicado; depende de #378, #565 e #616 a #622",
    resumo: [
      "O Myko Health é um piloto gratuito e sem fins financeiros, em fase de teste, só para quem foi convidado e tem 18 anos ou mais.",
      "O app organiza e sugere a partir do que você informa. Ele não prescreve nem diagnostica, pode errar, e treinar tem risco: pare se não se sentir bem.",
      "Nada aqui tira os seus direitos: a responsabilidade que a lei dá ao controlador, inclusive por dolo e culpa, e os seus direitos de consumidor continuam valendo.",
      "Você pode exportar seus dados e apagar a conta. O acesso pode ser suspenso por uso indevido ou risco, e o piloto pode mudar ou acabar, com aviso.",
      "Mudou o texto, você aceita de novo antes de continuar. Dúvidas: {{CONTATO}}.",
    ],
  },
  {
    doc: "privacidade", versao: "2026-12-27", sha256: "bb9b35d6c3fc33e685ee0bab8fd40d0e7801488d9d56b965573434bc446b6d28", publicadoEm: null, situacao: "Rascunho v2 — não publicado; depende de #378, #483, #565, #616 a #622, #625 e #626",
    resumo: [
      "Guardamos o que você informa (cadastro, treino, comida, medidas, dores, exames) para o app funcionar para você. Sem venda, sem anúncio, sem entregar a terceiros para outros fins; só a lei ou a Justiça podem obrigar.",
      "Esses dados são de saúde, e a lei os trata como sensíveis: só os usamos com o seu consentimento específico, que você pode retirar.",
      "Usamos a Cloudflare, que guarda dados fora do Brasil, com a sua autorização. A IA é opcional e só recebe dados se você autorizar.",
      "Medição: contamos, sem anúncio nem terceiros, quantas pessoas abrem o app e usam cada tela e botão; a medição detalhada só acontece se você aceitar.",
      "Você pode ver, baixar, corrigir e apagar seus dados, sem custo, em até 15 dias pelo contato: {{CONTATO}}. Não pedimos CPF, RG, cartão do SUS nem endereço.",
    ],
  },
  {
    doc: "saude", versao: "2026-12-22", sha256: "1cbe9cf4756704921df6eb57987ff3a40673f754996249ee2ce3f4a6b5682bc0", publicadoEm: null, situacao: "Rascunho v2 — não publicado; publica junto dos outros três textos",
    resumo: [
      "O Myko Health organiza e sugere treino e hábitos com base no que você informa. Ele não substitui médico nem profissional de Educação Física, e pode errar.",
      "Antes de começar, converse com um médico e com um profissional de Educação Física.",
      "O app não aplica questionário de aptidão (PAR-Q) nem faz triagem: o que você informa é declaração sua.",
      "Pare o exercício se sentir dor forte ou que não passa, tontura ou dor no peito, e procure atendimento. Em emergência, ligue 192.",
      "Gestantes, quem tem doença crônica e quem usa medicação devem falar antes com um médico: o app não adapta o treino a essas condições.",
    ],
  },
  {
    doc: "medicao", versao: "2026-12-31", sha256: "a60c0e1a618210c3c4ba87003ffc6eb4e5fcd2261414851081be774f9edc8a8c", publicadoEm: null, situacao: "Rascunho v2 — não publicado; depende de #378, #483 e #616 a #620",
    resumo: [
      "Só há cookies necessários: o de sessão (continuar logado) e, no login com Google, um temporário de 10 minutos.",
      "A medição padrão conta, por dia, quantas pessoas usaram cada tela ou botão. Durante o dia, cada conta tem um código que some quando o dia fecha.",
      "A medição detalhada é opcional, ligada só se você aceitar, e é pseudonimizada (não é anônima). Dura 90 dias, e retirar o aceite apaga os detalhes.",
      "Não usamos serviço de terceiros de medição, nem anúncio.",
      "Recusar não tira nenhuma função do app.",
    ],
  },
] as const;

/** "apagar_detalhes": revogar apaga só os detalhes que o item gerou (medição detalhada); a conta segue inteira.
 *  #642 "desconectar_google": revogar tira o vínculo e as sessões abertas por ele; quem só tem o Google cria uma passkey antes. */
export type EfeitoRevogar = "so_le_exporta_apaga" | "nenhum" | "apagar_conta" | "apagar_detalhes" | "desconectar_google";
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
  /** #642 o re-aceite só vale para a conta com o Google conectado: aceitar ou desconectar. */
  reaceitaComGoogle?: boolean;
  /** "so_le_exporta_apaga": obrigatório revogado = a conta só lê, exporta e apaga. "apagar_conta": não revoga (só apagando a conta). */
  efeitoRevogar: EfeitoRevogar;
  /** Só quem recebe o dado, nomeado no aceite. Transferência internacional = só o que o app usa sempre (Cloudflare). */
  operadores?: readonly Operador[];
  /** Item opcional de transferência: pedido NA HORA de ligar o recurso (não no cadastro). Diz qual recurso. */
  aoLigar?: string;
  /** #625 título (quando há folha própria) e "O que vai" do pedido feito na hora: aparecem na tela e entram no selo. */
  pedido?: { titulo?: string; vai: string };
  /** #376 o selo cobre a CAIXA exibida (rotuloDaCaixa), não um texto de docs/legal: vale como prova sem `TEXTOS_LEGAIS` publicado. */
  seloDaCaixa?: boolean;
  /** #376 "o que mudou" desta versão do item quando ela não tem texto em `TEXTOS_LEGAIS` (o re-aceite mostra). */
  mudou?: readonly string[];
}
export type Catalogo = Record<ItemConsent, DefConsent>;

const VERSAO_RASCUNHO = "2026-12-12";
/** #624 Versão do texto do Aviso de saúde (rascunho v2). Item desligado: ninguém aceitou ainda. */
const VERSAO_SAUDE_RASCUNHO = "2026-12-22";
/** #377 Versão do texto da Política (rascunho) a que os itens de saúde e de transferência remetem. Itens desligados: ninguém aceitou ainda. */
const VERSAO_PRIVACIDADE_RASCUNHO = "2026-12-27";
/** #572 o Open Food Facts passa a receber também o código de barras do produto: texto novo do item = versão nova (rascunho). */
const VERSAO_OFF_RASCUNHO = "2026-12-30";
/** #376 Versão da caixa dos Termos com a frase de saúde (texto em rotuloDaCaixa). Mudou a frase ou o rótulo → versão nova + selo novo. */
export const TERMOS_CAIXA_VERSAO = "2026-12-18";
const base = { vigente: false, obrigatorio: false, revogavel: false, reaceita: false, efeitoRevogar: "apagar_conta" as EfeitoRevogar };

// ---- #625 Itens pedidos na hora de usar: UM por operador na IA que o APP usa por conta dele e no ditado (autorizar ou revogar um não
// mexe no outro). Ficam fora de OPERADORES_TRANSFERENCIA (a lista do cadastro e do re-aceite): o aviso sai do próprio item.
const envio = { ...base, doc: "privacidade" as const, versao: VERSAO_PRIVACIDADE_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum" as const };
const CF_PAIS = "Estados Unidos e outros países onde mantém centros de dados";
const TREINO = "O que você pedir de ajuste no treino e o relato da refeição, com dados de saúde: dores, lesões, objetivo e metas (como peso e medidas), histórico de treino e, se você respondeu, o que atrapalha o seu treino e o que você quer cuidar. Vão também as suas academias e os aparelhos delas.";
const RELATO = "O relato da refeição que você registrar, que pode incluir dados de saúde.";
const AUDIO = "O áudio do que você falar no microfone, que pode incluir dados de saúde.";
/** Título e "O que vai" de cada pedido (sobem para o selo do item). */
const PEDIDO = {
  ia: { titulo: "Enviar para a sua IA?", vai: `O que você escrever ou pedir, seu objetivo e histórico, com dados de saúde: ${DADOS_SAUDE_IA}.` },
  off: { titulo: "Buscar no Open Food Facts?", vai: "Só o nome do alimento que a tabela do app não tem ou o código de barras do produto." },
  osm: { titulo: "Mostrar o mapa?", vai: "O texto da busca de endereço, o seu IP, a área do mapa que você olhar e, no link para o site, o ponto exato do lugar no mapa." },
};
type ItemDeEnvio = "transferencia_app_openai" | "transferencia_app_anthropic" | "transferencia_app_cloudflare" | "transferencia_voz_navegador" | "transferencia_voz_cloudflare";
const deEnvio = (item: ItemDeEnvio, rotulo: string, aoLigar: string, titulo: string, vai: string, nome: string, pais: string, para: string): DefConsent =>
  ({ ...envio, item, rotulo, aoLigar, pedido: { titulo, vai }, operadores: [{ nome, pais, para, quando: "se_usar" }] });
const ITENS_DE_ENVIO: Record<ItemDeEnvio, DefConsent> = {
  transferencia_app_openai: deEnvio("transferencia_app_openai", "Enviar o que eu registrar ou pedir à OpenAI, pela IA do app", "Ao pedir um ajuste de treino à IA do app",
    "Usar a IA do app (OpenAI)?", TREINO, "OpenAI", "Estados Unidos", "ajustar o treino e estimar porções de comida, com a chave do app"),
  transferencia_app_anthropic: deEnvio("transferencia_app_anthropic", "Enviar o que eu registrar à Anthropic, pela IA do app", "Ao estimar uma porção com a IA do app",
    "Usar a IA do app (Anthropic)?", RELATO, "Anthropic", "Estados Unidos", "estimar porções de comida, com a chave do app"),
  transferencia_app_cloudflare: deEnvio("transferencia_app_cloudflare", "Enviar o que eu registrar à IA da Cloudflare, pelo app", "Ao estimar uma porção com a IA do app",
    "Usar a IA do app (Cloudflare)?", RELATO, "Cloudflare", CF_PAIS, "estimar porções de comida com a IA dela"),
  transferencia_voz_navegador: deEnvio("transferencia_voz_navegador", "Enviar o áudio do meu ditado ao fabricante do meu navegador", "Ao tocar no microfone",
    "Ditar pelo seu navegador?", AUDIO, "Google, Apple ou Microsoft (quem faz o seu navegador)", "Estados Unidos e outros países onde a empresa opera", "virar texto com o ditado do próprio navegador"),
  transferencia_voz_cloudflare: deEnvio("transferencia_voz_cloudflare", "Enviar o áudio do meu ditado à Cloudflare para virar texto", "Ao tocar no microfone",
    "Ditar pelo servidor do app?", AUDIO, "Cloudflare", CF_PAIS, "transcrever o áudio e devolver o texto"),
};
export const CATALOGO: Catalogo = {
  // #376 a versão do ITEM termos é a da caixa exibida (o texto dos Termos continua em CONSENT_VERSAO.termos): a caixa passou a levar a frase do
  // consentimento de saúde (SAUDE_NOS_TERMOS) e ganhou selo próprio. Quem aceitou a caixa antiga cai no re-aceite com o resumo abaixo.
  termos: { ...base, item: "termos", rotulo: "Termos do piloto", doc: "termos", versao: TERMOS_CAIXA_VERSAO, vigente: true, obrigatorio: true, reaceita: true, seloDaCaixa: true,
    mudou: [
      "Termos e Privacidade agora têm caixas separadas. O consentimento de uso dos dados de saúde continua na caixa dos Termos, como na caixa única de antes.",
      "Passamos a guardar o texto exato da caixa que você marcar, como registro do seu aceite.",
    ] },
  privacidade: { ...base, item: "privacidade", rotulo: "Política de privacidade", doc: "privacidade", versao: CONSENT_VERSAO.privacidade, vigente: true, obrigatorio: true, reaceita: true, seloDaCaixa: true },
  aviso_saude: { ...base, item: "aviso_saude", rotulo: "Aviso de saúde: li e entendi", doc: "saude", versao: VERSAO_SAUDE_RASCUNHO, obrigatorio: true, reaceita: true },
  saude_dados: { ...base, item: "saude_dados", rotulo: "Tratar meus dados de saúde para organizar meu treino", doc: "privacidade", versao: VERSAO_PRIVACIDADE_RASCUNHO,
    obrigatorio: true, revogavel: true, reaceita: true, efeitoRevogar: "so_le_exporta_apaga" },
  transferencia_internacional: { ...base, item: "transferencia_internacional", rotulo: "Transferência dos meus dados para fora do Brasil", doc: "privacidade", versao: VERSAO_PRIVACIDADE_RASCUNHO,
    obrigatorio: true, revogavel: true, reaceita: true, efeitoRevogar: "so_le_exporta_apaga", operadores: operadoresDe("Cloudflare") },
  // transferências opcionais, cada uma pedida só ao ligar o recurso (desligadas até o dono publicar os textos)
  transferencia_google: ENVIO_GOOGLE, // #642 aviso-google.ts
  transferencia_ia: { ...base, item: "transferencia_ia", rotulo: "Enviar meus dados à IA que eu conectar ou usar no Chat", doc: "privacidade", versao: VERSAO_PRIVACIDADE_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum",
    operadores: operadoresDe("Anthropic", "OpenAI", "Google Gemini", "OpenRouter", "DeepSeek"), aoLigar: "Ao conectar uma IA ou usar o Chat", pedido: PEDIDO.ia },
  transferencia_off: { ...base, item: "transferencia_off", rotulo: "Enviar o texto ou o código de barras do produto ao Open Food Facts para achá-lo", doc: "privacidade", versao: VERSAO_OFF_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum",
    operadores: operadoresDe("Open Food Facts"), aoLigar: "Ao buscar um alimento que a tabela local não tem ou ler um código de barras", pedido: PEDIDO.off },
  transferencia_osm: { ...base, item: "transferencia_osm", rotulo: "Enviar a busca ao OpenStreetMap para achar academia e mostrar o mapa", doc: "privacidade", versao: VERSAO_PRIVACIDADE_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum",
    operadores: operadoresDe("OpenStreetMap"), aoLigar: "Ao buscar academia ou abrir o mapa", pedido: PEDIDO.osm },
  maior18: { ...base, item: "maior18", rotulo: "Tenho 18 anos ou mais", doc: null, versao: MAIOR18_VERSAO, vigente: true, obrigatorio: true, seloDaCaixa: true },
  medicao_detalhada: { ...base, item: "medicao_detalhada", rotulo: "Medição detalhada de uso, para melhorar o app", doc: "medicao", versao: "2026-12-31", revogavel: true, efeitoRevogar: "apagar_detalhes" },
  // previstos (sem tela, sem texto): o relógio como fonte de dado e a transferência dele, cada um com o seu aceite
  relogio: { ...base, item: "relogio", rotulo: "Ler dados do meu relógio", doc: null, versao: VERSAO_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum" },
  relogio_transferencia: { ...base, item: "relogio_transferencia", rotulo: "Transferência dos dados do relógio para fora do Brasil", doc: null, versao: VERSAO_RASCUNHO, revogavel: true, efeitoRevogar: "nenhum" },
  ...ITENS_DE_ENVIO, // #625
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
 *  (ler a conta, exportar, apagar e aceitar continuam livres). O 18+ e os opcionais nunca entram, salvo o do Google para quem o tem
 *  conectado (#642, `vinculo.google`). */
export function itensPendentes(eventos: readonly EventoAceite[], cat: Catalogo = CATALOGO, vinculo: { google?: boolean } = {}): ItemConsent[] {
  const est = estadoConsent(eventos, cat), sempre = itensDeReaceite(cat), comGoogle = vinculo.google ? itensDeReaceiteComGoogle(cat) : [];
  return ITENS_CONSENT.filter((i) => sempre.includes(i) || comGoogle.includes(i)).filter((i) => !(est[i].estado === "aceito" && est[i].versao === cat[i].versao));
}
/** Os itens que, sem aceite na versão vigente, bloqueiam a escrita: vigentes, obrigatórios e com re-aceite. */
export const itensDeReaceite = (cat: Catalogo = CATALOGO): ItemConsent[] => ITENS_CONSENT.filter((i) => cat[i].vigente && cat[i].obrigatorio && cat[i].reaceita);

/** #642 Opcionais que pedem o aceite a quem já tem o Google conectado. */
export const itensDeReaceiteComGoogle = (cat: Catalogo = CATALOGO): ItemConsent[] => ITENS_CONSENT.filter((i) => cat[i].vigente && !!cat[i].reaceitaComGoogle);

/** O que o aceite de um item mostra à pessoa, byte a byte: rótulo, operadores (JSON) e versão. É o que o selo (SHA-256) cobre. */
export const conteudoDoItem = (item: ItemConsent, cat: Catalogo = CATALOGO): string => {
  const d = cat[item], pedido = d.pedido ? `${d.pedido.titulo ? `\n${d.pedido.titulo}` : ""}\n${d.pedido.vai}` : ""; // #625
  const base = `${rotuloDaCaixa(item, cat)}\n${JSON.stringify(d.operadores ?? [])}\n${d.versao}${pedido}`;
  // #376 selo da caixa: amarra também a versão do TEXTO a que a caixa remete (subiu CONSENT_VERSAO.termos sem subir a caixa = selo não bate)
  return d.seloDaCaixa && (d.doc === "termos" || d.doc === "privacidade") ? `${base}\n${d.doc}@${CONSENT_VERSAO[d.doc]}` : base;
};

/** Selo de cada item por `item@versão`: SHA-256 de `conteudoDoItem`. Tabela FIXA: mudar o rótulo ou os operadores sem subir a versão do item
 *  faz o teste (`consentimento-375.test.ts`) recalcular, divergir e falhar. Mudou o conteúdo → versão nova + selo novo aqui. */
export const SELOS_CONSENT: Readonly<Record<string, string>> = {
  // #633 as caixas da Política e do 18+ também são seladas: o aceite guarda o hash da frase (arquivo em frases-aceitas.ts)
  "privacidade@2026-11-14": "d6a952a6b842ed0e61e2fd73a2d7c75f03996f17fa665695b755b9a72231e883",
  "maior18@2026-12-10": "64ec004010fba2d28e031df7d9bab7098f75687d2643f212fb2c85287c2925bb",
  "termos@2026-12-18": "06ec7f5d626574d28b37f647b599435ee35c89401789656f8d8540f57f2d5403", // #376 a caixa dos Termos com a frase de saúde
  "aviso_saude@2026-12-22": "09999af228eda0abe84f16634e72529453cec9a12c6044714dd6fecd3dc6d326",
  "saude_dados@2026-12-27": "f9b7f5f4c79dfdfcca812e985b4c81fbfb5759afabaab33ac7d127c1a5b868cd",
  "transferencia_internacional@2026-12-27": "0605b15252fe5e4b8b431ff6cefe856dbf5194250ccb4ea0fd4ce20542584707",
  "transferencia_google@2026-12-27": "3f277c7dd9db8c0299c1c6e0cf2253eccec27f4ea27777a0b23d084ddfa6270b", // #642 com o "O que vai" (rascunho, nunca em vigor: ninguém aceitou o anterior)
  "transferencia_ia@2026-12-27": "93b277a66c28e5113c3a446f894d4483efd3c06bc245b867a23dc959f1344ac6",
  "transferencia_off@2026-12-30": "256e1c62dff256704d07467e6dab03890a741978ac14056b0bda56d77bc3a8e7", // #572 texto ou código de barras (rascunho, nunca em vigor)
  "transferencia_osm@2026-12-27": "08dd6ef036b5af540f5e6481fa15c3ac46c2b52b88bf232b832b8f2d0c6408bc",
  "medicao_detalhada@2026-12-31": "ea2891299f7136ae212dc170fe1a2becd56598dcb172c3062d801be79d9e7e87", // #757 o que o aparelho guarda (Chat e nota de dor)
  "transferencia_app_openai@2026-12-27": "78dc68f79fbc0a796ea60e4265190c30d0d809dd7c4cabe22305c1ccef1fd9c7", // #625
  "transferencia_app_anthropic@2026-12-27": "e5f9fe856eb6f139e38442b44ac505ec820dd4a257dae2026000e8038c55037c", // #625
  "transferencia_app_cloudflare@2026-12-27": "4020aa7487978aa761cc58b33c047afd393c9f3dbf13ac66b451b1f0e7476e5e", // #625
  "transferencia_voz_navegador@2026-12-27": "766555b2df9b69ff2b6be89440cace1845af818d196d8975c407ab59e2330d1f", // #625
  "transferencia_voz_cloudflare@2026-12-27": "de65fe1a8321b88953c4f094ec9e794c6a96ffe218dbe8f701fafc034d64a845", // #625
};

/** Selo do item (o que vai em `consent.hash`) na versão vigente. null = sem prova (versão antiga sem hash, rascunho, sem texto, sem selo). */
export function hashDoItem(item: ItemConsent, cat: Catalogo = CATALOGO, textos: readonly TextoLegal[] = TEXTOS_LEGAIS): string | null {
  const d = cat[item];
  // #376 selo da caixa: a prova é do texto exibido na caixa (conteudoDoItem), não depende de texto de docs/legal publicado
  const publicado = !!d.seloDaCaixa || (!!d.doc && textos.some((t) => t.doc === d.doc && t.versao === d.versao && t.publicadoEm != null));
  const selo = publicado ? SELOS_CONSENT[`${item}@${d.versao}`] : undefined;
  // #376 o selo só vale se ainda bate com o que a tela mostra AGORA (catálogo atual): mudou sem versão nova = sem prova (e a trava acusa)
  return selo && sha256Hex(conteudoDoItem(item, cat)) === selo ? selo : null;
}
/** #633 A versão do TEXTO a que o aceite vigente do item remete: só a caixa dos Termos tem número à parte do texto. */
export function versaoDoTextoAtual(item: ItemConsent, cat: Catalogo = CATALOGO): string {
  const d = cat[item];
  return d.seloDaCaixa && (d.doc === "termos" || d.doc === "privacidade") ? CONSENT_VERSAO[d.doc] : d.versao;
}
/** "O que mudou" (5 linhas) do texto vigente do item, para o re-aceite. Vazio se não houver texto publicado dessa versão. */
export function resumoDoQueMudou(item: ItemConsent, cat: Catalogo = CATALOGO, textos: readonly TextoLegal[] = TEXTOS_LEGAIS): string[] {
  const d = cat[item];
  const versao = versaoDoTextoAtual(item, cat);
  const doTexto = d.doc ? textos.find((t) => t.doc === d.doc && t.versao === versao && t.publicadoEm != null)?.resumo : undefined;
  return [...(doTexto ?? d.mudou ?? [])]; // #376 sem texto publicado desta versão, o resumo do próprio item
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

const ITENS_DO_APP_ANTIGO: readonly ItemConsent[] = ["termos", "privacidade", "maior18"];
/** O corpo antigo (`aceite: true`) só vale enquanto o cadastro exige apenas o que o app antigo mostrava (termos, privacidade e 18+). Com
 *  saúde ou transferência em vigor, um clique "aceito tudo" não é consentimento específico: só o formato novo (`itens`) vale. */
export const legadoPermitido = (cat: Catalogo = CATALOGO): boolean => itensExigidosNoCadastro(cat).every((i) => ITENS_DO_APP_ANTIGO.includes(i));

/** Corpo antigo do aceite (app anterior à #375): `aceite: true` ou `{ termos, privacidade }` com a versão vigente, e `maior18: true`.
 *  Vira o mapa item → true. Versão que não é a vigente não vale. Vazio se `legadoPermitido` for falso. O formato novo é `itens: { item: true }`. */
export function aceiteLegado(b: Record<string, unknown>, cat: Catalogo = CATALOGO): Partial<Record<ItemConsent, true>> {
  const r: Partial<Record<ItemConsent, true>> = {};
  if (!legadoPermitido(cat)) return r;
  const a = b.aceite;
  // #376 só com a versão VIGENTE do item (a da caixa exibida): `aceite: true` (sem versão) e a versão antiga não aceitam nada. O app antigo
  // cai no 400 e, recarregado, no re-aceite novo: o selo da caixa nova nunca é gravado para um texto que não foi exibido.
  if (objeto(a) || (!("aceite" in b) && ("termos" in b || "privacidade" in b))) {
    const o = objeto(a) ? a : b;
    for (const d of ["termos", "privacidade"] as const) if (o[d] === cat[d].versao) r[d] = true;
  }
  if (b.maior18 === true) r.maior18 = true;
  return r;
}

/** Cadastro: todos os obrigatórios vigentes têm de estar true (formato novo `itens` ou o legado), senão a conta não nasce.
 *  `itens` devolve o que gravar: os obrigatórios + os opcionais vigentes que a pessoa marcou. */
export function aceiteDoCadastro(b: Record<string, unknown>, cat: Catalogo = CATALOGO): { ok: boolean; itens: ItemConsent[]; faltam: ItemConsent[] } {
  const novos = objeto(b.itens) ? b.itens : {};
  const marcado = (i: ItemConsent) => novos[i] === true || (aceiteLegado(b, cat) as Record<string, unknown>)[i] === true;
  const exigidos = itensExigidosNoCadastro(cat);
  const faltam = exigidos.filter((i) => !marcado(i));
  const itens = ITENS_CONSENT.filter((i) => cat[i].vigente && (exigidos.includes(i) || (!cat[i].obrigatorio && novos[i] === true)) && marcado(i));
  return { ok: !faltam.length, itens, faltam };
}

/** Eliminação total da conta depois do pedido: 7 dias de espera + 1 h + até 7 dias da cópia de segurança (Política, seção 8). [advogado] */
export const PRAZO_ELIMINACAO_DIAS = 15;
/** #376 O efeito real de retirar saúde ou transferência (`so_le_exporta_apaga`): o servidor bloqueia tudo menos ler a própria conta e os
 *  aceites, baixar, apagar e aceitar. A MESMA frase vai no cadastro (o que acontece se recusar depois) e em consequenciaDeRevogar. */
export const EFEITO_RETIRAR = "Se você retirar depois, o app fica bloqueado nesta conta: dá só para baixar os seus dados, apagar a conta ou aceitar de novo.";
/** #376 O que a tela diz sobre retirar o aceite de um item, a partir da MESMA regra do servidor: não revogável (validarRevogacao recusa,
 *  consequenciaDeRevogar = apagar_conta) → só apagando a conta; que bloqueia → EFEITO_RETIRAR; o resto → o texto da consequência. */
export const RETIRAR_APAGANDO = "Para retirar este aceite, é preciso apagar a conta.";
export function textoDeRetirar(item: ItemConsent, cat: Catalogo = CATALOGO): string {
  if (!cat[item].revogavel) return RETIRAR_APAGANDO;
  const c = consequenciaDeRevogar(item, cat);
  return c.efeito === "so_le_exporta_apaga" ? EFEITO_RETIRAR : c.texto;
}
export interface Consequencia {
  efeito: EfeitoRevogar;
  /** O que acontece com a pessoa ao revogar, em português simples. [advogado] */
  texto: string;
  /** Só quando o efeito é apagar: prazo de eliminação e o pedido que apaga a conta. */
  eliminacaoDias?: number;
  apagarConta?: { metodo: "DELETE"; rota: "/api/account"; corpo: { confirm: "APAGAR" } };
}
/** O que revogar o item causa, para mostrar ANTES (GET /api/account/consents) e confirmar (revogar de item que bloqueia pede `confirmar: true`). */
export function consequenciaDeRevogar(item: ItemConsent, cat: Catalogo = CATALOGO): Consequencia {
  const efeito = cat[item].efeitoRevogar;
  if (efeito === "so_le_exporta_apaga") return {
    efeito, eliminacaoDias: PRAZO_ELIMINACAO_DIAS, apagarConta: { metodo: "DELETE", rota: "/api/account", corpo: { confirm: "APAGAR" } },
    texto: `${EFEITO_RETIRAR} Apagar a conta termina a eliminação em até ${PRAZO_ELIMINACAO_DIAS} dias.`,
  };
  if (efeito === "apagar_detalhes") return { efeito, texto: "Paramos de registrar a medição detalhada e apagamos os detalhes já guardados. O app continua igual." };
  if (efeito === "desconectar_google") return { efeito, texto: "O Google é desconectado, e as outras sessões abertas por ele caem. Você passa a entrar com a passkey: se ainda não tem uma, crie antes em Conta, Segurança." };
  if (efeito === "apagar_conta") return { efeito, eliminacaoDias: PRAZO_ELIMINACAO_DIAS, apagarConta: { metodo: "DELETE", rota: "/api/account", corpo: { confirm: "APAGAR" } }, texto: `Este item não se retira sozinho: para retirar, apague a conta (eliminação em até ${PRAZO_ELIMINACAO_DIAS} dias).` };
  return { efeito, texto: "Esse recurso para de funcionar até você aceitar de novo. O resto do app continua igual." };
}

export interface ResultadoRevogacao { ok: boolean; itens: ItemConsent[]; bloqueia: ItemConsent[]; precisaConfirmar: boolean; consequencias: Partial<Record<ItemConsent, Consequencia>>; erros: string[] }
/** Revogar: só item revogável e que está aceito agora (true explícito). `bloqueia` = os que, revogados, deixam a conta só lendo, exportando e apagando;
 *  sem `confirmou` (corpo `confirmar: true`) esses não revogam (`precisaConfirmar`). Não pede Face ID: basta a sessão viva (como no aceite). */
export function validarRevogacao(entrada: unknown, estado: Record<ItemConsent, EstadoItem>, cat: Catalogo = CATALOGO, confirmou = false): ResultadoRevogacao {
  const falha = (erros: string[]): ResultadoRevogacao => ({ ok: false, itens: [], bloqueia: [], precisaConfirmar: false, consequencias: {}, erros });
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
  const bloqueia = itens.filter((i) => itensDeReaceite(cat).includes(i));
  const consequencias = Object.fromEntries(itens.map((i) => [i, consequenciaDeRevogar(i, cat)])) as Partial<Record<ItemConsent, Consequencia>>;
  const precisaConfirmar = bloqueia.length > 0 && confirmou !== true;
  return { ok: !precisaConfirmar, itens: precisaConfirmar ? [] : itens, bloqueia, precisaConfirmar, consequencias, erros: precisaConfirmar ? ["confirme que entende o que acontece (confirmar: true)"] : [] };
}

/** Itens que têm de estar aceitos (na versão vigente) antes de mandar dado de saúde a um provedor de IA, hoje (rotinas do cron) e no Chat:
 *  saúde, a transferência de base e a da IA. Só conta o que está em vigor (o mesmo interruptor do catálogo): desligado, nada é exigido. */
export const ITENS_PARA_IA: readonly ItemConsent[] = ["saude_dados", "transferencia_internacional", "transferencia_ia"];
export function itensFaltandoParaIa(eventos: readonly EventoAceite[], cat: Catalogo = CATALOGO): ItemConsent[] {
  const est = estadoConsent(eventos, cat);
  return ITENS_PARA_IA.filter((i) => cat[i].vigente && !(est[i].estado === "aceito" && est[i].versao === cat[i].versao));
}

/** Trava de publicação: o que ainda impede de publicar. Texto com `publicadoEm` não pode dizer "rascunho" ou "não publicado" na situação nem
 *  ter no resumo marcador `{{...}}` que a tela não preenche (ela preenche CONTATO e CONTROLADOR); item em vigor não pode
 *  nomear operador com país "a conferir" ou "fora do Brasil" (tem de dizer o país); #625 IA e ditado (dado de saúde) só com a base de
 *  saúde e de transferência em vigor e o texto publicado; item sem tela que peça o aceite não entra em vigor. Vazio = pode publicar. */
export function pendenciasDePublicacao(cat: Catalogo = CATALOGO, textos: readonly TextoLegal[] = TEXTOS_LEGAIS): string[] {
  const r: string[] = [];
  for (const t of textos) {
    if (t.publicadoEm == null) continue;
    if (situacaoDeRascunho(t.situacao)) r.push(`texto ${t.doc} ${t.versao}: publicado, mas a situação do texto ainda diz rascunho ou não publicado`);
    if (t.resumo.some((l) => l.replace(/\{\{(CONTATO|CONTROLADOR)\}\}/g, "").includes("{{"))) r.push(`texto ${t.doc} ${t.versao}: o resumo tem marcador {{...}} que a tela não preenche`);
  }
  for (const i of ITENS_CONSENT) {
    const d = cat[i];
    if (!d.vigente) continue;
    for (const o of d.operadores ?? []) if (/a conferir|fora do brasil/i.test(o.pais)) r.push(`${i}: o país de ${o.nome} ainda está "${o.pais}"`);
    // #376 item com selo: o selo tem de bater com o que a caixa mostra agora (ex.: ligar a saúde muda a caixa dos Termos → versão e selo novos)
    const selo = SELOS_CONSENT[`${i}@${d.versao}`];
    if (d.seloDaCaixa && !selo) r.push(`${i}: sem selo para a versão ${d.versao} da caixa`);
    if (selo && sha256Hex(conteudoDoItem(i, cat)) !== selo) r.push(`${i}: o texto da caixa mudou sem versão nova (suba a versão e o selo)`);
    if (ENVIO_COM_SAUDE.includes(i)) { // #625
      for (const b of ["saude_dados", "transferencia_internacional"] as const) if (!cat[b].vigente) r.push(`${i}: exige ${b} em vigor (vai dado de saúde)`);
      if (!textos.some((t) => t.doc === d.doc && t.versao === d.versao && t.publicadoEm != null)) r.push(`${i}: o texto ${d.doc} ${d.versao} não está publicado`);
    }
    if (SEM_TELA_DE_PEDIDO.includes(i)) r.push(`${i}: sem tela que peça este aceite; não pode entrar em vigor`);
  }
  return r;
}

/** #625 Itens que levam dado de saúde a um operador (IA e ditado). */
const ENVIO_COM_SAUDE: readonly ItemConsent[] = ["transferencia_ia", "transferencia_app_openai", "transferencia_app_anthropic", "transferencia_app_cloudflare",
  "transferencia_voz_navegador", "transferencia_voz_cloudflare"];
/** #625 Ainda sem pedido na tela: a porção pela IA (Anthropic e Cloudflare só estimam porção). Ganhou tela → tire daqui.
 *  #572 o Open Food Facts saiu: o leitor de código de barras da Comida pede o aceite na hora (`garantirEnvio("off")`). */
const SEM_TELA_DE_PEDIDO: readonly ItemConsent[] = ["transferencia_app_anthropic", "transferencia_app_cloudflare"];

// ---- #376 Telas do aceite: cadastro em passos curtos e re-aceite ----
/** Um passo do cadastro: os itens que ele pede, cada um numa caixa própria (nunca pré-marcada). A saúde tem passo só dela. */
export type PassoAceite = "termos" | "saude" | "transferencia" | "aviso" | "medicao";
export interface DefPasso { passo: PassoAceite; itens: readonly ItemConsent[]; opcional: boolean }
/** Ordem da issue #376: (a) termos e privacidade, (b) saúde, (c) transferência internacional, (d) aviso de saúde e 18+, (e) medição opcional.
 *  As transferências opcionais (Google, IA, Open Food Facts, OpenStreetMap) e o relógio ficam fora: são pedidos ao ligar o recurso. */
export const PASSOS_CADASTRO: readonly DefPasso[] = [
  { passo: "termos", itens: ["termos", "privacidade"], opcional: false },
  { passo: "saude", itens: ["saude_dados"], opcional: false },
  { passo: "transferencia", itens: ["transferencia_internacional"], opcional: false },
  { passo: "aviso", itens: ["aviso_saude", "maior18"], opcional: false },
  { passo: "medicao", itens: ["medicao_detalhada"], opcional: true },
];
/** O que a pessoa fez em cada caixa: true = marcou; false = desmarcou ou "Agora não"; ausente = ainda não mexeu. */
export type Escolhas = Partial<Record<ItemConsent, boolean>>;

/** Obrigatório: as caixas que ainda faltam marcar (true explícito). Opcional: falta só se a pessoa ainda não escolheu (nada vem decidido). */
export function faltaNoPasso(p: DefPasso, e: Escolhas): ItemConsent[] {
  return p.itens.filter((i) => (p.opcional ? e[i] !== true && e[i] !== false : e[i] !== true));
}
export const passoPronto = (p: DefPasso, e: Escolhas): boolean => faltaNoPasso(p, e).length === 0;

/** Os passos que a tela mostra: só itens EM VIGOR (o servidor descarta o resto, e caixa que não vira prova não aparece). Passo sem item
 *  vigente some. Hoje: termos e privacidade + o 18+; a tela própria da saúde, a transferência, o aviso e a medição aparecem sozinhos
 *  quando o dono ligar `vigente`. */
export const passosVigentes = (cat: Catalogo = CATALOGO): DefPasso[] =>
  PASSOS_CADASTRO.map((p) => ({ ...p, itens: p.itens.filter((i) => cat[i].vigente) })).filter((p) => p.itens.length > 0);

/** Frase do consentimento de saúde enquanto `saude_dados` não está em vigor: ela vai na caixa dos termos, que o servidor grava (o lado seguro:
 *  dado sensível nunca sem um aceite gravado que o nomeie). Ligado o item, a saúde ganha a tela e a caixa próprias e sai daqui. */
export const SAUDE_NOS_TERMOS = "e consinto com o uso dos meus dados de saúde para montar o meu treino";
/** O texto da caixa de cada item, com o nome do catálogo (o mesmo do re-aceite e do selo). */
export function rotuloDaCaixa(item: ItemConsent, cat: Catalogo = CATALOGO): string {
  if (item === "termos") return `Li e aceito os ${cat.termos.rotulo}${cat.saude_dados.vigente ? "" : `, ${SAUDE_NOS_TERMOS}`}`;
  if (item === "privacidade") return `Li e aceito a ${cat.privacidade.rotulo}`;
  return cat[item].rotulo;
}

/** Corpo do cadastro (formato novo da #375): `itens` só com o que a pessoa marcou, e o `maior18` que o cadastro confere à parte.
 *  O servidor grava só o que está em vigor e recusa a conta se faltar um obrigatório. */
export function corpoDoCadastro(e: Escolhas, cat: Catalogo = CATALOGO): { itens: Partial<Record<ItemConsent, true>>; versoes: Versoes; maior18: boolean } {
  const itens: Partial<Record<ItemConsent, true>> = {}, versoes: Versoes = {};
  // #376 com a versão EXIBIDA de cada item marcado: o servidor recusa (409) se a vigente for outra (app desatualizado)
  for (const p of PASSOS_CADASTRO) for (const i of p.itens) if (e[i] === true) { itens[i] = true; versoes[i] = cat[i].versao; }
  return { itens, versoes, maior18: e.maior18 === true };
}

/** Os pendentes que a tela de re-aceite mostra: itens conhecidos e de re-aceite (o 18+ só vale no cadastro), sem repetir. */
export function pendentesValidos(v: unknown, cat: Catalogo = CATALOGO): ItemConsent[] {
  const lista = Array.isArray(v) ? v : [];
  return ITENS_CONSENT.filter((i) => (cat[i].reaceita || cat[i].reaceitaComGoogle) && lista.includes(i));
}
/** Pendentes que este app não conhece (servidor mais novo que o app): a tela pede para atualizar em vez de dizer "tudo em dia". */
export function pendentesDesconhecidos(v: unknown, cat: Catalogo = CATALOGO): string[] {
  const conhecidos = new Set<string>(pendentesValidos(v, cat));
  return (Array.isArray(v) ? v : []).filter((x) => !conhecidos.has(x)).map((x) => String(x).slice(0, 40));
}
export type Versoes = Partial<Record<ItemConsent, string>>;
/** Corpo do re-aceite: cada pendente com a própria caixa marcada (true explícito), e só eles, com a versão que a tela MOSTROU de cada um
 *  (o servidor recusa com 409 se a versão vigente mudou no meio). null = ainda falta marcar algum ou falta a versão de algum. */
export function corpoDoReaceite(pendentes: readonly ItemConsent[], e: Escolhas, versoes: Versoes): { itens: Partial<Record<ItemConsent, true>>; versoes: Versoes; controle: "reaceite" } | null {
  if (!pendentes.length || pendentes.some((i) => e[i] !== true || typeof versoes[i] !== "string")) return null;
  return {
    itens: Object.fromEntries(pendentes.map((i) => [i, true])) as Partial<Record<ItemConsent, true>>,
    versoes: Object.fromEntries(pendentes.map((i) => [i, versoes[i]])) as Versoes, controle: "reaceite",
  };
}
/** O aceite avulso leva a versão exibida de cada item (`versoes`). Ausente = cliente antigo (aceita a vigente, como antes). Presente: tem de ser
 *  objeto com texto curto para CADA item aceito; `mudaram` = itens cuja versão vigente não é a exibida (409, a tela relê e pede de novo). */
export function conferirVersoes(itens: readonly ItemConsent[], versoes: unknown, cat: Catalogo = CATALOGO, exigir = false): { ok: boolean; mudaram: ItemConsent[]; erro?: string } {
  // #376 `exigir`: re-aceite e cadastro no formato novo sempre mandam a versão exibida; só o corpo antigo (que já traz versão) fica sem
  if (versoes === undefined && !exigir) return { ok: true, mudaram: [] };
  if (!objeto(versoes)) return { ok: false, mudaram: [], erro: "versoes: envie a versão exibida de cada item" };
  for (const i of itens) {
    const v = versoes[i];
    if (typeof v !== "string" || !v || v.length > 20) return { ok: false, mudaram: [], erro: `versoes: falta a versão exibida de ${i}` };
  }
  const mudaram = itens.filter((i) => versoes[i] !== cat[i].versao);
  return { ok: mudaram.length === 0, mudaram };
}
