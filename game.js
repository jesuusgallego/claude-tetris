'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Skins visuales. Cada una define colores por pieza (índice 1-7: I,O,T,S,Z,J,L),
// fondo, color de rejilla y una función que dibuja un bloque en (px, py).
const SKIN_KEY = 'tetris-skin';
const DEFAULT_SKIN = 'retro';

// Rectángulo redondeado con fallback para navegadores sin roundRect
function roundedRectPath(context, x, y, w, h, r) {
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(x, y, w, h, r);
    return;
  }
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

const SKINS = {
  retro: {
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#7986cb', '#ffb74d'],
    bg: '#1a1a25',
    grid: '#22222e',
    drawBlock(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(px + 1, py + 1, size - 2, 4);
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff700', '#d400ff', '#39ff14', '#ff073a', '#4d6bff', '#ff9500'],
    bg: '#000000',
    grid: '#14141f',
    drawBlock(context, px, py, size, color) {
      context.shadowColor = color;
      context.shadowBlur = size * 0.45;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.fillStyle = color;
      context.globalAlpha *= 0.35;
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      // no filtrar el glow a los siguientes dibujos
      context.shadowBlur = 0;
      context.shadowColor = 'transparent';
    },
  },
  pastel: {
    colors: [null, '#a8e6ef', '#fff1b8', '#d9b8f0', '#b8e6c1', '#f5b8b8', '#b8c4f0', '#ffd6a8'],
    bg: '#fdf6f0',
    grid: '#eadfd6',
    drawBlock(context, px, py, size, color) {
      roundedRectPath(context, px + 1.5, py + 1.5, size - 3, size - 3, size * 0.28);
      context.fillStyle = color;
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.45)';
      roundedRectPath(context, px + size * 0.2, py + size * 0.17, size * 0.35, size * 0.12, size * 0.06);
      context.fill();
    },
  },
  pixel: {
    colors: [null, '#3ec6e0', '#f2c230', '#a64ac9', '#4caf50', '#d9453d', '#4a5fd1', '#f08a24'],
    bg: '#1b1b1b',
    grid: '#2a2a2a',
    drawBlock(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px, py, size, size);
      // textura: cuadrícula de "píxeles" claros y oscuros
      const n = 6;
      const cell = size / n;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (r === 0 || c === 0) context.fillStyle = 'rgba(255,255,255,0.35)';
          else if (r === n - 1 || c === n - 1) context.fillStyle = 'rgba(0,0,0,0.4)';
          else if ((r + c) % 2 === 0) context.fillStyle = 'rgba(0,0,0,0.12)';
          else continue;
          context.fillRect(px + c * cell, py + r * cell, cell, cell);
        }
      }
    },
  },
};

function isSkin(name) {
  return Object.prototype.hasOwnProperty.call(SKINS, name);
}

function loadSkin() {
  try {
    const saved = localStorage.getItem(SKIN_KEY);
    if (isSkin(saved)) return saved;
  } catch (e) { /* localStorage no disponible */ }
  return DEFAULT_SKIN;
}

let currentSkin = loadSkin(); // preferencia persistente: no se resetea en init()

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const resumeBtn = document.getElementById('resume-btn');
const pauseExtra = document.getElementById('pause-extra');
const controlsBtn = document.getElementById('controls-btn');
const controlsList = document.getElementById('controls-list');
const startLevelSel = document.getElementById('start-level');
const skinSelect = document.getElementById('skin-select');

// Nivel inicial elegido en el menú de pausa (se conserva entre partidas)
let startLevel = parseInt(startLevelSel.value, 10) || 1;
// Teclas pulsadas y teclas ignoradas hasta su keyup (al reanudar)
const keysDown = new Set();
const blockedKeys = new Set();
const overlayExtra = document.getElementById('overlay-extra');
const overlayRecords = document.getElementById('overlay-records');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const saveNameBtn = document.getElementById('save-name-btn');
const startScreen = document.getElementById('start-screen');
const startRecords = document.getElementById('start-records');
const playBtn = document.getElementById('play-btn');
const resetBtn = document.getElementById('reset-btn');
const resetConfirm = document.getElementById('reset-confirm');
const resetYesBtn = document.getElementById('reset-yes-btn');
const resetNoBtn = document.getElementById('reset-no-btn');

