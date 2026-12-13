/**
 * ============================================================================
 * CARRERA HACIA 2027 — LÓGICA DE PANTALLA ANFITRIÓN (TV)
 * ============================================================================
 * Actúa como máquina de estados autoritativa bajo `/rooms/{roomCode}`.
 * Gestiona: Lobby + QR dinámico, Tablero zigzag 40 casillas (5×8), Eventos,
 * 7 Minijuegos simultáneos (3 victorias = Regalo), Robos con candado (2 robos = 🔒),
 * Meta 2027 y Controles de Emergencia del Anfitrión.
 */

import {
  BOARD_TILES,
  TILE_TYPES,
  GIFT_CATALOG,
  EVENTS,
  VOTING_PROMPTS,
  TRIVIA_QUESTIONS,
  MINIGAME_META,
  MINIGAME_WINS_FOR_GIFT,
  DEFAULT_GIFT_COUNT,
  MAX_GIFTS,
  MAX_STEALS_BEFORE_LOCK
} from './game-data.js';
import {
  createRoomClient,
  isFirebaseConfigured,
  isDemoMode
} from './firebase-config.js';
import { soundEngine } from './audio.js';

const TV_ROOM_STORAGE_KEY = 'carrera2027_tv_room';
const ALLOWED_ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BOARD_COLS = 8;
const LAST_TILE = BOARD_TILES.length - 1;
const WINS_FOR_GIFT = Number(MINIGAME_WINS_FOR_GIFT) || 3;

/* ============================================================================
 * UTILIDADES
 * ============================================================================ */

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ALLOWED_ROOM_CHARS[Math.floor(Math.random() * ALLOWED_ROOM_CHARS.length)];
  }
  return code;
}

function resolveRoomCode() {
  const params = new URLSearchParams(window.location.search);
  const urlRoom = (params.get('room') || '').trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(urlRoom)) {
    localStorage.setItem(TV_ROOM_STORAGE_KEY, urlRoom);
    return urlRoom;
  }
  const saved = (localStorage.getItem(TV_ROOM_STORAGE_KEY) || '').trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(saved)) {
    return saved;
  }
  const created = generateRoomCode();
  localStorage.setItem(TV_ROOM_STORAGE_KEY, created);
  return created;
}

function getJoinUrl(code) {
  const url = new URL('./index.html', window.location.href);
  url.search = '';
  url.searchParams.set('room', code);
  if (isDemoMode()) {
    url.searchParams.set('demo', '1');
  }
  return url.toString();
}

function normalizeTurnOrder(rawOrder, playersMap) {
  const arr = Array.isArray(rawOrder)
    ? rawOrder.filter(Boolean)
    : rawOrder && typeof rawOrder === 'object'
      ? Object.keys(rawOrder)
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => rawOrder[k])
          .filter(Boolean)
      : [];
  const valid = [];
  const seen = new Set();
  for (const id of arr) {
    if (playersMap[id] && !seen.has(id)) {
      valid.push(id);
      seen.add(id);
    }
  }
  const extra = Object.values(playersMap)
    .filter((p) => p && p.id && !seen.has(p.id))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  for (const p of extra) {
    valid.push(p.id);
    seen.add(p.id);
  }
  return valid;
}

function buildInitialGifts(count) {
  const gifts = {};
  for (let i = 1; i <= count; i++) {
    const template = GIFT_CATALOG[i - 1] || { id: i, label: `Caja #${i}`, icon: '🎁' };
    gifts[String(i)] = {
      id: i,
      label: template.label,
      icon: template.icon,
      ownerId: null,
      stealCount: 0,
      locked: false
    };
  }
  return gifts;
}

