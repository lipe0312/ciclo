// #429 O chip da última série pendente, com o menu curto que nasce dele: "Ir para a série N" (se não for a de agora) e "Remover série N".
// Baixa à parte (o Menu fica fora do JS inicial); o "Desfazer" por 5 s vem do `dropSet`.
import type { ComponentChildren } from "preact";
import { Menu } from "../../lib/ui/menu.tsx";
import { Icon } from "../../lib/ui/index.tsx";

export function ChipRemover({ n, cls, selecionado, rotulo, aoIr, aoRemover, children }: { n: number; cls: string; selecionado: boolean; rotulo: string; aoIr: () => void; aoRemover: () => void; children: ComponentChildren }) {
  const agora = cls.includes("atual");
  return <Menu rotulo={`Série ${n}`} itens={[
    ...(agora ? [] : [{ id: "ir", rotulo: `Ir para a série ${n}`, icone: <Icon id="arrow" />, onEscolher: aoIr }]),
    { id: "remover", rotulo: `Remover série ${n}`, icone: <Icon id="x" />, onEscolher: aoRemover },
  ]} gatilho={(p) => <button type="button" class={`${cls} s-rem`} aria-pressed={selecionado} aria-label={rotulo} {...p}>{children}</button>} />;
}
