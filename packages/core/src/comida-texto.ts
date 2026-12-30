// #763 Como o texto da comida é lido: quantidades, itens, valores informados ("250 kcal", "8 g de proteína") e nomes de
// alimento próprio. Uma leitura só para a tela, a API e o MCP. Puro, sem dependências, fora do pacote inicial do app; o
// texto da pessoa é dado, nunca instrução.
const sem = (s: string) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// ---------- valores informados pela pessoa ----------
export interface Valores { kcal?: number; prot?: number }
/** O que um trecho diz em números. `meio` = veio de uma faixa (não é número da pessoa). */
export type ValoresLidos = Valores & { temValor: boolean; meio?: boolean };
const N = String.raw`(\d{1,3}(?:\.\d{3})+(?!\d)|\d+(?:\.\d+)?|\d+(?:,\d+)?)`;
const U_KCAL = String.raw`(?:kcals?|calorias?|cal)\b`;
const U_PROT = String.raw`(?:(?:g|gr|grs|gramas?)\s*(?:de\s+)?|de\s+)(?:proteinas?|prot)\b(?!\s+(?:de|da|do)\b)`;
const KCAL = String.raw`(?<![\d.,a-z])(?:${N}\s*${U_KCAL}|(?:kcal|calorias?)\s*[:=]\s*${N})`;
const PROT = String.raw`(?<![\d.,a-z])(?:${N}\s*${U_PROT}|(?:proteinas?|prot)\s*[:=]\s*${N}(?:\s*(?:gramas?|grs?|g)\b)?)`;
const RE_KCAL = new RegExp(KCAL, "g"), RE_PROT = new RegExp(PROT, "g");
const UNIDADE = `(${U_KCAL}|${U_PROT})`;
const RE_FAIXA = new RegExp(String.raw`(?<![\d.,a-z])${N}\s*(?:-|–|a|ate)\s*${N}\s*${UNIDADE}`, "g");
const RE_NEGATIVO = new RegExp(String.raw`(?<![\da-z.,])[-−]${N}\s*${UNIDADE}`, "g");
const MAX_KCAL = 20_000, MAX_PROT = 1000; // os mesmos tetos das colunas do banco
const valor = (s: string) => Number(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s.replace(",", "."));
/** Um trecho sem acento → o que sobra (o alimento), os números da pessoa e o que não dá para usar sem conferir. */
export function lerValores(parte: string): ValoresLidos & { resto: string; faixas: string[]; recusados: { texto: string; motivo: "negativo" | "absurdo" }[] } {
  let k: number | undefined, p: number | undefined, meio = false;
  const faixas: string[] = [], recusados: { texto: string; motivo: "negativo" | "absurdo" }[] = [];
  const usar = (n: number, ehKcal: boolean, texto: string) => {
    if (!(n <= (ehKcal ? MAX_KCAL : MAX_PROT))) { recusados.push({ texto: texto.trim(), motivo: "absurdo" }); return; }
    if (ehKcal) k ??= n; else p ??= n;
  };
  const resto = parte
    .replace(RE_FAIXA, (m, a: string, b: string, un: string) => {
      const x = valor(a), y = valor(b);
      if (!(x >= 1 && y > x)) return m; // não é faixa ("2 a 1 kcal")
      faixas.push(m.trim()); meio = true; usar(Math.round((x + y) / 2), /cal/.test(un), m);
      return " ";
    })
    .replace(RE_NEGATIVO, (m) => { recusados.push({ texto: m.trim(), motivo: "negativo" }); return " "; })
    .replace(RE_PROT, (m, a, b) => { usar(valor(a ?? b), false, m); return " "; })
    .replace(RE_KCAL, (m, a, b) => { usar(valor(a ?? b), true, m); return " "; });
  return { resto, temValor: k !== undefined || p !== undefined, faixas, recusados, ...(meio ? { meio } : {}), ...(k !== undefined ? { kcal: k } : {}), ...(p !== undefined ? { prot: p } : {}) };
}
/**
 * Os números da pessoa sobre um alimento da base (por 100 g). Sem quantidade dita, o peso sai do valor informado ("frango
 * 300 kcal" não é 12 filés); o que ela não informou é estimado sobre esse peso.
 */
