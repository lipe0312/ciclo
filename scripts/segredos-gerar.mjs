// #174 Gera segredos NOVOS por ambiente e os entrega ao `wrangler secret put` pela ENTRADA PADRÃO.
//   node scripts/segredos-gerar.mjs --env staging|production [--so NOME] [--substituir-kek]
// O valor nunca vai para argumento de comando, arquivo, variável de ambiente nem log; o script só diz o NOME do que definiu.
// Cada ambiente recebe o seu valor (staging e produção nunca compartilham). Limite honesto: o wrangler não lê o valor de um secret,
// então a máquina não consegue comparar os ambientes depois; a garantia vem de gerar SEMPRE por aqui (runbook-segredo-vazou.md).
//   sem --so      gera os que ainda NÃO existem no ambiente (AUTH_PEPPER, KEK_V1); se não der para listar, pede --so
//   --so NOME     AUTH_PEPPER | KEK_V1 | OWNER_SETUP_CODE (troca mesmo se já existir)
// Exceção deliberada: OWNER_SETUP_CODE (24 letras e números) é o único valor que o dono precisa VER, uma vez, para digitar no app;
// aparece no terminal (nunca em arquivo) com o lembrete de apagá-lo depois do 1º acesso.
// KEK_V1 sai em base64 padrão (44 caracteres, 32 bytes): o cofre (lerKeks) lê atob, que não aceita - e _ do base64url.
import { randomBytes, randomInt } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const AMBIENTES = ["staging", "production"];
export const GERAVEIS = ["AUTH_PEPPER", "KEK_V1", "OWNER_SETUP_CODE", "ANALYTICS_SALT"]; // #377 ANALYTICS_SALT só com --so (o detalhado é opt-in)
const PADRAO = ["AUTH_PEPPER", "KEK_V1"];
const ALFANUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export const CODIGO_TAMANHO = 24;

/** Valor novo de um segredo: 32 bytes em base64url (KEK_V1: base64 padrão) ou 24 alfanuméricos (OWNER_SETUP_CODE). */
export function gerarValor(nome, aleatorio = randomBytes, inteiro = randomInt) {
  if (nome === "OWNER_SETUP_CODE") return Array.from({ length: CODIGO_TAMANHO }, () => ALFANUM[inteiro(ALFANUM.length)]).join("");
  const b = aleatorio(32);
  return nome === "KEK_V1" ? b.toString("base64") : b.toString("base64url");
}

const flagEnv = (env) => (env === "staging" ? ["--env", "staging"] : []);
const wrangler = (args, env) => ["wrangler", ...args, ...flagEnv(env)];

/** Nomes de `wrangler secret list` do ambiente, ou null se não deu para listar. `rodar(cmd, args, opcoes)` = spawnSync (injetável nos testes). */
export function listarExistentes(env, rodar = spawnSync) {
  const r = rodar("npx", wrangler(["secret", "list", "--format", "json"], env), { cwd: `${ROOT}apps/worker`, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout).map((s) => s.name); } catch { return null; }
}

/** Entrega o valor ao `wrangler secret put NOME` SÓ pela entrada padrão. Devolve { ok, erro }; o erro nunca contém o valor. */
export function entregar(nome, valor, env, rodar = spawnSync) {
  const r = rodar("npx", wrangler(["secret", "put", nome], env), { cwd: `${ROOT}apps/worker`, input: `${valor}\n`, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 120_000 });
  if (r.status === 0) return { ok: true };
  const bruto = `${r.stderr ?? ""}${r.stdout ?? ""}`.split(valor).join("***").trim().split("\n").slice(-3).join(" | ");
  return { ok: false, erro: bruto || "o wrangler falhou (wrangler login? token sem Workers Scripts?)" };
}

