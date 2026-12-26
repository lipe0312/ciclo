// #166 S-02 Filtro de dado pessoal na entrada (D14, docs/15 5.5). Roda no APARELHO antes de enviar o exame (prévia) e de
// novo no Worker antes de gravar exame, caixa de pedidos, notas e memória da IA (defesa em profundidade).
// Puro, sem dependência, tempo linear (só quantificadores limitados, sem regex com backtracking catastrófico) e
// idempotente: os marcadores não têm dígito nem "@" e um rótulo seguido de marcador não é pego de novo.
// Nunca loga nada: quem chama recebe só o texto filtrado e a contagem por tipo, nunca o valor achado.
// Honestidade: o filtro REDUZ o risco, não garante anonimização.
// #231 S-10f Dado pessoal não reconhecido também não passa: + identificadores da própria conta (nome, sobrenome,
// e-mail, nascimento) sem diferença de caixa e acento; nomes sem rótulo (2+ palavras capitalizadas com um prenome comum,
// prenomes.ts; termos de treino e exame ficam); RG, endereço e nascimento ao lado de um nome removido sem rótulo; no laudo,
// número longo sem unidade e lista de permitidos (reduzirLaudo: só linhas de resultado + data da coleta). O que sobra com
// cara de nome depois de Dr/Sra/paciente é "suspeito" e o Worker recusa (422), sem gravar nada.
import { PRENOMES } from "./prenomes.ts";
import { ehUnidade, tipoLinha } from "./exames-laudo.ts";

export type TipoPii = "cpf" | "cns" | "crm" | "telefone" | "email" | "cep" | "nome" | "rg" | "nascimento" | "endereco" | "convenio" | "medico" | "protocolo";
/** Ordem de exibição (documentos e contato primeiro, depois os campos por rótulo). */
export const TIPOS_PII: readonly TipoPii[] = ["cpf", "cns", "crm", "telefone", "email", "cep", "nome", "rg", "nascimento", "endereco", "convenio", "medico", "protocolo"];
export const PII_NOME: Record<TipoPii, string> = {
  cpf: "CPF", cns: "cartão do SUS", crm: "CRM", telefone: "telefone", email: "e-mail", cep: "CEP", nome: "nome", rg: "RG",
  nascimento: "nascimento", endereco: "endereço", convenio: "convênio", medico: "médico", protocolo: "protocolo",
};
const ROTULADO = "[dado pessoal removido]";
const MARCA: Record<TipoPii, string> = {
  cpf: "[CPF removido]", cns: "[CNS removido]", crm: "[CRM removido]", telefone: "[telefone removido]", email: "[e-mail removido]", cep: "[CEP removido]",
  nome: ROTULADO, rg: ROTULADO, nascimento: ROTULADO, endereco: ROTULADO, convenio: ROTULADO, medico: ROTULADO, protocolo: ROTULADO,
};
// #231 marcadores do que sai SEM rótulo (o tipo aparece na prévia; nenhum tem dígito nem "@": idempotente)
const NOME_SOLTO = "[nome removido]", RG_SOLTO = "[RG removido]", END_SOLTO = "[endereço removido]", NASC_SOLTO = "[nascimento removido]", NUM_SOLTO = "[número removido]";
export const MARCADORES_PII: readonly string[] = [...new Set([...Object.values(MARCA), NOME_SOLTO, RG_SOLTO, END_SOLTO, NASC_SOLTO, NUM_SOLTO])];
/** Linha de honestidade da prévia (também vai para os termos, L-02). */
export const PII_AVISO_HONESTO = "O filtro automático pode deixar passar algo. Não envie documento de identidade.";
/** #355 Onde o filtro acha o nome que sobrou (prévia do exame e 422): os formatos atuais, em pt-BR curto. */
export const ONDE_NOME_PII = "após Dr., Sra., senhora, Dona, prof., paciente ou “Nome:”, ou um sobrenome solto";

export interface ResultadoPii { texto: string; removidos: Record<TipoPii, number>; total: number }
/** Identificadores da própria conta (Conta → Perfil): saem de todo texto livre. Nascimento em AAAA-MM-DD.
 *  #239 apelido NÃO é suportado: a conta não guarda apelido (não há coluna), então não há o que filtrar. */
export interface ContaPii { nome?: string | null; sobrenome?: string | null; email?: string | null; nascimento?: string | null }
export interface OpcoesPii { conta?: ContaPii | null; /** laudo: também tira número longo sem unidade */ exame?: boolean; /** ms (ano de referência do nascimento) */ hoje?: number }
export interface ResumoPii { total: number; tipos: TipoPii[] }

const zeros = () => Object.fromEntries(TIPOS_PII.map((t) => [t, 0])) as Record<TipoPii, number>;

// ---------- rótulos ----------
type Grupo = "nome" | "data" | "doc" | "token" | "plano" | "id" | "livre";
// [grafias (minúsculas, sem acento, "|" separa), tipo (null = só delimita o campo anterior), grupo]. O grupo limita o
// valor pelo FORMATO (na dúvida, o resultado do exame fica e só o identificador sai): "nome" = palavras com inicial
// maiúscula (para em número, nome de exame, vírgula ou palavra minúscula); "data" = um token de data; "doc" = só
// dígitos e pontuação; "token" = a palavra seguinte; "plano" = a palavra seguinte se for nome ou código; "id" = um
// código com 4+ dígitos ("Pedido: aumentar carga para 2000 g" fica); "livre" = até o fim do campo. O rótulo vale
// quando vem logo antes de ":" ou de uma tabulação.
const ROTULOS: [string, TipoPii | null, Grupo][] = [
  // #313 tratamento com dois-pontos ("Senhora: Ana") também é rótulo de nome
  ["nome do paciente|nome da mae|nome social|nome|paciente|cliente|mae|senhor|senhora|sr|sr.|sra|sra.|srta|srta.", "nome", "nome"],
  ["rg|identidade", "rg", "doc"], ["cpf", "cpf", "doc"],
  ["data de nascimento|dt nasc|dt. nasc|dt.nasc|dt. nasc.|dt nasc.|dt.nasc.|nascimento|nasc|nasc.|dn", "nascimento", "data"],
  ["endereco|end.|bairro", "endereco", "livre"], ["convenio", "convenio", "token"], ["carteirinha", "convenio", "doc"], ["plano", "convenio", "plano"],
  ["matricula", "convenio", "id"],
  ["medico|medica|medico solicitante|medica solicitante|solicitante|dr|dr.|dra|dra.", "medico", "nome"],
  ["prontuario|protocolo|pedido|requisicao|atendimento|os|o.s.|o.s|os.", "protocolo", "id"],
  // só delimitam (o campo anterior acaba aqui; o valor fica)
  ["idade|sexo|data da coleta|data de coleta|coleta|data|material|metodo|resultado|valor de referencia|valores de referencia|referencia|unidade|exame"
    + "|tel|tel.|telefone|fone|cel|cel.|celular|whatsapp|whats app|e-mail|email|crm|cep|cns", null, "livre"],
];
type InfoRotulo = { antes: string[]; tipo: TipoPii | null; grupo: Grupo };
/** Índice pela ÚLTIMA palavra (a maioria dos ":" do laudo para aqui); grafias mais longas primeiro. */
const POR_ULTIMA = new Map<string, InfoRotulo[]>();
for (const [gs, tipo, grupo] of ROTULOS) for (const g of gs.split("|")) {
  const ws = g.split(" "), ult = ws.pop()!;
  const l = POR_ULTIMA.get(ult) ?? []; l.push({ antes: ws, tipo, grupo }); l.sort((x, y) => y.antes.length - x.antes.length); POR_ULTIMA.set(ult, l);
}
const L = "A-Za-zÀ-ÖØ-öø-ÿ"; // letras latinas (sem a flag u, que deixa a regex mais lenta)
const SEM_ACENTO: Record<string, string> = {};
for (const [base, cs] of Object.entries({ a: "àáâãäå", c: "ç", e: "èéêë", i: "ìíîï", n: "ñ", o: "òóôõö", u: "ùúûü" })) for (const c of cs) SEM_ACENTO[c] = base;
function dobrar(w: string): string { // minúsculas e sem acento, mesmo tamanho
  const l = w.toLowerCase();
  for (let i = 0; i < l.length; i++) if (l.charCodeAt(i) > 127) return l.replace(/[à-ÿ]/g, (c) => SEM_ACENTO[c] ?? c);
  return l;
}
/** Letra latina, "." ou "-" (as palavras de um rótulo: "Nasc.", "E-mail", "O.S."). */
function letraDeRotulo(c: number) {
  return (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 46 || c === 45 || (c >= 0xc0 && c <= 0xff && c !== 0xd7 && c !== 0xf7);
}
/** Início da palavra de rótulo que termina em `e` (até 22 letras), ou -1. */
function inicioPalavra(s: string, e: number): number {
  let j = e; while (j > 0 && e - j < 22 && letraDeRotulo(s.charCodeAt(j - 1))) j--;
  if (j === e || (j > 0 && (letraDeRotulo(s.charCodeAt(j - 1)) || dig(s.charCodeAt(j - 1))))) return -1; // vazia, longa ou colada num número
  return j;
}
/** Rótulo que termina logo antes de `c` (":" ou tabulação): até 3 palavras, a grafia mais longa vence. */
function rotuloAntes(s: string, c: number): { i: number; tipo: TipoPii | null; grupo: Grupo } | null {
  let e = c, k = 0;
  while (e > 0 && k < 3 && (s.charCodeAt(e - 1) === 32 || s.charCodeAt(e - 1) === 9)) { e--; k++; }
  const j = inicioPalavra(s, e);
  if (j < 0) return null;
  const lista = POR_ULTIMA.get(dobrar(s.slice(j, e)));
  if (!lista) return null;
  let antes: { i: number; w: string }[] | null = null; // palavras anteriores, da mais próxima para trás
  for (const r of lista) {
    const n = r.antes.length;
    if (!n) return { i: j, tipo: r.tipo, grupo: r.grupo };
    if (!antes) {
      antes = [];
      for (let p = j; antes.length < 2 && p >= 2 && s.charCodeAt(p - 1) === 32; ) {
        const q = inicioPalavra(s, p - 1); if (q < 0) break;
        antes.push({ i: q, w: dobrar(s.slice(q, p - 1)) }); p = q;
      }
    }
    if (antes.length >= n && r.antes.every((w, x) => antes![n - 1 - x].w === w)) return { i: antes[n - 1].i, tipo: r.tipo, grupo: r.grupo };
  }
  return null;
}
// "Dr. Fulano de Tal" sem dois-pontos: só palavras com inicial maiúscula (com de/da/do/dos/das/e no meio). #239 também
// colado no ponto ("Dra.Odete Pereira")
const RE_DR = new RegExp(`(?<![${L}0-9])D[Rr][Aa]?\\.[ ]{0,3}`, "g");
const MAIUSCULA = /[A-ZÀ-ÖØ-Þ]/;
const CONECTOR = new Set(["de", "da", "do", "dos", "das", "e", "d'"]);
// nomes comuns de exame: um nome próprio nunca "come" o analito da coluna ao lado ("Paciente: Fulano Hemoglobina 13,5")
const ANALITO = new Set(("hemograma hemoglobina hemacias hematocrito vcm hcm chcm rdw leucocitos neutrofilos linfocitos monocitos eosinofilos basofilos "
  + "plaquetas glicose glicemia insulina colesterol hdl ldl vldl triglicerides triglicerideos tsh t3 t4 ferritina ferro vitamina b12 "
  + "creatinina ureia acido urico sodio potassio calcio magnesio fosforo testosterona estradiol cortisol prolactina pcr vhs tgo tgp ast alt "
  + "zinco selenio cobre homocisteina shbg dhea dheas lh fsh progesterona igf ck cpk ldh amilase lipase urina fezes eas vitamina "
  + "gama gt fosfatase bilirrubina albumina proteina proteinas psa hba1c exame resultado material metodo valor valores referencia coleta data sexo idade").split(" "));
const RE_DATA = /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}(?!\d)/y;
const RE_DOC = /\d[\d./-]{0,20}(?:[ \u00a0]\d[\d./-]{0,20}){0,5}(?:-?[xX](?![A-Za-z]))?/y;
const RE_ID = /^[A-Za-z]{0,4}[-./]?\d[\d./-]*[A-Za-z]?$/;
const ESPACO = (c: number) => c === 32 || c === 0xa0;
// palavras-chave que encerram um campo mesmo sem dois-pontos ("Cliente: Fulano, CPF 123…"); testadas só dentro dos valores
const RE_CHAVE = new RegExp(`(?:crm|cpf|rg|cep|cns|tel|telefone|fone|cel|celular|whats ?app|e-?mail)(?![${L}])`, "iy");
const INICIAL_CHAVE = new Set([..."crtfweCRTFWE"].map((c) => c.charCodeAt(0)));
/** Começa uma palavra-chave de contato/documento em `f` (início de palavra)? */
function chaveEm(s: string, f: number): boolean {
  if (!INICIAL_CHAVE.has(s.charCodeAt(f))) return false;
  const a = s.charCodeAt(f - 1);
  if (f > 0 && (letraDeRotulo(a) && a !== 46 && a !== 45 || dig(a))) return false;
  RE_CHAVE.lastIndex = f;
  return RE_CHAVE.test(s);
}