export function aplicarValores(per100: { kcal: number; prot: number }, v: Valores, g: number, temQtd: boolean): { g: number; kcal: number; prot: number } {
  const peso = temQtd ? g : Math.min(2000, v.kcal !== undefined && per100.kcal > 0 ? (v.kcal * 100) / per100.kcal : v.prot !== undefined && per100.prot > 0 ? (v.prot * 100) / per100.prot : g);
  return { g: peso, kcal: v.kcal ?? (per100.kcal * peso) / 100, prot: v.prot ?? (per100.prot * peso) / 100 };
}
const LIGA = "hoje|ontem|anteontem|eu|comi|tomei|bebi|almocei|jantei|lanchei|no|na|o|a|os|as|um|uma|de|do|da|com|e|mais|tambem|depois|so|cada";
/** Refeição e ligação saem das pontas ("almoço: coxinha" → "Coxinha"; "bolo de café" fica inteiro). */
const NA_FRENTE = new RegExp(`^(?:(?:${LIGA}|\\d+|cafe da manha|almoco|jantar|janta|lanche|ceia|no cafe)\\b\\s*)+`);
const NO_FIM = new RegExp(`(?:\\s*\\b(?:(?:no|na) (?:cafe(?: da manha)?|almoco|jantar|janta|lanche|ceia)|${LIGA}))+$`);
/** Nome do que a base não conhece mas a pessoa deu os números ("coxinha 250 kcal" → "Coxinha"). */
export function nomeInformado(resto: string): string {
  const n = sem(resto).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().replace(NA_FRENTE, "").replace(NO_FIM, "").trim().slice(0, 60);
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : "Refeição";
}

// ---------- quantidades ----------
const FRACAO: Record<string, string> = { "½": ".5", "¼": ".25", "¾": ".75", "1/2": ".5", "1/4": ".25", "3/4": ".75" };
/**
 * Quantidades do jeito que se escreve aqui, num texto já minúsculo e sem acento, ANTES de separar os itens: "1,5" → "1.5" (essa vírgula
 * não separa itens; "b12,2 ovos" e "100,200g" seguem sendo lista), "1.000 g" → "1000 g", "1,5 kg" → "1500 g", "meio litro" → "500 ml", "½" e "1/2" → "0.5". "dia 1/2" é data e fica.
 */
export function lerQuantidades(texto: string): string {
  return eMeio(texto
    .replace(/(?:(\d+)\s*(?:e\s+)?)?([½¼¾])/g, (_m, n, f) => (n ?? "0") + FRACAO[f])
    .replace(/(?<![\d/.,]|\bdia )(?:(\d+) (?:e )?)?(1\/2|1\/4|3\/4)(?![\d/])/g, (_m, n, f) => (n ?? "0") + FRACAO[f])
    .replace(/(?<![\d.,])(\d{1,3})\.(\d{3})(?=\s*(?:g|gr|grs|gramas?|ml)\b)/g, "$1$2")
    .replace(/(?<![a-z\d.,])(\d+),(?=\d{1,2}(?!\d))/g, "$1.")
    .replace(/\b(um|\d+)\s*(kgs?|quilos?|kilos?|l|lt|litros?)\s+e\s+mei[oa]\b/g, (_m, n, u) => `${n === "um" ? 1 : n}.5 ${u}`)
    .replace(/(?<![\d.])(\d+(?:\.\d+)?|\bmei[oa]|\bum)\s*(kgs?|quilos?|kilos?|l|lt|litros?)\b/g, (_m, n, u) =>
      `${Math.round((n === "um" ? 1 : /^m/.test(n) ? 0.5 : Number(n)) * 1000)} ${u[0] === "l" ? "ml" : "g"}`)); // #763 "um pão e meio" por último
}

