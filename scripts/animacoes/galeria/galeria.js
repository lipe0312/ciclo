"use strict";
const raiz = document.documentElement;
const todos = (s) => [...document.querySelectorAll(s)];
const sistema = matchMedia("(prefers-reduced-motion: reduce)");
let reduzir = sistema.matches;
const visiveis = new Set();

function guarda(v) { try { localStorage.setItem("ver", v); } catch { /* sem armazenamento: segue sem lembrar */ } }
function lembra() { try { return localStorage.getItem("ver"); } catch { return null; } }

// toca so o clipe visivel; com "reduzir movimento" fica a capa
function toca() {
  for (const p of todos(".palco")) {
    p.classList.toggle("parado", reduzir);
    for (const v of p.querySelectorAll("video")) {
      if (!reduzir && visiveis.has(p) && v.offsetParent !== null) v.play().catch(() => {});
      else v.pause();
    }
  }
}
function ver(modo) {
  raiz.dataset.ver = modo;
  raiz.dataset.modo = modo === "claro" ? "claro" : "escuro";
  guarda(modo);
  for (const b of todos("[data-ver-btn]")) b.setAttribute("aria-pressed", String(b.dataset.verBtn === modo));
  toca();
}
const botao = document.getElementById("reduzir");
function pinta() { botao.setAttribute("aria-pressed", String(reduzir)); toca(); }

for (const b of todos("[data-ver-btn]")) b.addEventListener("click", () => ver(b.dataset.verBtn));
botao.addEventListener("click", () => { reduzir = !reduzir; pinta(); });
sistema.addEventListener("change", (e) => { reduzir = e.matches; pinta(); });

const olho = new IntersectionObserver((es) => {
  for (const e of es) { if (e.isIntersecting) visiveis.add(e.target); else visiveis.delete(e.target); }
  toca();
}, { rootMargin: "120px" });
for (const p of todos(".palco")) olho.observe(p);

const salvo = lembra();
ver(["escuro", "claro", "dois"].includes(salvo) ? salvo : "escuro");
pinta();
