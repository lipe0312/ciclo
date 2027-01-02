// #642 O envio ao Google em um lugar só: o que a tela diz ANTES de ir, a frase do aceite e o interruptor. Módulo pequeno de propósito:
// a tela de entrar (pacote inicial) mostra o aviso sem baixar o catálogo inteiro. O catálogo (consentimento.ts) usa este mesmo item.
// RASCUNHO: `vigente: false` = o aviso aparece, nada é pedido nem exigido. Em vigor, o servidor exige a versão exibida.
// O texto descreve o que auth-google.ts faz: mudou o que vai, o que volta ou o que fica guardado, mude aqui (versão e selo novos).
import type { DefConsent, Operador } from "./consentimento.ts";

export const OPERADOR_GOOGLE: Operador = { nome: "Google", pais: "Estados Unidos e outros países onde opera", para: "entrar com a conta Google", quando: "se_usar" };

export const ENVIO_GOOGLE: DefConsent = {
  item: "transferencia_google", rotulo: "Enviar meus dados ao Google para entrar com a conta Google", doc: "privacidade", versao: "2026-12-27",
  vigente: false, obrigatorio: false, revogavel: true, reaceita: false, reaceitaComGoogle: true, efeitoRevogar: "desconectar_google",
  operadores: [OPERADOR_GOOGLE], aoLigar: "Ao escolher entrar com a conta Google",
  pedido: {
    titulo: "Usar a sua conta Google?",
    vai: "Que você usa este app, a hora, o seu IP e os dados do navegador. Nada de treino, comida ou saúde. O Google devolve o identificador da conta, o e-mail, o nome, a foto e a hora do seu login lá. Dele, guardamos só o identificador e o e-mail.",
  },
};

/** Criar a conta com o Google ou conectá-lo: o aceite, com a versão que a tela mostrou. Em rascunho, nada vai a mais. */
export const corpoAceiteGoogle = (g: DefConsent = ENVIO_GOOGLE): { itens?: { transferencia_google: true }; versoes?: { transferencia_google: string } } =>
  (g.vigente ? { itens: { transferencia_google: true }, versoes: { transferencia_google: g.versao } } : {});
/** Entrar: ainda não se sabe de quem é a conta, então vai só a versão do aviso exibido (o aceite é pedido logo depois de entrar). */
export const corpoAvisoGoogle = (g: DefConsent = ENVIO_GOOGLE): { aviso?: string } => (g.vigente ? { aviso: g.versao } : {});
/** O mesmo, para o botão que é link. */
export const linkGoogle = (g: DefConsent = ENVIO_GOOGLE): string => `/auth/google/inicio?intencao=entrar${g.vigente ? `&aviso=${encodeURIComponent(g.versao)}` : ""}`;
/** O servidor só manda ao Google quem viu o aviso de agora. */
export const avisoGoogleVisto = (v: unknown, g: DefConsent = ENVIO_GOOGLE): boolean => !g.vigente || v === g.versao;