function createInitialRoomState(code, giftCount = DEFAULT_GIFT_COUNT, existingPlayers = {}) {
  const cleanPlayers = {};
  const turnOrder = [];
  const sorted = Object.values(existingPlayers || {}).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  for (const p of sorted) {
    if (!p || !p.id) continue;
    cleanPlayers[p.id] = {
      id: p.id,
      name: p.name,
      emoji: p.emoji,
      pos: 0,
      minigameWins: 0,
      joinedAt: p.joinedAt || Date.now(),
      connected: p.connected !== false
    };
    turnOrder.push(p.id);
  }
  return {
    meta: {
      roomCode: code,
      createdAt: Date.now(),
      status: 'LOBBY',
      giftCount,
      round: 1,
      lastUpdated: Date.now()
    },
    players: cleanPlayers,
    turnOrder,
    turnIndex: 0,
    gifts: buildInitialGifts(giftCount),
    dice: null,
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    usedEventIds: {},
    usedTriviaIds: {},
    lastMinigameId: null,
    winnerId: null,
    inputs: null
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getGridCoords(tileIndex) {
  const row = Math.floor(tileIndex / BOARD_COLS);
  const colInRow = tileIndex % BOARD_COLS;
  const col = row % 2 === 0 ? colInRow : (BOARD_COLS - 1) - colInRow;
  return { row, col };
}

/* ============================================================================
 * CONFETI FESTIVO EN CANVAS
 * ============================================================================ */

class ConfettiController {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.running = false;
    this.continuous = false;
    this.rafId = null;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  burst(count = 110, continuous = false) {
    this.continuous = continuous;
    const colors = ['#f9df8b', '#fbbf24', '#38bdf8', '#fb3b64', '#10b981', '#ffffff'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 2.2 + Math.random() * 4.2,
        size: 5 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.16,
        color: colors[i % colors.length],
        alpha: 0.95
      });
    }
    if (!this.running) {
      this.running = true;
      this.loop();
    }
  }

  stop() {
    this.continuous = false;
    this.particles = [];
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  loop() {
    if (!this.running) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (this.continuous && this.particles.length < 95) {
      this.burst(15, true);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      if (p.y > this.canvas.height + 30) {
        if (this.continuous) {
          p.y = -15;
          p.x = Math.random() * this.canvas.width;
        } else {
          this.particles.splice(i, 1);
          continue;
        }
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha;
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      ctx.restore();
    }

    if (this.particles.length === 0 && !this.continuous) {
      this.running = false;
      return;
    }
    this.rafId = requestAnimationFrame(() => this.loop());
  }
}

/* ============================================================================
 * ESTADO LOCAL Y ELEMENTOS DOM DE TV
 * ============================================================================ */

let roomCode = resolveRoomCode();
const els = {
  demoBadge: document.getElementById('demo-badge'),
  headerRoomCode: document.getElementById('header-room-code'),
  headerChangeRoomBtn: document.getElementById('header-change-room-btn'),
  lobbyRoomCode: document.getElementById('lobby-room-code'),
  lobbyChangeRoomBtn: document.getElementById('lobby-change-room-btn'),
  lobbyCopyLinkBtn: document.getElementById('lobby-copy-link-btn'),
  cornerQrCode: document.getElementById('corner-qr-code'),
  lobbyJoinUrl: document.getElementById('lobby-join-url'),
  lobbyQrBox: document.getElementById('lobby-qr-box'),
  cornerQrBox: document.getElementById('corner-qr-box'),
  cornerQrWidget: document.getElementById('corner-qr-widget'),
  audioToggleBtn: document.getElementById('audio-toggle-btn'),
  firebaseWarning: document.getElementById('firebase-warning'),
  statusText: document.getElementById('tv-status-text'),

  lobbyView: document.getElementById('lobby-view'),
  gameView: document.getElementById('game-view'),
  giftMinusBtn: document.getElementById('gift-minus-btn'),
  giftPlusBtn: document.getElementById('gift-plus-btn'),
  giftCountValue: document.getElementById('gift-count-value'),
  giftCountLabel: document.getElementById('gift-count-label'),
  lobbyPlayersCount: document.getElementById('lobby-players-count'),
  lobbyPlayersGrid: document.getElementById('lobby-players-grid'),
  lobbyStartBtn: document.getElementById('lobby-start-btn'),

  activeTurnText: document.getElementById('active-turn-text'),
  boardWrapper: document.getElementById('board-wrapper'),
  boardSvgLines: document.getElementById('board-svg-lines'),
  boardGrid: document.getElementById('board-grid'),
  tokensLayer: document.getElementById('tokens-layer'),
  giftsSummaryCount: document.getElementById('gifts-summary-count'),
  giftsList: document.getElementById('gifts-list'),
  turnStrip: document.getElementById('turn-strip'),

  hostToggleBtn: document.getElementById('host-toggle-btn'),
  hostDrawer: document.getElementById('host-drawer'),
  hostStartBtn: document.getElementById('host-start-btn'),
  hostSkipBtn: document.getElementById('host-skip-btn'),
  hostForceMgEndBtn: document.getElementById('host-force-mg-end-btn'),
  hostMgSelect: document.getElementById('host-mg-select'),
  hostLaunchMgBtn: document.getElementById('host-launch-mg-btn'),
  hostChangeRoomBtn: document.getElementById('host-change-room-btn'),
  hostResetBtn: document.getElementById('host-reset-btn'),

  tvToast: document.getElementById('tv-toast'),
  tvOverlay: document.getElementById('tv-overlay'),
  overlayCard: document.getElementById('overlay-card'),

  roomModal: document.getElementById('room-modal'),
  roomModalCloseBtn: document.getElementById('room-modal-close-btn'),
  roomModalForm: document.getElementById('room-modal-form'),
  roomCodeInput: document.getElementById('room-code-input'),
  roomModalError: document.getElementById('room-modal-error'),
  roomModalRandomBtn: document.getElementById('room-modal-random-btn')
};

const confetti = new ConfettiController(document.getElementById('confetti-canvas'));

let client = null;
let unsubscribeRoom = null;
let roomState = null;
let isAnimatingTurn = false;
let initializedRoom = false;
let toastTimer = null;
let minigameTimer = null;
let minigamePostResultTimer = null;
let bellFlashTimer = null;
let resetConfirmArmed = false;
let resetConfirmTimer = null;
let armedRemovePlayerId = null;
let armedRemoveTimer = null;
let resizeObserverAttached = false;
const processedNonces = new Set();
let knownPlayerIds = new Set();

/* ============================================================================
 * INICIALIZACIÓN DE AUDIO, QR Y TABLERO ESTÁTICO
 * ============================================================================ */

function updateAudioButton() {
  els.audioToggleBtn.textContent = soundEngine.isMuted() ? '🔇' : '🔊';
}

document.addEventListener('pointerdown', () => soundEngine.unlock(), { once: true });

els.audioToggleBtn.addEventListener('click', () => {
  soundEngine.toggleMute();
  updateAudioButton();
});
updateAudioButton();

function renderQrCodes() {
  const joinUrl = getJoinUrl(roomCode);
  els.headerRoomCode.textContent = roomCode;
  els.lobbyRoomCode.textContent = roomCode;
  els.cornerQrCode.textContent = roomCode;
  els.lobbyJoinUrl.textContent = joinUrl;

  if (typeof window.QRCode === 'undefined') {
    setTimeout(renderQrCodes, 150);
    return;
  }

  els.lobbyQrBox.innerHTML = '';
  new window.QRCode(els.lobbyQrBox, {
    text: joinUrl,
    width: 220,
    height: 220,
    colorDark: '#060c1d',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M
  });

  els.cornerQrBox.innerHTML = '';
  new window.QRCode(els.cornerQrBox, {
    text: joinUrl,
    width: 84,
    height: 84,
    colorDark: '#060c1d',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M
  });
}

function buildBoardDom() {
  els.boardGrid.innerHTML = '';
  BOARD_TILES.forEach((tile) => {
    const { row, col } = getGridCoords(tile.index);
    const typeMeta = TILE_TYPES[tile.type] || TILE_TYPES.NORMAL;
    const cell = document.createElement('div');
    cell.className = `board-tile ${typeMeta.colorClass}`;
    cell.dataset.tileIndex = String(tile.index);
    cell.style.gridRow = String(row + 1);
    cell.style.gridColumn = String(col + 1);
    cell.innerHTML = `
      <div class="tile-head">
        <span class="tile-num">${tile.index === 0 ? 'SALIDA' : tile.index === LAST_TILE ? '2027' : `#${tile.index}`}</span>
        <span class="tile-icon">${escapeHtml(tile.icon)}</span>
      </div>
      <div class="tile-label">${escapeHtml(tile.label)}</div>
      <div class="tile-type-bar"></div>
    `;
    els.boardGrid.appendChild(cell);
  });
}

function drawBoardConnections() {
  const wrapperRect = els.boardWrapper.getBoundingClientRect();
  if (!wrapperRect.width || !wrapperRect.height) return;

  const points = [];
  for (let i = 0; i < BOARD_TILES.length; i++) {
    const el = els.boardGrid.querySelector(`[data-tile-index="${i}"]`);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    points.push({
      x: r.left - wrapperRect.left + r.width / 2,
      y: r.top - wrapperRect.top + r.height / 2
    });
  }

  if (points.length < 2) return;
  const d = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  els.boardSvgLines.setAttribute('viewBox', `0 0 ${wrapperRect.width} ${wrapperRect.height}`);
  els.boardSvgLines.innerHTML = `
    <path d="${d}" fill="none" stroke="rgba(249, 223, 139, 0.22)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    <path d="${d}" fill="none" stroke="rgba(249, 223, 139, 0.52)" stroke-width="2" stroke-dasharray="6 7" stroke-linecap="round" stroke-linejoin="round" />
  `;
}

function showToast(text, tone = 'gold', durationMs = 2800) {
  if (toastTimer) clearTimeout(toastTimer);
  els.tvToast.textContent = text;
  els.tvToast.className = `tv-toast tone-${tone}`;
  toastTimer = setTimeout(() => {
    els.tvToast.classList.add('hidden');
  }, durationMs);
}

/* ============================================================================
 * RENDERIZADO DEL ESTADO EN TV
 * ============================================================================ */

function renderLobby(state) {
  const players = Object.values(state.players || {}).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  const giftCount = state.meta?.giftCount || DEFAULT_GIFT_COUNT;

  els.giftCountValue.textContent = String(giftCount);
  els.giftCountLabel.textContent = String(giftCount);
  els.lobbyPlayersCount.textContent = `${players.length} ${players.length === 1 ? 'jugador' : 'jugadores'}`;
  els.lobbyStartBtn.disabled = players.length === 0;

  if (players.length === 0) {
    els.lobbyPlayersGrid.innerHTML = `
      <div class="lobby-empty">
        <div style="font-size: 2rem;">📱 🎆</div>
        <strong>Esperando al primer invitado…</strong>
        <span>Al escanear el QR, su móvil entrará directo a la sala sin escribir el código.</span>
      </div>
    `;
    return;
  }

  els.lobbyPlayersGrid.innerHTML = players.map((p) => `
    <div class="lobby-player-chip">
      <span class="lobby-player-emoji">${escapeHtml(p.emoji)}</span>
      <span class="lobby-player-name">${escapeHtml(p.name)}</span>
      <button
        class="chip-remove-btn"
        type="button"
        data-remove-player="${escapeHtml(p.id)}"
        title="Eliminar a ${escapeHtml(p.name)}"
        aria-label="Eliminar a ${escapeHtml(p.name)}"
      >✕</button>
    </div>
  `).join('');
}

function renderTokens(state) {
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const turnIndex = state.turnIndex || 0;
  const activePlayerId = turnOrder[turnIndex] || null;
  const wrapperRect = els.boardWrapper.getBoundingClientRect();
  if (!wrapperRect.width || !wrapperRect.height) return;

  // Agrupar jugadores por casilla para evitar superposición
  const byTile = new Map();
  for (const pid of turnOrder) {
    const p = playersMap[pid];
    if (!p) continue;
    const pos = Math.max(0, Math.min(LAST_TILE, Number(p.pos || 0)));
    if (!byTile.has(pos)) byTile.set(pos, []);
    byTile.get(pos).push(p);
  }

  // Highlight de la casilla del jugador activo
  els.boardGrid.querySelectorAll('.board-tile').forEach((cell) => {
    cell.classList.remove('is-highlighted');
  });
  if (activePlayerId && playersMap[activePlayerId]) {
    const activePos = Math.max(0, Math.min(LAST_TILE, Number(playersMap[activePlayerId].pos || 0)));
    const activeCell = els.boardGrid.querySelector(`[data-tile-index="${activePos}"]`);
    if (activeCell) activeCell.classList.add('is-highlighted');
  }

  const existingNodes = new Map();
  els.tokensLayer.querySelectorAll('.player-token').forEach((n) => {
    existingNodes.set(n.dataset.playerId, n);
  });

  const activeIds = new Set();
  for (const [pos, group] of byTile.entries()) {
    const tileEl = els.boardGrid.querySelector(`[data-tile-index="${pos}"]`);
    if (!tileEl) continue;
    const r = tileEl.getBoundingClientRect();
    const cx = r.left - wrapperRect.left + r.width / 2;
    const cy = r.top - wrapperRect.top + r.height / 2;

    const offsets = group.length === 1
      ? [{ dx: 0, dy: 0 }]
      : group.map((_, idx) => {
          const angle = (idx / group.length) * Math.PI * 2 - Math.PI / 2;
          const radX = Math.min(20, r.width * 0.23);
          const radY = Math.min(15, r.height * 0.21);
          return { dx: Math.cos(angle) * radX, dy: Math.sin(angle) * radY };
        });

    group.forEach((p, idx) => {
      activeIds.add(p.id);
      let node = existingNodes.get(p.id);
      if (!node) {
        node = document.createElement('div');
        node.className = 'player-token';
        node.dataset.playerId = p.id;
        node.innerHTML = `<div class="token-avatar"></div><div class="token-name"></div>`;
        els.tokensLayer.appendChild(node);
      }
      node.querySelector('.token-avatar').textContent = p.emoji;
      node.querySelector('.token-name').textContent = p.name;
      node.classList.toggle('is-active', p.id === activePlayerId);
      node.style.left = `${(cx + offsets[idx].dx).toFixed(1)}px`;
      node.style.top = `${(cy + offsets[idx].dy).toFixed(1)}px`;
    });
  }

  // Eliminar fichas de jugadores que ya no existan
  for (const [pid, node] of existingNodes.entries()) {
    if (!activeIds.has(pid)) {
      node.remove();
    }
  }
}

function renderGiftsSidebar(state) {
  const playersMap = state.players || {};
  const giftsObj = state.gifts || {};
  const gifts = Object.values(giftsObj).sort((a, b) => Number(a.id) - Number(b.id));
  const ownedCount = gifts.filter((g) => Boolean(g.ownerId)).length;

  els.giftsSummaryCount.textContent = `${ownedCount} / ${gifts.length} abiertos`;

  els.giftsList.innerHTML = gifts.map((g) => {
    const owner = g.ownerId ? playersMap[g.ownerId] : null;
    const stealCount = Number(g.stealCount || 0);
    const locked = Boolean(g.locked || stealCount >= MAX_STEALS_BEFORE_LOCK);
    const rowClasses = ['gift-row'];
    if (owner) rowClasses.push('is-owned');
    if (locked) rowClasses.push('is-locked');

    const ownerText = owner
      ? `${escapeHtml(owner.emoji)} ${escapeHtml(owner.name)}`
      : 'En la mesa (libre)';

    return `
      <div class="${rowClasses.join(' ')}">
        <div class="gift-left">
          <span class="gift-icon">${escapeHtml(g.icon || '🎁')}</span>
          <div class="gift-meta">
            <div class="gift-name">${escapeHtml(g.label)}</div>
            <div class="gift-owner">${ownerText}</div>
          </div>
        </div>
        <div class="gift-right">
          ${stealCount > 0 ? `<span class="steal-pill ${stealCount === 1 ? 'warn' : ''}">${stealCount}/2 robos</span>` : ''}
          ${locked ? `<span class="lock-pill" title="Bloqueado permanentemente tras 2 robos">🔒</span>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const turnIndex = state.turnIndex || 0;
  els.turnStrip.innerHTML = turnOrder.map((pid, idx) => {
    const p = playersMap[pid];
    if (!p) return '';
    const wins = Number(p.minigameWins || 0);
    const isArmed = armedRemovePlayerId === pid;
    return `
      <div class="turn-chip ${idx === turnIndex ? 'is-current' : ''}">
        <span>${escapeHtml(p.emoji)}</span>
        <span>${escapeHtml(p.name)}</span>
        <span class="turn-stars ${wins >= WINS_FOR_GIFT - 1 ? 'is-hot' : ''}" title="Victorias en minijuegos (${wins}/${WINS_FOR_GIFT} para regalo)">⭐ ${wins}/${WINS_FOR_GIFT}</span>
        <button
          class="chip-remove-btn ${isArmed ? 'is-armed' : ''}"
          type="button"
          data-remove-player="${escapeHtml(p.id)}"
          title="${isArmed ? 'Confirmar eliminación' : `Retirar a ${escapeHtml(p.name)}`}"
          aria-label="Retirar a ${escapeHtml(p.name)}"
        >${isArmed ? '¿✕?' : '✕'}</button>
      </div>
    `;
  }).join('');
}

function renderOverlay(state) {
  const status = state.meta?.status || 'LOBBY';
  const playersMap = state.players || {};

  if (status === 'ROLLING' && state.dice) {
    const roller = playersMap[state.dice.playerId];
    els.tvOverlay.classList.remove('hidden');
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">Tirada de dado</span>
      <h2 class="overlay-title">${roller ? `${escapeHtml(roller.emoji)} ${escapeHtml(roller.name)}` : 'Jugador'} tira el dado</h2>
      <div id="tv-dice-cube" class="dice-cube">🎲</div>
      <p class="overlay-desc">Calculando avance en el tablero hacia 2027…</p>
    `;
    return;
  }

  if (status === 'EVENT_CARD' && state.activeEvent) {
    const ev = state.activeEvent;
    const player = playersMap[ev.playerId];
    els.tvOverlay.classList.remove('hidden');
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">Carta de Evento · Casilla Morada</span>
      <div style="font-size: 4rem; line-height: 1; margin: 8px 0;">${escapeHtml(ev.icon || '✨')}</div>
      <h2 class="overlay-title">${escapeHtml(ev.title)}</h2>
      <p class="overlay-desc">${escapeHtml(ev.description)}</p>
      <div style="font-weight: 700; color: var(--gold-300);">
        ${player ? `Afecta a ${escapeHtml(player.emoji)} ${escapeHtml(player.name)}` : ''}
      </div>
    `;
    return;
  }

  if (status === 'MINIGAME' && state.minigame) {
    renderMinigameOverlay(state);
    return;
  }

  if (status === 'PODIUM') {
    const winner = state.winnerId ? playersMap[state.winnerId] : null;
    const gifts = Object.values(state.gifts || {}).sort((a, b) => Number(a.id) - Number(b.id));
    els.tvOverlay.classList.remove('hidden');
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🎆 ¡Feliz 2027! · Fin de la Partida</span>
      <h2 class="overlay-title">${winner ? `${escapeHtml(winner.emoji)} ${escapeHtml(winner.name)} llega a Meta 2027` : '¡Meta 2027 alcanzada!'}</h2>
      <p class="overlay-desc">¡Así queda el reparto final de regalos de la fiesta!</p>
      <div class="podium-grid">
        ${gifts.map((g) => {
          const owner = g.ownerId ? playersMap[g.ownerId] : null;
          return `
            <div class="podium-item">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)}</strong>
                ${g.locked ? '<span>🔒</span>' : ''}
              </div>
              <div style="margin-top:6px; color: var(--gold-100); font-size: 1.02rem;">
                ${owner ? `${escapeHtml(owner.emoji)} <strong>${escapeHtml(owner.name)}</strong>` : '<span style="color: var(--text-soft);">Sin abrir</span>'}
              </div>
            </div>
          `;
        }).join('')}
      </div>
      <div class="podium-actions">
        <button id="podium-play-again-btn" class="btn btn-gold" type="button">🔄 Jugar otra vez</button>
      </div>
    `;
    return;
  }

  els.tvOverlay.classList.add('hidden');
}

function renderMinigameOverlay(state) {
  const mg = state.minigame;
  const meta = MINIGAME_META[mg.id] || { title: mg.id, icon: '🎮', shortRule: '' };
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const results = mg.results || {};
  const letters = ['A', 'B', 'C', 'D'];

  els.tvOverlay.classList.remove('hidden');

  if (mg.phase === 'INTRO') {
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🎮 Minijuego Simultáneo</span>
      <div style="font-size: 3.6rem; line-height: 1; margin: 6px 0;">${escapeHtml(meta.icon)}</div>
      <h2 class="overlay-title">${escapeHtml(meta.title)}</h2>
      <p class="overlay-desc">${escapeHtml(meta.shortRule)}</p>
      ${mg.prompt ? `<div style="padding: 12px 16px; border-radius: 14px; background: rgba(255,255,255,0.08); font-size: 1.15rem; font-weight: 700; color: var(--gold-100); margin-bottom: 12px;">“${escapeHtml(mg.prompt)}”</div>` : ''}
      <div style="font-size: 1.15rem; font-weight: 800; color: var(--neon-green);">¡Preparaos en vuestros móviles! Empezando…</div>
    `;
    return;
  }

  if (mg.phase === 'PLAYING') {
    const bellHtml = mg.id === 'BELL_REFLEX'
      ? `<div id="tv-bell-stage" class="bell-stage-tv ${mg.bellLit ? 'state-gold' : 'state-red'}">
           ${mg.bellLit ? '🔔 ¡CAMPANADA! ¡PULSA!' : '🍅 Cuartos… ¡No pulses aún!'}
         </div>`
      : '';

    const promptHtml = mg.id === 'GROUP_VOTE' && mg.prompt
      ? `<div style="padding: 14px 18px; border-radius: 14px; background: rgba(255,255,255,0.08); font-size: 1.3rem; font-weight: 700; color: var(--gold-100); margin: 12px 0;">“${escapeHtml(mg.prompt)}”</div>`
      : '';

    const triviaHtml = mg.id === 'TRIVIA_FLASH' && mg.question
      ? `
        <div class="trivia-question-box">${escapeHtml(mg.question.prompt)}</div>
        <div class="trivia-options-grid">
          ${(mg.question.options || []).map((opt, idx) => `
            <div class="trivia-opt">
              <span class="trivia-opt-letter">${letters[idx] || idx + 1}</span>
              <span>${escapeHtml(opt)}</span>
            </div>
          `).join('')}
        </div>
      `
      : '';

    const toastHtml = mg.id === 'TOAST_BALANCE'
      ? `
        <div class="toast-balance-stage">
          <div style="font-weight: 800; color: var(--gold-300); font-size: 1.05rem;">🥂 ¡Clava el brindis en el centro exacto (50.0%)!</div>
          <div class="toast-balance-track">
            <div class="toast-balance-zone"></div>
          </div>
        </div>
      `
      : '';

    const chips = turnOrder.map((pid) => {
      const p = playersMap[pid];
      if (!p) return '';
      const r = results[pid];
      if (mg.id === 'GRAPES_HUNT') {
        const completed = Boolean(r && r.completed);
        const label = completed ? `🍇 12/12 ✅ ${(Number(r.elapsedMs || 0) / 1000).toFixed(2)}s` : '⏳';
        return `<span class="sub-chip ${completed ? 'done' : ''}">${escapeHtml(p.emoji)} ${escapeHtml(p.name)} ${label}</span>`;
      }
      if (mg.id === 'BELL_REFLEX' && r && r.disqualified) {
        return `<span class="sub-chip">${escapeHtml(p.emoji)} ${escapeHtml(p.name)} ❌</span>`;
      }
      const done = Boolean(r);
      return `<span class="sub-chip ${done ? 'done' : ''}">${escapeHtml(p.emoji)} ${escapeHtml(p.name)} ${done ? '✅' : '⏳'}</span>`;
    }).join('');

    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🎮 En juego · ${escapeHtml(meta.icon)} ${escapeHtml(meta.title)}</span>
      <h2 class="overlay-title">${mg.id === 'TRIVIA_FLASH' ? '¡Responde rápido en tu móvil!' : '¡Jugad en vuestros móviles!'}</h2>
      <p class="overlay-desc">${escapeHtml(meta.shortRule)}</p>
      ${promptHtml}
      ${triviaHtml}
      ${toastHtml}
      ${bellHtml}
      <div class="submission-chips">${chips}</div>
    `;
    return;
  }

  // PHASE: RESULTS
  const winner = mg.winnerId ? playersMap[mg.winnerId] : null;
  const rows = Array.isArray(mg.ranking) ? mg.ranking : [];
  const triviaRevealHtml = mg.id === 'TRIVIA_FLASH' && mg.question
    ? (() => {
        const idx = Number(mg.question.correctIndex);
        const optText = mg.question.options?.[idx] ?? '';
        return `<div class="trivia-answer-reveal">✅ Respuesta correcta: <strong>${letters[idx] || idx + 1}) ${escapeHtml(optText)}</strong></div>`;
      })()
    : '';
  const rewardBannerHtml = mg.rewardBanner
    ? `<div class="mg-reward-banner ${mg.earnedGift ? 'is-gift' : ''}">${escapeHtml(mg.rewardBanner)}</div>`
    : '';

  els.overlayCard.innerHTML = `
    <span class="overlay-kicker">🏁 Resultado · ${escapeHtml(meta.title)}</span>
    <h2 class="overlay-title">
      ${winner ? `🏆 ¡Gana ${escapeHtml(winner.emoji)} ${escapeHtml(winner.name)}!` : '😅 ¡Sin ganador esta ronda!'}
    </h2>
    <p class="overlay-desc" style="margin-bottom: 10px;">${escapeHtml(mg.summary || '')}</p>
    ${triviaRevealHtml}
    ${rewardBannerHtml}
    <div class="results-list">
      ${rows.map((r, idx) => {
        const p = playersMap[r.playerId];
        if (!p) return '';
        return `
          <div class="result-row ${r.playerId === mg.winnerId ? 'is-winner' : ''}">
            <span><strong>#${idx + 1}</strong> ${escapeHtml(p.emoji)} ${escapeHtml(p.name)}</span>
            <span class="mono" style="color: var(--gold-300); font-weight: 700;">${escapeHtml(r.detail)}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderRoom(state) {
  roomState = state;
  const status = state.meta?.status || 'LOBBY';
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const turnIndex = state.turnIndex || 0;
  const activePlayer = turnOrder[turnIndex] ? playersMap[turnOrder[turnIndex]] : null;

  const isLobby = status === 'LOBBY';
  els.lobbyView.classList.toggle('hidden', !isLobby);
  els.gameView.classList.toggle('hidden', isLobby);
  els.cornerQrWidget.classList.toggle('hidden', isLobby);

  if (isLobby) {
    els.statusText.textContent = `Lobby abierto · Código ${roomCode}`;
    renderLobby(state);
  } else {
    requestAnimationFrame(() => {
      drawBoardConnections();
      renderTokens(state);
    });
    renderGiftsSidebar(state);
    renderOverlay(state);

    if (status === 'BOARD_TURN' && activePlayer) {
      els.statusText.textContent = `Turno de ${activePlayer.emoji} ${activePlayer.name}`;
      els.activeTurnText.textContent = `Turno de ${activePlayer.emoji} ${activePlayer.name} — ¡Tira el dado en tu móvil!`;
    } else if (status === 'CHEST_SELECTION' && state.pendingAction) {
      const actor = playersMap[state.pendingAction.playerId];
      els.statusText.textContent = `${actor ? actor.emoji + ' ' + actor.name : ''} está eligiendo un Cofre`;
      els.activeTurnText.textContent = `${actor ? actor.emoji + ' ' + actor.name : ''} elige caja libre en su móvil 🎁`;
    } else if (status === 'STEAL_SELECTION' && state.pendingAction) {
      const actor = playersMap[state.pendingAction.playerId];
      els.statusText.textContent = `🦊 ¡${actor ? actor.emoji + ' ' + actor.name : ''} va a ROBAR un regalo!`;
      els.activeTurnText.textContent = `¡Alerta de robo! ${actor ? actor.emoji + ' ' + actor.name : ''} elige víctima en su móvil`;
    } else if (status === 'FINAL_SWAP' && state.pendingAction) {
      const actor = playersMap[state.pendingAction.playerId];
      els.statusText.textContent = `🏆 ¡Meta 2027! ${actor ? actor.name : ''} hace su intercambio final`;
      els.activeTurnText.textContent = `🏆 Intercambio final libre (incluso 🔒)`;
    } else if (status === 'MINIGAME') {
      els.statusText.textContent = `🎮 Minijuego simultáneo en curso`;
      els.activeTurnText.textContent = `¡Minijuego grupal!`;
    } else if (status === 'PODIUM') {
      els.statusText.textContent = `🎆 ¡Feliz 2027! Partida finalizada`;
      els.activeTurnText.textContent = `🏆 ¡Podio Final 2027!`;
    }
  }

  // Habilitar/deshabilitar botones de emergencia según estado
  els.hostStartBtn.disabled = !isLobby || Object.keys(playersMap).length === 0;
  els.hostSkipBtn.disabled = isLobby || status === 'PODIUM';
  els.hostForceMgEndBtn.disabled = status !== 'MINIGAME';
  els.hostLaunchMgBtn.disabled = isLobby || status === 'MINIGAME' || status === 'PODIUM' || status === 'FINAL_SWAP';
}

/* ============================================================================
 * MÁQUINA DE ESTADOS AUTORITATIVA (TV)
 * ============================================================================ */

async function syncLateJoiners(state) {
  if (isAnimatingTurn) return;
  const playersMap = state.players || {};
  const currentIds = Object.keys(playersMap);

  for (const pid of currentIds) {
    if (!knownPlayerIds.has(pid)) {
      knownPlayerIds.add(pid);
      if (initializedRoom) {
        soundEngine.playJoin();
        const p = playersMap[pid];
        if (p) showToast(`${p.emoji} ${p.name} se ha unido a la sala`, 'blue', 2200);
      }
    }
  }

  const normalized = normalizeTurnOrder(state.turnOrder, playersMap);
  const rawLen = Array.isArray(state.turnOrder)
    ? state.turnOrder.length
    : state.turnOrder && typeof state.turnOrder === 'object'
      ? Object.keys(state.turnOrder).length
      : 0;

  if (normalized.length !== rawLen) {
    await client.updatePath('', { turnOrder: normalized });
  }
}

async function advanceTurn(customNextIndex = null) {
  if (!roomState) return;
  const playersMap = roomState.players || {};
  const turnOrder = normalizeTurnOrder(roomState.turnOrder, playersMap);
  if (turnOrder.length === 0) return;

  const currentIdx = Number(roomState.turnIndex || 0) % turnOrder.length;
  const nextIndex = customNextIndex !== null
    ? customNextIndex % turnOrder.length
    : (currentIdx + 1) % turnOrder.length;

  await client.updatePath('', {
    turnOrder,
    turnIndex: nextIndex,
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    'meta/status': 'BOARD_TURN',
    'meta/lastUpdated': Date.now()
  });
}

async function startGame() {
  if (!roomState) return;
  const playersMap = roomState.players || {};
  const turnOrder = normalizeTurnOrder(roomState.turnOrder, playersMap);
  if (turnOrder.length === 0) {
    showToast('Necesitas al menos 1 jugador conectado para empezar.', 'red');
    return;
  }
  const giftCount = roomState.meta?.giftCount || DEFAULT_GIFT_COUNT;
  const gifts = roomState.gifts && Object.keys(roomState.gifts).length === giftCount
    ? roomState.gifts
    : buildInitialGifts(giftCount);

  soundEngine.playCountdownTick(true);
  await client.updatePath('', {
    turnOrder,
    turnIndex: 0,
    gifts,
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    winnerId: null,
    inputs: null,
    'meta/status': 'BOARD_TURN',
    'meta/lastUpdated': Date.now()
  });
}

async function animateMovePlayer(playerId, fromPos, toPos) {
  const clampedTarget = Math.max(0, Math.min(LAST_TILE, toPos));
  const stepDir = clampedTarget >= fromPos ? 1 : -1;
  let cur = fromPos;
  let stepIdx = 0;

  await client.updatePath('meta', { status: 'MOVING', lastUpdated: Date.now() });

  while (cur !== clampedTarget) {
    cur += stepDir;
    soundEngine.playStep(stepIdx++);
    await client.updatePath(`players/${playerId}`, { pos: cur });
    await sleep(270);
  }
  return clampedTarget;
}

function getFreeGifts(state) {
  return Object.values(state.gifts || {}).filter((g) => !g.ownerId);
}

function getStealableGifts(state, thiefId) {
  return Object.values(state.gifts || {}).filter(
    (g) => g.ownerId && g.ownerId !== thiefId && !g.locked && Number(g.stealCount || 0) < MAX_STEALS_BEFORE_LOCK
  );
}

async function startChestOrSteal(playerId, reason, fromMinigame = false) {
  const latest = await client.getOnce('');
  if (!latest) return;
  const free = getFreeGifts(latest);
  if (free.length > 0) {
    await client.updatePath('', {
      minigame: null,
      activeEvent: null,
      pendingAction: {
        type: 'CHEST',
        playerId,
        reason,
        fromMinigame,
        startedAt: Date.now()
      },
      'meta/status': 'CHEST_SELECTION',
      'meta/lastUpdated': Date.now()
    });
    return;
  }
  await startStealAction(playerId, 'No quedan cajas libres en la mesa: ¡ROBO!', fromMinigame);
}

async function startStealAction(playerId, reason, fromMinigame = false) {
  const latest = await client.getOnce('');
  if (!latest) return;
  const stealable = getStealableGifts(latest, playerId);
  if (stealable.length === 0) {
    showToast('No hay regalos desbloqueados disponibles para robar.', 'red', 2800);
    await client.updatePath('', {
      minigame: null,
      activeEvent: null,
      pendingAction: null
    });
    await sleep(1600);
    await advanceTurn();
    return;
  }

  soundEngine.playStealAlarm();
  await client.updatePath('', {
    minigame: null,
    activeEvent: null,
    pendingAction: {
      type: 'STEAL',
      playerId,
      reason,
      fromMinigame,
      startedAt: Date.now()
    },
    'meta/status': 'STEAL_SELECTION',
    'meta/lastUpdated': Date.now()
  });
}

async function handleFinishReached(winnerId) {
  const latest = await client.getOnce('');
  if (!latest) return;
  const winner = latest.players?.[winnerId];
  soundEngine.playVictoryFanfare();
  confetti.burst(150, true);
  showToast(`🏆 ¡${winner ? winner.emoji + ' ' + winner.name : 'Ganador'} llega a Meta 2027!`, 'gold', 4500);

  const otherOwnedGifts = Object.values(latest.gifts || {}).filter(
    (g) => g.ownerId && g.ownerId !== winnerId
  );

  if (otherOwnedGifts.length > 0) {
    await client.updatePath('', {
      winnerId,
      minigame: null,
      activeEvent: null,
      pendingAction: {
        type: 'FINAL_SWAP',
        playerId: winnerId,
        allowLocked: true,
        reason: '¡Meta 2027! Elige cualquier regalo de la mesa (incluso 🔒) para tu intercambio final.',
        startedAt: Date.now()
      },
      'meta/status': 'FINAL_SWAP',
      'meta/lastUpdated': Date.now()
    });
  } else {
    await client.updatePath('', {
      winnerId,
      minigame: null,
      activeEvent: null,
      pendingAction: null,
      'meta/status': 'PODIUM',
      'meta/lastUpdated': Date.now()
    });
  }
}

async function handleDiceInput(rollInput) {
  if (!rollInput || !rollInput.nonce || processedNonces.has(rollInput.nonce)) return;
  if (!roomState || roomState.meta?.status !== 'BOARD_TURN' || isAnimatingTurn) return;

  const playersMap = roomState.players || {};
  const turnOrder = normalizeTurnOrder(roomState.turnOrder, playersMap);
  const activeId = turnOrder[roomState.turnIndex || 0];
  if (rollInput.playerId !== activeId) return;

  processedNonces.add(rollInput.nonce);
  isAnimatingTurn = true;

  try {
    const value = 1 + Math.floor(Math.random() * 6);
    await client.updatePath('', {
      'inputs/roll': null,
      dice: { value, playerId: activeId, nonce: rollInput.nonce, rolledAt: Date.now() },
      'meta/status': 'ROLLING',
      'meta/lastUpdated': Date.now()
    });

    // Animar dado en TV
    for (let i = 0; i < 8; i++) {
      const cube = document.getElementById('tv-dice-cube');
      if (cube) cube.textContent = String(1 + (i % 6));
      soundEngine.playDiceTick();
      await sleep(95);
    }
    const cube = document.getElementById('tv-dice-cube');
    if (cube) cube.textContent = String(value);
    soundEngine.playDiceLand();
    await sleep(650);

    const fresh = await client.getOnce('');
    const startPos = Number(fresh?.players?.[activeId]?.pos || 0);
    const landedPos = await animateMovePlayer(activeId, startPos, startPos + value);

    if (landedPos >= LAST_TILE) {
      await handleFinishReached(activeId);
      return;
    }

    const tile = BOARD_TILES[landedPos] || BOARD_TILES[0];
    await resolveLandedTile(activeId, tile);
  } finally {
    isAnimatingTurn = false;
  }
}

async function resolveLandedTile(playerId, tile) {
  switch (tile.type) {
    case 'CHEST':
      soundEngine.playChestOpen();
      await startChestOrSteal(playerId, '¡Casilla Dorada! Elige una caja libre de la mesa.');
      break;
    case 'STEAL':
      await startStealAction(playerId, '¡Casilla Roja! Elige un regalo desbloqueado para robar.');
      break;
    case 'EVENT':
      await triggerRandomEvent(playerId);
      break;
    case 'MINIGAME':
      await launchMinigame('RANDOM');
      break;
    default:
      showToast(`${tile.icon} ${tile.label} — Turno completado`, 'blue', 1800);
      await sleep(1100);
      await advanceTurn();
      break;
  }
}

async function triggerRandomEvent(playerId) {
  const fresh = await client.getOnce('');
  if (!fresh) return;
  const used = fresh.usedEventIds || {};
  let pool = EVENTS.filter((e) => !used[e.id]);
  let resetUsed = false;
  if (pool.length === 0) {
    pool = [...EVENTS];
    resetUsed = true;
  }
  const picked = pool[Math.floor(Math.random() * pool.length)];
  const nextUsed = resetUsed ? { [picked.id]: true } : { ...used, [picked.id]: true };

  soundEngine.playEventCard();
  await client.updatePath('', {
    usedEventIds: nextUsed,
    activeEvent: {
      ...picked,
      playerId,
      nonce: `ev_${Date.now()}`
    },
    'meta/status': 'EVENT_CARD',
    'meta/lastUpdated': Date.now()
  });

  await sleep(2600);
  await applyEventEffect(picked, playerId);
}

async function applyEventEffect(ev, playerId) {
  const fresh = await client.getOnce('');
  if (!fresh) return;
  const playersMap = fresh.players || {};
  const turnOrder = normalizeTurnOrder(fresh.turnOrder, playersMap);
  const currentPos = Number(playersMap[playerId]?.pos || 0);

  switch (ev.effectType) {
    case 'MOVE_FORWARD': {
      const target = await animateMovePlayer(playerId, currentPos, currentPos + (ev.amount || 2));
      await client.updatePath('', { activeEvent: null });
      if (target >= LAST_TILE) {
        await handleFinishReached(playerId);
      } else {
        await advanceTurn();
      }
      break;
    }
    case 'MOVE_BACKWARD': {
      await animateMovePlayer(playerId, currentPos, currentPos - (ev.amount || 2));
      await client.updatePath('', { activeEvent: null });
      await advanceTurn();
      break;
    }
    case 'EXTRA_TURN': {
      showToast(`🥂 ¡Turno extra para ${playersMap[playerId]?.name || 'jugador'}!`, 'gold', 2400);
      await client.updatePath('', {
        activeEvent: null,
        'meta/status': 'BOARD_TURN',
        'meta/lastUpdated': Date.now()
      });
      break;
    }
    case 'SWAP_POSITION_LEADER': {
      const others = turnOrder.filter((id) => id !== playerId && playersMap[id]);
      if (others.length > 0) {
        others.sort((a, b) => Number(playersMap[b].pos || 0) - Number(playersMap[a].pos || 0));
        const leaderId = others[0];
        const leaderPos = Number(playersMap[leaderId].pos || 0);
        if (leaderPos > currentPos) {
          await client.updatePath(`players/${playerId}`, { pos: leaderPos });
          await client.updatePath(`players/${leaderId}`, { pos: currentPos });
          showToast(`🛗 ${playersMap[playerId].name} intercambia puesto con ${playersMap[leaderId].name}!`, 'purple');
        } else {
          showToast('Ya ibas en cabeza: ¡mantienes tu posición!', 'purple');
        }
      }
      await client.updatePath('', { activeEvent: null });
      await advanceTurn();
      break;
    }
    case 'SWAP_POSITION_LAST': {
      const others = turnOrder.filter((id) => id !== playerId && playersMap[id]);
      if (others.length > 0) {
        others.sort((a, b) => Number(playersMap[a].pos || 0) - Number(playersMap[b].pos || 0));
        const lastId = others[0];
        const lastPos = Number(playersMap[lastId].pos || 0);
        await client.updatePath(`players/${playerId}`, { pos: lastPos });
        await client.updatePath(`players/${lastId}`, { pos: currentPos });
        showToast(`🔄 ${playersMap[playerId].name} cambia posición con ${playersMap[lastId].name}!`, 'purple');
      }
      await client.updatePath('', { activeEvent: null });
      await advanceTurn();
      break;
    }
    case 'ALL_FORWARD_1': {
      let winnerCandidate = null;
      for (const pid of turnOrder) {
        const nextPos = Math.min(LAST_TILE, Number(playersMap[pid]?.pos || 0) + 1);
        await client.updatePath(`players/${pid}`, { pos: nextPos });
        if (nextPos >= LAST_TILE && !winnerCandidate) {
          winnerCandidate = pid;
        }
      }
      soundEngine.playStep(2);
      await client.updatePath('', { activeEvent: null });
      if (winnerCandidate) {
        await handleFinishReached(winnerCandidate);
      } else {
        await advanceTurn();
      }
      break;
    }
    case 'FORCE_MINIGAME': {
      await client.updatePath('', { activeEvent: null });
      await launchMinigame('RANDOM');
      break;
    }
    case 'FREE_CHEST_OR_STEAL': {
      await client.updatePath('', { activeEvent: null });
      await startChestOrSteal(playerId, '✨ ¡Evento Regalo! Elige caja o roba.');
      break;
    }
    case 'GIFT_ROTATION_RIGHT': {
      const unlockedOwned = Object.values(fresh.gifts || {}).filter((g) => g.ownerId && !g.locked);
      const distinctOwners = [...new Set(unlockedOwned.map((g) => g.ownerId))];
      if (distinctOwners.length >= 2) {
        const ownerCycle = turnOrder.filter((pid) => distinctOwners.includes(pid));
        const nextOwnerOf = {};
        ownerCycle.forEach((oid, idx) => {
          nextOwnerOf[oid] = ownerCycle[(idx + 1) % ownerCycle.length];
        });
        for (const g of unlockedOwned) {
          await client.updatePath(`gifts/${g.id}`, { ownerId: nextOwnerOf[g.ownerId] });
        }
        soundEngine.playStealAlarm();
        showToast('🌀 ¡Los regalos desbloqueados han rotado un puesto!', 'purple', 3000);
      } else {
        showToast('No había suficientes regalos desbloqueados para rotar.', 'purple', 2200);
      }
      await client.updatePath('', { activeEvent: null });
      await advanceTurn();
      break;
    }
    default:
      await client.updatePath('', { activeEvent: null });
      await advanceTurn();
      break;
  }
}

/* ============================================================================
 * SELECCIÓN DE COFRE, ROBO E INTERCAMBIO FINAL 2027
 * ============================================================================ */

async function handleChestChoice(input) {
  if (!input || !input.nonce || processedNonces.has(input.nonce)) return;
  if (!roomState || roomState.meta?.status !== 'CHEST_SELECTION') return;
  const pending = roomState.pendingAction;
  if (!pending || pending.type !== 'CHEST' || pending.playerId !== input.playerId) return;

  const gift = roomState.gifts?.[String(input.giftId)];
  if (!gift || gift.ownerId) return;

  processedNonces.add(input.nonce);
  soundEngine.playChestOpen();
  const player = roomState.players?.[input.playerId];
  showToast(`🎁 ${player ? player.emoji + ' ' + player.name : ''} abre ${gift.label}!`, 'gold', 3000);

  await client.updatePath('', {
    'inputs/chestChoice': null,
    [`gifts/${gift.id}/ownerId`]: input.playerId,
    [`gifts/${gift.id}/stealCount`]: 0,
    [`gifts/${gift.id}/locked`]: false
  });
  await sleep(900);
  await advanceTurn();
}

async function handleStealChoice(input) {
  if (!input || !input.nonce || processedNonces.has(input.nonce)) return;
  if (!roomState || roomState.meta?.status !== 'STEAL_SELECTION') return;
  const pending = roomState.pendingAction;
  if (!pending || pending.type !== 'STEAL' || pending.playerId !== input.playerId) return;

  const gift = roomState.gifts?.[String(input.giftId)];
  if (!gift || !gift.ownerId || gift.ownerId === input.playerId || gift.locked) return;

  processedNonces.add(input.nonce);
  const newCount = Number(gift.stealCount || 0) + 1;
  const nowLocked = newCount >= MAX_STEALS_BEFORE_LOCK;
  const thief = roomState.players?.[input.playerId];
  const victim = roomState.players?.[gift.ownerId];

  soundEngine.playStealAlarm();
  if (nowLocked) {
    setTimeout(() => soundEngine.playLockClick(), 280);
  }

  showToast(
    nowLocked
      ? `🔒 ¡${thief?.name || ''} roba ${gift.label} a ${victim?.name || ''} y queda BLOQUEADO!`
      : `🦊 ¡${thief?.name || ''} roba ${gift.label} a ${victim?.name || ''}! (${newCount}/2)`,
    'red',
    3500
  );

  await client.updatePath('', {
    'inputs/stealChoice': null,
    [`gifts/${gift.id}/ownerId`]: input.playerId,
    [`gifts/${gift.id}/stealCount`]: newCount,
    [`gifts/${gift.id}/locked`]: nowLocked
  });
  await sleep(1100);
  await advanceTurn();
}

async function handleFinalSwapChoice(input) {
  if (!input || !input.nonce || processedNonces.has(input.nonce)) return;
  if (!roomState || roomState.meta?.status !== 'FINAL_SWAP') return;
  const pending = roomState.pendingAction;
  if (!pending || pending.type !== 'FINAL_SWAP' || pending.playerId !== input.playerId) return;

  processedNonces.add(input.nonce);

  if (input.mode === 'SWAP' && input.targetGiftId) {
    const targetGift = roomState.gifts?.[String(input.targetGiftId)];
    if (targetGift && targetGift.ownerId && targetGift.ownerId !== input.playerId) {
      const previousOwner = targetGift.ownerId;
      const patch = {
        'inputs/finalSwapChoice': null,
        [`gifts/${targetGift.id}/ownerId`]: input.playerId
      };
      if (input.giveGiftId) {
        const giveGift = roomState.gifts?.[String(input.giveGiftId)];
        if (giveGift && giveGift.ownerId === input.playerId) {
          patch[`gifts/${giveGift.id}/ownerId`] = previousOwner;
        }
      }
      soundEngine.playChestOpen();
      await client.updatePath('', patch);
    }
  } else {
    await client.updatePath('inputs', { finalSwapChoice: null });
  }

  soundEngine.playVictoryFanfare();
  confetti.burst(160, true);
  await client.updatePath('', {
    pendingAction: null,
    'meta/status': 'PODIUM',
    'meta/lastUpdated': Date.now()
  });
}

/* ============================================================================
 * MINIJUEGOS SIMULTÁNEOS
 * ============================================================================ */

function clearMinigameTimers() {
  if (minigameTimer) {
    clearTimeout(minigameTimer);
    minigameTimer = null;
  }
  if (minigamePostResultTimer) {
    clearTimeout(minigamePostResultTimer);
    minigamePostResultTimer = null;
  }
  if (bellFlashTimer) {
    clearTimeout(bellFlashTimer);
    bellFlashTimer = null;
  }
}

function clearArmedRemove() {
  armedRemovePlayerId = null;
  if (armedRemoveTimer) {
    clearTimeout(armedRemoveTimer);
    armedRemoveTimer = null;
  }
}

async function launchMinigame(requestedType = 'RANDOM') {
  if (!roomState) return;
  clearMinigameTimers();

  const keys = Object.keys(MINIGAME_META);
  let chosen = requestedType;
  if (!chosen || chosen === 'RANDOM' || !MINIGAME_META[chosen]) {
    const candidates = keys.filter((k) => k !== roomState.lastMinigameId);
    chosen = candidates[Math.floor(Math.random() * candidates.length)] || keys[0];
  }

  const nonce = `mg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const bellDelayMs = chosen === 'BELL_REFLEX' ? 2200 + Math.floor(Math.random() * 2800) : 0;
  const prompt = chosen === 'GROUP_VOTE'
    ? VOTING_PROMPTS[Math.floor(Math.random() * VOTING_PROMPTS.length)]
    : '';

  let question = null;
  let nextUsedTrivia = null;
  if (chosen === 'TRIVIA_FLASH' && Array.isArray(TRIVIA_QUESTIONS) && TRIVIA_QUESTIONS.length > 0) {
    const used = roomState.usedTriviaIds || {};
    let pool = TRIVIA_QUESTIONS.filter((q) => q && !used[q.id]);
    let resetUsed = false;
    if (pool.length === 0) {
      pool = [...TRIVIA_QUESTIONS];
      resetUsed = true;
    }
    const picked = pool[Math.floor(Math.random() * pool.length)];
    question = {
      id: picked.id,
      prompt: picked.prompt,
      options: Array.isArray(picked.options) ? [...picked.options] : [],
      correctIndex: Number(picked.correctIndex)
    };
    nextUsedTrivia = resetUsed ? { [picked.id]: true } : { ...used, [picked.id]: true };
  }

  const mgPayload = {
    id: chosen,
    nonce,
    phase: 'INTRO',
    prompt,
    question,
    bellDelayMs,
    bellLit: false,
    startedAt: Date.now(),
    results: null,
    winnerId: null,
    ranking: null,
    summary: '',
    rewardBanner: '',
    earnedGift: false
  };

  soundEngine.playCountdownTick(false);
  const patch = {
    lastMinigameId: chosen,
    activeEvent: null,
    pendingAction: null,
    minigame: mgPayload,
    'meta/status': 'MINIGAME',
    'meta/lastUpdated': Date.now()
  };
  if (nextUsedTrivia) {
    patch.usedTriviaIds = nextUsedTrivia;
  }
  await client.updatePath('', patch);

  // Pasar de INTRO a PLAYING tras 2.8s
  minigameTimer = setTimeout(async () => {
    if (!roomState || roomState.meta?.status !== 'MINIGAME' || roomState.minigame?.nonce !== nonce) return;
    soundEngine.playCountdownTick(true);
    await client.updatePath('minigame', {
      phase: 'PLAYING',
      playingAt: Date.now()
    });

    if (chosen === 'BELL_REFLEX') {
      bellFlashTimer = setTimeout(async () => {
        if (!roomState || roomState.minigame?.nonce !== nonce || roomState.minigame?.phase !== 'PLAYING') return;
        soundEngine.playBellFlash();
        await client.updatePath('minigame', { bellLit: true });
      }, bellDelayMs);
    }

    const maxMs = MINIGAME_META[chosen]?.timeoutMs || 15000;
    minigameTimer = setTimeout(() => {
      finishMinigame(nonce, true);
    }, maxMs);
  }, 2800);
}

let finishingMinigameNonce = null;

async function finishMinigame(expectedNonce = null, forced = false) {
  const activeNonce = expectedNonce || roomState?.minigame?.nonce || null;
  if (activeNonce && finishingMinigameNonce === activeNonce) return;
  if (activeNonce) finishingMinigameNonce = activeNonce;

  try {
  const latest = await client.getOnce('');
  if (!latest || latest.meta?.status !== 'MINIGAME' || !latest.minigame) return;
  const mg = latest.minigame;
  if (expectedNonce && mg.nonce !== expectedNonce) return;
  if (mg.phase === 'RESULTS') return;

  clearMinigameTimers();

  const playersMap = latest.players || {};
  const turnOrder = normalizeTurnOrder(latest.turnOrder, playersMap);
  const results = mg.results || {};
  let winnerId = null;
  let ranking = [];
  let summary = '';

  if (mg.id === 'BLIND_TIMER') {
    const list = turnOrder.map((pid) => {
      const r = results[pid];
      if (!r || typeof r.diffMs !== 'number') {
        return { playerId: pid, diffMs: Infinity, submittedAt: Infinity, detail: 'Sin tiempo' };
      }
      return {
        playerId: pid,
        diffMs: r.diffMs,
        submittedAt: r.submittedAt || 0,
        detail: `${(r.elapsedMs / 1000).toFixed(3)}s (Δ ${(r.diffMs / 1000).toFixed(3)}s)`
      };
    }).sort((a, b) => a.diffMs - b.diffMs || a.submittedAt - b.submittedAt);

    ranking = list;
    if (list[0] && Number.isFinite(list[0].diffMs)) {
      winnerId = list[0].playerId;
      summary = `Objetivo exacto: 7.000s. ¡Precisión ganadora ${list[0].detail}!`;
    } else {
      summary = 'Nadie detuvo el cronómetro a tiempo.';
    }
  } else if (mg.id === 'CAVA_TAP') {
    const list = turnOrder.map((pid) => {
      const r = results[pid];
      const taps = r && typeof r.taps === 'number' ? r.taps : -1;
      return {
        playerId: pid,
        taps,
        submittedAt: r?.submittedAt || Infinity,
        detail: taps >= 0 ? `${taps} toques 🍾` : 'Sin respuesta'
      };
    }).sort((a, b) => b.taps - a.taps || a.submittedAt - b.submittedAt);

    ranking = list;
    if (list[0] && list[0].taps >= 0) {
      winnerId = list[0].playerId;
      summary = `¡El corcho saltó con ${list[0].taps} toques en 8 segundos!`;
    } else {
      summary = 'Nadie agitó la botella.';
    }
  } else if (mg.id === 'BELL_REFLEX') {
    const list = turnOrder.map((pid) => {
      const r = results[pid];
      if (!r) {
        return { playerId: pid, valid: false, reactionMs: Infinity, detail: 'Sin pulsar' };
      }
      if (r.disqualified) {
        return { playerId: pid, valid: false, reactionMs: Infinity, detail: '❌ Se adelantó (Cuartos)' };
      }
      return {
        playerId: pid,
        valid: true,
        reactionMs: Number(r.reactionMs || 0),
        detail: `${Number(r.reactionMs || 0)} ms ⚡`
      };
    }).sort((a, b) => {
      if (a.valid !== b.valid) return a.valid ? -1 : 1;
      return a.reactionMs - b.reactionMs;
    });

    ranking = list;
    if (list[0] && list[0].valid) {
      winnerId = list[0].playerId;
      summary = `¡Reflejo relámpago de ${list[0].reactionMs} ms en la Campanada!`;
    } else {
      summary = '¡Todos se adelantaron o no pulsaron a tiempo!';
    }
  } else if (mg.id === 'GROUP_VOTE') {
    const counts = {};
    for (const pid of turnOrder) counts[pid] = 0;
    for (const r of Object.values(results)) {
      if (r && r.targetId && counts[r.targetId] !== undefined) {
        counts[r.targetId] += 1;
      }
    }
    const list = turnOrder
      .map((pid) => ({
        playerId: pid,
        votes: counts[pid] || 0,
        detail: `${counts[pid] || 0} ${counts[pid] === 1 ? 'voto' : 'votos'}`
      }))
      .sort((a, b) => b.votes - a.votes);

    ranking = list;
    if (list[0] && list[0].votes > 0) {
      const topVotes = list[0].votes;
      const tied = list.filter((item) => item.votes === topVotes);
      const chosen = tied[Math.floor(Math.random() * tied.length)];
      winnerId = chosen.playerId;
      summary = tied.length > 1
        ? `Empate a ${topVotes} votos — ¡desempate por sorteo festivo!`
        : `¡Mayoría absoluta con ${topVotes} votos!`;
    } else {
      summary = forced ? 'Votación cerrada por el anfitrión sin votos.' : 'No se registraron votos.';
    }
  } else if (mg.id === 'GRAPES_HUNT') {
    const list = turnOrder.map((pid) => {
      const r = results[pid];
      if (!r || !r.completed || typeof r.elapsedMs !== 'number') {
        return { playerId: pid, completed: false, elapsedMs: Infinity, submittedAt: Infinity, detail: 'Incompleto' };
      }
      return {
        playerId: pid,
        completed: true,
        elapsedMs: Number(r.elapsedMs),
        submittedAt: r.submittedAt || 0,
        detail: `${(Number(r.elapsedMs) / 1000).toFixed(2)}s 🍇`
      };
    }).sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? -1 : 1;
      return a.elapsedMs - b.elapsedMs || a.submittedAt - b.submittedAt;
    });

    ranking = list;
    if (list[0] && list[0].completed) {
      winnerId = list[0].playerId;
      summary = `¡Completó las 12 uvas en ${(list[0].elapsedMs / 1000).toFixed(2)}s!`;
    } else {
      summary = 'Nadie completó las 12 uvas a tiempo.';
    }
  } else if (mg.id === 'TRIVIA_FLASH') {
    const list = turnOrder.map((pid) => {
      const r = results[pid];
      if (!r || typeof r.answerIndex !== 'number') {
        return { playerId: pid, correct: false, reactionMs: Infinity, submittedAt: Infinity, detail: 'Sin respuesta' };
      }
      const ms = Number(r.reactionMs || 0);
      const isCorrect = Boolean(r.correct);
      return {
        playerId: pid,
        correct: isCorrect,
        reactionMs: ms,
        submittedAt: r.submittedAt || 0,
        detail: isCorrect ? `✅ ${ms} ms` : `❌ Falló (${ms} ms)`
      };
    }).sort((a, b) => {
      if (a.correct !== b.correct) return a.correct ? -1 : 1;
      return a.reactionMs - b.reactionMs || a.submittedAt - b.submittedAt;
    });

    ranking = list;
    if (list[0] && list[0].correct) {
      winnerId = list[0].playerId;
      summary = `¡Acierto relámpago en ${list[0].reactionMs} ms!`;
    } else {
      summary = '¡Nadie acertó la pregunta esta vez!';
    }
  } else if (mg.id === 'TOAST_BALANCE') {
    const list = turnOrder.map((pid) => {
      const r = results[pid];
      if (!r || (typeof r.errorPct !== 'number' && typeof r.positionPct !== 'number')) {
        return { playerId: pid, errorPct: Infinity, positionPct: 0, submittedAt: Infinity, detail: 'Sin brindar' };
      }
      const pos = Number(r.positionPct ?? 50);
      const err = typeof r.errorPct === 'number' ? Number(r.errorPct) : Number(Math.abs(pos - 50).toFixed(2));
      return {
        playerId: pid,
        errorPct: err,
        positionPct: pos,
        submittedAt: r.submittedAt || 0,
        detail: `${pos.toFixed(1)}% (Δ ${err.toFixed(2)}%)`
      };
    }).sort((a, b) => a.errorPct - b.errorPct || a.submittedAt - b.submittedAt);

    ranking = list;
    if (list[0] && Number.isFinite(list[0].errorPct)) {
      winnerId = list[0].playerId;
      summary = `¡Brindis en ${list[0].positionPct.toFixed(1)}% (a ${list[0].errorPct.toFixed(2)}% del centro exacto)!`;
    } else {
      summary = 'Nadie pulsó para brindar a tiempo.';
    }
  }

  // Regla: 3 minijuegos ganados = Regalo
  let earnedGift = false;
  let rewardBanner = '';
  let nextWins = 0;
  let storedWins = 0;

  if (winnerId && playersMap[winnerId]) {
    const prevWins = Number(playersMap[winnerId].minigameWins || 0);
    nextWins = prevWins + 1;
    earnedGift = nextWins >= WINS_FOR_GIFT;
    storedWins = earnedGift ? 0 : nextWins;
    if (earnedGift) {
      rewardBanner = '🏆 ¡3ª victoria en minijuegos! ¡Ganas un REGALO!';
      soundEngine.playVictoryFanfare();
      confetti.burst(110, false);
    } else {
      rewardBanner = `⭐ ¡Victoria ${nextWins}/${WINS_FOR_GIFT} en minijuegos! Al llegar a ${WINS_FOR_GIFT} conseguirás un regalo.`;
      soundEngine.playChestOpen();
    }
  } else {
    soundEngine.playBuzzer();
  }

  const safeRanking = ranking.map((item) => ({
    playerId: String(item.playerId || ''),
    detail: String(item.detail ?? '')
  }));

  const resultPatch = {
    'minigame/phase': 'RESULTS',
    'minigame/winnerId': winnerId || null,
    'minigame/ranking': safeRanking,
    'minigame/summary': summary,
    'minigame/rewardBanner': rewardBanner,
    'minigame/earnedGift': earnedGift,
    'minigame/winnerWinsAfter': winnerId ? nextWins : 0
  };
  if (winnerId && playersMap[winnerId]) {
    resultPatch[`players/${winnerId}/minigameWins`] = storedWins;
  }

  await client.updatePath('', resultPatch);

  // Mostrar resultados 3.8s y entregar regalo si alcanzó 3 victorias, o pasar turno
  minigamePostResultTimer = setTimeout(async () => {
    minigamePostResultTimer = null;
    const current = await client.getOnce('');
    if (!current || current.meta?.status !== 'MINIGAME' || current.minigame?.nonce !== mg.nonce) return;

    if (winnerId && earnedGift) {
      await startChestOrSteal(winnerId, '⭐ ¡3 minijuegos ganados! Elige una caja libre o roba un regalo.', true);
    } else {
      await advanceTurn();
    }
  }, 3800);
  } finally {
    if (activeNonce && finishingMinigameNonce === activeNonce) {
      finishingMinigameNonce = null;
    }
  }
}

/* ============================================================================
 * ELIMINAR JUGADORES, REINICIAR Y CAMBIAR CÓDIGO DE SALA
 * ============================================================================ */

async function removePlayer(playerId) {
  if (!client || !playerId) return;
  clearArmedRemove();

  const latest = await client.getOnce('');
  if (!latest || !latest.players?.[playerId]) return;

  const removedPlayer = latest.players[playerId];
  const playersMap = latest.players || {};
  const oldTurnOrder = normalizeTurnOrder(latest.turnOrder, playersMap);
  const oldTurnIndex = oldTurnOrder.length > 0 ? Number(latest.turnIndex || 0) % oldTurnOrder.length : 0;
  const removedIdx = oldTurnOrder.indexOf(playerId);
  const newTurnOrder = oldTurnOrder.filter((id) => id !== playerId);

  let newTurnIndex = 0;
  if (newTurnOrder.length > 0) {
    if (removedIdx !== -1 && removedIdx < oldTurnIndex) {
      newTurnIndex = (oldTurnIndex - 1) % newTurnOrder.length;
    } else {
      newTurnIndex = oldTurnIndex % newTurnOrder.length;
    }
  }

  const patch = {
    [`players/${playerId}`]: null,
    turnOrder: newTurnOrder,
    turnIndex: newTurnIndex,
    'meta/lastUpdated': Date.now()
  };

  // Devolver los regalos del jugador a la mesa para que no queden bloqueados
  let releasedGifts = 0;
  for (const [gid, g] of Object.entries(latest.gifts || {})) {
    if (g && g.ownerId === playerId) {
      patch[`gifts/${gid}/ownerId`] = null;
      patch[`gifts/${gid}/stealCount`] = 0;
      patch[`gifts/${gid}/locked`] = false;
      releasedGifts += 1;
    }
  }

  const status = latest.meta?.status || 'LOBBY';
  const wasActiveTurn = oldTurnOrder[oldTurnIndex] === playerId;
  const wasPendingActor = latest.pendingAction?.playerId === playerId;
  const wasEventActor = latest.activeEvent?.playerId === playerId;
  const wasDiceActor = latest.dice?.playerId === playerId;

  if (status !== 'LOBBY' && newTurnOrder.length === 0) {
    clearMinigameTimers();
    isAnimatingTurn = false;
    confetti.stop();
    patch['meta/status'] = 'LOBBY';
    patch.pendingAction = null;
    patch.activeEvent = null;
    patch.minigame = null;
    patch.dice = null;
    patch.inputs = null;
    patch.winnerId = null;
  } else if (status !== 'LOBBY') {
    if ((status === 'CHEST_SELECTION' || status === 'STEAL_SELECTION') && wasPendingActor) {
      patch['meta/status'] = 'BOARD_TURN';
      patch.pendingAction = null;
      patch.inputs = null;
    } else if (status === 'FINAL_SWAP' && wasPendingActor) {
      patch['meta/status'] = 'PODIUM';
      patch.pendingAction = null;
      patch.inputs = null;
    } else if ((status === 'ROLLING' || status === 'MOVING' || status === 'EVENT_CARD') && (wasActiveTurn || wasEventActor || wasDiceActor)) {
      isAnimatingTurn = false;
      patch['meta/status'] = 'BOARD_TURN';
      patch.activeEvent = null;
      patch.dice = null;
      patch.inputs = null;
    } else if (status === 'BOARD_TURN' && wasActiveTurn) {
      patch.inputs = null;
    } else if (status === 'MINIGAME' && latest.minigame?.results?.[playerId]) {
      patch[`minigame/results/${playerId}`] = null;
    }
  }

  knownPlayerIds.delete(playerId);
  await client.updatePath('', patch);

  const giftSuffix = releasedGifts > 0 ? ` (${releasedGifts} regalo${releasedGifts === 1 ? '' : 's'} devuelto${releasedGifts === 1 ? '' : 's'} a la mesa)` : '';
  showToast(`🚪 ${removedPlayer.emoji} ${removedPlayer.name} retirado de la sala${giftSuffix}.`, 'red', 2800);
}

async function resetRoomToLobby() {
  if (!client) return;
  clearMinigameTimers();
  clearArmedRemove();
  isAnimatingTurn = false;
  processedNonces.clear();
  confetti.stop();

  const giftCount = roomState?.meta?.giftCount || DEFAULT_GIFT_COUNT;
  const keptPlayers = roomState?.players || {};
  await client.setPath('', createInitialRoomState(roomCode, giftCount, keptPlayers));
  showToast('🔄 Sala reiniciada al Lobby manteniendo jugadores.', 'blue', 2600);
}

function openRoomModal() {
  els.roomModalError.classList.add('hidden');
  els.roomModalError.textContent = '';
  els.roomCodeInput.value = roomCode;
  els.roomModal.classList.remove('hidden');
  setTimeout(() => {
    els.roomCodeInput.focus();
    els.roomCodeInput.select();
  }, 40);
}

function closeRoomModal() {
  els.roomModal.classList.add('hidden');
  els.roomModalError.classList.add('hidden');
}

async function switchRoom(rawNewCode) {
  const normalized = String(rawNewCode || '').trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(normalized)) {
    els.roomModalError.textContent = 'El código debe tener exactamente 4 letras (A–Z).';
    els.roomModalError.classList.remove('hidden');
    return;
  }

  closeRoomModal();

  if (normalized === roomCode && unsubscribeRoom) {
    showToast(`Ya estás en la sala ${roomCode}.`, 'blue', 2000);
    return;
  }

  // Desuscribirse y limpiar estado de la sala anterior
  if (unsubscribeRoom) {
    unsubscribeRoom();
    unsubscribeRoom = null;
  }
  clearMinigameTimers();
  clearArmedRemove();
  isAnimatingTurn = false;
  initializedRoom = false;
  roomState = null;
  processedNonces.clear();
  knownPlayerIds = new Set();
  confetti.stop();
  els.tokensLayer.innerHTML = '';
  els.tvOverlay.classList.add('hidden');

  roomCode = normalized;
  localStorage.setItem(TV_ROOM_STORAGE_KEY, roomCode);

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('room', roomCode);
  if (isDemoMode()) {
    nextUrl.searchParams.set('demo', '1');
  }
  window.history.replaceState({}, '', nextUrl.toString());

  renderQrCodes();

  if (isFirebaseConfigured() || isDemoMode()) {
    await connectToRoom(roomCode);
  }
  showToast(`🔄 Sala cambiada a ${roomCode}`, 'gold', 2600);
}

async function copyInviteLink() {
  const url = getJoinUrl(roomCode);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast('📋 Enlace de invitación copiado al portapapeles.', 'green', 2400);
  } catch {
    showToast(`Enlace: ${url}`, 'blue', 3600);
  }
}

/* ============================================================================
 * CONTROLES DE EMERGENCIA DEL ANFITRIÓN Y EVENTOS UI
 * ============================================================================ */

els.hostToggleBtn.addEventListener('click', () => {
  const isHidden = els.hostDrawer.classList.toggle('hidden');
  els.hostToggleBtn.setAttribute('aria-expanded', String(!isHidden));
});

els.headerChangeRoomBtn.addEventListener('click', openRoomModal);
els.lobbyChangeRoomBtn.addEventListener('click', openRoomModal);
els.hostChangeRoomBtn.addEventListener('click', openRoomModal);
els.lobbyCopyLinkBtn.addEventListener('click', copyInviteLink);

els.roomModalCloseBtn.addEventListener('click', closeRoomModal);
els.roomModal.addEventListener('click', (ev) => {
  if (ev.target === els.roomModal) closeRoomModal();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && !els.roomModal.classList.contains('hidden')) {
    closeRoomModal();
  }
});

els.roomCodeInput.addEventListener('input', () => {
  els.roomCodeInput.value = els.roomCodeInput.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  els.roomModalError.classList.add('hidden');
});

els.roomModalForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  switchRoom(els.roomCodeInput.value);
});

els.roomModalRandomBtn.addEventListener('click', () => {
  let candidate = generateRoomCode();
  while (candidate === roomCode) {
    candidate = generateRoomCode();
  }
  switchRoom(candidate);
});

// Eliminar jugadores desde el Lobby (clic directo limpio)
els.lobbyPlayersGrid.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-remove-player]');
  if (!btn) return;
  const pid = btn.getAttribute('data-remove-player');
  if (pid) removePlayer(pid);
});

// Eliminar jugadores durante la partida (confirmación rápida en 2 clics)
els.turnStrip.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-remove-player]');
  if (!btn) return;
  const pid = btn.getAttribute('data-remove-player');
  if (!pid) return;

  if (armedRemovePlayerId === pid) {
    removePlayer(pid);
    return;
  }

  clearArmedRemove();
  armedRemovePlayerId = pid;
  const player = roomState?.players?.[pid];
  showToast(`Pulsa de nuevo ✕ para retirar a ${player ? player.name : 'este jugador'}`, 'red', 3200);
  if (roomState) renderGiftsSidebar(roomState);

  armedRemoveTimer = setTimeout(() => {
    clearArmedRemove();
    if (roomState) renderGiftsSidebar(roomState);
  }, 3500);
});

// Botón "Jugar otra vez" dentro del overlay de Podio
els.overlayCard.addEventListener('click', (ev) => {
  if (ev.target.closest('#podium-play-again-btn')) {
    resetRoomToLobby();
  }
});

els.giftMinusBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status !== 'LOBBY') return;
  const cur = roomState.meta?.giftCount || DEFAULT_GIFT_COUNT;
  const next = Math.max(2, cur - 1);
  await client.updatePath('', {
    'meta/giftCount': next,
    gifts: buildInitialGifts(next)
  });
});

els.giftPlusBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status !== 'LOBBY') return;
  const cur = roomState.meta?.giftCount || DEFAULT_GIFT_COUNT;
  const next = Math.min(MAX_GIFTS, cur + 1);
  await client.updatePath('', {
    'meta/giftCount': next,
    gifts: buildInitialGifts(next)
  });
});

els.lobbyStartBtn.addEventListener('click', startGame);
els.hostStartBtn.addEventListener('click', startGame);

els.hostSkipBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status === 'LOBBY') return;
  clearMinigameTimers();
  isAnimatingTurn = false;
  showToast('⏭️ Turno saltado por el anfitrión.', 'gold', 2200);
  await client.updatePath('', {
    inputs: null,
    activeEvent: null,
    pendingAction: null,
    minigame: null
  });
  await advanceTurn();
});

els.hostForceMgEndBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status !== 'MINIGAME') return;
  showToast('⏹️ Minijuego cerrado por el anfitrión.', 'gold', 2200);
  await finishMinigame(roomState.minigame?.nonce, true);
});

els.hostLaunchMgBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status === 'LOBBY' || roomState.meta?.status === 'PODIUM') return;
  const type = els.hostMgSelect.value || 'RANDOM';
  await launchMinigame(type);
});

els.hostResetBtn.addEventListener('click', async () => {
  if (!resetConfirmArmed) {
    resetConfirmArmed = true;
    els.hostResetBtn.textContent = '¿Confirmar?';
    if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
    resetConfirmTimer = setTimeout(() => {
      resetConfirmArmed = false;
      els.hostResetBtn.textContent = 'Reiniciar';
    }, 3500);
    return;
  }
  resetConfirmArmed = false;
  if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
  els.hostResetBtn.textContent = 'Reiniciar';

  await resetRoomToLobby();
});

/* ============================================================================
 * ARRANQUE Y SUSCRIPCIÓN EN TIEMPO REAL
 * ============================================================================ */

async function connectToRoom(targetCode) {
  client = createRoomClient(targetCode);

  const existing = await client.getOnce('');
  if (!existing) {
    await client.setPath('', createInitialRoomState(targetCode, DEFAULT_GIFT_COUNT, {}));
  } else {
    // Recuperación segura si la TV se recargó durante una animación local
    const st = existing.meta?.status;
    if (st === 'ROLLING' || st === 'MOVING' || st === 'EVENT_CARD') {
      await client.updatePath('', {
        activeEvent: null,
        'meta/status': 'BOARD_TURN'
      });
    } else if (st === 'MINIGAME' && existing.minigame?.phase === 'PLAYING') {
      const remaining = Math.max(2500, (MINIGAME_META[existing.minigame.id]?.timeoutMs || 12000) - 2000);
      minigameTimer = setTimeout(() => finishMinigame(existing.minigame.nonce, true), remaining);
    } else if (st === 'PODIUM') {
      confetti.burst(100, true);
    }
  }

  unsubscribeRoom = client.subscribe('', async (state) => {
    if (!state) return;
    renderRoom(state);

    if (!initializedRoom) {
      knownPlayerIds = new Set(Object.keys(state.players || {}));
      initializedRoom = true;
    }

    await syncLateJoiners(state);

    // Procesar inputs entrantes de los móviles
    const status = state.meta?.status;
    if (status === 'BOARD_TURN' && state.inputs?.roll) {
      handleDiceInput(state.inputs.roll);
    } else if (status === 'CHEST_SELECTION' && state.inputs?.chestChoice) {
      handleChestChoice(state.inputs.chestChoice);
    } else if (status === 'STEAL_SELECTION' && state.inputs?.stealChoice) {
      handleStealChoice(state.inputs.stealChoice);
    } else if (status === 'FINAL_SWAP' && state.inputs?.finalSwapChoice) {
      handleFinalSwapChoice(state.inputs.finalSwapChoice);
    } else if (status === 'MINIGAME' && state.minigame?.phase === 'PLAYING') {
      const turnOrder = normalizeTurnOrder(state.turnOrder, state.players || {});
      const results = state.minigame.results || {};
      const allAnswered = turnOrder.length > 0 && turnOrder.every((pid) => Boolean(results[pid]));
      if (allAnswered) {
        finishMinigame(state.minigame.nonce, false);
      }
    }
  });
}

async function bootstrap() {
  buildBoardDom();
  renderQrCodes();

  if (isDemoMode()) {
    els.demoBadge.classList.remove('hidden');
  }

  if (!isFirebaseConfigured() && !isDemoMode()) {
    els.firebaseWarning.classList.remove('hidden');
    els.statusText.textContent = 'Configuración de Firebase pendiente';
    return;
  }

  // Redibujar conectores y fichas al redimensionar pantalla (una sola vez)
  if (typeof ResizeObserver !== 'undefined' && !resizeObserverAttached) {
    resizeObserverAttached = true;
    const ro = new ResizeObserver(() => {
      if (roomState && roomState.meta?.status !== 'LOBBY') {
        drawBoardConnections();
        renderTokens(roomState);
      }
    });
    ro.observe(els.boardWrapper);
  }

  await connectToRoom(roomCode);
}

bootstrap();
