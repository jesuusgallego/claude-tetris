'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Cada tema define su paleta (índice 1-7 = tipo de pieza, orden I O T S Z J L),
// colores de fondo/rejilla y la función que dibuja un bloque.
const THEMES = {
  retro: {
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#7986cb', '#ffb74d'],
    bg: '#1a1a25',
    grid: '#22222e',
    drawBlock(context, x, y, color, size) {
      context.fillStyle = color;
      context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
      // brillo superior
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#39ff14', '#ff073a', '#4d6bff', '#ff9100'],
    bg: '#000000',
    grid: '#12121a',
    drawBlock(context, x, y, color, size) {
      const px = x * size + 3, py = y * size + 3, s = size - 6;
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.fillStyle = color + '55'; // relleno translúcido
      context.fillRect(px, py, s, s);
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px, py, s, s);
    },
  },
  pastel: {
    colors: [null, '#a8e6ef', '#fff3b0', '#e0bbf0', '#b9f0c4', '#ffb3ba', '#b5c0f5', '#ffd3a5'],
    bg: '#f6f1ee',
    grid: '#e6dfdb',
    drawBlock(context, x, y, color, size) {
      roundRectPath(context, x * size + 2, y * size + 2, size - 4, size - 4, size * 0.28);
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.7)';
      context.lineWidth = 1.5;
      context.stroke();
    },
  },
  pixel: {
    colors: [null, '#29c5d6', '#f2c200', '#9c3fc0', '#3fae4a', '#d63a3a', '#4a5bd1', '#f08a1c'],
    bg: '#14101f',
    grid: '#1d1830',
    drawBlock(context, x, y, color, size) {
      const px = x * size, py = y * size;
      const p = Math.max(2, Math.floor(size / 6)); // tamaño del "píxel" de textura
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      // textura de damero con píxeles algo más oscuros
      context.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 1; i < 5; i++)
        for (let j = 1; j < 5; j++)
          if ((i + j) % 2 === 0) context.fillRect(px + i * p, py + j * p, p, p);
      // bisel claro (arriba/izquierda) y oscuro (abajo/derecha)
      context.fillStyle = 'rgba(255,255,255,0.45)';
      context.fillRect(px + 1, py + 1, size - 2, p - 1);
      context.fillRect(px + 1, py + 1, p - 1, size - 2);
      context.fillStyle = 'rgba(0,0,0,0.45)';
      context.fillRect(px + 1, py + size - p, size - 2, p - 1);
      context.fillRect(px + size - p, py + 1, p - 1, size - 2);
    },
  },
};

const THEME_KEY = 'tetris-tema';
let theme = THEMES.retro;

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
const pauseMenu = document.getElementById('pause-menu');
const controlsView = document.getElementById('controls-view');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const backBtn = document.getElementById('back-btn');
const startLevelSelect = document.getElementById('start-level');
const recordsBox = document.getElementById('records-box');
const recordsList = document.getElementById('records-list');
const bestComboEl = document.getElementById('best-combo');
const maxLinesEl = document.getElementById('max-lines');
const resetRecordsBtn = document.getElementById('reset-records-btn');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const themeSelect = document.getElementById('theme-select');

const RECORDS_KEY = 'tetris-records';
const TOP_SIZE = 5;

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, inputLockUntil = 0;
let combo, sessionBestCombo, inStart, pendingEntry, highlightIdx;
// Nivel inicial elegido en el menú de pausa; persiste entre partidas (init no lo reinicia)
let startLevel = 1;

function intervalForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

// ---- Records (localStorage) ----
function loadRecords() {
  const empty = { top: [], bestCombo: 0, maxLines: 0 };
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (!data || !Array.isArray(data.top)) return empty;
    return {
      top: data.top
        .filter(e => e && Number.isFinite(e.score))
        .slice(0, TOP_SIZE),
      bestCombo: Number(data.bestCombo) || 0,
      maxLines: Number(data.maxLines) || 0,
    };
  } catch {
    return empty;
  }
}

function saveRecords(records) {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // localStorage no disponible: los records no se persisten
  }
}

function qualifiesForTop(records, pts) {
  if (pts <= 0) return false;
  return records.top.length < TOP_SIZE || pts > records.top[records.top.length - 1].score;
}

function renderRecords() {
  const records = loadRecords();
  recordsList.replaceChildren();
  for (let i = 0; i < TOP_SIZE; i++) {
    const entry = records.top[i];
    const li = document.createElement('li');
    const name = document.createElement('span');
    const pts = document.createElement('span');
    name.className = 'rec-name';
    pts.className = 'rec-score';
    name.textContent = entry ? String(entry.name) : '---';
    pts.textContent = entry ? entry.score.toLocaleString() : '0';
    li.append(name, pts);
    if (!entry) li.classList.add('empty');
    if (i === highlightIdx) li.classList.add('highlight');
    recordsList.appendChild(li);
  }
  bestComboEl.textContent = records.bestCombo;
  maxLinesEl.textContent = records.maxLines;
}

