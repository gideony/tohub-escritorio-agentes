"use strict";
/* Escritório dos Agentes v3 — aplicação standalone, sem dependências.
   Andar aberto único em pixel-art isométrico 2:1, arte 100% original
   desenhada em código (SVG). Dados em agents.json; alterações locais
   salvas no localStorage do navegador. Nada é simulado: os status só
   mudam quando o usuário muda. */

const STATUSES = {
  trabalhando: { label: "Trabalhando", short: "Trabalhando", color: "#57c46a", place: "na própria mesa" },
  aguardando:  { label: "Aguardando revisão", short: "Aguardando", color: "#e0a83c", place: "junto ao whiteboard" },
  bloqueado:   { label: "Bloqueado", short: "Bloqueado", color: "#e05a4e", place: "perto da coordenação" },
  concluido:   { label: "Concluído", short: "Concluído", color: "#4fb3bf", place: "no canto café" },
  livre:       { label: "Livre", short: "Livre", color: "#93a3b5", place: "no canto café" },
};
const SHORT = {
  "orquestrador":"Orquestrador","requisitos":"Requisitos","arquiteto":"Arquiteto",
  "design-ux":"Design / UX","banco-dados":"Banco de Dados","back-end":"Back-end",
  "front-end":"Front-end","tempo-real":"Tempo Real","qa":"QA / Testes",
  "seguranca":"Segurança","revisor":"Revisor","devops":"DevOps",
  "documentacao":"Documentação","verificar-entrega":"Verif. Entrega",
};
const SHORT_MOBILE = {
  "orquestrador":"Orquestr.","requisitos":"Requis.","arquiteto":"Arquit.",
  "design-ux":"Design","banco-dados":"Banco","back-end":"Back-end",
  "front-end":"Front","tempo-real":"T. Real","qa":"QA",
  "seguranca":"Segur.","revisor":"Revisor","devops":"DevOps",
  "documentacao":"Docum.","verificar-entrega":"Entrega",
};
/* celular estreito (≤480px): HUD compacto, diálogo recolhido e cena
   enquadrada pela largura útil; desktop/tablet seguem como estavam */
const isMobileViewport = () => {
  const stage = document.querySelector("#stage");
  return !!stage && stage.clientWidth > 0 && stage.clientWidth <= 480;
};
let wasMobileViewport = false;
const LS_KEY = "escritorio-dos-agentes:v1";
let agents = [];
let moves = [];
let zoom = 1, panX = 0, panY = 0;
let selectedId = null;
let panelMode = "default"; // default | agent | dispatch | team | moves | help | settings
const positions = {};   // id -> {a, b} onde o personagem está agora (grade)
const facing = {};      // id -> 1 (direita) | -1 (esquerda) ao andar
const walks = {};       // id -> {pts, seg, speed, view}
const agentNodes = {};
const plateNodes = {};
let lastSortAt = 0;
let layout = {};        // id -> destino/pose do status atual
let prevSlots = {};     // id -> chave do lugar ocupado (estabilidade)
let walkRaf = null, walkLast = 0;
const reducedMotion = () =>
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const OUT = "#1d2733"; // contorno universal do pixel art

/* ================= projeção isométrica 2:1 =================
   Grade: a = eixo sudeste (desce p/ direita), b = eixo sudoeste
   (desce p/ esquerda). Tile 72x36. Andar de 23 x 17 lajotas. */
const GA = 23, GB = 17, TW = 72, TH = 36;
const OX = 660, OY = 132;               // vértice norte do piso
const VW = 1536, VH = 920;              // viewBox
const iso = (a, b) => ({ x: OX + (a - b) * TW / 2, y: OY + (a + b) * TH / 2 });
const depthOf = (a, b) => a + b;

