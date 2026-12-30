// #678 Publica os clipes do catálogo (ADR-0023): envia ao R2 os arquivos que mudaram de hash e SÓ ENTÃO grava o índice no D1.
// Rodar de novo não duplica nada. O app não tem rota de escrita: este script é o único caminho.
//   npm run animacoes:publicar -- --pasta <pasta> [--ambiente local|staging|producao]     (padrão: local)
// Entrada: <pasta>/<exercicio>/{escuro,claro}.{webm,mp4,webp}, os 6 arquivos por exercício. Exercício que não está na pasta fica como está.
// Staging e produção: só o dono roda (precisa de `npx wrangler login`).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { tipoPorConteudo } from "@ciclo/core";
import { MIME_CLIPE, TEMAS_CLIPE, chaveDoClipe, noCatalogo } from "../apps/worker/src/midia-catalogo.ts";
import { STAGING_DB, STAGING_R2 } from "./staging.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// Remoto sem --config: o wrangler acha o D1 pelo nome na conta (o database_id do repositório é fictício).
const AMBIENTES = {
  local: { db: "ciclo-db", bucket: "ciclo-media", alvo: ["--local", "--config", "apps/worker/wrangler.jsonc"] },
  staging: { db: STAGING_DB, bucket: STAGING_R2, alvo: ["--remote"] },
  producao: { db: "ciclo-db", bucket: "ciclo-media", alvo: ["--remote"] },
};
const MAX_BYTES = 2 * 1024 ** 2; // por arquivo; os clipes reais têm até 60 KB
const LOTE = 100; // linhas por INSERT (o D1 aceita até 100 KB por instrução)

/** Os clipes da pasta, conferidos (catálogo, 6 arquivos comuns de até 2 MB, conteúdo do tipo certo). Qualquer problema para tudo antes de enviar. */
export function lerPasta(pasta) {
  const clipes = [], problemas = [];
  for (const d of readdirSync(pasta, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith(".")) continue;
    if (!noCatalogo(d.name)) { problemas.push(`${d.name}: não está no catálogo`); continue; }
    for (const tema of TEMAS_CLIPE) for (const [formato, mime] of Object.entries(MIME_CLIPE)) {
      const arquivo = join(pasta, d.name, `${tema}.${formato}`);
      const st = lstatSync(arquivo, { throwIfNoEntry: false }); // lstat: link simbólico não é arquivo comum
      if (!st) { problemas.push(`${d.name}/${tema}.${formato}: falta o arquivo`); continue; }
      if (!st.isFile() || st.size > MAX_BYTES) { problemas.push(`${d.name}/${tema}.${formato}: precisa ser um arquivo comum de até 2 MB`); continue; }
      const b = readFileSync(arquivo);
      if (tipoPorConteudo(b) !== mime) { problemas.push(`${d.name}/${tema}.${formato}: o conteúdo não é ${mime}`); continue; }
      const hash = createHash("sha256").update(b).digest("hex").slice(0, 16);
      clipes.push({ exercicio: d.name, tema, formato, hash, bytes: b.length, chave: chaveDoClipe(d.name, tema, hash, formato), arquivo });
    }
  }
  if (!problemas.length && !clipes.length) problemas.push("nenhum exercício na pasta");
  if (problemas.length) throw new Error(`Nada foi enviado:\n  ${problemas.join("\n  ")}`);
  return clipes;
}

/** #717 O `wrangler d1 execute` não tem bind: cada valor é conferido aqui, contra a lista ou o formato exato, antes de virar texto do SQL. */
const valorSeguro = (c) => [c.exercicio, c.tema, c.formato, c.hash, c.chave].every((v) => typeof v === "string") &&
  /^[\w-]+$/.test(c.exercicio) && noCatalogo(c.exercicio) && TEMAS_CLIPE.includes(c.tema) && Object.hasOwn(MIME_CLIPE, c.formato) &&
  /^[0-9a-f]{16}$/.test(c.hash) && c.chave === chaveDoClipe(c.exercicio, c.tema, c.hash, c.formato) && Number.isSafeInteger(c.bytes) && c.bytes > 0 && c.bytes <= MAX_BYTES;
export function sqlDoIndice(clipes) {
  if (!clipes.length || !clipes.every(valorSeguro)) throw new Error(`Índice: valor inválido em ${JSON.stringify(clipes.filter((c) => !valorSeguro(c)))}`);
  return `INSERT INTO catalogo_midia (exercicio, tema, formato, hash, r2_key, bytes) VALUES ${clipes
  .map((c) => `('${c.exercicio}', '${c.tema}', '${c.formato}', '${c.hash}', '${c.chave}', ${c.bytes})`).join(", ")}
  ON CONFLICT(exercicio, tema, formato) DO UPDATE SET hash = excluded.hash, r2_key = excluded.r2_key, bytes = excluded.bytes`;
}

const wrangler = (args) => execFileSync("npx", ["wrangler", ...args], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 ** 2 });

/** Ordem: lê o índice → envia os novos → grava o índice → apaga do R2 a versão trocada. `rodar` recebe os argumentos do wrangler. */
export function publicar({ pasta, ambiente = "local", rodar = wrangler }) {
  if (!Object.hasOwn(AMBIENTES, ambiente)) throw new Error("--ambiente deve ser local, staging ou producao");
  const { db, bucket, alvo } = AMBIENTES[ambiente];
  const sql = (q) => rodar(["d1", "execute", db, ...alvo, "--yes", "--json", "--command", q]);
  const clipes = lerPasta(pasta);
  const out = sql("SELECT exercicio, tema, formato, r2_key FROM catalogo_midia");
  const id = (c) => `${c.exercicio}/${c.tema}.${c.formato}`;
  const atual = new Map(JSON.parse(out.slice(out.indexOf("[")))[0].results.map((r) => [id(r), r.r2_key]));
  const novos = clipes.filter((c) => atual.get(id(c)) !== c.chave);
  const indice = []; // montado antes do envio: valor inválido para tudo sem mandar nada
  for (let i = 0; i < novos.length; i += LOTE) indice.push(sqlDoIndice(novos.slice(i, i + LOTE)));
  if (novos.length) {
    const dir = mkdtempSync(join(tmpdir(), "ciclo-clipes-")), lista = join(dir, "lista.json");
    try {
      writeFileSync(lista, JSON.stringify(novos.map((c) => ({ key: c.chave, file: c.arquivo }))));
      rodar(["r2", "bulk", "put", bucket, ...alvo, "--force", "--filename", lista]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    indice.forEach(sql);
    for (const velha of novos.map((c) => atual.get(id(c))).filter(Boolean)) rodar(["r2", "object", "delete", `${bucket}/${velha}`, ...alvo]);
  }
  return { enviados: novos.length, iguais: clipes.length - novos.length };
}

/** Opções da linha de comando: sem `--ambiente`, é sempre local. */
export const lerArgs = (args) => parseArgs({ args, options: { pasta: { type: "string" }, ambiente: { type: "string", default: "local" } } }).values;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const { pasta, ambiente } = lerArgs(process.argv.slice(2));
    if (!pasta) throw new Error("Uso: npm run animacoes:publicar -- --pasta <pasta> [--ambiente local|staging|producao]");
    const r = publicar({ pasta: resolve(pasta), ambiente });
    console.log(`✔ ${ambiente}: ${r.enviados} arquivo(s) enviado(s), ${r.iguais} já estava(m) igual(is).`);
  } catch (e) {
    console.error(`✖ ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
