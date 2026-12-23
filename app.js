"use strict";
/* Escritório dos Agentes v6 — aplicação standalone, sem dependências.
   v6: personagens e baias 28% maiores em relação à cena (escala
   relativa 1,28; coordenação 1,40), andar recompactado (19x17 tiles,
   corredor de 1,9 tile, reunião/café enxutos, sem quadrantes vazios) e
   enquadramento pelo conteúdo: no desktop a cena preenche a altura
   cortando só as pontas vazias do losango; no celular em retrato o
   enquadramento inicial foca ~44% da largura (arrastar/zoom revelam o
   resto), sem as faixas vazias enormes da v5.
   Andar aberto único isométrico (tile 58x26, ~2:1) desenhado num canvas
   único só com sprites (drawImage, imageSmoothing desligado): nenhum
   objeto da cena é desenhado com formas em código — piso, corredor,
   móveis e personagens são sprites; sombra de contato, anel de seleção,
   rótulos de zona e plaquinhas são UI.
   Dados em agents.json; alterações locais no localStorage. Nada é
   simulado: os status só mudam quando o usuário muda.

   ===== ATLAS ESPERADO (preferencial): assets/atlas.json + assets/atlas.png
   Formato principal (gerado por assets/gerar_assets.py):
     { meta:{image:"atlas.png", size:[w,h]},
       sprites:{ "<chave>": {x,y,w,h, anchor:[ax,ay], sourceSize, trim,
                             baiaOffset?:[88,84]} },
       agentes:{ "<id>": {sentado, pe:{NE,SE,SO,NO}, anda:{NE:[4],...},
                          cadeiraCostas, cadeiraFrente} },
       extras:[...], baia:{canvas:[360,300], sentadoOffset:[98,84]} }
   Desenho: drawImage(img, s.x,s.y,s.w,s.h, px-s.anchor[0]*esc,
   py-s.anchor[1]*esc, s.w*esc, s.h*esc). Também aceitos, por robustez:
   {frames:{...}} / chaves no topo, anchor como {x,y} ou anchorX/anchorY,
   frame aninhado {frame:{x,y,w,h}} e lista {sprites:[{name,x,y,w,h}]}.

   Chaves usadas (com aliases de reserva entre parênteses):
   - Baia 360x300, âncora = canto superior esquerdo do canvas da baia
     (sobrepor todas no mesmo ponto monta a baia; vértice norte do piso
     em (180,130) do canvas): piso, divisoria-esq, divisoria-dir, mesa,
     monitores, teclado, planta, cadeira-costas, cadeira-frente.
   - Por agente (recoloridos): agentes/<id>/sentado (baiaOffset [98,84]
     a partir do canto da baia), agentes/<id>/pe-{NE,SE,SO,NO} e
     agentes/<id>/anda-{NE,SE,SO,NO}-{1..4} (âncora nos pés),
     agentes/<id>/cadeira-costas, agentes/<id>/cadeira-frente.
     Reserva genérica: personagem/sentado, personagem/pe-<dir>,
     personagem/anda-<dir>-<n> (aliases: personagem-sentado, sentado,
     pe-<dir>, anda-<dir>-<n>, agente-<id>-... etc.).
   - Extras (âncora = centro da base no piso): extras/whiteboard,
     extras/mesa-reuniao, extras/cadeira-reuniao-{costas,frente},
     extras/bancada-cafe, extras/cafeteira, extras/sofa,
     extras/poltrona, extras/mesa-cafe, extras/estante,
     extras/planta-chao, extras/alerta-bloqueado (âncora no centro) e
     tiles de piso 116x52 (âncora no centro): extras/piso-claro,
     extras/piso-escuro, extras/piso-corredor.
     (aliases: whiteboard, mesa-reuniao, bancada-cafe, sofa, piso-...)

   ===== FALLBACK (atlas ausente/incompleto): sprites individuais com as
   mesmas chaves lógicas, procurados em assets/sprites/<arquivo> e, só em
   localhost/file (desenvolvimento), em
   ../tohub-escritorio-agentes-prints/baia-v5/sprites/<arquivo>
   (piso.png, mesa.png, personagem/sentado.png, personagem/pe-SE.png...).
   Extras sem sprite individual caem para móveis da baia equivalentes ou
   são omitidos — a cena nunca quebra por falta de um sprite. */