// ---------- padrões ----------
const UF = "AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO";
const SEP = "[ \\t\\u00a0]{0,3}[-/:.]?[ \\t\\u00a0]{0,3}";
const RE_CRM = new RegExp(`(?<![${L}])CRM(?:${SEP}(?:${UF})(?![${L}]))?${SEP}(?:n[º°o.]{0,2}[ \\t]{0,2})?\\d{4,7}(?!\\d)(?:${SEP}(?:${UF})(?![${L}0-9]))?`, "gi");
const RE_CPF = /(?<!\d)(?<!\d[.,])\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}(?!\d)(?![.,]\d)/g;
const RE_CNS = /(?<!\d)(?<!\d[.,])[12789]\d{2}( ?)\d{4}\1\d{4}\1\d{4}(?!\d)(?![.,]\d)/g;
// telefone formatado: DDD entre parênteses ou seguido de separador; celular 9 + 8 dígitos, fixo começa com 2 a 5
const RE_TEL = /(?<![\d+])(?:\+?55[ .-]?)?(?:\((\d{2})\)[ .-]?|(\d{2})[ .-])(?:9[ .]?\d{4}|[2-5]\d{3})[ .-]\d{4}(?!\d)(?![.,]\d)/g;
// sem formatação: só logo depois de um rótulo de contato
const RE_TEL_ROT = new RegExp(`(?<![${L}])(?:tel(?:efone)?|fone|cel(?:ular)?|whats ?app|contato)\\.?[ \\t]{0,3}[:\\-]?[ \\t]{0,3}((?:\\+?55)?\\d{10,11})(?!\\d)`, "gi");
const RE_CEP = /(?<!\d)(?<!\d[.,])\d{5}-\d{3}(?!\d)(?![.,]\d)/g;
const RE_CEP_ROT = new RegExp(`(?<![${L}])cep[ \\t]{0,3}[:.\\-]?[ \\t]{0,3}(\\d{2}\\.?\\d{3}-?\\d{3})(?!\\d)`, "gi");
const RE_MARCA = /\[(?:CPF|CNS|CRM|telefone|e-mail|CEP|dado pessoal|nome|RG|endereço|nascimento|número) removido\]/g;
// #231 RG sem rótulo (NN.NNN.NNN-D, D dígito ou X); endereço (logradouro + nome com inicial maiúscula + número); datas
const RE_RG = /(?<![\d.,])\d{1,2}\.\d{3}\.\d{3}-[\dxX](?![\dA-Za-z])/g;
const RE_LOGR = new RegExp(`(?<![${L}])(?:rua|r\\.|av\\.?|avenida|travessa|trav\\.|tv\\.|alameda|al\\.|rodovia|rod\\.|estrada|pra[cç]a|largo|beco|viela)(?![${L}])[ ]{1,3}`, "gi");
const COMPLEMENTO = new Set(["apto", "apt", "ap", "casa", "bloco", "bl", "sala", "lote", "qd", "quadra", "conj"]);
const RE_DATA_G = /(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)(?![/.-]\d)/g;
const RE_ISO_G = /(?<![\d/.-])(\d{4})-(\d{2})-(\d{2})(?!\d)/g;
// número longo sem unidade (carteirinha, protocolo, atendimento): só no laudo
const RE_NUM_LONGO = /(?<![\d.,])(?:\d{4}(?: \d{4}){2,}|\d(?:\.?\d){6,})(?!\d)(?![.,]\d)/g;
// tratamento seguido de palavra capitalizada que o filtro não levou → suspeito (falha fechada). #239 também colado no
// ponto ("Sra.Odete") e seguido de prenome minúsculo ("Sr. joão"). #355 também Dona, prof./profa., professor(a),
// enfermeiro(a), Mrs. (não Mr./Ms.: "Mr. Olympia"), srª/Sr.ª/Drª e, depois da abreviação com ponto, UMA quebra de linha
// ("Sra.\nzuleica"); palavra inteira (professor, Dona) só com espaço: "Falei com o professor. Ele…" fica
// #371 limite: "Professor Pardal" conta como nome (Pardal também é sobrenome): o texto da pessoa fica suspeito e o da IA
// perde o "Pardal"
const RE_SUSPEITO = new RegExp(`(?<![${L}])(?:(?:(?:d|s)r(?:a|\\.?ª)?|srta|profa?|mrs)(?:\\.[ \\t]{0,3}(?:\\r?\\n[ \\t]{0,3})?|[ \\t]{1,3})`
  + `|(?:doutora?|senhora?|paciente)(?:\\.[ \\t]{0,3}|[ \\t]{1,3})|(?:dona|professora?|enfermeir[ao])[ \\t]{1,3})`, "gi");
/** #355 grupo do tratamento (pela grafia sem pontuação): S = Sr/Sra/Srta/senhor(a) (uma palavra minúscula com cara de
 *  nome basta), D = Dr/Dra/doutor(a) (idem, menos especialidade), P = paciente (precisa de sobrenome ou prenome depois),
 *  O = Dona, Mrs., prof./professor(a)/enfermeiro(a) (minúscula só se for prenome comum: "a dona troca o treino" fica). */
const GRUPO_TRAT: Record<string, "S" | "D" | "P" | "O"> = { sr: "S", sra: "S", srta: "S", senhor: "S", senhora: "S",
  dr: "D", dra: "D", doutor: "D", doutora: "D", paciente: "P" };
// #355 depois de Dr./Dra., especialidade ou cargo não é nome ("a dra. nutricionista", "o dr. ortopedista", "dr. clínico geral")
const ESPECIALIDADE: ReadonlySet<string> = new Set(("nutri endocrino orto cardio fisio gineco dermato neuro uro oftalmo otorrino clinico clinica "
  + "cirurgiao cirurgia geral particular plantao residente responsavel familia").split(" "));
const ESPECIALIDADE_FIM = /(?:ista|logo|loga|atra|euta)$/;
// #355 depois de um nome raro em -e/-ar/-er/-ir ("a senhora zuleide ligou"): verbo no passado ou de fala; verbo de
// verdade ("a senhora consegue fazer", "sente dor") não é seguido disso
const DEPOIS_DO_NOME: ReadonlySet<string> = new Set("disse veio foi vai era estava esteve teve fez trouxe quis deu tinha ficava chegava mora falava ligava".split(" "));
const PALAVRA_NOME = /^[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’]{0,29}(?:-[A-Za-zÀ-ÖØ-öø-ÿ]{1,20})?$/;
// palavras que NUNCA entram num nome solto (cortam a sequência): tratamentos (o "Dr Fulano" sem ponto vira suspeito),
// começo de frase comum e termos de treino e de exame ("Supino Reto", "Elevação Lateral", "Proteína C Reativa")
const EXCECOES: ReadonlySet<string> = new Set(("dr dra sr sra srta doutor doutora senhor senhora paciente cliente dona resp responsavel tecnico "
  + "hoje ontem amanha agora depois antes treino treinei treinar semana dia mes ano obs observacao segunda terca quarta quinta sexta sabado domingo "
  + "supino reto inclinado declinado rosca scott martelo direta alternada concentrada remada baixa alta curvada cavalinho unilateral bilateral "
  + "puxada pulldown pullover desenvolvimento arnold militar elevacao lateral frontal posterior agachamento smith hack livre bulgaro sumo afundo "
  + "passada stiff terra levantamento leg press extensora flexora cadeira mesa abdutora adutora panturrilha crucifixo voador peck deck crossover "
  + "cross triceps biceps testa frances corda pulley polia barra halter halteres kettlebell banco maquina prancha abdominal gluteo ponte hip thrust "
  + "esteira bike bicicleta eliptico escada corrida caminhada natacao zona serie series ombro peito costas perna pernas bracos core cardio "
  + "laboratorio exame exames resultado completo referencia valores metodo material sangue soro plasma jejum total reativa livre data coleta "
  + "masculino feminino sexo idade unidade medico medica solicitante convenio plano "
  // #355 o que vem depois de professor/enfermeira/Mr. sem ser nome ("professor Personal", "enfermeira Chefe", "Mr. Olympia")
  + "personal trainer chefe educacao fisica olympia").split(" "));