// ---------- "um pão e meio" ----------
const POR_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const QTD = String.raw`(?<![\d.,])\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|\d+)`;
const PALAVRA = String.raw`(?!(?:e|com|mais|g|gr|grs|gramas?|ml|kcal|cal)\b)[a-z]+`;
const E_MEIO = new RegExp(String.raw`${QTD}\s+(${PALAVRA}(?: (?:de )?${PALAVRA}){0,2}?)\s+e\s+mei[oa]\b(?=\s*(?:$|[,;.!?+\n·)]|(?:e|com|mais|no|na|hoje|ontem|agora)\b)|\s+de\s+(?:manha|tarde|noite)\b)`, "g");
const MEDIDA_E_MEIO = new RegExp(String.raw`${QTD}\s+(copos?|xicaras?|colher(?:es)?|conchas?|pratos?|fatias?|potes?|latas?|scoops?|pedacos?|escumadeiras?|tigelas?)\s+e\s+mei[oa]\b(?=\s+de\b)`, "g");
/** "um pao e meio" → "1.5 pao". "um pao e meio copo de leite" fica como está (meio copo é outro item). */
export function eMeio(texto: string): string {
  const soma = (_m: string, n: string, f: string) => `${(POR_EXTENSO[n] ?? Number(n)) + 0.5} ${f}`;
  return texto.replace(MEDIDA_E_MEIO, soma).replace(E_MEIO, soma);
}

// ---------- a leitura de um texto (#763): que número é de que alimento ----------
export interface Trecho { /** o alimento, sem os números de kcal e proteína */ parte: string; v: ValoresLidos }
export interface Leitura {
  trechos: Trecho[];
  /** o que a pessoa precisa conferir antes de gravar (número que ficou de fora ou que pode não ser o que parece) */ avisos: string[];
  /** faixa, negativo ou absurdo: gravar direto é recusado */ invalidos: string[];
}
const SPLIT = /[,;\n+·]|\be\b|\bcom\b|\bmais\b/;
/** Palavras que não são alimento: ligação, hora, refeição, número por extenso e unidade. */
const VAZIAS = new Set(("hoje ontem anteontem eu comi tomei bebi almocei jantei lanchei no na o a os as um uma de do da e com mais tambem depois so cada sao tem uns umas ainda me minha meu " +
  "dois duas tres quatro cinco seis sete oito nove dez meio meia manha almoco almocar jantar janta lanche ceia tarde noite madrugada pela pelo antes pos pre em para pra ao por " +
  "min minuto minutos hora horas km g gr grs grama gramas ml kcal kcals cal caloria calorias proteina proteinas prot " +
  // conversa em volta do número não é alimento
  "bom boa dia oi ola muito gostoso gostosa cerca aproximadamente aprox quase menos ou rotulo diz segundo").split(" "));
const palavras = (s: string) => s.split(/[^a-z]+/).filter((w) => w.length >= 2 && !VAZIAS.has(w));
const GASTO = /\b(gastei|gastou|gasto|gastos|queimei|queimou|queimadas?|queima|perdi)\b/;
const EXERCICIO = new Set("esteira bike bicicleta corrida correndo corri correr caminhada caminhando caminhei pedal pedalei pedalando eliptico transport natacao nadei nadando musculacao cardio crossfit futebol treino treinei academia exercicio exercicios fiz fazendo".split(" "));
const META = new Set(["meta", "objetivo", "limite", "faltam", "falta", "faltando", "restam", "resta", "posso", "comer"]);
const RE_META = /\b(meta|objetivo|limite|faltam|falta|faltando|restam|resta)\b/;
const RE_TOTAL = /\b(total|totalizando|deu|deram|somando|somou|ao todo|tudo)\b/;
const DO_TOTAL = new Set("total totalizando deu deram somando somou todo tudo fim final refeicao foi ficou".split(" "));
const fmt = (n: number) => String(n).replace(".", ",");
const quanto = (v: Valores) => [...(v.kcal === undefined ? [] : [`${fmt(v.kcal)} kcal`]), ...(v.prot === undefined ? [] : [`${fmt(v.prot)} g de proteína`])].join(" e ");
const NUM_CADA: Record<string, number> = { ...POR_EXTENSO, meio: 0.5, meia: 0.5 };
/** Quantas unidades o trecho diz ter (o número de uma grama não conta). */
function contagem(parte: string): number {
  const d = parte.match(/(\d+(?:\.\d+)?)(?![\d.])(?!\s*(?:g|gr|grs|gramas?|ml)\b)/);
  if (d) return Number(d[1]);
  const w = parte.split(/[^a-z]+/).find((x) => x in NUM_CADA);
  return w ? NUM_CADA[w] : 1;
}
type Cru = Trecho & { solto: boolean; cada?: boolean };

