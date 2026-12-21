// #452 Estado que baixa só quando aparece (Hoje e telaLenta moram no JS inicial; o Estado completo, com a Dica, fica de fora dele).
// Se o pedaço não baixar (sem sinal), um aviso mínimo com "Tentar de novo": nunca tela em branco.
import type { ComponentProps, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { SEM_REDE } from "./texto.ts";
import { Botao } from "../ui/botao.tsx";

export function EstadoLento(p: ComponentProps<typeof import("./estado.tsx").Estado>) {
  const [E, setE] = useState<FunctionComponent<typeof p> | null>(null), [falhou, setFalhou] = useState(false);
  const baixar = () => { setFalhou(false); void import("./estado.tsx").then((m) => setE(() => m.Estado), () => setFalhou(true)); };
  useEffect(baixar, []);
  return E ? <E {...p} /> : falhou ? <p class="small" role="alert">{SEM_REDE} <Botao onClick={baixar}>Tentar de novo</Botao></p> : null;
}
