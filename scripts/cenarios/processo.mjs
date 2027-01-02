// #164 Sobe e derruba o `dev-cenario` dos roteiros e2e (e2e-cenario, e2e-mcp) sem deixar órfão. O dev-cenario sobe npm → wrangler →
// workerd e o vite; no Linux (CI) o SIGTERM só no filho deixava os netos segurando a porta (o roteiro seguinte achava "já há um servidor")
// e o event loop vivo (o e2e:mcp terminava os passos e ficava pendurado). Por isso: grupo de processos próprio, morte do GRUPO
// (SIGTERM, depois SIGKILL) e espera até a porta RECUSAR conexão, não só o /api/health parar de responder.
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** true se a porta aceita conexão nesse host. */
const aberta = (porta, host) => new Promise((r) => {
  const sock = connect({ port: porta, host });
  const fim = (v) => { sock.destroy(); r(v); };
  sock.setTimeout(1000, () => fim(false));
  sock.once("connect", () => fim(true));
  sock.once("error", () => fim(false));
});
/** true se alguma das portas aceita conexão em localhost (IPv4 ou IPv6: o wrangler pode escutar em qualquer um). */
export const algumaAberta = async (portas) => (await Promise.all(portas.flatMap((p) => [aberta(p, "127.0.0.1"), aberta(p, "::1")]))).some(Boolean);

/**
 * Sobe `node scripts/dev-cenario.mjs <cenario> --sem-abrir --porta <porta> [...extra]` num grupo próprio. Devolve { filho, log(), parar() }.
 * Instala handlers de exit/SIGINT/SIGTERM que matam o grupo (o grupo próprio não recebe o Ctrl-C do terminal).
 */
export function subirCenarioFilho({ cenario, porta, ctrl, extra = [], sinais }) {
  return subirFilho({ exe: process.execPath, args: [fileURLToPath(new URL("../dev-cenario.mjs", import.meta.url)), cenario, "--sem-abrir", "--porta", String(porta), ...extra], porta, ctrl, sinais });
}
/** O mesmo para qualquer comando que sirva na `porta` (#177: o `wrangler dev` com outra variável de ambiente).
 *  `sinais: false` = quem chama trata o Ctrl+C (precisa do servidor de pé para limpar); o handler de exit continua matando o grupo. */
export function subirFilho({ exe, args, cwd, porta, ctrl, sinais = true }) {
  const filho = spawn(exe, args, { cwd, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CENARIO_CTRL_PORTA: String(ctrl) }, detached: process.platform !== "win32" });
  let log = ""; filho.stdout.on("data", (d) => { log += d; }); filho.stderr.on("data", (d) => { log += d; });
  let vivo = true;
  const matar = (sinal) => {
    if (!vivo) return;
    try { process.kill(-filho.pid, sinal); } catch { try { filho.kill(sinal); } catch { /* já saiu */ } }
  };
  process.on("exit", () => matar("SIGKILL"));
  if (sinais) for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { matar("SIGKILL"); process.exit(130); });
  const livres = async (ms) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) { if (!(await algumaAberta([porta, ctrl]))) return true; await sleep(200); }
    return false;
  };
  const parar = async () => {
    if (!vivo) return;
    matar("SIGTERM");
    if (!(await livres(10_000))) {
      matar("SIGKILL");
      if (!(await livres(10_000))) console.log(`⚠ a porta ${porta} (ou ${ctrl}) continua ocupada depois de parar o cenário`);
    }
    matar("SIGKILL"); // garante o grupo inteiro fora (um neto sem porta também segura o runner)
    vivo = false;
    filho.stdout.destroy(); filho.stderr.destroy(); filho.unref(); // nada do filho segura o event loop
  };
  return { filho, log: () => log, parar };
}
