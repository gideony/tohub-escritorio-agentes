"use strict";
/* Escritório dos Agentes — aplicação standalone, sem dependências.
   Arte 100% original desenhada em código (SVG). Dados em agents.json,
   alterações locais salvas no localStorage do navegador. */

const STATUSES = {
  trabalhando: { label: "Trabalhando", color: "#38bdf8", room: "Desenvolvimento" },
  aguardando:  { label: "Aguardando revisão", color: "#facc15", room: "Revisão / QA" },
  bloqueado:   { label: "Bloqueado", color: "#ef4444", room: "Reunião" },
  concluido:   { label: "Concluído", color: "#4ade80", room: "Café" },
  livre:       { label: "Livre", color: "#c084fc", room: "Café" },
};
const SHORT = {
  "orquestrador":"Orquestrador","requisitos":"Requisitos","arquiteto":"Arquiteto",
  "design-ux":"Design / UX","banco-dados":"Banco de Dados","back-end":"Back-end",
  "front-end":"Front-end","tempo-real":"Tempo Real","qa":"QA / Testes",
  "seguranca":"Segurança","revisor":"Revisor","devops":"DevOps",
  "documentacao":"Documentação","verificar-entrega":"Verif. Entrega",
};
const LS_KEY = "escritorio-dos-agentes:v1";
let agents = [];
let moves = [];
let zoom = 1, panX = 0, panY = 0;
/* Caminhada natural (estilo Habbo): posicao visual persistente por agente,
   caminho calculado sobre o piso e animado passo a passo. Sem pulo. */
const positions = {};   // id -> {x, y} onde o personagem esta agora
const facing = {};      // id -> 1 (direita) | -1 (esquerda)
const walks = {};       // id -> {pts, seg, dist, speed, target}
let layout = {};        // id -> destino/pose do status atual
let walkRaf = null, walkLast = 0;
const reducedMotion = () =>
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const OUT = "#17203f"; // contorno escuro do pixel art

/* ================= estado ================= */
async function loadState() {
  const res = await fetch("agents.json");
  const data = await res.json();
  agents = data.agents;
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (saved && Array.isArray(saved.agents)) {
      const byId = Object.fromEntries(saved.agents.map((a) => [a.id, a]));
      agents = agents.map((a) => byId[a.id] ? { ...a, status: byId[a.id].status, task: byId[a.id].task } : a);
      moves = Array.isArray(saved.moves) ? saved.moves : [];
    }
  } catch (e) { /* localStorage indisponível: segue com agents.json */ }
  if (!moves.length) moves = [{ at: Date.now(), text: "Escritório aberto: a equipe chegou e está nas mesas." }];
}
function saveState() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      agents: agents.map(({ id, status, task }) => ({ id, status, task })), moves,
    }));
  } catch (e) { /* sem persistência, tudo bem */ }
}
function logMove(text) {
  moves.unshift({ at: Date.now(), text });
  moves = moves.slice(0, 80);
}
function counts() {
  const c = { total: agents.length };
  for (const k of Object.keys(STATUSES)) c[k] = agents.filter((a) => a.status === k).length;
  return c;
}
function setAgent(id, status, task, moveText) {
  const a = agents.find((x) => x.id === id);
  if (!a) return;
  a.status = status;
  if (task !== undefined) a.task = task;
  if (moveText) logMove(moveText);
  saveState(); render();
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toast._h);
  toast._h = setTimeout(() => t.classList.add("hidden"), 3200);
}

