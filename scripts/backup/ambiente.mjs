// #780 Onde o backup lê e escreve: os bindings do wrangler que o projeto já usa (`getPlatformProxy`), com uma config temporária que só
// tem o D1 e o R2 do ambiente pedido. Local é o padrão. Staging e produção usam bindings remotos e só abrem depois de `confirmarBanco`.
// A config temporária fica fora do projeto: assim o wrangler não carrega o .dev.vars.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parDeProducao, readWrangler } from "../predeploy.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)), DIST = join(ROOT, "apps/web/dist");
const WRANGLER = join(ROOT, "node_modules/wrangler/bin/wrangler.js");
export const ESTADO_PADRAO = join(ROOT, "apps/worker/.wrangler/state"); // o do `npm run dev`
/** Lidos do wrangler.jsonc, sempre: depois de uma restauração o PR do deploy troca os nomes lá, e `producao` tem de ser o banco que está no ar. */
const nomesDe = (c) => ({ banco: c.d1_databases.find((d) => d.binding === "DB").database_name, bucket: c.r2_buckets.find((b) => b.binding === "MEDIA").bucket_name });
const CONFIG = readWrangler(), PRODUCAO = nomesDe(CONFIG);
export const AMBIENTES = { local: PRODUCAO, staging: nomesDe(CONFIG.env.staging), producao: PRODUCAO };
/** O par de destino de uma restauração: datado, com a mesma data nos dois, do ambiente certo e diferente do que está no ar (o predeploy só aceita assim). */
export function nomesNovos(ambiente, { banco, bucket }, atual = AMBIENTES[ambiente].banco) {
  const fim = ambiente === "staging" ? "-staging" : "", sem = (n) => (n?.endsWith(fim) ? n.slice(0, n.length - fim.length) : "");
  if (!/-r\d{8}$/.test(sem(banco)) || !parDeProducao(sem(banco), sem(bucket)) || banco === atual) throw new Error(`Diga o banco e o bucket novos de destino, com a mesma data: --banco ciclo-db-rAAAAMMDD${fim} --bucket ciclo-media-rAAAAMMDD${fim}`);
  return { banco, bucket };
}
const MIGRATIONS = join(ROOT, "apps/worker/migrations");
export const migracoesDoCodigo = () => readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();

/** Pastas com dado aberto (ou pela metade): saem mesmo se a pessoa interromper. */
const temporarias = new Set();
export const vigiar = (dir) => { temporarias.add(dir); return dir; };
export const soltar = (dir) => temporarias.delete(dir);
export const descartar = (dir) => { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); soltar(dir); };
export const pastaTemporaria = () => vigiar(mkdtempSync(join(tmpdir(), "ciclo-backup-")));

/** Grupos dos wranglers que ESTE script abriu. Cada um tem o seu: o Ctrl+C e o fechar do terminal chegam só ao script, que encerra na ordem. */
const grupos = new Set();
/** Os processos nossos ainda vivos: os desses grupos e os filhos diretos ou indiretos do script (o workerd do getPlatformProxy). */
function nossosVivos() {
  const r = spawnSync("ps", ["-axo", "pid=,ppid=,pgid=,stat="], { encoding: "utf8", maxBuffer: 16 * 1024 ** 2 });
  if (r.status !== 0) throw new Error("não consegui listar os processos");
  const todos = r.stdout.trim().split("\n").map((l) => l.trim().split(/\s+/)).map(([pid, pai, grupo, st]) => ({ pid: +pid, pai: +pai, grupo: +grupo, morto: st.startsWith("Z") })).filter((p) => p.pid !== r.pid);
  const nossos = new Set([process.pid]);
  for (let antes = -1; antes !== nossos.size;) { antes = nossos.size; for (const p of todos) if (nossos.has(p.pai) || grupos.has(p.grupo)) nossos.add(p.pid); }
  return todos.filter((p) => p.pid !== process.pid && nossos.has(p.pid) && !p.morto).map((p) => p.pid);
}
const dormir = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Encerra o que abrimos, espera morrer, apaga as pastas e confere. Tudo síncrono: o miniflare também ouve os sinais e sairia no meio.
 *  Devolve o que não deu para limpar. */
