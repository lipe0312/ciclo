// Conta (#54/#55/#62): menu com as subtelas Nome e dados, Aparência, Segurança, Pessoas e Convidar (só dono), Sua IA (#133: em Perfil),
// Privacidade, Medição e cookies (#378), Seus dados e Sair sempre visível. Rotas: #conta, #conta/perfil, #conta/aparencia,
// #conta/seguranca, #conta/pessoas, #conta/privacidade (#558), #conta/medicao e #conta/dados.
// #133 #conta/chat e #conta/chaves (as duas telas antigas de conectar) redirecionam para #perfil/ia.
// Nada de dado de saúde de outra conta passa por aqui.
import { useEffect, useState } from "preact/hooks";
import type { Route } from "../../lib/roteador/index.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { S } from "../../lib/store/index.ts";
import { DadosDaConta } from "./dados.tsx";
import { Perfil } from "./perfil.tsx";
import { preloadNoOcio, telaLenta } from "../../lib/tela-lenta/index.tsx";
import { Avatar, Sub, dia, nomeCompleto, sair } from "./comum.tsx";
import type { Account } from "./comum.tsx";
import { Esporos } from "../../lib/aparencia/esporos.tsx"; // #398 os esporos vivos da marca no lugar do ícone de paleta
import { Estado } from "../../lib/aviso/index.tsx";
import "./linhas.css";
import "./conta.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Grupo } from "./grupo.tsx";
import * as C from "@ciclo/core";
import { assinar, preferencia } from "../../lib/aparencia/index.ts";

// #138 Segurança e Pessoas baixam ao abrir (fora do JS inicial); com o menu da Conta aberto, baixam no ócio para o service worker guardar.
const Seguranca = telaLenta<object>(() => import("./seguranca.tsx").then((m) => ({ default: m.Seguranca })));
const Pessoas = telaLenta<object>(() => import("./pessoas.tsx").then((m) => ({ default: m.Pessoas })));
const Uso = telaLenta<object>(() => import("./uso.tsx").then((m) => ({ default: m.Uso }))); // #379 painel do dono, em arquivo próprio
const Aparencia = telaLenta<{ conta?: string }>(() => import("./aparencia.tsx").then((m) => ({ default: m.Aparencia }))); // #398 tema, modo, vidro e gráficos
// #378 Meus consentimentos e Medição e cookies, em arquivos próprios (só quem abre baixa)
const Privacidade = telaLenta<{ dona?: boolean }>(() => import("./consentimentos.tsx").then((m) => ({ default: m.MeusConsentimentos })));
const Medicao = telaLenta<{ dona?: boolean }>(() => import("./medicao.tsx").then((m) => ({ default: m.Medicao })));
// #619 o que o app guarda, quem recebe, apagar categoria e Meus pedidos (#conta/dados/…)
const Titular = telaLenta<{ parte: string; categoria?: string; admin?: boolean }>(() => import("./titular.tsx").then((m) => ({ default: m.Titular })));

// #234 dono = só a conta de administração; treino = só a conta de treino (a de administração não tem perfil de treino nem IA)
// #432 grupo = o cartão da lista. #558 (D-06): grupos Você, IA, Acesso e Dados; Privacidade e Seus dados viram duas linhas
// (#conta/privacidade e #conta/dados). `valor` = o resumo curto à direita da Linha, só com o que a tela já sabe.
const ITENS: { id: string; nm: string; desc?: string; icon: string; grupo: string; dono?: boolean; treino?: boolean }[] = [
  { id: "perfil", nm: "Nome e dados", desc: "Nome, sexo, nascimento, altura e peso", icon: "user", grupo: "Você", treino: true },
  { id: "aparencia", nm: "Aparência", icon: "esporos", grupo: "Você" },
  { id: "ia", nm: "Sua IA", desc: "Qual IA você usa, conector, chaves e guias", icon: "chat", grupo: "IA", treino: true },
  { id: "seguranca", nm: "Segurança", desc: "Aparelhos, passkeys e códigos", icon: "key", grupo: "Acesso" },
  { id: "pessoas", nm: "Pessoas e Convidar", desc: "Convites, vagas, acessos e registro", icon: "grid", grupo: "Acesso", dono: true },
  { id: "uso", nm: "Uso e conformidade", desc: "O que a turma usa e o estado da LGPD", icon: "gauge", grupo: "Acesso", dono: true },
  { id: "privacidade", nm: "Privacidade", desc: "Termos e o que você autorizou", icon: "book", grupo: "Dados" },
  { id: "medicao", nm: "Medição e cookies", desc: "O que o app conta sobre o uso", icon: "gauge", grupo: "Dados" },
  { id: "dados", nm: "Seus dados", desc: "Exportar e apagar", icon: "copy", grupo: "Dados" },
];
const MODO: Record<string, string> = { sistema: "do aparelho", claro: "claro", escuro: "escuro" };
/** "Reishi · escuro": o tema e o modo que a tela já pintou (lib/aparencia), sem ir ao servidor. */
/** Sua IA: o nome da principal (ou a única que a pessoa usa); sem nenhuma, "nenhuma". */
const resumoIa = () => { const ia = S.profile?.ia; const p = C.principalIa(ia), u = ia?.usa.find((x) => x.provedor === p) ?? ia?.usa[0]; return u ? C.nomeIa(u) : "nenhuma"; };
const resumoAparencia = () => { const p = preferencia(); return `${C.TEMAS.find((t) => t.id === p.tema)?.nome ?? ""} · ${MODO[p.modo] ?? p.modo}`; };

