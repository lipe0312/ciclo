// #576 Água ao longo do dia e janela de jejum no resumo, ambos opcionais (interruptores em Metas e métricas, desligados por padrão: desligado = nada na tela).
//  - Água: "Água 1,25 / 2,5 L" com +250 ml e Desfazer. Grava no MESMO registro de água do check-out do Diário (fonte única, #199): o check-out
//    abre com o valor somado. A conta e o texto são do core (comida-jejum); aqui só ler o Diário, gravar e desenhar.
//  - Jejum: "Janela aberta até 20h" ou "Em jejum há 14 h", pelos horários das refeições registradas hoje e ontem. Sem cronômetro nem aviso.
import { useEffect, useState } from "preact/hooks";
import { desfazerAgua, estadoJejum, minutoDaRefeicao, somarAgua, textoAgua, textoJejum } from "@ciclo/core/comida-jejum";
import type { Jejum, MomentoDoDia } from "@ciclo/core/comida-jejum";
import type { Checkout } from "../../lib/diario/estado.ts";
import { calc, commit, today } from "../../lib/store/index.ts";
import { foodRows } from "../../lib/store/regras.ts";
import { SERVER } from "../../lib/api/index.ts";
import { D, bootDiario, emptyCheckout, hojeDiario, loadDiario, saveCheckout } from "../../lib/diario/estado.ts";
import { alcoolNoDia, respostaAlcool } from "../../lib/store/regras.ts";
import { ajustarHoje } from "../hoje/estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { TZ, addDays } from "../../lib/util.ts";

const LIMITE = "O limite é 10 L de água por dia.";

/** O check-out do dia com a água trocada, sem mexer no resto. Dia sem check-out: a resposta de álcool que já existe (bebida na Comida, relato do Chat) segue junto e nunca vira "sem resposta" por causa da água. */
function comAgua(dia: string, co: Checkout | undefined, ml: number | null): Checkout {
  if (co) return { ...co, waterMl: ml };
  const r = respostaAlcool(dia), resp = r !== undefined ? r : alcoolNoDia(dia)?.alcohol === false ? false : null;
  return { ...emptyCheckout(dia), waterMl: ml, alcohol: resp, alcoholReported: resp };
}

/** Água de hoje com +250 ml e Desfazer, no registro do Diário. */
export function AguaDoDia() {
  const [, redesenha] = useState(0);
  const [gravando, setGravando] = useState(false);
  const [volta, setVolta] = useState<{ de: number | null } | null>(null); // o valor de antes do último +250 (Desfazer)
  useEffect(() => { if (!D.loaded) void (SERVER ? loadDiario() : bootDiario()).then(() => redesenha((x) => x + 1)); }, []);
  const dia = hojeDiario(), co = D.checkouts[dia], ml = co?.waterMl ?? 0, meta = calc().diet.waterMl;
  /** Relê o Diário antes de mudar (o check-out pode ter mudado em outro aparelho): só a água muda. */
  const mudar = async (calcular: (atual: number | null) => number | null | "limite") => {
    if (gravando) return;
    setGravando(true);
    try {
      if (SERVER) { await loadDiario(); if (D.failed) return void toast("Não deu para conferir o Diário agora. Confira a conexão e tente de novo.", "erro"); }
      const antes = D.checkouts[dia], novoMl = calcular(antes?.waterMl ?? null);
      if (novoMl === "limite") return void toast(LIMITE);
      const r = await saveCheckout(comAgua(dia, antes, novoMl));
      ajustarHoje({ media: { id: "agua", v: (novoMl ?? 0) / 1000, date: dia } });
      if (r === "fila") toast("Água salva neste aparelho. Sobe quando a conexão voltar.", { tom: "info" });
      else if (r === "erro") { await loadDiario(); redesenha((x) => x + 1); }
    } finally { setGravando(false); commit(); }
  };
  const somar = () => void mudar((atual) => {
    const novo = somarAgua(atual);
    if (novo === null) return "limite";
    setVolta({ de: atual });
    return novo;
  });
  const desfazer = () => { const alvo = volta; setVolta(null); if (alvo) void mudar((atual) => desfazerAgua(atual, alvo.de)); };
  return <div class="cm-res-agua">
    <p class="cm-res-l num" role="status" aria-label={textoAgua(ml, meta)}>{textoAgua(ml, meta)}</p>
    <div class="cm-res-agua-a">
      <Botao onClick={somar} carregando={gravando} aria-label="Somar 250 mililitros de água">+250 ml</Botao>
      {volta && <Botao v="texto" onClick={desfazer} disabled={gravando}>Desfazer</Botao>}
    </div>
  </div>;
}

/** Minuto do dia e data (AAAA-MM-DD) de um instante, no fuso do app. */
function momentoNoFuso(ms: number): MomentoDoDia {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

/** A linha da janela de alimentação, pelas refeições de hoje e de ontem (bebida não conta como refeição). */
export function JejumDoDia({ jejum }: { jejum: Jejum }) {
  const ontem = addDays(today, -1);
  const refeicoes: MomentoDoDia[] = foodRows().filter((f) => !f.bebida && f.meal && (f.date === today || f.date === ontem)).map((f) => {
    const feita = f.createdAt ? momentoNoFuso(f.createdAt) : null; // a hora real do registro só vale se foi no próprio dia da refeição
    return { data: f.date, min: minutoDaRefeicao(f.meal!, feita && feita.data === f.date ? feita.min : null) };
  });
  const agora = momentoNoFuso(Date.now());
  return <p class="cm-res-jejum small" role="status">{textoJejum(estadoJejum({ janela: jejum, agora: { data: today, min: agora.min }, refeicoes }))}</p>;
}
