// #171 Os textos da página pública #seguranca, em dado puro (testável sem DOM). Cada frase confere com o código e os ADRs:
// as fontes ficam em "Para quem é técnico". Honestidade primeiro: nada de promessa que o código não cumpre (guarda de textos em
// test/seguranca-171.test.ts). Dado fictício, nada de conta aqui: a página é igual para todo mundo.
export const REPO = "https://github.com/lipe0312/ciclo";
export const REPO_ARQUIVO = (caminho: string) => `${REPO}/blob/main/${caminho}`;
export const ADVISORY = `${REPO}/security/advisories/new`;
/** #177 O relatório público da auditoria de segurança do piloto (achados, decisões e o que falta). */
export const AUDITORIA = { nm: "Relatório da auditoria de segurança", caminho: "docs/auditoria-piloto.md" } as const;

export interface Link { nm: string; caminho: string }
export interface Secao { id: string; titulo: string; simples: string[]; tecnico: string[]; links: Link[]; nota?: string }

export const SECOES: Secao[] = [
  {
    id: "login", titulo: "Login",
    simples: [
      "Você entra com uma passkey (Face ID, impressão digital ou o bloqueio do aparelho) ou, quando disponível, com a sua conta Google. Não existe senha do Ciclo para vazar.",
      "A conta só nasce por convite de uso único. Com o app fechado há mais de 7 dias, o Face ID é pedido de novo, e ações sensíveis (como mexer em chaves de API) pedem de novo na hora.",
      "Se você entra com o Google, o Google fica sabendo que você usa o Ciclo e quando entrou. Nenhum script do Google roda nas páginas do Ciclo.",
    ],
    tecnico: [
      "Passkey (WebAuthn) verificada no servidor, com desafio de uso único e verificação de usuário obrigatória.",
      "Cookie de sessão __Host-ciclo; Google por OIDC com PKCE, preso ao identificador (sub) da conta Google, não ao e-mail.",
      "Tentativas de login têm limite por IP e bloqueio temporário após falhas seguidas.",
    ],
    links: [
      { nm: "ADR-0011 · Conta por passkey", caminho: "docs/adr/0011-conta-passkey.md" },
      { nm: "ADR-0017 · Entrar com Google", caminho: "docs/adr/0017-entrar-com-google.md" },
      { nm: "Teste do login com Google", caminho: "apps/worker/test/google-170.test.ts" },
    ],
  },
  {
    id: "isolamento", titulo: "Isolamento entre contas",
    simples: [
      "Cada pessoa vê só os próprios dados. Toda consulta ao banco leva o identificador da conta que está logada, nunca um que venha do pedido.",
      "Um teste automático tenta ler e escrever da conta A na conta B e precisa falhar. Ele roda a cada mudança no código.",
    ],
    nota: "A lista de pessoas de quem administra o app mostra só nome, papel, data de criação e último acesso das outras contas; os endpoints dela nunca devolvem peso, dor, comida ou treino. Quem administra pode redefinir o acesso de uma conta: quem usar o convite novo assume essa conta, com os dados. Por isso você confia em quem administra o app para isso.",
    tecnico: [
      "Todo dado pessoal tem user_id e todo SQL usa parâmetros (bind), nunca texto montado.",
      "O teste de isolamento cobre as rotas e as ferramentas da IA, também com contas criadas por convite.",
    ],
    links: [
      { nm: "ADR-0007 · Contas e isolamento", caminho: "docs/adr/0007-contas-e-isolamento.md" },
      { nm: "Teste de isolamento", caminho: "apps/worker/test/isolation.test.ts" },
    ],
  },
  {
    id: "saude", titulo: "Dados de saúde",
    simples: [
      "Peso, medidas, dores, exames, comida e treinos ficam ligados só à sua conta. Nosso compromisso, na política de privacidade: sem venda e sem anúncio.",
      "Exame em PDF é lido no seu aparelho. Só o texto vai ao servidor, e é apagado quando a análise termina ou em 7 dias. O arquivo do PDF nunca é guardado.",
      "Fotos e vídeos ficam num armazenamento privado, de leitura só para você logado.",
      "Você pode exportar tudo e apagar a conta (tudo some, inclusive arquivos) em Conta > Privacidade e dados.",
      "Se abrir o mapa de um lugar, o serviço de mapas vê a região que você consultou. O mapa é opcional.",
    ],
    tecnico: [
      "Exames: leitura do PDF no aparelho (pdf.js), texto apagado na análise ou por uma rotina em 7 dias.",
      "Mídia: tipo conferido pelo conteúdo do arquivo, chave aleatória, leitura só autenticada.",
      "Toda tabela com user_id entra no export e na exclusão da conta, menos as técnicas (teste lê o esquema do banco).",
    ],
    links: [
      { nm: "ADR-0009 · Exames lidos no aparelho", caminho: "docs/adr/0009-pdfjs-exames-no-aparelho.md" },
      { nm: "ADR-0010 · Mapa", caminho: "docs/adr/0010-mapa-leaflet-osm.md" },
      { nm: "Teste de exportar e apagar", caminho: "apps/worker/test/deploy.test.ts" },
      { nm: "Camadas de segurança", caminho: "docs/03-seguranca.md" },
    ],
  },
  {
    id: "chave", titulo: "Chave de API",
    simples: [
      "Se você traz a sua chave de uma IA, ela nunca volta para a tela, fica trancada no servidor e só é usada para chamar o provedor que você escolheu. Você define o teto de gasto.",
    ],
    tecnico: [
      "Cada chave é cifrada com AES-256-GCM por uma chave de dados aleatória, que é embrulhada por uma chave mestra guardada fora do banco.",
      "A resposta da API e o export nunca devolvem a chave: só o final (••••últimos 4). Um teste percorre as respostas procurando a chave e falha se achar.",
      "Saída só para endereços oficiais de uma lista fixa, só por https, sem seguir redirecionamento.",
    ],
    links: [
      { nm: "ADR-0015 · Chaves de API", caminho: "docs/adr/0015-chaves-api-byok.md" },
      { nm: "Testes do cofre de chaves", caminho: "apps/worker/test/chaves-88.test.ts" },
      { nm: "Testes dos limites de gasto", caminho: "apps/worker/test/chaves-138.test.ts" },
    ],
  },
  {
    id: "filtro", titulo: "Filtro de dados pessoais",
    simples: [
      "Antes de salvar um exame, um pedido, uma nota ou a memória da IA, o app tira CPF, telefone, e-mail, CEP, cartão do SUS e CRM, e campos com rótulo (nome, RG, nascimento, endereço, convênio, médico, protocolo). Nos exames você vê uma prévia no aparelho antes de enviar.",
      "O filtro reduz o risco, mas não garante: pode deixar passar algo. Não envie documento de identidade.",
    ],
    tecnico: [
      "O mesmo filtro roda no aparelho (prévia) e de novo no servidor, antes de gravar. Ele nunca registra o valor que achou.",
    ],
    links: [
      { nm: "Código do filtro", caminho: "packages/core/src/pii.ts" },
      { nm: "Teste no servidor", caminho: "apps/worker/test/pii-166.test.ts" },
      { nm: "Teste da prévia nos exames", caminho: "apps/web/test/exames-166.test.ts" },
    ],
  },
  {
    id: "segredos", titulo: "Segredos",
    simples: [
      "As senhas e chaves do próprio app ficam no cofre de segredos da hospedagem, nunca no código. O código é público, então ele é varrido em busca de segredo a cada mudança.",
    ],
    tecnico: [
      "Varredura no CI com gitleaks, proteção de push do GitHub e um teste (scripts/segredos.mjs) que barra qualquer coisa com cara de chave de API.",
      "Os tokens de acesso da IA ficam no banco só como hash (SHA-256) e são comparados em tempo constante.",
    ],
    links: [
      { nm: "Varredura de segredos", caminho: "scripts/segredos.mjs" },
      { nm: "Fluxo do CI", caminho: ".github/workflows/ci.yml" },
      { nm: "Camadas de segurança", caminho: "docs/03-seguranca.md" },
    ],
  },
  {
    id: "incidente", titulo: "Se algo der errado",
    simples: [
      "Achou uma falha? Avise de forma privada pelo aviso de segurança do GitHub (Security > Report a vulnerability), sem expor dados de ninguém. Não abra uma pendência pública.",
      "O plano detalhado do que fazemos em caso de incidente ainda será escrito e publicado aqui.",
    ],
    tecnico: [
      "O arquivo SECURITY.md do repositório diz como reportar.",
    ],
    links: [{ nm: "SECURITY.md", caminho: "SECURITY.md" }],
  },
];

/** Links "Para quem é técnico" da tela "Por que é seguro" (chave de API). */
export const LINKS_CHAVE: Link[] = [
  { nm: "ADR-0015 · Chaves de API", caminho: "docs/adr/0015-chaves-api-byok.md" },
  { nm: "Testes do cofre de chaves", caminho: "apps/worker/test/chaves-88.test.ts" },
  { nm: "Testes dos limites de gasto", caminho: "apps/worker/test/chaves-138.test.ts" },
];

export const VERSAO_TEXTO = "Cada versão publicada é rastreável até um commit do código público. Isso mostra qual código foi enviado; não prova, byte a byte, que o servidor roda exatamente ele.";
export const VERSAO_TECNICO = "O deploy pelo GitHub Actions injeta o commit na versão e confere depois, no /api/health, que é o mesmo.";
export const VERSAO_LINKS: Link[] = [
  { nm: "Fluxo de publicação", caminho: ".github/workflows/deploy.yml" },
  { nm: "Teste do fluxo", caminho: "apps/worker/test/ci-164.test.ts" },
];