/** Plano a partir dos argumentos. Devolve { env, nomes, substituirKek } ou { erro }. */
export function lerArgs(argv) {
  const i = argv.indexOf("--env"), j = argv.indexOf("--so");
  const env = i >= 0 ? argv[i + 1] : null, so = j >= 0 ? argv[j + 1] : null;
  if (!AMBIENTES.includes(env)) return { erro: "use --env staging ou --env production (cada ambiente recebe os seus valores)" };
  if (j >= 0 && !GERAVEIS.includes(so)) return { erro: `--so aceita só ${GERAVEIS.join(", ")}` };
  const sobra = argv.filter((a, k) => a.startsWith("--") && !["--env", "--so", "--substituir-kek"].includes(a) && k !== i + 1 && k !== j + 1);
  if (sobra.length) return { erro: `opção desconhecida: ${sobra[0]}` };
  return { env, so, substituirKek: argv.includes("--substituir-kek") };
}

/** Roda tudo. `io` = { rodar, aleatorio, inteiro, out, err } (injetável). Devolve o código de saída. */
export function gerarSegredos(argv, io = {}) {
  const { rodar = spawnSync, aleatorio = randomBytes, inteiro = randomInt, out = (m) => console.log(m), err = (m) => console.error(m) } = io;
  const a = lerArgs(argv);
  if (a.erro) { err(`✖ ${a.erro}`); return 1; }
  const existentes = listarExistentes(a.env, rodar);
  let nomes;
  if (a.so) {
    nomes = [a.so];
    if (a.so === "KEK_V1" && (existentes === null || existentes.includes("KEK_V1")) && !a.substituirKek) {
      err(`✖ ${existentes === null ? "Não consegui conferir se já existe uma KEK_V1" : "KEK_V1 já existe"} em ${a.env}. Trocá-la deixa ILEGÍVEIS as chaves de API já guardadas (ADR-0015: o certo é KEK_V2 + re-embrulho). `
        + "Se não há nenhuma chave guardada ou você aceita perdê-las, repita com --substituir-kek.");
      return 1;
    }
  } else {
    if (existentes === null) { err("✖ Não consegui listar os secrets (wrangler login? token sem Workers Scripts?). Diga qual gerar: --so AUTH_PEPPER | KEK_V1 | OWNER_SETUP_CODE"); return 1; }
    nomes = PADRAO.filter((n) => !existentes.includes(n));
    if (!nomes.length) { out(`✔ ${PADRAO.join(" e ")} já existem em ${a.env}; nada a gerar (para trocar um: --so NOME)`); return 0; }
  }
  let falhou = false;
  for (const nome of nomes) {
    const valor = gerarValor(nome, aleatorio, inteiro);
    const r = entregar(nome, valor, a.env, rodar);
    if (!r.ok) { err(`✖ ${nome} não foi definido em ${a.env}: ${r.erro}`); falhou = true; continue; }
    if (nome === "OWNER_SETUP_CODE") {
      // exceção deliberada: o dono precisa ver este uma vez; só no terminal, nunca em arquivo
      out(`✔ OWNER_SETUP_CODE definido em ${a.env}. Digite no app, em "Primeiro acesso" (aparece só agora; não é gravado em lugar nenhum):`);
      out(`\n    ${valor}\n`);
      out(`Depois do 1º acesso, apague: npx wrangler secret delete OWNER_SETUP_CODE --cwd apps/worker${a.env === "staging" ? " --env staging" : ""}`);
      out("(O 1º acesso também exige o OWNER_EMAIL; se o botão não aparecer, veja `wrangler tail` e o tamanho do código: mínimo 16.)");
    } else {
      out(`✔ ${nome} definido em ${a.env} (o valor não foi mostrado nem gravado)`);
      if (nome === "KEK_V1") out("  Sem cópia, de propósito: perder a KEK_V1 = as chaves de API guardadas ficam ilegíveis (cada pessoa cadastra de novo; ADR-0015).");
    }
  }
  return falhou ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(gerarSegredos(process.argv.slice(2)));
