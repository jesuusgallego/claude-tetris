'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#7986cb', // J - indigo
  '#ffb74d', // L - orange
];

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
const gameoverMenu = document.getElementById('gameover-menu');
const pauseMenu = document.getElementById('pause-menu');
const controlsMenu = document.getElementById('controls-menu');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const backBtn = document.getElementById('back-btn');
const startLevelSelect = document.getElementById('start-level');
const skinSelect = document.getElementById('skin-select');

const MAX_START_LEVEL = 10;
const RESUME_GUARD_MS = 200;
let startLevel = 1;
let inputBlockedUntil = 0;
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const recordMsg = document.getElementById('record-msg');
const recordsSection = document.getElementById('records');
const recordsList = document.getElementById('records-list');
const bestComboEl = document.getElementById('best-combo');
const maxLinesEl = document.getElementById('max-lines');
const resetBtn = document.getElementById('reset-btn');

// ---- Records (localStorage) ----
const STORAGE_KEY = 'claude-tetris-records';
const MAX_RECORDS = 5;

function loadRecords() {
  const empty = { scores: [], bestCombo: 0, maxLines: 0 };
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!data || !Array.isArray(data.scores)) return empty;
    return {
      scores: data.scores
        .filter(e => e && Number.isFinite(e.score))
        .map(e => ({ ...e, name: String(e.name ?? 'Anónimo') }))
        .slice(0, MAX_RECORDS),
      bestCombo: Number(data.bestCombo) || 0,
      maxLines: Number(data.maxLines) || 0,
    };
  } catch {
    return empty;
  }
}

function saveRecords() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch { /* almacenamiento no disponible: se ignora */ }
}

// Posición (0-based) que ocuparía una puntuación, o -1 si no entra en el top.
function rankFor(value) {
  if (value <= 0) return -1;
  let i = records.scores.findIndex(e => value > e.score);
  if (i === -1) i = records.scores.length;
  return i < MAX_RECORDS ? i : -1;
}

function renderRecords(highlight = -1, preview = null) {
  const list = records.scores.slice();
  if (preview) list.splice(highlight, 0, preview);
  recordsList.replaceChildren();
  for (let i = 0; i < MAX_RECORDS; i++) {
    const li = document.createElement('li');
    const e = list[i];
    if (e) {
      const pos = document.createElement('span');
      pos.textContent = i + 1;
      const name = document.createElement('span');
      name.className = 'rec-name';
      name.textContent = e.name;
      const sc = document.createElement('span');
      sc.textContent = e.score.toLocaleString();
      li.append(pos, name, sc);
      if (i === highlight) li.classList.add('highlight');
    } else {
      li.className = 'empty';
      li.textContent = `${i + 1}. ---`;
    }
    recordsList.appendChild(li);
  }
  bestComboEl.textContent = records.bestCombo;
  maxLinesEl.textContent = records.maxLines;
}

let records = loadRecords();
let pendingRank = -1, started = false, combo = 0, bestComboRun = 0;
let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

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
    bestComboRun = Math.max(bestComboRun, combo);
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

// ---- Skins ----
function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function drawRetro(context, px, py, s, color) {
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, s - 2, s - 2);
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(px + 1, py + 1, s - 2, 4);
}

function drawNeon(context, px, py, s, color) {
  context.save();
  context.shadowColor = color;
  context.shadowBlur = 14;
  context.fillStyle = color + '33';
  context.fillRect(px + 3, py + 3, s - 6, s - 6);
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.strokeRect(px + 3, py + 3, s - 6, s - 6);
  context.restore();
}

function drawPastel(context, px, py, s, color) {
  roundRectPath(context, px + 2, py + 2, s - 4, s - 4, s * 0.3);
  context.fillStyle = color;
  context.fill();
  roundRectPath(context, px + 5, py + 5, s - 10, (s - 10) / 2.5, s * 0.15);
  context.fillStyle = 'rgba(255,255,255,0.35)';
  context.fill();
}

function drawPixel(context, px, py, s, color) {
  const u = s / 6; // rejilla 6x6 de "píxeles"
  context.fillStyle = color;
  context.fillRect(px, py, s, s);
  // luz arriba/izquierda, sombra abajo/derecha
  context.fillStyle = 'rgba(255,255,255,0.35)';
  context.fillRect(px, py, s, u);
  context.fillRect(px, py, u, s);
  context.fillStyle = 'rgba(0,0,0,0.35)';
  context.fillRect(px, py + s - u, s, u);
  context.fillRect(px + s - u, py, u, s);
  // patrón de textura tipo tablero
  context.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 1; i < 5; i++)
    for (let j = 1; j < 5; j++)
      if ((i + j) % 2 === 0) context.fillRect(px + i * u, py + j * u, u, u);
  context.fillStyle = 'rgba(255,255,255,0.5)';
  context.fillRect(px + u, py + u, u, u);
}

