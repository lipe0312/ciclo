// #181 Peças que deixam o e2e estável no CI sem aumentar timeout: (1) sem corrida entre `vite build --watch` e o wrangler/semeio,
// (2) Worker estável antes de semear, (3) um único retry por roteiro SÓ no CI, com o motivo no log (annotation ::warning::), nunca silencioso.
// Causa das duas assinaturas (runner ubuntu-latest, 2 vCPU, tudo frio):
//  · "503 Your worker restarted mid-request": o `vite build --watch` reescreve o dist (assets) enquanto o semeio escreve; o wrangler
//    recarrega o Worker a cada mudança do diretório de assets, no meio da requisição. No CI o dist já vem do `npm run build`: sem watch.
//  · "não abriu o passo do objetivo": o roteiro só esperava o `.view.on` (a casca da tela) e lia o título antes de a tela (chunk
//    carregado com o disco/Chrome frios) renderizar. Agora espera o conteúdo da tela e o Chrome é aquecido antes do passo 1.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** true no GitHub Actions (CI=true). */
export const emCI = (env = process.env) => env.CI === "true";

/** Build em watch só no uso local (hot rebuild do `dev:cenario`); no CI o dist já foi construído uma vez e fica quieto. */
export const usarWatch = (env = process.env) => !emCI(env);

/**
 * Espera o PRIMEIRO build do watch terminar (linha "built in") antes de subir o wrangler: o wrangler só começa a observar o dist
 * depois, e nenhum rebuild do cenário cai no meio do semeio. `leitura` é um stream (on("data")). Resolve true/false (false = prazo).
 */
export function esperarPrimeiroBuild(leitura, { prazoMs = 120_000, linha = /built in/ } = {}) {
  return new Promise((resolve) => {
    let buf = "";
    const t = setTimeout(() => resolve(false), prazoMs);
    leitura.on("data", (d) => { buf = (buf + d).slice(-4000); if (linha.test(buf)) { clearTimeout(t); resolve(true); } });
  });
}

/** Espera o Worker ficar estável: `n` respostas ok seguidas (o wrangler pode recarregar logo depois do 1º ok). */
export async function esperarEstavel(viva, { n = 5, intervaloMs = 300, prazoMs = 30_000 } = {}) {
  const fim = Date.now() + prazoMs;
  let seguidas = 0;
  while (Date.now() < fim) {
    seguidas = (await viva()) ? seguidas + 1 : 0;
    if (seguidas >= n) return true;
    await sleep(intervaloMs);
  }
  return false;
}

/**
 * Roda `fn`; se falhar e `ativo` (CI), registra o motivo e roda UMA vez mais. Falhou de novo → propaga o erro da 2ª.
 * O aviso é uma annotation do Actions (::warning::) e aparece no resumo do run mesmo com o job verde.
 */
export async function umaVezMais(fn, { ativo, nome, log = console.log } = {}) {
  try { return await fn(1); }
  catch (e) {
    if (!ativo) throw e;
    const motivo = String(e?.message ?? e).split("\n")[0].slice(0, 300);
    log(`::warning title=e2e instável (${nome})::1ª tentativa falhou (${motivo}); repetindo uma vez`);
    return await fn(2);
  }
}

/**
 * #649 Semeio com repetição: se a conexão cai no meio ("fetch failed", o Worker recarregou ou o socket morreu), limpa o cenário e semeia
 * do zero (repetir só o pedido poderia gravar duas vezes), até 3 tentativas e sempre avisando. Qualquer outro erro propaga na hora.
 */
export async function semearComRepeticao(semear, limpar, { tentativas = 3, log = console.log } = {}) {
  for (let t = 1; ; t++) {
    try { if (t > 1) await limpar(); return await semear(); }
    catch (e) {
      if (t >= tentativas || e?.message !== "fetch failed") throw e;
      log(`⚠ o semeio perdeu a conexão (${e.cause?.code ?? e.message}); limpando o cenário e semeando de novo (${t + 1}/${tentativas})`);
    }
  }
}
