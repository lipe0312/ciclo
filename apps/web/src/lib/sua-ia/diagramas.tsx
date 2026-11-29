import { NOME_PROVEDOR, type GuiaId } from "@ciclo/core";

type Tela = readonly [titulo: string, acao: string];
type Diagrama = { rotulo: string; telas: readonly [Tela, Tela] };
const diagramas: Partial<Record<GuiaId, Partial<Record<number, Diagrama>>>> = {
  claude_conector: {
    0: { rotulo: "Abra Configurações e escolha Conectores.", telas: [["Menu", "Configurações"], ["Configurações", "Conectores"]] },
    1: { rotulo: "Adicione um conector personalizado e preencha o nome Ciclo e a URL do conector.", telas: [["Conectores", "Adicionar"], ["Novo conector", "Nome e URL"]] },
    2: { rotulo: "Entre no Ciclo com Face ID e toque em Permitir.", telas: [["Entrar no Ciclo", "Face ID"], ["Dar acesso", "Permitir"]] },
  },
  gemini_chave_gratis: {
    0: { rotulo: "Acesse o Google AI Studio e crie uma chave de API.", telas: [["AI Studio", "Chaves de API"], ["Chaves de API", "Criar chave"]] },
    1: { rotulo: `No Ciclo, escolha ${NOME_PROVEDOR.gemini} no cofre e cole a chave de API.`, telas: [["Chaves de API", NOME_PROVEDOR.gemini], ["Cofre do Ciclo", "Colar chave"]] },
  },
  chave_openai: {
    0: { rotulo: `Na plataforma da ${NOME_PROVEDOR.openai}, abra Chaves de API e crie uma chave.`, telas: [["Plataforma", "Chaves de API"], ["Chaves de API", "Criar chave"]] },
    1: { rotulo: `No Ciclo, escolha ${NOME_PROVEDOR.openai} no cofre e cole a chave de API.`, telas: [["Chaves de API", NOME_PROVEDOR.openai], ["Cofre do Ciclo", "Colar chave"]] },
  },
};

export function DiagramaGuia({ guia, passo }: { guia: GuiaId; passo: number }) {
  const figura = diagramas[guia]?.[passo];
  if (!figura) return null;
  return <svg class="sia-diagrama" viewBox="0 0 352 92" role="img" aria-label={`Passo ${passo + 1}. ${figura.rotulo}`}>
    <rect class="sia-diagrama-fundo" width="352" height="92" rx="10" />
    <circle class="sia-diagrama-num" cx="22" cy="24" r="12" />
    <text class="sia-diagrama-numero" x="22" y="28" text-anchor="middle">{passo + 1}</text>
    {figura.telas.map(([titulo, acao], i) => <g key={titulo + acao} transform={`translate(${i === 0 ? 42 : 208} 12)`}>
      <rect class="sia-diagrama-tela" width="126" height="68" rx="8" />
      <path class="sia-diagrama-traco" d="M9 13h14m6 0h4" />
      <text x="9" y="33">{titulo}</text>
      <rect class="sia-diagrama-acao" x="8" y="42" width="110" height="19" rx="4" />
      <text class="sia-diagrama-rotulo" x="63" y="55" text-anchor="middle">{acao}</text>
    </g>)}
    <path class="sia-diagrama-seta" d="M176 46h24m-7-7 7 7-7 7" />
  </svg>;
}