const STATUSES = {
  trabalhando: { label: "Trabalhando", short: "Trabalhando", color: "#57c46a", place: "sentado na própria baia" },
  aguardando:  { label: "Aguardando revisão", short: "Aguardando", color: "#e0a83c", place: "na reunião / whiteboard" },
  bloqueado:   { label: "Bloqueado", short: "Bloqueado", color: "#e05a4e", place: "em alerta na própria baia" },
  concluido:   { label: "Concluído", short: "Concluído", color: "#4fb3bf", place: "descansando no café" },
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
  "orquestrador":"Orq.","requisitos":"Req.","arquiteto":"Arq.",
  "design-ux":"Design","banco-dados":"Banco","back-end":"Back",
  "front-end":"Front","tempo-real":"T.Real","qa":"QA",
  "seguranca":"Seg.","revisor":"Rev.","devops":"DevOps",
  "documentacao":"Doc.","verificar-entrega":"Entrega",
};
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
let deliveryFxCount = 0;
let daypart = "dia";
let panelMode = "default";
const positions = {};
const walks = {};
const plateNodes = {};
let layout = {};
let prevSlots = {};
const reducedMotion = () =>
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function mix(hex1, hex2, t) {
  const a = parseInt(hex1.slice(1), 16), b = parseInt(hex2.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

/* ================= projeção isométrica =================
   a = eixo sudeste (desce p/ direita), b = sudoeste (desce p/ esquerda).
   Tile 58x26 (sprite nativo: baia 3x3 tiles = 360x300, personagem em
   pé ~110px). v6 desenha baias/personagens/móveis em escala relativa
   1,28 (coordenação 1,40) sobre um andar recompactado de 19x17 tiles:
   pitch entre baias 3,7 (a) x 3,6 (b), corredor central de 1,9 tile
   b ∈ [7.35, 9.25], reunião e café enxutos nas pontas leste. O ganho
   de tela vem da escala relativa + do enquadramento pelo conteúdo
   (FOCUS), não só de zoom: a soma GA+GB sobe só 33 -> 36 (+9%)
   enquanto baia/personagem sobem 28%. */
const GA = 19, GB = 17, TW = 58, TH = 26;
const OX = 1024, OY = 190;
const VW = 2248, VH = 1236;
const BAIA_SCALE = 1.28;   // escala relativa de baia/personagem/móveis
const CHAR_SCALE = 1.28;   // personagem em pé / andando
const iso = (a, b) => ({ x: OX + (a - b) * TW, y: OY + (a + b) * TH });
const depthOf = (a, b) => a + b;
const CORRIDOR = { b1: 7.35, b2: 9.25 };
/* retângulo do mundo com o conteúdo (baias, zonas, cabeças/plaquinhas);
   as pontas do losango do piso fora dele são piso vazio e podem sair
   do enquadramento inicial */
const FOCUS = { cx: 1178, cy: 572, w: 1900, h: 1100 };

/* ================= postos e zonas =================
   13 cubículos + sala de coordenação do Orquestrador (baia maior, com
   tapete, poltrona de visitante e planta). Status define o lugar:
   trabalhando sentado na baia, bloqueado em pé na própria baia com
   alerta, aguardando na reunião/whiteboard, livre/concluído no café.
   (a,b) = vértice norte do módulo 3x3. */
const POSTS = {
  // fileira norte (b=0.15): 5 cubículos
  "requisitos":        { a: 0.15,  b: 0.15 },
  "arquiteto":         { a: 3.85,  b: 0.15 },
  "design-ux":         { a: 7.55,  b: 0.15 },
  "back-end":          { a: 11.25, b: 0.15 },
  "front-end":         { a: 14.95, b: 0.15 },
  // fileira norte 2 (b=3.75): 3 cubículos + reunião/whiteboard a leste
  "tempo-real":        { a: 0.15,  b: 3.75 },
  "qa":                { a: 3.85,  b: 3.75 },
  "banco-dados":       { a: 7.55,  b: 3.75 },
  // sul do corredor (b=9.25): coordenação maior + 3 cubículos + café
  "orquestrador":      { a: 0.15,  b: 9.25, scale: 1.40, director: true },
  "seguranca":         { a: 4.55,  b: 9.25 },
  "revisor":           { a: 8.25,  b: 9.25 },
  "devops":            { a: 11.95, b: 9.25 },
  // fileira sul (b=12.85): 2 cubículos + descanso do café a leste
  "documentacao":      { a: 4.55,  b: 12.85 },
  "verificar-entrega": { a: 8.25,  b: 12.85 },
};
const postScale = (post) => post.scale || BAIA_SCALE;
function baiaTopLeft(post) {
  const s = postScale(post), p = iso(post.a, post.b);
  return { x: p.x - 180 * s, y: p.y - 130 * s };
}
const chairSpot = (post) => {
  const s = postScale(post);
  return { a: post.a + 1.57 * s, b: post.b + 2.08 * s };
};
const blockedSpot = (post) => {
  const s = postScale(post);
  return { a: post.a + 0.72 * s, b: post.b + 2.42 * s };
};

/* lugares em pé por status (ordem = preferência); dir = para onde olha */
const SPOTS = {
  aguardando: [ // reunião / whiteboard (a 11.3..18.8, b 3.75..7.35) + transbordo no corredor
    { a: 16.9,  b: 5.6,  dir: "NE" },
    { a: 12.6,  b: 4.7,  dir: "SE" },
    { a: 12.75, b: 6.2,  dir: "NE" },
    { a: 15.6,  b: 6.5,  dir: "NO" },
    { a: 11.95, b: 5.5,  dir: "SE" },
    { a: 16.2,  b: 4.35, dir: "SO" },
    { a: 14.1,  b: 6.75, dir: "NE" },
    { a: 18.0,  b: 6.7,  dir: "SO" },
    { a: 12.3,  b: 8.15, dir: "SE" },
    { a: 14.0,  b: 8.3,  dir: "NE" },
    { a: 15.7,  b: 8.15, dir: "NO" },
    { a: 17.4,  b: 8.3,  dir: "SO" },
    { a: 18.35, b: 8.1,  dir: "SO" },
    { a: 13.1,  b: 8.85, dir: "SE" },
    { a: 16.5,  b: 8.85, dir: "NE" },
    { a: 10.9,  b: 8.25, dir: "SE" },
  ],
  cafe: [ // bancada (leste, b 9.25..12.85) + descanso (sudeste)
    { a: 16.1,  b: 11.3, dir: "SE" },
    { a: 17.3,  b: 12.4, dir: "NO" },
    { a: 13.2,  b: 13.6, dir: "SE" },
    { a: 18.15, b: 13.9, dir: "SO" },
    { a: 15.9,  b: 13.3, dir: "NE" },
    { a: 14.2,  b: 14.6, dir: "SO" },
    { a: 17.1,  b: 15.1, dir: "SE" },
    { a: 18.3,  b: 15.6, dir: "NO" },
    { a: 16.0,  b: 16.15, dir: "SE" },
    { a: 12.7,  b: 16.15, dir: "SE" },
    { a: 17.7,  b: 16.3, dir: "SO" },
    { a: 14.5,  b: 16.1, dir: "NO" },
    { a: 15.5,  b: 10.35, dir: "SE" },
    { a: 18.45, b: 12.1, dir: "SO" },
    { a: 15.3,  b: 15.2, dir: "NE" },
    { a: 13.6,  b: 12.6, dir: "SE" },
    { a: 17.6,  b: 10.5, dir: "SO" },
    { a: 13.0,  b: 15.2, dir: "NE" },
  ],
};
function computeLayout() {
  const byStatus = {};
  for (const a of agents) (byStatus[a.status] = byStatus[a.status] || []).push(a);
  const map = {}, nextSlots = {}, takenPos = [];
  const farEnough = (a, b) => takenPos.every((p) => Math.hypot(p.a - a, p.b - b) >= 1.08);
  for (const a of [...(byStatus.trabalhando || []), ...(byStatus.bloqueado || [])]) {
    const post = POSTS[a.id];
    if (!post) continue;
    const seated = a.status === "trabalhando";
    const c = seated ? chairSpot(post) : blockedSpot(post);
    map[a.id] = { a: c.a, b: c.b, pose: seated ? "sentado" : "pe", dir: "SE", key: `mesa:${a.id}` };
    nextSlots[a.id] = map[a.id].key;
    takenPos.push(c);
  }
  const groups = [
    ["aguardando", byStatus.aguardando || []],
    ["cafe", [...(byStatus.concluido || []), ...(byStatus.livre || [])]],
  ];
  for (const [cat, list] of groups) {
    const pool = SPOTS[cat].map((s, i) => ({ ...s, key: `${cat}:${i}` }));
    const used = new Set(), assigned = new Map();
    for (const a of list) {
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
      map[a.id] = { a: spot.a, b: spot.b, pose: "pe", dir: spot.dir || "SE", key: spot.key };
      nextSlots[a.id] = spot.key;
    }
  }
  prevSlots = nextSlots;
  return map;
}

/* ================= estado ================= */
async function loadState() {
  const res = await fetch("agents.json?v=9");
  const data = await res.json();
  agents = data.agents;
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (saved && Array.isArray(saved.agents)) {
      const byId = Object.fromEntries(saved.agents.map((a) => [a.id, a]));
      agents = agents.map((a) => {
        const s = byId[a.id];
        if (!s || !STATUSES[s.status]) return a;
        return { ...a, status: s.status, task: typeof s.task === "string" ? s.task : a.task };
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
  const prevStatus = a.status;
  a.status = status;
  if (task !== undefined) a.task = task;
  if (moveText) logMove(moveText);
  saveState(); render();
  if (status === "concluido" && prevStatus !== "concluido") spawnDeliveryFx(a);
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toast._h);
  toast._h = setTimeout(() => t.classList.add("hidden"), 3200);
}

/* ================= sprites: atlas + fallback ================= */
const SPRITES = new Map(); // chave -> {img,x,y,w,h,ax,ay,baiaOffset}
let atlasMode = "nenhum";  // atlas | individual | hibrido | nenhum
let drawnSprites = 0;

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
function normalizeAtlas(data, img) {
  const raw = data.sprites || data.frames || data;
  const entries = Array.isArray(raw)
    ? raw.map((s) => [s.name || s.key || s.id, s])
    : Object.entries(raw || {});
  let n = 0;
  for (const [key, s] of entries) {
    if (!key || !s || typeof s !== "object") continue;
    const f = s.frame || s;
    const w = f.w ?? f.width, h = f.h ?? f.height;
    if (![f.x, f.y, w, h].every((v) => Number.isFinite(v))) continue;
    let ax = 0, ay = 0;
    if (Array.isArray(s.anchor)) [ax, ay] = s.anchor;
    else if (s.anchor && typeof s.anchor === "object") { ax = s.anchor.x || 0; ay = s.anchor.y || 0; }
    else if (Number.isFinite(s.anchorX) || Number.isFinite(s.anchorY)) { ax = s.anchorX || 0; ay = s.anchorY || 0; }
    SPRITES.set(key, { img, x: f.x, y: f.y, w, h, ax, ay,
                       baiaOffset: Array.isArray(s.baiaOffset) ? s.baiaOffset : null });
    n++;
  }
  return n;
}
/* arquivos individuais do fallback, por chave lógica */
const INDIVIDUAL_FILES = {
  "piso": "piso.png", "divisoria-esq": "divisoria-esq.png",
  "divisoria-dir": "divisoria-dir.png", "mesa": "mesa.png",
  "monitores": "monitores.png", "teclado": "teclado.png",
  "planta": "planta.png", "cadeira-costas": "cadeira-costas.png",
  "cadeira-frente": "cadeira-frente.png",
  "personagem/sentado": "personagem/sentado.png",
};
for (const d of ["NE", "SE", "SO", "NO"]) {
  INDIVIDUAL_FILES[`personagem/pe-${d}`] = `personagem/pe-${d}.png`;
  for (let i = 1; i <= 4; i++)
    INDIVIDUAL_FILES[`personagem/anda-${d}-${i}`] = `personagem/anda-${d}-${i}.png`;
}
const isLocalDev = () =>
  location.protocol === "file:" || ["localhost", "127.0.0.1", ""].includes(location.hostname);
async function loadIndividual(keys) {
  const bases = ["assets/sprites/"];
  if (isLocalDev()) bases.push("../tohub-escritorio-agentes-prints/baia-v5/sprites/");
  let loaded = 0;
  await Promise.all(keys.map(async (key) => {
    if (SPRITES.has(key)) return;
    const file = INDIVIDUAL_FILES[key];
    if (!file) return;
    for (const base of bases) {
      const img = await loadImage(base + file);
      if (!img) continue;
      const seated = key.endsWith("/sentado");
      const feet = key.includes("/pe-") || key.includes("/anda-");
      SPRITES.set(key, { img, x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight,
                         ax: feet ? 46 : 0, ay: feet ? 110 : 0,
                         baiaOffset: seated ? [98, 84] : null });
      loaded++;
      return;
    }
  }));
  return loaded;
}
async function loadAssets() {
  let fromAtlas = 0;
  try {
    const res = await fetch("assets/atlas.json?v=9");
    if (res.ok) {
      const data = await res.json();
      const imageName = (data.meta && data.meta.image) || "atlas.png";
      let img = window.ATLAS_DATA_URL ? await loadImage(window.ATLAS_DATA_URL) : null;
      if (!img) img = await loadImage("assets/" + imageName);
      if (!img && imageName !== "atlas.png") img = await loadImage("assets/atlas.png");
      if (!img) img = await loadImage("assets/atlas.webp");
      if (img) fromAtlas = normalizeAtlas(data, img);
    }
  } catch (e) { /* sem atlas: fallback individual abaixo */ }
  const coreKeys = Object.keys(INDIVIDUAL_FILES);
  const missingCore = coreKeys.filter((k) => !SPRITES.has(k));
  let fromFiles = 0;
  if (missingCore.length) fromFiles = await loadIndividual(missingCore);
  atlasMode = fromAtlas && fromFiles ? "hibrido"
    : fromAtlas ? "atlas" : fromFiles ? "individual" : "nenhum";
  if (atlasMode === "nenhum")
    console.warn("Escritório: nenhum sprite carregado (atlas e fallback ausentes).");
  else if (atlasMode !== "atlas")
    console.info(`Escritório: sprites via ${atlasMode} (${SPRITES.size} chaves).`);
}

/* resolução de chave lógica -> sprite, com aliases */
function spriteOf(candidates) {
  for (const k of candidates) {
    const s = SPRITES.get(k);
    if (s) return s;
  }
  return null;
}
const FURNITURE_ALIASES = {
  "extras/whiteboard": ["extras/whiteboard", "whiteboard", "quadro-branco", "extras/quadro-branco"],
  "extras/mesa-reuniao": ["extras/mesa-reuniao", "mesa-reuniao", "extras/mesa-de-reuniao"],
  "extras/cadeira-reuniao-costas": ["extras/cadeira-reuniao-costas", "cadeira-reuniao-costas"],
  "extras/cadeira-reuniao-frente": ["extras/cadeira-reuniao-frente", "cadeira-reuniao-frente"],
  "extras/bancada-cafe": ["extras/bancada-cafe", "bancada-cafe", "balcao-cafe", "extras/balcao-cafe"],
  "extras/cafeteira": ["extras/cafeteira", "cafeteira", "maquina-cafe", "extras/maquina-cafe"],
  "extras/sofa": ["extras/sofa", "sofa"],
  "extras/poltrona": ["extras/poltrona", "poltrona"],
  "extras/mesa-cafe": ["extras/mesa-cafe", "mesa-cafe", "mesinha-cafe", "extras/mesinha-cafe"],
  "extras/estante": ["extras/estante", "estante", "arquivo", "extras/arquivo"],
  "extras/planta-chao": ["extras/planta-chao", "planta-chao", "planta-grande", "extras/planta-grande"],
  "extras/alerta-bloqueado": ["extras/alerta-bloqueado", "alerta-bloqueado", "alerta"],
  "extras/piso-claro": ["extras/piso-claro", "piso-claro", "piso-tile-claro"],
  "extras/piso-escuro": ["extras/piso-escuro", "piso-escuro", "piso-tile-escuro"],
  "extras/piso-corredor": ["extras/piso-corredor", "piso-corredor", "piso-tile-corredor"],
};
function furnitureSprite(key) {
  return spriteOf(FURNITURE_ALIASES[key] || [key]);
}
function agentSprite(id, kind) {
  // kind: sentado | pe-NE | anda-SE-2 | cadeira-costas | cadeira-frente
  const generic = kind.startsWith("cadeira") ? kind : `personagem/${kind}`;
  return spriteOf([
    `agentes/${id}/${kind}`, `agente/${id}/${kind}`,
    `agentes-${id}-${kind}`, `agente-${id}-${kind}`, `${id}/${kind}`,
    generic, `personagem-${kind}`, kind,
  ]);
}
function drawSprite(ctx, s, px, py, scale = 1, flip = false) {
  if (!s) return false;
  const dw = s.w * scale, dh = s.h * scale;
  if (flip) {
    ctx.save();
    ctx.translate(px, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h, -dw + s.ax * scale, py - s.ay * scale, dw, dh);
    ctx.restore();
  } else {
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h, px - s.ax * scale, py - s.ay * scale, dw, dh);
  }
  drawnSprites++;
  return true;
}

/* ================= piso (camada estática pré-renderizada) =================
   Tiles sprite 116x52 (claro/escuro em xadrez, corredor azul-acinzentado,
   tapete da coordenação em piso-corredor, reunião/café em tom único).
   Sem tiles no atlas: blocos piso.png 3x3 da baia (corredor espelhado). */
let floorLayer = null;
function tileKind(a, b) {
  const ca = a + 0.5, cb = b + 0.5;
  if (cb >= CORRIDOR.b1 && cb < CORRIDOR.b2) return "extras/piso-corredor";
  if (ca < 4.5 && cb >= CORRIDOR.b2 && cb < 13.6) return "extras/piso-corredor";        // tapete coordenação
  if (ca >= 11.2 && cb >= 3.75 && cb < CORRIDOR.b1) return "extras/piso-corredor";      // reunião (tom próprio)
  if (ca >= 15.9 && cb >= CORRIDOR.b2) return "extras/piso-claro";                      // café
  if (ca >= 12.2 && cb >= 12.85) return "extras/piso-claro";                            // descanso
  return (a + b) % 2 ? "extras/piso-escuro" : "extras/piso-claro";
}
function buildFloorLayer() {
  floorLayer = document.createElement("canvas");
  floorLayer.width = VW;
  floorLayer.height = VH;
  const ctx = floorLayer.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const claro = furnitureSprite("extras/piso-claro");
  if (claro) {
    for (let b = 0; b < GB; b++)
      for (let a = 0; a < GA; a++) {
        const s = furnitureSprite(tileKind(a, b)) || claro;
        const c = iso(a + 0.5, b + 0.5);
        drawSprite(ctx, s, c.x, c.y, 1);
      }
  } else {
    const piso = spriteOf(["piso"]);
    if (!piso) return;
    for (let b0 = 0; b0 < GB; b0 += 3)
      for (let a0 = 0; a0 < GA; a0 += 3) {
        const tl = { x: iso(a0, b0).x - 180, y: iso(a0, b0).y - 130 };
        const corridorBlock = b0 + 1.5 >= CORRIDOR.b1 && b0 + 1.5 < CORRIDOR.b2;
        drawSprite(ctx, piso, tl.x, tl.y, 1, corridorBlock);
      }
  }
}

/* ================= entidades da cena =================
   Lista depth-sortada a cada desenho: divisórias/mesa/monitores/teclado/
   planta de cada baia, cadeira (na cor do agente; costas com ele sentado,
   frente quando vazia), móveis das zonas e personagens. */
const ZONE_ENTITIES = [
  // reunião / whiteboard (nordeste, a 11.3..18.8, b 3.75..7.35)
  { key: "extras/whiteboard", a: 17.35, b: 4.65, scale: 1.22, depth: 22.0,
    fallback: { key: "divisoria-dir", mode: "baia", a: 15.1, b: 3.75 } },
  { key: "extras/mesa-reuniao", a: 14.6, b: 5.45, scale: 1.22, depth: 20.05,
    fallback: { key: "mesa", mode: "baia", a: 12.9, b: 4.3, scale: 1.35 } },
  { key: "extras/cadeira-reuniao-frente", a: 13.5, b: 4.65, scale: 1.25, depth: 18.15,
    fallback: { key: "cadeira-frente", mode: "baiaAt", a: 13.5, b: 4.65 } },
  { key: "extras/cadeira-reuniao-frente", a: 15.6, b: 4.75, scale: 1.25, depth: 20.35,
    fallback: { key: "cadeira-frente", mode: "baiaAt", a: 15.6, b: 4.75 } },
  { key: "extras/cadeira-reuniao-costas", a: 13.6, b: 6.3, scale: 1.25, depth: 19.9,
    fallback: { key: "cadeira-costas", mode: "baiaAt", a: 13.6, b: 6.3 } },
  { key: "extras/cadeira-reuniao-costas", a: 15.7, b: 6.4, scale: 1.25, depth: 22.1,
    fallback: { key: "cadeira-costas", mode: "baiaAt", a: 15.7, b: 6.4 } },
  { key: "extras/planta-chao", a: 11.55, b: 4.15, scale: 1.22, depth: 15.7,
    fallback: { key: "planta", mode: "baiaAt", a: 11.55, b: 4.15, scale: 2.0 } },
  // café (leste) + descanso (sudeste)
  { key: "extras/bancada-cafe", a: 17.05, b: 10.65, scale: 1.22, depth: 27.7,
    fallback: { key: "mesa", mode: "baia", a: 15.6, b: 9.5, scale: 1.3 } },
  { key: "extras/cafeteira", a: 17.65, b: 10.3, dy: -72, scale: 1.25, depth: 27.95,
    fallback: { key: "monitores", mode: "baia", a: 16.7, b: 9.5, scale: 1.05 } },
  { key: "extras/sofa", a: 14.55, b: 15.05, scale: 1.22, depth: 29.6,
    fallback: { key: "cadeira-frente", mode: "baiaAt", a: 14.55, b: 15.05, scale: 1.4 } },
  { key: "extras/poltrona", a: 16.95, b: 13.95, scale: 1.22, depth: 30.9,
    fallback: { key: "cadeira-frente", mode: "baiaAt", a: 16.95, b: 13.95 } },
  { key: "extras/mesa-cafe", a: 15.25, b: 14.05, scale: 1.2, depth: 29.3,
    fallback: { key: "mesa", mode: "baia", a: 14.3, b: 13.3, scale: 0.7 } },
  { key: "extras/planta-chao", a: 18.3, b: 16.25, scale: 1.22, depth: 34.55,
    fallback: { key: "planta", mode: "baiaAt", a: 18.3, b: 16.25, scale: 2.0 } },
  { key: "extras/planta-chao", a: 12.85, b: 16.35, scale: 1.22, depth: 29.2,
    fallback: { key: "planta", mode: "baiaAt", a: 12.85, b: 16.35, scale: 2.0 } },
  // coordenação (oeste): poltrona de visitante e planta ao sul da baia
  // maior (sem estante cobrindo o Orquestrador; a sala se distingue pela
  // baia 1,40, tapete, poltrona e rótulo)
  { key: "extras/poltrona", a: 2.55, b: 15.25, scale: 1.22, depth: 17.8,
    fallback: { key: "cadeira-frente", mode: "baiaAt", a: 2.55, b: 15.25 } },
  { key: "extras/planta-chao", a: 0.6, b: 16.2, scale: 1.22, depth: 16.8,
    fallback: { key: "planta", mode: "baiaAt", a: 0.6, b: 16.2, scale: 2.0 } },
  // pontas do corredor: plantas (estante ali cobria o café na v6)
  { key: "extras/planta-chao", a: 0.55, b: 8.3, scale: 1.22, depth: 8.85,
    fallback: { key: "planta", mode: "baiaAt", a: 0.55, b: 8.3, scale: 2.0 } },
  { key: "extras/planta-chao", a: 18.45, b: 8.25, scale: 1.1, depth: 26.7,
    fallback: { key: "planta", mode: "baiaAt", a: 18.45, b: 8.25, scale: 1.8 } },
];
/* base (centro do pé) de sprites do canvas 360x300, p/ reuso fora da baia */
const BAIA_BASE = {
  "planta": [250, 182], "cadeira-frente": [147, 227], "cadeira-costas": [151, 227],
  "mesa": [222, 232], "monitores": [237, 168],
  "divisoria-dir": [246, 210], "divisoria-esq": [115, 210],
};
function drawZoneEntity(ctx, e) {
  const s = furnitureSprite(e.key);
  if (s) {
    const p = iso(e.a, e.b);
    drawSprite(ctx, s, p.x, p.y + (e.dy || 0), e.scale || 1);
    return;
  }
  const f = e.fallback;
  if (!f) return;
  const fs = spriteOf([f.key]);
  if (!fs) return;
  const scale = f.scale || 1;
  if (f.mode === "baia") {
    const tl = { x: iso(f.a, f.b).x - 180 * scale, y: iso(f.a, f.b).y - 130 * scale };
    drawSprite(ctx, fs, tl.x, tl.y, scale);
  } else { // baiaAt: pé do sprite no ponto (a,b)
    const p = iso(f.a, f.b);
    const base = BAIA_BASE[f.key] || [180, 230];
    const sc = f.scale || BAIA_SCALE;
    drawSprite(ctx, fs, p.x - base[0] * sc, p.y - base[1] * sc, sc);
  }
}
function agentSeatedHere(a) {
  return a.status === "trabalhando" && !walks[a.id] &&
    layout[a.id] && layout[a.id].pose === "sentado";
}
let staticEntities = null; // baias + zonas; refeito quando muda quem está sentado
function rebuildStaticEntities() {
  const entities = [];
  const push = (depth, draw, cx, cy) => entities.push({ depth, draw, cx, cy });
  for (const e of ZONE_ENTITIES) {
    const p = iso(e.a, e.b);
    push(e.depth, (ctx) => drawZoneEntity(ctx, e), p.x, p.y - 90);
  }
  for (const a of agents) {
    const post = POSTS[a.id];
    if (!post) continue;
    const s = postScale(post), tl = baiaTopLeft(post), d0 = depthOf(post.a, post.b);
    const part = (key, depth, agentKey) => push(depth, (ctx) => {
      const spr = agentKey ? agentSprite(a.id, agentKey) : spriteOf([key]);
      drawSprite(ctx, spr, tl.x, tl.y, s);
    }, tl.x + 180 * s, tl.y + 150 * s);
    part("divisoria-esq", d0 + 0.35);
    part("divisoria-dir", d0 + 0.4);
    part("mesa", d0 + 2.0);
    part("monitores", d0 + 1.75);
    part("teclado", d0 + 2.05);
    part("planta", d0 + 2.3);
    const seated = agentSeatedHere(a);
    part(null, d0 + 3.65 * s, seated ? "cadeira-costas" : "cadeira-frente");
  }
  staticEntities = entities;
}
function buildEntities() {
  if (!staticEntities) rebuildStaticEntities();
  const entities = staticEntities.slice();
  const push = (depth, draw, cx, cy) => entities.push({ depth, draw, cx, cy });
  for (const a of agents) {
    const t = layout[a.id];
    if (!t) continue;
    const pos = positions[a.id] || t;
    const walking = !!walks[a.id];
    const seated = !walking && t.pose === "sentado";
    const depth = seated
      ? depthOf(POSTS[a.id].a, POSTS[a.id].b) + 3.55 * postScale(POSTS[a.id])
      : depthOf(pos.a, pos.b);
    const ap = iso(pos.a, pos.b);
    push(depth, (ctx) => drawAgent(ctx, a, pos, walking, seated), ap.x, ap.y - 70);
  }
  entities.sort((p, q) => p.depth - q.depth);
  return entities;
}
function drawAgent(ctx, a, pos, walking, seated) {
  const t = layout[a.id];
  if (seated) {
    const post = POSTS[a.id], s = postScale(post), tl = baiaTopLeft(post);
    const spr = agentSprite(a.id, "sentado");
    const off = (spr && spr.baiaOffset) || [98, 84];
    if (a.id === selectedId) drawSelectionRing(ctx, chairSpot(post));
    if (!drawSprite(ctx, spr, tl.x + off[0] * s, tl.y + off[1] * s, s))
      drawMissingMarker(ctx, iso(pos.a, pos.b), a);
    return;
  }
  const p = iso(pos.a, pos.b);
  drawContactShadow(ctx, p);
  if (a.id === selectedId) drawSelectionRing(ctx, pos);
  let spr = null;
  if (walking) {
    const w = walks[a.id];
    const frame = 1 + (Math.floor(w.traveled / 36) % 4);
    spr = agentSprite(a.id, `anda-${w.dir}-${frame}`) || agentSprite(a.id, `pe-${w.dir}`);
  } else {
    spr = agentSprite(a.id, `pe-${(t && t.dir) || "SE"}`);
  }
  if (!drawSprite(ctx, spr, p.x, p.y, CHAR_SCALE)) drawMissingMarker(ctx, p, a);
}
/* UI sobre a cena (não são objetos): sombra, seleção, marcador de falta */
function drawContactShadow(ctx, p) {
  ctx.save();
  ctx.fillStyle = "rgba(20,26,36,.28)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 2, 31, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
function drawSelectionRing(ctx, pos) {
  const p = iso(pos.a, pos.b);
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,.9)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 2, 41, 13, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
function drawMissingMarker(ctx, p, a) {
  ctx.save();
  ctx.fillStyle = mix(a.color || "#888888", "#3a3f4a", 0.35);
  ctx.strokeStyle = "#1d2733";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y - 66, 25, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText((SHORT[a.id] || a.name).slice(0, 1), p.x, p.y - 65);
  ctx.restore();
}

/* ================= caminhada pelo corredor =================
   A* na grade com custo menor no corredor central: quem muda de status
   anda pelo piso, desviando de mesas, divisórias e móveis das zonas.
   4 direções (NE/SE/SO/NO), ~305px/s do mundo, sem pulo nem teleporte
   (exceto prefers-reduced-motion). */
function obstacleRects(from, to) {
  const rects = [];
  const inside = (r, p) => p.a > r.a1 - 0.05 && p.a < r.a2 + 0.05 && p.b > r.b1 - 0.05 && p.b < r.b2 + 0.05;
  const add = (r) => { if (!inside(r, from) && !inside(r, to)) rects.push(r); };
  for (const post of Object.values(POSTS)) {
    const s = postScale(post);
    add({ a1: post.a + 0.13 * s, a2: post.a + 0.31 * s, b1: post.b, b2: post.b + 2.7 * s }); // divisória esq
    add({ a1: post.a, a2: post.a + 2.7 * s, b1: post.b + 0.13 * s, b2: post.b + 0.31 * s }); // divisória dir
    add({ a1: post.a + 1.15 * s, a2: post.a + 2.78 * s, b1: post.b + 0.25 * s, b2: post.b + 1.68 * s }); // mesa
    const c = chairSpot(post);
    add({ a1: c.a - 0.34, a2: c.a + 0.34, b1: c.b - 0.34, b2: c.b + 0.34 });                  // cadeira
  }
  const fixed = [
    [13.2, 16.0, 4.6, 6.3],    // mesa de reunião
    [16.6, 18.1, 4.1, 5.2],    // whiteboard
    [18.05, 18.85, 7.85, 8.65], // planta na ponta leste do corredor
    [16.1, 18.2, 9.9, 11.5],   // bancada do café
    [13.3, 15.8, 14.2, 15.9],  // sofá
    [14.5, 16.0, 13.4, 14.7],  // mesa de café
    [16.4, 17.5, 13.4, 14.5],  // poltrona descanso
    [2.0, 3.1, 14.7, 15.8],    // poltrona de visitante
    [17.9, 18.7, 15.85, 16.65], [12.45, 13.25, 15.95, 16.75], // plantas café
    [0.15, 0.95, 7.9, 8.7],    // planta corredor oeste
    [0.2, 1.0, 15.8, 16.6],    // planta coordenação
    [11.15, 11.95, 3.75, 4.55], // planta reunião
  ];
  for (const [a1, a2, b1, b2] of fixed) add({ a1, a2, b1, b2 });
  return rects;
}
function routeTo(from, to) {
  const rects = obstacleRects(from, to);
  const CELL = 0.25, W = Math.ceil(GA / CELL), H = Math.ceil(GB / CELL);
  const walkable = (a, b) => {
    if (a < 0.28 || a > GA - 0.28 || b < 0.28 || b > GB - 0.28) return false;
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
    if (b >= CORRIDOR.b1 && b <= CORRIDOR.b2) return 1;                 // corredor central
    if ((a >= 11.2 && b < CORRIDOR.b1) || (a >= 12.2 && b > CORRIDOR.b2) ||
        (a < 4.5 && b > CORRIDOR.b2)) return 1.15;                      // reunião/café/coordenação
    return 1.6;                                                         // entre cubículos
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
    if (d > 3.6) return false;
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
      walks[a.id] = { pts: routeTo(pos, t), seg: 0,
                      speed: 296 + (seed % 5) * 5, dir: t.dir || "SE", traveled: 0 };
    }
  }
}
function walkStep(dt) {
  let active = false;
  for (const a of agents) {
    const w = walks[a.id];
    if (!w) continue;
    active = true;
    let move = w.speed * dt; // px do mundo por segundo
    const pos = positions[a.id];
    while (move > 0 && w.seg < w.pts.length - 1) {
      const next = w.pts[w.seg + 1];
      const p0 = iso(pos.a, pos.b), p1 = iso(next.a, next.b);
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const d = Math.hypot(dx, dy);
      if (d < 2.5) { w.seg++; continue; }
      const da = next.a - pos.a, db = next.b - pos.b;
      w.dir = Math.abs(da) >= Math.abs(db) ? (da > 0 ? "SE" : "NO") : (db > 0 ? "SO" : "NE");
      const step = Math.min(move, d);
      const f = step / d;
      pos.a += da * f;
      pos.b += db * f;
      w.traveled += step;
      move -= step;
      if (step >= d - 0.01) w.seg++;
    }
    if (w.seg >= w.pts.length - 1) {
      delete walks[a.id];
      const t = layout[a.id];
      if (t) positions[a.id] = { a: t.a, b: t.b };
      rebuildStaticEntities(); // cadeira costas/frente conforme sentou
    }
  }
  return active;
}

/* ================= câmera + desenho ================= */
let sceneBase = 1;
const canvas = () => $("#scene-canvas");
function cameraScale() { return sceneBase * zoom; }
function worldToScreen(wx, wy) {
  const stage = $("#stage"), k = cameraScale();
  return { x: stage.clientWidth / 2 + panX + (wx - VW / 2) * k,
           y: stage.clientHeight / 2 + panY + (wy - VH / 2) * k };
}
function screenToWorld(sx, sy) {
  const stage = $("#stage"), k = cameraScale();
  return { x: VW / 2 + (sx - stage.clientWidth / 2 - panX) / k,
           y: VH / 2 + (sy - stage.clientHeight / 2 - panY) / k };
}
function clampPan() {
  const stage = $("#stage");
  if (!stage.clientWidth) return;
  const k = cameraScale(), margin = 110;
  const maxX = Math.max(0, stage.clientWidth / 2 + VW * k / 2 - margin);
  const maxY = Math.max(0, stage.clientHeight / 2 + VH * k / 2 - margin);
  panX = Math.max(-maxX, Math.min(maxX, panX));
  panY = Math.max(-maxY, Math.min(maxY, panY));
}
/* Enquadramento inicial pelo conteúdo (FOCUS), não pelo losango
   inteiro do piso, dentro da área livre do layout (contadores no
   topo, salas/agentes à esquerda, atividade embaixo): a escala
   preenche a altura útil e pode cortar uma fração das laterais —
   no desktop só as pontas vazias do losango (fração visível mínima
   0,90); no celular em retrato foca ~40% da largura para
   personagem/baia ficarem legíveis (arrastar e afastar o zoom
   revelam o andar inteiro). Tablet em retrato: 0,62. */
function sceneInsets() {
  const stage = $("#stage");
  const w = stage.clientWidth;
  const feedCollapsed = stage.classList.contains("feed-collapsed");
  if (w <= 480) return { left: 0, top: 92, right: 0, bottom: feedCollapsed ? 76 : 104 };
  if (w <= 900) return { left: 0, top: 54, right: 0, bottom: feedCollapsed ? 48 : 96 };
  const sidebarOpen = !stage.classList.contains("sidebar-closed");
  return { left: sidebarOpen ? 256 : 8, top: 54, right: 8,
           bottom: feedCollapsed ? 52 : 100 };
}
let viewCx = null, viewCy = null;
function minVisibleFraction() {
  const stage = $("#stage");
  if (isMobileViewport()) return 0.395;
  if (stage.clientWidth <= 900 && stage.clientHeight > stage.clientWidth) return 0.62;
  return 0.90;
}
function fitPan() {
  const stage = $("#stage");
  // celular: foco enviesado p/ oeste p/ o bloqueado/coordenação entrarem
  const cx = FOCUS.cx - (isMobileViewport() ? 185 : 0);
  return {
    x: (VW / 2 - cx) * sceneBase + (viewCx - stage.clientWidth / 2),
    y: (VH / 2 - FOCUS.cy) * sceneBase + (viewCy - stage.clientHeight / 2) +
       (isMobileViewport() ? -10 : 0),
  };
}
function fitScene(resetZoom = true) {
  const stage = $("#stage");
  if (!stage.clientWidth) return;
  const ins = sceneInsets();
  const availW = Math.max(200, stage.clientWidth - ins.left - ins.right);
  const availH = Math.max(200, stage.clientHeight - ins.top - ins.bottom);
  const nextCx = ins.left + availW / 2;
  const nextCy = ins.top + availH / 2;
  if (!resetZoom && viewCx !== null) {
    panX += nextCx - viewCx;   // mantém a cena ancorada na área livre
    panY += nextCy - viewCy;
  }
  viewCx = nextCx; viewCy = nextCy;
  sceneBase = Math.min(availH / FOCUS.h,
                       availW / (FOCUS.w * minVisibleFraction()));
  if (resetZoom) {
    zoom = 1;
    const p = fitPan(); panX = p.x; panY = p.y;
  }
  clampPan();
  uiSyncPending = true; // plaquinhas/estado sincronizam no próximo frame
  requestDraw();
}
function zoomAt(clientX, clientY, newZoom) {
  const stage = $("#stage");
  const rect = stage.getBoundingClientRect();
  const px = clientX - rect.left - rect.width / 2;
  const py = clientY - rect.top - rect.height / 2;
  const clamped = Math.max(0.38, Math.min(3.2, newZoom));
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
function resizeCanvas() {
  const stage = $("#stage"), cv = canvas();
  if (!stage.clientWidth) return;
  // celular: teto 1,5 (pixel-art continua nítida e o repaint cai ~44%)
  const dpr = Math.min(stage.clientWidth <= 480 ? 1.5 : 2, window.devicePixelRatio || 1);
  cv.width = Math.round(stage.clientWidth * dpr);
  cv.height = Math.round(stage.clientHeight * dpr);
  cv.dataset.dpr = String(dpr);
}
const ZONE_LABELS = [
  { text: "COORDENAÇÃO", a: 2.3, b: 9.0, dy: -108, color: "#e0a83c" },
  { text: "REUNIÃO", a: 15.2, b: 3.55, dy: -192, color: "#4fb3bf" },
  { text: "CAFÉ", a: 17.15, b: 9.05, dy: -168, color: "#57c46a" },
];
function drawScene(now) {
  const stage = $("#stage"), cv = canvas();
  if (!stage.clientWidth || !cv.width) return;
  const ctx = cv.getContext("2d");
  const dpr = parseFloat(cv.dataset.dpr || "1");
  const k = cameraScale();
  drawnSprites = 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.imageSmoothingEnabled = false;
  const origin = worldToScreen(0, 0);
  ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * origin.x, dpr * origin.y);
  // recorte ao retângulo visível do mundo (celular mostra ~40% da largura)
  const v0 = screenToWorld(-280, -280);
  const v1 = screenToWorld(stage.clientWidth + 280, stage.clientHeight + 280);
  if (floorLayer) {
    const sx = Math.max(0, Math.floor(v0.x)), sy = Math.max(0, Math.floor(v0.y));
    const sw = Math.min(VW - sx, Math.ceil(v1.x) - sx);
    const sh = Math.min(VH - sy, Math.ceil(v1.y) - sy);
    if (sw > 0 && sh > 0) { ctx.drawImage(floorLayer, sx, sy, sw, sh, sx, sy, sw, sh); drawnSprites++; }
  }
  for (const e of buildEntities()) {
    if (e.cx !== undefined && (e.cx < v0.x || e.cx > v1.x || e.cy < v0.y || e.cy > v1.y)) continue;
    e.draw(ctx);
  }
  // aguardando aprovação: mão levantada (overlay UI original, acenando)
  for (const a of agents) {
    if (a.status !== "aguardando" || walks[a.id]) continue;
    const pos = positions[a.id] || layout[a.id];
    if (!pos) continue;
    const p = iso(pos.a, pos.b);
    const seed = [...a.id].reduce((n, ch) => n + ch.charCodeAt(0), 0);
    const sway = reducedMotion() ? 0 : Math.sin(now / 260 + seed) * 3;
    // braço levantado em proporção humana (v7): cotovelo dobrado, mão logo
    // acima da cabeça — antes o braço era enorme e a mão, uma bola
    const hand = { x: p.x + 37 + sway, y: p.y - 141 };
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = a.color || "#5d7d9c";           // manga (braço)
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(p.x + 18, p.y - 100); ctx.lineTo(p.x + 32, p.y - 121); ctx.stroke();
    ctx.strokeStyle = a.skin || "#e0ac69";            // antebraço
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(p.x + 32, p.y - 121); ctx.lineTo(hand.x, hand.y + 5); ctx.stroke();
    ctx.fillStyle = a.skin || "#e0ac69";              // mão
    ctx.strokeStyle = "#1d2733"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hand.x, hand.y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 2.5;                              // dedos
    for (const dx of [-4.5, 0, 4.5]) {
      ctx.beginPath();
      ctx.moveTo(hand.x + dx, hand.y - 5);
      ctx.lineTo(hand.x + dx * 1.2, hand.y - 11);
      ctx.stroke();
    }
    ctx.restore();
  }
  // alerta de bloqueado flutuando sobre a cabeça (sprite ou UI)
  for (const a of agents) {
    if (a.status !== "bloqueado" || walks[a.id]) continue;
    const pos = positions[a.id] || layout[a.id];
    if (!pos) continue;
    const p = iso(pos.a, pos.b);
    const pulse = reducedMotion() ? 1 : 0.92 + 0.1 * Math.sin(now / 280);
    const spr = furnitureSprite("extras/alerta-bloqueado");
    if (!drawSprite(ctx, spr, p.x + 44, p.y - 151, pulse * CHAR_SCALE)) {
      ctx.save();
      ctx.fillStyle = "#e05a4e";
      ctx.strokeStyle = "#1d2733";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x + 44, p.y - 151, 17 * pulse, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "800 20px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("!", p.x + 44, p.y - 150);
      ctx.restore();
    }
  }
  // rótulos de zona em espaço de tela (UI legível em qualquer zoom)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = "700 11.5px ui-monospace, Menlo, Consolas, monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const z of isMobileViewport() ? [] : ZONE_LABELS) {
    const wp = iso(z.a, z.b);
    const sp = worldToScreen(wp.x, wp.y + z.dy);
    if (sp.x < -80 || sp.y < 0 || sp.x > stage.clientWidth + 80 || sp.y > stage.clientHeight) continue;
    const w = ctx.measureText(z.text).width + 30;
    ctx.fillStyle = "rgba(13,22,30,.92)";
    ctx.strokeStyle = "rgba(127,196,173,.5)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(sp.x - w / 2, sp.y - 11, w, 22, 11);
    else ctx.rect(sp.x - w / 2, sp.y - 11, w, 22);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = z.color;
    ctx.beginPath(); ctx.arc(sp.x - w / 2 + 12, sp.y, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e6f0ec";
    ctx.fillText(z.text, sp.x + 7, sp.y + 0.5);
  }
  const c = counts();
  cv.setAttribute("aria-label",
    `Escritório isométrico de andar aberto: ${c.total} agentes, ${c.trabalhando} trabalhando, ` +
    `${c.aguardando} aguardando revisão, ${c.bloqueado} bloqueados, ${c.concluido} concluídos e ${c.livre} livres`);
}
/* rAF só quando necessário: caminhada, pulso do alerta ou redesenho pedido;
   pausa com a aba oculta */
let rafId = null, lastFrameAt = 0, lastDrawAt = 0, drawRequested = false;
let uiSyncPending = false;
function needsAnimation() {
  if (Object.keys(walks).length) return true;
  return !reducedMotion() && agents.some((a) =>
    (a.status === "bloqueado" || a.status === "aguardando") && !walks[a.id]);
}
function requestDraw() {
  drawRequested = true;
  ensureLoop();
}
function ensureLoop() {
  if (rafId !== null || document.hidden) return;
  lastFrameAt = performance.now();
  rafId = requestAnimationFrame(frameTick);
}
function frameTick(now) {
  rafId = null;
  if (document.hidden) return;
  const dt = Math.min(0.05, Math.max(0, (now - lastFrameAt) / 1000));
  lastFrameAt = now;
  const walking = Object.keys(walks).length > 0;
  if (walking) walkStep(dt || 0.016);
  /* só pulso do alerta: redesenha a ~30fps, não a cada rAF */
  const pulseOnly = !walking && !drawRequested && needsAnimation();
  if (walking || drawRequested || (pulseOnly && now - lastDrawAt >= 33)) {
    drawScene(now);
    lastDrawAt = now;
    drawRequested = false;
    if (walking || uiSyncPending) { updatePlates(); syncOfficeState(); uiSyncPending = false; }
  }
  if (walking || needsAnimation()) {
    rafId = requestAnimationFrame(frameTick);
  } else {
    updatePlates();
    syncOfficeState();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
  } else {
    requestDraw();
  }
});

/* ================= plaquinhas (camada DOM leve) ================= */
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
const plateSizes = {};
function refreshPlateContent() {
  for (const a of agents) {
    const el = plateNodes[a.id];
    if (!el) continue;
    const st = STATUSES[a.status];
    if (isMobileViewport()) {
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
    el.classList.toggle("waiting", a.status === "aguardando");
    el.classList.toggle("selected", a.id === selectedId);
    el.setAttribute("aria-label", `${a.name} — ${st.label}`);
    el.title = `${a.name} — ${st.label}`;
  }
  for (const a of agents) {
    const el = plateNodes[a.id];
    if (el) plateSizes[a.id] = { w: el.offsetWidth || 96, h: el.offsetHeight || 38 };
  }
}
function headWorldPoint(a) {
  const t = layout[a.id];
  const pos = positions[a.id] || t;
  if (!pos) return null;
  if (!walks[a.id] && t && t.pose === "sentado" && POSTS[a.id]) {
    const post = POSTS[a.id], s = postScale(post), tl = baiaTopLeft(post);
    return { x: tl.x + 159 * s, y: tl.y + 80 * s, depth: depthOf(pos.a, pos.b) };
  }
  const p = iso(pos.a, pos.b);
  return { x: p.x, y: p.y - 116 * CHAR_SCALE, depth: depthOf(pos.a, pos.b) };
}
/* Anti-sobreposição com associação garantida: a plaquinha nunca se
   afasta mais de ~34px da âncora sobre a cabeça do dono. Entre os
   deslocamentos candidatos (todos dentro do teto) vence o de menor
   sobreposição com as já colocadas; em aglomerado denso (café) pode
   restar uma sobreposição parcial — preferível a descolar do dono.
   Histerese (custo p/ longe do deslocamento anterior) evita tremida
   durante a caminhada. */
const PLATE_MAX_SHIFT = 34;
const PLATE_CANDIDATES = [
  [0, 0], [0, -12], [-14, -6], [14, -6], [-20, 4], [20, 4], [0, -24],
  [-14, -18], [14, -18], [-26, -10], [26, -10], [-10, 10], [10, 10],
  [0, 14], [-24, 12], [24, 12], [-28, 0], [28, 0], [0, -28],
  [-19, -19], [19, -19], [-8, -20], [8, -20], [-18, 16], [18, 16],
  [-26, 10], [26, 10], [-12, -24], [12, -24], [-24, -14], [24, -14],
  [-24, 14], [24, 14], [-6, -27], [6, -27], [-27, 6], [27, 6],
  [-27, -6], [27, -6],
].map(([dx, dy]) => ({ dx: dx * 1.21, dy: dy * 1.21, mag: Math.hypot(dx, dy) * 1.21 }));
const plateOffsets = {};
function updatePlates() {
  const stage = $("#stage");
  if (!stage.clientWidth) return;
  const mobile = isMobileViewport();
  const W = stage.clientWidth, H = stage.clientHeight;
  const items = [];
  for (const a of agents) {
    const el = plateNodes[a.id];
    const head = headWorldPoint(a);
    if (!el || !head) continue;
    const sp = worldToScreen(head.x, head.y);
    items.push({
      id: a.id, el, depth: head.depth, x: sp.x, y: sp.y - (mobile ? 2 : 5),
      w: (plateSizes[a.id] || {}).w || el.offsetWidth || 96,
      h: (plateSizes[a.id] || {}).h || el.offsetHeight || 38,
      prio: a.id === selectedId ? 0 : a.status === "bloqueado" ? 1
          : a.status === "aguardando" ? 2 : 3,
    });
  }
  // quem precisa de atenção (e quem está na frente) fica com a âncora
  items.sort((p, q) => p.prio - q.prio || q.depth - p.depth);
  const placed = [];
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const offscreen = it.x < -6 || it.x > W + 6 || it.y < -24 || it.y > H + 36;
    it.el.style.visibility = offscreen ? "hidden" : "";
    if (offscreen) continue;
    const prev = plateOffsets[it.id] || { dx: 0, dy: 0 };
    let best = PLATE_CANDIDATES[0], bestScore = Infinity;
    for (const c of PLATE_CANDIDATES) {
      const l = it.x + c.dx - it.w / 2, r = it.x + c.dx + it.w / 2;
      const t = it.y + c.dy - it.h, b = it.y + c.dy;
      let overlap = 0;
      for (const q of placed) {
        const ox = Math.min(r, q.r + 2) - Math.max(l, q.l - 2);
        const oy = Math.min(b, q.b + 1) - Math.max(t, q.t - 1);
        if (ox > 0 && oy > 0) overlap += ox * oy;
      }
      // reserva espaço p/ as âncoras ainda não colocadas (não rouba o lugar delas)
      let future = 0;
      for (let j = idx + 1; j < items.length; j++) {
        const q = items[j];
        const ox = Math.min(r, q.x + q.w / 2) - Math.max(l, q.x - q.w / 2);
        const oy = Math.min(b, q.y) - Math.max(t, q.y - q.h);
        if (ox > 0 && oy > 0) future += ox * oy;
      }
      const score = overlap * 3 + future * 1.1 + c.mag * 1.2 +
        Math.hypot(c.dx - prev.dx, c.dy - prev.dy) * 0.8 + (c.dy > 8 ? 4 : 0);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    plateOffsets[it.id] = { dx: best.dx, dy: best.dy };
    // prender à tela sem passar do teto de deslocamento da âncora
    // (perto da borda o teto sobe um pouco p/ a plaquinha não cortar)
    const maxShift = (it.x < it.w / 2 + 10 || it.x > W - it.w / 2 - 10)
      ? 54 : PLATE_MAX_SHIFT;
    let x = Math.max(it.w / 2 + 3, Math.min(W - it.w / 2 - 3, it.x + best.dx));
    x = Math.max(it.x - maxShift, Math.min(it.x + maxShift, x));
    let y = Math.max(it.h + 3, Math.min(H - 3, it.y + best.dy));
    y = Math.max(it.y - maxShift, Math.min(it.y + maxShift, y));
    const shift = Math.hypot(x - it.x, y - it.y);
    if (shift > maxShift) {
      x = it.x + (x - it.x) * maxShift / shift;
      y = it.y + (y - it.y) * maxShift / shift;
    }
    placed.push({ l: x - it.w / 2, r: x + it.w / 2, t: y - it.h, b: y });
    it.el.dataset.dx = String(Math.round(x - it.x));
    it.el.dataset.dy = String(Math.round(y - it.y));
    it.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    it.el.style.zIndex = String(20 + Math.round(it.depth * 2));
  }
}
/* ================= interação com a cena ================= */
function agentAtClient(clientX, clientY) {
  const rect = $("#stage").getBoundingClientRect();
  const w = screenToWorld(clientX - rect.left, clientY - rect.top);
  let best = null;
  for (const a of agents) {
    const t = layout[a.id];
    const pos = positions[a.id] || t;
    if (!pos) continue;
    let hit = false, depth = depthOf(pos.a, pos.b);
    if (!walks[a.id] && t && t.pose === "sentado" && POSTS[a.id]) {
      const post = POSTS[a.id], s = postScale(post), tl = baiaTopLeft(post);
      hit = w.x >= tl.x + 100 * s && w.x <= tl.x + 220 * s &&
            w.y >= tl.y + 70 * s && w.y <= tl.y + 205 * s;
      depth += 3.55 * s;
    } else {
      const p = iso(pos.a, pos.b);
      hit = Math.abs(w.x - p.x) <= 44 && w.y >= p.y - 146 && w.y <= p.y + 5;
    }
    if (hit && (!best || depth > best.depth)) best = { id: a.id, depth };
  }
  return best ? best.id : null;
}
let suppressClickUntil = 0;
function bindStage() {
  const wrap = $("#scene-wrap");
  const stage = $("#stage");
  const onHud = (e) => e.target.closest("#panel, #topbar, #sidebar, #feedbar, #toast, .plate");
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
    if (!pointers.has(e.pointerId)) {
      // cursor de mão sobre personagem (desktop, sem arrastar)
      if (e.pointerType === "mouse" && !onHud(e))
        wrap.style.cursor = agentAtClient(e.clientX, e.clientY) ? "pointer" : "";
      return;
    }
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
  stage.addEventListener("click", (e) => {
    if (onHud(e)) return;
    if (Date.now() < suppressClickUntil) return;
    const id = agentAtClient(e.clientX, e.clientY);
    if (id) openAgent(id);
  });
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

/* Entrega ao concluir: selo "Entregue" + confete discreto sobre o agente.
   UI leve e passageira — não muda status, lugar nem caminhada. */
function spawnDeliveryFx(a) {
  const box = $("#fx");
  if (!box) return;
  deliveryFxCount++;
  const head = headWorldPoint(a);
  const sp = head ? worldToScreen(head.x, head.y) : { x: innerWidth / 2, y: innerHeight / 2 };
  const wrap = document.createElement("div");
  wrap.className = "fx-delivery";
  wrap.style.left = `${sp.x.toFixed(1)}px`;
  wrap.style.top = `${(sp.y - 14).toFixed(1)}px`;
  const colors = [a.color || "#4fb3bf", "#4fb3bf", "#57c46a", "#e0a83c", "#eef2f5"];
  let pieces = "";
  if (!reducedMotion())
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + (i % 3) * 0.35;
      const dist = 34 + (i % 4) * 13;
      pieces += `<i style="background:${colors[i % colors.length]};` +
        `--dx:${(Math.cos(ang) * dist).toFixed(0)}px;--dy:${(Math.sin(ang) * dist * 0.62 - 26).toFixed(0)}px;` +
        `--rot:${(i * 67) % 320 - 160}deg;animation-delay:${(i % 5) * 24}ms"></i>`;
    }
  wrap.innerHTML = `${pieces}<span class="fx-badge">✓ Entregue</span>`;
  while (box.children.length >= 4) box.firstChild.remove();
  box.appendChild(wrap);
  setTimeout(() => wrap.remove(), 1750);
  syncOfficeState();
}

/* ================= salas/agentes (esquerda) + atividade (embaixo) =================
   Composição: salas bem definidas ao longo do corredor; cada agente
   aparece na sala onde está agora (status define o lugar). */
const ROOMS = [
  { key: "coordenacao", label: "Coordenação", color: "#e0a83c" },
  { key: "cubiculos", label: "Cubículos", color: "#7fb5ad" },
  { key: "reuniao", label: "Reunião · Whiteboard", color: "#4fb3bf" },
  { key: "cafe", label: "Café", color: "#57c46a" },
];
function roomOf(a) {
  if (a.status === "aguardando") return "reuniao";
  if (a.status === "livre" || a.status === "concluido") return "cafe";
  return a.id === "orquestrador" ? "coordenacao" : "cubiculos";
}
function renderSidebar() {
  const box = $("#side-rooms");
  if (!box) return;
  const q = ($("#side-filter")?.value || "").trim().toLowerCase();
  const match = (a) => !q || [a.name, a.role, a.task, SHORT[a.id]]
    .join(" ").toLowerCase().includes(q);
  let html = "";
  for (const room of ROOMS) {
    const list = agents.filter((a) => roomOf(a) === room.key && match(a));
    if (!list.length) continue;
    html += `<div class="room"><div class="room-head"><i style="background:${room.color}"></i>` +
      `${esc(room.label)}<b>${list.length}</b></div>`;
    for (const a of list) {
      const st = STATUSES[a.status];
      const avatar = avatarDataUrl(a);
      html += `<button class="side-agent${a.id === selectedId ? " selected" : ""}" data-agent="${a.id}">` +
        (avatar ? `<img src="${avatar}" alt="">` : "") +
        `<span class="grow"><b>${esc(SHORT[a.id] || a.name)}</b>` +
        `<small>${esc(a.task || st.label)}</small></span>` +
        `<span class="dot" style="background:${st.color}" title="${esc(st.label)}"></span></button>`;
    }
    html += `</div>`;
  }
  box.innerHTML = html || `<p class="side-empty">Nenhum agente encontrado para essa busca.</p>`;
  box.querySelectorAll(".side-agent").forEach((row) =>
    row.addEventListener("click", () => {
      openAgent(row.dataset.agent);
      if (window.innerWidth <= 900) $("#stage").classList.remove("sidebar-open");
    }));
}
function renderFeed() {
  const box = $("#feed-rows");
  if (!box) return;
  const rows = moves.slice(0, 3).map((m) =>
    `<div class="feed-row"><time>${fmtTime(m.at)}</time><span>${esc(m.text)}</span></div>`).join("");
  box.innerHTML = rows || `<div class="feed-row"><span>Nenhum registro ainda.</span></div>`;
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
    camera: { zoom, panX, panY, scale: cameraScale() },
    zoom, panX, panY,
    atlasMode, sprites: SPRITES.size, drawnSprites, daypart, deliveries: deliveryFxCount,
  };
}
function render() {
  layout = computeLayout();
  startWalks();
  rebuildStaticEntities();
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
  renderSidebar();
  renderFeed();
  requestDraw();
  updatePlates();
  if (panelMode === "default" && !$("#panel").classList.contains("hidden")) openDefault(true);
  syncOfficeState();
}
/* Dia/noite pelo relógio local: véu de luz sutil sobre a cena (overlay
   estático, sem custo por frame). ?hora=14 força um horário p/ prévia. */
const DAY_STOPS = [ // [hora, r, g, b, alfa do véu]
  [0, 10, 16, 44, 0.20], [5, 10, 16, 44, 0.20], [7, 255, 166, 88, 0.11],
  [9, 255, 216, 150, 0.035], [16.5, 255, 216, 150, 0.03],
  [18.5, 255, 128, 64, 0.13], [20, 10, 16, 44, 0.20], [24, 10, 16, 44, 0.20],
];
function applyDayNight() {
  const forced = parseFloat(new URLSearchParams(location.search).get("hora"));
  const d = new Date();
  const h = Number.isFinite(forced) ? Math.max(0, Math.min(24, forced))
    : d.getHours() + d.getMinutes() / 60;
  let a = DAY_STOPS[0], b = DAY_STOPS[DAY_STOPS.length - 1];
  for (let i = 0; i < DAY_STOPS.length - 1; i++)
    if (h >= DAY_STOPS[i][0] && h <= DAY_STOPS[i + 1][0]) { a = DAY_STOPS[i]; b = DAY_STOPS[i + 1]; break; }
  const t = b[0] > a[0] ? (h - a[0]) / (b[0] - a[0]) : 0;
  const mixv = (i) => a[i] + (b[i] - a[i]) * t;
  const [r, g, bl, al] = [mixv(1), mixv(2), mixv(3), mixv(4)];
  daypart = h >= 6 && h < 8 ? "amanhecer" : h >= 8 && h < 17 ? "dia"
    : h >= 17 && h < 19.5 ? "entardecer" : "noite";
  const el = $("#daynight");
  if (el) el.style.background =
    `radial-gradient(880px 520px at 84% -12%, rgba(${r|0},${g|0},${bl|0},${(al * 0.75).toFixed(3)}), transparent 62%),` +
    `linear-gradient(rgba(${r|0},${g|0},${bl|0},${al.toFixed(3)}), rgba(${r|0},${g|0},${bl|0},${(al * 0.72).toFixed(3)}))`;
  document.documentElement.dataset.daypart = daypart;
  return daypart;
}
function tickClock() {
  const d = new Date();
  const part = applyDayNight();
  const icon = part === "noite" ? "☾" : part === "dia" ? "☀" : "◐";
  $("#pill-clock").textContent = `${icon} ` +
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
  $("#panel-close").addEventListener("click", closePanel);
  $("#panel-min").addEventListener("click", () => p.classList.toggle("minimized"));
  p.querySelector(".dlg-title").addEventListener("click", (e) => {
    if (!isMobileViewport() || e.target.closest("button")) return;
    p.classList.toggle("minimized");
  });
  $("#btn-help").addEventListener("click", openHelp);
  $("#btn-settings").addEventListener("click", openSettings);
}
function closePanel() {
  $("#panel").classList.add("hidden");
  selectedId = null;
  refreshPlateContent();
  requestDraw();
}
function sayLine(name, color, text, old = false) {
  return `<p class="say${old ? " old" : ""}"><b style="color:${color}">${esc(name)}:</b> ${esc(text)}</p>`;
}
/* Linha do tempo a partir dos registros reais (moves): só o que de fato
   aconteceu neste navegador — nada de uso/custo inventado. */
const fmtTime = (at) => new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const sameDay = (at, ref) => { const d = new Date(at);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth() && d.getDate() === ref.getDate(); };
function feedHtml(limit) {
  const today = moves.filter((m) => sameDay(m.at, new Date()));
  const rows = today.slice(0, limit).map((m) =>
    `<div class="feed-row"><time>${fmtTime(m.at)}</time><span>${esc(m.text)}</span></div>`).join("");
  return `<h3>Atividade de hoje</h3>` + (rows ||
    `<p class="empty-note">Nenhum registro hoje ainda. Mudanças de status e tarefas despachadas aparecem aqui.</p>`);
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
  openPanel("Equipe — agora", `
    ${lines}
    ${feedHtml(6)}
    <div class="dlg-inputbar"><span class="caret"></span><span>despachar tarefa…</span><span class="play">▶</span></div>
  `, "default");
  if (wasMin) $("#panel").classList.add("minimized");
}
const avatarCache = new Map();
function avatarDataUrl(a) {
  if (avatarCache.has(a.id)) return avatarCache.get(a.id);
  const spr = agentSprite(a.id, "pe-SE") || agentSprite(a.id, "sentado");
  let url = null;
  if (spr) {
    const cv = document.createElement("canvas");
    cv.width = 72; cv.height = 88;
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const scale = Math.min(68 / spr.w, 84 / spr.h);
    const dw = spr.w * scale, dh = spr.h * scale;
    ctx.drawImage(spr.img, spr.x, spr.y, spr.w, spr.h, (72 - dw) / 2, 88 - dh, dw, dh);
    url = cv.toDataURL();
  }
  avatarCache.set(a.id, url);
  return url;
}
function openAgent(id) {
  const a = agents.find((x) => x.id === id);
  if (!a) return;
  selectedId = id;
  refreshPlateContent();
  requestDraw();
  const st = STATUSES[a.status];
  const avatar = avatarDataUrl(a);
  openPanel(SHORT[a.id] || a.name, `
    <div class="agent-head">
      <div class="agent-avatar">
        ${avatar ? `<img src="${avatar}" alt="" width="54" height="66">`
                 : `<span style="font-size:26px;font-weight:800;color:${mix(a.color, "#ffffff", 0.25)}">${esc((SHORT[a.id] || a.name).slice(0, 1))}</span>`}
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
    <p>Escolha o agente e escreva a tarefa. Ele caminha até a própria baia e fica marcado como trabalhando.</p>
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
  const now = new Date(), yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  const labelOf = (at) => sameDay(at, now) ? "Hoje" : sameDay(at, yesterday) ? "Ontem"
    : new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  let body = "", lastLabel = null;
  for (const m of moves.slice(0, 40)) {
    const label = labelOf(m.at);
    if (label !== lastLabel) { body += `<h3>${label}</h3>`; lastLabel = label; }
    body += `<div class="feed-row"><time>${fmtTime(m.at)}</time><span>${esc(m.text)}</span></div>`;
  }
  openPanel("Movimento do escritório", `
    <p>Linha do tempo local das mudanças de status e tarefas despachadas neste navegador.</p>
    ${body || `<p class="empty-note">Nenhum movimento ainda.</p>`}
    ${moves.length > 40 ? `<p class="empty-note" style="margin-top:8px">Mostrando os 40 registros mais recentes de ${moves.length}.</p>` : ""}
  `, "moves");
}
function openHelp() {
  openPanel("Como funciona", `
    <p>Um andar aberto só: trabalhando <b>sentado na própria baia</b>,
    aguardando revisão na <b>reunião / whiteboard</b>, bloqueado <b>em
    alerta na própria baia</b> e livre ou concluído no <b>canto café</b>.
    O Orquestrador coordena da sala de coordenação. Ao mudar de status,
    o agente caminha pelo corredor central até o novo lugar.</p>
    <h3>Interações</h3>
    <p>• Toque num personagem ou na plaquinha para ver a tarefa, mudar o status ou despachar trabalho.<br>
    • <b>Despachar</b> manda uma tarefa para qualquer agente.<br>
    • <b>Liberar mesas</b> deixa todo mundo livre no café. À esquerda ficam as salas e agentes (toque num nome para abrir os detalhes); embaixo, a atividade recente; no topo, os contadores.<br>
    • Arraste o fundo para mover o mapa; roda do mouse, pinça ou duplo clique amplia onde você aponta; o botão ⌖ volta ao enquadramento inicial (personagens e baias grandes, focado no conteúdo; afaste o zoom para ver o andar inteiro).<br>
    • Quem aguarda aprovação levanta a mão e a plaquinha pisca em âmbar; bloqueado pisca em vermelho. Ao concluir, aparece o selo de entrega. A luz da cena acompanha o relógio local (dia/noite) e o painel mostra a atividade registrada hoje.</p>
    <h3>Dados</h3>
    <p>Os agentes e status iniciais ficam em <b>agents.json</b>. As alterações feitas
    aqui são salvas só neste navegador (localStorage), sem simular atividade automática.</p>
  `, "help");
}
function openSettings() {
  openPanel("Configurações", `
    <p>Preferências locais desta cópia do escritório.</p>
    <button class="panel-btn secondary" id="cfg-fit">Reenquadrar a cena</button>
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
    await Promise.all([loadState(), loadAssets()]);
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
  buildFloorLayer();
  resizeCanvas();
  buildPlates();
  render();
  fitScene(true);
  bindStage();
  const actions = { dispatch: openDispatch, team: openTeam, moves: openMoves, release: releaseAll };
  $("#btn-dispatch").addEventListener("click", openDispatch);
  $("#btn-team").addEventListener("click", openTeam);
  $("#btn-moves").addEventListener("click", openMoves);
  $("#btn-release").addEventListener("click", releaseAll);
  document.querySelectorAll("[data-action]").forEach((btn) =>
    btn.addEventListener("click", () => actions[btn.dataset.action]?.()));
  $("#dialogue-reopen").addEventListener("click", () => openDefault());
  $("#btn-sidebar").addEventListener("click", () => {
    const stage = $("#stage");
    if (window.innerWidth <= 900) stage.classList.toggle("sidebar-open");
    else { stage.classList.toggle("sidebar-closed"); fitScene(false); }
  });
  $("#feed-toggle").addEventListener("click", () => {
    $("#stage").classList.toggle("feed-collapsed");
    fitScene(false);
  });
  $("#side-filter").addEventListener("input", renderSidebar);
  $("#zoom-in").addEventListener("click", () => zoomCenter(1.3));
  $("#zoom-out").addEventListener("click", () => zoomCenter(1 / 1.3));
  $("#zoom-fit").addEventListener("click", () => fitScene(true));
  window.addEventListener("resize", () => {
    resizeCanvas();
    const mobile = isMobileViewport();
    if (mobile !== wasMobileViewport) {
      wasMobileViewport = mobile;
      refreshPlateContent();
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

  /* gancho de teste automatizado: ?autotest=1 exercita clique na
     plaquinha, liberar mesas (caminhada), zoom, arrasto e reenquadrar */
  if (new URLSearchParams(location.search).has("autotest")) {
    const firstPlate = document.querySelector("#plates .plate");
    firstPlate.click();
    const panelOk = !$("#panel").classList.contains("hidden") && $("#panel").textContent.includes("Despachar tarefa");
    closePanel();
    $("#btn-release").click();
    const c = counts();
    const releaseOk = c.livre === c.total && c.total === 14;
    const walking = Object.keys(walks).length;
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
    const fp = fitPan();
    const fitOk = zoom === 1 &&
      Math.abs(panX - fp.x) < 0.01 && Math.abs(panY - fp.y) < 0.01;
    openDefault();
    const feedOk = $("#panel").textContent.includes("Atividade de hoje");
    setAgent(agents[0].id, "concluido", agents[0].task, `${agents[0].name} concluiu e entregou.`);
    const entregaOk = deliveryFxCount > 0 && !!document.querySelector("#fx .fx-badge");
    document.title = `AUTOTEST panel=${panelOk} release=${releaseOk} total=${c.total} ` +
      `walking=${walking} speed=${speedTxt} zoom=${zoomOk} pan=${panOk} clamp=${clampOk} fit=${fitOk} ` +
      `feed=${feedOk} entrega=${entregaOk} dia=${daypart} ` +
      `atlas=${atlasMode} sprites=${SPRITES.size}`;
    const div = document.createElement("div");
    div.id = "autotest-result";
    div.textContent = document.title;
    document.body.appendChild(div);
  }
}
init();