/* ================= estado ================= */
async function loadState() {
  const res = await fetch("agents.json");
  const data = await res.json();
  agents = data.agents;
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (saved && Array.isArray(saved.agents)) {
      const byId = Object.fromEntries(saved.agents.map((a) => [a.id, a]));
      agents = agents.map((a) => {
        const s = byId[a.id];
        if (!s || !STATUSES[s.status]) return a;
        return { ...a, status: s.status,
                 task: typeof s.task === "string" ? s.task : a.task };
      });
      moves = Array.isArray(saved.moves) ? saved.moves : [];
    }
  } catch (e) { /* localStorage indisponível: segue com agents.json */ }
  if (!moves.length) moves = [{ at: Date.now(), text: "Escritório aberto: a equipe está no andar." }];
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
const P = (pts) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
function poly(pts, fill, extra = "") {
  return `<polygon points="${P(pts)}" fill="${fill}" stroke="${OUT}" stroke-width="2" stroke-linejoin="miter" ${extra}/>`;
}
const R = (x, y, w, h, fill, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}
function mix(hex1, hex2, t) {
  const a = parseInt(hex1.slice(1), 16), b = parseInt(hex2.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}
/* caixa isométrica na grade: canto (a,b), largura w (eixo a), profundidade
   d (eixo b), altura h em px verticais. Luz do NO: topo claro, face SO
   média, face SE escura. */
function isoBox(a, b, w, d, h, top, sw, se, z = 0) {
  const c1 = iso(a, b), c2 = iso(a + w, b), c3 = iso(a + w, b + d), c4 = iso(a, b + d);
  const up = (p) => ({ x: p.x, y: p.y - z - h });
  const dn = (p) => ({ x: p.x, y: p.y - z });
  return poly([dn(c4), dn(c3), up(c3), up(c4)], sw) +
         poly([dn(c2), dn(c3), up(c3), up(c2)], se) +
         poly([up(c1), up(c2), up(c3), up(c4)], top);
}
/* painel vertical ao longo de um segmento da grade (divisória, parede) */
function isoWall(a1, b1, a2, b2, h, fill, cap) {
  const p1 = iso(a1, b1), p2 = iso(a2, b2);
  const t1 = { x: p1.x, y: p1.y - h }, t2 = { x: p2.x, y: p2.y - h };
  return poly([p1, p2, t2, t1], fill) +
    `<line x1="${t1.x}" y1="${t1.y}" x2="${t2.x}" y2="${t2.y}" stroke="${cap || fill}" stroke-width="5"/>` +
    `<line x1="${t1.x}" y1="${t1.y}" x2="${t2.x}" y2="${t2.y}" stroke="${OUT}" stroke-width="1.6"/>`;
}
function shadowAt(a, b, rx, op = 0.26) {
  const p = iso(a, b);
  return `<ellipse cx="${p.x}" cy="${p.y + 3}" rx="${rx}" ry="${rx * 0.34}" fill="#141c28" opacity="${op}"/>`;
}
/* transform de plano vertical: origem na grade, eixo u = "a" ou "b",
   coordenadas locais (u em px ao longo do eixo, v em px para cima) */
function planeMatrix(a, b, axis, z = 0) {
  const p = iso(a, b);
  const u = axis === "a" ? { x: 0.894, y: 0.447 } : { x: -0.894, y: 0.447 };
  return `matrix(${u.x} ${u.y} 0 -1 ${p.x.toFixed(1)} ${(p.y - z).toFixed(1)})`;
}
function mug(x, y, color = "#e8e2d4", s = 1) {
  return `<g><path class="steam" d="M${x - 2 * s} ${y - 10 * s} q${2.4 * s} ${-4 * s} 0 ${-8 * s}" stroke="#d8d2c4" stroke-width="${1.8 * s}" fill="none"/>
    <path class="steam" style="animation-delay:.7s" d="M${x + 3 * s} ${y - 10 * s} q${-2.4 * s} ${-4 * s} 0 ${-8 * s}" stroke="#d8d2c4" stroke-width="${1.6 * s}" fill="none"/>
    ${R(x - 6 * s, y - 8 * s, 12 * s, 10 * s, color, `stroke="${OUT}" stroke-width="${1.8 * s}"`)}
    ${R(x - 6 * s, y - 8 * s, 12 * s, 2.6 * s, "#4a3220")}
    <path d="M${x + 6 * s} ${y - 5 * s} h${4.4 * s} v${5 * s} h${-4.4 * s}" fill="none" stroke="${OUT}" stroke-width="${1.9 * s}"/></g>`;
}
function plant(a, b, s = 1) {
  const p = iso(a, b);
  const leaf = (dx, dy, w, h, fill, flip = 1) =>
    `<polygon points="${p.x + dx * s},${p.y + dy * s} ${p.x + (dx + flip * w) * s},${p.y + (dy - h * 0.55) * s} ${p.x + (dx + flip * w * 0.35) * s},${p.y + (dy - h) * s} ${p.x + (dx - flip * 3) * s},${p.y + (dy - h * 0.4) * s}" fill="${fill}" stroke="${OUT}" stroke-width="1.8"/>`;
  return `${shadowAt(a, b, 17 * s)}
    ${leaf(0, -10, 10, 40, "#4e7a52")}${leaf(-3, -9, 18, 31, "#63915f", -1)}
    ${leaf(4, -9, 18, 34, "#42684a")}${leaf(-1, -12, 12, 45, "#557f57", -1)}
    ${leaf(2, -11, 11, 48, "#4e7a52")}
    <polygon points="${p.x - 11 * s},${p.y - 10 * s} ${p.x + 11 * s},${p.y - 10 * s} ${p.x + 8 * s},${p.y + 11 * s} ${p.x - 8 * s},${p.y + 11 * s}" fill="#8a5a44" stroke="${OUT}" stroke-width="2"/>
    ${R(p.x - 12.5 * s, p.y - 14 * s, 25 * s, 6 * s, "#744a36", `stroke="${OUT}" stroke-width="1.8"`)}`;
}
/* arquivo/gaveteiro cinza-azulado */
function cabinet(a, b, w = 0.85, d = 0.7, h = 52) {
  let drawers = "";
  const rows = Math.max(2, Math.round(h / 17));
  for (let i = 0; i < rows; i++) {
    const z = 6 + i * ((h - 10) / rows);
    const p1 = iso(a + w, b + 0.09), p2 = iso(a + w, b + d - 0.09);
    drawers += `<line x1="${p1.x}" y1="${p1.y - z}" x2="${p2.x}" y2="${p2.y - z}" stroke="#5d6a76" stroke-width="1.8"/>`;
    const m = iso(a + w, b + d / 2);
    drawers += R(m.x - 6, m.y - z - 9, 12, 2.6, "#4a5560");
  }
  return shadowAt(a + w / 2, b + d / 2, 30) +
    isoBox(a, b, w, d, h, "#9fabb7", "#8b98a5", "#788695") + drawers;
}
/* torre de PC com LED */
function cpuTower(a, b, seed = 0) {
  const p = iso(a + 0.34, b + 0.2);
  return isoBox(a, b, 0.34, 0.62, 34, "#9fabb7", "#8b98a5", "#6d7a87") +
    `<rect class="led-blink" style="animation-delay:${(seed % 5) * 0.37}s" x="${p.x - 2}" y="${p.y - 28}" width="4" height="4" fill="#57c46a"/>` +
    R(p.x - 2, p.y - 20, 4, 3, "#39424f") + R(p.x - 2, p.y - 14, 4, 3, "#39424f");
}

/* ================= postos e zonas =================
   Cada agente tem a própria mesa (14 postos). O status define onde ele
   fica: trabalhando na mesa, aguardando no whiteboard, bloqueado perto
   da coordenação/reunião, concluído/livre no canto café. */
const Facing = { NO: { da: -1, db: 0 }, SE: { da: 1, db: 0 }, SO: { da: 0, db: 1 }, NE: { da: 0, db: -1 } };
const POSTS = {
  "orquestrador":      { a: 2.5,  b: 12.5, facing: "SE", monitors: 1, director: true },
  "requisitos":        { a: 3,    b: 1.5,  facing: "NO", monitors: 1 },
  "arquiteto":         { a: 5.5,  b: 1.5,  facing: "NO", monitors: 2 },
  "design-ux":         { a: 5,    b: 4.5,  facing: "NO", monitors: 2, light: true },
  "back-end":          { a: 7,    b: 4.5,  facing: "NO", monitors: 3 },
  "front-end":         { a: 19,   b: 1.5,  facing: "NO", monitors: 2 },
  "tempo-real":        { a: 21.5, b: 3.5,  facing: "NO", monitors: 2 },
  "qa":                { a: 19,   b: 5,    facing: "SO", monitors: 2 },
  "banco-dados":       { a: 11.5, b: 9,    facing: "SE", monitors: 2 },
  "seguranca":         { a: 14,   b: 9,    facing: "SE", monitors: 2 },
  "revisor":           { a: 12,   b: 12.5, facing: "SE", monitors: 1 },
  "devops":            { a: 16.5, b: 10.5, facing: "SE", monitors: 2 },
  "documentacao":      { a: 17,   b: 13,   facing: "SE", monitors: 1, light: true },
  "verificar-entrega": { a: 14.5, b: 13,   facing: "SE", monitors: 1 },
};
function chairSpot(post) {
  const f = Facing[post.facing];
  const back = post.director ? 1.25 : 0.95;
  return { a: post.a - f.da * back, b: post.b - f.db * back };
}
/* retângulo da mesa na grade */
function deskRect(post) {
  if (post.director) return { a: post.a - 0.65, b: post.b - 1.35, w: 1.3, d: 2.7 };
  const f = Facing[post.facing];
  if (f.da !== 0) return { a: post.a - 0.55, b: post.b - 1.05, w: 1.1, d: 2.1 };
  return { a: post.a - 1.05, b: post.b - 0.55, w: 2.1, d: 1.1 };
}
const DESK_H = 34, PART_H = 52, WALL_H = 62;

/* monitor em plano vertical; tela visível quando o normal aponta p/ o sul */
function monitorAt(a, b, facing, seed = 0, light = false, z = DESK_H) {
  const f = Facing[facing];
  // largura do monitor corre no eixo perpendicular ao olhar
  const axis = f.da !== 0 ? "b" : "a";
  const screenVisible = facing === "NO" || facing === "NE";
  const w = 42, h = 29;
  let inner = "";
  if (screenVisible) {
    if (light) {
      inner = R(-w / 2, 4, w, h, "#d8d5c8", `stroke="${OUT}" stroke-width="2.4"`) +
        R(-w / 2 + 5, 9, 16, 12, "#8fa3b0") + R(-w / 2 + 25, 9, 15, 5, "#b08968") +
        R(-w / 2 + 25, 17, 12, 4, "#9aa3ad") + R(-w / 2 + 5, 25, 34, 4, "#b9b2a2") +
        R(-w / 2 + 5, 31, 24, 3.4, "#c4bda9");
    } else {
      let lines = "";
      const cols = ["#7fb069", "#c9d1a3", "#6fa8a0", "#7fb069"];
      for (let i = 0; i < 5; i++) {
        const indent = ((i + seed) % 3) * 6;
        const lw = 16 + ((i * 13 + seed * 7) % 18);
        lines += `<g class="code-line" style="animation-delay:${((i + seed) % 5) * 0.9}s">` +
          R(-w / 2 + 5 + indent, 9 + i * 5.2, lw, 2.6, cols[(i + seed) % cols.length]) + `</g>`;
      }
      inner = R(-w / 2, 4, w, h, "#1c232f", `stroke="${OUT}" stroke-width="2.4"`) +
        R(-w / 2 + 3, 7, w - 6, h - 6, "#1e332b") + lines +
        R(-w / 2 + 5, 9 + 5 * 5.2, 5, 4, "#7fb069", 'class="cursor-blink"');
    }
  } else {
    inner = R(-w / 2, 4, w, h, "#232b36", `stroke="${OUT}" stroke-width="2.4"`) +
      R(-w / 2 + 4, 8, w - 8, h - 8, "#2c3644") +
      [0, 1, 2].map((i) => R(-13, 13 + i * 6, 26, 2.4, "#1c232f")).join("") +
      `<rect class="led-blink" style="animation-delay:${(seed % 4) * 0.5}s" x="${w / 2 - 9}" y="8" width="3.6" height="3.6" fill="#57c46a"/>`;
  }
  inner += R(-3, 0, 6, 5, "#2c3644") + R(-13, -2.4, 26, 2.6, "#1c232f");
  // origem no centro da base; desloca p/ a borda da mesa do lado do olhar
  const oa = a + f.da * 0.28, ob = b + f.db * 0.28;
  return `<g transform="${planeMatrix(oa, ob, axis, z)}">${inner}</g>`;
}
function keyboardAt(post) {
  const f = Facing[post.facing];
  const a = post.a - f.da * 0.18, b = post.b - f.db * 0.18;
  if (f.da !== 0) return isoBox(a - 0.16, b - 0.42, 0.32, 0.84, 3, "#39424f", "#2c3644", "#232b36", DESK_H);
  return isoBox(a - 0.42, b - 0.16, 0.84, 0.32, 3, "#39424f", "#2c3644", "#232b36", DESK_H);
}
function paperAt(a, b, z = DESK_H) {
  const p = iso(a, b);
  return `<g transform="translate(${p.x} ${p.y - z})"><polygon points="-13,2 0,-4 15,3 2,9" fill="#e8e2d4" stroke="${OUT}" stroke-width="1.8"/>
    <line x1="-6" y1="1" x2="7" y2="4.4" stroke="#9aa3ad" stroke-width="1.8"/>
    <line x1="-3" y1="4" x2="8" y2="6.6" stroke="#9aa3ad" stroke-width="1.8"/></g>`;
}
/* cadeira giratória; encosto no lado oposto ao olhar */
function officeChair(a, b, facing, executive = false) {
  const p = iso(a, b);
  const f = Facing[facing];
  const bx = -f.da * 13 + f.db * 13, by = -f.da * 6.5 - f.db * 6.5; // deslocamento do encosto
  const backH = executive ? 52 : 42, seatH = 21;
  const col = executive ? "#2e3542" : "#333c49";
  return `${shadowAt(a, b, 24)}
    <path d="M${p.x - 16} ${p.y + 2} L${p.x} ${p.y - 6} L${p.x + 16} ${p.y + 2} M${p.x} ${p.y - 6} L${p.x} ${p.y + 7}" stroke="#222833" stroke-width="3.4" fill="none"/>
    ${R(p.x - 19, p.y + 1, 6, 4.4, "#171d26")}${R(p.x + 13, p.y + 1, 6, 4.4, "#171d26")}${R(p.x - 3, p.y + 6, 6, 4.4, "#171d26")}
    <line x1="${p.x}" y1="${p.y - 4}" x2="${p.x}" y2="${p.y - seatH + 4}" stroke="#222833" stroke-width="4.6"/>
    <polygon points="${p.x - 19},${p.y - seatH + 6} ${p.x},${p.y - seatH - 4} ${p.x + 19},${p.y - seatH + 6} ${p.x},${p.y - seatH + 13}" fill="#3a4354" stroke="${OUT}" stroke-width="2"/>
    <polygon points="${p.x - 19},${p.y - seatH + 6} ${p.x + 19},${p.y - seatH + 6} ${p.x + 19},${p.y - seatH + 12} ${p.x - 19},${p.y - seatH + 12}" fill="${col}" stroke="${OUT}" stroke-width="2"/>
    <g transform="translate(${bx} ${by})">
      <polygon points="${p.x - 16},${p.y - seatH + 8} ${p.x - 14},${p.y - backH} ${p.x + 14},${p.y - backH} ${p.x + 16},${p.y - seatH + 8}" fill="${col}" stroke="${OUT}" stroke-width="2.2"/>
      <polygon points="${p.x - 11},${p.y - seatH + 4} ${p.x - 9.6},${p.y - backH + 5} ${p.x + 9.6},${p.y - backH + 5} ${p.x + 11},${p.y - seatH + 4}" fill="${shade(col, 1.22)}"/>
      ${[0, 1, 2].map((i) => `<line x1="${p.x - 10}" y1="${p.y - backH + 13 + i * 9}" x2="${p.x + 10}" y2="${p.y - backH + 13 + i * 9}" stroke="${shade(col, 0.7)}" stroke-width="2"/>`).join("")}
    </g>`;
}
function visitorChair(a, b, facing) {
  const p = iso(a, b);
  const f = Facing[facing];
  const bx = -f.da * 11 + f.db * 11, by = -f.da * 5.5 - f.db * 5.5;
  return `${shadowAt(a, b, 20)}
    <line x1="${p.x - 13}" y1="${p.y - 14}" x2="${p.x - 15}" y2="${p.y + 4}" stroke="#5d4630" stroke-width="3.6"/>
    <line x1="${p.x + 13}" y1="${p.y - 14}" x2="${p.x + 15}" y2="${p.y + 4}" stroke="#5d4630" stroke-width="3.6"/>
    <polygon points="${p.x - 17},${p.y - 15} ${p.x},${p.y - 23} ${p.x + 17},${p.y - 15} ${p.x},${p.y - 8}" fill="#b57e52" stroke="${OUT}" stroke-width="2"/>
    <g transform="translate(${bx} ${by})">
      <polygon points="${p.x - 14},${p.y - 14} ${p.x - 12},${p.y - 40} ${p.x + 12},${p.y - 40} ${p.x + 14},${p.y - 14}" fill="#a9703f" stroke="${OUT}" stroke-width="2.2"/>
      <polygon points="${p.x - 9},${p.y - 18} ${p.x - 7.6},${p.y - 36} ${p.x + 7.6},${p.y - 36} ${p.x + 9},${p.y - 18}" fill="#bf8757"/>
    </g>`;
}
/* mesa + monitores + gaveteiro + CPU de um posto */
function deskEntity(id, post) {
  const r = deskRect(post);
  const f = Facing[post.facing];
  const seed = [...id].reduce((n, ch) => n + ch.charCodeAt(0), 0);
  let svg = shadowAt(post.a, post.b, post.director ? 78 : 56, 0.3);
  // gaveteiro sob um lado da mesa / CPU no outro
  if (!post.director) {
    if (f.da !== 0) {
      svg += isoBox(r.a + 0.08, r.b + 1.32, 0.94, 0.7, DESK_H - 5, "#9fabb7", "#8b98a5", "#788695");
      svg += cpuTower(r.a + 0.3, r.b + 0.12, seed);
    } else {
      svg += isoBox(r.a + 1.32, r.b + 0.08, 0.7, 0.94, DESK_H - 5, "#9fabb7", "#8b98a5", "#788695");
      svg += cpuTower(r.a + 0.12, r.b + 0.3, seed);
    }
  }
  svg += isoBox(r.a, r.b, r.w, r.d, DESK_H,
    post.director ? "#b57e52" : "#c08a5c", "#9c6c44", "#7d5636");
  // filete do tampo + painel frontal da mesa do diretor
  svg += isoBox(r.a, r.b, r.w, r.d, 4, post.director ? "#c08a5c" : "#c99768",
    "#a97a4e", "#8a623e", DESK_H);
  if (post.director) {
    const p1 = iso(r.a + r.w, r.b + 0.35), p2 = iso(r.a + r.w, r.b + r.d - 0.35);
    svg += `<polygon points="${p1.x},${p1.y - 8} ${p2.x},${p2.y - 8} ${p2.x},${p2.y - DESK_H + 7} ${p1.x},${p1.y - DESK_H + 7}" fill="#8a623e" stroke="${OUT}" stroke-width="1.8"/>`;
  }
  // monitores ao longo da largura
  const n = post.monitors || 1;
  for (let i = 0; i < n; i++) {
    const off = (i - (n - 1) / 2) * 0.78;
    const ma = f.da !== 0 ? post.a : post.a + off;
    const mb = f.da !== 0 ? post.b + off : post.b;
    svg += monitorAt(ma, mb, post.facing, seed + i * 3, post.light && i === 0);
  }
  svg += keyboardAt(post);
  const mp = iso(post.a - f.da * 0.32 + (f.da !== 0 ? 0 : 0.72),
                 post.b - f.db * 0.32 + (f.da !== 0 ? 0.72 : 0));
  svg += mug(mp.x, mp.y - DESK_H, "#e8e2d4", 0.92);
  svg += paperAt(post.a + (f.da !== 0 ? 0 : -0.72), post.b + (f.da !== 0 ? -0.72 : 0));
  return svg;
}

/* ================= personagens adultos pequenos =================
   Altura em pé 66 un.; cabeça 14 un. (21%); pernas 30 un. (45%);
   ombros 22 un. Vistas frente/costas em 3/4 (espelhadas p/ esquerda/
   direita) — as 4 direções isométricas, sem frontal chapado nem chibi. */
const OUTFITS = {
  "orquestrador":     { main: "#33415c", second: "#d9d4c7", pants: "#2c313a", beard: true, tie: true },
  "requisitos":       { main: "#8a7f6a", second: "#d9d4c7", pants: "#3a3f4a", glasses: true },
  "arquiteto":        { main: "#33415c", second: "#2a3648", pants: "#3a3f4a", beard: true, glasses: true },
  "design-ux":        { main: "#5d6d5a", second: "#d9d4c7", pants: "#7a6a53" },
  "banco-dados":      { main: "#6e4a4a", second: "#5c3d3d", pants: "#2c313a" },
  "back-end":         { main: "#46606e", second: "#3a505c", pants: "#2c313a", beard: true, hood: true },
  "front-end":        { main: "#7a6a53", second: "#d9d4c7", pants: "#33415c", badge: true },
  "tempo-real":       { main: "#46606e", second: "#d9d4c7", pants: "#2c313a", phones: true },
  "qa":               { main: "#5d6d5a", second: "#4c5a4a", pants: "#7a6a53", badge: true },
  "seguranca":        { main: "#3a3f4a", second: "#2c313a", pants: "#23262b", beard: true, glasses: true, badge: true, hair: "bald" },
  "revisor":          { main: "#4a5568", second: "#d9d4c7", pants: "#3a3f4a", glasses: true },
  "devops":           { main: "#5d6d5a", second: "#3a3f4a", pants: "#2c313a", beard: true, hair: "beanie" },
  "documentacao":     { main: "#6e4a4a", second: "#5d6d5a", pants: "#4a3f30" },
  "verificar-entrega":{ main: "#7a6a53", second: "#d9d4c7", pants: "#3a3f4a", badge: true },
};
function outfitOf(a) {
  return OUTFITS[a.id] || { main: mix(a.color, "#3a3f4a", 0.55), second: "#d9d4c7", pants: "#2c313a" };
}
function hairColorOf(a) {
  if (a.id === "revisor" || a.id === "arquiteto") return mix(a.hair, "#9aa0a3", 0.4);
  return mix(a.hair, "#241c16", 0.45);
}
function hairStyleOf(a) { return outfitOf(a).hair || a.hairStyle; }
function limb(x1, y1, x2, y2, w, fill) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${OUT}" stroke-width="${w + 3.4}" stroke-linecap="square"/>
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${fill}" stroke-width="${w}" stroke-linecap="square"/>`;
}
const handAt = (x, y, skin) => R(x - 3.2, y - 3.6, 6.4, 7.6, skin, `stroke="${OUT}" stroke-width="1.7"`);
function hairShape(a, view) {
  const h = hairColorOf(a), hd = shade(h, 0.7), hl = shade(h, 1.3);
  const style = hairStyleOf(a);
  if (style === "long") {
    if (view === "back")
      return `<polygon points="-8,-64 8,-64 9,-34 4,-30 -5,-30 -9,-36" fill="${hd}" stroke="${OUT}" stroke-width="1.9"/>
              ${R(-6, -60, 2.6, 26, h)}${R(3.4, -60, 2.6, 24, shade(h, 0.85))}`;
    return `<polygon points="-8,-58 -7,-65 0,-67 7,-65 8,-58 5,-62 -4,-62" fill="${h}" stroke="${OUT}" stroke-width="1.9"/>
      <polygon points="-8.4,-60 -5.6,-61 -5.6,-36 -8.4,-33" fill="${h}" stroke="${OUT}" stroke-width="1.7"/>
      <polygon points="8.4,-60 5.6,-61 5.6,-36 8.4,-33" fill="${hd}" stroke="${OUT}" stroke-width="1.7"/>
      ${R(-6, -65.4, 6, 2.2, hl)}`;
  }
  if (view === "back") {
    if (style === "bald") return `${R(-8, -58, 2.8, 8, h)}${R(5.2, -58, 2.8, 8, h)}`;
    if (style === "beanie")
      return `<polygon points="-8.4,-57 -7,-65 0,-67 7,-65 8.4,-57" fill="#4a4f57" stroke="${OUT}" stroke-width="1.9"/>${R(-8.4, -58.6, 16.8, 4.4, "#3a3f4a", `stroke="${OUT}" stroke-width="1.7"`)}`;
    return `<polygon points="-8,-63 -4,-66.4 5,-66.4 8,-63 8,-52 4,-50 -4,-50 -8,-52" fill="${h}" stroke="${OUT}" stroke-width="1.9"/>
            ${R(-6, -63, 2.6, 9, hl)}${R(3.6, -62, 2.2, 8, hd)}`;
  }
  switch (style) {
    case "curly":
      return [[-7,-62],[-2.4,-65.4],[3,-65.8],[7,-62],[-8.6,-57],[8.4,-57.4],[0,-67]].map(([x, y]) =>
        `<rect x="${x - 3.6}" y="${y - 3}" width="7.2" height="6.6" fill="${h}" stroke="${OUT}" stroke-width="1.7"/>`).join("") +
        R(-5.4, -66.4, 3.4, 2.2, hl);
    case "spiky":
      return `<polygon points="-8,-57 -7.4,-64 -3.8,-60.4 -1.8,-67 1,-61 4,-66.4 6,-60.6 8.4,-63.6 8,-56.6 4,-59.6 -3,-59.6" fill="${h}" stroke="${OUT}" stroke-width="1.9" stroke-linejoin="miter"/>${R(-5, -63, 4.4, 2.2, hl)}`;
    case "bun":
      return `<rect x="5" y="-63" width="7" height="6.6" fill="${hd}" stroke="${OUT}" stroke-width="1.7"/>
        <polygon points="-8,-56.6 -7.4,-64 -2.4,-66.8 4.6,-66.4 8,-62.6 8,-56.6 4,-59.6 -3.6,-59.6" fill="${h}" stroke="${OUT}" stroke-width="1.9"/>${R(-5.4, -65.4, 6, 2.2, hl)}`;
    case "beanie":
      return `<polygon points="-8.4,-57 -7,-65 0,-67 7,-65 8.4,-57" fill="#4a4f57" stroke="${OUT}" stroke-width="1.9"/>
        ${R(-8.4, -58.6, 16.8, 4.4, "#3a3f4a", `stroke="${OUT}" stroke-width="1.7"`)}
        ${[-6, -3, 0, 3, 6].map((x) => R(x, -58, 1.4, 3.2, "#2c313a")).join("")}`;
    case "bald":
      return `${R(-8, -58, 2.8, 8.4, h)}${R(5.2, -58, 2.8, 8.4, h)}${R(-3.4, -65.6, 6, 1.8, "#ffffff", 'opacity=".3"')}`;
    case "cap":
      return `<polygon points="-8,-58 -7,-64.4 0,-66.6 7,-64.4 8,-58" fill="#46606e" stroke="${OUT}" stroke-width="1.9"/>
        <polygon points="2,-59.6 13,-57.6 13,-55 3,-55.6" fill="#3a505c" stroke="${OUT}" stroke-width="1.7"/>`;
    default:
      return `<polygon points="-8,-56.4 -7.4,-64 -3,-66.8 4,-66.8 8,-63 8,-56.4 5,-59.4 -2,-59.8 -5.6,-57.6" fill="${h}" stroke="${OUT}" stroke-width="1.9"/>
        ${R(-8, -58.6, 2.2, 5.4, hd)}${R(5.8, -58.6, 2.2, 5.4, hd)}${R(-5.4, -65.4, 6.4, 2.2, hl)}`;
  }
}
function faceShape(a, pose) {
  const o = outfitOf(a), skin = a.skin, sd = shade(skin, 0.8);
  const beard = o.beard
    ? `<polygon points="-7.4,-54.6 -6.4,-47.4 -3,-44.8 3.6,-44.8 7,-47.4 7.4,-54.6 4.4,-51.6 -4,-51.6" fill="${hairColorOf(a)}"/>` : "";
  const glasses = o.glasses
    ? `<g fill="rgba(220,232,240,.13)" stroke="#1d2733" stroke-width="1.5">
         <rect x="-7" y="-58.6" width="6" height="5.6"/><rect x="1.6" y="-58.6" width="6" height="5.6"/>
         <line x1="-1" y1="-56.4" x2="1.6" y2="-56.4"/></g>` : "";
  const browY = pose === "bloqueado" ? -58.2 : -58.8;
  return `${beard}
    ${R(-6, browY, 4.2, 1.7, shade(hairColorOf(a), 0.85))}
    ${R(2.6, browY, 4.2, 1.7, shade(hairColorOf(a), 0.85))}
    ${R(-4.6, -56.6, 1.9, 2.9, "#26221f")}${R(3.8, -56.6, 1.9, 2.9, "#26221f")}
    ${R(0.2, -55.4, 2, 3.4, sd)}
    ${R(pose === "bloqueado" ? -1.6 : -2.2, -50.2, pose === "bloqueado" ? 3.8 : 4.8, 1.5, mix(skin, "#8a4a3a", 0.5))}
    ${glasses}`;
}
function torsoShape(a, view, seated) {
  const o = outfitOf(a), m = o.main, md = shade(m, 0.72), ml = shade(m, 1.18);
  const top = seated ? -46 : -52, bot = seated ? -23 : -29;
  // tronco 3/4: ombro próximo mais largo, lado SE em sombra
  const base = `<polygon points="-11,${top + 3} -8,${top} 7,${top} 11,${top + 4} 9,${bot + 6} 10,${bot} -10,${bot} -9,${bot + 6}" fill="${m}" stroke="${OUT}" stroke-width="2"/>
    <polygon points="4.6,${top} 11,${top + 4} 9,${bot + 6} 10,${bot} 4,${bot}" fill="${md}" opacity=".85"/>
    <polygon points="-10.4,${top + 4} -7.6,${top + 1} -6.4,${bot + 4} -8.6,${bot + 4}" fill="${ml}" opacity=".8"/>`;
  if (view === "back") {
    return base + `${R(-0.8, top + 2, 1.8, bot - top - 6, md)}${R(-8.6, top + 6, 17, 1.8, md)}
      ${o.hood ? `<polygon points="-7,${top} 7,${top} 5.4,${top + 11} -5.4,${top + 11}" fill="${md}" stroke="${OUT}" stroke-width="1.8"/>` : ""}`;
  }
  let detail = "";
  if (o.tie) {
    detail = `<polygon points="-4.6,${top + 1} 4.6,${top + 1} 3,${bot + 8} -3,${bot + 8}" fill="${o.second}"/>
      <polygon points="-5.6,${top + 1} -2,${top + 1} -3.4,${top + 13} -7,${top + 7}" fill="${md}"/>
      <polygon points="5.6,${top + 1} 2,${top + 1} 3.4,${top + 13} 7,${top + 7}" fill="${shade(m, 0.6)}"/>
      ${R(-1.1, top + 5, 2.4, 13, mix(a.color, "#3a3f4a", 0.4))}`;
  } else if (o.hood) {
    detail = `<polygon points="-6.6,${top + 1} 6.6,${top + 1} 5,${top + 7} -5,${top + 7}" fill="${md}"/>
      ${R(-3, top + 6, 1.4, 7, o.second)}${R(2.4, top + 6, 1.4, 7, o.second)}
      <polygon points="-6.6,${bot + 7} 6.6,${bot + 7} 4.6,${bot + 1} -4.6,${bot + 1}" fill="${md}"/>`;
  } else {
    detail = `<polygon points="-5,${top + 1} 0,${top + 5.4} 5,${top + 1} 6.6,${top + 4.4} 0,${top + 8.4} -6.6,${top + 4.4}" fill="${md}"/>
      ${R(-0.8, top + 8, 1.7, bot - top - 12, md)}
      ${[0, 1, 2].map((i) => R(-0.1, top + 12 + i * 6, 1.5, 1.5, o.second)).join("")}
      ${R(4.2, top + 11, 4.4, 4.4, md, 'opacity=".85"')}`;
  }
  const badge = o.badge
    ? `${R(4.8, top + 8, 1.3, 6.4, "#1d2733")}${R(3.2, top + 14.4, 4.8, 6.4, "#e8e2d4", `stroke="${OUT}" stroke-width="1.4"`)}${R(4.2, top + 16.2, 2.8, 1.4, mix(a.color, "#3a3f4a", 0.35))}`
    : "";
  return base + detail + badge;
}
function armsShape(a, pose, view, seated) {
  const o = outfitOf(a), sleeve = o.main, sd = shade(sleeve, 0.72), skin = a.skin;
  const shY = seated ? -43 : -49;
  const arm = (side, ex, ey, hx, hy, cls = "") => {
    const sx = side * 10.4;
    const inner = `${limb(sx, shY, ex, ey, 5.6, side < 0 ? sleeve : sd)}
      ${limb(ex, ey, hx, hy, 4.6, side < 0 ? shade(sleeve, 0.92) : shade(sd, 0.92))}
      ${handAt(hx, hy, skin)}`;
    return cls ? `<g class="${cls}">${inner}</g>` : inner;
  };
  switch (pose) {
    case "trabalhando": // antebraços p/ o teclado, digitando
      return arm(-1, -14.6, -33, -7.6, -27.4, "arm-type-l") +
             arm(1, 14.6, -33, 7.6, -27.4, "arm-type-r");
    case "aguardando": // pasta/papel na frente
      return `${arm(-1, -14.6, -36, -8.6, -32)}${arm(1, 14.6, -36, 8.6, -32)}
        <g transform="rotate(-3 0 -36)"><rect x="-11" y="-46" width="22" height="19" fill="#e8e2d4" stroke="${OUT}" stroke-width="1.9"/>
        ${R(-11, -46, 22, 3.8, "#8a6844")}${[0, 1, 2].map((i) => R(-7.4, -39.4 + i * 4.6, 14.8 - i * 3, 1.8, "#9aa3ad")).join("")}
        <path d="M-7 -29.4 l2.6 2.6 l4.6 -5" stroke="#557d47" stroke-width="1.9" fill="none"/></g>
        ${handAt(-9.4, -31, skin)}${handAt(9.4, -31, skin)}`;
    case "bloqueado": // mão na cabeça + celular na outra
      return `${arm(-1, -15, -42, -6.4, -59)}${arm(1, 14.6, -36, 2.4, -31)}
        ${R(-1.4, -37.4, 5.6, 9, "#1c232f", `stroke="${OUT}" stroke-width="1.7" transform="rotate(8 1.4 -33)"`)}`;
    case "concluido": // braço erguido com xícara
      return `${arm(-1, -14.6, -36, -14.6, -24)}${arm(1, 15.4, -56, 18, -70)}${mug(19, -72, "#e8e2d4", 0.95)}`;
    case "apresentando": // braço estendido p/ o quadro
      return `${arm(-1, -14.6, -36, -13, -25)}${arm(1, 17, -50, 26, -56)}`;
    case "livre":
    case "cafe":
      return seated
        ? `${arm(-1, -14.6, -33, -8, -27)}${arm(1, 14.6, -35, 12.4, -36)}${mug(14, -37, "#e8e2d4", 0.95)}`
        : `${arm(-1, -14.4, -36, -14.4, -24)}${arm(1, 14.6, -38, 12.6, -38)}${mug(14.4, -39, "#e8e2d4", 0.95)}`;
    case "andando":
      return arm(-1, -14.2, -36, -14.8, -23.6, "arm-walk-l") +
             arm(1, 14.2, -36, 14.8, -23.6, "arm-walk-r");
    default:
      return arm(-1, -14.4, -36, -14.8, -23.6) + arm(1, 14.4, -36, 14.8, -23.6);
  }
}
function legsShape(a, pose, seated) {
  const o = outfitOf(a), p = o.pants, pd = shade(p, 0.72);
  const shoe = (x) => `<polygon points="${x},-3.4 ${x + 9.4},-3.4 ${x + 10.6},0 ${x},0" fill="#1a1e26" stroke="${OUT}" stroke-width="1.7"/>`;
  if (seated) {
    return `${R(-10, -26, 20, 4.4, "#23262b")}${R(-2.2, -25.4, 4.4, 3, "#8b98a5")}
      <polygon points="-10,-23 -2,-23 0.4,-11 -12.6,-10" fill="${p}" stroke="${OUT}" stroke-width="1.9"/>
      <polygon points="2,-23 10,-23 12.6,-10 0.4,-11" fill="${pd}" stroke="${OUT}" stroke-width="1.9"/>
      <polygon points="-12.6,-10 -4.6,-11 -5.4,-2 -11.6,-2" fill="${shade(p, 0.9)}" stroke="${OUT}" stroke-width="1.9"/>
      <polygon points="4.6,-11 12.6,-10 11.6,-2 5.4,-2" fill="${pd}" stroke="${OUT}" stroke-width="1.9"/>
      ${shoe(-12.4)}${shoe(3.4)}`;
  }
  const belt = `${R(-10, -32.4, 20, 4.4, "#23262b")}${R(-2.2, -31.8, 4.4, 3, "#8b98a5")}`;
  if (pose === "andando") {
    const leg = (side, cls) => `<g class="${cls}">
      <polygon points="${side < 0 ? -9.6 : 1.6},-29 ${side < 0 ? -1.6 : 9.6},-29 ${side < 0 ? -2.4 : 8.6},-2.6 ${side < 0 ? -8.6 : 2.4},-2.6" fill="${side < 0 ? p : pd}" stroke="${OUT}" stroke-width="1.9"/>
      ${shoe(side < 0 ? -9.4 : 1.4)}</g>`;
    return belt + leg(1, "leg-walk-r") + leg(-1, "leg-walk-l");
  }
  return `${belt}
    <polygon points="-9.6,-29 -1.6,-29 -2.4,-2.6 -8.6,-2.6" fill="${p}" stroke="${OUT}" stroke-width="1.9"/>
    <polygon points="1.6,-29 9.6,-29 8.6,-2.6 2.4,-2.6" fill="${pd}" stroke="${OUT}" stroke-width="1.9"/>
    ${R(-6.2, -25, 1.4, 19, shade(p, 1.18), 'opacity=".6"')}
    ${R(-8.6, -6.4, 6.2, 3.2, pd)}${R(2.4, -6.4, 6.2, 3.2, shade(p, 0.6))}
    ${shoe(-9.4)}${shoe(1.4)}`;
}
function character(a, pose, seated = false, view = "front") {
  const skin = a.skin, sd = shade(skin, 0.8);
  const headTop = seated ? -60 : -66, chin = headTop + 14;
  const phones = outfitOf(a).phones && pose === "trabalhando" && view !== "back"
    ? `<path d="M-8.6 ${headTop + 7} L-8.6 ${headTop + 1} L8.6 ${headTop + 1} L8.6 ${headTop + 7}" fill="none" stroke="#1d2733" stroke-width="3"/>
       ${R(-11.4, headTop + 4.4, 5, 9.4, "#33415c", `stroke="${OUT}" stroke-width="1.7"`)}
       ${R(6.4, headTop + 4.4, 5, 9.4, "#33415c", `stroke="${OUT}" stroke-width="1.7"`)}` : "";
  let head;
  if (view === "back") {
    head = `${R(-3.2, chin - 1, 6.4, 5.4, sd)}
      <polygon points="-7.6,${headTop + 3} -4,${headTop} 4.6,${headTop} 7.6,${headTop + 3} 7.6,${chin - 2.6} 4,${chin} -4,${chin} -7.6,${chin - 2.6}" fill="${skin}" stroke="${OUT}" stroke-width="1.9"/>
      <g transform="translate(0 ${headTop + 66})">${hairShape(a, "back")}</g>`;
  } else {
    head = `${R(-3.2, chin - 1, 6.4, 5.4, sd)}${R(-3.2, chin - 1, 6.4, 2.2, shade(skin, 0.66))}
      ${R(-9.8, headTop + 7.4, 2.8, 5.8, skin, `stroke="${OUT}" stroke-width="1.7"`)}
      ${R(7, headTop + 7.4, 2.8, 5.8, sd, `stroke="${OUT}" stroke-width="1.7"`)}
      <polygon points="-7.6,${headTop + 3.4} -4.6,${headTop} 5,${headTop} 7.6,${headTop + 3.4} 7.6,${chin - 2.6} 4.4,${chin} -4,${chin} -7.6,${chin - 2.6}" fill="${skin}" stroke="${OUT}" stroke-width="1.9"/>
      <polygon points="4,${headTop + 0.6} 7.6,${headTop + 3.4} 7.6,${chin - 2.6} 4.4,${chin} 3,${chin}" fill="${sd}" opacity=".5"/>
      <g transform="translate(0 ${headTop + 66})">${faceShape(a, pose)}${hairShape(a, "front")}</g>`;
  }
  const longBack = hairStyleOf(a) === "long" && view !== "back"
    ? `<g transform="translate(0 ${headTop + 66})"><polygon points="-8.6,-62 8.6,-62 9,-34 4,-30 -5,-30 -9,-36" fill="${shade(hairColorOf(a), 0.66)}" stroke="${OUT}" stroke-width="1.7"/></g>` : "";
  return `<g class="char-body">
    ${longBack}
    ${legsShape(a, pose, seated)}
    ${torsoShape(a, view, seated)}
    ${armsShape(a, pose, view, seated)}
    ${head}
    ${phones}
  </g>`;
}
/* grupo do agente na cena; (a,b) = pés na grade */
function agentGroup(a, pos, pose, seated, view, flip) {
  const p = iso(pos.a, pos.b);
  const walking = pose === "andando";
  const st = STATUSES[a.status];
  return `<g class="agent pose-${a.status}${walking ? " walking" : ""}" data-agent="${a.id}"
      data-sort="${depthOf(pos.a, pos.b).toFixed(2)}" data-view="${view}"
      transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(1.14)"${walking && walks[a.id] ? ` style="--step:${(150 / walks[a.id].speed).toFixed(3)}s"` : ""}
      tabindex="0" role="button" aria-label="${esc(a.name)} — ${esc(st.label)}">
    <title>${esc(SHORT[a.id] || a.name)} — ${esc(st.label)}${a.task ? ": " + esc(a.task) : ""}</title>
    <polygon class="focus-ring" opacity="0" points="0,-8 30,7 0,22 -30,7" fill="none" stroke="#7fb5ad" stroke-width="2.6" stroke-dasharray="7 5"/>
    <ellipse cx="0" cy="4" rx="21" ry="7" fill="#141c28" opacity=".3"/>
    <g class="char-flip" transform="scale(${flip} 1)">${character(a, pose, seated, view)}</g>
  </g>`;
}