// ---- Records (localStorage) ----
const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;
const MAX_NAME = 12;

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, combo, bestRunCombo;

function emptyRecords() {
  return { top: [], bestCombo: 0, maxLines: 0 };
}

function loadRecords() {
  const rec = emptyRecords();
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (!data || typeof data !== 'object') return rec;
    if (Array.isArray(data.top)) {
      rec.top = data.top
        .filter(e => e && Number.isFinite(e.score))
        .map(e => ({
          name: String(e.name ?? '').slice(0, MAX_NAME),
          score: e.score,
          lines: Number.isFinite(e.lines) ? e.lines : 0,
          level: Number.isFinite(e.level) ? e.level : 1,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RECORDS);
    }
    if (Number.isFinite(data.bestCombo)) rec.bestCombo = data.bestCombo;
    if (Number.isFinite(data.maxLines)) rec.maxLines = data.maxLines;
  } catch (e) { /* JSON corrupto o localStorage no disponible */ }
  return rec;
}

function saveRecords(rec) {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
  } catch (e) { /* localStorage no disponible: los records no se guardan */ }
}

function qualifies(sc) {
  const top = loadRecords().top;
  return sc > 0 && (top.length < MAX_RECORDS || sc > top[top.length - 1].score);
}

// Pinta la tabla de records en un contenedor; highlight = índice de fila a resaltar (-1 ninguna)
function renderRecords(container, highlight) {
  const rec = loadRecords();
  container.replaceChildren();
  const h = document.createElement('p');
  h.className = 'records-title';
  h.textContent = 'TOP 5';
  container.appendChild(h);

  const table = document.createElement('table');
  table.className = 'records-table';
  for (let i = 0; i < MAX_RECORDS; i++) {
    const e = rec.top[i];
    const tr = document.createElement('tr');
    if (i === highlight) tr.className = 'highlight';
    const cells = e
      ? [i + 1, e.name || 'Anónimo', e.score.toLocaleString(), `${e.lines} L`, `Nv ${e.level}`]
      : [i + 1, '---', '', '', ''];
    cells.forEach(v => {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    });
    table.appendChild(tr);
  }
  container.appendChild(table);

  const stats = document.createElement('p');
  stats.className = 'records-stats';
  stats.textContent = `Mejor combo: ${rec.bestCombo} · Máx. líneas: ${rec.maxLines}`;
  container.appendChild(stats);
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

// Intervalo de caída (ms) para un nivel dado
function speedForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10); // nunca baja del nivel inicial
    dropInterval = speedForLevel(level);
    updateHUD();
  }
  return cleared;
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  // Combo: locks consecutivos que limpian líneas; un lock sin líneas lo resetea
  if (clearLines()) {
    combo++;
    if (combo > bestRunCombo) bestRunCombo = combo;
  } else {
    combo = 0;
  }
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const skin = SKINS[currentSkin];
  context.save();
  context.globalAlpha = alpha ?? 1;
  skin.drawBlock(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.restore(); // limpia alpha, sombras y estilos de la skin
}

function applySkin(name) {
  currentSkin = isSkin(name) ? name : DEFAULT_SKIN;
  document.body.dataset.skin = currentSkin;
  skinSelect.value = currentSkin;
  // el loop está cancelado en pausa/game over: redibujar explícitamente
  if (current && next) {
    draw();
    drawNext();
  }
}

function drawGrid() {
  ctx.strokeStyle = SKINS[currentSkin].grid;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  resumeBtn.classList.add('hidden');
  pauseExtra.classList.add('hidden');

  // Mejor combo y líneas máximas se guardan siempre
  const rec = loadRecords();
  rec.bestCombo = Math.max(rec.bestCombo, bestRunCombo);
  rec.maxLines = Math.max(rec.maxLines, lines);
  saveRecords(rec);

  overlayExtra.classList.remove('hidden');
  renderRecords(overlayRecords, -1);
  if (qualifies(score)) {
    nameInput.value = '';
    nameForm.classList.remove('hidden');
    overlay.classList.remove('hidden');
    nameInput.focus();
  } else {
    nameForm.classList.add('hidden');
    overlay.classList.remove('hidden');
  }
}