export function encerrar() {
  const sobrou = [];
  try {
    let vivos = nossosVivos();
    for (const [sinal, ate] of [["SIGTERM", 2000], ["SIGKILL", 5000]]) {
      for (const pid of vivos) try { process.kill(pid, sinal); } catch { /* já saiu */ }
      for (const fim = Date.now() + ate; vivos.length && Date.now() < fim; vivos = nossosVivos()) dormir(25);
    }
    if (vivos.length) sobrou.push(`processo(s) ${vivos.join(", ")} ainda aberto(s)`);
  } catch (e) { sobrou.push(`${e.message}: confira se ficou algum wrangler ou workerd aberto`); }
  for (const d of temporarias) {
    try { rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch { /* conferido abaixo */ }
    if (existsSync(d)) sobrou.push(`a pasta ${d} tem dado aberto: apague você`); else temporarias.delete(d);
  }
  return sobrou;
}

/** Só o D1 e o R2 do ambiente. `id` = o database_id da conta (remoto); no local vale o do wrangler.jsonc, o mesmo do `npm run dev`. */
export function configDe(ambiente, id, { banco, bucket } = AMBIENTES[ambiente]) {
  const base = readWrangler(), remoto = ambiente === "local" ? {} : { remote: true };
  return {
    name: "ciclo-backup", compatibility_date: base.compatibility_date,
    d1_databases: [{ binding: "DB", database_name: banco, database_id: id ?? base.d1_databases[0].database_id, migrations_dir: MIGRATIONS, ...remoto }],
    r2_buckets: [{ binding: "MEDIA", bucket_name: bucket, ...remoto }],
  };
}
function gravarConfig(cfg) {
  const dir = pastaTemporaria(), arquivo = join(dir, "wrangler.json");
  writeFileSync(arquivo, JSON.stringify(cfg), { mode: 0o600 });
  return { dir, arquivo };
}
/** Abre um wrangler em grupo próprio. O que ele guarda de temporário vai para `dir`, que é apagada com o resto. */
function abrirWrangler(args, { cwd, dir }) {
  const filho = spawn(process.execPath, [WRANGLER, ...args], { cwd, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, TMPDIR: dir, WRANGLER_SEND_METRICS: "false" } });
  if (filho.pid) grupos.add(filho.pid);
  const texto = { saida: "", erro: "" };
  filho.stdout.on("data", (d) => { texto.saida += d; }); filho.stderr.on("data", (d) => { texto.erro += d; });
  const saiu = new Promise((ok, falha) => { filho.on("error", falha); filho.on("close", (codigo) => { ok(codigo); }); });
  return { filho, texto, saiu };
}
async function chamarWrangler(args) {
  const dir = pastaTemporaria();
  try {
    const { filho, texto, saiu } = abrirWrangler(args, { cwd: ROOT, dir }), codigo = await saiu;
    grupos.delete(filho.pid);
    if (codigo !== 0) throw Object.assign(new Error(`wrangler saiu com ${codigo}`), { stderr: texto.erro });
    return texto.saida;
  } finally { descartar(dir); }
}
const proxyDoWrangler = async (o) => (await import("wrangler")).getPlatformProxy(o);

async function idDoBanco(banco, rodar) {
  let id;
  try { const s = await rodar(["d1", "info", banco, "--json"]); id = JSON.parse(s.slice(s.indexOf("{"))).uuid; } catch { /* sem login ou sem o banco: a mensagem abaixo */ }
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id ?? "")) throw new Error(`Não achei o banco ${banco} na conta da Cloudflare. Confira com: npx wrangler whoami e npx wrangler d1 list`);
  return id;
}

/** Abre os bindings. Remoto: quem chama já passou por `confirmarBanco`. `novo` = pasta local que ainda não existe (restauração). */
export async function abrirAmbiente({ ambiente = "local", estado = ESTADO_PADRAO, novo = false, id, nomes = AMBIENTES[ambiente], rodar = chamarWrangler, proxy = proxyDoWrangler }) {
  const local = ambiente === "local";
  if (local && !novo && !existsSync(join(estado, "v3/d1"))) throw new Error(`Não há banco local em ${estado}.`);
  const { dir, arquivo } = gravarConfig(configDe(ambiente, local ? undefined : id ?? await idDoBanco(nomes.banco, rodar), nomes));
  try {
    const p = await proxy({ configPath: arquivo, envFiles: [], remoteBindings: !local, persist: local ? { path: join(estado, "v3") } : false });
    let aberto = true;
    return { env: p.env, fechar: async () => { if (aberto) { aberto = false; await p.dispose(); descartar(dir); } } };
  } catch (e) { descartar(dir); throw e; }
}

