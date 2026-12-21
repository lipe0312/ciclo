// #66 Entrada da página /autorizar (autorizar.html): só a tela de consentimento, sem a casca do app.
import { render } from "preact";
import "../../app.css";
import "./autorizar.css";
import { Autorizar } from "./index.tsx";
import { aplicarDoAparelho } from "../../lib/aparencia/aplicar.ts";

aplicarDoAparelho(); // tema, modo, vidro (inclui "Sólido") e nível gráfico da última escolha deste aparelho, como no app
render(<Autorizar req={new URLSearchParams(location.search).get("req") ?? ""} />, document.getElementById("app")!);