/* lugares em pé por status (ordem = preferência) */
const SPOTS = {
  aguardando: [ // whiteboard / reunião (nordeste) e centro
    { a: 13.7, b: 2.2, pose: "apresentando", flip: 1 },
    { a: 16.6, b: 4.9, pose: "aguardando", flip: -1 },
    { a: 12.7, b: 3.4, pose: "aguardando", flip: 1 },
    { a: 17.3, b: 3.1, pose: "aguardando", flip: -1 },
    { a: 13.9, b: 4.6, pose: "aguardando", flip: 1 },
    { a: 11.6, b: 4.8, pose: "aguardando", flip: 1 },
    { a: 15.0, b: 5.9, pose: "aguardando", flip: -1 },
    { a: 12.2, b: 6.2, pose: "aguardando", flip: 1 },
    { a: 16.1, b: 3.8, pose: "aguardando", flip: -1 },
    { a: 11.0, b: 7.2, pose: "aguardando", flip: 1 },
    { a: 14.4, b: 7.6, pose: "aguardando", flip: -1 },
    { a: 10.9, b: 5.4, pose: "aguardando", flip: 1 },
    { a: 13.2, b: 6.8, pose: "aguardando", flip: -1 },
    { a: 12.6, b: 8.2, pose: "aguardando", flip: 1 },
    { a: 15.8, b: 6.2, pose: "aguardando", flip: -1 },
    { a: 10.6, b: 8.6, pose: "aguardando", flip: 1 },
  ],
  bloqueado: [ // diante da mesa de coordenação e perto da reunião
    { a: 5.0, b: 11.0, pose: "bloqueado", flip: -1 },
    { a: 5.1, b: 12.5, pose: "bloqueado", flip: -1 },
    { a: 5.0, b: 14.0, pose: "bloqueado", flip: -1 },
    { a: 5.9, b: 11.7, pose: "bloqueado", flip: -1 },
    { a: 5.9, b: 13.3, pose: "bloqueado", flip: -1 },
    { a: 12.6, b: 5.0, pose: "bloqueado", flip: 1 },
    { a: 17.5, b: 4.8, pose: "bloqueado", flip: -1 },
    { a: 7.5, b: 10.2, pose: "bloqueado", flip: -1 },
    { a: 7.5, b: 12.6, pose: "bloqueado", flip: -1 },
    { a: 11.0, b: 6.9, pose: "bloqueado", flip: 1 },
    { a: 16.2, b: 7.2, pose: "bloqueado", flip: -1 },
    { a: 10.5, b: 8.3, pose: "bloqueado", flip: 1 },
    { a: 18.1, b: 8.2, pose: "bloqueado", flip: -1 },
    { a: 6.6, b: 9.6, pose: "bloqueado", flip: -1 },
    { a: 7.4, b: 14.6, pose: "bloqueado", flip: -1 },
    { a: 15.0, b: 5.6, pose: "bloqueado", flip: -1 },
  ],
  cafe: [ // canto café (sudeste) e arredores
    { a: 19.4, b: 11.0, flip: 1 },
    { a: 20.9, b: 15.0, sitting: true, flip: -1 },
    { a: 18.3, b: 11.7, flip: 1 },
    { a: 16.9, b: 8.5, flip: 1 },
    { a: 20.7, b: 13.3, flip: -1 },
    { a: 18.9, b: 14.3, sitting: true, flip: 1 },
    { a: 17.3, b: 10.4, flip: 1 },
    { a: 21.8, b: 14.9, flip: -1 },
    { a: 19.1, b: 12.7, flip: 1 },
    { a: 18.7, b: 15.3, sitting: true, flip: 1 },
    { a: 20.4, b: 11.9, flip: -1 },
    { a: 16.3, b: 15.7, flip: 1 },
    { a: 21.7, b: 10.1, flip: -1 },
    { a: 18.3, b: 9.3, flip: 1 },
    { a: 15.4, b: 8.0, flip: 1 },
    { a: 21.9, b: 16.1, flip: -1 },
    { a: 17.6, b: 11.3, flip: 1 },
    { a: 19.9, b: 9.1, flip: -1 },
  ],
};
function cubicleBounds(post) {
  const r = deskRect(post), c = chairSpot(post);
  return {
    a1: Math.min(r.a, c.a - 0.45), a2: Math.max(r.a + r.w, c.a + 0.45),
    b1: Math.min(r.b, c.b - 0.45), b2: Math.max(r.b + r.d, c.b + 0.45),
  };
}
function computeLayout() {
  const byStatus = {};
  for (const a of agents) (byStatus[a.status] = byStatus[a.status] || []).push(a);
  const map = {}, nextSlots = {}, takenPos = [];
  const farEnough = (a, b) => takenPos.every((p) => Math.hypot(p.a - a, p.b - b) >= 1.02);
  // trabalhando: cada um na própria mesa
  for (const a of byStatus.trabalhando || []) {
    const post = POSTS[a.id];
    if (!post) continue;
    const c = chairSpot(post);
    const view = (post.facing === "NO" || post.facing === "NE") ? "back" : "front";
    const flip = (post.facing === "NO" || post.facing === "SO") ? -1 : 1;
    map[a.id] = { a: c.a, b: c.b, pose: "trabalhando", sitting: true, view, flip, key: `mesa:${a.id}` };
    nextSlots[a.id] = map[a.id].key;
    takenPos.push(c);
  }
  const groups = [
    ["aguardando", byStatus.aguardando || []],
    ["bloqueado", byStatus.bloqueado || []],
    ["cafe", [...(byStatus.concluido || []), ...(byStatus.livre || [])]],
  ];
  for (const [cat, list] of groups) {
    const pool = SPOTS[cat].map((s, i) => ({ ...s, key: `${cat}:${i}` }));
    const used = new Set(), assigned = new Map();
    for (const a of list) { // mantém o lugar se já estava nele
      const spot = pool.find((sp) => sp.key === prevSlots[a.id] && !used.has(sp.key) && farEnough(sp.a, sp.b));
      if (spot) { assigned.set(a.id, spot); used.add(spot.key); takenPos.push(spot); }
    }
    for (const a of list) {
      if (assigned.has(a.id)) continue;
      const spot = pool.find((sp) => !used.has(sp.key) && farEnough(sp.a, sp.b))
        || pool.find((sp) => !used.has(sp.key));
      if (spot) { assigned.set(a.id, spot); used.add(spot.key); takenPos.push(spot); }
    }
    for (const a of list) {
      const spot = assigned.get(a.id);
      if (!spot) continue;
      const pose = cat === "cafe" ? (a.status === "concluido" ? "concluido" : "cafe") : spot.pose;
      map[a.id] = { a: spot.a, b: spot.b, pose, sitting: !!spot.sitting,
                    view: "front", flip: spot.flip || 1, key: spot.key };
      nextSlots[a.id] = spot.key;
    }
  }
  prevSlots = nextSlots;
  return map;
}

