// #64 Lazy load das telas que não abrem primeiro: o JS da tela só baixa quando ela é aberta (ou no ócio,
// logo depois da 1ª tela, para o service worker guardar e a tela abrir sem sinal na academia).
import type { ComponentChildren, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Esqueleto } from "../aviso/esqueleto.tsx";
import { EstadoLento } from "../aviso/estado-lento.tsx";
import { recarregarPorChunk } from "./recarga.ts";

type Mod<P> = Promise<{ default: FunctionComponent<P> }>;
export type TelaLenta<P> = FunctionComponent<P> & { preload: () => Promise<unknown> };

/** `rodape`: links que continuam úteis se o módulo falhar (ex.: #termos e #privacidade na tela Legal, aberta sem sessão). */
export function telaLenta<P extends object>(load: () => Mod<P>, opts: { rodape?: ComponentChildren } = {}): TelaLenta<P> {
  let Comp: FunctionComponent<P> | null = null;
  let p: Promise<unknown> | null = null;
  const preload = () => (p ??= load().then((m) => { Comp = m.default; }).catch((e) => { p = null; recarregarPorChunk(); throw e; })); // #506 chunk sumiu num deploy: 1 recarga; se repetir, o erro com "Tentar de novo"
  const Lenta = ((props: P) => {
    const [falhou, setFalhou] = useState(false);
    const [, setOk] = useState(0);
    // #245 `semComp` = este render saiu sem a tela. Se o módulo terminar de baixar entre o render e o efeito, o efeito ainda precisa
    // pedir o re-render (preload() já resolvido responde na hora); senão a tela ficava no Esqueleto até outro render qualquer.
    const semComp = !Comp;
    useEffect(() => { if (semComp && !falhou) preload().then(() => setOk((n) => n + 1), () => setFalhou(true)); }, [falhou, semComp]);
    // #260 troca de rota com a tela em erro (mesmo componente, ex.: #termos -> #privacidade) reinicia a tentativa
    useEffect(() => {
      if (!falhou) return;
      const volta = () => setFalhou(false);
      addEventListener("hashchange", volta);
      return () => removeEventListener("hashchange", volta);
    }, [falhou]);
    // #326 aba com HTML antigo: o toque pede o módulo de novo; se o chunk sumiu, o preload() chama recarregarPorChunk(), com as mesmas guardas
    // (treino em andamento, campo editado, limites por janela e por aba). Se a guarda recusar, o erro volta na tela.
    const tentar = () => { setFalhou(false); preload().then(() => setOk((n) => n + 1), () => setFalhou(true)); };
    if (Comp) return <Comp {...props} />;
    if (falhou) return <><EstadoLento tipo={navigator.onLine ? "erro" : "offline"} acao={{ label: "Tentar de novo", onClick: tentar }}>
      {navigator.onLine ? "Não deu para abrir esta tela." : "Esta tela ainda não foi guardada no aparelho. Abra de novo com sinal."}</EstadoLento>
      {opts.rodape && <p class="tiny sub" style="text-align:center">{opts.rodape}</p>}</>;
    return <Esqueleto />;
  }) as TelaLenta<P>;
  Lenta.preload = preload;
  return Lenta;
}

/** Baixa as telas no ócio depois da 1ª pintura (uma por vez, sem disputar a rede com a tela aberta). */
export function preloadNoOcio(telas: { preload: () => Promise<unknown> }[]) {
  const ocio = (f: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1500));
  const prox = (i: number) => { if (i < telas.length) ocio(() => { telas[i].preload().catch(() => {}).finally(() => prox(i + 1)); }); };
  prox(0);
}
