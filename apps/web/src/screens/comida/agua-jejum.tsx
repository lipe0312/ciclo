// #576 Água ao longo do dia e janela de jejum no resumo, ambos opcionais (interruptores em Metas e métricas, desligados por padrão: desligado = nada na tela).
//  - Água: "Água 1,25 / 2,5 L" com +250 ml e Desfazer. Grava no MESMO registro de água do check-out do Diário (fonte única, #199): o check-out
//    abre com o valor somado. A conta e o texto são do core (comida-jejum); aqui só ler o Diário, gravar e desenhar.
//  - Jejum: "Janela aberta até 20h" ou "Em jejum há 14 h", pelos horários das refeições registradas hoje e ontem. Sem cronômetro nem aviso.
import { useEffect, useState } from "preact/hooks";
import { AGUA_PASSO_ML, estadoJejum, minutoDaRefeicao, somarAgua, textoAgua, textoJejum } from "@ciclo/core/comida-jejum";
import type { Jejum, MomentoDoDia } from "@ciclo/core/comida-jejum";
import type { Checkout } from "../../lib/diario/estado.ts";
import { calc, commit, today } from "../../lib/store/index.ts";
import { foodRows } from "../../lib/store/regras.ts";
import { SERVER, send } from "../../lib/api/index.ts";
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

/** Água de hoje com +250 ml e Desfazer, no registro do Diário. No servidor a soma é feita no banco (POST /api/checkout/:data/agua: só a água muda, nada de ler e regravar o
 *  check-out inteiro); o Desfazer só vale depois do OK e tira o que foi somado. */
export function AguaDoDia() {
  const [, redesenha] = useState(0);
  const [gravando, setGravando] = useState(false);
  const [volta, setVolta] = useState(0); // ml somados no último toque e já confirmados (0 = nada para desfazer)
  useEffect(() => { if (!D.loaded) void (SERVER ? loadDiario() : bootDiario()).then(() => redesenha((x) => x + 1)); }, []);
  const dia = hojeDiario(), co = D.checkouts[dia], ml = co?.waterMl ?? 0, meta = calc().diet.waterMl;
  const mudar = async (delta: number): Promise<boolean> => {
    if (gravando) return false;
    if (delta > 0 && somarAgua(D.checkouts[dia]?.waterMl) === null) { toast(LIMITE); return false; }
    setGravando(true);
    try {
      const atual = D.checkouts[dia]?.waterMl ?? 0, local = Math.min(10000, Math.max(0, atual + delta));
      if (!SERVER) { await saveCheckout(comAgua(dia, D.checkouts[dia], local)); ajustarHoje({ media: { id: "agua", v: local / 1000, date: dia } }); return true; }
      let novo = local;
      try {
        const r = await send<{ waterMl: number }>("POST", `/api/checkout/${dia}/agua`, { deltaMl: delta });
        if (r) novo = r.waterMl; else toast("Água salva neste aparelho. Sobe quando a conexão voltar.", { tom: "info" });
      } catch { toast("Não deu para salvar a água agora. Tente de novo.", "erro"); return false; }
      D.checkouts[dia] = { ...(D.checkouts[dia] ?? { ...emptyCheckout(dia), source: "resumo" }), waterMl: novo };
      ajustarHoje({ media: { id: "agua", v: novo / 1000, date: dia } });
      return true;
    } finally { setGravando(false); commit(); }
  };
  const somar = async () => { if (await mudar(AGUA_PASSO_ML)) setVolta(AGUA_PASSO_ML); };
  const desfazer = async () => { const quanto = volta; if (quanto && (await mudar(-quanto))) setVolta(0); };
  return <div class="cm-res-agua">
    <p class="cm-res-l num" role="status" aria-label={textoAgua(ml, meta)}>{textoAgua(ml, meta)}</p>
    <div class="cm-res-agua-a">
      <Botao onClick={() => void somar()} carregando={gravando} aria-label="Somar 250 mililitros de água">+250 ml</Botao>
      <Botao v="texto" onClick={() => void desfazer()} disabled={gravando || volta === 0}>Desfazer</Botao>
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