/* ================= cena ================= */
function tileFill(a, b) {
  const ca = a + 0.5, cb = b + 0.5;
  if (ca >= 8 && ca < 10 && cb >= 2) return "#5b6f89";                    // corredor
  if (cb >= 12 && cb < 13 && ca >= 5.5 && ca < 8) return "#5b6f89";       // ramal coordenação
  if (ca >= 0.5 && ca < 5.5 && cb >= 9.5 && cb < 15.5) {                 // tapete
    const edge = ca < 1.5 || ca >= 4.5 || cb < 10.5 || cb >= 14.5;
    return edge ? "#46507a" : "#59628f";
  }
  if (ca >= 18 && cb >= 10) return (a + b) % 2 ? "#c2b096" : "#cbb69c";   // café, tom quente
  const h = (a * 7 + b * 13) % 5;
  return h < 3 ? "#cbbda3" : "#bfae93";
}
function floorSVG() {
  let out = "";
  // espessura da laje nas bordas frontais
  const sw1 = iso(0, GB), sw2 = iso(GA, GB), se2 = iso(GA, 0);
  out += poly([sw1, sw2, { x: sw2.x, y: sw2.y + 24 }, { x: sw1.x, y: sw1.y + 24 }], "#6d6154");
  out += poly([sw2, se2, { x: se2.x, y: se2.y + 24 }, { x: sw2.x, y: sw2.y + 24 }], "#5d5247");
  for (let b = 0; b < GB; b++) for (let a = 0; a < GA; a++) {
    const c1 = iso(a, b), c2 = iso(a + 1, b), c3 = iso(a + 1, b + 1), c4 = iso(a, b + 1);
    out += `<polygon points="${P([c1, c2, c3, c4])}" fill="${tileFill(a, b)}" stroke="#93876f" stroke-width="1.4"/>`;
  }
  // filetes e linha central tracejada do corredor
  const line = (a1, b1, a2, b2, color, w, dash = "") => {
    const p1 = iso(a1, b1), p2 = iso(a2, b2);
    return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${color}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
  };
  out += line(8, 2, 8, 17, "#a9bfd1", 2.6) + line(10, 2, 10, 17, "#a9bfd1", 2.6);
  out += line(9, 2.3, 9, 16.8, "#a9bfd1", 2.6, "17 11");
  out += line(5.5, 12, 8, 12, "#a9bfd1", 2.2) + line(5.5, 13, 8, 13, "#a9bfd1", 2.2);
  out += line(8, 2, 10, 2, "#a9bfd1", 2.6);
  return out;
}
function wallsSVG() {
  let out = "";
  out += isoWall(0, 0, GA, 0, WALL_H, "#cfe0d2", "#e6efe4");   // parede NE
  out += isoWall(0, 0, 0, GB, WALL_H, "#b9cfc0", "#d8e6da");   // parede NO
  const skirt = (a1, b1, a2, b2) => {
    const p1 = iso(a1, b1), p2 = iso(a2, b2);
    return `<line x1="${p1.x}" y1="${p1.y - 9}" x2="${p2.x}" y2="${p2.y - 9}" stroke="#9db4a4" stroke-width="9"/>`;
  };
  out += skirt(0, 0, GA, 0) + skirt(0, 0, 0, GB);
  // relógio na parede NO
  const cp = iso(0, 6.4);
  const now = new Date();
  const secA = now.getSeconds() * 6, minA = now.getMinutes() * 6 + secA / 60;
  const hourA = (now.getHours() % 12) * 30 + minA / 12;
  out += `<g transform="translate(${cp.x + 26} ${cp.y - 40})">
    <circle r="15" fill="#eceade" stroke="#4a3f30" stroke-width="3.4"/>
    <line class="clock-hour" style="transform-origin:0 0;--a0:${hourA}deg" x1="0" y1="0" x2="0" y2="-7.6" stroke="#2c313a" stroke-width="2.6"/>
    <line class="clock-minute" style="transform-origin:0 0;--a0:${minA - 90}deg" x1="0" y1="0" x2="10.4" y2="0" stroke="#2c313a" stroke-width="2"/>
    <line class="clock-second" style="transform-origin:0 0;--a0:${secA}deg" x1="0" y1="3.6" x2="0" y2="-11.4" stroke="#a85f45" stroke-width="1.3"/>
    <circle r="1.9" fill="#4a3f30"/></g>`;
  // placa da área de coordenação na parede NO
  out += `<g transform="matrix(0.894 -0.447 0 1 ${iso(0, 14.6).x} ${iso(0, 14.6).y - 52})">
    ${R(0, 0, 168, 30, "#2e3542", `stroke="${OUT}" stroke-width="2.4"`)}
    <text x="84" y="20.5" text-anchor="middle" font-size="16.5" font-weight="700" letter-spacing="3.4" fill="#d7e1ea" font-family="monospace">COORDENAÇÃO</text></g>`;
  return out;
}
function whiteboardEntity() {
  // quadro em cavalete perto da parede NE, virado p/ o corredor
  const a0 = 13.9, b0 = 1.15, w = 150, h = 62, z = 20;
  const p1 = iso(a0, b0), p2 = iso(a0 + 2.35, b0);
  let svg = shadowAt(a0 + 1.17, b0 + 0.25, 62, 0.3);
  svg += `<line x1="${p1.x + 14}" y1="${p1.y - z}" x2="${p1.x + 4}" y2="${p1.y + 4}" stroke="#5d6a76" stroke-width="4"/>
          <line x1="${p2.x - 14}" y1="${p2.y - z}" x2="${p2.x - 4}" y2="${p2.y + 4}" stroke="#5d6a76" stroke-width="4"/>
          ${R(p1.x, p1.y + 2, 7, 5, "#2c313a")}${R(p2.x - 7, p2.y + 2, 7, 5, "#2c313a")}`;
  let inner = R(0, 0, w, h, "#eceade", `stroke="#7c8894" stroke-width="4"`);
  inner += R(12, 11, 30, 19, "#dfe5ea", `stroke="#5b6f89" stroke-width="2.4"`) +
    R(58, 11, 30, 19, "#e7dfd2", `stroke="#b08968" stroke-width="2.4"`) +
    R(104, 11, 30, 19, "#dde6da", `stroke="#63915f" stroke-width="2.4"`) +
    `<path d="M42 20.5 h13 M88 20.5 h13" stroke="#5b6f89" stroke-width="2.6"/>` +
    `<path d="M51 16 l6 4.5 l-6 4.5 M97 16 l6 4.5 l-6 4.5" stroke="#5b6f89" stroke-width="2.4" fill="none"/>` +
    R(12, 39, 52, 4, "#9aa3ad") + R(12, 47, 38, 4, "#b9b2a2") +
    [0.4, 0.75, 0.55].map((v, i) => R(96 + i * 14, 54 - v * 18, 9, v * 18, ["#5b6f89", "#b08968", "#63915f"][i])).join("");
  svg += `<g transform="matrix(0.894 0.447 0 1 ${p1.x} ${p1.y - z - h})">${inner}</g>`;
  return svg;
}
function coffeeEntities() {
  const out = [];
  const push = (a, b, svg) => out.push({ d: depthOf(a, b), svg: `<g data-sort="${depthOf(a, b).toFixed(2)}">${svg}</g>` });
  // balcão em L + máquina + xícaras
  let counter = shadowAt(21.85, 12.1, 76, 0.3) +
    isoBox(21.2, 10.2, 1.3, 3.8, 38, "#8a7260", "#6e5a49", "#5d4c3d") +
    isoBox(19.9, 13.1, 1.3, 0.95, 38, "#8a7260", "#6e5a49", "#5d4c3d");
  counter += isoBox(21.42, 10.55, 0.85, 0.85, 30, "#3a4354", "#333b47", "#262e3a", 38);
  const mp = iso(21.85, 11.4);
  counter += `<rect class="led-blink" x="${mp.x - 3}" y="${mp.y - 38 - 24}" width="5" height="5" fill="#e05a4e"/>` +
    R(mp.x - 9, mp.y - 38 - 14, 18, 4, "#c0c8d2") + mug(mp.x, mp.y - 38 - 2, "#e8e2d4", 0.95);
  const c1 = iso(21.7, 12.6), c2 = iso(21.6, 13.5), c3 = iso(20.5, 13.55);
  counter += mug(c1.x, c1.y - 38, "#d8c9a3", 0.9) + mug(c2.x, c2.y - 38, "#e8e2d4", 0.9) +
    mug(c3.x, c3.y - 38, "#9fb4a8", 0.9);
  counter += isoBox(21.55, 12.95, 0.5, 0.5, 17, "#b08968", "#9a7a52", "#7d6242", 38); // pote
  push(21.85, 12.1, counter);
  // placa CAFÉ sobre o balcão
  const sp = iso(19.8, 8.9);
  push(19.8, 8.9, `<line x1="${sp.x - 34}" y1="${sp.y - 66}" x2="${sp.x - 34}" y2="${sp.y - 8}" stroke="#5d4630" stroke-width="3.4"/>
    <line x1="${sp.x + 34}" y1="${sp.y - 66}" x2="${sp.x + 34}" y2="${sp.y - 8}" stroke="#5d4630" stroke-width="3.4"/>
    <g transform="matrix(0.894 0.447 0 1 ${sp.x - 52} ${sp.y - 96})">
      ${R(0, 0, 116, 30, "#2e3542", `stroke="${OUT}" stroke-width="2.4"`)}
      <text x="58" y="21" text-anchor="middle" font-size="18" font-weight="700" letter-spacing="5" fill="#d8c9a3" font-family="monospace">CAFÉ</text></g>`);
  // geladeira
  push(20.8, 9.95, shadowAt(20.8, 9.95, 34) + isoBox(20.3, 9.5, 1.0, 0.9, 66, "#9fabb7", "#8b98a5", "#788695") +
    (() => { const p = iso(21.3, 9.95); return `<line x1="${p.x - 22}" y1="${p.y - 42}" x2="${p.x + 16}" y2="${p.y - 23}" stroke="${OUT}" stroke-width="2.4"/>` +
      R(p.x + 8, p.y - 58, 3.4, 18, "#4a5560") + R(p.x - 16, p.y - 56, 13, 16, "#e8e2d4", `stroke="${OUT}" stroke-width="1.6"`); })());
  // mesinha redonda + cadeiras
  const tp = iso(19.9, 14.35);
  push(19.9, 14.35, `${shadowAt(19.9, 14.35, 42)}
    <rect x="${tp.x - 4}" y="${tp.y - 26}" width="8" height="26" fill="#5d4630"/>
    <ellipse cx="${tp.x}" cy="${tp.y - 26}" rx="44" ry="17" fill="#7d5636" stroke="${OUT}" stroke-width="2.2"/>
    <ellipse cx="${tp.x}" cy="${tp.y - 30}" rx="44" ry="17" fill="#9c6c44" stroke="${OUT}" stroke-width="2.2"/>
    ${mug(tp.x - 18, tp.y - 32, "#e8e2d4", 0.92)}${mug(tp.x + 17, tp.y - 29, "#d8c9a3", 0.92)}`);
  push(18.9, 14.3, visitorChair(18.9, 14.3, "SE"));
  push(20.9, 15.0, visitorChair(20.9, 15.0, "NO"));
  // sofá
  push(18.9, 15.1, shadowAt(18.9, 15.1, 62, 0.3) +
    isoBox(17.9, 14.75, 2.1, 0.95, 26, "#718576", "#5f7263", "#4a5c4f") +
    isoBox(17.9, 15.35, 2.1, 0.35, 44, "#5f7263", "#4a5c4f", "#3d4c41") +
    isoBox(17.9, 14.75, 0.35, 0.95, 38, "#667a6a", "#55685a", "#46584b") +
    isoBox(19.65, 14.75, 0.35, 0.95, 38, "#667a6a", "#55685a", "#46584b"));
  // banquetas junto ao balcão
  for (const [a, b] of [[20.55, 11.15], [20.55, 12.45]]) {
    const p = iso(a, b);
    push(a, b, `${shadowAt(a, b, 19)}
      <line x1="${p.x}" y1="${p.y - 4}" x2="${p.x}" y2="${p.y - 27}" stroke="#3a3f4a" stroke-width="4.4"/>
      <ellipse cx="${p.x}" cy="${p.y - 29}" rx="17" ry="7.4" fill="#7d5636" stroke="${OUT}" stroke-width="2"/>
      <ellipse cx="${p.x}" cy="${p.y - 32}" rx="17" ry="7.4" fill="#9c6c44" stroke="${OUT}" stroke-width="2"/>`);
  }
  return out;
}
function decorEntities() {
  const out = [];
  const push = (a, b, svg) => out.push({ d: depthOf(a, b), svg: `<g data-sort="${depthOf(a, b).toFixed(2)}">${svg}</g>` });
  // arquivos na parede NE / centro-norte
  push(12.65, 0.65, cabinet(12.25, 0.3, 0.85, 0.7, 58));
  push(17.65, 0.65, cabinet(17.25, 0.3, 0.85, 0.7, 48));
  push(10.45, 0.65, cabinet(9.9, 0.3, 1.1, 0.7, 52));
  push(11.35, 0.85, plant(11.35, 0.85, 1));
  // mesa de apoio da reunião
  push(15.1, 5.3, shadowAt(15.1, 5.3, 48, 0.3) +
    isoBox(14.35, 4.85, 1.5, 0.9, 32, "#c08a5c", "#9c6c44", "#7d5636") +
    paperAt(14.85, 5.25, 32) + paperAt(15.45, 5.4, 32));
  // sala de coordenação: arquivo, planta, visitantes, divisória parcial
  push(0.95, 10.35, cabinet(0.5, 9.95, 0.9, 0.8, 56));
  push(0.85, 15.55, plant(0.85, 15.55, 1.08));
  push(4.35, 11.15, visitorChair(4.35, 11.15, "NO"));
  push(4.55, 13.95, visitorChair(4.55, 13.95, "NO"));
  out.push({ d: depthOf(5.5, 10.7), svg: `<g data-sort="${depthOf(5.5, 10.7).toFixed(2)}">${isoWall(5.5, 9.5, 5.5, 12, 42, "#79ada4", "#c4dcd2")}</g>` });
  // plantas restantes (máx. 4 no andar)
  push(22.25, 15.9, plant(22.25, 15.9, 1.02));
  push(22.35, 0.85, plant(22.35, 0.85, 0.94));
  // caixas / servidor no centro-oeste livre
  push(2.2, 7.6, shadowAt(2.2, 7.6, 40, 0.3) +
    isoBox(1.75, 7.2, 0.95, 0.8, 34, "#b5966f", "#9a7a52", "#7d6242") +
    isoBox(1.95, 7.32, 0.7, 0.6, 28, "#c2a37a", "#a98a64", "#8f7350", 34));
  push(6.9, 8.3, shadowAt(6.9, 8.3, 32, 0.3) +
    isoBox(6.55, 7.95, 0.72, 0.72, 72, "#333c49", "#2c3644", "#232b36") +
    [0, 1, 2, 3].map((i) => {
      const p = iso(7.27, 8.31);
      return `<rect class="led-blink" style="animation-delay:${i * 0.43}s" x="${p.x - 14}" y="${p.y - 62 + i * 15}" width="4.4" height="4.4" fill="${i % 2 ? "#e0a83c" : "#57c46a"}"/>` +
        R(p.x - 6, p.y - 62 + i * 15, 15, 3, "#171d26");
    }).join(""));
  return out;
}
function sceneSVG() {
  const entities = [];
  const push = (d, svg) => entities.push({ d, svg: `<g data-sort="${d.toFixed(2)}">${svg}</g>` });
  for (const e of decorEntities()) entities.push(e);
  for (const e of coffeeEntities()) entities.push(e);
  entities.push({ d: depthOf(15.1, 1.4), svg: `<g data-sort="${depthOf(15.1, 1.4).toFixed(2)}">${whiteboardEntity()}</g>` });
  for (const [id, post] of Object.entries(POSTS)) {
    // divisórias nos dois lados do fundo (NO e NE) do cubículo
    if (!post.director) {
      const bd = cubicleBounds(post);
      push(depthOf(bd.a1, post.b), isoWall(bd.a1, bd.b1, bd.a1, bd.b2, PART_H, "#79ada4", "#c4dcd2"));
      push(depthOf(post.a, bd.b1), isoWall(bd.a1, bd.b1, bd.a2, bd.b1, PART_H, "#a7c6bc", "#c4dcd2"));
    }
    const c = chairSpot(post);
    const chairOff = post.facing === "NO" ? 0.22 : -0.22;
    push(depthOf(c.a, c.b) + chairOff, officeChair(c.a, c.b, post.facing, !!post.director));
    push(depthOf(post.a, post.b) + 0.08, deskEntity(id, post));
  }
  for (const a of agents) {
    const t = layout[a.id];
    if (!t) continue;
    const pos = positions[a.id] || { a: t.a, b: t.b };
    const walking = !!walks[a.id];
    const view = walking ? (walks[a.id].view || "front") : t.view;
    const flip = walking ? (facing[a.id] || 1) : t.flip;
    entities.push({ d: depthOf(pos.a, pos.b),
      svg: agentGroup(a, pos, walking ? "andando" : t.pose, walking ? false : t.sitting, view, flip) });
  }
  entities.sort((p, q) => p.d - q.d);
  const c = counts();
  /* no celular o viewBox é recortado nas margens vazias do desenho
     (centro preservado em VW/2,VH/2 p/ as plaquinhas seguirem a mesma
     matemática): o andar inteiro ganha largura sem cortar as laterais */
  const vb = isMobileViewport()
    ? { x: 44, y: 44, w: 1448, h: 832 }
    : { x: 0, y: 0, w: VW, h: VH };
  return `<svg id="office-svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" width="${vb.w}" height="${vb.h}" role="img"
      aria-label="Escritório isométrico de andar aberto: ${c.total} agentes, ${c.trabalhando} trabalhando, ${c.aguardando} aguardando revisão, ${c.bloqueado} bloqueados, ${c.concluido} concluídos e ${c.livre} livres">
    ${floorSVG()}
    ${wallsSVG()}
    <g id="entities">${entities.map((e) => e.svg).join("")}</g>
  </svg>`;
}