// #313 sobrenomes muito comuns: só servem para ligar "Silva\tMaria" (sobrenome antes do prenome, separador mole); sozinhos
// nunca cortam nada. Ficam de fora os que também são palavra comum (dias, ramos, campos, nascimento...)
const SOBRENOMES: ReadonlySet<string> = new Set(("silva santos oliveira souza sousa rodrigues ferreira alves pereira lima gomes costa ribeiro "
  + "martins carvalho almeida lopes soares fernandes vieira barbosa rocha andrade moreira nunes marques machado mendes freitas "
  + "cardoso goncalves santana teixeira araujo melo mello castro correia cavalcanti monteiro moura batista azevedo barros rezende "
  + "coelho farias cunha miranda medeiros brito moraes morais pires borges duarte fonseca siqueira vasconcelos quintanilha brandao").split(" "));
// #346 espaço Unicode (NBSP, U+2000–U+200A, fino, matemático, ideográfico) vira espaço comum, quebra Unicode vira "\n" e
// caractere invisível (U+00AD, U+200B, U+2060, U+FEFF) sai, antes de tudo: "Maria\u2003Silva" separa as palavras como
// "Maria Silva" e "Sra.\u200bZuleica" é "Sra.Zuleica". Roda antes de indexar (os índices são os do texto já trocado).
const RE_ESPACO_UNI = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, RE_QUEBRA_UNI = /[\u000b\u000c\u0085\u2028\u2029]/g;
const RE_INVISIVEL = /[\u00ad\u200b\u2060\ufeff]/g;
const espacos = (s: string) => s.replace(RE_ESPACO_UNI, " ").replace(RE_QUEBRA_UNI, "\n").replace(RE_INVISIVEL, "");
// #346 depois de Sr/Sra/senhora, palavra minúscula que não é nome: verbo no presente em -a, adjetivo, advérbio, preposição
// ou papel ("Senhora disse que sim", "Sr. menos carga"); os outros verbos saem pela terminação (VERBO)
const POS_TRATAMENTO: ReadonlySet<string> = new Set(("disse diz fala pede manda chega liga veio vem volta pergunta acha quer pode faz fez "
  + "viu ve sabe gosta treina ajuda mora trabalha usa toma anda caminha pega deixa leva traz tenta espera procura chama olha precisa ama adora "
  + "odeia acorda janta almoca cozinha estuda malha levanta senta para nada esta estava tem tinha vai foi era "
  + "recomenda indica orienta receita libera solicita examina avalia explica passa atende opera "
  + "simpatica simpatico gentil educada educado idosa idoso jovem legal chata chato nova novo velha velho bonita bonito querida querido "
  + "treinador treinadora professor professora personal instrutor instrutora vizinho vizinha obrigado obrigada desculpa valeu claro certo "
  + "mais menos bem mal muito pouco bastante demais tanto quase tambem ainda sempre nunca so ja nao sim aqui ali la ai entao logo cedo tarde "
  + "melhor pior hoje amanha ontem agora depois antes sobre entre apos ate contra desde sem com para pra por como quando onde porque pois mas").split(" "));
// terminações de verbo (infinitivo, gerúndio, passado, presente em -e e plural) e advérbio em -mente: "a senhora consegue",
// "se a senhora sentir dor", "o senhor saiu". Nome comum terminado assim já foi pego antes como prenome (PRENOMES).
const VERBO = /(?:ar|er|ir|ndo|ou|iu|eu|am|em|ava|mente|e)$/;
const DDD = new Set("11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(" "));

const dig = (c: number) => c >= 48 && c <= 57;
function cpfValido(s: string): boolean {
  let d = "";
  for (let i = 0; i < s.length; i++) if (dig(s.charCodeAt(i))) d += s[i];
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += (d.charCodeAt(i) - 48) * (n + 1 - i);
    if (((soma * 10) % 11) % 10 !== d.charCodeAt(n) - 48) return false;
  }
  return true;
}
function cnsValido(s: string): boolean {
  let soma = 0, k = 15;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (dig(c)) soma += (c - 48) * k--; }
  return k === 0 && soma % 11 === 0;
}
function marcadorEm(s: string, i: number): number {
  if (s.charCodeAt(i) !== 91) return 0;
  for (const m of MARCADORES_PII) if (s.startsWith(m, i)) return m.length;
  return 0;
}
const BRANCO = (c: number) => c === 32 || c === 0xa0 || c === 9;
/** #239 Separador entre palavras de um nome: espaços ou tabulações, sem quebra de linha (#313 sem limite de quantidade:
 *  "Maria     Silva" não deixa o sobrenome). Devolve o início da próxima palavra (ou -1) e se o separador é "mole"
 *  (tabulação ou 2+ espaços: pode ser outra coluna, então a palavra seguinte precisa ter cara de nome). */
function proximaPalavra(s: string, q: number, lim: number): { r: number; mole: boolean } {
  let r = q, tab = false;
  while (r < lim && BRANCO(s.charCodeAt(r))) { if (s.charCodeAt(r) === 9) tab = true; r++; }
  return r === q || r >= lim ? { r: -1, mole: false } : { r, mole: tab || r - q > 1 };
}
/** #313 Depois da palavra que termina em `q` vem um número (só espaço/tabulação no meio)? Com separador mole, é a coluna
 *  de um analito ("Maria     Transferrina 220 mg/dL"), não um sobrenome. */
function seguidoDeNumero(s: string, q: number): boolean {
  let r = q; while (r < s.length && r - q < 64 && BRANCO(s.charCodeAt(r))) r++;
  return r > q && dig(s.charCodeAt(r));
}
/** #346 "SOBRENOME, PRENOME": a palavra `limpo` (já sem a vírgula que termina em `q`) é sobrenome comum da lista e logo
 *  depois (só espaços, mesma linha; tabulação é outra coluna) vem um prenome comum, ou um nome da conta já marcado
 *  (`nomeEm`). "Silva, Maria Souza", "SILVA,  MARIA"; "Obrigado, Maria" e "OBRIGADO, MARIA" não ligam (sobrenome fora da
 *  lista é o item 4 da #346, lista do IBGE). */
function inversao(s: string, limpo: string, d: string, q: number, lim: number, nomeEm?: (i: number) => boolean): boolean {
  if (!SOBRENOMES.has(d) || !PALAVRA_NOME.test(limpo)) return false;
  let r = q;
  if (q < lim && !BRANCO(s.charCodeAt(q))) { if (s[q - 1] !== ",") return false; } // #355 colado na vírgula: "Silva,Maria"
  else { const nx = proximaPalavra(s, q, lim); if (nx.r < 0 || s.slice(q, nx.r).includes("\t")) return false; r = nx.r; }
  let e = r; while (e < lim && e - r < 31 && !ehEspaco(s.charCodeAt(e)) && !",;.:!?)]}\"|".includes(s[e])) e++;
  const w = s.slice(r, e);
  if (!PALAVRA_NOME.test(w)) return false;
  const dw = dobrar(w);
  if (temPrenome(dw) || (!!nomeEm && nomeEm(r) && nomeEm(e - 1))) return true;
  // #355 caixa alta dos dois lados ("QUINTANILHA, ZULEICA") é o formato do laudo: liga mesmo com prenome fora da lista,
  // menos palavra do vocabulário ("SILVA, SEGUNDA", "COSTA, OMBRO", "ROCHA, TSH")
  // #364 nem alimento ("LIMA, LIMÃO", "COSTA, FEIJÃO"): nenhum prenome da lista sai por isso (temPrenome vem antes)
  return caixaAlta(limpo) && caixaAlta(w) && w.length >= 3 && !vocabulario(dw) && !siglaComHifen(dw) && !ALIMENTO.has(dw);
}
const ALIMENTO: ReadonlySet<string> = new Set(("limao laranja abacaxi banana maca mamao melao melancia uva morango manga pera goiaba "
  + "acerola maracuja feijao arroz pao macarrao batata mandioca aipim frango carne peixe ovo ovos queijo leite iogurte cafe cha suco "
  + "agua salada tomate alface cenoura brocolis requeijao presunto camarao salmao atum aveia granola tapioca cuscuz pipoca chocolate").split(" "));
/** #364 A palavra em [p, q) (logo antes de um ":" em q) é parte do nome, não o próximo rótulo: inicial maiúscula, sobrenome
 *  ou prenome comum e nenhum rótulo conhecido termina ali ("Silva:" e "Maria:" sim; "Leito:", "Convênio:", "Nome:" não). */
function nomeAntesDeDoisPontos(s: string, p: number, q: number, depoisDeNome = false, minuscula = false): boolean {
  const w = s.slice(p, q), d = dobrar(w);
  // #371 dentro do campo de nome o prenome em minúscula também é nome ("Paciente: ana: 34 anos")
  if (minuscula && !PALAVRA_NOME.test(w)) return /^\p{L}+$/u.test(w) && temPrenome(d) && !rotuloAntes(s, q);
  // #371 "Rosa"/"Glória" também são palavras comuns: só contam como nome quando vêm depois de outro nome ("Fulano Rosa: 12")
  return PALAVRA_NOME.test(w) && (SOBRENOMES.has(d) || temPrenome(d) || (depoisDeNome && NOME_COMUM.has(d))) && !rotuloAntes(s, q);
}
const NOME_COMUM: ReadonlySet<string> = new Set(["rosa", "gloria"]);
const caixaAlta = (w: string) => w === w.toUpperCase() && w !== w.toLowerCase();
/** Analito ou sigla com hífen ("Pró-BNP", "Anti-HBs", "Raio-X", "Gama-GT"): uma parte curta que não é prenome, ou termo de exame/treino. */
function siglaComHifen(d: string): boolean {
  if (!d.includes("-")) return false;
  for (const x of d.split("-")) if ((x.length <= 3 && !PRENOMES.has(x)) || ANALITO.has(x) || EXCECOES.has(x)) return true;
  return false;
}
/** Fim do nome próprio que começa em `v` (até `lim`): palavras com inicial maiúscula, com de/da/do/e no meio. #239 também
 *  atravessa tabulação e espaço duplo, desde que a palavra seguinte tenha cara de nome (não é letra solta, termo nem analito). */