function commitPendingEntry() {
  if (!pendingEntry) return;
  const records = loadRecords();
  const name = nameInput.value.trim().slice(0, 10).toUpperCase() || 'ANÓNIMO';
  let idx = records.top.findIndex(e => pendingEntry.score > e.score);
  if (idx === -1) idx = records.top.length;
  records.top.splice(idx, 0, { name, score: pendingEntry.score, lines: pendingEntry.lines });
  records.top = records.top.slice(0, TOP_SIZE);
  saveRecords(records);
  pendingEntry = null;
  highlightIdx = idx;
  nameForm.classList.add('hidden');
  renderRecords();
}

function showOverlay(title, text, { records = false, form = false, button = 'Reiniciar' } = {}) {
  overlayTitle.textContent = title;
  overlayScore.textContent = text;
  recordsBox.classList.toggle('hidden', !records);
  nameForm.classList.toggle('hidden', !form);
  restartBtn.textContent = button;
  restartBtn.classList.remove('hidden');
  pauseMenu.classList.add('hidden');
  controlsView.classList.add('hidden');
  if (records) renderRecords();
  overlay.classList.remove('hidden');
  if (form) nameInput.focus();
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
    combo++;
    sessionBestCombo = Math.max(sessionBestCombo, combo);
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = intervalForLevel(level);
    updateHUD();
  } else {
    combo = 0;
  }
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
  clearLines();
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

function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.save(); // aísla globalAlpha, sombras y estilos del tema
  context.globalAlpha = alpha ?? 1;
  theme.drawBlock(context, x, y, theme.colors[colorIndex], size);
  context.restore();
}

// Aplica un tema sin recargar: fondos, preferencia en localStorage y redibujado
function applyTheme(key) {
  if (!THEMES[key]) key = 'retro';
  theme = THEMES[key];
  canvas.style.background = theme.bg;
  nextCanvas.style.background = theme.bg;
  themeSelect.value = key;
  try { localStorage.setItem(THEME_KEY, key); } catch (e) { /* sin almacenamiento */ }
  // en pausa o game over el loop está detenido: redibujar a mano
  if (current) {
    draw();
    drawNext();
  }
}

function drawGrid() {
  ctx.strokeStyle = theme.grid;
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

  const records = loadRecords();
  const isTop = qualifiesForTop(records, score);
  records.bestCombo = Math.max(records.bestCombo, sessionBestCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords(records);

  highlightIdx = -1;
  pendingEntry = isTop ? { score, lines } : null;
  nameInput.value = '';
  showOverlay(
    isTop ? '¡NUEVO RÉCORD!' : 'GAME OVER',
    `Puntuación: ${score.toLocaleString()}`,
    { records: true, form: isTop }
  );
}

function togglePause() {
  if (gameOver || inStart) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    if (document.activeElement) document.activeElement.blur();
    // Evita movimientos accidentales (teclas aún pulsadas) al volver al juego
    inputLockUntil = performance.now() + 250;
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    showOverlay('PAUSA', '');
    restartBtn.classList.add('hidden');
    pauseMenu.classList.remove('hidden');
    resumeBtn.focus();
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
  inStart = false;
  combo = 0;
  sessionBestCombo = 0;
  pendingEntry = null;
  highlightIdx = -1;
  dropInterval = intervalForLevel(startLevel);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  controlsView.classList.add('hidden');
  inputLockUntil = performance.now() + 250;
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP' || e.code === 'Escape') {
    // En la pantalla de inicio no hay partida que pausar
    if (inStart) return;
    // En la vista de controles, Escape vuelve al menú en lugar de reanudar
    if (paused && !controlsView.classList.contains('hidden')) {
      showControls(false);
    } else {
      togglePause();
    }
    return;
  }
  // Con el menú abierto el juego queda bloqueado
  if (paused || gameOver || inStart) return;
  if (performance.now() < inputLockUntil) { e.preventDefault(); return; }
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

function showControls(show) {
  controlsView.classList.toggle('hidden', !show);
  pauseMenu.classList.toggle('hidden', show);
  (show ? backBtn : controlsBtn).focus();
}

restartBtn.addEventListener('click', () => {
  commitPendingEntry();
  init();
});
pauseRestartBtn.addEventListener('click', init);
resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => showControls(true));
backBtn.addEventListener('click', () => showControls(false));
startLevelSelect.addEventListener('change', () => {
  startLevel = parseInt(startLevelSelect.value, 10);
});

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  commitPendingEntry();
});

resetRecordsBtn.addEventListener('click', () => {
  if (!confirm('¿Borrar todos los records?')) return;
  try {
    localStorage.removeItem(RECORDS_KEY);
  } catch {
    // sin localStorage no hay nada que borrar
  }
  highlightIdx = -1;
  renderRecords();
});

themeSelect.addEventListener('change', () => {
  applyTheme(themeSelect.value);
  themeSelect.blur(); // evita que el select capture flechas y espacio
});

init();

let temaGuardado = 'retro';
try { temaGuardado = localStorage.getItem(THEME_KEY) || 'retro'; } catch (e) { /* ignorar */ }
applyTheme(temaGuardado);

// Pantalla de inicio: la partida ya está preparada por init(), pero no arranca hasta pulsar "Jugar"
cancelAnimationFrame(animId);
inStart = true;
draw();
showOverlay('CLAUDE TETRIS', '', { records: true, button: 'Jugar' });