export default function Conta({ route }: { route: Route }) {
  const [acc, setAcc] = useState<Account | null>(null);
  const [setup, setSetup] = useState(false);
  const [trocadoEm, setTrocadoEm] = useState<number | null>(null); // #288 faixa da troca do e-mail da administração (7 dias)
  const [separada, setSeparada] = useState(false); // #311 já existe a conta de treino para entrar
  const [erro, setErro] = useState("");
  const [, rever] = useState(0);
  useEffect(() => assinar(() => rever((n) => n + 1)), []); // o valor da linha Aparência segue o tema escolhido no detalhe
  const load = async () => {
    const r = await api<{ account: Account; setupPendente?: boolean; emailTrocadoEm?: number | null; separada?: boolean }>("GET", "/api/account");
    setAcc(r.account); setSetup(!!r.setupPendente); setTrocadoEm(r.emailTrocadoEm ?? null); setSeparada(!!r.separada);
  };
  // #558 valores à direita das linhas: aparelhos conectados e autorizações aceitas (só leitura; sem rede, a linha fica sem valor)
  const [resumo, setResumo] = useState<{ aparelhos?: number; autorizacoes?: number }>({});
  useEffect(() => { if (SERVER) { load().catch(() => setErro("Não deu para carregar a conta.")); preloadNoOcio([Seguranca, Pessoas]); } }, []);
  useEffect(() => {
    if (!SERVER) return;
    api<{ sessions?: unknown[] }>("GET", "/api/account/devices").then((d) => setResumo((r) => ({ ...r, aparelhos: d.sessions?.length }))).catch(() => {});
    api<{ itens?: { estado?: string }[] }>("GET", "/api/account/consents").then((c) => setResumo((r) => ({ ...r, autorizacoes: c.itens?.filter((i) => i.estado === "aceito").length }))).catch(() => {});
  }, []);
  const sub = route.parts[0] ?? "";
  // #133 #conta/chat e #conta/chaves são redirecionadas pelo roteador (canonico) antes de chegar aqui

  if (!SERVER) return <div class="conta"><p class="kicker">Conta</p><h1>Conta</h1>
    <div class="note"><Icon id="info" />Na demonstração não há conta: os dados ficam só neste navegador.</div>
    <Botao cheio href="#perfil/ia"><Icon id="chat" />Sua IA</Botao></div>;

  // #288 a faixa da troca do e-mail aparece também em Pessoas (a administração abre lá)
  const faixaTroca = acc?.role === "owner" && trocadoEm != null
    ? <div class="note" role="status"><Icon id="info" /><span>E-mail da administração trocado em {dia(trocadoEm)}.</span></div> : null;
  const visiveis = ITENS.filter((i) => (!i.dono || acc?.role === "owner") && (!i.treino || acc?.role !== "owner"));
  // #432 computador: lista | detalhe sem buraco (sem subtela escolhida, o detalhe mostra o 1º item que abre aqui; "Sua IA" tem tela própria)
  const abreAqui = visiveis.filter((i) => i.id !== "ia");
  const ativo = abreAqui.some((i) => i.id === sub) ? sub : abreAqui[0]?.id ?? "aparencia";
  const dona = acc?.role === "owner";
  const detalhe = ativo === "perfil" ? <Sub titulo="Nome e dados" sub="Corrija quando quiser: o e-mail é o do convite."><Perfil acc={acc} onSalvo={setAcc} /></Sub>
    : ativo === "seguranca" ? <Sub titulo="Segurança" sub="Como você entra e de onde."><Seguranca /></Sub>
    : ativo === "pessoas" ? <Sub titulo="Pessoas e Convidar">{faixaTroca}<Pessoas /></Sub>
    : ativo === "uso" ? <Sub titulo="Uso e conformidade" sub="Só números da turma: ninguém aparece."><Uso /></Sub>
    : ativo === "privacidade" ? <Sub titulo="Privacidade" sub="O que você autorizou e os seus direitos pela LGPD."><Privacidade dona={dona} /></Sub>
    : ativo === "medicao" ? <Sub titulo="Medição e cookies" sub="O que o app conta sobre o uso, em linguagem simples."><Medicao dona={dona} /></Sub>
    : ativo === "dados" && route.parts[1] ? <Titular parte={route.parts[1]} categoria={route.parts[2]} admin={dona} />
    : ativo === "dados" ? <Sub titulo="Seus dados" sub="Baixar ou apagar tudo o que o app guarda sobre você."><DadosDaConta dona={dona} /></Sub>
    : <Sub titulo="Aparência" sub="Vale em todos os aparelhos desta conta."><Aparencia conta={acc?.id} /></Sub>;
  const grupos = [...new Set(visiveis.map((i) => i.grupo))];
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  const VALOR: Record<string, (() => string | undefined) | undefined> = {
    perfil: () => acc?.name ?? undefined, aparencia: resumoAparencia, ia: resumoIa,
    seguranca: resumo.aparelhos == null ? undefined : () => plural(resumo.aparelhos!, "aparelho", "aparelhos"),
    privacidade: resumo.autorizacoes == null ? undefined : () => plural(resumo.autorizacoes!, "aceite", "aceites"),
  };

  return <div class="conta conta-md-raiz" data-detalhe={sub ? "1" : "0"}>
    <div class="mestre-detalhe conta-md">
      <div class="conta-lista">
        <div class="conta-topo">
          {SERVER && S.onboarding === "pendente" && <Botao v="texto" cls="conta-voltar" href="#mais"><Icon id="back" />Mais</Botao>}
          <div class="conta-quem" aria-busy={!acc}>
            <Avatar nome={acc?.name} sobrenome={acc?.sobrenome} grande />
            <div><h1>{acc ? nomeCompleto(acc) : "Conta"}</h1>
              <p class="small sub">{!acc ? (erro ? " " : "Carregando…") : <>{acc.role === "owner" ? "Conta de administração" : "Conta pessoal"}{acc.email ? ` · ${acc.email}` : ""}</>}</p></div>
          </div>
          {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
          {setup && <div class="note warn" role="alert"><Icon id="warn" /><span>O código do primeiro acesso ainda existe no servidor. Apague agora: <code class="mono">npx wrangler secret delete OWNER_SETUP_CODE --cwd apps/worker</code>. Enquanto ele existir, apagar a sua conta reabriria o primeiro acesso.</span></div>}
          {faixaTroca}
          {acc?.role === "owner" && separada && <div class="note" role="note"><Icon id="info" /><span>Esta conta só administra convites e pessoas. Treino, Chat e IA ficam na sua conta de treino: saia e entre com ela.</span></div>}
        </div>
        {grupos.map((g) => <Grupo key={g} titulo={g} nav>
          {visiveis.filter((i) => i.grupo === g).map((i) => <Linha key={i.id} href={i.id === "ia" ? "#perfil/ia" : `#conta/${i.id}`} atual={i.id === ativo}
            icone={i.icon === "esporos" ? <Esporos px={22} cls="tm-esporos-i lin-ic" /> : i.icon} titulo={i.nm}
            sub={VALOR[i.id] ? undefined : i.desc} valor={VALOR[i.id]?.()} />)}
        </Grupo>)}
        <Botao v="perigo" grande cheio onClick={() => void sair()}>Sair</Botao>
      </div>
      <div class="conta-detalhe">{erro && !acc ? <Estado tipo="erro" acao={{ label: "Tentar de novo", onClick: () => { setErro(""); load().catch(() => setErro("Não deu para carregar a conta.")); } }}>{erro} Os dados do aparelho continuam valendo.</Estado> : detalhe}</div>
    </div>
  </div>;
}
