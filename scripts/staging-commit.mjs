// #756 O staging não volta no tempo: merges seguidos disparam vários deploys, e a CI do commit mais antigo pode terminar por
// último. Antes das migrations, o job do staging lê o commit publicado (`version` do /api/health) e compara, no git, com o
// que vai subir. Só recusa num caso: o commit novo é ancestral do publicado. Na dúvida (health fora do ar, versão que não é
// SHA, commit fora do histórico) publica com aviso: a conferência nunca trava o staging.
// A resposta do health é dado externo: só um SHA hexadecimal de 40 passa adiante, e nada do corpo é impresso.
//
// Uso: node scripts/staging-commit.mjs <url> --sha <commit>   (CF_ACCESS_CLIENT_ID/SECRET no ambiente, como no smoke)
// Grava publicar=true|false no $GITHUB_OUTPUT e sempre sai com 0. Sem dependência.
// Teste: apps/worker/test/staging-commit-756.test.ts.
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cabecalhosAccess, lerArgs } from "./smoke.mjs";

const SHA40 = /^[0-9a-f]{40}$/;
const curto = (sha) => String(sha).slice(0, 7);

/** A regra, pura. `relacao` é a do publicado com o novo (ver relacaoNoGit); `nivel` é a anotação do Actions. */
export function decidir({ publicado, novo, relacao }) {
  const n = curto(novo), p = curto(publicado);
  const aviso = (mensagem) => ({ publicar: true, nivel: "warning", mensagem });
  if (!publicado) return aviso(`não li o commit publicado no /api/health (fora do ar, sem commit válido ou staging nunca publicado): publica ${n} sem comparar`);
  if (relacao === "igual") return { publicar: true, nivel: null, mensagem: `o staging já está no ${n}: publica de novo` };
  if (relacao === "avanca") return { publicar: true, nivel: null, mensagem: `o staging está no ${p}, anterior ao ${n}: publica` };
  if (relacao === "atrasado") {
    return { publicar: false, nivel: "notice", mensagem: `commit ${n} ultrapassado: o staging já está no ${p}, mais novo. Nada foi publicado (sem migrations nem deploy). Para voltar atrás de propósito: Actions → deploy → Run workflow, ambiente staging.` };
  }
  if (relacao === "divergente") return aviso(`o commit publicado ${p} não é da mesma linha do ${n} (branch ou rollback): publica ${n}`);
  return aviso(`o commit publicado ${p} não está no histórico: publica ${n} sem comparar`);
}

/** igual · avanca (publicado é ancestral do novo) · atrasado (novo é ancestral do publicado) · divergente · desconhecido. */
export function relacaoNoGit(publicado, novo, cwd = process.cwd()) {
  if (!SHA40.test(publicado) || !SHA40.test(novo)) return "desconhecido";
  if (publicado === novo) return "igual";
  const ancestral = (a, b) => spawnSync("git", ["merge-base", "--is-ancestor", a, b], { cwd, stdio: "ignore" }).status; // 0 sim, 1 não, outro = erro
  const frente = ancestral(publicado, novo);
  if (frente === 0) return "avanca";
  const tras = ancestral(novo, publicado);
  if (tras === 0) return "atrasado";
  return frente === 1 && tras === 1 ? "divergente" : "desconhecido";
}

/** SHA publicado, ou null. Mesmo acesso do smoke (service token do Access, sem seguir redirect para o login). */
export async function lerPublicado({ url, fetch: f = globalThis.fetch, env = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tentativas = 3, esperaMs = 3000 }) {
  const alvo = `${url.replace(/\/$/, "")}/api/health`;
  for (let t = 1; t <= tentativas; t++) {
    try {
      const r = await f(alvo, { redirect: "manual", headers: cabecalhosAccess(env), signal: AbortSignal.timeout(10_000) });
      const versao = r.status === 200 ? (await r.json())?.version : null;
      if (typeof versao === "string" && SHA40.test(versao)) return versao;
    } catch { /* sem resposta ou corpo que não é JSON: tenta de novo */ }
    if (t < tentativas) await sleep(esperaMs);
  }
  return null;
}

export async function conferir({ sha, cwd, ...io }) {
  const publicado = await lerPublicado(io);
  return decidir({ publicado, novo: sha, relacao: publicado ? relacaoNoGit(publicado, sha, cwd) : null });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let d;
  try {
    const { url, sha } = lerArgs(process.argv.slice(2));
    d = await conferir({ url, sha });
  } catch {
    d = { publicar: true, nivel: "warning", mensagem: "a conferência do commit publicado falhou: publica sem comparar" };
  }
  console.log(d.nivel ? `::${d.nivel}::${d.mensagem}` : d.mensagem);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Staging\n${d.mensagem}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `publicar=${d.publicar}\n`);
}
