// #169 Espelho sanitizado da conta do dono (passo a passo: docs/11 "Ensaio com espelho").
//   node scripts/espelho.mjs <export.json> [--saida <pasta>]
// Lê o export baixado em Conta > Dados e grava <pasta>/espelho.json (padrão: .espelho/, fora do git, formato ciclo-espelho-2)
// só com estrutura e números do treino, diário, medidas e comida (#215). A regra é a allowlist do core (sanitizarEspelho), a
// mesma que o navegador e o staging rodam de novo no import.
// NUNCA imprime conteúdo: só contagens. Erros são frases fixas (sem eco do arquivo).
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ESPELHO_MAX_BYTES_LOTE, lotesDoEspelho, sanitizarEspelho } from "../packages/core/src/espelho.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const falha = (msg) => { console.error(`espelho: ${msg}`); process.exit(1); };

const args = process.argv.slice(2);
const i = args.indexOf("--saida");
const saida = i >= 0 ? resolve(args[i + 1] ?? falha("--saida precisa de uma pasta")) : join(ROOT, ".espelho");
// #186: o valor de --saida não é o arquivo; sem --saida (i = -1) nada é excluído da busca
const entrada = args.find((a, j) => !a.startsWith("--") && (i < 0 || j !== i + 1));
if (!entrada) falha("uso: node scripts/espelho.mjs <export.json> [--saida <pasta>]");

let texto;
try { texto = readFileSync(resolve(entrada), "utf8"); } catch { falha("não consegui ler o arquivo do export"); }
let dado;
try { dado = JSON.parse(texto); } catch { falha("o arquivo não é JSON"); }
let versaoApp;
try { versaoApp = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version; } catch { versaoApp = undefined; }
const r = sanitizarEspelho(dado, { versaoApp });
if (!r.ok) falha(r.erro);

// dentro do repositório, só .espelho/ (que o .gitignore cobre): nunca uma pasta que possa ir para o git
const rel = relative(ROOT, saida);
const dentroDoRepo = rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
if (dentroDoRepo && rel !== ".espelho" && !rel.startsWith(`.espelho${sep}`)) falha("--saida dentro do repositório só pode ser .espelho/ (fora do git)");
mkdirSync(saida, { recursive: true, mode: 0o700 });
chmodSync(saida, 0o700); // mesmo se a pasta já existia com outra permissão
const arq = join(saida, "espelho.json");
writeFileSync(arq, JSON.stringify(r.espelho), { mode: 0o600 });
chmodSync(arq, 0o600);

const { linhas, descartados } = r.relatorio;
console.log("espelho gravado (ciclo-espelho-2: só estrutura e números; nenhum nome, idade, e-mail, texto livre, exame, mídia ou coordenada)");
for (const [t, n] of Object.entries(linhas)) console.log(`  ${t.padEnd(20)} ${n}`);
console.log(`descartados: ${descartados.linhas} linha(s) inválidas, ${descartados.campos} campo(s) fora da allowlist, ${descartados.tabelas} tabela(s) que nunca vão`);
if (descartados.desconhecidos) console.log(`aviso: ${descartados.desconhecidos} campo(s) ou tabela(s) desconhecidos foram descartados (o espelho só leva o que conhece)`);
const lotes = lotesDoEspelho(r.espelho, ESPELHO_MAX_BYTES_LOTE).length;
if (lotes > 1) console.log(`tamanho: passa de 2 MB, a tela do staging envia em ${lotes} lotes (sozinha, um depois do outro)`);
console.log(`arquivo: ${arq === join(ROOT, ".espelho", "espelho.json") ? ".espelho/espelho.json" : "na pasta pedida"} · apague o export original do Mac depois`);
console.log("próximo passo: no staging (login com passkey), Conta > Dados > \"Carregar espelho\" e escolha .espelho/espelho.json; o Face ID vale 5 min (depois, npm run espelho:limpar)");