function fimNome(s: string, v: number, lim: number): number {
  // #355 sem teto de palavras nem de letras (o fim de um nome muito longo não sobra): o laço só anda para a frente e quem
  // chama limita `lim` (campo, próximo "Dr.") ou pula o que já foi achado (suspeitos), então segue linear
  let p = v, fim = v, mole = false, ant = { limpo: "", d: "" };
  for (let palavras = 0; p < lim; ) {
    let q = p; while (q < lim && q - p < 64 && !BRANCO(s.charCodeAt(q)) && !"\n\r|:".includes(s[q])) q++;
    if (q - p >= 64 && q < lim && !BRANCO(s.charCodeAt(q)) && !"\n\r|:".includes(s[q])) {
      // #355 palavra com mais de 64: só entra se for toda de letras (nome longo sai inteiro); senão o nome acaba antes
      // dela. Cada trecho de letras é lido uma vez (quem chama pula o que já achou): linear até em "Dr.Dr1Dr.Dr1…"
      if (!SO_LETRAS.test(s.slice(p, q))) break;
      while (q < lim && letraDeNome(s.charCodeAt(q))) q++;
      for (let k = 0; k < 3 && q < lim && ",;.".includes(s[q]); k++) q++;
      if (q < lim && !BRANCO(s.charCodeAt(q)) && !"\n\r|:".includes(s[q])) break;
    }
    if (q < lim && s[q] === ":") { // palavra antes de ":" é o próximo rótulo; #364 menos sobrenome ou prenome comum que não
      // é rótulo conhecido ("Dr. Odalino Silva: retorno" tira o Silva; "Dr. Fulano Leito: 12" deixa o Leito)
      // #371 espaço duplo não esconde o nome (só tabulação antes da palavra encerra); fimNome só roda onde se espera um nome (depois de Dr./rótulo)
      let tabAntes = false; for (let k = p - 1; k >= 0 && BRANCO(s.charCodeAt(k)); k--) if (s.charCodeAt(k) === 9) { tabAntes = true; break; }
      if (!(mole && tabAntes) && nomeAntesDeDoisPontos(s, p, q, true)) fim = q;
      break;
    }
    const w = s.slice(p, q);
    let t = w.length; while (t > 0 && (w[t - 1] === "," || w[t - 1] === ";")) t--; // laço, não regex com "+$" (quadrática)
    const limpo = w.slice(0, t), d = dobrar(limpo).replace(/\.$/, "");
    if (w === "," && palavras === 1 && inversao(s, ant.limpo, ant.d, q, lim)) { // #355 "SILVA , MARIA": a vírgula solta liga
      const nx = proximaPalavra(s, q, lim); if (nx.r < 0) break;
      p = nx.r; mole = nx.mole; continue;
    }
    if (CONECTOR.has(d) && palavras > 0) { /* só vale se vier outro nome depois */ }
    else if (!MAIUSCULA.test(limpo[0] ?? "") || /\d/.test(limpo) || ANALITO.has(d) || chaveEm(s, p)
      || (mole && (limpo.length < 2 || EXCECOES.has(d) || siglaComHifen(d) || seguidoDeNumero(s, q)))) break;
    else {
      palavras++; ant = { limpo, d };
      // #346 ponto final fecha o nome e fica no texto ("Dr. Odalina. Supino Reto"); inicial com ponto ("J.") segue
      if (limpo.length > 2 && limpo.endsWith(".")) { fim = p + limpo.length - 1; break; }
      fim = p + limpo.length;
    }
    if (q >= lim || (limpo.length < w.length && !(palavras === 1 && w.length === limpo.length + 1 && w.endsWith(",") && inversao(s, limpo, d, q, lim)))) break;
    const nx = proximaPalavra(s, q, lim); if (nx.r < 0) break;
    p = nx.r; mole = nx.mole;
  }
  return fim;
}
const MINUSCULA = /[a-zß-öø-ÿ]/;
const SO_LETRAS = /^[A-Za-zÀ-ÖØ-öø-ÿ'’-]+$/;
const letraDeNome = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 39 || c === 0x2019 || c === 45 || (c >= 0xc0 && c <= 0xff && c !== 0xd7 && c !== 0xf7);
const PALAVRA_LETRAS = /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’]{0,29}(?:-[A-Za-zÀ-ÖØ-öø-ÿ]{1,20})?$/;
/** #239 Nome minúsculo logo depois de um rótulo de nome ("paciente: joao silva"): só se a 1ª palavra for prenome comum;
 *  segue por palavras só de letras (para em número, pontuação, nome de exame, termo de treino ou próximo rótulo). */
function fimNomeMinusculo(s: string, v: number, lim: number): number {
  let p = v, fim = v, mole = false;
  for (let palavras = 0; p < lim && palavras < 8; ) {
    let q = p; while (q < lim && q - p < 52 && !BRANCO(s.charCodeAt(q)) && !"\n\r|:".includes(s[q])) q++;
    if (q < lim && s[q] === ":") break;
    const w = s.slice(p, q), limpo = w.replace(/[,;.]+$/, ""), d = dobrar(limpo);
    if (CONECTOR.has(d) && palavras > 0) { /* só vale se vier outro nome depois */ }
    else if (!PALAVRA_LETRAS.test(limpo) || ANALITO.has(d) || EXCECOES.has(d) || chaveEm(s, p) || (palavras === 0 && !temPrenome(d))
      || (mole && (limpo.length < 2 || siglaComHifen(d) || seguidoDeNumero(s, q)))) break;
    else { fim = p + limpo.length; palavras++; }
    if (limpo.length < w.length || q >= lim) break;
    const nx = proximaPalavra(s, q, lim); if (nx.r < 0) break;
    p = nx.r; mole = nx.mole;
  }
  return fim;
}
const fimToken = (s: string, v: number, lim: number) => { let q = v; while (q < lim && !ESPACO(s.charCodeAt(q))) q++; return q; };
function casa(re: RegExp, s: string, v: number, lim: number): number {
  re.lastIndex = v; const m = re.exec(s);
  return m ? Math.min(v + m[0].length, lim) : v;
}
const LOCAL = /[A-Za-z0-9._%+\-]/, DOMINIO = /[A-Za-z0-9.\-]/;

/** Troca CPF, CNS, CRM, telefone, e-mail, CEP e os campos por rótulo (nome, RG, nascimento, endereço, convênio, médico,
 *  protocolo) por marcadores. Valores de resultado de exame, séries, cargas e datas sem rótulo de nascimento ficam. */
