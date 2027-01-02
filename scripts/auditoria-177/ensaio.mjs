// #177 O ensaio local: sobe o cenário `vazio` COM login (sem DEV_NO_AUTH, banco próprio e zerado), faz o primeiro acesso de um dono fictício,
// põe a 2ª passkey (sem ela o app não deixa convidar) e gera os dois convites. Tudo em memória: nenhum convite passa por arquivo ou tela.
import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { CATALOGO } from "../../packages/core/src/consentimento.ts";
import { abrirChrome } from "../cenarios/cdp.mjs";
import { ROOT, comandos, dirCenario } from "../cenarios/index.mjs";
import { algumaAberta, subirCenarioFilho, subirFilho } from "../cenarios/processo.mjs";
import { desligarAutenticador } from "../cenarios/passkey.mjs";
import { Conta, ligarAutenticador, registrarPasskey, sleep } from "./cliente.mjs";

const NOME = "vazio";
const responde = async (url, teste) => { for (let i = 0; i < 900; i++) { if (await teste(await fetch(url).catch(() => null))) return true; await sleep(200); } return false; };

export async function subirServidor({ porta, cofre }) {
  const ctrl = porta + 4;
  if (await algumaAberta([porta, ctrl])) throw new Error(`a porta ${porta} (ou ${ctrl}) já está em uso`);
  const url = `http://localhost:${porta}`, s = subirCenarioFilho({ cenario: NOME, porta, ctrl, extra: ["--com-login"], sinais: false });
  const fim = Date.now() + 300_000;
  let codigo;
  while (!(codigo = s.log().match(/Código do 1º acesso: ([0-9a-f]{24})/)?.[1]) && Date.now() < fim && s.filho.exitCode === null) await sleep(300);
  cofre.guardar(codigo);
  if (!codigo || !(await responde(`${url}/`, (r) => r?.status === 200))) { await s.parar(); throw new Error(`o cenário não subiu:\n${s.log().split("\n").slice(-12).join("\n")}`); }
  return { url, codigo, parar: s.parar };
}

/** O mesmo banco e a mesma porta, agora com ENVIRONMENT=staging (é onde a rota do espelho existe) e o executor de exclusão ligado. */
export async function subirComoStaging({ porta }) {
  const url = `http://localhost:${porta}`, cmd = comandos(NOME, { porta, comLogin: true, codigo: "", ctrl: porta + 4 });
  const s = subirFilho({ exe: "npx", args: [...cmd.dev, "--var", "ENVIRONMENT:staging", "--var", "TITULAR_EXECUTOR:1", "--var", `AUTH_PEPPER:${randomBytes(32).toString("hex")}`], cwd: join(ROOT, "apps/worker"), porta, ctrl: porta + 4, sinais: false });
  if (!(await responde(`${url}/api/health`, async (r) => r?.ok && (await r.json()).ambiente === "staging"))) { await s.parar(); throw new Error("o servidor com ENVIRONMENT=staging não subiu"); }
  return { parar: s.parar };
}

export async function gerarConvites({ url, codigo, req, ritmo }) {
  const c = await abrirChrome();
  try {
    const dono = new Conta({ nome: "dono", c, req, ritmo, url });
    const primeiro = await ligarAutenticador(c);
    const itens = ["termos", "privacidade", "maior18"];
    await ritmo.reservar({ tentativas: 2, pedidos: 2 });
    await registrarPasskey(dono, { setup: codigo, email: "dono@exemplo.com", nome: "Dona", sobrenome: "Fictícia", maior18: true,
      itens: Object.fromEntries(itens.map((i) => [i, true])), versoes: Object.fromEntries(itens.map((i) => [i, CATALOGO[i].versao])) });
    await desligarAutenticador(c, primeiro); await ligarAutenticador(c); // o "segundo aparelho"
    await ritmo.reservar({ tentativas: 1, pedidos: 2 });
    await registrarPasskey(dono, {});
    const contas = [];
    for (const [nome, email] of [["Ana", "ana@exemplo.com"], ["Bia", "bia@exemplo.com"]]) {
      const r = await dono.api("POST", "/api/account/invites", { nome, email });
      if (r.status !== 201) throw new Error(`o convite do ensaio não saiu (${r.status} ${r.data?.error ?? ""})`);
      contas.push({ link: r.data.link, codigo: r.data.codigo, email });
    }
    return contas;
  } finally { await c.fechar(); }
}

/** O banco do ensaio (só dado fictício) sai junto. */
export const apagarBanco = () => rmSync(dirCenario(NOME), { recursive: true, force: true });