/* ================= caminhada pelo corredor =================
   A* na grade com custo menor no corredor/ramais: quem muda de status
   anda pelo piso, desviando de mesas, divisórias e móveis. Sem pulo,
   sem teleporte (exceto prefers-reduced-motion). */
function obstacleRects(from, to) {
  const rects = [];
  const inside = (r, p) => p.a > r.a1 - 0.05 && p.a < r.a2 + 0.05 && p.b > r.b1 - 0.05 && p.b < r.b2 + 0.05;
  const add = (r) => { if (!inside(r, from) && !inside(r, to)) rects.push(r); };
  for (const post of Object.values(POSTS)) {
    const dr = deskRect(post);
    add({ a1: dr.a - 0.08, a2: dr.a + dr.w + 0.08, b1: dr.b - 0.08, b2: dr.b + dr.d + 0.08 });
    if (!post.director) {
      const bd = cubicleBounds(post);
      add({ a1: bd.a1 - 0.09, a2: bd.a1 + 0.09, b1: bd.b1, b2: bd.b2 });       // divisória NO
      add({ a1: bd.a1, a2: bd.a2, b1: bd.b1 - 0.09, b2: bd.b1 + 0.09 });       // divisória NE
      const c = chairSpot(post);                                                // cadeira alheia
      add({ a1: c.a - 0.34, a2: c.a + 0.34, b1: c.b - 0.34, b2: c.b + 0.34 });
    }
  }
  const fixed = [
    [13.8, 16.45, 0.75, 1.55],   // whiteboard
    [14.3, 15.9, 4.8, 5.8],      // mesa de reunião
    [21.1, 22.6, 10.1, 14.1],    // balcão café
    [19.8, 21.2, 13.0, 14.15],   // balcão L
    [20.2, 21.4, 9.4, 10.5],     // geladeira
    [19.35, 20.45, 13.8, 14.9],  // mesinha redonda
    [17.8, 20.1, 14.65, 15.75],  // sofá
    [12.15, 13.2, 0.2, 1.1], [17.15, 18.2, 0.2, 1.1], [9.8, 11.1, 0.2, 1.1], // arquivos
    [0.4, 1.5, 9.85, 10.85],     // arquivo coordenação
    [5.41, 5.59, 9.5, 12],       // divisória parcial coordenação
    [1.65, 2.8, 7.1, 8.1],       // caixas
    [6.45, 7.37, 7.85, 8.77],    // servidor
    [10.95, 11.75, 0.45, 1.25], [21.85, 22.65, 0.45, 1.25], [21.85, 22.65, 15.5, 16.3], [0.45, 1.25, 15.15, 15.95], // plantas
    [20.2, 20.9, 10.8, 11.5], [20.2, 20.9, 12.1, 12.8], // banquetas
    [4.0, 4.7, 10.8, 11.5], [4.2, 4.9, 13.6, 14.3], // cadeiras de visitante
  ];
  for (const [a1, a2, b1, b2] of fixed) add({ a1, a2, b1, b2 });
  return rects;
}
function routeTo(from, to) {
  const rects = obstacleRects(from, to);
  const CELL = 0.25, W = Math.ceil(GA / CELL), H = Math.ceil(GB / CELL);
  const walkable = (a, b) => {
    if (a < 0.32 || a > GA - 0.32 || b < 0.32 || b > GB - 0.32) return false;
    return !rects.some((r) => a > r.a1 && a < r.a2 && b > r.b1 && b < r.b2);
  };
  const center = (cx, cy) => ({ a: cx * CELL + CELL / 2, b: cy * CELL + CELL / 2 });
  const nearestFree = (pt) => {
    const cx = Math.max(0, Math.min(W - 1, Math.floor(pt.a / CELL)));
    const cy = Math.max(0, Math.min(H - 1, Math.floor(pt.b / CELL)));
    for (let r = 0; r < 16; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const c = center(nx, ny);
        if (walkable(c.a, c.b)) return [nx, ny];
      }
    return [cx, cy];
  };
  const cellCost = (a, b) => {
    const corridor = (a >= 7.9 && a <= 10.1 && b >= 1.9) ||
      (b >= 11.9 && b <= 13.1 && a >= 5.4 && a <= 10.1) ||
      (a <= 5.6 && b >= 9.4 && b <= 15.6) ||          // coordenação
      (a >= 12.4 && b <= 5.6) ||                       // reunião/whiteboard
      (a >= 16.8 && b >= 8.2);                         // café e acesso
    return corridor ? 1 : 1.5;
  };
  const start = nearestFree(from), goal = nearestFree(to);
  const key = (x, y) => y * W + x;
  const dist = new Map([[key(...start), 0]]);
  const came = new Map();
  const heap = [{ x: start[0], y: start[1], g: 0 }];
  const push = (n) => { heap.push(n); let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p].g <= heap[i].g) break;
      [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l].g < heap[m].g) m = l;
        if (r < heap.length && heap[r].g < heap[m].g) m = r;
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
    return top; };
  while (heap.length) {
    const cur = pop();
    if (cur.g > (dist.get(key(cur.x, cur.y)) ?? Infinity)) continue;
    if (cur.x === goal[0] && cur.y === goal[1]) break;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const c = center(nx, ny);
      if (!walkable(c.a, c.b)) continue;
      if (dx && dy) {
        const c1 = center(cur.x + dx, cur.y), c2 = center(cur.x, cur.y + dy);
        if (!walkable(c1.a, c1.b) || !walkable(c2.a, c2.b)) continue;
      }
      const g = cur.g + Math.hypot(dx, dy) * cellCost(c.a, c.b);
      if (g < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), g);
        came.set(key(nx, ny), cur);
        push({ x: nx, y: ny, g });
      }
    }
  }
  let cells = [];
  if (dist.has(key(...goal))) {
    let cur = { x: goal[0], y: goal[1] };
    while (cur) { cells.unshift([cur.x, cur.y]); cur = came.get(key(cur.x, cur.y)); }
  } else {
    console.warn("Escritório: sem rota pelo piso entre", from, "e", to);
    cells = [start, goal];
  }
  const raw = [{ ...from }, ...cells.map(([x, y]) => center(x, y)), { ...to }];
  const los = (p, q) => {
    const d = Math.hypot(q.a - p.a, q.b - p.b);
    if (d > 3.6) return false; // atalhos curtos: preserva o desenho do corredor
    const steps = Math.max(1, Math.ceil(d / 0.12));
    for (let i = 1; i < steps; i++) {
      const a = p.a + (q.a - p.a) * i / steps, b = p.b + (q.b - p.b) * i / steps;
      if (walkable(a, b)) continue;
      if (Math.hypot(a - from.a, b - from.b) < 0.85 || Math.hypot(a - to.a, b - to.b) < 0.85) continue;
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
    if (!t) continue;
    if (!positions[a.id]) positions[a.id] = { a: t.a, b: t.b };
    const pos = positions[a.id];
    const dist = Math.hypot(t.a - pos.a, t.b - pos.b);
    if (dist < 0.06 || reducedMotion()) {
      positions[a.id] = { a: t.a, b: t.b };
      delete walks[a.id];
    } else {
      const seed = [...a.id].reduce((n, ch) => n + ch.charCodeAt(0), 0);
      walks[a.id] = { pts: routeTo(pos, t), seg: 0, speed: 238 + (seed % 5) * 9, view: "front" };
    }
  }
}
function agentNode(id) {
  const cached = agentNodes[id];
  if (cached && cached.isConnected) return cached;
  const node = document.querySelector(`#scene .agent[data-agent="${id}"]`);
  if (node) agentNodes[id] = node;
  return node;
}
function sortEntities(force = false) {
  const now = performance.now();
  if (!force && now - lastSortAt < 110) return;
  lastSortAt = now;
  const box = $("#entities");
  if (!box) return;
  [...box.children]
    .sort((p, q) => (+p.dataset.sort || 0) - (+q.dataset.sort || 0))
    .forEach((n) => box.appendChild(n));
}
function bindAgents(scope = document) {
  scope.querySelectorAll("#scene .agent").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", () => openAgent(el.dataset.agent));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openAgent(el.dataset.agent); }
    });
  });
}
function replaceAgentNode(a, pose, seated, view, flip) {
  const node = agentNode(a.id);
  if (!node) return null;
  const tmp = document.createElementNS("http://www.w3.org/2000/svg", "g");
  tmp.innerHTML = agentGroup(a, positions[a.id], pose, seated, view, flip);
  const fresh = tmp.firstElementChild;
  node.replaceWith(fresh);
  agentNodes[a.id] = fresh;
  bindAgents(fresh.parentNode || document);
  return fresh;
}
function arriveAgent(a) {
  const t = layout[a.id];
  positions[a.id] = { a: t.a, b: t.b };
  replaceAgentNode(a, t.pose, t.sitting, t.view, t.flip);
  sortEntities(true);
}
function walkTick(now) {
  const dt = Math.min(0.05, (now - walkLast) / 1000 || 0.016);
  walkLast = now;
  let active = false;
  for (const a of agents) {
    const w = walks[a.id];
    if (!w) continue;
    active = true;
    let move = w.speed * dt; // px de tela por segundo
    const pos = positions[a.id];
    while (move > 0 && w.seg < w.pts.length - 1) {
      const next = w.pts[w.seg + 1];
      const p0 = iso(pos.a, pos.b), p1 = iso(next.a, next.b);
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const d = Math.hypot(dx, dy);
      if (d < 2.5) { w.seg++; continue; }
      if (Math.abs(dx) > 2) facing[a.id] = dx > 0 ? 1 : -1;
      w.view = dy < -1 ? "back" : "front";
      const step = Math.min(move, d);
      const f = step / d;
      pos.a += (next.a - pos.a) * f;
      pos.b += (next.b - pos.b) * f;
      move -= step;
      if (step >= d - 0.01) w.seg++;
    }
    let node = agentNode(a.id);
    if (node && w.seg < w.pts.length - 1 && node.dataset.view !== w.view) {
      node = replaceAgentNode(a, "andando", false, w.view, facing[a.id] || 1);
    }
    if (w.seg >= w.pts.length - 1) {
      delete walks[a.id];
      arriveAgent(a);
    } else if (node) {
      const p = iso(pos.a, pos.b);
      node.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(1.14)`);
      node.dataset.sort = depthOf(pos.a, pos.b).toFixed(2);
      const flipEl = node.querySelector(".char-flip");
      if (flipEl) flipEl.setAttribute("transform", `scale(${facing[a.id] || 1} 1)`);
    }
  }
  if (active) { sortEntities(); updatePlates(); syncOfficeState(); }
  if (Object.keys(walks).length) {
    walkRaf = requestAnimationFrame(walkTick);
  } else {
    walkRaf = null;
    updatePlates(); syncOfficeState();
  }
}
function ensureWalkLoop() {
  if (Object.keys(walks).length && !walkRaf) {
    walkLast = performance.now();
    walkRaf = requestAnimationFrame(walkTick);
  }
}

/* ================= plaquinhas (camada de tela) ================= */
function buildPlates() {
  const box = $("#plates");
  box.innerHTML = "";
  for (const k of Object.keys(plateNodes)) delete plateNodes[k];
  for (const a of agents) {
    const el = document.createElement("button");
    el.className = "plate";
    el.dataset.plateFor = a.id;
    el.type = "button";
    el.addEventListener("click", () => openAgent(a.id));
    box.appendChild(el);
    plateNodes[a.id] = el;
  }
}
function refreshPlateContent() {
  for (const a of agents) {
    const el = plateNodes[a.id];
    if (!el) continue;
    const st = STATUSES[a.status];
    if (isMobileViewport()) {
      /* plaquinha de uma linha: ponto colorido + nome curto; nome
         completo e status seguem em texto (sr-only) no data-plate-for */
      el.innerHTML = `<span class="p-dot" style="background:${st.color}"></span>` +
        `<span class="p-name">${esc(SHORT_MOBILE[a.id] || SHORT[a.id] || a.name)}</span>` +
        `<span class="p-status sr-only">${esc(SHORT[a.id] || a.name)} — ${esc(st.short)}</span>`;
    } else {
      const mobileShort = { "banco-dados": "Banco", "design-ux": "Design", "qa": "QA" };
      const plateName = ($("#stage").clientWidth < 640 && mobileShort[a.id]) || SHORT[a.id] || a.name;
      el.innerHTML = `<span class="p-name">${esc(plateName)}</span>` +
        `<span class="p-status" style="color:${st.color}">${esc(st.short)}</span>`;
    }
    el.style.borderColor = a.status === "livre" ? "#3a4656" : st.color;
    el.classList.toggle("blocked", a.status === "bloqueado");
    el.classList.toggle("selected", a.id === selectedId);
    el.setAttribute("aria-label", `${a.name} — ${st.label}`);
    el.title = `${a.name} — ${st.label}`;
  }
}
let sceneBase = 1, fitRaf = null;
function updatePlates() {
  const stage = $("#stage");
  if (!stage.clientWidth) return;
  const k = sceneBase * zoom;
  const mobile = isMobileViewport();
  const cx = stage.clientWidth / 2 + panX, cy = stage.clientHeight / 2 + panY;
  const items = [];
  for (const a of agents) {
    const el = plateNodes[a.id];
    const t = layout[a.id];
    if (!el || !t) continue;
    const pos = positions[a.id] || t;
    const p = iso(pos.a, pos.b);
    const sitting = !walks[a.id] && t.sitting;
    const headY = p.y - (sitting ? 70 : 77);
    items.push({
      el, depth: depthOf(pos.a, pos.b),
      x: cx + (p.x - VW / 2) * k,
      y: cy + (headY - VH / 2) * k - (mobile ? 2 : 5),
      w: el.offsetWidth || 84, h: el.offsetHeight || 32, raise: 0,
    });
  }
  /* anti-colisão: no desktop quem está atrás sobe em degraus; no
     celular quem está na frente fica grudado no personagem e só as
     plaquinhas de trás sobem, em degraus da altura da plaquinha */
  const maxRaise = mobile ? 6 : (k < 0.45 ? 9 : 6);
  const step = mobile ? 18 : (k < 0.45 ? 16 : 15);
  items.sort((p, q) => mobile ? q.depth - p.depth : p.depth - q.depth);
  const placed = [];
  for (const it of items) {
    const rect = () => ({ l: it.x - it.w / 2, r: it.x + it.w / 2,
                          t: it.y - it.raise - it.h, b: it.y - it.raise });
    for (let tries = 0; tries < maxRaise; tries++) {
      const r = rect();
      const hit = placed.some((q) => r.l < q.r - 4 && r.r > q.l + 4 && r.t < q.b - 2 && r.b > q.t + 2);
      if (!hit) break;
      it.raise += step;
      if (tries >= 4) it.x += (placed.length % 2 ? -1 : 1) * (mobile ? 16 : 30);
    }
    placed.push(rect());
  }
  for (const it of items) {
    const x = Math.max(it.w / 2 + 3, Math.min(stage.clientWidth - it.w / 2 - 3, it.x));
    const y = Math.max(it.h + 3, it.y - it.raise);
    it.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    it.el.style.zIndex = String(20 + Math.round(it.depth * 2));
  }
}

/* ================= câmera: arrastar, zoom, enquadrar ================= */
function clampPan() {
  const stage = $("#stage");
  if (!stage.clientWidth) return;
  const k = sceneBase * zoom, margin = 140;
  const maxX = Math.max(0, stage.clientWidth / 2 + VW * k / 2 - margin);
  const maxY = Math.max(0, stage.clientHeight / 2 + VH * k / 2 - margin);
  panX = Math.max(-maxX, Math.min(maxX, panX));
  panY = Math.max(-maxY, Math.min(maxY, panY));
}
/* centro vertical útil do celular: entre o diálogo recolhido (topo)
   e o painel de controle compacto (rodapé), sem faixas vazias */
function mobileFitPanY() {
  const stage = $("#stage"), control = $("#control");
  const topReserved = 54;
  const bottomReserved = (control ? control.offsetHeight : 122) + 14;
  const usefulCenter = (topReserved + stage.clientHeight - bottomReserved) / 2;
  return usefulCenter - stage.clientHeight / 2;
}
function fitScene(resetZoom = true) {
  const stage = $("#stage"), scene = $("#scene");
  if (!stage.clientWidth) return;
  const mobile = isMobileViewport();
  if (resetZoom) { zoom = 1; panX = 0; panY = mobile ? mobileFitPanY() : 0; }
  if (mobile) {
    /* viewBox recortado (1448x832): andar inteiro na largura útil,
       sem cortar laterais; zoom/pinça seguem livres depois disso */
    const control = $("#control");
    if (control) document.documentElement.style
      .setProperty("--mobile-control-h", `${control.offsetHeight}px`);
    sceneBase = Math.min((stage.clientWidth - 4) / 1448, stage.clientHeight / 832);
  } else {
    // andar inteiro enquadrado, sem cortar laterais (desktop/tablet)
    sceneBase = Math.min(stage.clientWidth / VW, stage.clientHeight / VH) * 0.995;
  }
  clampPan();
  if (!fitRaf) {
    fitRaf = requestAnimationFrame(() => {
      fitRaf = null;
      scene.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${sceneBase * zoom})`;
      updatePlates();
      syncOfficeState();
    });
  }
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
let suppressClickUntil = 0;
function bindStage() {
  const wrap = $("#scene-wrap");
  const stage = $("#stage");
  const onHud = (e) => e.target.closest("#panel, #control, #zoom-group, #dialogue-reopen, #toast");
  const pointers = new Map();
  let drag = null, pinch = null;
  stage.addEventListener("pointerdown", (e) => {
    if (onHud(e)) return;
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
    else if (pointers.size === 1) {
      const [pt] = [...pointers.values()];
      drag = { sx: pt.x, sy: pt.y, panX, panY, moved: 99 };
    }
  };
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  document.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil && e.target.closest("#scene-wrap, #plates")) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  stage.addEventListener("wheel", (e) => {
    if (onHud(e)) return;
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, zoom * Math.exp(-e.deltaY * 0.0016));
  }, { passive: false });
  stage.addEventListener("dblclick", (e) => {
    if (onHud(e)) return;
    zoomAt(e.clientX, e.clientY, zoom * (e.shiftKey ? 0.62 : 1.6));
  });
}