export function filtrarPii(texto: string, opcoes: OpcoesPii = {}): ResultadoPii {
  const removidos = zeros();
  // NFC: "João" decomposto (NFD) vira a mesma grafia que as listas e os dados da conta; #346 espaço Unicode vira espaço
  const s = typeof texto === "string" ? espacos(texto.normalize("NFC")) : "";
  const n = s.length;
  if (!n) return { texto: s, removidos, total: 0 };
  const ocupado = new Uint8Array(n);
  const trechos: { i: number; f: number; tipo: TipoPii; marca: string; fora?: boolean }[] = [];
  const nomePorInicio = new Map<number, (typeof trechos)[number]>(); // #346 nome solto pelo início (englobar em O(tamanho))
  // ocupado: 1 = trecho tomado, 2 = trecho de nome solto (#346 um nome solto maior pode englobá-lo: conta "Maria" em
  // "Silva, Maria Souza" vira um marcador só, sem sobrar "Silva" nem "Souza")
  const tomar = (i: number, f: number, tipo: TipoPii, marca = MARCA[tipo]) => {
    if (f <= i) return;
    const dentro: (typeof trechos)[number][] = [];
    for (let k = i; k < f; k++) {
      if (!ocupado[k]) continue;
      const t = ocupado[k] === 2 && marca === NOME_SOLTO ? nomePorInicio.get(k) : undefined;
      if (!t || t.f > f) return; // outro tipo, ou nome que começa antes/acaba depois: só engloba inteiro
      dentro.push(t); k = t.f - 1;
    }
    for (const t of dentro) { t.fora = true; nomePorInicio.delete(t.i); }
    const t = { i, f, tipo, marca };
    ocupado.fill(marca === NOME_SOLTO ? 2 : 1, i, f); trechos.push(t);
    if (marca === NOME_SOLTO) nomePorInicio.set(i, t);
  };

  // 1) rótulos: acha todos (os que removem e os que só delimitam) e corta cada valor até o fim do campo
  const delimR: number[] = [], delimD: number[] = []; // inícios de rótulo e de "Dr.", cada um já em ordem
  const rot: { v: number; tipo: TipoPii; grupo: Grupo }[] = [];
  let ultimo = -1;
  for (let dp = s.indexOf(":"), tb = s.indexOf("\t"); dp !== -1 || tb !== -1; ) { // cada ":" e tabulação, em ordem
    let c: number;
    if (tb === -1 || (dp !== -1 && dp < tb)) { c = dp; dp = s.indexOf(":", dp + 1); } else { c = tb; tb = s.indexOf("\t", tb + 1); }
    const r = rotuloAntes(s, c);
    if (!r || r.i === ultimo) continue;
    ultimo = r.i; delimR.push(r.i);
    if (r.tipo) rot.push({ v: c + 1, tipo: r.tipo, grupo: r.grupo });
  }
  const drs: { v: number; f: number }[] = [];
  RE_DR.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = RE_DR.exec(s)); ) {
    delimD.push(m.index);
    const v = m.index + m[0].length;
    if (MAIUSCULA.test(s[v] ?? "")) drs.push({ v, f: n }); // "Dr. [marcador]" só delimita (idempotência)
  }
  const ds: number[] = []; // junta as duas listas ordenadas
  for (let a = 0, b = 0; a < delimR.length || b < delimD.length; ) ds.push(b >= delimD.length || (a < delimR.length && delimR[a] < delimD[b]) ? delimR[a++] : delimD[b++]);
  let pd = 0;
  const proximo = (v: number) => { // primeiro delimitador em v ou depois; v só cresce (rótulos em ordem, depois os "Dr.")
    if (pd > 0 && ds[pd - 1] >= v) pd = 0;
    while (pd < ds.length && ds[pd] < v) pd++;
    return pd < ds.length ? ds[pd] : n;
  };
  const aparar = (v: number, f: number) => { while (f > v && " ,;-–—/:(".includes(s[f - 1])) f--; return f; };

  for (const r of rot) {
    let v = r.v;
    while (v < n && (ESPACO(s.charCodeAt(v)) || s.charCodeAt(v) === 9)) v++;
    let jaFiltrado = false;
    for (;;) { // idempotência: valor de rótulo já trocado → o campo já foi filtrado; marcador de padrão (CPF…) é pulado
      const k = marcadorEm(s, v); if (!k) break;
      if (s.startsWith(ROTULADO, v)) { jaFiltrado = true; break; }
      v += k;
      const a = s.charCodeAt(v + 1);
      if (s.charCodeAt(v) === 32 && a !== 32 && a !== 9) v++; else break;
    }
    if (jaFiltrado) continue;
    const lim = proximo(v);
    let f = v, esp = -1;
    const campoNome = r.grupo === "nome"; // #239 o nome atravessa tabulação e espaço duplo (fimNome decide onde para)
    for (; f < lim; f++) {
      const c = s.charCodeAt(f);
      if (c === 10 || c === 13 || c === 124 || (c === 9 && !campoNome)) break; // fim da linha, tabulação ou "|"
      if (ESPACO(c) || c === 9) {
        if (!campoNome && ESPACO(s.charCodeAt(f + 1))) break;
        if (!BRANCO(s.charCodeAt(f - 1))) esp = f;
        continue;
      }
      if (c === 58) { // ":" de qualquer rótulo, conhecido ou não: o campo acaba antes; #364 menos sobrenome ou prenome comum
        // num campo de nome ("Paciente: João Pedro Silva: 12 anos"; "Paciente: Fulano Quarto: 3" deixa o Quarto)
        // #371 e o prenome sozinho ("Paciente: Ana: 34 anos"); a palavra do ":" começa depois do último branco (espaço duplo ou tab não
        // enganam) e tabulação antes dela encerra o campo ("Paciente: Ana<TAB>Rosa: faixa" deixa o Rosa, como antes)
        let ini = f; while (ini > v && !BRANCO(s.charCodeAt(ini - 1))) ini--;
        let tab = false; for (let k = v; k < ini; k++) if (s.charCodeAt(k) === 9) { tab = true; break; }
        const nomeFim = campoNome && (ini > v ? nomeAntesDeDoisPontos(s, ini, f, true, true) && !tab : nomeAntesDeDoisPontos(s, v, f, false, true));
        if (!nomeFim) f = esp >= v ? esp : v;
        break;
      }
      if (c === 91 && marcadorEm(s, f)) break;
      if (chaveEm(s, f)) break;
    }
    const g = r.grupo;
    if (g === "nome") f = MINUSCULA.test(s[v] ?? "") ? fimNomeMinusculo(s, v, f) : fimNome(s, v, f);
    else if (g === "data") f = casa(RE_DATA, s, v, f);
    else if (g === "doc") f = casa(RE_DOC, s, v, f);
    else if (g === "token" || g === "plano" || g === "id") {
      const t = fimToken(s, v, Math.min(f, v + 64)); let e = t; while (e > v && ",;.".includes(s[e - 1])) e--; // laço: sem "+$" quadrático
      const w = s.slice(v, e);
      const ident = RE_ID.test(w) && (w.match(/\d/g)?.length ?? 0) >= 4;
      if (g === "id" && !ident) continue;
      if (g === "plano" && !ident && !(MAIUSCULA.test(w[0] ?? "") && !/\d/.test(w))) continue;
      f = t;
    }
    f = aparar(v, f);
    if (f <= v) continue;
    tomar(v, f, r.tipo, ROTULADO);
  }
  for (const d of drs) {
    tomar(d.v, aparar(d.v, fimNome(s, d.v, proximo(d.v))), "medico", ROTULADO);
  }

  // 2) padrões (ordem = prioridade quando dois se sobrepõem)
  for (let at = s.indexOf("@"); at !== -1; at = s.indexOf("@", at + 1)) {
    let a = at; while (a > 0 && at - a < 64 && LOCAL.test(s[a - 1])) a--;
    while (a < at && s[a] === ".") a++;
    if (a === at) continue;
    let b = at + 1; while (b < n && b - at <= 253 && DOMINIO.test(s[b])) b++;
    while (b > at + 1 && (s[b - 1] === "." || s[b - 1] === "-")) b--;
    const dom = s.slice(at + 1, b), ponto = dom.lastIndexOf(".");
    if (ponto > 0 && /^[A-Za-z]{2,}$/.test(dom.slice(ponto + 1))) tomar(a, b, "email");
  }
  const cada = (re: RegExp, tipo: TipoPii, ok: (m: RegExpExecArray) => boolean = () => true, grupo = 0) => {
    re.lastIndex = 0;
    for (let m: RegExpExecArray | null; (m = re.exec(s)); ) {
      if (!ok(m)) { re.lastIndex = m.index + 1; continue; }
      const i = grupo ? m.index + m[0].length - m[grupo].length : m.index;
      tomar(i, m.index + m[0].length, tipo);
    }
  };
  cada(RE_CNS, "cns", (m) => cnsValido(m[0]));
  cada(RE_CPF, "cpf", (m) => cpfValido(m[0]));
  cada(RE_CRM, "crm");
  cada(RE_TEL_ROT, "telefone", () => true, 1);
  cada(RE_TEL, "telefone", (m) => DDD.has(m[1] ?? m[2]));
  cada(RE_CEP_ROT, "cep", () => true, 1);
  cada(RE_CEP, "cep");

  // 3) #231 sem rótulo: RG, identificadores da conta, endereço, nomes com prenome comum, número longo (laudo) e datas
  RE_RG.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = RE_RG.exec(s)); ) tomar(m.index, m.index + m[0].length, "rg", RG_SOLTO);
  const conta = opcoes.conta ?? null;
  if (conta) contaNoTexto(s, conta, tomar);
  enderecos(s, tomar);
  nomesSoltos(s, ocupado, tomar);
  if (opcoes.exame) {
    RE_NUM_LONGO.lastIndex = 0;
    for (let m: RegExpExecArray | null; (m = RE_NUM_LONGO.exec(s)); ) {
      const f = m.index + m[0].length;
      let q = f; while (q < n && q - f < 3 && (s.charCodeAt(q) === 32 || s.charCodeAt(q) === 9)) q++;
      if (q > f && ehUnidade(s.slice(q, fimToken(s, q, Math.min(n, q + 20))))) continue; // "5120000 /mm³" é resultado
      tomar(m.index, f, "protocolo", NUM_SOLTO);
    }
  }
  datas(s, conta?.nascimento ?? null, new Date(opcoes.hoje ?? Date.now()).getUTCFullYear(), trechos, tomar);

  if (!trechos.length) return { texto: s, removidos, total: 0 };
  { let w = 0; for (const t of trechos) if (!t.fora) trechos[w++] = t; trechos.length = w; } // tira os englobados (sem spread)
  trechos.sort((a, b) => a.i - b.i);
  let out = "", p = 0, total = 0, ant: { f: number; marca: string } | null = null;
  for (const t of trechos) {
    // nome inteiro vira UM marcador ("Zuleica Quintanilha Brandão" → "[nome removido]")
    if (ant && ant.marca === NOME_SOLTO && t.marca === NOME_SOLTO && /^[ \t ]{1,4}(?:(?:de|da|do|dos|das|e) )?$/i.test(s.slice(ant.f, t.i))) { p = t.f; ant = t; continue; }
    out += s.slice(p, t.i) + t.marca; p = t.f; removidos[t.tipo]++; total++; ant = t;
  }
  return { texto: out + s.slice(p), removidos, total };
}

type Tomar = (i: number, f: number, tipo: TipoPii, marca?: string) => void;
const ehEspaco = (c: number) => c === 32 || c === 0xa0 || c === 9 || c === 10 || c === 13;
/** Minúsculas e sem acento com o MESMO tamanho (os índices batem com o texto original). */
function dobrarIgual(s: string): string {
  const o: string[] = new Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 65 && c <= 90) o[i] = String.fromCharCode(c + 32);
    else if (c >= 0xc0 && c <= 0xff) { const ch = String.fromCharCode(c <= 0xde && c !== 0xd7 ? c + 32 : c); o[i] = SEM_ACENTO[ch] ?? ch; }
    else o[i] = s[i];
  }
  return o.join("");
}
const letraOuDigito = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || dig(c) || (c >= 0xc0 && c <= 0xff && c !== 0xd7 && c !== 0xf7);

