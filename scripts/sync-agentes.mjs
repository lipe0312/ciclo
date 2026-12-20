#!/usr/bin/env node
// Gera `.codex/agents/*.toml` a partir de `.claude/agents/*.md` (fonte única dos papéis) e confere
// que os skills do Codex (`.agents/skills/*`) apontam para os de `.claude/skills/*`.
//   node scripts/sync-agentes.mjs          grava os TOML
//   node scripts/sync-agentes.mjs --check  só confere (usado no `npm run check`); falha se houver diferença
// Campos lidos do frontmatter (o Claude Code ignora os que não conhece):
//   codex: <esforço>                      esforço do agente base (minimal|low|medium|high)
//   codex_sandbox: read-only              revisores só de leitura: emite sandbox_mode + approval_policy = "never"
//   codex_variants: <sufixo>=<modelo>:<esforço>, …   agentes extras, ex.: deep=gpt-6.2-astra:high
// No Codex o esforço do arquivo do agente vence o do spawn; por isso cada nível é um agente.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, lstatSync, readlinkSync, realpathSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGEM = join(RAIZ, ".claude/agents");
const DESTINO = join(RAIZ, ".codex/agents");
const SKILLS_CLAUDE = join(RAIZ, ".claude/skills");
const SKILLS_CODEX = join(RAIZ, ".agents/skills");
const SKILLS_DEV = ["next-issue", "next-task-full", "next-wave", "reuniao"];
const SANDBOXES = ["read-only", "workspace-write", "danger-full-access"];
const check = process.argv.includes("--check");

const NOTA_VARIANTE = {
  deep: " Variante de risco: migration, auth, multiusuário ou dado de saúde.",
  leve: " Variante leve: texto, CSS pontual, conferência.",
};
const PREAMBULO = (nome) =>
  `Você é o subagente \`${nome}\` do Ciclo, rodando no Codex. Comandos de shell sempre com \`rtk\` (\`rtk git diff\`, \`rtk npm run check\`). ` +
  "O sandbox e as permissões vêm do orquestrador: respeite as proibições abaixo mesmo que o sandbox permita. " +
  "Não pergunte nada ao dono: devolva o relatório do seu papel (o formato do brief; implementer pode devolver `STATUS: BLOQUEIO`). Leia só os cartões que o brief citar (`docs/agentes/`).";

function lerAgente(arquivo) {
  const txt = readFileSync(arquivo, "utf8");
  const m = txt.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${arquivo}: sem frontmatter`);
  const fm = {};
  for (const linha of m[1].split("\n")) {
    const i = linha.indexOf(": ");
    if (i > 0) fm[linha.slice(0, i).trim()] = linha.slice(i + 2).trim();
  }
  for (const k of ["name", "description", "codex"]) if (!fm[k]) throw new Error(`${arquivo}: falta "${k}" no frontmatter`);
  return { fm, corpo: m[2].trim() };
}

const toml = (s) => JSON.stringify(s); // string básica do TOML = string JSON
function gerar({ nome, descricao, modelo, esforco, sandbox, origem, corpo }) {
  if (corpo.includes("'''")) throw new Error(`${origem}: o corpo não pode ter '''`);
  const linhas = [
    `# GERADO por scripts/sync-agentes.mjs a partir de ${origem}. Não edite aqui: edite a origem e rode \`npm run agentes:sync\`.`,
    `name = ${toml(nome)}`,
    `description = ${toml(descricao)}`,
  ];
  if (modelo) linhas.push(`model = ${toml(modelo)}`);
  // Subagente recebe tudo do brief e dos cartões: sem lista de skills, apps, plugins nem memória no prompt dele.
  if (sandbox) linhas.push(`sandbox_mode = ${toml(sandbox)}`, `approval_policy = ${toml("never")}`);
  linhas.push(`model_reasoning_effort = ${toml(esforco)}`, "developer_instructions = '''", PREAMBULO(nome), "", corpo, "'''", "", "[features]", "apps = false", "plugins = false", "memories = false", "", "[skills]", "include_instructions = false", "");
  return linhas.join("\n");
}

const saida = new Map();
for (const f of readdirSync(ORIGEM).filter((x) => x.endsWith(".md")).sort()) {
  const { fm, corpo } = lerAgente(join(ORIGEM, f));
  if (fm.codex_sandbox && !SANDBOXES.includes(fm.codex_sandbox)) throw new Error(`.claude/agents/${f}: codex_sandbox inválido "${fm.codex_sandbox}" (use ${SANDBOXES.join(", ")})`);
  const origem = `.claude/agents/${f}`;
  saida.set(`${fm.name}.toml`, gerar({ nome: fm.name, descricao: fm.description, esforco: fm.codex, sandbox: fm.codex_sandbox, origem, corpo }));
  for (const v of (fm.codex_variants || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const m = v.match(/^([a-z0-9-]+)=([\w.-]+):(\w+)$/);
    if (!m) throw new Error(`${origem}: codex_variants inválido: "${v}" (use sufixo=modelo:esforço)`);
    const nome = `${fm.name}-${m[1]}`;
    saida.set(`${nome}.toml`, gerar({ nome, descricao: fm.description + (NOTA_VARIANTE[m[1]] ?? ""), modelo: m[2], esforco: m[3], sandbox: fm.codex_sandbox, origem, corpo }));
  }
}

const erros = [];
if (check) {
  const existentes = existsSync(DESTINO) ? readdirSync(DESTINO).filter((x) => x.endsWith(".toml")) : [];
  for (const [nome, conteudo] of saida) {
    if (!existsSync(join(DESTINO, nome))) erros.push(`falta .codex/agents/${nome}`);
    else if (readFileSync(join(DESTINO, nome), "utf8") !== conteudo) erros.push(`.codex/agents/${nome} está velho em relação à origem`);
  }
  for (const nome of existentes) if (!saida.has(nome)) erros.push(`.codex/agents/${nome} não tem origem em .claude/agents`);
} else {
  mkdirSync(DESTINO, { recursive: true });
  for (const x of readdirSync(DESTINO).filter((n) => n.endsWith(".toml") && !saida.has(n))) rmSync(join(DESTINO, x));
  for (const [nome, conteudo] of saida) writeFileSync(join(DESTINO, nome), conteudo);
  console.log(`agentes: ${saida.size} arquivo(s) em .codex/agents/ (${[...saida.keys()].join(", ")})`);
}

for (const s of SKILLS_DEV) {
  const link = join(SKILLS_CODEX, s);
  const alvo = join(SKILLS_CLAUDE, s);
  if (!existsSync(join(alvo, "SKILL.md"))) erros.push(`.claude/skills/${s}/SKILL.md não existe`);
  else if (!existsSync(link) || !lstatSync(link).isSymbolicLink() || realpathSync(link) !== realpathSync(alvo))
    erros.push(`.agents/skills/${s} deve ser link simbólico para ../../.claude/skills/${s}${existsSync(link) && lstatSync(link).isSymbolicLink() ? ` (hoje: ${readlinkSync(link)})` : ""}`);
}

if (erros.length) {
  console.error("agentes:check falhou:\n- " + erros.join("\n- ") + "\nRode `npm run agentes:sync` (e recrie os links de .agents/skills, se for o caso).");
  process.exit(1);
}
if (check) console.log(`agentes:check ok (${saida.size} agentes, ${SKILLS_DEV.length} skills)`);
