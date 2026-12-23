// Mapa do lugar: Leaflet + OpenStreetMap (ADR-0010). Carregado sob demanda (fora do JS inicial). Toque no mapa marca o ponto;
// "usar minha localização" só pede permissão no toque; a busca de endereço passa pelo Worker (Nominatim, 1 req/s).
// #625 Sem a autorização (transferencia_osm), nada é pedido ao OpenStreetMap: nem bloco do mapa, nem busca, nem o link para o site.
import { useEffect, useRef, useState } from "preact/hooks";
import { S } from "../../lib/store/index.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import "./academias.css";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Autorizar, PedidoEnvio, useEnvio } from "../../lib/autorizacao/aviso.tsx";
import { reconferir, recusou } from "../../lib/autorizacao/index.ts";

export interface Ponto { lat: number; lng: number }
/** Posição inicial: o ponto do lugar; senão o de algum lugar já marcado; senão o Brasil inteiro. */
const centroPadrao = (p: Ponto | null): { c: Ponto; z: number } => {
  if (p) return { c: p, z: 16 };
  const g = S.gyms.find((x) => x.lat != null && x.lng != null);
  return g ? { c: { lat: g.lat!, lng: g.lng! }, z: 13 } : { c: { lat: -14.2, lng: -51.9 }, z: 4 };
};
export const linkMapa = (p: Ponto) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`;

/** #625 No lugar do mapa enquanto ele não pode carregar: o pedido, o "Autorizar" de quem disse agora não, o desligado ou a falha
 *  em conferir (sem internet não é "desligado"). */
function SemMapa({ s }: { s: ReturnType<typeof useEnvio> }) {
  if (s === undefined) return <p class="small sub lug-status" role="status">Conferindo o mapa…</p>;
  if (s === null) return <div class="lug-sem-mapa"><Dica estado="atencao" texto role="status">Não deu para conferir o mapa agora (sem internet?). Dá para salvar o lugar sem ele.</Dica>
    <Botao v="texto" onClick={() => void reconferir()}>Tentar de novo</Botao></div>;
  if (s.estado !== "sem_aceite") return <div class="lug-sem-mapa"><Dica estado="info" texto>O mapa está desligado por enquanto. Dá para salvar o lugar sem ele.</Dica></div>;
  if (recusou(s.aviso)) return <div class="lug-sem-mapa"><p class="small sub">Mapa não autorizado. O lugar funciona sem ele.</p><Autorizar pedido="mapa" /></div>;
  return <div class="lug-sem-mapa"><PedidoEnvio aviso={s.aviso} solto onRecusar={() => {}} /></div>;
}

/** O mapa em si. `onPick` ausente = só mostra. `foco` (muda a cada busca/localização) leva o mapa até o ponto. */
export function Mapa(p: PropsMapa) {
  const s = useEnvio("mapa");
  return s?.estado === "ok" ? <MapaOsm {...p} /> : <SemMapa s={s} />;
}
type PropsMapa = { ponto: Ponto | null; onPick?: (p: Ponto) => void; foco?: { n: number } | null; rotulo: string };
function MapaOsm({ ponto, onPick, foco, rotulo }: PropsMapa) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ map: any; pin: any; L: any } | null>(null);
  const pick = useRef(onPick); pick.current = onPick;
  const [erro, setErro] = useState(false), [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let morto = false;
    (async () => {
      try {
        const [L] = await Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]);
        if (morto || !el.current) return;
        const { c, z } = centroPadrao(ponto);
        const map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([c.lat, c.lng], z);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19, referrerPolicy: "origin", // a política dos tiles pede um Referer; só a origem vai, nunca o caminho
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
        }).addTo(map);
        const pin = L.marker([c.lat, c.lng], { icon: L.divIcon({ className: "lug-pin", html: "<i></i>", iconSize: [32, 40], iconAnchor: [16, 40] }), keyboard: false });
        if (ponto) pin.addTo(map);
        map.on("click", (e: any) => { if (!pick.current) return; pin.setLatLng(e.latlng).addTo(map); pick.current({ lat: e.latlng.lat, lng: e.latlng.lng }); });
        st.current = { map, pin, L };
        setTimeout(() => map.invalidateSize(), 0);
      } catch { setErro(true); }
    })();
    return () => { morto = true; st.current?.map.remove(); st.current = null; };
  }, [tentativa]);

  // o ponto mudou por fora (busca, localização, "usar o centro"): move o pino; o mapa só viaja quando `foco` muda
  useEffect(() => {
    const s = st.current; if (!s) return;
    if (ponto) { s.pin.setLatLng([ponto.lat, ponto.lng]); s.pin.addTo(s.map); } else s.pin.remove();
  }, [ponto?.lat, ponto?.lng]);
  useEffect(() => { const s = st.current; if (s && foco && ponto) s.map.setView([ponto.lat, ponto.lng], 17); }, [foco?.n]);

  if (erro) return <div class="lug-mapa-erro">
    <Dica estado="atencao" texto role="alert">Não consegui carregar o mapa (sem internet?). Dá para continuar e marcar o ponto depois.</Dica>
    <Botao onClick={() => { setErro(false); setTentativa((n) => n + 1); }}><Icon id="cycle" />Tentar de novo</Botao></div>;
  return <div class="lug-map" ref={el} role="application" aria-label={rotulo} />;
}

/** Mapa + busca de endereço + "usar minha localização" + "marcar o centro". Controlado por fora (ponto e endereço). */
export function SeletorDeLocal({ ponto, endereco, onChange }: { ponto: Ponto | null; endereco: string; onChange: (p: Ponto | null, endereco: string) => void }) {
  const [q, setQ] = useState(""), [achados, setAchados] = useState<{ label: string; lat: number; lng: number }[] | null>(null);
  const [ocupado, setOcupado] = useState(false), [foco, setFoco] = useState({ n: 0 });
  const comMapa = useEnvio("mapa")?.estado === "ok";
  const ir = (p: Ponto, end?: string) => { onChange(p, end ?? endereco); setFoco((f) => ({ n: f.n + 1 })); };

  const buscar = async (e: Event) => {
    e.preventDefault();
    const t = q.trim();
    if (t.length < 3) return toast("Digite ao menos 3 letras");
    if (!SERVER) return toast("A busca de endereço precisa do app conectado.");
    setOcupado(true);
    try { setAchados((await api<{ results: { label: string; lat: number; lng: number }[] }>("GET", `/api/geocode?q=${encodeURIComponent(t)}`)).results); }
    catch (err: any) { toast(textoDoErro(err, "Busca indisponível; toque no mapa para marcar"), "erro"); setAchados(null); }
    finally { setOcupado(false); }
  };
  const minhaLocalizacao = () => {
    if (!navigator.geolocation) return toast("Este aparelho não informa a localização. Busque o endereço ou toque no mapa.", "erro");
    setOcupado(true);
    // só aqui, no toque, o navegador pede a permissão
    navigator.geolocation.getCurrentPosition(
      (pos) => { setOcupado(false); ir({ lat: pos.coords.latitude, lng: pos.coords.longitude }); toast(comMapa ? "Ponto marcado onde você está. Ajuste tocando no mapa." : "Ponto marcado onde você está."); },
      (err) => { setOcupado(false); toast(err.code === 1 ? "Sem permissão de localização. Escreva o endereço." : "Não consegui pegar sua localização. Escreva o endereço.", "erro"); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  };

  return <div class="lug-local">
    {comMapa && <form class="lug-busca" onSubmit={buscar} role="search">
      <label class="sr" for="lug-q">Buscar endereço</label>
      <input id="lug-q" class="input" type="search" value={q} maxLength={120} placeholder="Rua, número, cidade" autocomplete="street-address" onInput={(e) => setQ(e.currentTarget.value)} />
      <Botao type="submit" disabled={ocupado}><Icon id="search" />Buscar</Botao>
    </form>}
    {comMapa && achados && (achados.length
      ? <Cartao tag="nav" cls="linhas lug-achados" aria-label="Resultados da busca">{achados.map((r, i) => <Linha key={i} icone="gym" titulo={r.label} onClick={() => { ir({ lat: r.lat, lng: r.lng }, r.label.slice(0, 160)); setAchados(null); }} />)}</Cartao>
      : <p class="small sub lug-status">Nada encontrado. Tente com a cidade ou toque no mapa.</p>)}
    <div class="row wrapx" style="gap:8px;margin:10px 0 0"><Botao disabled={ocupado} onClick={minhaLocalizacao}><Icon id="target" />Usar minha localização</Botao>
      {ponto && <Botao v="texto" onClick={() => onChange(null, endereco)}>Tirar o ponto</Botao>}</div>
    <p class="tiny sub">Para achar a posição, o navegador pode consultar o serviço do fabricante dele.</p>
    <div class="lug-end"><label class="f" for="lug-end">Endereço (opcional)</label>
      <input id="lug-end" class="input" value={endereco} maxLength={160} placeholder="Como aparece na lista" onInput={(e) => onChange(ponto, e.currentTarget.value)} /></div>
    <Mapa ponto={ponto} onPick={(p) => onChange(p, endereco)} foco={foco} rotulo="Mapa: toque para marcar onde fica o lugar" />
    <p class="small sub lug-status" aria-live="polite">{ponto ? `Ponto marcado (${ponto.lat.toFixed(4)}, ${ponto.lng.toFixed(4)}).${comMapa ? " Toque em outro lugar do mapa para mover." : ""}` : comMapa ? "Toque no mapa para marcar o ponto." : "Sem ponto marcado. O endereço escrito já basta."}</p>
  </div>;
}
