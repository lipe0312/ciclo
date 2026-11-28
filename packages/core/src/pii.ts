// #166 S-02 Filtro de dado pessoal na entrada (D14, docs/15 5.5). Roda no APARELHO antes de enviar o exame (prévia) e de
// novo no Worker antes de gravar exame, caixa de pedidos, notas e memória da IA (defesa em profundidade).
// Puro, sem dependência, tempo linear (só quantificadores limitados, sem regex com backtracking catastrófico) e
// idempotente: os marcadores não têm dígito nem "@" e um rótulo seguido de marcador não é pego de novo.
// Nunca loga nada: quem chama recebe só o texto filtrado e a contagem por tipo, nunca o valor achado.
// Honestidade: o filtro REDUZ o risco, não garante anonimização (nome solto, sem rótulo, passa).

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
export const MARCADORES_PII: readonly string[] = [...new Set(Object.values(MARCA))];
/** Linha de honestidade da prévia (também vai para os termos, L-02). */
export const PII_AVISO_HONESTO = "O filtro automático pode deixar passar algo. Não envie documento de identidade.";

export interface ResultadoPii { texto: string; removidos: Record<TipoPii, number>; total: number }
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
  ["nome do paciente|nome da mae|nome social|nome|paciente|cliente|mae", "nome", "nome"],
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
// "Dr. Fulano de Tal" sem dois-pontos: só palavras com inicial maiúscula (com de/da/do/dos/das/e no meio)
const RE_DR = new RegExp(`(?<![${L}0-9])D[Rr][Aa]?\\.[ ]{1,3}`, "g");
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
const RE_MARCA = /\[(?:CPF|CNS|CRM|telefone|e-mail|CEP|dado pessoal) removido\]/g;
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
/** Fim do nome próprio que começa em `v` (até `lim`): palavras com inicial maiúscula, com de/da/do/e no meio. */
function fimNome(s: string, v: number, lim: number): number {
  let p = v, fim = v;
  for (let palavras = 0; p < lim && palavras < 12; ) {
    let q = p; while (q < lim && q - p < 40 && !ESPACO(s.charCodeAt(q)) && !"\t\n\r|:".includes(s[q])) q++;
    if (q < lim && s[q] === ":") break; // palavra antes de ":" é o próximo rótulo
    const w = s.slice(p, q), limpo = w.replace(/[,;]+$/, ""), d = dobrar(limpo).replace(/\.$/, "");
    if (CONECTOR.has(d) && palavras > 0) { /* só vale se vier outro nome depois */ }
    else if (!MAIUSCULA.test(limpo[0] ?? "") || /\d/.test(limpo) || ANALITO.has(d) || chaveEm(s, p)) break;
    else { fim = p + limpo.length; palavras++; }
    if (limpo.length < w.length || q >= lim || !ESPACO(s.charCodeAt(q)) || ESPACO(s.charCodeAt(q + 1))) break;
    p = q + 1;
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
export function filtrarPii(texto: string): ResultadoPii {
  const removidos = zeros();
  const s = typeof texto === "string" ? texto : "";
  const n = s.length;
  if (!n) return { texto: s, removidos, total: 0 };
  const ocupado = new Uint8Array(n);
  const trechos: { i: number; f: number; tipo: TipoPii; marca: string }[] = [];
  const tomar = (i: number, f: number, tipo: TipoPii, marca = MARCA[tipo]) => {
    if (f <= i) return;
    for (let k = i; k < f; k++) if (ocupado[k]) return;
    ocupado.fill(1, i, f); trechos.push({ i, f, tipo, marca });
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
    for (; f < lim; f++) {
      const c = s.charCodeAt(f);
      if (c === 10 || c === 13 || c === 9 || c === 124) break; // fim da linha, tabulação ou "|"
      if (ESPACO(c)) { if (ESPACO(s.charCodeAt(f + 1))) break; esp = f; continue; }
      if (c === 58) { f = esp >= v ? esp : v; break; } // ":" de qualquer rótulo, conhecido ou não: o campo acaba antes
      if (c === 91 && marcadorEm(s, f)) break;
      if (chaveEm(s, f)) break;
    }
    const g = r.grupo;
    if (g === "nome") f = fimNome(s, v, f);
    else if (g === "data") f = casa(RE_DATA, s, v, f);
    else if (g === "doc") f = casa(RE_DOC, s, v, f);
    else if (g === "token" || g === "plano" || g === "id") {
      const t = fimToken(s, v, f), w = s.slice(v, t).replace(/[,;.]+$/, "");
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

  if (!trechos.length) return { texto: s, removidos, total: 0 };
  trechos.sort((a, b) => a.i - b.i);
  let out = "", p = 0;
  for (const t of trechos) { out += s.slice(p, t.i) + t.marca; p = t.f; removidos[t.tipo]++; }
  return { texto: out + s.slice(p), removidos, total: trechos.length };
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
/** Título da prévia do exame. */
export function previaPiiExame(r: ResumoPii): string {
  return r.total > 0 ? `Removemos ${dados(r.total)} do seu exame (${descreverPii(r.tipos)}). Confira.` : "Não encontramos dado pessoal. Confira antes de enviar.";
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