/** Destino da restauração: abre e fecha entre os passos, porque só um processo por vez usa o banco local. */
function alvoDe({ ambiente, abrir, migrar, abrirApp, limpar }) {
  let a = null;
  return { ambiente, abrir: async () => (a = await abrir()).env, fechar: async () => { await a?.fechar(); a = null; }, migrar, abrirApp, limpar };
}
async function migrar(ambiente, opcoes, id, nomes = AMBIENTES[ambiente]) {
  const { dir, arquivo } = gravarConfig(configDe(ambiente, id, nomes));
  try { await chamarWrangler(["d1", "migrations", "apply", nomes.banco, ...opcoes, "--config", arquivo]); }
  catch (e) { throw new Error(`As migrations que faltavam falharam: ${String(e.stderr || e.message).trim().split("\n").slice(-3).join(" ")}`, { cause: e }); }
  finally { descartar(dir); }
}
/** Pasta local nova (ou vazia). Se algo falhar, ela volta a ficar como estava. `manter: false` (ensaio): quem chamou a descarta. */
export function alvoLocal(estado, { log = () => {}, manter = true } = {}) {
  const existia = existsSync(estado);
  if (existia && readdirSync(estado).length) throw new Error(`A pasta ${estado} não está vazia. Nada foi mudado.`);
  mkdirSync(estado, { recursive: true, mode: 0o700 });
  chmodSync(estado, 0o700);
  vigiar(estado);
  return alvoDe({
    ambiente: "local",
    abrir: () => abrirAmbiente({ ambiente: "local", estado, novo: true }),
    migrar: () => migrar("local", ["--local", "--persist-to", estado]),
    abrirApp: async () => { await abrirApp(estado, { log }); if (manter) soltar(estado); },
    limpar: async () => { descartar(estado); if (existia) mkdirSync(estado, { mode: 0o700 }); },
  });
}
/** `nomes` = { banco, bucket } novos na conta (os antigos ficam: o diário está lá). O Worker só passa a usá-los no deploy seguinte: é esse deploy que libera o acesso. */
export async function alvoRemoto(ambiente, nomes, { log = () => {}, rodar = chamarWrangler } = {}) {
  const id = await idDoBanco(nomes.banco, rodar);
  return alvoDe({
    ambiente,
    abrir: () => abrirAmbiente({ ambiente, id, nomes }),
    migrar: () => migrar(ambiente, ["--remote"], id, nomes),
    abrirApp: async () => log("  O app não foi aberto: no remoto isso é o deploy, e é seu. Siga o runbook (docs/runbook-backup.md)."),
  });
}

/** Staging e produção: o nome do banco digitado, igualzinho. Não há opção que pule isto. */
export async function confirmarBanco(ambiente, acao, perguntar, banco = AMBIENTES[ambiente].banco) {
  if (ambiente === "local") return;
  if (await perguntar(`${acao} em ${ambiente.toUpperCase()}. Digite o nome do banco (${banco}) para continuar: `) !== banco) throw new Error("O nome do banco não confere: nada foi feito.");
}

const portaLivre = () => new Promise((ok, erro) => { const s = createServer(); s.on("error", erro); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
/** Sobe o Worker de verdade sobre o banco restaurado, só em 127.0.0.1, confere /api/health (e a tela, se houver build) e derruba. */
async function abrirApp(estado, { log }) {
  const temTela = existsSync(join(DIST, "index.html")), base = readWrangler(), porta = await portaLivre(), inspetor = await portaLivre();
  const { dir, arquivo } = gravarConfig({ ...configDe("local"), main: join(ROOT, "apps/worker/src/index.ts"), ...(temTela ? { assets: { ...base.assets, directory: DIST } } : {}) });
  const url = `http://127.0.0.1:${porta}`;
  const { filho, texto, saiu } = abrirWrangler(["dev", "--config", arquivo, "--ip", "127.0.0.1", "--port", String(porta), "--inspector-port", String(inspetor), "--persist-to", estado, "--var", "APP_VERSION:restaurado"], { cwd: dir, dir });
  const noGrupo = (sinal) => { try { process.kill(-filho.pid, sinal); return true; } catch { return false; } }; // false = não há mais ninguém nele
  const caiu = () => filho.exitCode !== null || filho.signalCode !== null; // morto por sinal não tem código; os filhos dele podem seguir respondendo
  const pedir = (p) => fetch(url + p, { signal: AbortSignal.timeout(5000) });
  try {
    let saude = null;
    for (const fim = Date.now() + 90_000; !saude && Date.now() < fim && !caiu();) {
      try { const r = await pedir("/api/health"); if (r.ok) saude = await r.json(); } catch { /* ainda subindo */ }
      if (!saude) await new Promise((r) => setTimeout(r, 300));
    }
    if (caiu() || saude?.ok !== true || saude.version !== "restaurado") throw new Error(`O app não respondeu em /api/health.\n${(texto.saida + texto.erro).split("\n").slice(-8).join("\n")}`);
    log("  /api/health respondeu");
    if (!temTela) { log("  a tela não foi aberta: falta o build (npm run build)"); return; }
    const r = await pedir("/"), html = await r.text();
    if (!r.ok || !/<script/i.test(html)) throw new Error("O app não abriu a tela inicial.");
    log("  a tela inicial abriu");
  } finally {
    noGrupo("SIGTERM");
    for (const fim = Date.now() + 10_000; noGrupo(0) && Date.now() < fim;) await new Promise((r) => setTimeout(r, 50));
    if (noGrupo("SIGKILL")) await saiu;
    grupos.delete(filho.pid);
    descartar(dir);
  }
}
/** como abrir a pasta restaurada. */
export const comandoDeAbrir = (estado) => `npx wrangler dev --config apps/worker/wrangler.jsonc --persist-to "${estado}"`;
