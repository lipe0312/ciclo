// #58 staging e túnel avisam que os dados não são os de verdade (o servidor diz em /api/health). Baixa à parte: fora do JS inicial.
import { api } from "./api/index.ts";
import { showFaixa } from "./faixa/index.tsx";
import { emCarencia } from "./aviso/mapa.ts";

// #619 conta marcada para ser apagada: a faixa com Desfazer (lib/carencia.ts) só baixa quando um pedido volta 423 (aviso do mapa.ts)
const carencia = () => void import("./carencia.ts").then((m) => m.avisarCarencia(), () => {});
if (typeof addEventListener === "function") addEventListener("carencia", carencia);

export function avisarAmbiente() {
  if (emCarencia) carencia(); // o 423 da abertura do app chegou antes deste arquivo
  fetch("/api/health", { credentials: "same-origin" }).then((r) => r.json()).then((h: { ambiente?: string | null }) => {
    if (h.ambiente === "staging" || h.ambiente === "tunel") showFaixa({ id: "ambiente", tone: "warn", closable: false,
      text: h.ambiente === "staging" ? "AMBIENTE DE TESTES: dados de teste, não são os de verdade." : "AMBIENTE DE TESTES: túnel temporário com dados locais fictícios." });
    // #216 staging: de quando é a cópia semanal da conta de treino (só para a conta-espelho); atrasada (> 8 dias) vira alerta
    if (h.ambiente === "staging") api<{ espelho: true | null; texto?: string; atrasado?: boolean }>("GET", "/api/espelho/status").then((e) => {
      if (e.espelho && e.texto) showFaixa({ id: "espelho", tone: e.atrasado ? "bad" : "info", closable: !e.atrasado, text: e.texto });
    }).catch(() => {});
  }).catch(() => {});
}