/* ================= interface: diálogo + painel de controle ================= */
function syncOfficeState() {
  window.__officeState = {
    agents: agents.map((a) => {
      const pos = positions[a.id] || layout[a.id] || { a: 0, b: 0 };
      const p = iso(pos.a, pos.b);
      return { id: a.id, name: a.name, status: a.status, task: a.task,
               position: { a: pos.a, b: pos.b, x: p.x, y: p.y },
               walking: !!walks[a.id],
               target: layout[a.id] ? { a: layout[a.id].a, b: layout[a.id].b } : null };
    }),
    counts: counts(),
    camera: { zoom, panX, panY, scale: sceneBase * zoom },
    zoom, panX, panY,
  };
}
function render() {
  layout = computeLayout();
  startWalks();
  $("#scene").innerHTML = sceneSVG();
  for (const k of Object.keys(agentNodes)) delete agentNodes[k];
  refreshPlateContent();
  const c = counts();
  $("#cp-total").textContent = c.total;
  $("#cp-trabalhando").textContent = c.trabalhando;
  $("#cp-aguardando").textContent = c.aguardando;
  $("#cp-bloqueado").textContent = c.bloqueado;
  $("#cp-concluido").textContent = c.concluido;
  $("#cp-livre").textContent = c.livre;
  const estado = $("#cp-estado");
  if (c.bloqueado > 0) { estado.textContent = "Bloqueio"; estado.style.color = "#e05a4e"; }
  else if (c.aguardando > 0) { estado.textContent = "Atenção"; estado.style.color = "#e0a83c"; }
  else { estado.textContent = "Operativo"; estado.style.color = "#57c46a"; }
  $("#pill-moves").textContent = moves.length;
  bindAgents();
  fitScene(false);
  ensureWalkLoop();
  if (panelMode === "default" && !$("#panel").classList.contains("hidden")) openDefault(true);
  syncOfficeState();
}
function tickClock() {
  const d = new Date();
  $("#pill-clock").textContent =
    String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}
