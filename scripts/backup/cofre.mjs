// #780 A pasta cifrada do backup. Cada arquivo é AES-256-GCM com nonce próprio; a chave sai da senha por scrypt, com um sal por backup.
// O nome do arquivo e o id do backup entram na autenticação: um arquivo não serve no lugar de outro, nem o de outro backup.
//   cabecalho.json      em claro: formato, id, sal e um trecho fixo cifrado, que separa "senha errada" de "arquivo corrompido"
//   manifesto.cifrado   gravado por último: sem ele o backup está incompleto
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const FORMATO = 1;
export const SENHA_MINIMA = 12;
const SCRYPT = { N: 2 ** 17, r: 8, p: 1 }, MEMORIA = 256 * 1024 ** 2;
const CABECALHO = "cabecalho.json", MANIFESTO = "manifesto.cifrado", FRASE = "ciclo-backup";
export const sha256 = (b) => createHash("sha256").update(b).digest("hex");

const derivar = (senha, sal) => scryptSync(senha.normalize("NFKC"), sal, 32, { ...SCRYPT, maxmem: MEMORIA });
const contexto = (id, nome) => Buffer.from(`${FRASE}|${FORMATO}|${id}|${nome}`);
function cifrar(chave, id, nome, claro) {
  const nonce = randomBytes(12), c = createCipheriv("aes-256-gcm", chave, nonce).setAAD(contexto(id, nome));
  const corpo = Buffer.concat([c.update(claro), c.final()]);
  return Buffer.concat([nonce, c.getAuthTag(), corpo]);
}
function decifrar(chave, id, nome, b) {
  if (b.length < 28) throw new Error("curto");
  const d = createDecipheriv("aes-256-gcm", chave, b.subarray(0, 12), { authTagLength: 16 }).setAAD(contexto(id, nome)).setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

/** O destino, já sem links simbólicos. Recusa qualquer pasta dentro de um repositório git (este, outro worktree ou outro projeto). */
export function foraDoRepositorio(caminho) {
  let existe = resolve(caminho), falta = [];
  while (!existsSync(existe)) { falta.unshift(basename(existe)); existe = dirname(existe); }
  const real = join(realpathSync.native(existe), ...falta);
  for (let p = real; ; p = dirname(p)) {
    if (existsSync(join(p, ".git"))) throw new Error(`A pasta fica dentro de um repositório git (${p}). Escolha uma fora dele: backup nunca vai para o git.`);
    if (p === dirname(p)) return real;
  }
}

/** Pasta que o iCloud, o Drive, o Dropbox ou o OneDrive copia: guarda versões que ninguém controla. */
const NUVEM = /\/Library\/(Mobile Documents|CloudStorage)(\/|$)|\/(Dropbox|OneDrive|Google ?Drive|iCloud ?Drive)([ (-][^/]*)?(\/|$)/i;
export function pastaSegura(caminho) {
  const real = foraDoRepositorio(caminho);
  if (NUVEM.test(real)) throw new Error(`A pasta ${real} é copiada para a nuvem (iCloud, Drive, Dropbox ou OneDrive). Escolha uma que fique só neste computador.`);
  return real;
}

/** Abre um backup novo em `<pasta>.parcial`; `fechar` grava o manifesto e só então dá o nome final. `desistir` apaga só o parcial. */
export function criarCofre(pasta, senha) {
  if (typeof senha !== "string" || senha.length < SENHA_MINIMA) throw new Error(`A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.`);
  if (existsSync(pasta)) throw new Error(`Já existe ${pasta}: nada foi gravado.`);
  const parcial = `${pasta}.parcial`, id = randomBytes(16).toString("hex"), sal = randomBytes(16), chave = derivar(senha, sal);
  mkdirSync(dirname(pasta), { recursive: true, mode: 0o700 });
  mkdirSync(parcial, { mode: 0o700 });
  const escrever = (nome, b) => writeFileSync(join(parcial, nome), b, { mode: 0o600, flag: "wx" });
  escrever(CABECALHO, JSON.stringify({ formato: FORMATO, id, scrypt: { ...SCRYPT, sal: sal.toString("base64") }, conferencia: cifrar(chave, id, CABECALHO, Buffer.from(FRASE)).toString("base64") }));
  return {
    parcial,
    gravar: (nome, claro) => escrever(nome, cifrar(chave, id, nome, claro)),
    fechar(manifesto) { escrever(MANIFESTO, cifrar(chave, id, MANIFESTO, Buffer.from(JSON.stringify(manifesto)))); renameSync(parcial, pasta); return pasta; },
    desistir: () => rmSync(parcial, { recursive: true, force: true }),
  };
}

function lerCabecalho(pasta) {
  const ruim = new Error(`O cabeçalho do backup (${CABECALHO}) está corrompido ou foi alterado: não dá para abrir.`);
  let c;
  try { c = JSON.parse(readFileSync(join(pasta, CABECALHO), "utf8")); } catch { throw ruim; }
  if (Number.isInteger(c?.formato) && c.formato > FORMATO) throw new Error(`O backup é de um formato mais novo (${c.formato}) que o desta versão do código (${FORMATO}). Atualize o código e tente de novo.`);
  // os parâmetros são fixos por formato: um cabeçalho mexido não consegue pedir uma conta mais fraca nem travar a máquina
  const s = c?.scrypt;
  if (c?.formato !== FORMATO || !/^[0-9a-f]{32}$/.test(c.id) || s?.N !== SCRYPT.N || s.r !== SCRYPT.r || s.p !== SCRYPT.p || typeof s.sal !== "string" || typeof c.conferencia !== "string") throw ruim;
  return c;
}

/** Abre um backup fechado. `ler` devolve o arquivo decifrado ou diz qual está faltando ou corrompido. */
export function abrirCofre(pasta, senha) {
  if (!statSync(pasta, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Não achei a pasta do backup: ${pasta}`);
  const c = lerCabecalho(pasta), chave = derivar(String(senha), Buffer.from(c.scrypt.sal, "base64"));
  try { decifrar(chave, c.id, CABECALHO, Buffer.from(c.conferencia, "base64")); } catch { throw new Error("Senha errada (ou o cabeçalho do backup foi alterado). Nada foi restaurado."); }
  if (!existsSync(join(pasta, MANIFESTO))) throw new Error(`Backup incompleto: falta ${MANIFESTO}, que é gravado por último. Use outro backup.`);
  const ler = (nome) => {
    let b;
    try { b = readFileSync(join(pasta, nome)); } catch { throw new Error(`Falta no backup o arquivo ${nome}. Nada foi restaurado.`); }
    try { return decifrar(chave, c.id, nome, b); } catch { throw new Error(`Arquivo corrompido no backup: ${nome}. Nada foi restaurado.`); }
  };
  return { ler, manifesto: JSON.parse(ler(MANIFESTO).toString("utf8")) };
}