/** Nome, sobrenome e o e-mail (inteiro ou só a parte antes do @) da própria conta, como palavra inteira. */
function contaNoTexto(s: string, conta: ContaPii, tomar: Tomar) {
  const palavras = new Set<string>();
  for (const v of [conta.nome, conta.sobrenome]) {
    if (typeof v !== "string") continue;
    for (const w of dobrarIgual(v.normalize("NFC")).split(/[\s-]+/)) if (w.length >= 3 && w.length <= 40 && !CONECTOR.has(w) && /^[a-zß-ÿ'’]+$/.test(w)) palavras.add(w);
  }
  const email = typeof conta.email === "string" ? dobrarIgual(conta.email.normalize("NFC").trim()) : "";
  const local = email.includes("@") ? email.slice(0, email.indexOf("@")) : "";
  if (!palavras.size && local.length < 4) return;
  const fs = dobrarIgual(s); // s já vem em NFC do filtrarPii (mesmo tamanho: índices batem)
  const achar = (w: string, sep: (c: number) => boolean) => {
    for (let i = fs.indexOf(w); i !== -1; i = fs.indexOf(w, i + 1)) {
      const a = i > 0 ? fs.charCodeAt(i - 1) : 32, b = i + w.length < fs.length ? fs.charCodeAt(i + w.length) : 32;
      if (!sep(a) || !sep(b)) continue;
      tomar(i, i + w.length, "nome", NOME_SOLTO);
    }
  };
  if (email.length >= 6) achar(email, (c) => !letraOuDigito(c) && c !== 46 && c !== 45 && c !== 95 && c !== 43);
  if (local.length >= 4 && local.length <= 64) achar(local, (c) => !letraOuDigito(c) && c !== 46 && c !== 45 && c !== 95 && c !== 43 && c !== 64);
  for (const w of palavras) achar(w, (c) => !letraOuDigito(c));
}

/** Logradouro + nome com inicial maiúscula + número (+ complemento): "Rua das Palmeiras, 250 apto 12". */
function enderecos(s: string, tomar: Tomar) {
  const NUMERO = /^\d{1,5}[A-Za-z]?$/;
  RE_LOGR.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = RE_LOGR.exec(s)); ) {
    let p = m.index + m[0].length, nomes = 0, fim = -1, compl = false;
    for (let k = 0; k < 12 && p < s.length; k++) {
      const q = fimToken(s, p, Math.min(s.length, p + 40));
      const w = s.slice(p, q).replace(/[,;]$/, ""), d = dobrar(w).replace(/\.$/, "");
      if (fim < 0) { // nome do logradouro até o número
        if (NUMERO.test(w) && nomes > 0) fim = p + w.length;
        else if (MAIUSCULA.test(w[0] ?? "") && /^[^\d[]{1,30}$/.test(w)) nomes++;
        else if (!CONECTOR.has(d) && !(nomes > 0 && /^n[º°o.]{1,2}$/i.test(w))) break;
      } else if (!compl && COMPLEMENTO.has(d)) compl = true; // "apto 12", "casa 3"
      else { if (compl && NUMERO.test(w)) fim = p + w.length; break; }
      if (q >= s.length || s.charCodeAt(q) !== 32) break;
      p = q + 1;
    }
    if (fim > 0) tomar(m.index, fim, "endereco", END_SOLTO);
  }
}

/** Palavra (ou uma das partes com hífen: "Maria-Silva") é prenome comum? */
function temPrenome(d: string): boolean {
  if (PRENOMES.has(d)) return true;
  if (!d.includes("-")) return false;
  for (const x of d.split("-")) if (PRENOMES.has(x)) return true;
  return false;
}
// #371 lista curta de lugar, alimento e "São/Santa/Santo": só valem para nomesSoltos, logo antes de ":"
const LUGAR_OU_ALIMENTO: ReadonlySet<string> = new Set("clinica hospital farmacia padaria restaurante academia escola colegio igreja parque bolo torta biscoito bolacha doce pudim".split(" "));
const SANTO: ReadonlySet<string> = new Set(["sao", "santa", "santo"]);
/** #371 Só no começo do texto ou da linha: depois de rótulo ("Acompanhante:"), de nome ("Ana Souza,") ou de qualquer palavra
 *  na mesma linha, a exceção de lugar não vale. */
function comecoDeLinha(s: string, i: number): boolean {
  let quebra = false;
  for (; i > 0 && ehEspaco(s.charCodeAt(i - 1)); i--) { const c = s.charCodeAt(i - 1); if (c === 10 || c === 13) quebra = true; }
  return i === 0 || (quebra && !":,".includes(s[i - 1]));
}
/** #371 "Bolo Maria:", "São Paulo:", "Clínica Santa Maria:": [lugar ou alimento] [São/Santa/Santo] + UM prenome e ":", no
 *  começo da linha. No erro, sobra no máximo um prenome sozinho, que o filtro já deixa ("Maria: arroz"); sobrenome, hífen ou
 *  2+ nomes cortam. */
function lugarComPrenome(s: string, ini: number, fim: number): boolean {
  if (s[fim] !== ":" || fim - ini > 60 || !comecoDeLinha(s, ini)) return false;
  const ws = dobrar(s.slice(ini, fim)).split(/[ \t\u00a0]+/), nome = ws.pop()!;
  if (!PRENOMES.has(nome) || SOBRENOMES.has(nome)) return false;
  if (ws.length === 2) return LUGAR_OU_ALIMENTO.has(ws[0]) && SANTO.has(ws[1]);
  return ws.length === 1 && (LUGAR_OU_ALIMENTO.has(ws[0]) || SANTO.has(ws[0]));
}
/** 2+ palavras com inicial maiúscula em sequência (com de/da/do/e no meio), uma delas prenome comum → "[nome removido]".
 *  #239 tabulação e espaços também ligam as palavras ("92 mg/dL\tMaria\tSilva"; #313 sem limite de quantidade); só a
 *  quebra de linha separa. */
function nomesSoltos(s: string, ocupado: Uint8Array, tomar: Tomar) {
  const n = s.length;
  let ini = -1, fim = -1, palavras = 0, prenome = false, conector = false, soSobrenome = true, inv = false, ult = "";
  const fechar = () => { if (palavras >= 2 && prenome && !lugarComPrenome(s, ini, fim)) tomar(ini, fim, "nome", NOME_SOLTO); ini = -1; palavras = 0; prenome = false; conector = false; soSobrenome = true; inv = false; };
  const nomeEm = (i: number) => ocupado[i] === 2;
  for (let p = 0; p < n; ) {
    let g = p, esp = 0, quebra = false;
    let tab = false;
    for (; g < n; g++) { const c = s.charCodeAt(g); if (c === 32 || c === 0xa0) esp++; else if (c === 9) { esp++; tab = true; } else if (c === 10 || c === 13) quebra = true; else break; }
    // separador mole (tabulação ou 2+ espaços) só liga se já houver prenome: "Teste  Ergométrico  Maria  Silva" corta só o
    // nome. #313 ou se até aqui só vieram sobrenomes comuns ("Silva\tMaria"): aí a palavra seguinte precisa ser prenome ou
    // sobrenome, senão a sequência fecha antes dela
    const mole = tab || esp > 1, peloSobrenome = mole && !prenome && palavras > 0 && soSobrenome && !conector;
    if (quebra || (mole && !prenome && !peloSobrenome && !inv)) fechar();
    if (g >= n) break;
    // #355 "Silva,Maria": a 1ª vírgula colada depois de um sobrenome comum separa as palavras (segue da letra depois dela;
    // o laço para nela, então "Silva,Silva,…" continua linear)
    let q = g, virgula = false;
    for (; q < n && !ehEspaco(s.charCodeAt(q)); q++) {
      // #364 ":" fecha a palavra e a sequência ("Maria Silva: arroz", "Maria Silva:arroz"): o nome antes dele sai inteiro
      if (s.charCodeAt(q) === 58 && q > g) { q++; break; }
      if (virgula || s.charCodeAt(q) !== 44 || q === g) continue;
      virgula = true;
      if (q - g < 32 && MAIUSCULA.test(s[q + 1] ?? "") && SOBRENOMES.has(dobrar(s.slice(g, q)))) { q++; break; }
    }
    p = q;
    if (q - g > 60) { fechar(); continue; }
    let e = q; while (e > g && ",;.:!?)]}\"".includes(s[e - 1])) e--;
    const core = s.slice(g, e), pont = e < q, d = dobrar(core);
    const daConta = e > g && nomeEm(g) && nomeEm(e - 1); // #346 nome da conta já marcado: é nome (entra na sequência)
    if (PALAVRA_NOME.test(core) && (daConta || (!ocupado[g] && !ocupado[e - 1])) && !EXCECOES.has(d) && !ANALITO.has(d)
      && (ini >= 0 || core.length >= 2) && !siglaComHifen(d)) { // letra solta não começa nome ("Vitamina D Maria")
      if (!inv && ((peloSobrenome && !temPrenome(d) && !SOBRENOMES.has(d) && !daConta) || (mole && palavras > 0 && seguidoDeNumero(s, q)))) fechar();
      if (ini < 0) ini = g;
      fim = e; palavras++; conector = false; inv = false; ult = core;
      if (temPrenome(d) || daConta) prenome = true;
      if (!SOBRENOMES.has(d)) soSobrenome = false;
      // #346 "SILVA, MARIA": a vírgula logo depois da 1ª palavra não fecha se vier o prenome (inversao decide)
      inv = pont && palavras === 1 && q === e + 1 && s[e] === "," && inversao(s, core, d, q, n, nomeEm);
      if (inv) prenome = true; // #355 a inversão já é a prova ("QUINTANILHA, ZULEICA": prenome fora da lista)
      // #355 sem teto de palavras: o fim de um nome muito longo não sobra (a sequência ainda para em pontuação e quebra)
      if (pont && !inv) fechar();
    } else if (palavras > 0 && !conector && !pont && CONECTOR.has(d)) conector = true;
    // #355 "SILVA , MARIA": vírgula solta logo depois do sobrenome
    else if (palavras === 1 && !conector && q === g + 1 && s[g] === "," && inversao(s, ult, dobrar(ult), q, n, nomeEm)) { inv = true; prenome = true; }
    else fechar();
  }
  fechar();
}

/** Data igual ao nascimento da conta; ou data antiga (5+ anos) na mesma linha de um nome removido, fora de "coleta". */
function datas(s: string, nasc: string | null, ano: number, trechos: { i: number; tipo: TipoPii }[], tomar: Tomar) {
  const nm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nasc ?? "");
  const alvo = nm ? [Number(nm[1]), Number(nm[2]), Number(nm[3])] : null;
  const linhasNome = new Set<number>(), quebras: number[] = [];
  for (let i = s.indexOf("\n"); i !== -1; i = s.indexOf("\n", i + 1)) quebras.push(i);
  const linha = (pos: number) => { let a = 0, b = quebras.length; while (a < b) { const m = (a + b) >> 1; if (quebras[m] < pos) a = m + 1; else b = m; } return a; };
  for (const t of trechos) if (t.tipo === "nome") linhasNome.add(linha(t.i));
  // #346 marcador de nome que já veio no texto (2ª passagem do filtro da IA): a linha também tem nome
  for (let i = s.indexOf(NOME_SOLTO); i !== -1; i = s.indexOf(NOME_SOLTO, i + 1)) linhasNome.add(linha(i));
  if (!alvo && !linhasNome.size) return;
  const ver = (i: number, f: number, y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    if (alvo && y === alvo[0] && m === alvo[1] && d === alvo[2]) { tomar(i, f, "nascimento", NASC_SOLTO); return; }
    if (y > ano - 5) return;
    const ln = linha(i);
    if (!linhasNome.has(ln)) return;
    const ini = ln > 0 ? quebras[ln - 1] + 1 : 0, antes = dobrar(s.slice(Math.max(ini, i - 30), i));
    if (/colet|liber|emiss|receb|realiz|impress|assinad/.test(antes)) return;
    tomar(i, f, "nascimento", NASC_SOLTO);
  };
  RE_DATA_G.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = RE_DATA_G.exec(s)); ) {
    let y = Number(m[3]); if (m[3].length === 2) y += y <= ano % 100 ? 2000 : 1900;
    ver(m.index, m.index + m[0].length, y, Number(m[2]), Number(m[1]));
  }
  RE_ISO_G.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = RE_ISO_G.exec(s)); ) ver(m.index, m.index + m[0].length, Number(m[1]), Number(m[2]), Number(m[3]));
}

// #313 só no laudo: rótulo de nome ou de médico (com ":" ou tabulação) cujo valor em minúsculas não foi cortado e parece um
// nome inteiro ("paciente: zuleica quintanilha": 2+ palavras só de letras, nenhuma do vocabulário). Em texto livre a regra
// não vale ("paciente: dormiu mal", "mãe: liguei pra ela" são notas comuns): melhor um falso negativo raro que bloquear nota.
const RE_ROT_NOME = new RegExp(`(?<![${L}])(?:nome(?: do paciente| da m[aã]e| social)?|paciente|cliente|m[aã]e|senhora?|sra?|srta|m[eé]dic[oa](?: solicitante)?|solicitante|dra?)\\.?[ \\t]{0,3}[:\\t][ \\t]*(?=[a-zß-öø-ÿ])`, "gi");
// palavras comuns que podem vir depois de "paciente:" sem ser nome ("paciente: em jejum", "paciente: refere dor")
const NAO_NOME = new Set(("a o as os um uma uns umas em no na nos nas num numa de da do dos das com sem por pelo pela para pra que se ja nao sim "
  + "foi era esta estava estao tem tinha teve ficou fica vai segue refere relata relatou apresenta apresentou queixa nega negou "
  + "ok bem mal nenhum nenhuma nada outro outra mesmo mesma ver vide anexo idem consciente orientado acordado internado sozinho sozinha "
  + "afebril estavel lucido assintomatico assintomatica normal alterado alterada").split(" "));
