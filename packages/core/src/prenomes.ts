// #231 Prenomes comuns no Brasil (dado, sem lógica). Usado pelo filtro de texto livre (pii.ts): 2+ palavras com inicial
// maiúscula em sequência, com UMA delas nesta lista, viram "[nome removido]".
// Fonte: IBGE, Censo Demográfico 2010, "Nomes no Brasil" (censo2010.ibge.gov.br/nomes): os prenomes mais frequentes,
// masculinos e femininos, mais grafias comuns. Guardados minúsculos e sem acento (o filtro compara assim).
// Ficaram DE FORA de propósito os prenomes que também são palavra comum em laudo ou treino (rosa, luz, clara, gloria,
// graca, vitoria, aurora, esperanca, dores, paz, cruz, branca, pilar, neves): melhor deixar passar um nome raro do que
// apagar um resultado. Lista curta de propósito: é só um reforço; o filtro por rótulo e a lista de permitidos do laudo
// continuam sendo a defesa principal.
const MASCULINOS =
  "jose joao antonio francisco carlos paulo pedro lucas luiz luis marcos gabriel rafael daniel marcelo bruno eduardo felipe raimundo "
  + "rodrigo manoel manuel mateus matheus andre fernando fabio leonardo gustavo guilherme leandro tiago thiago anderson ricardo "
  + "jorge alexandre roberto sebastiao edson diego sergio vitor victor claudio julio renato geraldo adriano luciano junior "
  + "marcio wellington alex cesar vinicius sandro severino joaquim moises samuel benedito valdir arthur artur enzo miguel davi "
  + "david heitor bernardo theo lorenzo murilo caio igor otavio henrique hugo nicolas joel ronaldo reinaldo rogerio mauricio "
  + "flavio wagner willian william wesley jefferson everton emerson cristiano alessandro fabricio mario milton nelson osvaldo "
  + "valter walter wilson silvio sidnei sidney adilson ademir edvaldo edilson gilberto gilmar jair josue juliano kleber "
  + "leonel lourival luan marco maicon michel natan nathan otavio patrick raul rubens renan robson ruan saulo washington yuri "
  + "augusto alberto alan allan alisson anselmo aurelio benjamin breno cicero cleber denis douglas elias emanuel erick erik "
  + "fabiano gean gerson humberto ivan jonas jonathan juan kaique kaua leo lucio marlon matias nilton orlando pablo ramon "
  + "rui silas tales thales ulisses valmir vagner vanderlei wanderley zeca";
const FEMININOS =
  "maria ana francisca antonia adriana juliana marcia fernanda patricia aline sandra camila amanda bruna jessica leticia julia "
  + "luciana vanessa mariana gabriela vera beatriz larissa rafaela fabiana simone daniela tatiana claudia raquel cristiane "
  + "debora renata carla alessandra helena isabel isabela isabella sofia sophia alice laura manuela valentina livia luiza luisa "
  + "giovana giovanna lara heloisa cecilia lorena yasmin eduarda natalia priscila priscilla michele michelle elaine eliane "
  + "andreia andrea rosangela rosana rosimeire roseli sonia silvia regina lucia marta tereza teresa joana josefa sebastiana "
  + "luana carolina caroline karina katia kelly keila lais leila lilian luciene marlene marli neide noemia odete paula "
  + "rita sara sarah solange suely sueli tania thais valeria vania viviane vivian edna edileuza elisangela fatima "
  + "gisele giselle ingrid irene ivone jaqueline jacqueline joice josiane jussara kamila karen lidiane lucimara madalena "
  + "marisa mirian miriam monica nadia nair olga pamela rebeca regiane rosilene samara selma shirley stefany stephanie "
  + "tatiane valdirene veronica viviane yara zilda agatha alicia ayla bianca catarina clarice denise eloa emanuelly "
  + "emily esther ester evelyn flavia heloise iara ingrid isadora jade lavinia leticia lorena maite melissa milena "
  + "nicole olivia pietra raissa rebeca stella yasmim";
/** Prenomes comuns (minúsculos, sem acento). */
export const PRENOMES: ReadonlySet<string> = new Set(`${MASCULINOS} ${FEMININOS}`.split(" "));
