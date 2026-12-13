// #452 Estado que baixa só quando aparece (Hoje e telaLenta moram no JS inicial; o Estado completo, com a Dica, fica de fora dele).
import type { ComponentProps, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Esqueleto } from "./esqueleto.tsx";

export function EstadoLento(p: ComponentProps<typeof import("./estado.tsx").Estado>) {
  const [E, setE] = useState<FunctionComponent<typeof p> | null>(null);
  useEffect(() => { void import("./estado.tsx").then((m) => setE(() => m.Estado)); }, []);
  return E ? <E {...p} /> : <Esqueleto linhas={1} />;
}
