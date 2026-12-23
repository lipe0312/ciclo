// #633 Assinaturas do que já valeu. Esta lista só CRESCE: acrescente no fim e nunca altere nem apague uma linha. É o que impede
// trocar calado o texto ou a frase que alguém aceitou (os testes conferem as cópias contra ela) e o que diz o que já foi
// publicado: texto sem assinatura não aparece como versão do app.
/** `doc@versão` → SHA-256 de docs/legal/arquivo/<doc>-<versão>.md. Os de 2026-11-14 (escritos à mão em screens/legal/antigos.tsx)
 *  têm o hash do texto exibido, conferido pelo teste legal-633. */
export const TEXTOS_ASSINADOS: Readonly<Record<string, string>> = {
  "termos@2026-11-14": "2d6b8ef12d81eddcda4587a1a0178db7f66cff99b48952ce94cbcd1af3d4ea80",
  "privacidade@2026-11-14": "fd1881072667724bf39c7197b754aefd33ee5fcf1582ca88baf26fd15386ca1c",
};
/** `item@versão` → SHA-256 da frase arquivada em frases-aceitas.ts (o mesmo que vai no registro do aceite). */
export const FRASES_ASSINADAS: Readonly<Record<string, string>> = {
  "termos@2026-12-18": "06ec7f5d626574d28b37f647b599435ee35c89401789656f8d8540f57f2d5403",
  "privacidade@2026-11-14": "d6a952a6b842ed0e61e2fd73a2d7c75f03996f17fa665695b755b9a72231e883",
  "maior18@2026-12-10": "64ec004010fba2d28e031df7d9bab7098f75687d2643f212fb2c85287c2925bb",
};
