// #572 Leitor de código de barras (ADR-0025), no padrão dos apps da pesquisa de escopo: a câmera abre direto numa folha com a moldura,
// lê o código, mostra o cartão do produto (porção em chips, kcal e proteína, o selo com critério ou "Confira o rótulo" editável) e
// "Adicionar" leva à prévia da conversa: nada é gravado sem a pessoa confirmar lá. O campo para digitar o número fica sempre visível
// (iPhone sem câmera liberada, câmera headless, código gasto). Antes de o código sair do aparelho, o aceite do Open Food Facts é
// pedido na hora (`garantirEnvio("off")`); recusar não trava nada: a pessoa digita os valores. Baixa só no toque (chunk de rota).
import { useEffect, useRef, useState } from "preact/hooks";
import { MSG_NAO_ACHEI, porcaoInicial, textoDoProduto, validarCodigo } from "@ciclo/core/comida-codigo";
import type { PorcaoProduto, ProdutoCodigo } from "@ciclo/core/comida-codigo";
import { api } from "../../lib/api/index.ts";
import { garantirEnvio } from "../../lib/autorizacao/aviso.tsx";
import { SheetHead, closeSheet, isSheetOpen, openSheet } from "../../lib/folha/index.tsx";
import { Chip, Icon, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { fmt } from "../../lib/util.ts";
import { abrirCamera, criarLeitor, pararCamera } from "./leitor-camera.ts";
import type { FalhaCamera, Leitor } from "./leitor-camera.ts";
import "./leitor.css";

/** O que vai para a prévia da conversa (texto do registro e os valores do rótulo, informados). */
export interface ProdutoLido { texto: string; kcal: number; prot: number }

type Fase =
  | { f: "lendo" }
  | { f: "buscando"; codigo: string }
  | { f: "produto"; p: ProdutoCodigo }
  | { f: "sem_busca"; codigo: string; texto: string } // não achado, OFF fora do ar, sem aceite ou desligado: a pessoa digita
  | { f: "manual"; codigo: string };

const INTERVALO_MS = 200;
const CAMERA_MSG: Record<FalhaCamera | "sem_leitor", string> = {
  negada: "A câmera não foi liberada. Digite o número embaixo das barras ou libere a câmera nos ajustes do navegador.",
  sem_camera: "Não achei uma câmera neste aparelho. Digite o número embaixo das barras.",
  inseguro: "A câmera só abre em conexão segura. Digite o número embaixo das barras.",
  sem_leitor: "Este navegador não lê código pela câmera. Digite o número embaixo das barras.",
};
const SEM_ACEITE = "Sem a sua autorização, o código não sai do aparelho. Digite os valores do rótulo.";
const DESLIGADO = "A busca no Open Food Facts está desligada agora. Digite os valores do rótulo.";
const SEM_CONEXAO = "Sem conexão com o Ciclo agora. Digite os valores do rótulo.";

const g1 = (n: number) => fmt(n, Math.round(n * 10) % 10 ? 1 : 0);
const numero = (s: string) => { const n = Number(s.replace(",", ".").trim()); return s.trim() && Number.isFinite(n) && n >= 0 ? n : null; };
/** Rótulo curto do chip: os 3 dividem uma linha só em 390 px (CSS `.lc-porcoes`); o texto inteiro fica no rótulo do leitor de tela. */
const chipDe = (x: PorcaoProduto, un: string) => (x.id === "unidade" ? `1 un. ${g1(x.g)} ${un}` : x.id === "rotulo" ? `Porção ${g1(x.g)} ${un}` : `100 ${un}`);

/** Abre a folha do leitor. `aoAdicionar` recebe o produto já com a porção: quem chama abre a prévia (nada é gravado aqui). */
export function abrirLeitor(aoAdicionar: (p: ProdutoLido) => void) {
  // folha grande só com a câmera aberta; nos outros estados (cartão, não achado, digitar) a altura é a do conteúdo
  let grande = true;
  const view = () => <><SheetHead kicker="Comida" title="Ler código de barras" /><LeitorCodigo aoAdicionar={(p) => { closeSheet(); aoAdicionar(p); }} tamanho={tamanho} /></>;
  const tamanho = (g: boolean) => { if (g !== grande && isSheetOpen()) { grande = g; openSheet(view, undefined, { grande }); } };
  openSheet(view, undefined, { grande });
}

function LeitorCodigo({ aoAdicionar, tamanho }: { aoAdicionar: (p: ProdutoLido) => void; tamanho: (grande: boolean) => void }) {
  const [fase, setFase] = useState<Fase>({ f: "lendo" });
  const [aviso, setAviso] = useState(""); // câmera indisponível: a frase aparece no lugar do vídeo
  const [digitado, setDigitado] = useState(""), [erroCampo, setErroCampo] = useState("");
  const video = useRef<HTMLVideoElement>(null), vivo = useRef(true), campo = useRef<HTMLInputElement>(null);

  const buscar = async (codigo: string) => {
    setFase({ f: "buscando", codigo });
    const s = await garantirEnvio("off");
    if (!vivo.current) return;
    if (s !== "ok") return setFase({ f: "sem_busca", codigo, texto: s === "recusado" ? SEM_ACEITE : s === "desligado" ? DESLIGADO : SEM_CONEXAO });
    try {
      const r = await api<{ achado: true; produto: ProdutoCodigo } | { achado: false; mensagem: string }>("GET", `/api/food-codigo/${encodeURIComponent(codigo)}`);
      if (!vivo.current) return;
      setFase(r.achado ? { f: "produto", p: r.produto } : { f: "sem_busca", codigo, texto: r.mensagem || MSG_NAO_ACHEI });
    } catch (e) {
      if (!vivo.current) return;
      const st = (e as { status?: number })?.status;
      setFase({ f: "sem_busca", codigo, texto: st === 403 ? SEM_ACEITE : (e as Error)?.message || SEM_CONEXAO });
    }
  };

  // câmera: abre quando a folha abre (o toque foi o pedido) e enquanto a fase é "lendo"; fecha ao sair dela ou da folha
  useEffect(() => {
    if (fase.f !== "lendo") return;
    let stream: MediaStream | null = null, timer = 0, parado = false;
    const parar = () => { parado = true; clearTimeout(timer); pararCamera(stream); stream = null; };
    void (async () => {
      const cam = await abrirCamera();
      if (parado) { if (cam.ok) pararCamera(cam.stream); return; }
      if (!cam.ok) return setAviso(CAMERA_MSG[cam.motivo]);
      stream = cam.stream;
      const v = video.current;
      if (!v) return parar();
      v.srcObject = stream;
      await v.play().catch(() => {});
      const ler: Leitor | null = await criarLeitor();
      if (parado) return;
      if (!ler) { parar(); return setAviso(CAMERA_MSG.sem_leitor); }
      setAviso("");
      const passo = async () => {
        if (parado) return;
        const txt = await ler(v).catch(() => null);
        if (parado) return;
        const c = txt ? validarCodigo(txt) : null;
        if (c?.ok) { parar(); void buscar(c.codigo); return; }
        timer = window.setTimeout(() => void passo(), INTERVALO_MS);
      };
      void passo();
    })();
    return parar;
  }, [fase.f]);
  useEffect(() => () => { vivo.current = false; }, []);
  useEffect(() => { tamanho(fase.f === "lendo" && !aviso); }, [fase.f, aviso]);

  const enviarDigitado = (e: Event) => {
    e.preventDefault();
    const v = validarCodigo(campo.current?.value ?? digitado); // o valor do campo agora (colar e tocar em Buscar no mesmo quadro)
    if (!v.ok) { setErroCampo(v.erro); campo.current?.focus(); return; }
    setErroCampo("");
    void buscar(v.codigo);
  };
  const lerOutro = () => { setDigitado(""); setErroCampo(""); setAviso(""); setFase({ f: "lendo" }); };

  return <div class="lc">
    {fase.f === "lendo" && (aviso
      ? <Dica estado="info" role="status" cls="lc-aviso">{aviso}</Dica>
      : <div class="lc-camera">
        <video ref={video} class="lc-video" playsInline muted autoplay aria-label="Imagem da câmera" />
        <div class="lc-moldura" aria-hidden="true" />
        <p class="lc-guia small">Centralize o código na moldura</p>
      </div>)}
    {fase.f === "lendo" && !aviso && <p class="small sub lc-privacidade">A imagem fica no aparelho. Só o número do código vai ao Open Food Facts.</p>}
    {fase.f === "buscando" && <Dica estado="falta" role="status" cls="lc-status">Buscando o código <span class="num">{fase.codigo}</span>…</Dica>}
    {fase.f === "produto" && <CartaoProduto p={fase.p} aoAdicionar={aoAdicionar} lerOutro={lerOutro} />}
    {fase.f === "sem_busca" && <div class="lc-sem">
      <Dica estado="atencao" role="alert">{fase.texto}</Dica>
      <div class="lc-acoes">
        <Botao v="pri" onClick={() => setFase({ f: "manual", codigo: fase.codigo })}><Icon id="edit" />Digitar os valores</Botao>
        <Botao onClick={lerOutro}>Ler outro</Botao>
      </div>
    </div>}
    {fase.f === "manual" && <CartaoManual codigo={fase.codigo} aoAdicionar={aoAdicionar} lerOutro={lerOutro} />}

    {(fase.f === "lendo" || fase.f === "sem_busca") && <form class="lc-digitar" onSubmit={enviarDigitado} noValidate>
      <label class="f" for="lc-num">Ou digite o número</label>
      <div class="lc-linha">
        <input ref={campo} id="lc-num" class="input num" inputMode="numeric" autoComplete="off" enterKeyHint="search" maxLength={16} placeholder="7891234567895"
          aria-invalid={erroCampo ? true : undefined} aria-describedby={erroCampo ? "lc-num-erro" : undefined}
          value={digitado} onInput={(e) => { setDigitado(e.currentTarget.value); if (erroCampo) setErroCampo(""); }} />
        <Botao type="submit">Buscar</Botao>
      </div>
      {erroCampo && <p id="lc-num-erro" class="small lc-erro" role="alert">{erroCampo}</p>}
    </form>}
  </div>;
}

/** Cartão do produto achado: porção nos chips, kcal e proteína, o selo. Sem o selo, os valores abrem editáveis (confira o rótulo). */
function CartaoProduto({ p, aoAdicionar, lerOutro }: { p: ProdutoCodigo; aoAdicionar: (r: ProdutoLido) => void; lerOutro: () => void }) {
  const [porcao, setPorcao] = useState<PorcaoProduto | undefined>(() => porcaoInicial(p));
  const editavel = !p.conferido || porcao?.kcal == null || porcao?.prot == null;
  const [kcal, setKcal] = useState(""), [prot, setProt] = useState("");
  // trocar a porção recalcula: o que a pessoa tinha escrito era da porção anterior
  useEffect(() => { setKcal(porcao?.kcal != null ? String(porcao.kcal) : ""); setProt(porcao?.prot != null ? String(porcao.prot) : ""); }, [porcao?.id]);
  const adicionar = () => {
    if (!porcao) return;
    const k = editavel ? numero(kcal) : porcao.kcal, pr = editavel ? numero(prot) : porcao.prot;
    if (k == null || pr == null) return toast("Digite as calorias e a proteína do rótulo");
    aoAdicionar({ texto: textoDoProduto(p, porcao), kcal: Math.round(k), prot: Math.round(pr * 10) / 10 });
  };
  return <Cartao tag="article" cls="lc-prod" aria-label={`Produto: ${p.nome}`}>
    <header class="lc-prod-cab">
      <h3>{p.nome}</h3>
      <p class="small sub">{p.marca ? `${p.marca} · ` : ""}<span class="num">{p.codigo}</span></p>
    </header>
    <Dica estado={p.conferido ? "feito" : "atencao"} cls="lc-selo">{p.conferido ? p.selo : `${p.selo}: os dados do Open Food Facts estão incompletos. Ajuste se precisar.`}</Dica>
    <div class="chips lc-porcoes" role="group" aria-label="Porção">
      {p.porcoes.map((x) => <Chip key={x.id} on={porcao?.id === x.id} label={x.rotulo} onClick={() => setPorcao(x)}><span class="lc-chip-t">{chipDe(x, p.unidade)}</span></Chip>)}
    </div>
    {editavel
      ? <div class="lc-valores">
        <div><label class="f" for="lc-kcal">Calorias (kcal)</label><input id="lc-kcal" class="input num" inputMode="decimal" value={kcal} onInput={(e) => setKcal(e.currentTarget.value)} /></div>
        <div><label class="f" for="lc-prot">Proteína (g)</label><input id="lc-prot" class="input num" inputMode="decimal" value={prot} onInput={(e) => setProt(e.currentTarget.value)} /></div>
      </div>
      : <p class="lc-tot num" aria-live="polite"><b>{fmt(porcao!.kcal!)}</b> kcal · <b>{g1(porcao!.prot!)}</b> g proteína</p>}
    <div class="lc-acoes">
      <Botao v="pri" grande onClick={adicionar}><Icon id="plus" />Adicionar</Botao>
      <Botao v="texto" onClick={lerOutro}>Ler outro</Botao>
    </div>
    <p class="small sub">Dados colaborativos do Open Food Facts: estimativa. A prévia vem antes de registrar.</p>
  </Cartao>;
}

/** Código sem dados (não achado, sem aceite, fora do ar): o alimento vira item informado, com os valores do rótulo. */
function CartaoManual({ codigo, aoAdicionar, lerOutro }: { codigo: string; aoAdicionar: (r: ProdutoLido) => void; lerOutro: () => void }) {
  const [nome, setNome] = useState(""), [kcal, setKcal] = useState(""), [prot, setProt] = useState("");
  const adicionar = () => {
    const n = nome.trim(), k = numero(kcal), pr = numero(prot);
    if (!n) return toast("Escreva o nome do produto");
    if (k == null || pr == null) return toast("Digite as calorias e a proteína do rótulo");
    aoAdicionar({ texto: n, kcal: Math.round(k), prot: Math.round(pr * 10) / 10 });
  };
  return <Cartao tag="article" cls="lc-prod" aria-label="Produto digitado">
    <header class="lc-prod-cab"><h3>Valores do rótulo</h3><p class="small sub">Código <span class="num">{codigo}</span></p></header>
    <label class="f" for="lc-nome">Produto e quanto comeu (ex.: Iogurte natural, 1 pote)</label>
    <input id="lc-nome" class="input" maxLength={120} value={nome} onInput={(e) => setNome(e.currentTarget.value)} />
    <div class="lc-valores">
      <div><label class="f" for="lc-kcal">Calorias (kcal)</label><input id="lc-kcal" class="input num" inputMode="decimal" value={kcal} onInput={(e) => setKcal(e.currentTarget.value)} /></div>
      <div><label class="f" for="lc-prot">Proteína (g)</label><input id="lc-prot" class="input num" inputMode="decimal" value={prot} onInput={(e) => setProt(e.currentTarget.value)} /></div>
    </div>
    <div class="lc-acoes">
      <Botao v="pri" grande onClick={adicionar}><Icon id="plus" />Adicionar</Botao>
      <Botao v="texto" onClick={lerOutro}>Ler outro</Botao>
    </div>
  </Cartao>;
}