function openPanel(title, html, mode, color = "#7fb5ad") {
  panelMode = mode;
  const p = $("#panel");
  p.innerHTML = `
    <div class="dlg-title">
      <span class="sq" style="background:${color}"></span>
      <h2>${esc(title)}</h2>
      <button id="btn-help" title="Ajuda" aria-label="Ajuda">?</button>
      <button id="btn-settings" title="Configurações" aria-label="Configurações">⚙</button>
      <button id="panel-min" title="Minimizar" aria-label="Minimizar">—</button>
      <button id="panel-close" title="Fechar" aria-label="Fechar">×</button>
    </div>
    <div class="dlg-body">${html}</div>`;
  p.classList.remove("hidden", "minimized");
  $("#dialogue-reopen").classList.add("hidden");
  $("#panel-close").addEventListener("click", closePanel);
  $("#panel-min").addEventListener("click", () => p.classList.toggle("minimized"));
  /* celular: tocar no cabeçalho recolhe/expande a caixa de diálogo */
  p.querySelector(".dlg-title").addEventListener("click", (e) => {
    if (!isMobileViewport() || e.target.closest("button")) return;
    p.classList.toggle("minimized");
  });
  $("#btn-help").addEventListener("click", openHelp);
  $("#btn-settings").addEventListener("click", openSettings);
}
function closePanel() {
  $("#panel").classList.add("hidden");
  $("#dialogue-reopen").classList.remove("hidden");
  selectedId = null;
  refreshPlateContent();
}
function sayLine(name, color, text, old = false) {
  return `<p class="say${old ? " old" : ""}"><b style="color:${color}">${esc(name)}:</b> ${esc(text)}</p>`;
}
function openDefault(keepMinimized = false) {
  const wasMin = keepMinimized && $("#panel").classList.contains("minimized");
  const blocked = agents.filter((a) => a.status === "bloqueado");
  const waiting = agents.filter((a) => a.status === "aguardando");
  const c = counts();
  let lines = "";
  for (const a of blocked.slice(0, 2))
    lines += sayLine(SHORT[a.id] || a.name, STATUSES.bloqueado.color,
      a.task || "Estou bloqueado e preciso de uma definição para seguir.");
  for (const a of waiting.slice(0, blocked.length ? 1 : 2))
    lines += sayLine(SHORT[a.id] || a.name, STATUSES.aguardando.color,
      a.task || "Aguardando revisão para continuar.");
  if (!lines)
    lines = sayLine("Orquestrador", STATUSES.trabalhando.color,
      `${c.trabalhando} trabalhando, ${c.concluido} concluídos e ${c.livre} livres. Nenhum bloqueio no andar.`);
  const last = moves[0];
  if (last) lines += sayLine("Registro", "#9fb2c4", last.text, true);
  openPanel("Equipe — agora", `
    ${lines}
    <div class="dlg-inputbar"><span class="caret"></span><span>despachar tarefa…</span><span class="play">▶</span></div>
  `, "default");
  if (wasMin) $("#panel").classList.add("minimized");
}
function openAgent(id) {
  const a = agents.find((x) => x.id === id);
  if (!a) return;
  selectedId = id;
  refreshPlateContent();
  const st = STATUSES[a.status];
  openPanel(SHORT[a.id] || a.name, `
    <div class="agent-head">
      <div class="agent-avatar">
        <svg viewBox="-30 -76 60 80" width="54" height="70" aria-hidden="true">${character(a, a.status === "livre" ? "cafe" : a.status === "concluido" ? "concluido" : a.status, false)}</svg>
      </div>
      <div>
        <h2>${esc(a.name)}</h2>
        <p>${esc(a.role)}</p>
        <span class="status-tag" style="color:${st.color};border-color:${st.color}"><i style="background:${st.color}"></i>${st.label} · ${st.place}</span>
      </div>
    </div>
    <div class="task-box"><small>Tarefa atual</small>
      <p>${a.task ? esc(a.task) : "Sem tarefa no momento."}</p></div>

    <h3>Mudar status</h3>
    <div class="status-grid">
      ${Object.entries(STATUSES).map(([k, v]) =>
        `<button class="status-opt ${k === a.status ? "active" : ""}" data-status="${k}">
           <i style="background:${v.color}"></i>${v.short}</button>`).join("")}
    </div>

    <label for="task-input">Despachar tarefa</label>
    <input type="text" id="task-input" maxlength="180" placeholder="Ex.: revisar a tela de login"
      value="${esc(a.status === "trabalhando" ? a.task : "")}">
    <button class="panel-btn" id="btn-send-task">Despachar para ${esc(SHORT[a.id] || a.name)}</button>
    <button class="panel-btn secondary" id="btn-clear-task">Liberar esta mesa</button>
  `, "agent", st.color);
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
    setAgent(id, "livre", "", `${a.name} liberou a mesa e foi para o café.`);
    closePanel();
    toast(`${a.name} está livre no café.`);
  });
}
function openDispatch() {
  openPanel("Despachar tarefa", `
    <p>Escolha o agente e escreva a tarefa. Ele caminha até a própria mesa e fica marcado como trabalhando.</p>
    <label for="dispatch-agent">Agente</label>
    <select id="dispatch-agent">
      ${agents.map((a) => `<option value="${a.id}">${esc(a.name)} — ${STATUSES[a.status].label}</option>`).join("")}
    </select>
    <label for="dispatch-task">Tarefa</label>
    <input type="text" id="dispatch-task" maxlength="180" placeholder="Ex.: corrigir o relatório mensal">
    <button class="panel-btn" id="dispatch-send">Despachar</button>
  `, "dispatch");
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
  openPanel("Equipe agora", `
    <p>Toque num agente para ver a tarefa, mudar o status ou despachar trabalho.</p>
    <h3>${agents.length} agentes</h3>
    ${agents.map((a) => `
      <button class="team-row" data-agent="${a.id}">
        <span class="team-dot" style="background:${mix(a.color, "#3a3f4a", 0.35)}"></span>
        <span class="grow"><b>${esc(a.name)}</b>
        <small>${esc(a.task || a.role)}</small></span>
        <span class="status-tag" style="color:${STATUSES[a.status].color};border-color:${STATUSES[a.status].color}">${STATUSES[a.status].short}</span>
      </button>`).join("")}
  `, "team");
  document.querySelectorAll(".team-row").forEach((row) =>
    row.addEventListener("click", () => openAgent(row.dataset.agent)));
}
function openMoves() {
  openPanel("Movimento do escritório", `
    <p>Registro local das mudanças de status e tarefas despachadas neste navegador.</p>
    <h3>${moves.length} registro${moves.length === 1 ? "" : "s"}</h3>
    ${moves.length ? moves.map((m) => `
      <div class="move-row"><time>${new Date(m.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</time>
      <span>${esc(m.text)}</span></div>`).join("")
      : `<p class="empty-note">Nenhum movimento ainda.</p>`}
  `, "moves");
}
function openHelp() {
  openPanel("Como funciona", `
    <p>Um andar aberto só: trabalhando na <b>própria mesa</b> do cubículo,
    aguardando revisão junto ao <b>whiteboard</b>, bloqueado perto da
    <b>coordenação</b> e livre ou concluído no <b>canto café</b>. Ao mudar
    de status, o agente caminha pelo corredor até o novo lugar.</p>
    <h3>Interações</h3>
    <p>• Toque num personagem ou na plaquinha para ver a tarefa, mudar o status ou despachar trabalho.<br>
    • <b>Despachar</b> manda uma tarefa para qualquer agente.<br>
    • <b>Liberar mesas</b> deixa todo mundo livre no café.<br>
    • Arraste o fundo para mover o mapa; roda do mouse ou pinça amplia onde você aponta; o botão ⌖ reenquadra o andar inteiro.</p>
    <h3>Dados</h3>
    <p>Os agentes e status iniciais ficam em <b>agents.json</b>. As alterações feitas
    aqui são salvas só neste navegador (localStorage), sem simular atividade automática.</p>
  `, "help");
}
function openSettings() {
  openPanel("Configurações", `
    <p>Preferências locais desta cópia do escritório.</p>
    <button class="panel-btn secondary" id="cfg-fit">Enquadrar o andar inteiro</button>
    <button class="panel-btn secondary" id="cfg-reset">Restaurar dados do agents.json</button>
    <p class="empty-note" style="margin-top:14px">Restaurar apaga as alterações salvas neste navegador
    e volta aos status e tarefas do arquivo agents.json.</p>
  `, "settings");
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
  logMove("Todas as mesas foram liberadas: a equipe está no café.");
  saveState(); render(); closePanel();
  toast("Todas as mesas liberadas. A equipe está no café.");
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
  if (cenario && ["trabalhando", "aguardando", "bloqueado", "cafe"].includes(cenario)) {
    agents.forEach((a, i) => {
      a.status = cenario === "cafe" ? (i % 2 ? "livre" : "concluido") : cenario;
      a.task = a.task || "Tarefa de exemplo";
    });
  }
  $("#loading").remove();
  wasMobileViewport = isMobileViewport();
  buildPlates();
  render();
  fitScene(true);
  openDefault();
  /* celular: diálogo começa recolhido; expande ao tocar num agente
     ou no cabeçalho, liberando a altura para a cena */
  if (isMobileViewport()) $("#panel").classList.add("minimized");
  bindStage();
  $("#btn-dispatch").addEventListener("click", openDispatch);
  $("#btn-team").addEventListener("click", openTeam);
  $("#btn-moves").addEventListener("click", openMoves);
  $("#btn-release").addEventListener("click", releaseAll);
  $("#dialogue-reopen").addEventListener("click", () => openDefault());
  $("#zoom-in").addEventListener("click", () => zoomCenter(1.3));
  $("#zoom-out").addEventListener("click", () => zoomCenter(1 / 1.3));
  $("#zoom-fit").addEventListener("click", () => fitScene(true));
  window.addEventListener("resize", () => {
    const mobile = isMobileViewport();
    if (mobile !== wasMobileViewport) {
      /* cruzou o breakpoint: troca viewBox/plaquinhas e reenquadra */
      wasMobileViewport = mobile;
      render();
      fitScene(true);
      if (mobile && panelMode === "default") $("#panel").classList.add("minimized");
    } else {
      refreshPlateContent();
      fitScene(false);
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });

  /* ?walk=demo — muda status para ver a caminhada pelo corredor */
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
    const first = document.querySelector("#scene .agent");
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const panelOk = !$("#panel").classList.contains("hidden") && $("#panel").textContent.includes("Despachar tarefa");
    closePanel();
    $("#btn-release").click();
    const c = counts();
    const releaseOk = c.livre === c.total && c.total === 14;
    const walking = document.querySelectorAll("#scene .agent.walking").length;
    const speeds = Object.values(walks).map((w) => w.speed);
    const speedTxt = speeds.length ? `${Math.min(...speeds)}-${Math.max(...speeds)}` : "0";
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
    const fitOk = zoom === 1 && panX === 0 &&
      panY === (isMobileViewport() ? mobileFitPanY() : 0);
    document.title = `AUTOTEST panel=${panelOk} release=${releaseOk} total=${c.total} ` +
      `walking=${walking} speed=${speedTxt} zoom=${zoomOk} pan=${panOk} clamp=${clampOk} fit=${fitOk}`;
    const div = document.createElement("div");
    div.id = "autotest-result";
    div.textContent = document.title;
    document.body.appendChild(div);
  }
}
init();