/* ================= helpers de desenho ================= */
const P = (pts) => pts.map((p) => p.join(",")).join(" ");
function poly(pts, fill, extra = "") {
  return `<polygon points="${P(pts)}" fill="${fill}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round" ${extra}/>`;
}
function shade(hex, f) { // f<1 escurece, f>1 clareia
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}
/* caixa isométrica: topo em paralelogramo, face frontal e lateral */
function isoBox(x, y, w, d, h, top, front, side) {
  const s = d * 0.55;
  return poly([[x, y + s], [x + s, y], [x + w, y], [x + w - s, y + s]], top) +
    poly([[x, y + s], [x + w - s, y + s], [x + w - s, y + s + h], [x, y + s + h]], front) +
    poly([[x + w - s, y + s], [x + w, y], [x + w, y + h], [x + w - s, y + s + h]], side);
}
function shadow(x, y, rx, ry = rx * 0.32, op = 0.28) {
  return `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#0a1030" opacity="${op}"/>`;
}
function plant(x, y, s = 1) {
  const leaves = [[0,-46,15],[-17,-34,12],[17,-36,12],[-9,-55,11],[10,-57,11],[0,-66,10],[-24,-20,9],[24,-22,9]]
    .map(([dx, dy, r]) => `<circle cx="${x + dx * s}" cy="${y + dy * s}" r="${r * s}" fill="#22a35a" stroke="${OUT}" stroke-width="2.4"/>`).join("");
  const hi = [[-6,-52],[8,-44],[-14,-30]].map(([dx, dy]) =>
    `<circle cx="${x + dx * s}" cy="${y + dy * s}" r="${4.5 * s}" fill="#4ade80"/>`).join("");
  return `${shadow(x, y + 16 * s, 24 * s)}${leaves}${hi}
    <path d="M${x - 15 * s} ${y - 12 * s} h${30 * s} l${-5 * s} ${26 * s} h${-20 * s} Z" fill="#b45309" stroke="${OUT}" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="${x - 17 * s}" y="${y - 17 * s}" width="${34 * s}" height="${9 * s}" rx="3" fill="#d97706" stroke="${OUT}" stroke-width="2.4"/>`;
}
function shelf(x, y, w = 104, h = 150, frame = "#7c4a2d") {
  let books = "";
  const cols = ["#ef4444","#f59e0b","#22c55e","#3b82f6","#a855f7","#ec4899","#14b8a6","#facc15"];
  for (let row = 0; row < 3; row++) {
    let bx = x + 9;
    const by = y + 16 + row * (h / 3);
    while (bx < x + w - 18) {
      const bw = 9 + ((bx * 7 + row * 13) % 7);
      books += `<rect x="${bx}" y="${by}" width="${bw}" height="${h / 3 - 20}" rx="2" fill="${cols[(bx + row) % cols.length]}" stroke="${OUT}" stroke-width="1.8"/>`;
      bx += bw + 3;
    }
    books += `<rect x="${x + 5}" y="${by + h / 3 - 18}" width="${w - 10}" height="7" fill="${shade(frame, 0.75)}"/>`;
  }
  return `${shadow(x + w / 2, y + h + 6, w * 0.55)}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${frame}" stroke="${OUT}" stroke-width="3"/>
    <rect x="${x + 6}" y="${y + 6}" width="${w - 12}" height="${h - 12}" rx="4" fill="#3f2a1a"/>${books}`;
}
function whiteboard(x, y, w, h, kind = "chart") {
  let inner = "";
  if (kind === "chart") {
    inner = [0.45, 0.75, 0.55, 0.95].map((v, i) =>
      `<rect x="${x + 18 + i * ((w - 36) / 4)}" y="${y + h - 16 - v * (h - 44)}" width="${(w - 36) / 4 - 9}" height="${v * (h - 44)}" rx="3" fill="${["#38bdf8","#a855f7","#f472b6","#22c55e"][i]}"/>`).join("") +
      `<polyline points="${x + 22},${y + h - 34} ${x + w * 0.4},${y + 34} ${x + w * 0.66},${y + 44} ${x + w - 22},${y + 20}" fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>`;
  } else if (kind === "list") {
    inner = [0, 1, 2, 3].map((i) =>
      `<rect x="${x + 16}" y="${y + 18 + i * ((h - 30) / 4)}" width="15" height="15" rx="3" fill="#fff" stroke="${OUT}" stroke-width="2"/>
       <path d="M${x + 19} ${y + 25 + i * ((h - 30) / 4)} l4 4 l7 -8" stroke="#22c55e" stroke-width="3.4" fill="none" stroke-linecap="round"/>
       <rect x="${x + 40}" y="${y + 22 + i * ((h - 30) / 4)}" width="${w - 62 - (i % 2) * 22}" height="8" rx="4" fill="#cbd5e1"/>`).join("");
  } else { // bug
    inner = `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${Math.min(w, h) * 0.3}" fill="#ef4444" stroke="${OUT}" stroke-width="3"/>
      <line x1="${x + w / 2}" y1="${y + h / 2 - Math.min(w, h) * 0.3}" x2="${x + w / 2}" y2="${y + h / 2 + Math.min(w, h) * 0.3}" stroke="#7f1d1d" stroke-width="4"/>
      ${[-1, 1].map((s) => [0, 1, 2].map((i) =>
        `<line x1="${x + w / 2 + s * Math.min(w, h) * 0.28}" y1="${y + h / 2 - 14 + i * 15}" x2="${x + w / 2 + s * (Math.min(w, h) * 0.28 + 20)}" y2="${y + h / 2 - 24 + i * 17}" stroke="${OUT}" stroke-width="4" stroke-linecap="round"/>`).join("")).join("")}`;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#f8fafc" stroke="${OUT}" stroke-width="3.4"/>
    <rect x="${x + 7}" y="${y + 7}" width="${w - 14}" height="${h - 14}" rx="5" fill="#eef4ff"/>${inner}`;
}
function poster(x, y, w, h, bg, glyph, glyphColor = "#fff") {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${bg}" stroke="${OUT}" stroke-width="3"/>
    <text x="${x + w / 2}" y="${y + h / 2 + h * 0.16}" text-anchor="middle" font-size="${h * 0.42}" font-weight="900" fill="${glyphColor}" font-family="monospace">${glyph}</text>`;
}
function wallClock(x, y, r = 27) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff7e0" stroke="#92400e" stroke-width="6"/>
    <circle cx="${x}" cy="${y}" r="${r - 7}" fill="none" stroke="#fde68a" stroke-width="2"/>
    <line x1="${x}" y1="${y}" x2="${x}" y2="${y - r + 13}" stroke="#1f2937" stroke-width="4.5" stroke-linecap="round"/>
    <line x1="${x}" y1="${y}" x2="${x + r - 15}" y2="${y + 5}" stroke="#1f2937" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${x}" cy="${y}" r="4" fill="#b45309"/>`;
}
function waterCooler(x, y) {
  return `${shadow(x, y + 66, 30)}
    <rect x="${x - 17}" y="${y - 58}" width="34" height="44" rx="12" fill="#7dd3fc" stroke="${OUT}" stroke-width="3"/>
    <rect x="${x - 17}" y="${y - 44}" width="34" height="9" fill="#38bdf8"/>
    <rect x="${x - 23}" y="${y - 16}" width="46" height="80" rx="7" fill="#e2e8f0" stroke="${OUT}" stroke-width="3"/>
    <rect x="${x - 14}" y="${y - 6}" width="28" height="26" rx="4" fill="#94a3b8" stroke="${OUT}" stroke-width="2.2"/>
    <circle cx="${x - 7}" cy="${y + 5}" r="4" fill="#ef4444"/><circle cx="${x + 7}" cy="${y + 5}" r="4" fill="#3b82f6"/>
    <rect x="${x - 12}" y="${y + 34}" width="24" height="20" rx="3" fill="#cbd5e1" stroke="${OUT}" stroke-width="2"/>`;
}
function mug(x, y, color = "#f8fafc", s = 1) {
  return `<g><path class="steam" d="M${x} ${y - 14 * s} q${4 * s} ${-6 * s} 0 ${-12 * s}" stroke="#e2e8f0" stroke-width="${2.6 * s}" fill="none" stroke-linecap="round"/>
    <rect x="${x - 9 * s}" y="${y - 11 * s}" width="${18 * s}" height="${15 * s}" rx="${3.5 * s}" fill="${color}" stroke="${OUT}" stroke-width="${2.4 * s}"/>
    <path d="M${x + 9 * s} ${y - 7 * s} q${9 * s} ${3 * s} 0 ${9 * s}" fill="none" stroke="${OUT}" stroke-width="${2.6 * s}"/></g>`;
}
function chair(x, y, color = "#334155") {
  return `${shadow(x, y + 40, 34)}
    <rect x="${x - 27}" y="${y - 52}" width="54" height="58" rx="14" fill="${color}" stroke="${OUT}" stroke-width="3"/>
    <rect x="${x - 19}" y="${y - 44}" width="38" height="42" rx="10" fill="${shade(color, 1.35)}"/>
    <rect x="${x - 30}" y="${y + 2}" width="60" height="15" rx="7" fill="${shade(color, 0.8)}" stroke="${OUT}" stroke-width="2.8"/>
    <line x1="${x}" y1="${y + 17}" x2="${x}" y2="${y + 34}" stroke="${OUT}" stroke-width="6"/>
    <path d="M${x - 24} ${y + 42} L${x} ${y + 32} L${x + 24} ${y + 42}" stroke="${OUT}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <circle cx="${x - 25}" cy="${y + 45}" r="5.5" fill="#1e293b"/><circle cx="${x + 25}" cy="${y + 45}" r="5.5" fill="#1e293b"/>`;
}
function monitor(x, y, w = 96, screen = "#1e3a8a", glyph = "") {
  const h = w * 0.62;
  const lines = [0.8, 0.55, 0.7, 0.4].map((v, i) =>
    `<rect x="${x - w / 2 + 11 + (i % 2) * 12}" y="${y - h + 13 + i * (h / 4.6)}" width="${(w - 30) * v}" height="6.5" rx="3" fill="${["#38bdf8","#4ade80","#f472b6","#facc15"][i]}" opacity=".92"/>`).join("");
  return `<g class="screen-flicker">
    <rect x="${x - w / 2}" y="${y - h}" width="${w}" height="${h}" rx="7" fill="#111827" stroke="${OUT}" stroke-width="3.4"/>
    <rect x="${x - w / 2 + 6}" y="${y - h + 6}" width="${w - 12}" height="${h - 12}" rx="4" fill="${screen}"/>
    ${glyph ? `<text x="${x}" y="${y - h / 2 + 13}" text-anchor="middle" font-size="34" font-weight="900" fill="#fca5a5" font-family="monospace">${glyph}</text>` : lines}
    <rect x="${x - 5}" y="${y}" width="10" height="13" fill="#1f2937"/>
    <rect x="${x - 24}" y="${y + 12}" width="48" height="7" rx="3.5" fill="#111827" stroke="${OUT}" stroke-width="2"/></g>`;
}
function deskTop(x, y, w = 196) {
  // tampo + frente da mesa (personagem fica atrás, monitor na frente dele)
  return `${shadow(x, y + 62, w * 0.58)}
    ${poly([[x - w / 2, y + 20], [x - w / 2 + 30, y], [x + w / 2, y], [x + w / 2 - 30, y + 20]], "#e8b07d")}
    ${poly([[x - w / 2, y + 20], [x + w / 2 - 30, y + 20], [x + w / 2 - 30, y + 58], [x - w / 2, y + 58]], "#c98a52")}
    ${poly([[x + w / 2 - 30, y + 20], [x + w / 2, y], [x + w / 2, y + 38], [x + w / 2 - 30, y + 58]], "#a96f3c")}
    <rect x="${x - w / 2 + 14}" y="${y + 30}" width="52" height="20" rx="4" fill="#b57a44" stroke="${OUT}" stroke-width="2.2"/>
    <circle cx="${x - w / 2 + 40}" cy="${y + 40}" r="3.6" fill="#5b3a1e"/>`;
}
function keyboard(x, y) {
  let keys = "";
  for (let r = 0; r < 2; r++) for (let c = 0; c < 7; c++)
    keys += `<rect x="${x - 38 + c * 11.5}" y="${y + r * 9}" width="9" height="6.5" rx="1.8" fill="#475569"/>`;
  return `<g transform="translate(0 0)"><rect x="${x - 46}" y="${y - 5}" width="92" height="26" rx="6" fill="#1e293b" stroke="${OUT}" stroke-width="2.6"/>${keys}</g>`;
}
function paperStack(x, y) {
  return `<g transform="rotate(-7 ${x} ${y})"><rect x="${x - 24}" y="${y - 16}" width="48" height="34" rx="3" fill="#fff" stroke="${OUT}" stroke-width="2.4"/>
    ${[0, 1, 2].map((i) => `<rect x="${x - 16}" y="${y - 8 + i * 9}" width="${32 - i * 6}" height="4.6" rx="2.3" fill="#94a3b8"/>`).join("")}</g>`;
}
function laptop(x, y, color = "#334155") {
  return `<g><rect x="${x - 30}" y="${y - 42}" width="60" height="42" rx="5" fill="#111827" stroke="${OUT}" stroke-width="2.8"/>
    <rect x="${x - 25}" y="${y - 37}" width="50" height="32" rx="3" fill="#1d4ed8"/>
    ${[0, 1, 2].map((i) => `<rect x="${x - 19}" y="${y - 31 + i * 10}" width="${38 - i * 9}" height="5" rx="2.5" fill="${["#38bdf8","#4ade80","#facc15"][i]}"/>`).join("")}
    ${poly([[x - 36, y + 8], [x - 28, y], [x + 36, y], [x + 28, y + 8]], color)}</g>`;
}

/* ================= personagens ================= */
function hairBack(a) {
  if (a.hairStyle !== "long") return "";
  return `<path d="M-27 -108 Q-34 -52 -26 -30 L26 -30 Q34 -52 27 -108 Q0 -128 -27 -108Z" fill="${a.hair}" stroke="${OUT}" stroke-width="3"/>`;
}
function hairTop(a) {
  const h = a.hair;
  switch (a.hairStyle) {
    case "curly":
      return [[-20,-112,13],[-7,-121,14],[8,-121,14],[20,-111,13],[-14,-104,11],[14,-104,11],[0,-126,12]]
        .map(([x,y,r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${h}" stroke="${OUT}" stroke-width="2.6"/>`).join("") +
        `<circle cx="-9" cy="-118" r="4" fill="#ffffff" opacity=".22"/><circle cx="12" cy="-114" r="3.4" fill="#ffffff" opacity=".2"/>`;
    case "long":
      return `<path d="M-28 -104 Q-28 -130 0 -131 Q28 -130 28 -104 Q16 -118 0 -117 Q-16 -118 -28 -104Z" fill="${h}" stroke="${OUT}" stroke-width="3"/>
        <path d="M-28 -104 Q-31 -70 -25 -46 L-14 -46 Q-19 -78 -17 -106Z" fill="${h}" stroke="${OUT}" stroke-width="2.6"/>
        <path d="M28 -104 Q31 -70 25 -46 L14 -46 Q19 -78 17 -106Z" fill="${h}" stroke="${OUT}" stroke-width="2.6"/>`;
    case "spiky":
      return `<path d="M-27 -102 L-24 -128 L-12 -112 L-5 -134 L4 -114 L14 -132 L19 -112 L28 -124 L27 -100 Q0 -116 -27 -102Z" fill="${h}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`;
    case "bun":
      return `<circle cx="0" cy="-128" r="13" fill="${h}" stroke="${OUT}" stroke-width="3"/>
        <path d="M-28 -102 Q-27 -128 0 -129 Q27 -128 28 -102 Q14 -115 0 -114 Q-14 -115 -28 -102Z" fill="${h}" stroke="${OUT}" stroke-width="3"/>`;
    case "cap":
      return `<path d="M-29 -104 Q-27 -130 0 -131 Q27 -130 29 -104 L29 -99 L-29 -99Z" fill="${a.color}" stroke="${OUT}" stroke-width="3"/>
        <path d="M14 -101 Q40 -104 44 -94 Q28 -88 14 -93Z" fill="${shade(a.color,0.75)}" stroke="${OUT}" stroke-width="2.8"/>
        <circle cx="0" cy="-130" r="5" fill="${shade(a.color,0.7)}" stroke="${OUT}" stroke-width="2.2"/>`;
    default: // short
      return `<path d="M-28 -101 Q-28 -129 1 -130 Q29 -128 28 -100 Q18 -114 2 -113 Q-17 -114 -28 -101Z" fill="${h}" stroke="${OUT}" stroke-width="3"/>
        <path d="M-18 -118 Q0 -126 18 -117" stroke="#ffffff" stroke-width="4" fill="none" opacity=".18" stroke-linecap="round"/>`;
  }
}
function face(a, mood) {
  const glasses = ["arquiteto","revisor","seguranca"].includes(a.id)
    ? `<g stroke="#1f2937" stroke-width="3" fill="rgba(186,230,253,.28)">
         <circle cx="-11" cy="-88" r="10.5"/><circle cx="12" cy="-88" r="10.5"/>
         <line x1="-1" y1="-90" x2="2" y2="-90"/></g>` : "";
  const brows = mood === "bloqueado"
    ? `<path d="M-19 -101 L-5 -96 M20 -101 L6 -96" stroke="#3f2a1a" stroke-width="3.4" stroke-linecap="round"/>`
    : `<path d="M-18 -100 Q-11 -104 -4 -100 M5 -100 Q12 -104 19 -100" stroke="#3f2a1a" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  const mouth = mood === "bloqueado"
    ? `<path d="M-6 -66 Q0 -71 7 -66" stroke="#7c2d12" stroke-width="3.4" fill="none" stroke-linecap="round"/>`
    : mood === "concluido"
    ? `<path d="M-9 -70 Q0 -58 10 -70 Q0 -64 -9 -70Z" fill="#7c2d12" stroke="${OUT}" stroke-width="2.2"/>`
    : `<path d="M-7 -69 Q0 -62 8 -69" stroke="#7c2d12" stroke-width="3.4" fill="none" stroke-linecap="round"/>`;
  const sweat = mood === "bloqueado"
    ? `<path d="M34 -104 q6 10 0 15 q-6 -5 0 -15Z" fill="#38bdf8" stroke="${OUT}" stroke-width="2"/>
       <path d="M-36 -96 q6 10 0 15 q-6 -5 0 -15Z" fill="#38bdf8" stroke="${OUT}" stroke-width="2"/>` : "";
  return `
    <circle cx="-28" cy="-86" r="7" fill="${a.skin}" stroke="${OUT}" stroke-width="2.6"/>
    <circle cx="28" cy="-86" r="7" fill="${a.skin}" stroke="${OUT}" stroke-width="2.6"/>
    <ellipse cx="0" cy="-86" rx="29" ry="31" fill="${a.skin}" stroke="${OUT}" stroke-width="3.2"/>
    <ellipse cx="-17" cy="-72" rx="7.5" ry="4.6" fill="#f9a8d4" opacity=".75"/>
    <ellipse cx="18" cy="-72" rx="7.5" ry="4.6" fill="#f9a8d4" opacity=".75"/>
    ${brows}
    <ellipse cx="-11" cy="-87" rx="5.6" ry="7" fill="#fff"/><ellipse cx="12" cy="-87" rx="5.6" ry="7" fill="#fff"/>
    <circle cx="-10.4" cy="-86" r="3.4" fill="#1f2937"/><circle cx="12.6" cy="-86" r="3.4" fill="#1f2937"/>
    <circle cx="-11.6" cy="-88.4" r="1.4" fill="#fff"/><circle cx="11.4" cy="-88.4" r="1.4" fill="#fff"/>
    <path d="M1 -80 q3 4 0 7" stroke="#b45309" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".7"/>
    ${mouth}${glasses}${sweat}`;
}
function arms(a, pose) {
  const c = a.color, cd = shade(c, 0.72), skin = a.skin;
  const sleeve = (d, fill) => `<path d="${d}" fill="${fill}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`;
  const hand = (x, y) => `<circle cx="${x}" cy="${y}" r="7.5" fill="${skin}" stroke="${OUT}" stroke-width="2.6"/>`;
  switch (pose) {
    case "trabalhando":
      return `<g class="arm-type-l">${sleeve("M-24 -52 Q-44 -34 -38 -12 L-24 -8 Q-26 -30 -16 -44Z", cd)}${hand(-31,-9)}</g>
              <g class="arm-type-r">${sleeve("M24 -52 Q44 -34 38 -12 L24 -8 Q26 -30 16 -44Z", c)}${hand(31,-9)}</g>`;
    case "aguardando": // segurando papel
      return `${sleeve("M-24 -52 Q-42 -30 -26 -16 L-14 -24 Q-20 -38 -15 -47Z", cd)}
              ${sleeve("M24 -52 Q42 -30 26 -16 L14 -24 Q20 -38 15 -47Z", c)}
              <g transform="rotate(-4 0 -34)"><rect x="-21" y="-56" width="42" height="46" rx="4" fill="#fff" stroke="${OUT}" stroke-width="2.8"/>
              ${[0,1,2,3].map(i=>`<rect x="-14" y="${-46+i*10}" width="${28-(i%2)*8}" height="5" rx="2.5" fill="#94a3b8"/>`).join("")}
              <path d="M-14 -18 l5 5 l9 -10" stroke="#22c55e" stroke-width="3.6" fill="none" stroke-linecap="round"/></g>
              ${hand(-23,-18)}${hand(23,-18)}`;
    case "concluido": // braços erguidos
      return `${sleeve("M-22 -54 Q-46 -78 -44 -104 L-30 -108 Q-28 -82 -13 -64Z", cd)}${hand(-39,-110)}
              ${sleeve("M22 -54 Q46 -78 44 -104 L30 -108 Q28 -82 13 -64Z", c)}${hand(39,-110)}`;
    case "bloqueado": // mãos na cabeça
      return `${sleeve("M-22 -54 Q-48 -72 -40 -100 L-26 -102 Q-28 -78 -12 -63Z", cd)}${hand(-33,-104)}
              ${sleeve("M22 -54 Q48 -72 40 -100 L26 -102 Q28 -78 12 -63Z", c)}${hand(33,-104)}`;
    case "laptop": // em pe com laptop
      return `${sleeve("M-24 -52 Q-42 -30 -26 -16 L-14 -24 Q-20 -38 -15 -47Z", cd)}
              ${sleeve("M24 -52 Q42 -30 26 -16 L14 -24 Q20 -38 15 -47Z", c)}
              ${laptop(0, -6)}
              ${hand(-25,-14)}${hand(25,-14)}`;
    case "cafe": // xícara numa mão
      return `${sleeve("M-24 -52 Q-40 -28 -34 -4 L-21 -2 Q-24 -26 -15 -45Z", cd)}${hand(-28,0)}
              ${sleeve("M24 -52 Q42 -36 34 -18 L20 -22 Q24 -38 15 -47Z", c)}${hand(29,-17)}
              ${mug(31,-24,"#f8fafc",0.95)}`;
    case "andando": // braços balançando, alternando com as pernas
      return `<g class="arm-walk-l">${sleeve("M-24 -52 Q-40 -26 -35 2 L-21 4 Q-23 -24 -15 -45Z", cd)}${hand(-28,6)}</g>
              <g class="arm-walk-r">${sleeve("M24 -52 Q40 -26 35 2 L21 4 Q23 -24 15 -45Z", c)}${hand(28,6)}</g>`;
    default: // livre, braços soltos
      return `${sleeve("M-24 -52 Q-40 -26 -35 2 L-21 4 Q-23 -24 -15 -45Z", cd)}${hand(-28,6)}
              ${sleeve("M24 -52 Q40 -26 35 2 L21 4 Q23 -24 15 -45Z", c)}${hand(28,6)}`;
  }
}
function character(a, pose, sitting = false) {
  const pants = ["#334155","#1e3a5f","#3f3f46","#513b2e"][a.id.length % 4];
  const legs = pose === "andando"
    ? `<g class="leg-walk-l"><path d="M-21 -16 L-4 -16 L-5 26 L-20 26Z" fill="${pants}" stroke="${OUT}" stroke-width="3"/>
       <ellipse cx="-15" cy="31" rx="15" ry="7.5" fill="#f8fafc" stroke="${OUT}" stroke-width="2.8"/>
       <path d="M-28 29 h26" stroke="${a.color}" stroke-width="4.4"/></g>
       <g class="leg-walk-r"><path d="M5 -16 L22 -16 L21 26 L6 26Z" fill="${shade(pants,1.18)}" stroke="${OUT}" stroke-width="3"/>
       <ellipse cx="16" cy="31" rx="15" ry="7.5" fill="#f8fafc" stroke="${OUT}" stroke-width="2.8"/>
       <path d="M3 29 h26" stroke="${a.color}" stroke-width="4.4"/></g>`
    : sitting
    ? `<path d="M-24 -14 L-6 -14 L-4 8 L-22 10Z" fill="${pants}" stroke="${OUT}" stroke-width="3"/>
       <path d="M6 -14 L24 -14 L24 10 L6 8Z" fill="${shade(pants,1.18)}" stroke="${OUT}" stroke-width="3"/>
       <ellipse cx="-17" cy="15" rx="14" ry="7" fill="#f8fafc" stroke="${OUT}" stroke-width="2.8"/>
       <ellipse cx="18" cy="15" rx="14" ry="7" fill="#f8fafc" stroke="${OUT}" stroke-width="2.8"/>
       <path d="M-29 13 h24 M5 13 h25" stroke="${a.color}" stroke-width="4"/>`
    : `<path d="M-21 -16 L-4 -16 L-5 26 L-20 26Z" fill="${pants}" stroke="${OUT}" stroke-width="3"/>
       <path d="M5 -16 L22 -16 L21 26 L6 26Z" fill="${shade(pants,1.18)}" stroke="${OUT}" stroke-width="3"/>
       <ellipse cx="-15" cy="31" rx="15" ry="7.5" fill="#f8fafc" stroke="${OUT}" stroke-width="2.8"/>
       <ellipse cx="16" cy="31" rx="15" ry="7.5" fill="#f8fafc" stroke="${OUT}" stroke-width="2.8"/>
       <path d="M-28 29 h26 M3 29 h26" stroke="${a.color}" stroke-width="4.4"/>`;
  const headphones = ["front-end","back-end","tempo-real"].includes(a.id) && pose === "trabalhando"
    ? `<path d="M-31 -92 Q-30 -124 0 -125 Q30 -124 31 -92" fill="none" stroke="#1f2937" stroke-width="7"/>
       <rect x="-39" y="-98" width="15" height="26" rx="7" fill="#2563eb" stroke="${OUT}" stroke-width="2.8"/>
       <rect x="24" y="-98" width="15" height="26" rx="7" fill="#2563eb" stroke="${OUT}" stroke-width="2.8"/>` : "";
  return `<g class="char-body">
    ${hairBack(a)}
    ${legs}
    <path d="M-27 -58 Q-29 -16 -20 -10 L20 -10 Q29 -16 27 -58 Q14 -68 0 -68 Q-14 -68 -27 -58Z" fill="${a.color}" stroke="${OUT}" stroke-width="3.2"/>
    <path d="M8 -67 Q27 -63 27 -58 Q29 -16 20 -10 L8 -10Z" fill="${shade(a.color,0.82)}" opacity=".65"/>
    <path d="M-13 -66 Q0 -58 13 -66 L10 -52 Q0 -57 -10 -52Z" fill="${shade(a.color,0.78)}" stroke="${OUT}" stroke-width="2.4"/>
    <line x1="0" y1="-54" x2="0" y2="-14" stroke="${shade(a.color,0.62)}" stroke-width="3.4"/>
    <path d="M-16 -26 h32 l-4 13 h-24Z" fill="${shade(a.color,0.85)}" stroke="${OUT}" stroke-width="2.4"/>
    ${arms(a, pose)}
    ${face(a, pose)}
    ${hairTop(a)}
    ${headphones}
  </g>`;
}
function balloon(a) {
  const st = a.status;
  let icon = "";
  if (st === "trabalhando")
    icon = `<text x="0" y="9" text-anchor="middle" font-size="25" font-weight="900" fill="#0284c7" font-family="monospace">&lt;/&gt;</text>`;
  else if (st === "aguardando")
    icon = `<circle cx="0" cy="0" r="15" fill="#fff7e0" stroke="#d97706" stroke-width="4.4"/>
      <line x1="0" y1="0" x2="0" y2="-9" stroke="#92400e" stroke-width="4" stroke-linecap="round"/>
      <line x1="0" y1="0" x2="7" y2="3" stroke="#92400e" stroke-width="4" stroke-linecap="round"/>`;
  else if (st === "bloqueado")
    icon = `<text x="0" y="13" text-anchor="middle" font-size="36" font-weight="900" fill="#fff">!</text>`;
  else if (st === "concluido")
    icon = `<path d="M0 -17 L5 -6 L17 -5 L8 3 L11 15 L0 8 L-11 15 L-8 3 L-17 -5 L-5 -6Z" fill="#a855f7" stroke="#7e22ce" stroke-width="2.6" stroke-linejoin="round"/>`;
  else
    icon = `${mug(-2, 12, "#fff", 1.7)}`;
  const fill = st === "bloqueado" ? "#ef4444" : "#ffffff";
  const glow = st === "bloqueado"
    ? `<circle class="alert-glow" cx="0" cy="-6" r="44" fill="#ef4444"/>` : "";
  const sparkles = st === "concluido"
    ? [[-46,-26],[44,-34],[-38,14],[42,8]].map(([x,y],i) =>
      `<path class="sparkle-star" style="animation-delay:${i*0.22}s" d="M${x} ${y-10} L${x+3} ${y-3} L${x+10} ${y} L${x+3} ${y+3} L${x} ${y+10} L${x-3} ${y+3} L${x-10} ${y} L${x-3} ${y-3}Z" fill="#facc15" stroke="#d97706" stroke-width="1.8"/>`).join("") : "";
  return `<g transform="translate(34 -168)"><g class="balloon">${glow}${sparkles}
    <path d="M-8 24 L-16 42 L8 26Z" fill="${fill}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
    <rect x="-31" y="-27" width="62" height="54" rx="17" fill="${fill}" stroke="${OUT}" stroke-width="3.4"/>
    ${icon}</g></g>`;
}
function namePlate(a, y = 52) {
  const label = SHORT[a.id] || a.name;
  const w = Math.max(86, label.length * 8.6 + 30);
  return `<g transform="translate(0 ${y})">
    <rect x="${-w/2}" y="-14" width="${w}" height="27" rx="13.5" fill="#0d1847" stroke="#33499e" stroke-width="2.4" opacity=".94"/>
    <circle cx="${-w/2 + 15}" cy="0" r="6" fill="${STATUSES[a.status].color}"/>
    <text x="7" y="5.5" text-anchor="middle" font-size="15.5" font-weight="800" fill="#fff">${esc(label)}</text></g>`;
}
function agentGroup(a, x, y, pose, sitting = false, scale = 1, plateY = 56, hidePlate = false) {
  const walking = pose === "andando";
  return `<g class="agent pose-${a.status}${walking ? " walking" : ""}" data-agent="${a.id}" data-sort="${y + 36}"
      transform="translate(${x} ${y}) scale(${scale})"
      tabindex="0" role="button" aria-label="${esc(a.name)} — ${esc(STATUSES[a.status].label)}">
    <title>${esc(a.name)} — ${esc(STATUSES[a.status].label)}${a.task ? ": " + esc(a.task) : ""}</title>
    <ellipse class="focus-ring" opacity="0" cx="0" cy="34" rx="58" ry="17" fill="none" stroke="#22d3ee" stroke-width="4" stroke-dasharray="9 7"/>
    ${shadow(0, 36, 42)}
    <g class="char-flip" transform="scale(${facing[a.id] || 1} 1)">${character(a, pose, sitting)}</g>
    ${balloon(a)}
    ${hidePlate ? "" : namePlate(a, plateY)}
  </g>`;
}

