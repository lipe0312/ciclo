// #231 S-10f Lista de permitidos do laudo: decide se uma linha (JÁ filtrada pelo pii.ts) é linha de resultado. Fica só
// a linha com número + unidade, com analito conhecido, a data da coleta ou a faixa de referência; o resto (cabeçalho,
// cadastro, observação, assinatura) é descartado no aparelho antes de enviar e de novo no Worker.
// Puro, sem dependência, sem regex com backtracking (tokens curtos, testados um a um): tempo linear.

/** Analitos comuns (minúsculos, sem acento). Sem palavras genéricas ("exame", "resultado"): elas não seguram uma linha. */
export const ANALITOS_LAUDO: ReadonlySet<string> = new Set(("hemograma eritrograma leucograma plaquetograma hemoglobina hemacias eritrocitos hematocrito "
  + "vcm hcm chcm rdw leucocitos neutrofilos bastoes segmentados linfocitos monocitos eosinofilos basofilos plaquetas vpm reticulocitos "
  + "glicose glicemia insulina homa hba1c glicada frutosamina peptideo colesterol hdl ldl vldl triglicerides triglicerideos lipidograma "
  + "apolipoproteina lipoproteina tsh t3 t4 tireoglobulina anti-tpo ferritina ferro transferrina vitamina b12 folato acido urico "
  + "creatinina ureia sodio potassio calcio magnesio fosforo cloro bicarbonato testosterona estradiol cortisol prolactina progesterona "
  + "lh fsh shbg dhea dheas igf-1 igf pcr vhs tgo tgp ast alt gama-gt ggt fosfatase bilirrubina bilirrubinas albumina globulina "
  + "proteina proteinas psa zinco selenio cobre homocisteina ck cpk ldh amilase lipase hidroxivitamina 25-hidroxivitamina "
  + "paratormonio pth hcg tfg filtracao microalbuminuria urina urocultura eas fezes parasitologico ph densidade nitrito cetonas hemoglobinuria").split(" "));

const UNIDADES: ReadonlySet<string> = new Set(("% fl pg mg g ng ug µg mcg ui u mui uui µui mmhg mm kg mmol µmol nmol pmol meq "
  + "milhoes milhao mil x10 x10³ x10^3 x10^6 seg mm/h").split(" "));
const ACENTO: Record<string, string> = {};
for (const [base, cs] of Object.entries({ a: "àáâãäå", c: "ç", e: "èéêë", i: "ìíîï", n: "ñ", o: "òóôõö", u: "ùúûü" })) for (const c of cs) ACENTO[c] = base;
/** Minúsculas e sem acento. */
export function dobrarLaudo(w: string): string {
  return w.toLowerCase().replace(/[à-ÿ]/g, (c) => ACENTO[c] ?? c);
}
/** Apara pontuação das pontas com laço (sem regex ancorada no fim: "+$" é quadrático num token só de vírgulas). */
function aparar(t: string, ini: string, fim: string): string {
  let a = 0, b = t.length;
  while (a < b && ini.includes(t[a])) a++;
  while (b > a && fim.includes(t[b - 1])) b--;
  return t.slice(a, b);
}
const TOKEN_MAX = 40;
const limpar = (t: string) => (t.length > TOKEN_MAX + 8 ? "" : aparar(t, "(<>≤≥=", ",;:)"));
const NUM = /^\d{1,9}(?:[.,]\d{1,9}){0,4}$/;
const NUM_UNID = /^\d{1,9}(?:[.,]\d{1,9}){0,4}(?:%|[a-zµμ]{1,5}\/[a-z0-9µμ³]{1,5})$/i;
const UNID_BARRA = /^[a-z0-9µμ³²^.x]{0,8}\/[a-z0-9µμ³²^.]{1,8}$/;
const DATA = /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/;

/** Token de unidade ("mg/dL", "%", "/mm³", "µUI/mL", "fL", "milhões/mm³"). */
export function ehUnidade(tok: string): boolean {
  if (tok.length > 24) return false;
  const t = dobrarLaudo(aparar(tok, "", ",;.)"));
  if (!t || t.length > 16) return false;
  return t.includes("/") ? UNID_BARRA.test(t) : UNIDADES.has(t);
}

/** "resultado" (número + unidade ou analito), "apoio" (data da coleta ou faixa de referência) ou null (descartar). */
export function tipoLinha(linha: string): "resultado" | "apoio" | null {
  const toks = linha.split(/[ \t ]+/).filter(Boolean);
  let analito = false, coleta = false, ref = false;
  for (let i = 0; i < toks.length; i++) {
    const t = limpar(toks[i]);
    if (!t || t.length > TOKEN_MAX) continue;
    if (NUM.test(t) && i + 1 < toks.length && ehUnidade(toks[i + 1])) return "resultado";
    if (NUM_UNID.test(t)) return "resultado";
    const d = dobrarLaudo(t);
    if (ANALITOS_LAUDO.has(d)) analito = true;
    else if (d.startsWith("colet")) coleta = true;
    else if (d.startsWith("referenc")) ref = true;
  }
  if (analito) return "resultado";
  return (coleta && DATA.test(linha)) || (ref && /\d/.test(linha)) ? "apoio" : null;
}
/** A linha (já sem dado pessoal reconhecido) fica no laudo reduzido? */
export const linhaDeResultado = (linha: string): boolean => tipoLinha(linha) !== null;