// #313 marcador de nome seguido de mais do nome que sobrou: palavra capitalizada depois de separador mole ("[nome removido]
// \t   Silva") ou conector + palavra minúscula ("[dado pessoal removido]     de quintanilha")
const RE_MARCA_NOME = /\[(?:nome|dado pessoal) removido\]([ \t\u00a0]+)(?=[A-Za-zÀ-ÖØ-öø-ÿ])/g;
/** Palavra que começa em `v` (sem a pontuação final), já dobrada; "" se for seguida de ":" (é o próximo rótulo). */
function palavraEm(s: string, v: number): { d: string; q: number } {
  let q = v; while (q < s.length && q - v < 40 && !ehEspaco(s.charCodeAt(q)) && s[q] !== ":") q++;
  return { d: s[q] === ":" ? "" : dobrar(s.slice(v, q).replace(/[,;.!?)]+$/, "")), q };
}
const vocabulario = (d: string) => NAO_NOME.has(d) || EXCECOES.has(d) || ANALITO.has(d);
/** O "[dado pessoal removido]" em `i` é valor de um rótulo de nome ou de médico (não de convênio, endereço...)? */
function marcaDeNome(s: string, i: number): boolean {
  if (s.startsWith(NOME_SOLTO, i)) return true;
  let c = i; while (c > 0 && i - c < 64 && (s.charCodeAt(c - 1) === 32 || s.charCodeAt(c - 1) === 0xa0)) c--;
  if (c > 0 && s.charCodeAt(c - 1) === 9) { c--; while (c > 0 && BRANCO(s.charCodeAt(c - 1)) && s.charCodeAt(c - 1) !== 58) c--; }
  if (c > 0 && s.charCodeAt(c - 1) === 58) c--; else if (s.charCodeAt(c) !== 9) return false;
  return rotuloAntes(s, c)?.grupo === "nome";
}
export interface OpcoesSuspeita { /** texto de laudo: também vale "rótulo de nome + valor minúsculo que parece nome" */ laudo?: boolean }
type Trecho = { i: number; f: number };
/** Trechos com cara de nome que sobraram (o nome suspeito, sem o tratamento). `todos` = false para no primeiro. */
function suspeitos(s: string, opcoes: OpcoesSuspeita, todos: boolean): Trecho[] {
  const out: Trecho[] = [], n = s.length;
  // #355 com `todos`, o que começa dentro de um trecho já achado é pulado (sem teto e ainda linear)
  let pulo = 0;
  const achou = (i: number, f: number) => {
    if (todos) f = continuar(Math.max(f, i + 1));
    out.push({ i, f: Math.max(f, i + 1) }); pulo = Math.max(pulo, f);
    return !todos;
  };
  /** Fim do nome capitalizado que começa em `v` (com sobrenomes); no mínimo a palavra inteira (só letras: "Odalina:" e
   *  "Odalina." deixam a pontuação, e o nome nunca atravessa o ponto final). */
  const fimCap = (v: number) => {
    let e = v; while (e < n && e - v < 64 && (letraOuDigito(s.charCodeAt(e)) || "'’-".includes(s[e]))) e++;
    return Math.max(fimNome(s, v, n), e);
  };
  /** #355 "de quintanilha de souza de brandao" inteira (conector + palavra minúscula, de novo e de novo) depois de `q`
   *  (o espaço logo depois do 1º conector); -1 se nem o 1º elo vale. Cadeias não se cruzam ("[" corta): linear. */
  const cadeia = (q: number) => {
    let f = -1;
    for (let r = q; ; ) {
      const p = palavraEm(s, r + 1), w = p.d;
      if (!(w.length >= 2 && /^[a-zß-ÿ'’-]+$/.test(w) && !vocabulario(w) && !CONECTOR.has(w))) break;
      f = r + 1 + w.length;
      if (p.q !== f || f >= n || s.charCodeAt(f) !== 32) break; // pontuação ou fim: a cadeia acaba aqui
      const c = palavraEm(s, f + 1);
      if (!CONECTOR.has(c.d) || c.q >= n || s.charCodeAt(c.q) !== 32) break;
      r = c.q;
    }
    return f;
  };
  /** #355 O que viria a ser suspeito quando o trecho que acaba em `f` virar marcador (separador mole + maiúscula, ou
   *  conector + minúscula) já entra no trecho: uma volta só, em vez de uma volta por elo (que levava à falha fechada). */
  const continuar = (f: number) => {
    for (;;) {
      let r = f, tab = false;
      while (r < n && BRANCO(s.charCodeAt(r))) { if (s.charCodeAt(r) === 9) tab = true; r++; }
      if (r === f || r >= n) return f;
      const mole = tab || r - f > 1, { d, q } = palavraEm(s, r);
      if (d.length < 2 || /\d/.test(d) || (vocabulario(d) && !CONECTOR.has(d))) return f;
      let g = -1;
      if (MAIUSCULA.test(s[r])) { if (mole && !siglaComHifen(d) && !chaveEm(s, r) && !seguidoDeNumero(s, q)) g = fimCap(r); }
      else if (CONECTOR.has(d) && q < n && s.charCodeAt(q) === 32) g = cadeia(q);
      if (g <= r) return f;
      f = g;
    }
  };
  if (opcoes.laudo) {
    RE_ROT_NOME.lastIndex = 0;
    for (let m: RegExpExecArray | null; (m = RE_ROT_NOME.exec(s)); ) {
      const ini = m.index + m[0].length;
      let v = ini, palavras = 0, conector = false, fim = ini;
      for (let k = 0; k < 6; k++) { // 2+ palavras só de letras, fora do vocabulário (conector no meio vale)
        const { d, q } = palavraEm(s, v);
        if (!d || !/^[a-zß-ÿ'’-]{2,}$/.test(d) || (palavras === 0 && CONECTOR.has(d))) break;
        if (CONECTOR.has(d)) conector = true; else if (vocabulario(d)) { palavras = 0; break; } else { palavras++; conector = false; fim = v + d.length; }
        if (q >= n || s.charCodeAt(q) !== 32) break;
        v = q + 1;
      }
      if (palavras >= 2 && !conector && achou(ini, fim)) return out;
    }
  }
  RE_MARCA_NOME.lastIndex = 0;
  pulo = 0;
  for (let m: RegExpExecArray | null; (m = RE_MARCA_NOME.exec(s)); ) {
    if (!marcaDeNome(s, m.index)) continue;
    const sep = m[1], mole = sep.includes("\t") || sep.length > 1;
    const v = m.index + m[0].length, { d, q } = palavraEm(s, v);
    if (v < pulo || d.length < 2 || /\d/.test(d) || (vocabulario(d) && !CONECTOR.has(d))) continue;
    if (MAIUSCULA.test(s[v])) {
      if (mole && !siglaComHifen(d) && !chaveEm(s, v) && !seguidoDeNumero(s, q) && achou(v, fimCap(v))) return out;
    } else if (CONECTOR.has(d) && q < n && s.charCodeAt(q) === 32) {
      const f = cadeia(q);
      if (f > 0 && achou(v, f)) return out;
    }
  }
  RE_SUSPEITO.lastIndex = 0;
  pulo = 0;
  for (let m: RegExpExecArray | null; (m = RE_SUSPEITO.exec(s)); ) {
    const v = m.index + m[0].length, maiuscula = MAIUSCULA.test(s[v] ?? "");
    if (v < pulo || (!maiuscula && !MINUSCULA.test(s[v] ?? ""))) continue;
    // a palavra inteira (#355 até 64; mais longa só se for toda de letras: "zuleicazuleica…" sai inteira)
    let q = v; while (q < n && q - v < 64 && !ehEspaco(s.charCodeAt(q))) q++;
    if (q - v >= 64 && SO_LETRAS.test(s.slice(v, q))) while (q < n && letraDeNome(s.charCodeAt(q))) q++;
    let e = q; while (e > v && ",;.:!?)".includes(s[e - 1])) e--;
    const d = dobrar(s.slice(v, e));
    // #355 depois de Mrs. com maiúscula vem nome ("Mrs. Smith" não é o aparelho Smith); minúscula segue as exceções
    if ((EXCECOES.has(d) && !(maiuscula && /^mrs/i.test(m[0]))) || ANALITO.has(d)) continue;
    if (maiuscula) { if (achou(v, fimCap(v))) return out; continue; }
    // minúscula: prenome comum depois de qualquer tratamento; #346 ou palavra com cara de nome depois de Sr/Sra/Srta/senhora
    // ("Sra. zuleica", "a senhora zuleica"): nem vocabulário nem verbo ("a senhora consegue", "Sr. menos carga" ficam).
    // #355 também depois de Dr./Dra.; depois de paciente, se vier sobrenome ou prenome ("paciente zuleica quintanilha")
    if (!temPrenome(d) && !nomeMinusculo(s, d, v + d.length, GRUPO_TRAT[dobrar(m[0]).replace(/[^a-z]/g, "")] ?? "O")) continue;
    let f = v + d.length; // segue por sobrenome ou prenome minúsculo ("srta. zuleica quintanilha", também com 2+ espaços)
    for (; f < n; ) {
      const nx = proximaPalavra(s, f, Math.min(n, f + 64)); if (nx.r < 0) break;
      const p = palavraEm(s, nx.r);
      if (!/^[a-zß-ÿ'’-]{2,}$/.test(p.d) || !(SOBRENOMES.has(p.d) || temPrenome(p.d))) break;
      f = nx.r + p.d.length;
    }
    if (achou(v, f)) return out;
  }
  return out;
}
/** #355 Palavra minúscula `d` (já dobrada, acaba em `e`) depois de um tratamento do grupo `g` (GRUPO_TRAT) tem cara de
 *  nome? Nunca vocabulário, conector ou palavra comum depois de tratamento; S e D: nem verbo nem (D) especialidade;
 *  P: precisa de sobrenome ou prenome comum logo depois; O: só prenome (decidido antes). */
function nomeMinusculo(s: string, d: string, e: number, g: "S" | "D" | "P" | "O"): boolean {
  if (g === "O" || !/^[a-zß-ÿ'’-]{3,}$/.test(d) || vocabulario(d) || CONECTOR.has(d) || POS_TRATAMENTO.has(d)) return false;
  const seguinte = () => { // a palavra logo depois (só espaço ou tabulação no meio, sem pontuação)
    if (e >= s.length || !BRANCO(s.charCodeAt(e))) return "";
    const nx = proximaPalavra(s, e, Math.min(s.length, e + 64));
    return nx.r < 0 ? "" : palavraEm(s, nx.r).d;
  };
  if (g === "P") { if (VERBO.test(d)) return false; const w = seguinte(); return SOBRENOMES.has(w) || temPrenome(w); }
  if (g === "D" && (ESPECIALIDADE.has(d) || ESPECIALIDADE_FIM.test(d))) return false;
  if (!VERBO.test(d)) return true;
  // item 7: nome raro em -e/-ar/-er/-ir ("zuleide", "valdemar") tem cara de verbo; vale o que vem depois: sobrenome comum,
  // verbo de fala ou no passado ("a senhora zuleide ligou"). Verbo de verdade vem com complemento ("consegue fazer", "sente dor")
  if (!/(?:e|ar|er|ir)$/.test(d)) return false;
  const w = seguinte();
  return SOBRENOMES.has(w) || DEPOIS_DO_NOME.has(w) || (w.length >= 4 && /(?:ou|iu)$/.test(w));
}
/** Sobrou cara de nome depois de Dr/Dra/Sr/Sra/doutor/senhora/paciente (sem ponto ou sem rótulo; #346 também nome
 *  minúsculo depois de Sr/Sra/senhora), logo depois de um marcador de nome (#313) ou, no laudo, depois de um rótulo de nome
 *  com valor minúsculo (#313)? O Worker recusa (422). #346 espaço Unicode conta como espaço. */
export function suspeitaPii(texto: string, opcoes: OpcoesSuspeita = {}): boolean {
  return suspeitos(espacos(typeof texto === "string" ? texto : ""), opcoes, false).length > 0;
}
/** #346 Texto da IA (resposta do chat, do cérebro, do MCP): mesmo filtro e, em vez do 422 (a pessoa não tem o que editar),
 *  o que ainda tiver cara de nome pela regra da suspeita vira "[nome removido]" (contado como nome). Puro e linear. */
export function filtrarPiiIa(texto: string, opcoes: OpcoesPii = {}): ResultadoPii {
  const r = filtrarPii(texto, opcoes), removidos = { ...r.removidos };
  let t = r.texto, total = r.total, refiltrou = false;
  const trocar = (ts: Trecho[]) => {
    ts.sort((a, b) => a.i - b.i);
    let out = "", p = 0;
    for (const x of ts) { if (x.i < p) continue; out += t.slice(p, x.i) + NOME_SOLTO; p = x.f; removidos.nome++; total++; }
    t = out + t.slice(p);
  };
  const refiltrar = () => { // a linha agora tem nome removido: o filtro de novo leva a data antiga ao lado ("Sra. zuleica 12/04/1980")
    const r2 = filtrarPii(t, opcoes);
    for (const k of TIPOS_PII) removidos[k] += r2.removidos[k];
    t = r2.texto; total += r2.total; refiltrou = true;
  };
  // #355 cada volta tira os trechos achados, já com o que viraria suspeito ao lado do marcador (continuar): em geral uma
  // volta basta; só o trecho do nome sai, nunca o resto da frase
  for (let volta = 0; volta < 6; volta++) {
    const ts = suspeitos(t, {}, true);
    if (!ts.length) {
      if (!volta || refiltrou) return { texto: t, removidos, total };
      refiltrar(); continue; // confere de novo o que o filtro trocou
    }
    trocar(ts);
  }
  if (!refiltrou) { // #355 a última volta achou nome: a data antiga da mesma linha também sai
    refiltrar();
    const ts = suspeitos(t, {}, true);
    if (ts.length) trocar(ts);
  }
  // falha fechada: inalcançável (teste com sorteio de entradas hostis na #355), fica como última trava
  if (suspeitos(t, {}, false).length) { removidos.nome++; return { texto: ROTULADO, removidos, total: total + 1 }; }
  return { texto: t, removidos, total };
}

export interface LaudoReduzido {
  texto: string; linhas: number; /** linhas de resultado (sem a data da coleta nem a referência solta): 0 = nada a enviar */ resultados: number;
  descartadas: number; pii: { removidos: Record<TipoPii, number>; total: number }; suspeito: boolean;
  /** #313 uma linha descartada tinha cara de nome: não vai, mas a prévia avisa (a suspeita não some calada) */ suspeitoFora: boolean;
}
/** #231 Laudo por lista de permitidos: filtra o dado pessoal (com os da conta e número longo) e deixa SÓ as linhas de
 *  resultado (analito, valor, unidade, referência) e a data da coleta. Roda no aparelho (prévia) e de novo no Worker. */
export function reduzirLaudo(texto: string, opcoes: Omit<OpcoesPii, "exame"> = {}): LaudoReduzido {
  const r = filtrarPii(typeof texto === "string" ? texto : "", { ...opcoes, exame: true });
  const ficam: string[] = [], fora: string[] = [];
  let resultados = 0;
  for (const l of r.texto.split("\n")) {
    const t = l.trim();
    if (!t) continue;
    const k = tipoLinha(t);
    if (k) { ficam.push(t); if (k === "resultado") resultados++; } else fora.push(t);
  }
  const out = ficam.join("\n");
  // #355 a suspeita também olha o texto inteiro antes de separar as linhas: "Sra.\nzuleica  Glicose 92 mg/dL" descarta a
  // linha do tratamento e o nome ficaria solto na de resultado; conta para a linha em que o nome começa
  let noQueVai = false, noQueSai = false;
  const ts = suspeitos(r.texto, { laudo: true }, true);
  if (ts.length) {
    const linhaDe: boolean[] = []; // por linha do texto filtrado: fica?
    for (const l of r.texto.split("\n")) { const t = l.trim(); linhaDe.push(!!t && !!tipoLinha(t)); }
    const quebras: number[] = []; for (let i = r.texto.indexOf("\n"); i !== -1; i = r.texto.indexOf("\n", i + 1)) quebras.push(i);
    for (const x of ts) {
      let a = 0, b = quebras.length; while (a < b) { const m = (a + b) >> 1; if (quebras[m] < x.i) a = m + 1; else b = m; }
      if (linhaDe[a]) noQueVai = true; else noQueSai = true;
    }
  }
  return { texto: out, linhas: ficam.length, resultados, descartadas: fora.length, pii: { removidos: r.removidos, total: r.total },
    suspeito: noQueVai || suspeitaPii(out, { laudo: true }), suspeitoFora: fora.length > 0 && (noQueSai || suspeitaPii(fora.join("\n"), { laudo: true })) };
}

/** Só total e tipos (o que a API devolve e a tela mostra), sem o valor achado. */
export function resumoPii(r: { removidos: Record<TipoPii, number> }): ResumoPii {
  const tipos = TIPOS_PII.filter((t) => r.removidos[t] > 0);
  return { total: tipos.reduce((a, t) => a + r.removidos[t], 0), tipos };
}
/** Soma resultados (ex.: nome do exame + texto do laudo). */
export function juntarPii(...rs: { removidos: Record<TipoPii, number> }[]): ResumoPii {
  const soma = zeros();
  for (const r of rs) for (const t of TIPOS_PII) soma[t] += r.removidos[t] ?? 0;
  return resumoPii({ removidos: soma });
}
export const descreverPii = (tipos: readonly TipoPii[]) => tipos.map((t) => PII_NOME[t] ?? t).join(", ");
const dados = (n: number) => `${n} ${n === 1 ? "dado pessoal" : "dados pessoais"}`;
/** Aviso curto depois de gravar texto livre ("Removemos 1 dado pessoal: telefone"); vazio se nada saiu. */
export function avisoPii(r: ResumoPii | null | undefined): string {
  if (!r || !(r.total > 0)) return "";
  return `Removemos ${dados(r.total)}: ${descreverPii(r.tipos.filter((t) => t in PII_NOME))}`;
}
export interface EstadoPrevia { /** sobrou cara de nome no que vai (bloqueia) */ suspeito?: boolean; /** #313 a cara de nome estava numa linha
 *  descartada (não vai, mas avisa) */ suspeitoFora?: boolean; /** #313 nenhuma linha de resultado (bloqueia) */ semResultado?: boolean }
/** Aviso único da prévia do exame: o que saiu e, se bloqueia, por quê e o que fazer. #239 com suspeita nunca diz "Não
 *  encontramos dado pessoal"; #313 nunca diz "Confira" quando o envio está bloqueado. `true` = { suspeito: true }. */
export function previaPiiExame(r: ResumoPii, estado: boolean | EstadoPrevia = {}): string {
  const e = typeof estado === "boolean" ? { suspeito: estado } : estado;
  const saiu = r.total > 0 ? `Removemos ${dados(r.total)} do seu exame (${descreverPii(r.tipos)})` : "";
  const fora = e.suspeitoFora ? "Parece haver o nome de uma pessoa numa linha que ficou de fora; ela não vai." : "";
  // #355 diz onde procurar: os formatos atuais, com o rótulo "Nome:" do laudo
  if (e.suspeito) return [`${saiu ? `${saiu}, mas sobrou` : "Sobrou"} o que parece o nome de uma pessoa (${ONDE_NOME_PII}).`,
    e.suspeitoFora ? "Outra linha que ficou de fora também parecia ter um nome; ela não vai." : "",
    e.semResultado ? "Também não achamos linhas de resultado (analito, valor e unidade)." : "",
    e.semResultado ? "Cancele, tire o nome e cole o trecho dos resultados do laudo." : "Cancele, tire o nome do texto e confira de novo."].filter(Boolean).join(" ");
  if (e.semResultado) {
    const sem = "não achamos linhas de resultado (analito, valor e unidade). Cancele e cole o trecho dos resultados do laudo.";
    return [saiu ? `${saiu}, mas ${sem}` : `N${sem.slice(1)}`, fora].filter(Boolean).join(" ");
  }
  if (saiu) return [`${saiu}.`, fora, "Confira."].filter(Boolean).join(" ");
  return fora ? `${fora} Confira antes de enviar.` : "Não encontramos dado pessoal. Confira antes de enviar.";
}
/** Texto filtrado em partes, com os marcadores separados para destacar na prévia (a tela renderiza como texto). */
export function partesPii(texto: string): { t: string; marca: boolean }[] {
  const out: { t: string; marca: boolean }[] = [];
  let p = 0;
  RE_MARCA.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = RE_MARCA.exec(texto)); ) {
    if (m.index > p) out.push({ t: texto.slice(p, m.index), marca: false });
    out.push({ t: m[0], marca: true }); p = m.index + m[0].length;
  }
  if (p < texto.length || !out.length) out.push({ t: texto.slice(p), marca: false });
  return out;
}
/** Campo `pii` para a resposta da API: só aparece quando algo saiu (total e tipos, nunca o valor). */
export function campoPii(...rs: { removidos: Record<TipoPii, number> }[]): { pii?: ResumoPii } {
  const r = juntarPii(...rs);
  return r.total > 0 ? { pii: r } : {};
}
/** Corta o texto filtrado no limite do campo (os marcadores são mais longos que o dado) sem partir um marcador nem um
 *  par de surrogates ao meio. */
export function cortarPii(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  let c = max;
  const ab = texto.lastIndexOf("[", c - 1);
  if (ab >= 0) { const k = marcadorEm(texto, ab); if (k && ab + k > c) c = ab; }
  const h = texto.charCodeAt(c - 1);
  if (h >= 0xd800 && h <= 0xdbff) c--;
  return texto.slice(0, c).trimEnd();
}