const SKINS = {
  retro: {
    name: 'Retro',
    colors: COLORS,
    boardBg: '#1a1a25',
    grid: '#22222e',
    draw: drawRetro,
  },
  neon: {
    name: 'Neon',
    colors: [null, '#00f0ff', '#ffee00', '#d400ff', '#39ff14', '#ff1744', '#2979ff', '#ff9100'],
    boardBg: '#000000',
    grid: '#12121a',
    draw: drawNeon,
  },
  pastel: {
    name: 'Pastel',
    colors: [null, '#a8e6e2', '#fff1b8', '#d9b8f0', '#b8e8c0', '#f8b8c0', '#b8c6f0', '#fcd3a8'],
    boardBg: '#fdf6f0',
    grid: '#efe4da',
    draw: drawPastel,
  },
  pixel: {
    name: 'Pixel art',
    colors: [null, '#29b6d6', '#f2c230', '#9c4dcc', '#4caf50', '#d84343', '#4a5fc1', '#f08a24'],
    boardBg: '#101018',
    grid: '#1c1c28',
    draw: drawPixel,
  },
};

const SKIN_KEY = 'tetris-skin';
let skin = SKINS.retro;

function applySkin(id) {
  if (!SKINS[id]) id = 'retro';
  skin = SKINS[id];
  canvas.style.background = skin.boardBg;
  nextCanvas.style.background = skin.boardBg;
  skinSelect.value = id;
  try { localStorage.setItem(SKIN_KEY, id); } catch (e) { /* almacenamiento no disponible */ }
  if (current) { draw(); drawNext(); }
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.globalAlpha = alpha ?? 1;
  skin.draw(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = skin.grid;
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

function intervalForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function showMenu(menu) {
  for (const m of [gameoverMenu, pauseMenu, controlsMenu]) m.classList.toggle('hidden', m !== menu);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;

  records.bestCombo = Math.max(records.bestCombo, bestComboRun);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords();

  pendingRank = rankFor(score);
  if (pendingRank >= 0) {
    recordMsg.textContent = `¡Nuevo récord! Puesto #${pendingRank + 1}`;
    nameForm.classList.remove('hidden');
    renderRecords(pendingRank, { name: '...', score });
    nameInput.value = '';
  } else {
    nameForm.classList.add('hidden');
    renderRecords();
  }
  recordsSection.classList.remove('hidden');
  restartBtn.textContent = 'Reiniciar';
  showMenu(gameoverMenu);
  overlay.classList.remove('hidden');
  if (pendingRank >= 0) nameInput.focus();
}

function commitRecord() {
  if (pendingRank < 0) return;
  const name = nameInput.value.trim().slice(0, 12) || 'Anónimo';
  records.scores.splice(pendingRank, 0, { name, score, lines });
  records.scores = records.scores.slice(0, MAX_RECORDS);
  saveRecords();
  renderRecords(pendingRank);
  pendingRank = -1;
  nameForm.classList.add('hidden');
}

function showStartScreen() {
  overlayTitle.textContent = 'TETRIS';
  overlayTitle.classList.add('start');
  overlayScore.textContent = '';
  nameForm.classList.add('hidden');
  recordsSection.classList.remove('hidden');
  renderRecords();
  restartBtn.textContent = 'Jugar';
  showMenu(gameoverMenu);
  overlay.classList.remove('hidden');
  restartBtn.focus();
}

function togglePause() {
  if (gameOver || !started) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    if (document.activeElement) document.activeElement.blur();
    inputBlockedUntil = performance.now() + RESUME_GUARD_MS;
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    startLevelSelect.value = startLevel;
    showMenu(pauseMenu);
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
  commitRecord();
  started = true;
  combo = 0;
  bestComboRun = 0;
  overlayTitle.classList.remove('start');
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  paused = false;
  gameOver = false;
  dropInterval = intervalForLevel(level);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  if (document.activeElement) document.activeElement.blur();
  inputBlockedUntil = performance.now() + RESUME_GUARD_MS;
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target === nameInput) return;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (e.repeat) return;
    if (paused && e.code === 'Escape' && !controlsMenu.classList.contains('hidden')) {
      showMenu(pauseMenu);
      return;
    }
    togglePause();
    return;
  }
  if (!started || paused || gameOver) return;
  if (performance.now() < inputBlockedUntil) {
    if (e.code === 'Space') e.preventDefault();
    return;
  }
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

for (let l = 1; l <= MAX_START_LEVEL; l++) {
  startLevelSelect.add(new Option(l, l));
}
startLevelSelect.addEventListener('change', () => {
  startLevel = parseInt(startLevelSelect.value, 10) || 1;
  startLevelSelect.blur();
});

restartBtn.addEventListener('click', init);
pauseRestartBtn.addEventListener('click', init);
resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => showMenu(controlsMenu));
backBtn.addEventListener('click', () => showMenu(pauseMenu));

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  commitRecord();
  restartBtn.focus();
});

resetBtn.addEventListener('click', () => {
  if (!confirm('¿Borrar todos los records?')) return;
  records = { scores: [], bestCombo: 0, maxLines: 0 };
  saveRecords();
  pendingRank = gameOver ? rankFor(score) : -1;
  if (pendingRank >= 0) {
    recordMsg.textContent = `¡Nuevo récord! Puesto #${pendingRank + 1}`;
    renderRecords(pendingRank, { name: '...', score });
  } else {
    nameForm.classList.add('hidden');
    renderRecords();
  }
});

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  skinSelect.blur(); // evita que las flechas cambien el selector durante el juego
});

let savedSkin = 'retro';
try { savedSkin = localStorage.getItem(SKIN_KEY) || 'retro'; } catch (e) { /* ignorar */ }
applySkin(savedSkin);

// Estado inicial: pantalla de inicio con la tabla de records
board = createBoard();
paused = false;
gameOver = false;
next = randomPiece();
current = randomPiece();
draw();
drawNext();
showStartScreen();