/**
 * Lê um texto já minúsculo, sem acento e com os nomes próprios marcados. O número só vale quando está ligado a um alimento:
 * gasto, exercício, meta e texto sem alimento nunca somam; o total da refeição nunca soma aos itens; o que é ambíguo pede
 * conferência. "cada" multiplica pela quantidade.
 */
export function lerTexto(marcado: string): Leitura {
  const avisos: string[] = [], invalidos: string[] = [], juntos: Cru[] = [];
  const texto = lerQuantidades(marcado).replace(/\bcada\s+(?:um|uma)\b/g, "cada").replace(/\bentre\s+(\d+)\s+e\s+(\d+)/g, "$1 a $2");
  for (const bruto of texto.split(SPLIT)) {
    const l = lerValores(bruto.trim()), parte = l.resto.trim(), cada = /\bcada\b/.test(parte);
    for (const f of l.faixas) invalidos.push(`“${f}” é uma faixa: usei o meio. Confira o número`);
    for (const r of l.recusados) invalidos.push(`não usei “${r.texto}”: ${r.motivo === "negativo" ? "número negativo" : "número fora do possível"}`);
    const v: ValoresLidos = { temValor: l.temValor, ...(l.meio ? { meio: true } : {}), ...(l.kcal === undefined ? {} : { kcal: l.kcal }), ...(l.prot === undefined ? {} : { prot: l.prot }) };
    const antes = juntos[juntos.length - 1];
    // número (ou "cada") sozinho é do alimento que vem antes: "coxinha, 250 kcal e 8 g de proteína"
    if ((v.temValor || cada) && !palavras(parte).length && !/\d/.test(parte) && antes) {
      if (v.temValor) { antes.solto ||= !antes.v.temValor; antes.v = { ...v, ...antes.v, temValor: true }; }
      if (cada) antes.parte += " cada";
    } else if (v.temValor || cada || palavras(parte).length || /\d/.test(parte)) juntos.push({ parte, v, solto: false }); // só ligação ("mais", "muito boa") não é trecho
  }
  const ficam = juntos.filter((t) => {
    if (/\bcada\b/.test(t.parte)) {
      const n = contagem(t.parte.replace(/\bcada\b/, " "));
      if (t.v.temValor) t.v = { ...t.v, ...(t.v.kcal === undefined ? {} : { kcal: t.v.kcal * n }), ...(t.v.prot === undefined ? {} : { prot: t.v.prot * n }) };
      t.parte = t.parte.replace(/\s*\bcada\b/g, "").trim();
      t.cada = true;
    }
    if (!t.v.temValor) return /[a-z]/.test(t.parte);
    const ws = palavras(t.parte), fora = (motivo: string) => { avisos.push(`não somei ${quanto(t.v)}: ${motivo}`); return false; };
    if (GASTO.test(t.parte) || (ws.length && ws.every((w) => EXERCICIO.has(w)))) return fora("parece gasto de exercício, não comida");
    if (RE_META.test(t.parte)) {
      const motivo = "parece a sua meta, não comida";
      if (ws.every((w) => META.has(w))) return fora(motivo);
      fora(motivo); t.v = { temValor: false };
    } else if (!ws.length) return fora("diga de qual alimento são");
    return true;
  });
  const comida = ficam.filter((t) => palavras(t.parte).some((w) => !DO_TOTAL.has(w)));
  const fim = ficam.filter((t) => {
    if (!t.v.temValor || !RE_TOTAL.test(t.parte)) return true;
    const so = !comida.includes(t);
    if (!so && comida.length === 1) return true; // um alimento só: o total é dele
    avisos.push(`não somei ${quanto(t.v)}: é o total da refeição. Confira os itens`);
    t.v = { temValor: false };
    return !so;
  });
  const valorados = fim.filter((t) => t.v.temValor), ultimo = comida[comida.length - 1];
  if (comida.length >= 2 && valorados.length === 1 && valorados[0] === ultimo) {
    const nome = nomeInformado(ultimo.parte).toLowerCase();
    if (ultimo.solto) { avisos.push(`não somei ${quanto(ultimo.v)}: não sei se é só de ${nome} ou o total`); ultimo.v = { temValor: false }; }
    else avisos.push(`contei ${quanto(ultimo.v)} só em ${nome}. Confira se não era o total`);
  }
  for (const t of fim) {
    const n = contagem(t.parte);
    if (t.v.temValor && !t.cada && !RE_TOTAL.test(t.parte) && n >= 2 && !avisos.length) {
      avisos.push(`contei ${quanto(t.v)} como o total de ${fmt(n)} ${nomeInformado(t.parte.replace(/\d+(\.\d+)?/g, " ")).toLowerCase()}. Se for de cada um, escreva “cada”`);
    }
  }
  return { trechos: fim.map(({ parte, v }) => ({ parte, v })), avisos: [...invalidos, ...avisos], invalidos };
}