/* ================= cena ================= */
const ROOMS = {
  dev:   { floor: [[70,330],[330,180],[840,180],[840,548],[70,548]], base:"#2f5fd0", alt:"#386bd9", grid:"#23479c" },
  qa:    { floor: [[840,180],[1350,180],[1610,330],[1610,548],[840,548]], base:"#9a7bd8", alt:"#a98ae0", grid:"#7a5cbd" },
  meet:  { floor: [[70,646],[840,646],[840,1040],[330,1040],[70,900]], base:"#d99a5b", alt:"#e2a668", grid:"#b57a3e" },
  cafe:  { floor: [[840,646],[1610,646],[1610,900],[1350,1040],[840,1040]], base:"#cd784c", alt:"#d9875c", grid:"#a95a36" },
};
function floorTexture(id, room) {
  const xs = room.floor.map(p=>p[0]), ys = room.floor.map(p=>p[1]);
  const x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys);
  let lines = "";
  for (let x = x0 - 400; x < x1 + 400; x += 62)
    lines += `<line x1="${x}" y1="${y1}" x2="${x + (y1-y0)*1.6}" y2="${y0}" stroke="${room.grid}" stroke-width="3" opacity=".55"/>`;
  for (let x = x0 - 400; x < x1 + 400; x += 62)
    lines += `<line x1="${x}" y1="${y0}" x2="${x + (y1-y0)*1.6}" y2="${y1}" stroke="${room.grid}" stroke-width="3" opacity=".4"/>`;
  let speck = "";
  for (let i = 0; i < 90; i++) {
    const x = x0 + ((i * 173) % (x1 - x0)), y = y0 + ((i * 97) % (y1 - y0));
    speck += `<rect x="${x}" y="${y}" width="7" height="4" rx="2" fill="${room.alt}" opacity=".8"/>`;
  }
  return `<clipPath id="clip-${id}"><polygon points="${P(room.floor)}"/></clipPath>
    ${poly(room.floor, room.base)}
    <g clip-path="url(#clip-${id})">${lines}${speck}
      <polygon points="${P(room.floor)}" fill="none" stroke="${OUT}" stroke-width="4"/></g>`;
}
function sign(x, y, w, h, bg, icon, text, font = 33) {
  return `<g>
    <rect x="${x+5}" y="${y+7}" width="${w}" height="${h}" rx="13" fill="#0a1030" opacity=".35"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="13" fill="${bg}" stroke="${OUT}" stroke-width="3.6"/>
    <rect x="${x+7}" y="${y+7}" width="${w-14}" height="${h-14}" rx="9" fill="none" stroke="#ffffff" stroke-width="2.4" opacity=".4"/>
    <circle cx="${x+17}" cy="${y+16}" r="4" fill="#e2e8f0"/><circle cx="${x+w-17}" cy="${y+16}" r="4" fill="#e2e8f0"/>
    ${signIcon(icon, x+44, y+h/2)}
    <text x="${x+w/2+26}" y="${y+h/2+font*0.36}" text-anchor="middle" font-size="${font}" font-weight="900" letter-spacing="1.5" fill="#ffffff" style="text-shadow:none">${text}</text>
  </g>`;
}
function signIcon(icon, cx, cy) {
  if (icon === "search") return `<circle cx="${cx-4}" cy="${cy-5}" r="13" fill="none" stroke="#fde68a" stroke-width="6"/>
    <line x1="${cx+6}" y1="${cy+5}" x2="${cx+19}" y2="${cy+19}" stroke="#fde68a" stroke-width="7" stroke-linecap="round"/>`;
  if (icon === "people") return `<circle cx="${cx-11}" cy="${cy-8}" r="9" fill="#fde68a"/><circle cx="${cx+12}" cy="${cy-8}" r="9" fill="#fff"/>
    <path d="M${cx-24} ${cy+18} Q${cx-11} ${cy+2} ${cx+2} ${cy+18}Z" fill="#fde68a"/>
    <path d="M${cx-1} ${cy+18} Q${cx+12} ${cy+2} ${cx+25} ${cy+18}Z" fill="#fff"/>`;
  if (icon === "cup") return `<g transform="translate(${cx} ${cy+4})">${mug(0, 12, "#fff", 1.55)}</g>`;
  return `<text x="${cx}" y="${cy+12}" text-anchor="middle" font-size="32" font-weight="900" fill="#7dd3fc" font-family="monospace">${icon}</text>`;
}
function rug(pts, fill, border) {
  const cx = pts.reduce((s,p)=>s+p[0],0)/pts.length, cy = pts.reduce((s,p)=>s+p[1],0)/pts.length;
  const inner = pts.map(([x,y]) => [cx+(x-cx)*0.84, cy+(y-cy)*0.8]);
  return `${poly(pts, fill)}${poly(inner, border, 'opacity=".55"')}`;
}
function beanbag(x, y, color = "#2563eb") {
  return `${shadow(x, y+30, 58)}<ellipse cx="${x}" cy="${y}" rx="44" ry="30" fill="${color}" stroke="${OUT}" stroke-width="3.4"/>
    <ellipse cx="${x-6}" cy="${y-10}" rx="27" ry="16" fill="${shade(color,1.3)}"/>
    <path d="M${x-38} ${y+8} Q${x} ${y+26} ${x+40} ${y+6}" stroke="${shade(color,0.7)}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
}
function boxes(x, y) {
  return `${shadow(x+40, y+52, 62)}${isoBox(x, y, 86, 52, 46, "#d9a066", "#b57a44", "#96622f")}
    ${isoBox(x+22, y-44, 66, 42, 40, "#e8b07d", "#c98a52", "#a96f3c")}
    <line x1="${x+55}" y1="${y-44}" x2="${x+55}" y2="${y-4}" stroke="#96622f" stroke-width="5"/>`;
}
function testTubes(x, y) {
  const cols = ["#ec4899","#22d3ee","#a3e635","#facc15"];
  return `<rect x="${x}" y="${y}" width="118" height="14" rx="5" fill="#7c4a2d" stroke="${OUT}" stroke-width="2.8"/>` +
    cols.map((c,i) => `<g><rect x="${x+12+i*27}" y="${y-46}" width="16" height="48" rx="7" fill="#e0f2fe" stroke="${OUT}" stroke-width="2.6"/>
      <rect x="${x+15+i*27}" y="${y-26-(i%3)*6}" width="10" height="${24+(i%3)*6}" rx="4" fill="${c}"/>
      <circle cx="${x+20+i*27}" cy="${y-38}" r="3" fill="#fff" opacity=".85"/></g>`).join("");
}
function sofa(x, y, w = 340) {
  // x,y = centro da base
  return `${shadow(x, y+58, w*0.56)}
    <rect x="${x-w/2}" y="${y-92}" width="${w}" height="104" rx="30" fill="#0f766e" stroke="${OUT}" stroke-width="3.6"/>
    ${[-1,0,1].map(i=>`<rect x="${x+i*(w/3)-w/6+9}" y="${y-80}" width="${w/3-18}" height="76" rx="20" fill="#14b8a6" stroke="${OUT}" stroke-width="2.6"/>`).join("")}
    <rect x="${x-w/2-26}" y="${y-52}" width="58" height="104" rx="24" fill="#0d9488" stroke="${OUT}" stroke-width="3.4"/>
    <rect x="${x+w/2-32}" y="${y-52}" width="58" height="104" rx="24" fill="#0d9488" stroke="${OUT}" stroke-width="3.4"/>
    <rect x="${x-w/2+22}" y="${y-8}" width="${w-44}" height="48" rx="18" fill="#2dd4bf" stroke="${OUT}" stroke-width="3"/>
    <line x1="${x}" y1="${y-6}" x2="${x}" y2="${y+38}" stroke="#0f766e" stroke-width="5"/>
    <rect x="${x-w/2+34}" y="${y-44}" width="52" height="52" rx="13" fill="#f59e0b" stroke="${OUT}" stroke-width="2.8" transform="rotate(-8 ${x-w/2+60} ${y-18})"/>
    <rect x="${x+w/2-86}" y="${y-44}" width="52" height="52" rx="13" fill="#fb923c" stroke="${OUT}" stroke-width="2.8" transform="rotate(8 ${x+w/2-60} ${y-18})"/>
    <rect x="${x-w/2+16}" y="${y+48}" width="16" height="20" fill="#5b3a1e"/><rect x="${x+w/2-32}" y="${y+48}" width="16" height="20" fill="#5b3a1e"/>`;
}
function coffeeCounter(x, y, w = 330) {
  let jars = "";
  for (let i = 0; i < 5; i++)
    jars += `<g><rect x="${x+150+i*34}" y="${y-34}" width="26" height="34" rx="6" fill="${["#f59e0b","#92400e","#d97706","#78350f","#b45309"][i]}" stroke="${OUT}" stroke-width="2.4"/>
      <rect x="${x+152+i*34}" y="${y-42}" width="22" height="10" rx="4" fill="#5b3a1e" stroke="${OUT}" stroke-width="2"/></g>`;
  return `${shadow(x+w/2, y+96, w*0.56)}
    <rect x="${x+8}" y="${y-118}" width="${w-16}" height="13" rx="6" fill="#7c4a2d" stroke="${OUT}" stroke-width="2.8"/>
    ${[0,1,2,3].map(i=>mug(x+42+i*46, y-118, ["#f8fafc","#fda4af","#7dd3fc","#fde68a"][i], 0.95)).join("")}
    <rect x="${x+w-86}" y="${y-152}" width="62" height="36" rx="7" fill="#92400e" stroke="${OUT}" stroke-width="2.8"/>
    <circle cx="${x+w-66}" cy="${y-134}" r="11" fill="#451a03" stroke="#fbbf24" stroke-width="3"/>
    <rect x="${x+w-44}" y="${y-142}" width="16" height="16" rx="3" fill="#fbbf24"/>
    ${isoBox(x, y, w, 58, 82, "#e7c9a3", "#c9a06c", "#a97f4c")}
    <g><rect x="${x+26}" y="${y-72}" width="74" height="72" rx="11" fill="#1f2937" stroke="${OUT}" stroke-width="3.2"/>
      <rect x="${x+38}" y="${y-60}" width="50" height="24" rx="6" fill="#374151"/>
      <circle cx="${x+52}" cy="${y-48}" r="6" fill="#ef4444"/><circle cx="${x+74}" cy="${y-48}" r="6" fill="#4ade80"/>
      <rect x="${x+50}" y="${y-30}" width="26" height="9" rx="4" fill="#9ca3af"/>
      ${mug(x+63, y-2, "#fff", 1)}</g>
    ${jars}
    ${[0,1,2].map(i=>`<rect x="${x+34+i*104}" y="${y+44}" width="76" height="34" rx="6" fill="#b57a44" stroke="${OUT}" stroke-width="2.4"/>
      <circle cx="${x+72+i*104}" cy="${y+61}" r="4.4" fill="#5b3a1e"/>`).join("")}`;
}
function fridge(x, y) {
  return `${shadow(x, y+104, 58)}
    <rect x="${x-50}" y="${y-108}" width="100" height="210" rx="14" fill="#e8eef4" stroke="${OUT}" stroke-width="3.6"/>
    <line x1="${x-50}" y1="${y-34}" x2="${x+50}" y2="${y-34}" stroke="${OUT}" stroke-width="3.4"/>
    <rect x="${x+34}" y="${y-92}" width="8" height="42" rx="4" fill="#94a3b8"/>
    <rect x="${x+34}" y="${y-18}" width="8" height="52" rx="4" fill="#94a3b8"/>
    <rect x="${x-36}" y="${y-92}" width="30" height="30" rx="4" fill="#f9a8d4" stroke="${OUT}" stroke-width="2.2" transform="rotate(-6 ${x-21} ${y-77})"/>
    <rect x="${x-6}" y="${y-70}" width="26" height="26" rx="4" fill="#fde68a" stroke="${OUT}" stroke-width="2.2" transform="rotate(5 ${x+7} ${y-57})"/>
    <rect x="${x-34}" y="${y+6}" width="28" height="28" rx="4" fill="#86efac" stroke="${OUT}" stroke-width="2.2" transform="rotate(4 ${x-20} ${y+20})"/>
    <circle cx="${x+18}" cy="${y+52}" r="7" fill="#ef4444" stroke="${OUT}" stroke-width="2"/>
    <circle cx="${x-16}" cy="${y+70}" r="7" fill="#3b82f6" stroke="${OUT}" stroke-width="2"/>`;
}
function meetTable(x, y) {
  return `${shadow(x, y+86, 252)}
    <path d="M${x-150} ${y+34} L${x-128} ${y+92} L${x-96} ${y+92} L${x-104} ${y+40}Z" fill="#8a5a30" stroke="${OUT}" stroke-width="3"/>
    <path d="M${x+150} ${y+34} L${x+128} ${y+92} L${x+96} ${y+92} L${x+104} ${y+40}Z" fill="#8a5a30" stroke="${OUT}" stroke-width="3"/>
    <ellipse cx="${x}" cy="${y+22}" rx="242" ry="80" fill="#a96f3c" stroke="${OUT}" stroke-width="3.6"/>
    <ellipse cx="${x}" cy="${y+8}" rx="242" ry="80" fill="#d99a5b" stroke="${OUT}" stroke-width="3.6"/>
    <ellipse cx="${x}" cy="${y+2}" rx="206" ry="62" fill="#e8b07d"/>
    ${laptop(x-128, y+16)}${laptop(x+132, y+20, "#475569")}
    ${paperStack(x-38, y+34)}${paperStack(x+52, y-8)}
    ${plant(x+4, y-6, 0.62)}
    ${mug(x-196, y+30, "#fff", 1)}${mug(x+198, y+34, "#fda4af", 1)}`;
}
function deskFront(x, y, screen, glyph = "") {
  // frente da mesa: fica na frente do agente sentado (profundidade)
  return `<g>
    ${deskTop(x, y)}
    ${monitor(x - 18, y - 4, 104, screen, glyph)}
    ${keyboard(x + 44, y + 8)}
    ${mug(x + 82, y + 2, "#f8fafc", 0.9)}
    ${paperStack(x - 82, y + 12)}
  </g>`;
}

const SLOTS = {
  trabalhando: [ // mesas: fileira de tras e da frente, longe da parede
    {x:208,y:356,desk:1},{x:452,y:346,desk:1},{x:662,y:356,desk:1},
    {x:300,y:492,desk:1},{x:545,y:482,desk:1},{x:715,y:492,desk:1},
  ],
  aguardando: [ // em pe no piso livre, na frente das mesas de QA
    {x:965,y:442},{x:1195,y:422},{x:1425,y:442},
    {x:1035,y:512},{x:1285,y:502},{x:1505,y:512},
  ],
  bloqueado: [ // ao redor da mesa de reuniao
    {x:252,y:872},{x:668,y:872},{x:330,y:982,sitting:1},
    {x:588,y:982,sitting:1},{x:458,y:998,sitting:1},
  ],
  concluido: [ // comemorando no piso do Cafe
    {x:968,y:985},{x:1088,y:842},{x:1508,y:852},{x:928,y:848},
  ],
  livre: [ // sofa alinhado + em pe com cafe
    {x:1272,y:916,sitting:1,pose:"cafe"},{x:1412,y:916,sitting:1,pose:"cafe"},
    {x:945,y:820,pose:"cafe"},{x:1185,y:985,pose:"cafe"},
    {x:920,y:972,pose:"cafe"},{x:1182,y:988,pose:"cafe"},{x:1532,y:972,pose:"cafe"},
  ],
};
/* Grade de lotacao: pior caso (14 agentes numa sala so). Pontos fixos sobre o
   piso, fileiras desencontradas para o balao nao cobrir o vizinho. */
function gridSlots(x0, rowsY, step = 104, cols = 7) {
  const out = [];
  rowsY.forEach((y, r) => {
    for (let c = 0; c < cols; c++)
      out.push({ x: x0 + c * step + (r % 2) * (step / 2), y, scale: 0.82 });
  });
  return out;
}
const GRIDS = {
  trabalhando: gridSlots(150, [392, 512]),
  aguardando:  gridSlots(920, [392, 512]),
  bloqueado:   gridSlots(150, [862, 992]),
  cafe:        gridSlots(920, [862, 992]),
};
const GRID_LIMIT = { trabalhando: 6, aguardando: 6, bloqueado: 5, cafe: 7 };

let prevSlots = {}; // id -> chave do lugar ocupado (estabilidade: so anda quem muda)
function computeLayout() {
  const byStatus = {};
  for (const a of agents) (byStatus[a.status] = byStatus[a.status] || []).push(a);
  const cafeList = [...(byStatus.concluido || []), ...(byStatus.livre || [])];
  const gridMode = {
    trabalhando: (byStatus.trabalhando || []).length > GRID_LIMIT.trabalhando,
    aguardando: (byStatus.aguardando || []).length > GRID_LIMIT.aguardando,
    bloqueado: (byStatus.bloqueado || []).length > GRID_LIMIT.bloqueado,
    cafe: cafeList.length > GRID_LIMIT.cafe,
  };
  // pools de lugares por sala; cada lugar tem chave estavel
  const pools = {};
  for (const cat of ["trabalhando", "aguardando", "bloqueado"]) {
    pools[cat] = gridMode[cat]
      ? GRIDS[cat].map((g, i) => ({ key: `grid:${cat}:${i}`, x: g.x, y: g.y, scale: g.scale,
          sitting: false, pose: cat === "trabalhando" ? "laptop" : cat, desk: null }))
      : SLOTS[cat].map((sl, i) => sl.desk
          ? { key: `${cat}:${i}`, x: sl.x - 6, y: sl.y - 16, scale: 0.96, sitting: true,
              pose: "trabalhando", desk: { x: sl.x, y: sl.y }, plateY: 60 }
          : { key: `${cat}:${i}`, x: sl.x, y: sl.y, scale: sl.scale || 1,
              sitting: !!sl.sitting, pose: sl.pose || cat, desk: null,
              plateY: sl.sitting ? 44 : 56 });
  }
  pools.cafe = gridMode.cafe
    ? GRIDS.cafe.map((g, i) => ({ key: `grid:cafe:${i}`, x: g.x, y: g.y, scale: g.scale,
        sitting: false, pose: null, desk: null }))
    : [
        ...SLOTS.concluido.map((sl, i) => ({ key: `cafe:c${i}`, x: sl.x, y: sl.y,
          scale: sl.scale || 1, sitting: !!sl.sitting, pose: "concluido", desk: null,
          plateY: 56, prefer: "concluido" })),
        ...SLOTS.livre.map((sl, i) => ({ key: `cafe:l${i}`, x: sl.x, y: sl.y,
          scale: sl.scale || 1, sitting: !!sl.sitting, pose: sl.pose || "cafe", desk: null,
          plateY: sl.sitting ? 44 : 56, prefer: "livre" })),
      ];
  const categories = {
    trabalhando: byStatus.trabalhando || [],
    aguardando: byStatus.aguardando || [],
    bloqueado: byStatus.bloqueado || [],
    cafe: cafeList,
  };
  const map = {}, nextSlots = {};
  for (const [cat, list] of Object.entries(categories)) {
    const pool = pools[cat], taken = new Set(), assigned = new Map();
    // 1) quem ja estava num lugar desta sala mantem o lugar
    for (const a of list) {
      const spot = pool.find((sp) => sp.key === prevSlots[a.id] && !taken.has(sp.key));
      if (spot) { assigned.set(a.id, spot); taken.add(spot.key); }
    }
    // 2) recem-chegados pegam lugar livre (preferindo o da sua pose no Cafe)
    for (const a of list) {
      if (assigned.has(a.id)) continue;
      const spot = pool.find((sp) => !taken.has(sp.key) && (!sp.prefer || sp.prefer === a.status))
        || pool.find((sp) => !taken.has(sp.key));
      if (spot) { assigned.set(a.id, spot); taken.add(spot.key); }
    }
    for (const a of list) {
      const spot = assigned.get(a.id);
      if (!spot) continue;
      nextSlots[a.id] = spot.key;
      map[a.id] = { ...spot,
        pose: cat === "cafe" && gridMode.cafe
          ? (a.status === "concluido" ? "concluido" : "cafe") : spot.pose };
    }
  }
  prevSlots = nextSlots;
  return { map, gridMode };
}

function sceneSVG() {
  const { map, gridMode } = computeLayout();
  layout = map;
  const entities = []; // {y, svg} ordenado por profundidade
  for (const a of agents) {
    const t = map[a.id];
    const pos = positions[a.id] || { x: t.x, y: t.y };
    const walking = !!walks[a.id];
    if (t.desk) {
      entities.push({ y: t.desk.y + 2, svg: `<g data-sort="${t.desk.y + 2}">${chair(t.desk.x + 108, t.desk.y + 6, "#2b3a55")}</g>` });
      entities.push({ y: t.desk.y + 42, svg: `<g data-sort="${t.desk.y + 42}">${deskFront(t.desk.x, t.desk.y, "#1e3a8a")}</g>` });
    }
    entities.push({ y: pos.y + 36, svg: agentGroup(a, pos.x, pos.y,
      walking ? "andando" : t.pose, walking ? false : t.sitting,
      t.scale || 1, t.plateY || 56) });
  }
  // mesas vazias de QA atrás de quem aguarda (cenário)
  if (!gridMode.aguardando) {
    const qaDesks = [[1062,352],[1292,342],[1502,356]].map(([x,y]) =>
      `<g>${chair(x+104,y+8,"#4c3a6e")}${deskTop(x,y,186)}${monitor(x-14,y-4,98,"#3b0764","✕")}${keyboard(x+42,y+8)}${mug(x+78,y+2,"#fda4af",0.9)}</g>`).join("");
    entities.push({ y: 394, svg: `<g data-sort="394">${qaDesks}</g>` });
  }
  if (gridMode.trabalhando) { // mesas vazias atras da grade
    const devDesks = [[240,330],[470,322],[690,330]].map(([x,y]) =>
      `<g>${chair(x+104,y+8,"#2b3a55")}${deskTop(x,y,186)}${monitor(x-14,y-4,98,"#1e3a8a")}${keyboard(x+42,y+8)}</g>`).join("");
    entities.push({ y: 372, svg: `<g data-sort="372">${devDesks}</g>` });
  }
  if (!gridMode.bloqueado) entities.push({ y: 886, svg: `<g data-sort="886">${meetTable(458, 868)}</g>` });
  entities.sort((p, q) => p.y - q.y);

  return `<svg id="office-svg" viewBox="0 0 1680 1090" width="1680" height="1090" role="img"
      aria-label="Escritório isométrico com quatro salas: Desenvolvimento, Revisão e QA, Reunião e Café">
    <defs>
      <linearGradient id="wallDev" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#e6eefb"/><stop offset="1" stop-color="#bcd2f2"/></linearGradient>
      <linearGradient id="wallQa" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#f1eafd"/><stop offset="1" stop-color="#d9c8f7"/></linearGradient>
      <linearGradient id="wallWarm" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#f7e8d2"/><stop offset="1" stop-color="#ecd3ae"/></linearGradient>
    </defs>

    ${shadow(840, 1072, 760, 34, 0.5)}
    ${poly([[70,900],[330,1040],[1350,1040],[1610,900],[1610,938],[1350,1078],[330,1078],[70,938]], "#101c44")}
    ${poly([[70,330],[70,938],[70,900]], "#16235a")}

    <!-- paredes do fundo -->
    ${poly([[70,330],[70,195],[330,45],[840,45],[840,180],[330,180]], "url(#wallDev)")}
    ${poly([[70,330],[70,195],[330,45],[330,180]], "#a9c2e8")}
    ${poly([[840,45],[1350,45],[1610,195],[1610,330],[1350,180],[840,180]], "url(#wallQa)")}
    ${poly([[1350,45],[1610,195],[1610,330],[1350,180]], "#c9b3f0")}
    ${[86,116,146].map(y=>`<line x1="338" y1="${y}" x2="832" y2="${y}" stroke="#9db9e4" stroke-width="3" opacity=".6"/>
      <line x1="848" y1="${y}" x2="1342" y2="${y}" stroke="#c4aef0" stroke-width="3" opacity=".6"/>`).join("")}

    <!-- pisos de cima -->
    ${floorTexture("dev", ROOMS.dev)}
    ${floorTexture("qa", ROOMS.qa)}
    ${rug([[150,530],[420,442],[760,442],[760,538],[150,538]], "#1d4ed8", "#3b82f6")}
    ${rug([[920,538],[920,448],[1260,448],[1530,530],[1530,538]], "#7c5cbd", "#a78bfa")}

    <!-- parede divisória das salas de baixo -->
    ${poly([[70,646],[70,548],[840,548],[840,646]], "url(#wallWarm)")}
    ${poly([[840,548],[1610,548],[1610,646],[840,646]], "url(#wallWarm)")}
    <rect x="70" y="548" width="1540" height="14" fill="#c9a06c" stroke="${OUT}" stroke-width="3"/>
    ${[584,612].map(y=>`<line x1="78" y1="${y}" x2="1602" y2="${y}" stroke="#dcbd8f" stroke-width="3"/>`).join("")}
    <g><rect x="796" y="556" width="88" height="90" rx="6" fill="#8a5a30" stroke="${OUT}" stroke-width="3.4"/>
      <rect x="808" y="568" width="64" height="34" rx="5" fill="#a96f3c" stroke="${OUT}" stroke-width="2.4"/>
      <rect x="808" y="610" width="64" height="26" rx="5" fill="#a96f3c" stroke="${OUT}" stroke-width="2.4"/>
      <circle cx="868" cy="604" r="5" fill="#fbbf24" stroke="${OUT}" stroke-width="2"/></g>

    <!-- pisos de baixo -->
    ${floorTexture("meet", ROOMS.meet)}
    ${floorTexture("cafe", ROOMS.cafe)}
    ${rug([[920,1020],[1080,922],[1560,922],[1560,1020],[1330,1032]], "#0f766e", "#14b8a6")}

    <!-- divisória central -->
    <rect x="829" y="180" width="22" height="368" fill="#e8eef7" stroke="${OUT}" stroke-width="3"/>
    <rect x="829" y="646" width="22" height="394" fill="#f3e2c7" stroke="${OUT}" stroke-width="3"/>
    <rect x="824" y="172" width="32" height="16" rx="5" fill="#c9a06c" stroke="${OUT}" stroke-width="2.6"/>

    <!-- placas -->
    ${sign(352, 66, 452, 66, "#1d4ed8", "&lt;/&gt;", "DESENVOLVIMENTO", 31)}
    ${sign(884, 66, 428, 66, "#7c3aed", "search", "REVISÃO / QA", 34)}
    ${sign(118, 568, 300, 60, "#8a5a30", "people", "REUNIÃO", 34)}
    ${sign(1018, 568, 252, 60, "#8a5a30", "cup", "CAFÉ", 36)}

    <!-- decoração Desenvolvimento -->
    ${poster(96, 196, 68, 56, "#2563eb", "&lt;/&gt;")}
    ${poster(268, 196, 76, 56, "#7c3aed", "✚", "#fde68a")}
    ${shelf(752, 196, 80, 132, "#5b6b8c")}
    ${plant(352, 268, 1.05)}${plant(112, 502, 1.1)}${plant(786, 502, 0.95)}
    ${waterCooler(788, 392)}
    ${beanbag(596, 432, "#2563eb")}
    ${boxes(96, 356)}

    <!-- decoração Revisão / QA -->
    ${whiteboard(1366, 100, 128, 88, "bug")}
    ${poster(1478, 196, 84, 104, "#f8fafc", "✓", "#22c55e")}
    ${shelf(1526, 330, 76, 124, "#6d4c7d")}
    ${testTubes(1370, 268)}
    ${plant(884, 502, 1)}${plant(1568, 502, 1.05)}${plant(1330, 238, 0.9)}
    ${boxes(884, 300)}
    ${beanbag(1078, 512, "#7c3aed")}

    <!-- decoração Reunião -->
    ${whiteboard(452, 558, 196, 82, "chart")}
    ${wallClock(724, 596, 30)}
    ${wallClock(150, 748, 34)}
    ${shelf(96, 690, 96, 148, "#7c4a2d")}
    ${waterCooler(782, 736)}
    ${plant(238, 712, 1.1)}${plant(700, 712, 1)}${plant(150, 964, 1.05)}
    ${rug([[170,982],[300,796],[620,796],[748,982],[560,1026],[330,1026]], "#b45309", "#d97706")}
    ${chair(252, 840, "#5b4a3a")}${chair(664, 840, "#5b4a3a")}${chair(330, 982, "#5b4a3a")}${chair(588, 982, "#5b4a3a")}
    ${whiteboard(578, 694, 138, 96, "list")}

    <!-- decoração Café -->
    ${whiteboard(1332, 558, 168, 82, "list")}
    ${coffeeCounter(1268, 700, 316)}
    ${fridge(1552, 800)}
    ${gridMode.cafe ? "" : sofa(1342, 928, 336)}
    ${plant(902, 724, 1.1)}${plant(1206, 728, 0.95)}${plant(1568, 988, 1)}
    <g>${shadow(1342, 1026, 104)}<ellipse cx="1342" cy="1008" rx="104" ry="34" fill="#8a5a30" stroke="${OUT}" stroke-width="3.4"/>
      <ellipse cx="1342" cy="1000" rx="104" ry="34" fill="#c98a52" stroke="${OUT}" stroke-width="3.2"/>
      ${mug(1296, 1004, "#fff", 1.05)}${mug(1392, 1010, "#fda4af", 1.05)}${plant(1344, 996, 0.55)}</g>
    <g>${shadow(1120, 964, 44)}<ellipse cx="1120" cy="952" rx="46" ry="17" fill="#a96f3c" stroke="${OUT}" stroke-width="3"/>
      <rect x="1112" y="952" width="16" height="34" fill="#8a5a30"/>${mug(1120, 948, "#7dd3fc", 1)}</g>
    ${[1010, 1180].map(x=>`<g><line x1="${x}" y1="646" x2="${x}" y2="682" stroke="${OUT}" stroke-width="4"/>
      <path d="M${x-24} 708 L${x} 680 L${x+24} 708Z" fill="#f59e0b" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="${x}" cy="712" r="9" fill="#fde68a"/><circle class="alert-glow" cx="${x}" cy="712" r="24" fill="#fbbf24" opacity=".3"/></g>`).join("")}

    <!-- agentes e móveis da frente, por profundidade -->
    <g id="entities">${entities.map(e => e.svg).join("")}</g>
  </svg>`;
}


/* ================= caminhada (pathfinding no piso) ================= */
const FLOORS = [ // [x1,y1,x2,y2] areas pisaveis: 4 salas + porta/corredor central
  [92, 202, 818, 534], [862, 202, 1588, 534],
  [92, 668, 818, 1024], [862, 668, 1588, 1024],
  [798, 500, 882, 700], // porta central entre as salas
];
function obstacles() {
  const c = counts();
  const cafeGrid = c.concluido + c.livre > GRID_LIMIT.cafe;
  const obs = [];
  for (const sl of SLOTS.trabalhando) obs.push([sl.x - 102, sl.y - 8, sl.x + 102, sl.y + 60]);
  for (const [x, y] of [[1062,352],[1292,342],[1502,356]]) obs.push([x - 98, y - 8, x + 98, y + 60]);
  if (c.bloqueado <= GRID_LIMIT.bloqueado) obs.push([238, 798, 682, 946]); // mesa de reuniao
  if (!cafeGrid) obs.push([1152, 842, 1536, 992]); // sofa
  obs.push([1262, 648, 1590, 798]); // bancada do cafe
  obs.push([1498, 688, 1606, 908]); // geladeira
  obs.push([748, 192, 836, 332], [1522, 326, 1606, 458], [92, 686, 196, 842]); // estantes
  obs.push([760, 330, 816, 462], [754, 674, 810, 806]); // bebedouros
  obs.push([548, 398, 644, 468], [1030, 478, 1126, 548]); // pufes
  obs.push([90, 306, 196, 414], [878, 250, 984, 358]); // caixas
  obs.push([1072, 916, 1168, 992], [1236, 962, 1448, 1040]); // mesinhas do cafe
  for (const [x, y] of [[352,268],[112,502],[786,502],[884,502],[1568,502],[1330,238],
      [238,712],[700,712],[150,964],[902,724],[1206,728],[1568,988]])
    obs.push([x - 30, y - 24, x + 30, y + 24]); // plantas
  return obs;
}
let _obs = null;
function walkable(x, y) {
  if (!FLOORS.some(([x1,y1,x2,y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2)) return false;
  if (!_obs) _obs = obstacles();
  return !_obs.some(([x1,y1,x2,y2]) => x > x1 && x < x2 && y > y1 && y < y2);
}
function routeTo(from, to) {
  _obs = obstacles();
  const CELL = 24, W = Math.ceil(1680 / CELL), H = Math.ceil(1090 / CELL);
  const cellOf = (pt) => [Math.max(0, Math.min(W - 1, Math.floor(pt.x / CELL))),
                          Math.max(0, Math.min(H - 1, Math.floor(pt.y / CELL)))];
  const center = ([cx, cy]) => ({ x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2 });
  const nearestFree = (pt) => {
    const [cx, cy] = cellOf(pt);
    for (let r = 0; r < 14; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const c = [cx + dx, cy + dy];
        if (c[0] < 0 || c[1] < 0 || c[0] >= W || c[1] >= H) continue;
        const ctr = center(c);
        if (walkable(ctr.x, ctr.y)) return c;
      }
    return [cx, cy];
  };
  const start = nearestFree(from), goal = nearestFree(to);
  const key = (x, y) => y * W + x;
  const open = [{ x: start[0], y: start[1], g: 0, f: 0 }];
  const came = new Map(), gScore = new Map([[key(...start), 0]]);
  const h = (x, y) => Math.hypot(x - goal[0], y - goal[1]);
  let found = null, guard = 0;
  while (open.length && guard++ < 20000) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur.x === goal[0] && cur.y === goal[1]) { found = cur; break; }
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ctr = center([nx, ny]);
      if (!walkable(ctr.x, ctr.y)) continue;
      if (dx && dy && (!walkable(...Object.values(center([cur.x + dx, cur.y]))) ||
                       !walkable(...Object.values(center([cur.x, cur.y + dy]))))) continue;
      const g = cur.g + Math.hypot(dx, dy);
      if (g < (gScore.get(key(nx, ny)) ?? Infinity)) {
        gScore.set(key(nx, ny), g);
        came.set(key(nx, ny), cur);
        open.push({ x: nx, y: ny, g, f: g + h(nx, ny) });
      }
    }
  }
  let cells = [];
  if (found) {
    let cur = found;
    while (cur) { cells.unshift([cur.x, cur.y]); cur = came.get(key(cur.x, cur.y)); }
  }
  const raw = [{ x: from.x, y: from.y }, ...cells.map(center), { x: to.x, y: to.y }];
  // suaviza: atalhos com linha de visada livre (perto do inicio/fim pode sair do movel)
  const los = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.ceil(d / 12));
    for (let i = 1; i < steps; i++) {
      const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
      if (walkable(x, y)) continue;
      if (Math.hypot(x - from.x, y - from.y) < 78 || Math.hypot(x - to.x, y - to.y) < 78) continue;
      return false;
    }
    return true;
  };
  const pts = [raw[0]];
  let i = 0;
  while (i < raw.length - 1) {
    let j = raw.length - 1;
    while (j > i + 1 && !los(raw[i], raw[j])) j--;
    pts.push(raw[j]);
    i = j;
  }
  return pts;
}
function startWalks() {
  for (const a of agents) {
    const t = layout[a.id];
    if (!positions[a.id]) positions[a.id] = { x: t.x, y: t.y };
    const pos = positions[a.id];
    const dist = Math.hypot(t.x - pos.x, t.y - pos.y);
    if (dist < 9 || reducedMotion()) {
      positions[a.id] = { x: t.x, y: t.y };
      delete walks[a.id];
    } else {
      const seed = [...a.id].reduce((n, ch) => n + ch.charCodeAt(0), 0);
      walks[a.id] = { pts: routeTo(pos, t), seg: 0, speed: 158 + (seed % 5) * 7 };
    }
  }
}
function sortEntities() {
  const box = $("#entities");
  if (!box) return;
  [...box.children]
    .sort((p, q) => (+p.dataset.sort || 0) - (+q.dataset.sort || 0))
    .forEach((n) => box.appendChild(n));
}
function bindAgents(scope = document) {
  scope.querySelectorAll(".agent").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", () => openAgent(el.dataset.agent));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openAgent(el.dataset.agent); }
    });
  });
}
function arriveAgent(a) {
  const t = layout[a.id];
  positions[a.id] = { x: t.x, y: t.y };
  const node = document.querySelector(`.agent[data-agent="${a.id}"]`);
  if (!node) return;
  const tmp = document.createElementNS("http://www.w3.org/2000/svg", "g");
  tmp.innerHTML = agentGroup(a, t.x, t.y, t.pose, t.sitting, t.scale || 1, t.plateY || 56);
  const fresh = tmp.firstElementChild;
  node.replaceWith(fresh);
  bindAgents(fresh.parentNode || document);
  sortEntities();
}
function walkTick(now) {
  const dt = Math.min(0.05, (now - walkLast) / 1000 || 0.016);
  walkLast = now;
  let active = false;
  for (const a of agents) {
    const w = walks[a.id];
    if (!w) continue;
    active = true;
    let move = w.speed * dt;
    const pos = positions[a.id];
    while (move > 0 && w.seg < w.pts.length - 1) {
      const next = w.pts[w.seg + 1];
      const dx = next.x - pos.x, dy = next.y - pos.y;
      const d = Math.hypot(dx, dy);
      if (d < 3) { w.seg++; continue; }
      if (Math.abs(dx) > 2) facing[a.id] = dx > 0 ? 1 : -1;
      const step = Math.min(move, d);
      pos.x += dx / d * step;
      pos.y += dy / d * step;
      move -= step;
      if (step >= d - 0.01) w.seg++;
    }
    const node = document.querySelector(`.agent[data-agent="${a.id}"]`);
    if (w.seg >= w.pts.length - 1) {
      delete walks[a.id];
      arriveAgent(a);
    } else if (node) {
      const t = layout[a.id];
      node.setAttribute("transform", `translate(${pos.x} ${pos.y}) scale(${t.scale || 1})`);
      node.dataset.sort = pos.y + 36;
      const flip = node.querySelector(".char-flip");
      if (flip) flip.setAttribute("transform", `scale(${facing[a.id] || 1} 1)`);
    }
  }
  if (active) sortEntities();
  if (Object.keys(walks).length) {
    walkRaf = requestAnimationFrame(walkTick);
  } else {
    walkRaf = null;
  }
}
function ensureWalkLoop() {
  if (Object.keys(walks).length && !walkRaf) {
    walkLast = performance.now();
    walkRaf = requestAnimationFrame(walkTick);
  }
}

/* ================= interface ================= */
function render() {
  layout = computeLayout().map;
  startWalks();
  $("#scene").innerHTML = sceneSVG();
  const c = counts();
  $("#pill-total").textContent = c.total;
  $("#pill-done").textContent = c.concluido;
  $("#pill-blocked").textContent = c.bloqueado;
  $("#pill-moves").textContent = moves.length;
  $("#status-chips").innerHTML = Object.entries(STATUSES).map(([k, v]) =>
    `<span class="chip" style="color:${v.color}"><i style="background:${v.color}"></i><span style="color:var(--text)">${v.label}</span><b style="color:#fff">${c[k]}</b></span>`).join("");
  bindAgents();
  fitScene(false);
  ensureWalkLoop();
}
function tickClock() {
  const d = new Date();
  $("#pill-clock").textContent =
    String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}
let sceneBase = 1;
function clampPan() {
  const stage = $("#stage");
  if (!stage.clientWidth) return;
  const k = sceneBase * zoom, margin = 150;
  const maxX = Math.max(0, stage.clientWidth / 2 + 1680 * k / 2 - margin);
  const maxY = Math.max(0, stage.clientHeight / 2 + 1090 * k / 2 - margin);
  panX = Math.max(-maxX, Math.min(maxX, panX));
  panY = Math.max(-maxY, Math.min(maxY, panY));
}
function fitScene(resetZoom = true) {
  const stage = $("#stage"), scene = $("#scene");
  if (!stage.clientWidth) return;
  if (resetZoom) { zoom = 1; panX = 0; panY = 0; }
  const fit = Math.min(stage.clientWidth / 1680, stage.clientHeight / 1090);
  sceneBase = (stage.clientWidth < 760 ? Math.max(fit, stage.clientWidth / 920) : fit) * 0.995;
  clampPan();
  scene.style.transform = `translate(${panX}px, ${panY}px) scale(${sceneBase * zoom})`;
}
function zoomAt(clientX, clientY, newZoom) {
  const stage = $("#stage");
  const rect = stage.getBoundingClientRect();
  const px = clientX - rect.left - rect.width / 2;
  const py = clientY - rect.top - rect.height / 2;
  const clamped = Math.max(0.55, Math.min(3.2, newZoom));
  const ratio = clamped / zoom;
  panX = px - (px - panX) * ratio;
  panY = py - (py - panY) * ratio;
  zoom = clamped;
  fitScene(false);
}
function zoomCenter(factor) {
  const rect = $("#stage").getBoundingClientRect();
  zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, zoom * factor);
}
function openPanel(html) {
  const p = $("#panel");
  p.innerHTML = `<button class="panel-close" id="panel-close" aria-label="Fechar">✕</button>` + html;
  p.classList.remove("hidden");
  $("#panel-close").addEventListener("click", closePanel);
}
function closePanel() { $("#panel").classList.add("hidden"); }

function openAgent(id) {
  const a = agents.find((x) => x.id === id);
  if (!a) return;
  const st = STATUSES[a.status];
  openPanel(`
    <div class="agent-head">
      <div class="agent-avatar" style="background:linear-gradient(180deg,#2b3f8f,#16235a)">
        <svg viewBox="-52 -150 104 196" width="66" height="76" aria-hidden="true">${character(a, a.status === "livre" ? "cafe" : a.status, false)}</svg>
      </div>
      <div>
        <h2>${esc(a.name)}</h2>
        <p>${esc(a.role)}</p>
        <span class="status-tag" style="background:${st.color}"><i></i>${st.label} · ${st.room}</span>
      </div>
    </div>
    <div class="task-box"><small>Tarefa atual</small>
      <p>${a.task ? esc(a.task) : "Sem tarefa no momento."}</p></div>

    <h3>Mudar status</h3>
    <div class="status-grid">
      ${Object.entries(STATUSES).map(([k, v]) =>
        `<button class="status-opt ${k === a.status ? "active" : ""}" data-status="${k}">
           <i style="background:${v.color}"></i>${v.label}</button>`).join("")}
    </div>

    <label for="task-input">Despachar tarefa</label>
    <input type="text" id="task-input" maxlength="180" placeholder="Ex.: revisar a tela de login"
      value="${esc(a.status === "trabalhando" ? a.task : "")}">
    <button class="panel-btn" id="btn-send-task">Despachar para ${esc(SHORT[a.id] || a.name)}</button>
    <button class="panel-btn secondary" id="btn-clear-task">Liberar esta mesa</button>
  `);
  document.querySelectorAll(".status-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ns = btn.dataset.status;
      setAgent(id, ns, ns === "livre" ? "" : a.task,
        `${a.name} agora está ${STATUSES[ns].label.toLowerCase()}${a.task && ns !== "livre" ? ": " + a.task : ""}.`);
      openAgent(id);
      toast(`${a.name}: ${STATUSES[ns].label}`);
    });
  });
  $("#btn-send-task").addEventListener("click", () => {
    const task = $("#task-input").value.trim();
    if (!task) { toast("Escreva a tarefa antes de despachar."); $("#task-input").focus(); return; }
    setAgent(id, "trabalhando", task, `${a.name} começou a trabalhar: ${task}`);
    closePanel();
    toast(`Tarefa despachada para ${a.name}.`);
  });
  $("#btn-clear-task").addEventListener("click", () => {
    setAgent(id, "livre", "", `${a.name} liberou a mesa e foi para o Café.`);
    closePanel();
    toast(`${a.name} está livre no Café.`);
  });
}
function openDispatch() {
  openPanel(`
    <h2>Despachar tarefa</h2>
    <p>Escolha o agente e escreva a tarefa. Ele vai para a sala de Desenvolvimento e fica marcado como trabalhando.</p>
    <label for="dispatch-agent">Agente</label>
    <select id="dispatch-agent">
      ${agents.map((a) => `<option value="${a.id}">${esc(a.name)} — ${STATUSES[a.status].label}</option>`).join("")}
    </select>
    <label for="dispatch-task">Tarefa</label>
    <input type="text" id="dispatch-task" maxlength="180" placeholder="Ex.: corrigir o relatório mensal">
    <button class="panel-btn" id="dispatch-send">Despachar</button>
  `);
  $("#dispatch-send").addEventListener("click", () => {
    const id = $("#dispatch-agent").value;
    const task = $("#dispatch-task").value.trim();
    const a = agents.find((x) => x.id === id);
    if (!task) { toast("Escreva a tarefa antes de despachar."); $("#dispatch-task").focus(); return; }
    setAgent(id, "trabalhando", task, `${a.name} começou a trabalhar: ${task}`);
    closePanel();
    toast(`Tarefa despachada para ${a.name}.`);
  });
  $("#dispatch-task").focus();
}
function openTeam() {
  openPanel(`
    <h2>Equipe agora</h2>
    <p>Toque num agente para ver a tarefa, mudar o status ou despachar trabalho.</p>
    <h3>${agents.length} agentes</h3>
    ${agents.map((a) => `
      <button class="team-row" data-agent="${a.id}">
        <span class="team-dot" style="background:${a.color}"></span>
        <span class="grow"><b>${esc(a.name)}</b>
        <small>${esc(a.task || a.role)}</small></span>
        <span class="status-tag" style="background:${STATUSES[a.status].color}"><i></i>${STATUSES[a.status].label}</span>
      </button>`).join("")}
  `);
  document.querySelectorAll(".team-row").forEach((row) =>
    row.addEventListener("click", () => openAgent(row.dataset.agent)));
}
function openMoves() {
  openPanel(`
    <h2>Movimento do escritório</h2>
    <p>Registro local das mudanças de status e tarefas despachadas neste navegador.</p>
    <h3>${moves.length} registro${moves.length === 1 ? "" : "s"}</h3>
    ${moves.length ? moves.map((m) => `
      <div class="move-row"><time>${new Date(m.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</time>
      <span>${esc(m.text)}</span></div>`).join("")
      : `<p class="empty-note">Nenhum movimento ainda.</p>`}
  `);
}
function openHelp() {
  openPanel(`
    <h2>Como funciona</h2>
    <p>Cada agente fica na sala do seu status: trabalhando no <b>Desenvolvimento</b>,
    aguardando revisão em <b>Revisão / QA</b>, bloqueado na <b>Reunião</b> e
    livre ou concluído no <b>Café</b>.</p>
    <h3>Interações</h3>
    <p>• Toque num personagem para ver a tarefa, mudar o status ou despachar trabalho.<br>
    • <b>Despachar</b> manda uma tarefa para qualquer agente.<br>
    • <b>Liberar mesas</b> deixa todo mundo livre no Café.<br>
    • Arraste o fundo para mover o mapa; roda do mouse ou pinça amplia onde você aponta; o botão ⌖ reenquadra.<br>
    • Ao mudar de sala, o agente caminha pelo piso até o novo lugar.</p>
    <h3>Dados</h3>
    <p>Os agentes e status iniciais ficam em <b>agents.json</b>. As alterações feitas
    aqui são salvas só neste navegador (localStorage), sem simular atividade automática.</p>
  `);
}
function openSettings() {
  openPanel(`
    <h2>Configurações</h2>
    <p>Preferências locais desta cópia do escritório.</p>
    <button class="panel-btn secondary" id="cfg-fit">Enquadrar a cena</button>
    <button class="panel-btn secondary" id="cfg-reset">Restaurar dados do agents.json</button>
    <p class="empty-note" style="margin-top:14px">Restaurar apaga as alterações salvas neste navegador
    e volta aos status e tarefas do arquivo agents.json.</p>
  `);
  $("#cfg-fit").addEventListener("click", () => { fitScene(true); closePanel(); });
  $("#cfg-reset").addEventListener("click", async () => {
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    moves = [];
    for (const k of Object.keys(positions)) delete positions[k];
    for (const k of Object.keys(walks)) delete walks[k];
    prevSlots = {};
    await loadState();
    render(); closePanel();
    toast("Dados restaurados do agents.json.");
  });
}
function releaseAll() {
  agents.forEach((a) => { a.status = "livre"; a.task = ""; });
  logMove("Todas as mesas foram liberadas: a equipe está no Café.");
  saveState(); render(); closePanel();
  toast("Todas as mesas liberadas. A equipe está no Café.");
}

/* zoom + arrastar o mapa: mouse, dedo e pinca */
let suppressClickUntil = 0;
function bindStage() {
  const wrap = $("#scene-wrap");
  const pointers = new Map();
  let drag = null, pinch = null;
  wrap.addEventListener("pointerdown", (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      drag = { sx: e.clientX, sy: e.clientY, panX, panY, moved: 0 };
    } else if (pointers.size === 2) {
      const [p1, p2] = [...pointers.values()];
      pinch = { dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
                midX: (p1.x + p2.x) / 2, midY: (p1.y + p2.y) / 2, zoom };
      drag = null;
      suppressClickUntil = Date.now() + 400;
    }
  });
  window.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const [p1, p2] = [...pointers.values()];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
      panX += midX - pinch.midX;
      panY += midY - pinch.midY;
      pinch.midX = midX; pinch.midY = midY;
      if (pinch.dist > 0) zoomAt(midX, midY, pinch.zoom * dist / pinch.dist);
      suppressClickUntil = Date.now() + 400;
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.moved > 6) {
      wrap.classList.add("dragging");
      panX = drag.panX + dx;
      panY = drag.panY + dy;
      fitScene(false);
    }
  }, { passive: true });
  const endPointer = (e) => {
    if (drag && drag.moved > 6) suppressClickUntil = Date.now() + 350;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) { drag = null; wrap.classList.remove("dragging"); }
    else if (pointers.size === 1) { // sobrou um dedo: continua arrastando dele
      const [pt] = [...pointers.values()];
      drag = { sx: pt.x, sy: pt.y, panX, panY, moved: 99 };
    }
  };
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  // arrasto nao dispara clique no agente ao soltar
  document.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil && e.target.closest("#scene-wrap")) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  wrap.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, zoom * Math.exp(-e.deltaY * 0.0016));
  }, { passive: false });
  wrap.addEventListener("dblclick", (e) => {
    zoomAt(e.clientX, e.clientY, zoom * (e.shiftKey ? 0.62 : 1.6));
  });
}

async function init() {
  tickClock();
  setInterval(tickClock, 20000);
  try {
    await loadState();
  } catch (e) {
    $("#loading").textContent = "Não consegui carregar agents.json. Sirva a pasta com um servidor local (veja o README).";
    return;
  }
  /* ?cenario=trabalhando|aguardando|bloqueado|cafe — prévia de lotação máxima */
  const cenario = new URLSearchParams(location.search).get("cenario");
  if (cenario && ["trabalhando","aguardando","bloqueado","cafe"].includes(cenario)) {
    agents.forEach((a, i) => {
      a.status = cenario === "cafe" ? (i % 2 ? "livre" : "concluido") : cenario;
      a.task = a.task || "Tarefa de exemplo";
    });
  }
  $("#loading").remove();
  render();
  fitScene(true);
  bindStage();
  $("#btn-dispatch").addEventListener("click", openDispatch);
  $("#btn-team").addEventListener("click", openTeam);
  $("#btn-moves").addEventListener("click", openMoves);
  $("#btn-release").addEventListener("click", releaseAll);
  $("#btn-help").addEventListener("click", openHelp);
  $("#btn-settings").addEventListener("click", openSettings);
  $("#btn-menu").addEventListener("click", openTeam);
  $("#zoom-in").addEventListener("click", () => zoomCenter(1.3));
  $("#zoom-out").addEventListener("click", () => zoomCenter(1 / 1.3));
  $("#zoom-fit").addEventListener("click", () => fitScene(true));
  window.addEventListener("resize", () => fitScene(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });

  /* ?walk=demo — despacha agentes entre salas para ver a caminhada */
  if (new URLSearchParams(location.search).has("walk")) {
    setTimeout(() => {
      setAgent("design-ux", "trabalhando", "Nova tela aprovada");
      setAgent("requisitos", "livre", "");
      setAgent("orquestrador", "aguardando", "Coordenando as frentes da equipe");
    }, 350);
  }

  /* gancho de teste automatizado: ?autotest=1 exercita clique, liberar
     mesas (caminhada), zoom centrado, arrasto e reenquadrar */
  if (new URLSearchParams(location.search).has("autotest")) {
    const first = document.querySelector(".agent");
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const panelOk = !$("#panel").classList.contains("hidden") && $("#panel").textContent.includes("Despachar tarefa");
    closePanel();
    $("#btn-release").click();
    const c = counts();
    const releaseOk = c.livre === c.total && c.total === 14;
    const walking = document.querySelectorAll(".agent.walking").length;
    const wrap = $("#scene-wrap"), rect = wrap.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    zoomAt(cx, cy, 2.2);
    const zoomOk = Math.abs(zoom - 2.2) < 0.01;
    const panBefore = panX;
    const pe = (type, x, y) => new PointerEvent(type,
      { bubbles: true, pointerId: 7, clientX: x, clientY: y, pointerType: "mouse" });
    wrap.dispatchEvent(pe("pointerdown", cx, cy));
    window.dispatchEvent(pe("pointermove", cx - 260, cy - 140));
    window.dispatchEvent(pe("pointerup", cx - 260, cy - 140));
    const panOk = Math.abs(panX - panBefore) > 100;
    panX = 99999; panY = -99999; fitScene(false);
    const clampOk = Math.abs(panX) < 4000 && Math.abs(panY) < 3000;
    fitScene(true);
    const fitOk = zoom === 1 && panX === 0 && panY === 0;
    document.title = `AUTOTEST panel=${panelOk} release=${releaseOk} total=${c.total} ` +
      `walking=${walking} zoom=${zoomOk} pan=${panOk} clamp=${clampOk} fit=${fitOk}`;
    const div = document.createElement("div");
    div.id = "autotest-result";
    div.textContent = document.title;
    document.body.appendChild(div);
  }
}
init();