function submitName() {
  if (nameForm.classList.contains('hidden')) return;
  const rec = loadRecords();
  const entry = {
    name: nameInput.value.trim().slice(0, MAX_NAME) || 'Anónimo',
    score, lines, level,
  };
  // Inserta tras las puntuaciones iguales o mayores (la más antigua gana el empate)
  let idx = rec.top.findIndex(e => e.score < entry.score);
  if (idx === -1) idx = rec.top.length;
  rec.top.splice(idx, 0, entry);
  rec.top = rec.top.slice(0, MAX_RECORDS);
  saveRecords(rec);
  nameForm.classList.add('hidden');
  renderRecords(overlayRecords, idx < MAX_RECORDS ? idx : -1);
}

function showStartScreen() {
  renderRecords(startRecords, -1);
  resetConfirm.classList.add('hidden');
  resetBtn.classList.remove('hidden');
  startScreen.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    if (document.activeElement) document.activeElement.blur();
    // Ignorar las teclas que ya estaban pulsadas hasta que se suelten
    keysDown.forEach(k => blockedKeys.add(k));
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    resumeBtn.classList.remove('hidden');
    pauseExtra.classList.remove('hidden');
    controlsList.classList.add('hidden');
    controlsBtn.setAttribute('aria-expanded', 'false');
    overlayExtra.classList.add('hidden');
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (!gameOver) animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  paused = false;
  gameOver = false;
  dropInterval = speedForLevel(startLevel); // 1000 ms en el nivel 1
  dropAccum = 0;
  combo = 0;
  bestRunCombo = 0;
  lastTime = performance.now();
  keysDown.forEach(k => blockedKeys.add(k)); // ignorar teclas ya pulsadas al reiniciar
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  startScreen.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  keysDown.add(e.code);
  // El campo de nombre no debe disparar controles del juego
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (!startScreen.classList.contains('hidden')) {
    // Enter sobre un botón enfocado activa ese botón, no inicia la partida
    if (e.code === 'Enter' && tag !== 'BUTTON') { e.preventDefault(); init(); }
    return;
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    // Esc dentro del desplegable de nivel solo lo cierra, no reanuda
    if (e.code === 'Escape' && document.activeElement === startLevelSel) return;
    if (!e.repeat) togglePause();
    return;
  }
  if (paused || gameOver) return;
  if (blockedKeys.has(e.code)) return; // seguía pulsada al reanudar
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

document.addEventListener('keyup', e => {
  keysDown.delete(e.code);
  blockedKeys.delete(e.code);
});

// Al perder el foco no llegan los keyup: limpiar para no dejar teclas "pegadas"
window.addEventListener('blur', () => {
  keysDown.clear();
  blockedKeys.clear();
});

restartBtn.addEventListener('click', () => {
  if (document.activeElement) document.activeElement.blur();
  init();
});
resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => {
  const open = controlsList.classList.toggle('hidden') === false;
  controlsBtn.setAttribute('aria-expanded', String(open));
});
startLevelSel.addEventListener('change', () => {
  startLevel = parseInt(startLevelSel.value, 10) || 1;
});

playBtn.addEventListener('click', init);
saveNameBtn.addEventListener('click', submitName);
nameInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); submitName(); }
});
resetBtn.addEventListener('click', () => {
  resetBtn.classList.add('hidden');
  resetConfirm.classList.remove('hidden');
});
resetNoBtn.addEventListener('click', () => {
  resetConfirm.classList.add('hidden');
  resetBtn.classList.remove('hidden');
});
resetYesBtn.addEventListener('click', () => {
  saveRecords(emptyRecords());
  showStartScreen();
});

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  try { localStorage.setItem(SKIN_KEY, currentSkin); } catch (e) { /* ignorar */ }
  skinSelect.blur(); // devolver el foco para que las flechas no cambien la skin
});

applySkin(currentSkin); // aplica la skin guardada (sin partida activa no redibuja)

// El juego no arranca solo: se muestra la pantalla de inicio con los records
showStartScreen();
