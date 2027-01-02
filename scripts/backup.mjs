// #780 `npm run backup -- <comando>`: cópia cifrada do D1 e do R2, e a volta dela. Runbook: docs/runbook-backup.md
//   criar      --destino <pasta fora do projeto>                       copia o banco e os arquivos
//   conferir   --backup <pasta>                                        abre e confere tudo, sem restaurar
//   ensaiar    --backup <pasta> --diario-de <ambiente>                 restaura numa pasta temporária, abre o app e apaga
//   restaurar  --backup <pasta> --diario-de <ambiente> --para <pasta vazia>   (no remoto: --ambiente, --banco e --bucket, os dois novos)
//   vencidos   --destino <pasta>                             lista as cópias com mais de 7 dias e, com a palavra digitada, apaga
//   diario     --destino <pasta>                                       guarda só o diário das eliminações (use com --diario <pasta>)
// Sem --ambiente é sempre local (--estado troca a pasta do banco local). Staging e produção pedem o nome do banco digitado.
// A senha vem de CICLO_BACKUP_SENHA ou da pergunta no terminal; nunca por argumento.
import { existsSync, readdirSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { AMBIENTES, ESTADO_PADRAO, abrirAmbiente, alvoLocal, alvoRemoto, comandoDeAbrir, confirmarBanco, descartar, encerrar, migracoesDoCodigo, nomesNovos, pastaTemporaria, soltar, vigiar } from "./backup/ambiente.mjs";
import { SENHA_MINIMA, pastaSegura } from "./backup/cofre.mjs";
import { GUARDA_DIAS, GUARDA_MS, abrirDiario, conferirBackup, criarBackup, guardarDiario, lerDiario, restaurar } from "./backup/copia.mjs";

const COMANDOS = {
  criar: ["destino", "ambiente", "estado"], conferir: ["backup"], diario: ["destino", "ambiente", "estado"], vencidos: ["destino"],
  ensaiar: ["backup", "diario", "diario-de", "estado"], restaurar: ["backup", "diario", "diario-de", "estado", "para", "ambiente", "banco", "bucket", "aceitar-sem-pedido"],
};
const USO = "Uso: npm run backup -- criar | conferir | ensaiar | restaurar | diario | vencidos (opções no topo de scripts/backup.mjs e em docs/runbook-backup.md)";
/** Trava da #780: a cópia de dado real só vale depois da decisão do dono e dos textos legais atualizados. Muda por PR, aqui, e por mais nada:
 *  não há opção nem variável que contorne (só os testes passam por cima, com o ambiente falso). O staging entra inteiro: ele recebe o espelho
 *  da conta de treino do dono, e o carregado à mão (`dev-espelho.ts`) não deixa marca no banco para conferir. */
const DADO_REAL_LIBERADO = false;
const TRAVA = "O backup de produção e de staging está proibido até a decisão do dono e os textos legais atualizados (o staging pode ter o espelho da conta dele). Nada foi feito. Veja \"Situação\" em docs/runbook-backup.md.";

export function lerArgs(args) {
  if (args.some((a) => /^--?(senha|password)/i.test(a))) throw new Error("A senha não vai no comando (ficaria no histórico do terminal). Use a pergunta ou a variável CICLO_BACKUP_SENHA.");
  const [comando, ...resto] = args;
  if (!Object.hasOwn(COMANDOS, comando ?? "")) throw new Error(USO);
  const o = parseArgs({ args: resto, options: Object.fromEntries(COMANDOS[comando].map((n) => [n, { type: "string" }])) }).values;
  for (const n of ["ambiente", "diario-de"]) if (o[n] !== undefined && !Object.hasOwn(AMBIENTES, o[n])) throw new Error(`--${n} deve ser local, staging ou producao`);
  for (const n of ["destino", "backup"]) if (COMANDOS[comando].includes(n) && !o[n]) throw new Error(`Falta --${n} <pasta>`);
  if (o["aceitar-sem-pedido"] !== undefined && !/^[1-9]\d*$/.test(o["aceitar-sem-pedido"])) throw new Error("--aceitar-sem-pedido leva o número que a mensagem mostrou");
  if (comando === "ensaiar" || comando === "restaurar") {
    if (!o.diario === !o["diario-de"]) throw new Error("Diga de onde vem o diário das eliminações: --diario-de <local|staging|producao> (o normal) ou --diario <pasta>");
  }
  if (comando === "restaurar") {
    const remoto = (o.ambiente ?? "local") !== "local";
    if (remoto === !!o.para) throw new Error("No local, diga a pasta vazia de destino com --para <pasta>. Em staging e produção, use --ambiente, --banco e --bucket (novos), sem --para.");
    if (remoto) nomesNovos(o.ambiente, o);
  }
  return { comando, ...o };
}

const noTerminal = () => { if (!process.stdin.isTTY) throw new Error("Preciso de um terminal para perguntar. Nada foi feito."); };
async function perguntar(texto) {
  noTerminal();
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  rl.on("SIGINT", () => { rl.close(); process.emit("SIGINT"); });
  try { return await rl.question(texto); } finally { rl.close(); }
}
async function perguntarSenha(texto) {
  noTerminal();
  const mudo = new Writable({ write: (_b, _e, ok) => ok() }), rl = createInterface({ input: process.stdin, output: mudo, terminal: true });
  process.stderr.write(texto);
  rl.on("SIGINT", () => { rl.close(); process.emit("SIGINT"); });
  try { return await rl.question(""); } finally { rl.close(); process.stderr.write("\n"); }
}
async function lerSenha({ nova }) {
  const doAmbiente = process.env.CICLO_BACKUP_SENHA;
  delete process.env.CICLO_BACKUP_SENHA; // os processos do wrangler herdam o ambiente
  if (doAmbiente) return doAmbiente;
  const senha = await perguntarSenha("Senha do backup: ");
  if (nova && await perguntarSenha("Repita a senha: ") !== senha) throw new Error("As senhas não são iguais. Nada foi feito.");
  return senha;
}

// ---- guarda ----
const dataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const prazo = (criadoEm, agora) => (agora - criadoEm > GUARDA_MS ? `Venceu em ${dataHora.format(criadoEm + GUARDA_MS)}: apague já (vencidos --destino <pasta>)` : `Apagar até ${dataHora.format(criadoEm + GUARDA_MS)} (horário de Brasília)`);
const NOSSOS = /^(cabecalho\.json|(manifesto|banco|r2-\d+)\.cifrado)$/;
/** As cópias (também as pela metade) com mais de 7 dias contados em horas. `alheios` = o que há dentro e não é do backup: essa pasta não se apaga. */
function vencidasEm(destino, agora) {
  if (!existsSync(destino)) return [];
  return readdirSync(destino, { withFileTypes: true }).flatMap((d) => {
    const m = /^ciclo-(?:backup|diario)-(?:local|staging|producao)-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})(?:\.parcial)?$/.exec(d.name), em = m && Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`);
    if (!d.isDirectory() || !em || agora - em <= GUARDA_MS) return [];
    const pasta = join(destino, d.name);
    return [{ pasta, em, alheios: readdirSync(pasta).filter((n) => !NOSSOS.test(n)) }];
  });
}
async function apagarVencidas(destino, agora, pedir, log) {
  const todas = vencidasEm(destino, agora), apagaveis = todas.filter((v) => !v.alheios.length);
  if (!todas.length) { log(`✔ nenhuma cópia com mais de ${GUARDA_DIAS} dias em ${destino}`); return []; }
  for (const v of todas) log(`  ${v.pasta}: venceu em ${dataHora.format(v.em + GUARDA_MS)}${v.alheios.length ? `. NÃO vou apagar, tem arquivo que não é do backup (${v.alheios.join(", ")}): resolva você` : ""}`);
  if (!apagaveis.length) return [];
  if (await pedir(`Apagar ${apagaveis.length} cópia(s) vencida(s), sem volta? Digite apagar: `) !== "apagar") throw new Error("Não confere: nada foi apagado.");
  for (const v of apagaveis) descartar(v.pasta);
  log(`✔ ${apagaveis.length} cópia(s) apagada(s)`);
  return apagaveis.map((v) => v.pasta);
}

/** O que volta sem que o script tenha como saber, e o compromisso de avisar todas as contas antes de liberar o acesso. */
async function avisarContas({ manifesto: m, banco }, semPedido, { remoto, pedir, log }) {
  const n = (t) => m.contagens[t] ?? 0, contas = banco.tabelas.find((t) => t.nome === "user")?.linhas.length ?? 0;
  log(`⚠ Antes de seguir: este backup é de ${dataHora.format(m.criadoEm)}. Desfaz o que as pessoas fizeram depois, e o diário não mostra:`);
  log(`  - passkey removida ou código de recuperação trocado volta a abrir a conta (${n("passkeys")} passkeys, ${n("recovery_codes")} códigos)`);
  log(`  - conta Google e chave de IA desligadas voltam ligadas (${n("user_google")} e ${n("chave_ia")})`);
  log("  - consentimento obrigatório retirado depois do backup volta como aceito; os opcionais voltam todos como NÃO aceitos, e o app pergunta de novo");
  log("  - conta bloqueada a pedido ou posta em revisão (idade) depois do backup volta LIBERADA; a que foi liberada depois volta travada");
  log("    Antes do deploy, anote em Pessoas, no app antigo, quem está bloqueado ou em revisão (docs/runbook-backup.md)");
  log("  - item apagado um a um (foto, treino, refeição, medida, conversa) volta; o que foi registrado depois se perdeu");
  log("  Sessões, conectores, avisos e convites abertos não voltam: cada pessoa entra de novo.");
  if (semPedido) log(`  - ${semPedido} ${semPedido === 1 ? "eliminação pedida" : "eliminações pedidas"} e feita(s) depois do backup: esse dado também volta, e o app não sabe de quem é`);
  if (!remoto) return;
  const frase = `avisar ${contas} contas`;
  if (await pedir(`Todas as contas restauradas precisam ser avisadas disso ANTES do deploy. Para assumir isso, digite "${frase}": `) !== frase) throw new Error("A frase não confere: nada foi feito.");
}

export async function main(args, deps = {}) {
  const { log = console.log, abrir = abrirAmbiente, agora = Date.now() } = deps, pedir = deps.perguntar ?? perguntar, senhaDe = deps.lerSenha ?? lerSenha;
  const o = lerArgs(args), ambiente = o.ambiente ?? "local", estado = o.estado ? resolve(o.estado) : ESTADO_PADRAO;
  const usar = async (amb, fazer) => { const a = await abrir({ ambiente: amb, estado }); try { return await fazer(a.env); } finally { await a.fechar(); } };

  const travar = (...ambientes) => { if (ambientes.some((a) => a === "producao" || a === "staging") && !(deps.dadoRealLiberado ?? DADO_REAL_LIBERADO)) throw new Error(TRAVA); };
  travar(ambiente, o["diario-de"]);
  if (o.comando === "vencidos") return apagarVencidas(resolve(o.destino), agora, pedir, log);

  if (o.comando === "criar" || o.comando === "diario") {
    const destino = pastaSegura(o.destino), backup = o.comando === "criar", vencidas = vencidasEm(destino, agora);
    if (vencidas.length) throw new Error(`Há ${vencidas.length} cópia(s) vencida(s) em ${destino}. Apague antes de fazer outra: npm run backup -- vencidos --destino "${destino}"`);
    await confirmarBanco(ambiente, backup ? "Copiar o banco e os arquivos (só leitura)" : "Ler o diário das eliminações (só leitura)", pedir);
    const senha = await senhaDe({ nova: true });
    if (senha.length < SENHA_MINIMA) throw new Error(`A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.`);
    let parcial;
    const r = await usar(ambiente, (env) => (backup ? criarBackup : guardarDiario)({ env, ambiente, destino, senha, agora, aoAbrir: (p) => { parcial = vigiar(p); } })).finally(() => soltar(parcial));
    if (backup) {
      const linhas = Object.values(r.contagens).reduce((a, b) => a + b, 0);
      log(`✔ ${ambiente}: ${Object.keys(r.contagens).length} tabelas (${linhas} linhas) e ${r.objetos} arquivos (${(r.bytes / 1024 ** 2).toFixed(1)} MB)`);
      if (r.sumiram) log(`  ${r.sumiram} arquivo(s) foram apagados do app durante a cópia e ficaram de fora`);
      log(`  R2: ${r.operacoes.listar} operação(ões) classe A e ${r.operacoes.ler} classe B`);
    } else log(`✔ ${ambiente}: diário com ${r.entradas} entrada(s)`);
    log(`  ${r.pasta}`);
    log(`  ${prazo(agora, agora)}. Sem a senha, ninguém abre: nem você.`);
    if (/\/(Desktop|Documents)(\/|$)/.test(destino)) log("⚠ Mesa e Documentos podem estar no iCloud Drive (Ajustes › iCloud › Drive). Se estiverem, use outra pasta.");
    return r;
  }

  const senha = await senhaDe({ nova: false }), backup = await conferirBackup({ pasta: resolve(o.backup), senha, migracoes: migracoesDoCodigo() }), m = backup.manifesto;
  log(`✔ backup inteiro: ${m.ambiente}, ${new Date(m.criadoEm).toISOString().slice(0, 16)}Z, ${Object.keys(m.contagens).length} tabelas, ${m.objetos.length} arquivos, migrations até ${[...m.migracoes].sort().at(-1)}${backup.pendentes.length ? ` (faltam ${backup.pendentes.length} do código atual)` : ""}`);
  log(`  ${prazo(m.criadoEm, agora)}`);
  if (o.comando === "conferir") return m;
  travar(m.ambiente);

  const ensaio = o.comando === "ensaiar", origem = o["diario-de"], para = ensaio ? pastaTemporaria() : o.para && pastaSegura(o.para), semPedido = Number(o["aceitar-sem-pedido"] ?? 0);
  try {
    if (origem) await confirmarBanco(origem, "Ler o diário das eliminações (só leitura)", pedir);
    const diario = origem ? await usar(origem, (env) => lerDiario({ env, ambiente: origem, agora: Date.now() })) : abrirDiario(resolve(o.diario), senha);
    log(`  diário das eliminações lido em ${new Date(diario.em).toISOString().slice(0, 16)}Z (${diario.chaves.length} entrada(s))${origem ? "" : ": o que foi apagado depois disso NÃO está coberto"}`);
    if (!ensaio) await avisarContas(backup, semPedido, { remoto: !para, pedir, log });
    if (!ensaio) await confirmarBanco(ambiente, "RESTAURAR (só num banco e num bucket vazios)", pedir, o.banco);
    const alvo = para ? alvoLocal(para, { log, manter: !ensaio }) : await (deps.alvoRemoto ?? alvoRemoto)(ambiente, { banco: o.banco, bucket: o.bucket }, { log });
    const r = await restaurar({ backup, diario, alvo, ensaio, aceitarSemPedido: semPedido });
    log(`✔ ${ensaio ? "ensaio completo" : "restaurado"}: contagem das ${Object.keys(r.contagens).length} tabelas e hash dos ${r.objetos} arquivos iguais aos do backup`);
    if (r.migracoes) log(`  ${r.migracoes} migration(s) aplicada(s) depois da carga`);
    log(`  ${r.eliminacoes} ${r.eliminacoes === 1 ? "eliminação feita depois do backup, reaplicada" : "eliminações feitas depois do backup, reaplicadas"}`);
    if (r.vencidas) log(`  ${r.vencidas} delas tinha(m) falhado e vencido no app: o dado saiu agora, avise a pessoa (docs/runbook-backup.md)`);
    if (r.posteriores) log(`⚠ ${r.posteriores} delas tem registro feito depois do pedido, que ficou: o pedido aparece como "falhou". Confira com a pessoa`);
    if (r.semPedido) log(`⚠ ${r.semPedido} eliminação(ões) sem o pedido neste backup: numa restauração de verdade, esse dado voltaria (docs/18, 6.2)`);
    if (ensaio) { descartar(para); log("  A pasta temporária foi apagada."); } else log(para ? `  Dado aberto em ${para}: apague quando terminar. Para abrir: ${comandoDeAbrir(para)}` : "  O acesso só volta com o deploy (docs/runbook-backup.md).");
    return r;
  } finally { if (ensaio) descartar(para); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // toda saída passa por aqui, também a de quem desiste numa pergunta: encerra o que abrimos, apaga as temporárias e confere
  process.once("exit", () => { for (const s of encerrar()) console.error(`✖ ${s}`); });
  for (const [sinal, codigo] of [["SIGHUP", 129], ["SIGINT", 130], ["SIGTERM", 143]]) process.on(sinal, () => {
    try { console.error("\n✖ Interrompido. Limpando…"); } catch { /* o terminal fechou */ }
    process.exit(codigo);
  });
  for (const s of [process.stdout, process.stderr]) s.on("error", () => {}); // terminal fechado: a limpeza segue
  process.env.TMPDIR = pastaTemporaria(); // tudo o que nós, o wrangler e o miniflare criarmos de temporário fica numa pasta só
  try { await main(process.argv.slice(2)); process.exit(0); } catch (e) {
    // o Ctrl+C vai ao grupo inteiro: o workerd pode cair, e o erro dele chegar aqui, antes de o Node entregar o nosso sinal.
    // Esta folga deixa o sinal chegar e sair como interrupção (acima); sem sinal, é erro de verdade.
    await new Promise((r) => setTimeout(r, 500));
    console.error(`✖ ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