// ---------- nomes de alimento próprio ----------
export const escapa = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const letras = (n: number): string => (n < 26 ? "" : letras(Math.floor(n / 26) - 1)) + String.fromCharCode(97 + (n % 26));
/** Nomes de refeição e de hora não viram alimento: capturariam "almoço: 2 ovos". */
export const nomeReservado = (nome: string): boolean =>
  /^(cafe( da (manha|tarde))?|almoco|jantar|janta|lanche( da (manha|tarde|noite))?|ceia|desjejum|hoje|ontem|anteontem|amanha|(de )?(manha|tarde|noite|madrugada)|(hoje|ontem) (de manha|a tarde|a noite|cedo)|agora|cedo|meio dia|total|meta)$/.test(sem(nome).replace(/[\s-]+/g, " ").trim());
const padrao = (nome: string) => sem(nome).split(/[\s-]+/).filter(Boolean).map((w) => `${escapa(w)}(?:s|es)?`).join("[\\s-]+");
const RE_NOME = (nome: string) => new RegExp(`(?<![a-z0-9])${padrao(nome)}(?![a-z0-9])`, "g");
/**
 * Troca cada nome de alimento próprio por uma marca só de letras antes de ler quantidades e separar itens: "barra de
 * proteína com coco" não se parte no "com", e o número de um nome ("7 belo") não vira quantidade. O nome mais longo vence.
 * `conhecidos` = termos de alimentos comuns: o nome dentro de um deles fica ("pão de queijo" não vira o meu "queijo").
 */
export function protegerNomes(texto: string, nomes: readonly { chave: string; nome: string }[], conhecidos: readonly string[] = []): { texto: string; marcas: Map<string, string>; /** marca → nome, para nada interno aparecer */ volta: (s: string) => string } {
  const marcas = new Map<string, string>(), nomeDe = new Map<string, string>();
  let out = texto;
  [...nomes].sort((a, b) => b.nome.length - a.nome.length).forEach((x, i) => {
    if (!padrao(x.nome)) return;
    const marca = `qzp${letras(i)}`;
    marcas.set(x.chave, marca); nomeDe.set(marca, sem(x.nome));
    const maiores = conhecidos.filter((t) => t.length > x.nome.length && RE_NOME(x.nome).test(t));
    const vaos = maiores.flatMap((t) => [...out.matchAll(RE_NOME(t))].map((m) => [m.index, m.index + m[0].length]));
    out = out.replace(RE_NOME(x.nome), (m, pos: number) => (vaos.some(([a, b]) => pos >= a && pos + m.length <= b) ? m : ` ${marca} `));
  });
  return { texto: out, marcas, volta: (s) => s.replace(/\bqzp[a-z]+\b/g, (m) => nomeDe.get(m) ?? m) };
}
