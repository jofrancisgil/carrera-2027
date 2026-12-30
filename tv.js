/**
 * ============================================================================
 * CARRERA HACIA 2027 — ISLA PIXEL PARTY (PANTALLA ANFITRIÓN TV)
 * ============================================================================
 * Máquina de estados autoritativa bajo `/rooms/{roomCode}` estilo Mario Party:
 *   - Tablero circular de 32 casillas (perímetro 11×7) sobre Isla Pixel Art.
 *   - 1 sola casilla de Cofre Móvil (`giftTileIndex`) que se activa al pasar
 *     o caer en ella y salta al azar a otra casilla del circuito.
 *   - 7 minijuegos simultáneos (3 victorias ⭐ = Regalo).
 *   - Al abrir la última caja libre se activa 1 ÚLTIMA RONDA DE ROBOS y
 *     después se cierra en el Podio Final.
 *   - Cambio de sala en caliente, expulsión de jugadores y barra de anfitrión.
 */

import {
  BOARD_TILES,
  TILE_TYPES,
  GIFT_CATALOG,
  EVENTS,
  VOTING_PROMPTS,
  TRIVIA_QUESTIONS,
  ESTIMATION_QUESTIONS,
  RESOLUTION_PROMPTS,
  IMPOSTOR_PAIRS,
  MINIGAME_META,
  MINIGAME_WINS_FOR_GIFT,
  DEFAULT_GIFT_COUNT,
  MAX_GIFTS,
  MAX_STEALS_BEFORE_LOCK,
  getCharacterById
} from './game-data.js';
import {
  PIXEL_SPRITES,
  getPixelDieFace,
  getTileSprite,
  renderAvatarHtml,
  IslandCanvasRenderer
} from './island-art.js';
import {
  createRoomClient,
  isFirebaseConfigured,
  isDemoMode
} from './firebase-config.js';
import { soundEngine } from './audio.js';

const TV_ROOM_STORAGE_KEY = 'carrera2027_tv_room';
const ALLOWED_ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BOARD_LEN = BOARD_TILES.length; // 32 casillas en bucle
const WINS_FOR_GIFT = Number(MINIGAME_WINS_FOR_GIFT) || 3;
const GAME_INTRO_DURATION_MS = 11000;

/* ============================================================================
 * UTILIDADES Y GEOMETRÍA CIRCULAR (11 × 7)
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

function wrapTile(index) {
  return ((Number(index) || 0) % BOARD_LEN + BOARD_LEN) % BOARD_LEN;
}

function getLoopGridCoords(index) {
  const i = wrapTile(index);
  if (i <= 10) return { row: 0, col: i };
  if (i <= 15) return { row: i - 10, col: 10 };
  if (i <= 26) return { row: 6, col: 10 - (i - 16) };
  return { row: 6 - (i - 26), col: 0 };
}

function pickRandomGiftTile(prevIndex = null, avoidPos = 0) {
  const avoid = wrapTile(avoidPos);
  const candidates = [];
  for (let i = 1; i < BOARD_LEN; i++) {
    if (prevIndex !== null && i === prevIndex) continue;
    const forwardDist = (i - avoid + BOARD_LEN) % BOARD_LEN;
    if (forwardDist >= 8) candidates.push(i);
  }
  if (candidates.length === 0) {
    for (let i = 1; i < BOARD_LEN; i++) {
      if (i !== prevIndex) candidates.push(i);
    }
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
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
      characterId: p.characterId || null,
      pos: 0,
      minigameWins: 0,
      totalMinigameWins: 0,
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
      finalRoundActive: false,
      finalRoundTurnsLeft: 0,
      lastUpdated: Date.now()
    },
    players: cleanPlayers,
    turnOrder,
    turnIndex: 0,
    gifts: buildInitialGifts(giftCount),
    giftTileIndex: pickRandomGiftTile(null, 0),
    gameIntro: null,
    dice: null,
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    usedEventIds: {},
    usedTriviaIds: {},
    usedMinigameIds: {},
    lastMinigameId: null,
    inputs: null
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ============================================================================
 * CONFETI FESTIVO PIXEL ART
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

  burst(count = 100, continuous = false) {
    this.continuous = continuous;
    const colors = ['#ffe066', '#f6bc27', '#38bdf8', '#fb3b64', '#22c55e', '#fff9ec'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: -16 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 2.5 + Math.random() * 4.2,
        size: 6 + Math.floor(Math.random() * 3) * 3,
        color: colors[i % colors.length]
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

    if (this.continuous && this.particles.length < 90) {
      this.burst(14, true);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.y > this.canvas.height + 24) {
        if (this.continuous) {
          p.y = -12;
          p.x = Math.random() * this.canvas.width;
        } else {
          this.particles.splice(i, 1);
          continue;
        }
      }
      ctx.fillStyle = '#140e24';
      ctx.fillRect(Math.round(p.x) + 1, Math.round(p.y) + 1, p.size, p.size);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }

    if (this.particles.length === 0 && !this.continuous) {
      this.running = false;
      return;
    }
    this.rafId = requestAnimationFrame(() => this.loop());
  }
}

/* ============================================================================
 * ESTADO LOCAL Y REFERENCIAS DOM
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
  islandCanvas: document.getElementById('island-canvas'),
  boardSvgLines: document.getElementById('board-svg-lines'),
  boardGrid: document.getElementById('board-grid'),
  islandCenterHud: document.getElementById('island-center-hud'),
  islandHudTitle: document.getElementById('island-hud-title'),
  islandHudSub: document.getElementById('island-hud-sub'),
  islandHudStats: document.getElementById('island-hud-stats'),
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
const islandArt = new IslandCanvasRenderer(els.islandCanvas);

let client = null;
let unsubscribeRoom = null;
let roomState = null;
let isAnimatingTurn = false;
let initializedRoom = false;
let toastTimer = null;
let introTimer = null;
let introCountdownInterval = null;
let isStartingFirstTurn = false;
let minigameTimer = null;
let minigamePostResultTimer = null;
let bellFlashTimer = null;
let finishingMinigameNonce = null;
let resetConfirmArmed = false;
let resetConfirmTimer = null;
let armedRemovePlayerId = null;
let armedRemoveTimer = null;
let resizeObserverAttached = false;
const processedNonces = new Set();
let knownPlayerIds = new Set();

/* ============================================================================
 * AUDIO, QR Y TABLERO CIRCULAR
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
    colorDark: '#140e24',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M
  });

  els.cornerQrBox.innerHTML = '';
  new window.QRCode(els.cornerQrBox, {
    text: joinUrl,
    width: 80,
    height: 80,
    colorDark: '#140e24',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M
  });
}

function buildBoardDom() {
  // Eliminar casillas previas conservando el HUD central de la isla
  els.boardGrid.querySelectorAll('.board-tile').forEach((node) => node.remove());

  BOARD_TILES.forEach((tile) => {
    const { row, col } = getLoopGridCoords(tile.index);
    const typeMeta = TILE_TYPES[tile.type] || TILE_TYPES.NORMAL;
    const cell = document.createElement('div');
    cell.className = `board-tile ${typeMeta.colorClass}`;
    cell.dataset.tileIndex = String(tile.index);
    cell.style.gridRow = String(row + 1);
    cell.style.gridColumn = String(col + 1);
    cell.innerHTML = `
      <div class="tile-head">
        <span class="tile-num">${tile.index === 0 ? 'INICIO' : `#${tile.index}`}</span>
      </div>
      <div class="tile-icon">${getTileSprite(tile.type)}</div>
      <div class="tile-label">${escapeHtml(tile.label)}</div>
    `;
    els.boardGrid.appendChild(cell);
  });
}

function drawBoardConnections() {
  const wrapperRect = els.boardWrapper.getBoundingClientRect();
  if (!wrapperRect.width || !wrapperRect.height) return;

  const points = [];
  for (let i = 0; i < BOARD_LEN; i++) {
    const el = els.boardGrid.querySelector(`[data-tile-index="${i}"]`);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    points.push({
      x: r.left - wrapperRect.left + r.width / 2,
      y: r.top - wrapperRect.top + r.height / 2
    });
  }

  if (points.length < 3) return;
  const d = `${points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} Z`;
  els.boardSvgLines.setAttribute('viewBox', `0 0 ${wrapperRect.width} ${wrapperRect.height}`);
  els.boardSvgLines.innerHTML = `
    <path d="${d}" fill="none" stroke="rgba(20, 14, 36, 0.7)" stroke-width="10" stroke-linejoin="miter" />
    <path d="${d}" fill="none" stroke="rgba(249, 219, 133, 0.65)" stroke-width="4" stroke-dasharray="8 8" stroke-linejoin="miter" />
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
 * HELPERS DE REGALOS
 * ============================================================================ */

function getFreeGifts(state) {
  return Object.values(state.gifts || {}).filter((g) => !g.ownerId);
}

function getStealableGifts(state, thiefId) {
  return Object.values(state.gifts || {}).filter(
    (g) => g.ownerId && g.ownerId !== thiefId && !g.locked && Number(g.stealCount || 0) < MAX_STEALS_BEFORE_LOCK
  );
}

function getPlayerSwappableGifts(state, playerId) {
  return Object.values(state.gifts || {}).filter(
    (g) => g.ownerId === playerId && !g.locked
  );
}

function getOtherSwappableGifts(state, playerId) {
  return Object.values(state.gifts || {}).filter(
    (g) => g.ownerId && g.ownerId !== playerId && !g.locked
  );
}

function hasAnyStealOpportunity(state) {
  const players = Object.keys(state.players || {});
  if (players.length < 2) return false;
  return players.some((pid) => getStealableGifts(state, pid).length > 0);
}

/* ============================================================================
 * RENDERIZADO DE LOBBY, TABLERO, COFRE MÓVIL E INVENTARIO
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
        <div style="font-size: 2rem;">📱 🏝️</div>
        <strong>Esperando al primer invitado…</strong>
        <span>Al escanear el QR, su móvil entra directo a la sala sin escribir el código.</span>
      </div>
    `;
    return;
  }

  els.lobbyPlayersGrid.innerHTML = players.map((p) => {
    const charObj = getCharacterById(p.characterId);
    return `
      <div class="lobby-player-chip" style="${charObj ? `border-color: ${charObj.accent};` : ''}">
        <span class="lobby-player-emoji">${renderAvatarHtml(p, 'char-avatar--md')}</span>
        <span class="lobby-player-name">${escapeHtml(p.name)}</span>
        <button
          class="chip-remove-btn"
          type="button"
          data-remove-player="${escapeHtml(p.id)}"
          title="Eliminar a ${escapeHtml(p.name)}"
          aria-label="Eliminar a ${escapeHtml(p.name)}"
        >✕</button>
      </div>
    `;
  }).join('');
}

function renderIslandHud(state) {
  const freeCount = getFreeGifts(state).length;
  const totalGifts = Object.keys(state.gifts || {}).length;
  const finalRound = Boolean(state.meta?.finalRoundActive);
  const left = Number(state.meta?.finalRoundTurnsLeft || 0);
  const giftTile = state.giftTileIndex !== null && state.giftTileIndex !== undefined
    ? Number(state.giftTileIndex)
    : null;

  document.body.classList.toggle('is-final-round', finalRound);
  islandArt.setFinalRound(finalRound);

  if (finalRound) {
    els.islandHudTitle.innerHTML = `🔥 ÚLTIMA RONDA DE ROBOS`;
    els.islandHudSub.textContent = `¡No quedan cajas libres! Última oportunidad de robar.`;
    els.islandHudStats.innerHTML = `
      <span class="island-stat-chip">⏳ Turnos restantes: ${left}</span>
      <span class="island-stat-chip">${PIXEL_SPRITES.lock} 2 robos = blindado</span>
    `;
    return;
  }

  const tileInfo = giftTile !== null ? BOARD_TILES[wrapTile(giftTile)] : null;
  els.islandHudTitle.innerHTML = `${PIXEL_SPRITES.chest} ISLA PIXEL 2027 ${PIXEL_SPRITES.star}`;
  els.islandHudSub.textContent = freeCount > 0 && tileInfo
    ? `Cofre Móvil en casilla #${tileInfo.index} (${tileInfo.label})`
    : `¡Caza el Cofre o junta ${WINS_FOR_GIFT}⭐ en minijuegos!`;

  els.islandHudStats.innerHTML = `
    <span class="island-stat-chip">${PIXEL_SPRITES.chest} ${freeCount}/${totalGifts} libres</span>
    <span class="island-stat-chip">${PIXEL_SPRITES.star} ${WINS_FOR_GIFT} victorias = regalo</span>
  `;
}

function renderTokensAndGiftSpot(state) {
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const turnIndex = state.turnIndex || 0;
  const activePlayerId = turnOrder[turnIndex] || null;
  const freeCount = getFreeGifts(state).length;
  const activeGiftTile = !state.meta?.finalRoundActive && freeCount > 0 && state.giftTileIndex !== null && state.giftTileIndex !== undefined
    ? wrapTile(state.giftTileIndex)
    : null;

  // Actualizar estado visual de todas las casillas (resaltado activo + Cofre Móvil único)
  els.boardGrid.querySelectorAll('.board-tile').forEach((cell) => {
    const idx = Number(cell.dataset.tileIndex);
    cell.classList.remove('is-highlighted', 'is-gift-spot');
    const oldBeacon = cell.querySelector('.gift-spot-beacon');
    if (oldBeacon) oldBeacon.remove();

    if (activeGiftTile !== null && idx === activeGiftTile) {
      cell.classList.add('is-gift-spot');
      const beacon = document.createElement('div');
      beacon.className = 'gift-spot-beacon';
      beacon.innerHTML = `${PIXEL_SPRITES.chest}<span class="gift-spot-tag">REGALO</span>`;
      cell.appendChild(beacon);
    }
  });

  if (activePlayerId && playersMap[activePlayerId]) {
    const activePos = wrapTile(playersMap[activePlayerId].pos || 0);
    const activeCell = els.boardGrid.querySelector(`[data-tile-index="${activePos}"]`);
    if (activeCell) activeCell.classList.add('is-highlighted');
  }

  // Renderizar fichas de jugadores encima
  const wrapperRect = els.boardWrapper.getBoundingClientRect();
  if (!wrapperRect.width || !wrapperRect.height) return;

  const byTile = new Map();
  for (const pid of turnOrder) {
    const p = playersMap[pid];
    if (!p) continue;
    const pos = wrapTile(p.pos || 0);
    if (!byTile.has(pos)) byTile.set(pos, []);
    byTile.get(pos).push(p);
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
          const radX = Math.min(18, r.width * 0.24);
          const radY = Math.min(14, r.height * 0.22);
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
      const avatarEl = node.querySelector('.token-avatar');
      const avatarKey = `${p.characterId || ''}|${p.emoji || ''}`;
      if (avatarEl.dataset.avatarKey !== avatarKey) {
        const charObj = getCharacterById(p.characterId);
        avatarEl.style.setProperty('--char-accent', charObj?.accent || '#ffffff');
        avatarEl.innerHTML = renderAvatarHtml(p);
        avatarEl.dataset.avatarKey = avatarKey;
      }
      node.querySelector('.token-name').textContent = p.name;
      node.classList.toggle('is-active', p.id === activePlayerId);
      node.style.left = `${(cx + offsets[idx].dx).toFixed(1)}px`;
      node.style.top = `${(cy + offsets[idx].dy).toFixed(1)}px`;
    });
  }

  for (const [pid, node] of existingNodes.entries()) {
    if (!activeIds.has(pid)) node.remove();
  }
}

function renderGiftsSidebar(state) {
  const playersMap = state.players || {};
  const gifts = Object.values(state.gifts || {}).sort((a, b) => Number(a.id) - Number(b.id));
  const ownedCount = gifts.filter((g) => Boolean(g.ownerId)).length;

  els.giftsSummaryCount.textContent = `${ownedCount} / ${gifts.length}`;

  els.giftsList.innerHTML = gifts.map((g) => {
    const owner = g.ownerId ? playersMap[g.ownerId] : null;
    const stealCount = Number(g.stealCount || 0);
    const locked = Boolean(g.locked || stealCount >= MAX_STEALS_BEFORE_LOCK);
    const rowClasses = ['gift-row'];
    if (owner) rowClasses.push('is-owned');
    if (locked) rowClasses.push('is-locked');

    return `
      <div class="${rowClasses.join(' ')}">
        <div class="gift-left">
          <span class="gift-icon">${owner ? escapeHtml(g.icon || '🎁') : PIXEL_SPRITES.chest}</span>
          <div class="gift-meta">
            <div class="gift-name">${escapeHtml(g.label)}</div>
            <div class="gift-owner">${owner ? `${renderAvatarHtml(owner, 'char-avatar--xs')} ${escapeHtml(owner.name)}` : 'Libre en la mesa'}</div>
          </div>
        </div>
        <div class="gift-right">
          ${stealCount > 0 ? `<span class="steal-pill ${stealCount === 1 ? 'warn' : ''}">${stealCount}/2</span>` : ''}
          ${locked ? `<span class="lock-pill" title="Bloqueado permanentemente">${PIXEL_SPRITES.lock}</span>` : ''}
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
        <span>${renderAvatarHtml(p, 'char-avatar--xs')}</span>
        <span>${escapeHtml(p.name)}</span>
        <span class="turn-stars ${wins >= WINS_FOR_GIFT - 1 ? 'is-hot' : ''}" title="Victorias minijuegos (${wins}/${WINS_FOR_GIFT})">⭐${wins}/${WINS_FOR_GIFT}</span>
        <button
          class="chip-remove-btn turn-remove-btn ${isArmed ? 'is-armed' : ''}"
          type="button"
          data-remove-player="${escapeHtml(p.id)}"
          title="${isArmed ? 'Confirmar eliminación' : `Retirar a ${escapeHtml(p.name)}`}"
          aria-label="Retirar a ${escapeHtml(p.name)}"
        >${isArmed ? '!' : '✕'}</button>
      </div>
    `;
  }).join('');
}

function renderOverlay(state) {
  const status = state.meta?.status || 'LOBBY';
  const playersMap = state.players || {};

  if (status === 'GAME_INTRO') {
    const startedAt = Number(state.gameIntro?.startedAt || state.meta?.introStartedAt || Date.now());
    const durationMs = Number(state.gameIntro?.durationMs || GAME_INTRO_DURATION_MS);
    const secsLeft = Math.max(1, Math.ceil((startedAt + durationMs - Date.now()) / 1000));
    els.tvOverlay.classList.remove('hidden');

    if (els.overlayCard.dataset.overlayKind === 'GAME_INTRO') {
      const cdEl = document.getElementById('intro-countdown');
      if (cdEl) cdEl.textContent = `Empezando en ${secsLeft}s…`;
      return;
    }

    els.overlayCard.dataset.overlayKind = 'GAME_INTRO';
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🏝️ Isla Pixel Party · Reglas rápidas</span>
      <h2 class="overlay-title">📜 ¡Cómo se juega!</h2>
      <div class="intro-rules-grid">
        <div class="intro-rule-item">
          <div class="intro-rule-icon" aria-hidden="true">🎲</div>
          <div class="intro-rule-body">
            <strong>Tira el dado</strong>
            <span>Avanza por la isla desde tu móvil.</span>
          </div>
        </div>
        <div class="intro-rule-item">
          <div class="intro-rule-icon" aria-hidden="true">🎁</div>
          <div class="intro-rule-body">
            <strong>Cofre Móvil</strong>
            <span>Cae exactamente en el cofre dorado para abrir un regalo real (luego salta a otra casilla).</span>
          </div>
        </div>
        <div class="intro-rule-item">
          <div class="intro-rule-icon" aria-hidden="true">⭐</div>
          <div class="intro-rule-body">
            <strong>Minijuegos (3/3)</strong>
            <span>Gana 3 minijuegos para conseguir un regalo extra.</span>
          </div>
        </div>
        <div class="intro-rule-item">
          <div class="intro-rule-icon" aria-hidden="true">🔒</div>
          <div class="intro-rule-body">
            <strong>Robos y Final</strong>
            <span>Un regalo robado 2 veces queda bloqueado. Al abrirse el último, ¡Última Ronda de Robos!</span>
          </div>
        </div>
      </div>
      <div class="intro-footer">
        <button id="intro-continue-btn" class="btn btn-gold intro-start-btn" type="button">▶️ ¡Empezar partida!</button>
        <div id="intro-countdown" class="intro-countdown">Empezando en ${secsLeft}s…</div>
      </div>
    `;
    return;
  }

  if (status === 'ROLLING' && state.dice) {
    const roller = playersMap[state.dice.playerId];
    els.overlayCard.dataset.overlayKind = 'ROLLING';
    els.tvOverlay.classList.remove('hidden');
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">Tirada de dado</span>
      <h2 class="overlay-title">${roller ? `${renderAvatarHtml(roller, 'char-avatar--md')} ${escapeHtml(roller.name)}` : 'Jugador'} lanza el dado</h2>
      <div id="tv-dice-cube" class="dice-cube">${getPixelDieFace(1)}</div>
      <p class="overlay-desc">Avanzando por la Isla Pixel Party…</p>
    `;
    return;
  }

  if (status === 'EVENT_CARD' && state.activeEvent) {
    const ev = state.activeEvent;
    const player = playersMap[ev.playerId];
    els.overlayCard.dataset.overlayKind = 'EVENT_CARD';
    els.tvOverlay.classList.remove('hidden');
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🗿 Tótem Tiki · Evento Sorpresa</span>
      <div style="font-size: 3.4rem; line-height: 1; margin: 6px 0;">${escapeHtml(ev.icon || '✨')}</div>
      <h2 class="overlay-title">${escapeHtml(ev.title)}</h2>
      <p class="overlay-desc">${escapeHtml(ev.description)}</p>
      <div style="font-weight: 700; color: var(--gold-300);">
        ${player ? `Para ${renderAvatarHtml(player, 'char-avatar--sm')} ${escapeHtml(player.name)}` : ''}
      </div>
    `;
    return;
  }

  if (status === 'MINIGAME' && state.minigame) {
    els.overlayCard.dataset.overlayKind = 'MINIGAME';
    renderMinigameOverlay(state);
    return;
  }

  if (status === 'PODIUM') {
    const gifts = Object.values(state.gifts || {}).sort((a, b) => Number(a.id) - Number(b.id));
    const giftCounts = {};
    gifts.forEach((g) => {
      if (g.ownerId) giftCounts[g.ownerId] = (giftCounts[g.ownerId] || 0) + 1;
    });
    const playersList = Object.values(playersMap);
    const maxGifts = Math.max(0, ...playersList.map((p) => giftCounts[p.id] || 0));
    const giftChamps = maxGifts > 0 ? playersList.filter((p) => (giftCounts[p.id] || 0) === maxGifts) : [];
    const maxMgWins = Math.max(0, ...playersList.map((p) => Number(p.totalMinigameWins || 0)));
    const mgChamps = maxMgWins > 0 ? playersList.filter((p) => Number(p.totalMinigameWins || 0) === maxMgWins) : [];

    els.overlayCard.dataset.overlayKind = 'PODIUM';
    els.tvOverlay.classList.remove('hidden');
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🎆 ¡FELIZ 2027! · FIN DE LA FIESTA</span>
      <h2 class="overlay-title">🏆 Podio Final de la Isla</h2>
      <div class="podium-awards">
        ${giftChamps.length ? `<span class="podium-award-chip">🎁 Más regalos (${maxGifts}): ${giftChamps.map((p) => `${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)}`).join(', ')}</span>` : ''}
        ${mgChamps.length ? `<span class="podium-award-chip">🎮 Rey Arcade (${maxMgWins} victorias): ${mgChamps.map((p) => `${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)}`).join(', ')}</span>` : ''}
      </div>
      <div class="podium-grid">
        ${gifts.map((g) => {
          const owner = g.ownerId ? playersMap[g.ownerId] : null;
          return `
            <div class="podium-item">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)}</strong>
                ${g.locked ? PIXEL_SPRITES.lock : ''}
              </div>
              <div style="margin-top:6px; color: var(--gold-100); font-size: 1.05rem;">
                ${owner ? `${renderAvatarHtml(owner, 'char-avatar--sm')} <strong>${escapeHtml(owner.name)}</strong>` : '<span style="color: var(--text-soft);">Sin abrir</span>'}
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

  els.overlayCard.dataset.overlayKind = '';
  els.tvOverlay.classList.add('hidden');
}

function renderMinigameOverlay(state) {
  const mg = state.minigame;
  const meta = MINIGAME_META[mg.id] || { title: mg.id, icon: '🎮', shortRule: '' };
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const results = mg.results || {};
  const votes = mg.votes || {};
  const letters = ['A', 'B', 'C', 'D'];

  els.tvOverlay.classList.remove('hidden');

  if (mg.phase === 'INTRO') {
    const introExtra = mg.prompt
      ? `<div class="trivia-question-box">“${escapeHtml(mg.prompt)}”</div>`
      : mg.estimation?.prompt
        ? `<div class="trivia-question-box">${escapeHtml(mg.estimation.prompt)}</div>`
        : '';
    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🎮 Arena Arcade</span>
      <div style="font-size: 3.3rem; line-height: 1; margin: 6px 0;">${escapeHtml(meta.icon)}</div>
      <h2 class="overlay-title">${escapeHtml(meta.title)}</h2>
      <p class="overlay-desc">${escapeHtml(meta.shortRule)}</p>
      ${introExtra}
      <div style="font-weight: 700; color: #86efac;">¡Preparaos en vuestros móviles!</div>
    `;
    return;
  }

  if (mg.phase === 'PLAYING') {
    const bellHtml = mg.id === 'BELL_REFLEX'
      ? `<div id="tv-bell-stage" class="bell-stage-tv ${mg.bellLit ? 'state-gold' : 'state-red'}">
           ${mg.bellLit ? '🔔 ¡CAMPANADA! ¡PULSA!' : '🍅 Cuartos… ¡No pulses aún!'}
         </div>`
      : '';

    const bombHtml = mg.id === 'OLD_YEAR_BOMB'
      ? `<div class="bell-stage-tv ${mg.bombExploded ? 'state-red' : 'state-gold'}">
           ${mg.bombExploded ? '💥 ¡BOOOOM! AÑO VIEJO EXPLOTADO' : '💣 Mecha encendida… ¡A ver quién aguanta más!'}
         </div>`
      : '';

    const promptHtml = (mg.id === 'GROUP_VOTE' || mg.id === 'RESOLUTION_FACTORY') && mg.prompt
      ? `<div class="trivia-question-box">“${escapeHtml(mg.prompt)}”</div>`
      : '';

    const estHtml = mg.id === 'PRICE_IS_RIGHT' && mg.estimation
      ? `<div class="trivia-question-box">${escapeHtml(mg.estimation.prompt)}</div>`
      : '';

    const stroopHtml = mg.id === 'STROOP_COLOR'
      ? `<div class="mg-reward-banner">${mg.stroopMode === 'WORD' ? '📝 MODO: Pulsa lo que DICE LA PALABRA' : '🎨 MODO: Pulsa el COLOR DE LA TINTA'}</div>`
      : '';

    const impostorHtml = mg.id === 'DINNER_IMPOSTOR'
      ? `<div class="mg-reward-banner">🤫 Mirad vuestra palabra secreta en el móvil y escribid <strong>1 pista</strong> sin delataros.</div>`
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
          <div style="font-weight: 700; color: var(--gold-300);">🥂 ¡Clava el brindis en el centro exacto (50.0%)!</div>
          <div class="toast-balance-track"><div class="toast-balance-zone"></div></div>
        </div>
      `
      : '';

    const chips = turnOrder.map((pid) => {
      const p = playersMap[pid];
      if (!p) return '';
      const r = results[pid];
      if (mg.id === 'GRAPES_HUNT') {
        const completed = Boolean(r && r.completed);
        const label = completed ? `🍇 12/12 ${(Number(r.elapsedMs || 0) / 1000).toFixed(2)}s` : '⏳';
        return `<span class="sub-chip ${completed ? 'done' : ''}">${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)} ${label}</span>`;
      }
      if ((mg.id === 'BELL_REFLEX' && r && r.disqualified) || (mg.id === 'OLD_YEAR_BOMB' && r && r.exploded)) {
        return `<span class="sub-chip">${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)} 💥</span>`;
      }
      const done = Boolean(r);
      return `<span class="sub-chip ${done ? 'done' : ''}">${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)} ${done ? '✅' : '⏳'}</span>`;
    }).join('');

    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🎮 En juego · ${escapeHtml(meta.title)}</span>
      <h2 class="overlay-title">${mg.id === 'TRIVIA_FLASH' ? '¡Responde rápido!' : mg.id === 'RESOLUTION_FACTORY' ? '¡Escribid vuestro propósito!' : mg.id === 'DINNER_IMPOSTOR' ? '¡Escribid vuestra pista!' : '¡Jugad en los móviles!'}</h2>
      <p class="overlay-desc">${escapeHtml(meta.shortRule)}</p>
      ${promptHtml}
      ${estHtml}
      ${stroopHtml}
      ${impostorHtml}
      ${triviaHtml}
      ${toastHtml}
      ${bellHtml}
      ${bombHtml}
      <div class="submission-chips">${chips}</div>
    `;
    return;
  }

  if (mg.phase === 'VOTING') {
    const entries = Array.isArray(mg.entries) ? mg.entries : [];
    const cardsHtml = mg.id === 'RESOLUTION_FACTORY'
      ? `
        <div class="trivia-question-box">“${escapeHtml(mg.prompt || '')}”</div>
        <div class="mg-entries-grid">
          ${entries.map((e, idx) => `
            <div class="mg-entry-card">
              <span class="mg-entry-tag">OPCIÓN #${idx + 1}</span>
              “${escapeHtml(e.text)}”
            </div>
          `).join('')}
        </div>
      `
      : `
        <div class="mg-entries-grid">
          ${entries.map((e) => {
            const p = playersMap[e.playerId];
            return `
              <div class="mg-entry-card">
                <span class="mg-entry-tag">${p ? `${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)}` : 'Jugador'}</span>
                Pista: “${escapeHtml(e.clue)}”
              </div>
            `;
          }).join('')}
        </div>
      `;

    const voteChips = turnOrder.map((pid) => {
      const p = playersMap[pid];
      if (!p) return '';
      const voted = Boolean(votes[pid]);
      return `<span class="sub-chip ${voted ? 'done' : ''}">${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)} ${voted ? '🗳️' : '⏳'}</span>`;
    }).join('');

    els.overlayCard.innerHTML = `
      <span class="overlay-kicker">🗳️ Fase de Votación · ${escapeHtml(meta.title)}</span>
      <h2 class="overlay-title">${mg.id === 'DINNER_IMPOSTOR' ? '🕵️ ¿Quién es el Impostor?' : '✍️ ¡Votad vuestra favorita!'}</h2>
      ${cardsHtml}
      <div class="submission-chips">${voteChips}</div>
    `;
    return;
  }

  const winner = mg.winnerId ? playersMap[mg.winnerId] : null;
  const rows = Array.isArray(mg.ranking) ? mg.ranking : [];
  let revealHtml = '';
  if (mg.id === 'TRIVIA_FLASH' && mg.question) {
    const idx = Number(mg.question.correctIndex);
    const optText = mg.question.options?.[idx] ?? '';
    revealHtml = `<div class="mg-reward-banner">✅ Respuesta correcta: <strong>${letters[idx] || idx + 1}) ${escapeHtml(optText)}</strong></div>`;
  } else if (mg.id === 'PRICE_IS_RIGHT' && mg.estimation) {
    revealHtml = `<div class="mg-reward-banner">🎯 Valor exacto: <strong>${escapeHtml(mg.estimation.answer)}${escapeHtml(mg.estimation.unit || '')}</strong></div>`;
  } else if (mg.id === 'DINNER_IMPOSTOR' && mg.impostorData) {
    const imp = playersMap[mg.impostorData.impostorId];
    revealHtml = `<div class="mg-reward-banner">🕵️ El impostor era <strong>${imp ? `${renderAvatarHtml(imp, 'char-avatar--xs')} ${escapeHtml(imp.name)}` : '?'}</strong> · Palabra: <strong>${escapeHtml(mg.impostorData.secretWord)}</strong> (Impostor: ${escapeHtml(mg.impostorData.decoyWord)})</div>`;
  } else if (mg.id === 'OLD_YEAR_BOMB' && mg.bombFuseMs) {
    revealHtml = `<div class="mg-reward-banner">💣 La bomba explotó a los <strong>${(Number(mg.bombFuseMs) / 1000).toFixed(2)}s</strong></div>`;
  }

  const rewardBannerHtml = mg.rewardBanner
    ? `<div class="mg-reward-banner ${mg.earnedGift ? 'is-gift' : ''}">${escapeHtml(mg.rewardBanner)}</div>`
    : '';

  els.overlayCard.innerHTML = `
    <span class="overlay-kicker">🏁 Resultado · ${escapeHtml(meta.title)}</span>
    <h2 class="overlay-title">${winner ? `🏆 ¡Gana ${renderAvatarHtml(winner, 'char-avatar--md')} ${escapeHtml(winner.name)}!` : '😅 ¡Sin ganador!'}</h2>
    <p class="overlay-desc" style="margin-bottom: 8px;">${escapeHtml(mg.summary || '')}</p>
    ${revealHtml}
    ${rewardBannerHtml}
    <div class="results-list">
      ${rows.map((r, idx) => {
        const p = playersMap[r.playerId];
        if (!p) return '';
        return `
          <div class="result-row ${r.playerId === mg.winnerId ? 'is-winner' : ''}">
            <span><strong>#${idx + 1}</strong> ${renderAvatarHtml(p, 'char-avatar--xs')} ${escapeHtml(p.name)}</span>
            <span class="mono" style="font-size:0.65rem; color: var(--gold-300);">${escapeHtml(r.detail)}</span>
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
  const finalRound = Boolean(state.meta?.finalRoundActive);

  const isLobby = status === 'LOBBY';
  els.lobbyView.classList.toggle('hidden', !isLobby);
  els.gameView.classList.toggle('hidden', isLobby);
  els.cornerQrWidget.classList.toggle('hidden', isLobby);

  if (isLobby) {
    islandArt.stop();
    document.body.classList.remove('is-final-round');
    els.overlayCard.dataset.overlayKind = '';
    els.tvOverlay.classList.add('hidden');
    els.statusText.textContent = `Lobby abierto · Sala ${roomCode}`;
    renderLobby(state);
  } else {
    islandArt.start();
    islandArt.setCelebration(status === 'PODIUM');
    renderIslandHud(state);
    requestAnimationFrame(() => {
      drawBoardConnections();
      renderTokensAndGiftSpot(state);
    });
    renderGiftsSidebar(state);
    renderOverlay(state);

    if (status === 'GAME_INTRO') {
      els.statusText.textContent = '📜 Explicación rápida de la partida';
      els.activeTurnText.textContent = '📜 ¡Cómo se juega! Preparando el primer turno…';
    } else if (status === 'BOARD_TURN' && activePlayer) {
      els.statusText.textContent = finalRound
        ? `🔥 Última Ronda (${state.meta.finalRoundTurnsLeft}) · Turno de ${activePlayer.emoji} ${activePlayer.name}`
        : `Turno de ${activePlayer.emoji} ${activePlayer.name}`;
      els.activeTurnText.textContent = finalRound
        ? `🔥 Última Ronda — ¡${activePlayer.emoji} ${activePlayer.name} tira para robar!`
        : `Turno de ${activePlayer.emoji} ${activePlayer.name} — ¡Tira el dado!`;
    } else if (status === 'CHEST_SELECTION' && state.pendingAction) {
      const actor = playersMap[state.pendingAction.playerId];
      els.statusText.textContent = `🎁 ${actor ? actor.emoji + ' ' + actor.name : ''} abre Cofre`;
      els.activeTurnText.textContent = `${actor ? actor.emoji + ' ' + actor.name : ''} elige caja libre`;
    } else if (status === 'STEAL_SELECTION' && state.pendingAction) {
      const actor = playersMap[state.pendingAction.playerId];
      els.statusText.textContent = `🏴‍☠️ ¡${actor ? actor.emoji + ' ' + actor.name : ''} va a ROBAR!`;
      els.activeTurnText.textContent = `¡Cala Pirata! Eligiendo objetivo…`;
    } else if (status === 'SWAP_SELECTION' && state.pendingAction) {
      const actor = playersMap[state.pendingAction.playerId];
      els.statusText.textContent = `🔄 ¡${actor ? actor.emoji + ' ' + actor.name : ''} cambia regalo!`;
      els.activeTurnText.textContent = `¡Cambio de Regalos! Eligiendo intercambio…`;
    } else if (status === 'MINIGAME') {
      els.statusText.textContent = `🎮 Arena Arcade en curso`;
      els.activeTurnText.textContent = `¡Minijuego grupal!`;
    } else if (status === 'PODIUM') {
      els.statusText.textContent = `🎆 ¡Feliz 2027! Podio Final`;
      els.activeTurnText.textContent = `🏆 ¡Partida terminada!`;
    }
  }

  els.hostStartBtn.disabled = !isLobby || Object.keys(playersMap).length === 0;
  els.hostSkipBtn.disabled = isLobby || status === 'PODIUM';
  els.hostForceMgEndBtn.disabled = status !== 'MINIGAME';
  els.hostLaunchMgBtn.disabled = isLobby || status === 'GAME_INTRO' || status === 'MINIGAME' || status === 'PODIUM';
}

/* ============================================================================
 * MÁQUINA DE ESTADOS MARIO PARTY (LOOP CIRCULAR + COFRE MÓVIL)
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
        if (p) showToast(`${p.emoji} ${p.name} llegó a la isla`, 'blue', 2200);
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

async function finishGameToPodium() {
  clearMinigameTimers();
  soundEngine.playVictoryFanfare();
  islandArt.setCelebration(true);
  islandArt.triggerFireworkBurst(5);
  confetti.burst(150, true);
  await client.updatePath('', {
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    giftTileIndex: null,
    'meta/finalRoundActive': false,
    'meta/finalRoundTurnsLeft': 0,
    'meta/status': 'PODIUM',
    'meta/lastUpdated': Date.now()
  });
}

async function activateFinalRoundOrPodium(lastOpenerId) {
  const latest = await client.getOnce('');
  if (!latest) return;
  const playersMap = latest.players || {};
  const turnOrder = normalizeTurnOrder(latest.turnOrder, playersMap);

  if (turnOrder.length < 2 || !hasAnyStealOpportunity(latest)) {
    showToast('🎆 ¡Último regalo abierto! No hay robos posibles: ¡al Podio!', 'gold', 3200);
    await sleep(1600);
    await finishGameToPodium();
    return;
  }

  const currentIdx = Number(latest.turnIndex || 0) % turnOrder.length;
  const nextIndex = (currentIdx + 1) % turnOrder.length;
  const totalTurns = turnOrder.length;

  soundEngine.playFinalRoundAlarm();
  islandArt.setFinalRound(true);
  islandArt.triggerFireworkBurst(4);
  showToast(`🔥 ¡ÚLTIMO REGALO ABIERTO! Empieza la ÚLTIMA RONDA DE ROBOS (${totalTurns} turnos)`, 'red', 4200);

  await client.updatePath('', {
    giftTileIndex: null,
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    turnOrder,
    turnIndex: nextIndex,
    'meta/finalRoundActive': true,
    'meta/finalRoundTurnsLeft': totalTurns,
    'meta/status': 'BOARD_TURN',
    'meta/lastUpdated': Date.now()
  });
}

async function advanceTurn(customNextIndex = null, { countTowardFinalRound = true } = {}) {
  const latest = await client.getOnce('');
  if (!latest) return;
  const playersMap = latest.players || {};
  const turnOrder = normalizeTurnOrder(latest.turnOrder, playersMap);
  if (turnOrder.length === 0) return;

  if (latest.meta?.finalRoundActive) {
    if (!hasAnyStealOpportunity(latest)) {
      await finishGameToPodium();
      return;
    }
    const left = Number(latest.meta?.finalRoundTurnsLeft || 0);
    const nextLeft = countTowardFinalRound ? left - 1 : left;
    if (nextLeft <= 0) {
      await finishGameToPodium();
      return;
    }
    const currentIdx = Number(latest.turnIndex || 0) % turnOrder.length;
    const nextIndex = customNextIndex !== null ? customNextIndex % turnOrder.length : (currentIdx + 1) % turnOrder.length;
    await client.updatePath('', {
      turnOrder,
      turnIndex: nextIndex,
      pendingAction: null,
      activeEvent: null,
      minigame: null,
      'meta/finalRoundTurnsLeft': nextLeft,
      'meta/status': 'BOARD_TURN',
      'meta/lastUpdated': Date.now()
    });
    return;
  }

  const currentIdx = Number(latest.turnIndex || 0) % turnOrder.length;
  const nextIndex = customNextIndex !== null ? customNextIndex % turnOrder.length : (currentIdx + 1) % turnOrder.length;
  const round = nextIndex === 0 ? Number(latest.meta?.round || 1) + 1 : Number(latest.meta?.round || 1);

  await client.updatePath('', {
    turnOrder,
    turnIndex: nextIndex,
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    'meta/round': round,
    'meta/status': 'BOARD_TURN',
    'meta/lastUpdated': Date.now()
  });
}

function clearIntroTimers() {
  if (introTimer) {
    clearTimeout(introTimer);
    introTimer = null;
  }
  if (introCountdownInterval) {
    clearInterval(introCountdownInterval);
    introCountdownInterval = null;
  }
}

function scheduleGameIntroTimers(startedAt, durationMs = GAME_INTRO_DURATION_MS) {
  clearIntroTimers();
  const endAt = startedAt + durationMs;
  const remainingMs = Math.max(0, endAt - Date.now());

  const updateCountdownText = () => {
    const cdEl = document.getElementById('intro-countdown');
    if (!cdEl) return;
    const secs = Math.max(1, Math.ceil((endAt - Date.now()) / 1000));
    cdEl.textContent = `Empezando en ${secs}s…`;
  };

  updateCountdownText();
  introCountdownInterval = setInterval(updateCountdownText, 250);
  introTimer = setTimeout(() => {
    beginFirstTurn();
  }, remainingMs);
}

async function beginFirstTurn() {
  clearIntroTimers();
  if (!client || isStartingFirstTurn) return;
  if (roomState && roomState.meta?.status !== 'GAME_INTRO') return;

  isStartingFirstTurn = true;
  try {
    soundEngine.playCountdownTick(true);
    await client.updatePath('', {
      gameIntro: null,
      'meta/status': 'BOARD_TURN',
      'meta/lastUpdated': Date.now()
    });
  } finally {
    isStartingFirstTurn = false;
  }
}

async function startGame() {
  if (!roomState) return;
  const playersMap = roomState.players || {};
  const turnOrder = normalizeTurnOrder(roomState.turnOrder, playersMap);
  if (turnOrder.length === 0) {
    showToast('Necesitas al menos 1 jugador conectado para zarpar.', 'red');
    return;
  }
  const giftCount = roomState.meta?.giftCount || DEFAULT_GIFT_COUNT;
  const gifts = roomState.gifts && Object.keys(roomState.gifts).length === giftCount
    ? roomState.gifts
    : buildInitialGifts(giftCount);

  clearMinigameTimers();
  const initialGiftTile = pickRandomGiftTile(null, 0);
  const now = Date.now();
  soundEngine.playCountdownTick(true);
  islandArt.triggerFireworkBurst(3);

  await client.updatePath('', {
    turnOrder,
    turnIndex: 0,
    gifts,
    giftTileIndex: initialGiftTile,
    gameIntro: { startedAt: now, durationMs: GAME_INTRO_DURATION_MS },
    pendingAction: null,
    activeEvent: null,
    minigame: null,
    usedMinigameIds: {},
    lastMinigameId: null,
    inputs: null,
    'meta/finalRoundActive': false,
    'meta/finalRoundTurnsLeft': 0,
    'meta/round': 1,
    'meta/introStartedAt': now,
    'meta/status': 'GAME_INTRO',
    'meta/lastUpdated': now
  });

  scheduleGameIntroTimers(now, GAME_INTRO_DURATION_MS);
}

/**
 * Avanza paso a paso en circuito circular (% 32).
 * Solo activa el Cofre Móvil (`hitGiftTile: true`) si el jugador cae
 * exactamente en `giftTileIndex` al terminar todos sus pasos.
 */
async function animateMovePlayerLoop(playerId, startPos, steps, dir = 1, allowGiftLand = true) {
  let cur = wrapTile(startPos);
  const absSteps = Math.max(0, Math.abs(Math.round(steps)));
  const stepSign = dir >= 0 ? 1 : -1;

  await client.updatePath('meta', { status: 'MOVING', lastUpdated: Date.now() });

  const latest = await client.getOnce('');
  const canHitGift = allowGiftLand && !latest?.meta?.finalRoundActive && getFreeGifts(latest || {}).length > 0;
  const giftTile = latest?.giftTileIndex !== null && latest?.giftTileIndex !== undefined
    ? wrapTile(latest.giftTileIndex)
    : null;

  for (let moved = 1; moved <= absSteps; moved++) {
    cur = wrapTile(cur + stepSign);
    soundEngine.playStep(moved - 1);
    await client.updatePath(`players/${playerId}`, { pos: cur });
    await sleep(440);
  }

  return {
    pos: cur,
    hitGiftTile: Boolean(canHitGift && giftTile !== null && cur === giftTile),
    remainingSteps: 0
  };
}

async function startChestOrSteal(playerId, reason, { source = 'BONUS', remainingSteps = 0, fromMinigame = false } = {}) {
  const latest = await client.getOnce('');
  if (!latest) return;
  const free = getFreeGifts(latest);
  if (free.length > 0 && !latest.meta?.finalRoundActive) {
    soundEngine.playChestOpen();
    islandArt.triggerFireworkBurst(2);
    await client.updatePath('', {
      minigame: null,
      activeEvent: null,
      pendingAction: {
        type: 'CHEST',
        playerId,
        reason,
        source,
        remainingSteps,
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
    showToast('No hay regalos desbloqueados disponibles para robar.', 'red', 2400);
    await client.updatePath('', {
      minigame: null,
      activeEvent: null,
      pendingAction: null
    });
    await sleep(2000);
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

async function startSwapAction(playerId, reason) {
  const latest = await client.getOnce('');
  if (!latest) return;
  const myGifts = getPlayerSwappableGifts(latest, playerId);
  const otherGifts = getOtherSwappableGifts(latest, playerId);

  if (myGifts.length === 0 || otherGifts.length === 0) {
    const actor = latest.players?.[playerId];
    const msg = myGifts.length === 0
      ? `🔄 ${actor ? actor.name : 'El jugador'} no tiene regalos desbloqueados para cambiar.`
      : '🔄 Ningún otro jugador tiene regalos desbloqueados para cambiar.';
    showToast(msg, 'blue', 2600);
    await client.updatePath('', {
      minigame: null,
      activeEvent: null,
      pendingAction: null
    });
    await sleep(2000);
    await advanceTurn();
    return;
  }

  soundEngine.playGiftTeleport();
  await client.updatePath('', {
    minigame: null,
    activeEvent: null,
    pendingAction: {
      type: 'SWAP',
      playerId,
      reason,
      startedAt: Date.now()
    },
    'meta/status': 'SWAP_SELECTION',
    'meta/lastUpdated': Date.now()
  });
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

    for (let i = 0; i < 8; i++) {
      const cube = document.getElementById('tv-dice-cube');
      if (cube) cube.innerHTML = getPixelDieFace(1 + (i % 6));
      soundEngine.playDiceTick();
      await sleep(90);
    }
    const cube = document.getElementById('tv-dice-cube');
    if (cube) cube.innerHTML = getPixelDieFace(value);
    soundEngine.playDiceLand();
    await sleep(1150);

    const fresh = await client.getOnce('');
    const startPos = wrapTile(fresh?.players?.[activeId]?.pos || 0);
    const moveRes = await animateMovePlayerLoop(activeId, startPos, value, 1, true);

    if (moveRes.hitGiftTile) {
      const p = fresh?.players?.[activeId];
      const giftTile = BOARD_TILES[moveRes.pos] || BOARD_TILES[0];
      showToast(`🎁 ¡${p ? p.emoji + ' ' + p.name : 'Jugador'} alcanza el Cofre Móvil en #${giftTile.index} (${giftTile.label})!`, 'gold', 2800);
      await sleep(1350);
      await startChestOrSteal(activeId, '¡Has encontrado el Cofre Móvil! Elige tu caja libre.', {
        source: 'GIFT_TILE',
        remainingSteps: moveRes.remainingSteps
      });
      return;
    }

    const tile = BOARD_TILES[moveRes.pos] || BOARD_TILES[0];
    await resolveLandedTile(activeId, tile);
  } finally {
    isAnimatingTurn = false;
  }
}

async function resolveLandedTile(playerId, tile) {
  const latest = await client.getOnce('');
  const finalRound = Boolean(latest?.meta?.finalRoundActive);
  const p = latest?.players?.[playerId];
  const pName = p ? `${p.emoji} ${p.name}` : 'Jugador';

  if (finalRound) {
    if (tile.type === 'MINIGAME') {
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — ¡Minijuego!`, 'green', 2400);
      await sleep(1350);
      await launchMinigame('RANDOM');
      return;
    }
    if (tile.type === 'EVENT') {
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — ¡Evento sorpresa!`, 'purple', 2400);
      await sleep(1350);
      await triggerRandomEvent(playerId);
      return;
    }
    if (tile.type === 'SWAP' && getPlayerSwappableGifts(latest, playerId).length > 0 && getOtherSwappableGifts(latest, playerId).length > 0) {
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — 🔄 ¡Cambio de Regalos!`, 'blue', 2400);
      await sleep(1350);
      await startSwapAction(playerId, '🔄 ¡Cambio de Regalos! Intercambia tu regalo con otro jugador.');
      return;
    }
    showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — 🔥 ¡Robo de Última Ronda!`, 'red', 2400);
    await sleep(1350);
    await startStealAction(playerId, '🔥 ¡Última Ronda! Elige un regalo desbloqueado para robar.');
    return;
  }

  switch (tile.type) {
    case 'STEAL':
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — ¡A robar!`, 'red', 2400);
      await sleep(1350);
      await startStealAction(playerId, '🏴‍☠️ ¡Cala Pirata! Elige un regalo desbloqueado para robar.');
      break;
    case 'SWAP':
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — 🔄 ¡Cambio de Regalos!`, 'blue', 2400);
      await sleep(1350);
      await startSwapAction(playerId, '🔄 ¡Cambio de Regalos! Elige qué regalo tuyo cambias y con quién.');
      break;
    case 'EVENT':
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — ¡Evento sorpresa!`, 'purple', 2400);
      await sleep(1350);
      await triggerRandomEvent(playerId);
      break;
    case 'MINIGAME':
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — ¡Minijuego grupal!`, 'green', 2400);
      await sleep(1350);
      await launchMinigame('RANDOM');
      break;
    default:
      showToast(`${pName} cae en #${tile.index} ${tile.icon} ${tile.label} — Turno completado`, 'blue', 2200);
      await sleep(1700);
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

  await sleep(4000);
  await applyEventEffect(picked, playerId);
}

async function applyEventEffect(ev, playerId) {
  const fresh = await client.getOnce('');
  if (!fresh) return;
  const playersMap = fresh.players || {};
  const turnOrder = normalizeTurnOrder(fresh.turnOrder, playersMap);
  const currentPos = wrapTile(playersMap[playerId]?.pos || 0);
  const finalRound = Boolean(fresh.meta?.finalRoundActive);

  switch (ev.effectType) {
    case 'MOVE_FORWARD': {
      const moveRes = await animateMovePlayerLoop(playerId, currentPos, ev.amount || 2, 1, true);
      await client.updatePath('', { activeEvent: null });
      const p = playersMap[playerId];
      const pName = p ? `${p.emoji} ${p.name}` : 'Jugador';
      const landedTile = BOARD_TILES[moveRes.pos] || BOARD_TILES[0];
      if (moveRes.hitGiftTile) {
        showToast(`🎁 ¡${pName} alcanza el Cofre Móvil en #${landedTile.index} (${landedTile.label})!`, 'gold', 2800);
        await sleep(1350);
        await startChestOrSteal(playerId, '🎁 ¡Llegaste al Cofre Móvil gracias al evento!', {
          source: 'GIFT_TILE',
          remainingSteps: 0
        });
      } else if (finalRound) {
        showToast(`${pName} avanza hasta #${landedTile.index} ${landedTile.icon} ${landedTile.label} — 🔥 ¡Robo!`, 'red', 2400);
        await sleep(1350);
        await startStealAction(playerId, '🔥 ¡Última Ronda! Roba un regalo tras avanzar.');
      } else {
        showToast(`${pName} avanza hasta #${landedTile.index} ${landedTile.icon} ${landedTile.label}`, 'blue', 2200);
        await sleep(1700);
        await advanceTurn();
      }
      break;
    }
    case 'MOVE_BACKWARD': {
      const moveRes = await animateMovePlayerLoop(playerId, currentPos, ev.amount || 2, -1, true);
      await client.updatePath('', { activeEvent: null });
      const p = playersMap[playerId];
      const pName = p ? `${p.emoji} ${p.name}` : 'Jugador';
      const landedTile = BOARD_TILES[moveRes.pos] || BOARD_TILES[0];
      if (moveRes.hitGiftTile) {
        showToast(`🎁 ¡${pName} cae en el Cofre Móvil en #${landedTile.index} (${landedTile.label})!`, 'gold', 2800);
        await sleep(1350);
        await startChestOrSteal(playerId, '🎁 ¡Caíste en el Cofre Móvil gracias al evento!', {
          source: 'GIFT_TILE',
          remainingSteps: 0
        });
      } else if (finalRound) {
        showToast(`${pName} retrocede hasta #${landedTile.index} ${landedTile.icon} ${landedTile.label} — 🔥 ¡Robo!`, 'red', 2400);
        await sleep(1350);
        await startStealAction(playerId, '🔥 ¡Última Ronda! Aprovecha para robar.');
      } else {
        showToast(`${pName} retrocede hasta #${landedTile.index} ${landedTile.icon} ${landedTile.label}`, 'blue', 2200);
        await sleep(1700);
        await advanceTurn();
      }
      break;
    }
    case 'TELEPORT_NEAR_GIFT': {
      if (finalRound || fresh.giftTileIndex === null || fresh.giftTileIndex === undefined) {
        await client.updatePath('', { activeEvent: null });
        await startStealAction(playerId, '🗺️ ¡Mapa pirata! En Última Ronda te da un robo.');
        return;
      }
      const targetPos = wrapTile(Number(fresh.giftTileIndex) - 2);
      await client.updatePath('', {
        activeEvent: null,
        [`players/${playerId}/pos`]: targetPos
      });
      soundEngine.playGiftTeleport();
      showToast(`🗺️ ¡Teletransporte 2 casillas antes del Cofre (#${targetPos})!`, 'purple', 2800);
      await sleep(2000);
      await advanceTurn();
      break;
    }
    case 'MOVE_GIFT_TILE': {
      if (finalRound || getFreeGifts(fresh).length === 0) {
        await client.updatePath('', { activeEvent: null });
        await startStealAction(playerId, '💨 ¡Brisa pirata! Roba un regalo.');
        return;
      }
      const newSpot = pickRandomGiftTile(fresh.giftTileIndex, currentPos);
      await client.updatePath('', {
        activeEvent: null,
        giftTileIndex: newSpot
      });
      soundEngine.playGiftTeleport();
      islandArt.triggerFireworkBurst(2);
      showToast(`💨 ¡El Cofre Móvil salta a la casilla #${newSpot}!`, 'gold', 3000);
      await sleep(2100);
      await advanceTurn();
      break;
    }
    case 'BONUS_STAR': {
      if (finalRound) {
        await client.updatePath('', { activeEvent: null });
        await startStealAction(playerId, '⭐ ¡Estrella en Última Ronda = Robo directo!');
        return;
      }
      const prevWins = Number(playersMap[playerId]?.minigameWins || 0);
      const nextWins = prevWins + (ev.amount || 1);
      if (nextWins >= WINS_FOR_GIFT) {
        await client.updatePath('', {
          activeEvent: null,
          [`players/${playerId}/minigameWins`]: 0
        });
        soundEngine.playVictoryFanfare();
        confetti.burst(90, false);
        await startChestOrSteal(playerId, `⭐ ¡Completaste ${WINS_FOR_GIFT}/3 estrellas! Elige un regalo.`, {
          source: 'STARS'
        });
      } else {
        await client.updatePath('', {
          activeEvent: null,
          [`players/${playerId}/minigameWins`]: nextWins
        });
        soundEngine.playChestOpen();
        showToast(`⭐ ¡${playersMap[playerId]?.name || 'Jugador'} suma estrella (${nextWins}/${WINS_FOR_GIFT})!`, 'gold', 2600);
        await sleep(1900);
        await advanceTurn();
      }
      break;
    }
    case 'SWAP_RANDOM_PLAYER': {
      const others = turnOrder.filter((id) => id !== playerId && playersMap[id]);
      if (others.length > 0) {
        const otherId = others[Math.floor(Math.random() * others.length)];
        const otherPos = wrapTile(playersMap[otherId].pos || 0);
        await client.updatePath('', {
          activeEvent: null,
          [`players/${playerId}/pos`]: otherPos,
          [`players/${otherId}/pos`]: currentPos
        });
        soundEngine.playGiftTeleport();
        showToast(`🏝️ ¡${playersMap[playerId].name} intercambia hamaca con ${playersMap[otherId].name}!`, 'purple', 2800);
      } else {
        await client.updatePath('', { activeEvent: null });
      }
      await sleep(2000);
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
    case 'ALL_FORWARD_1': {
      const patch = { activeEvent: null };
      for (const pid of turnOrder) {
        patch[`players/${pid}/pos`] = wrapTile(Number(playersMap[pid]?.pos || 0) + 1);
      }
      soundEngine.playStep(3);
      await client.updatePath('', patch);
      showToast('🌊 ¡Todos los jugadores avanzan 1 casilla!', 'blue', 2400);
      await sleep(1800);
      await advanceTurn();
      break;
    }
    case 'FORCE_MINIGAME': {
      await client.updatePath('', { activeEvent: null });
      await launchMinigame('RANDOM');
      break;
    }
    case 'FREE_CHEST_OR_STEAL': {
      await client.updatePath('', { activeEvent: null });
      await startChestOrSteal(playerId, '🎁 ¡Botella con Mensaje! Elige caja o roba.', { source: 'EVENT' });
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
        const patch = { activeEvent: null };
        for (const g of unlockedOwned) {
          patch[`gifts/${g.id}/ownerId`] = nextOwnerOf[g.ownerId];
        }
        soundEngine.playStealAlarm();
        await client.updatePath('', patch);
        showToast('🌀 ¡Torbellino! Los regalos desbloqueados rotaron una posición.', 'purple', 3000);
      } else {
        await client.updatePath('', { activeEvent: null });
        showToast('No había suficientes regalos desbloqueados para rotar.', 'purple', 2000);
      }
      await sleep(2100);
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
 * SELECCIÓN DE COFRE MÓVIL Y ROBO
 * ============================================================================ */

async function handleChestChoice(input) {
  if (!input || !input.nonce || processedNonces.has(input.nonce)) return;
  if (!roomState || roomState.meta?.status !== 'CHEST_SELECTION' || isAnimatingTurn) return;
  const pending = roomState.pendingAction;
  if (!pending || pending.type !== 'CHEST' || pending.playerId !== input.playerId) return;

  const gift = roomState.gifts?.[String(input.giftId)];
  if (!gift || gift.ownerId) return;

  processedNonces.add(input.nonce);
  isAnimatingTurn = true;

  try {
    soundEngine.playChestOpen();
    islandArt.triggerFireworkBurst(3);
    const player = roomState.players?.[input.playerId];
    showToast(`🎁 ¡${player ? player.emoji + ' ' + player.name : ''} abre ${gift.label}!`, 'gold', 3000);

    await client.updatePath('', {
      'inputs/chestChoice': null,
      [`gifts/${gift.id}/ownerId`]: input.playerId,
      [`gifts/${gift.id}/stealCount`]: 0,
      [`gifts/${gift.id}/locked`]: false
    });

    await sleep(1500);

    const fresh = await client.getOnce('');
    const remainingFree = getFreeGifts(fresh || {});

    // Si se abrió la ÚLTIMA caja libre → activar ÚLTIMA RONDA DE ROBOS (o Podio)
    if (remainingFree.length === 0) {
      await activateFinalRoundOrPodium(input.playerId);
      return;
    }

    const curPos = wrapTile(fresh?.players?.[input.playerId]?.pos || 0);
    // Si vino de la casilla Cofre Móvil, salta al azar a otro punto del circuito
    if (pending.source === 'GIFT_TILE') {
      const nextSpot = pickRandomGiftTile(fresh?.giftTileIndex, curPos);
      await client.updatePath('', { giftTileIndex: nextSpot });
      soundEngine.playGiftTeleport();
      showToast(`✨ ¡El Cofre Móvil salta a la casilla #${nextSpot}!`, 'gold', 2800);
      await sleep(1500);
    }

    // Continuar los pasos restantes si pasó por encima del Cofre Móvil
    const remSteps = Number(pending.remainingSteps || 0);
    if (remSteps > 0 && pending.source === 'GIFT_TILE') {
      await client.updatePath('', { pendingAction: null });
      const cont = await animateMovePlayerLoop(input.playerId, curPos, remSteps, 1, false);
      const tile = BOARD_TILES[cont.pos] || BOARD_TILES[0];
      await resolveLandedTile(input.playerId, tile);
    } else {
      await advanceTurn();
    }
  } finally {
    isAnimatingTurn = false;
  }
}

async function handleStealChoice(input) {
  if (!input || !input.nonce || processedNonces.has(input.nonce)) return;
  if (!roomState || roomState.meta?.status !== 'STEAL_SELECTION' || isAnimatingTurn) return;
  const pending = roomState.pendingAction;
  if (!pending || pending.type !== 'STEAL' || pending.playerId !== input.playerId) return;

  const gift = roomState.gifts?.[String(input.giftId)];
  if (!gift || !gift.ownerId || gift.ownerId === input.playerId || gift.locked) return;

  processedNonces.add(input.nonce);
  isAnimatingTurn = true;

  try {
    const newCount = Number(gift.stealCount || 0) + 1;
    const nowLocked = newCount >= MAX_STEALS_BEFORE_LOCK;
    const thief = roomState.players?.[input.playerId];
    const victim = roomState.players?.[gift.ownerId];

    soundEngine.playStealAlarm();
    if (nowLocked) {
      setTimeout(() => soundEngine.playLockClick(), 260);
    }

    showToast(
      nowLocked
        ? `🔒 ¡${thief?.name || ''} roba ${gift.label} a ${victim?.name || ''} y queda BLOQUEADO!`
        : `🏴‍☠️ ¡${thief?.name || ''} roba ${gift.label} a ${victim?.name || ''}! (${newCount}/2)`,
      'red',
      3400
    );

    await client.updatePath('', {
      'inputs/stealChoice': null,
      [`gifts/${gift.id}/ownerId`]: input.playerId,
      [`gifts/${gift.id}/stealCount`]: newCount,
      [`gifts/${gift.id}/locked`]: nowLocked
    });
    await sleep(2000);
    await advanceTurn();
  } finally {
    isAnimatingTurn = false;
  }
}

async function handleSwapChoice(input) {
  if (!input || !input.nonce || processedNonces.has(input.nonce)) return;
  if (!roomState || roomState.meta?.status !== 'SWAP_SELECTION' || isAnimatingTurn) return;
  const pending = roomState.pendingAction;
  if (!pending || pending.type !== 'SWAP' || pending.playerId !== input.playerId) return;

  const myGift = roomState.gifts?.[String(input.myGiftId)];
  const targetGift = roomState.gifts?.[String(input.targetGiftId)];
  if (!myGift || !targetGift) return;
  if (myGift.ownerId !== input.playerId || myGift.locked) return;
  if (!targetGift.ownerId || targetGift.ownerId === input.playerId || targetGift.locked) return;

  processedNonces.add(input.nonce);
  isAnimatingTurn = true;

  try {
    const actor = roomState.players?.[input.playerId];
    const otherId = targetGift.ownerId;
    const other = roomState.players?.[otherId];

    soundEngine.playGiftTeleport();
    islandArt.triggerFireworkBurst(2);

    showToast(
      `🔄 ¡${actor?.name || 'Jugador'} cambia ${myGift.label} por ${targetGift.label} de ${other?.name || 'otro jugador'}!`,
      'gold',
      3600
    );

    await client.updatePath('', {
      'inputs/swapChoice': null,
      [`gifts/${myGift.id}/ownerId`]: otherId,
      [`gifts/${targetGift.id}/ownerId`]: input.playerId
    });
    await sleep(2000);
    await advanceTurn();
  } finally {
    isAnimatingTurn = false;
  }
}

/* ============================================================================
 * 7 MINIJUEGOS SIMULTÁNEOS (3 VICTORIAS ⭐ = REGALO)
 * ============================================================================ */

function clearMinigameTimers() {
  clearIntroTimers();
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

let transitioningVotingNonce = null;

async function launchMinigame(requestedType = 'RANDOM') {
  if (!roomState) return;
  clearMinigameTimers();
  transitioningVotingNonce = null;

  const latest = (await client.getOnce('')) || roomState;
  const keys = Object.keys(MINIGAME_META);
  const usedMg = { ...(latest.usedMinigameIds || {}) };
  let chosen = requestedType;
  let nextUsedMinigames;

  if (!chosen || chosen === 'RANDOM' || !MINIGAME_META[chosen]) {
    let pool = keys.filter((k) => !usedMg[k]);
    let resetCycle = false;
    if (pool.length === 0) {
      resetCycle = true;
      pool = keys.filter((k) => k !== latest.lastMinigameId);
      if (pool.length === 0) pool = [...keys];
    }
    chosen = pool[Math.floor(Math.random() * pool.length)] || keys[0];
    nextUsedMinigames = resetCycle ? { [chosen]: true } : { ...usedMg, [chosen]: true };
  } else {
    nextUsedMinigames = { ...usedMg, [chosen]: true };
  }

  const playersMap = roomState.players || {};
  const turnOrder = normalizeTurnOrder(roomState.turnOrder, playersMap);
  const nonce = `mg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const seed = Math.floor(Math.random() * 900000) + 100000;
  const bellDelayMs = chosen === 'BELL_REFLEX' ? 2200 + Math.floor(Math.random() * 2800) : 0;
  const bombFuseMs = chosen === 'OLD_YEAR_BOMB' ? 5200 + Math.floor(Math.random() * 7600) : 0;
  const stroopMode = chosen === 'STROOP_COLOR' ? (Math.random() < 0.5 ? 'INK' : 'WORD') : '';

  let prompt = '';
  if (chosen === 'GROUP_VOTE') {
    prompt = VOTING_PROMPTS[Math.floor(Math.random() * VOTING_PROMPTS.length)];
  } else if (chosen === 'RESOLUTION_FACTORY') {
    prompt = RESOLUTION_PROMPTS[Math.floor(Math.random() * RESOLUTION_PROMPTS.length)];
  }

  let estimation = null;
  if (chosen === 'PRICE_IS_RIGHT' && Array.isArray(ESTIMATION_QUESTIONS) && ESTIMATION_QUESTIONS.length > 0) {
    const pickedE = ESTIMATION_QUESTIONS[Math.floor(Math.random() * ESTIMATION_QUESTIONS.length)];
    estimation = { ...pickedE };
  }

  let impostorData = null;
  if (chosen === 'DINNER_IMPOSTOR' && Array.isArray(IMPOSTOR_PAIRS) && IMPOSTOR_PAIRS.length > 0) {
    const pair = IMPOSTOR_PAIRS[Math.floor(Math.random() * IMPOSTOR_PAIRS.length)];
    const impostorId = turnOrder.length > 0
      ? turnOrder[Math.floor(Math.random() * turnOrder.length)]
      : null;
    impostorData = {
      impostorId,
      secretWord: pair.word,
      decoyWord: pair.decoy
    };
  }

  let question = null;
  let nextUsedTrivia = null;
  if (chosen === 'TRIVIA_FLASH' && Array.isArray(TRIVIA_QUESTIONS) && TRIVIA_QUESTIONS.length > 0) {
    const usedTrivia = roomState.usedTriviaIds || {};
    let pool = TRIVIA_QUESTIONS.filter((q) => !usedTrivia[q.id]);
    let resetTrivia = false;
    if (pool.length === 0) {
      pool = [...TRIVIA_QUESTIONS];
      resetTrivia = true;
    }
    const pickedQ = pool[Math.floor(Math.random() * pool.length)];
    question = {
      id: pickedQ.id,
      prompt: pickedQ.prompt,
      options: [...pickedQ.options],
      correctIndex: pickedQ.correctIndex
    };
    nextUsedTrivia = resetTrivia ? { [pickedQ.id]: true } : { ...usedTrivia, [pickedQ.id]: true };
  }

  const mgPayload = {
    id: chosen,
    nonce,
    seed,
    phase: 'INTRO',
    prompt,
    question,
    estimation,
    stroopMode,
    impostorData,
    bellDelayMs,
    bellLit: false,
    bombFuseMs,
    bombExploded: false,
    startedAt: Date.now(),
    results: null,
    entries: null,
    votes: null,
    winnerId: null,
    ranking: null,
    summary: '',
    rewardBanner: '',
    earnedGift: false,
    winnerWinsAfter: 0
  };

  soundEngine.playCountdownTick(false);
  const startPatch = {
    lastMinigameId: chosen,
    usedMinigameIds: nextUsedMinigames,
    activeEvent: null,
    pendingAction: null,
    minigame: mgPayload,
    'meta/status': 'MINIGAME',
    'meta/lastUpdated': Date.now()
  };
  if (nextUsedTrivia) startPatch.usedTriviaIds = nextUsedTrivia;
  await client.updatePath('', startPatch);

  minigameTimer = setTimeout(async () => {
    if (!roomState || roomState.meta?.status !== 'MINIGAME' || roomState.minigame?.nonce !== nonce) return;
    soundEngine.playCountdownTick(true);
    await client.updatePath('minigame', { phase: 'PLAYING', playingAt: Date.now() });

    if (chosen === 'BELL_REFLEX') {
      bellFlashTimer = setTimeout(async () => {
        if (!roomState || roomState.minigame?.nonce !== nonce || roomState.minigame?.phase !== 'PLAYING') return;
        soundEngine.playBellFlash();
        await client.updatePath('minigame', { bellLit: true });
      }, bellDelayMs);
    }

    if (chosen === 'OLD_YEAR_BOMB') {
      bellFlashTimer = setTimeout(async () => {
        if (!roomState || roomState.minigame?.nonce !== nonce || roomState.minigame?.phase !== 'PLAYING') return;
        soundEngine.playBuzzer();
        await client.updatePath('minigame', { bombExploded: true });
        minigameTimer = setTimeout(() => finishMinigame(nonce, false), 1400);
      }, bombFuseMs);
      return;
    }

    const maxMs = MINIGAME_META[chosen]?.timeoutMs || 16000;
    if (MINIGAME_META[chosen]?.twoPhase) {
      minigameTimer = setTimeout(() => advanceMinigameToVoting(nonce), maxMs);
    } else {
      minigameTimer = setTimeout(() => finishMinigame(nonce, true), maxMs);
    }
  }, 4000);
}

async function advanceMinigameToVoting(expectedNonce = null) {
  const activeNonce = expectedNonce || roomState?.minigame?.nonce || null;
  if (activeNonce && transitioningVotingNonce === activeNonce) return;
  if (activeNonce) transitioningVotingNonce = activeNonce;

  try {
    const latest = await client.getOnce('');
    if (!latest || latest.meta?.status !== 'MINIGAME' || !latest.minigame) return;
    const mg = latest.minigame;
    if (expectedNonce && mg.nonce !== expectedNonce) return;
    if (mg.phase !== 'PLAYING') return;

    clearMinigameTimers();

    const playersMap = latest.players || {};
    const turnOrder = normalizeTurnOrder(latest.turnOrder, playersMap);
    const results = mg.results || {};
    let entries = [];

    if (mg.id === 'RESOLUTION_FACTORY') {
      entries = turnOrder
        .filter((pid) => results[pid] && String(results[pid].text || '').trim())
        .map((pid) => ({
          id: `ent_${pid}`,
          authorId: pid,
          text: String(results[pid].text).trim().slice(0, 80)
        }));
      // Barajar de forma anónima
      for (let i = entries.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [entries[i], entries[j]] = [entries[j], entries[i]];
      }
      if (entries.length === 0) {
        await finishMinigame(mg.nonce, true);
        return;
      }
    } else if (mg.id === 'DINNER_IMPOSTOR') {
      entries = turnOrder.map((pid) => ({
        playerId: pid,
        clue: String(results[pid]?.clue || '…sin pista…').trim().slice(0, 32)
      }));
    }

    soundEngine.playCountdownTick(true);
    await client.updatePath('minigame', {
      phase: 'VOTING',
      entries,
      votes: null,
      votingAt: Date.now()
    });

    const voteMaxMs = MINIGAME_META[mg.id]?.votingTimeoutMs || 22000;
    minigameTimer = setTimeout(() => finishMinigame(mg.nonce, true), voteMaxMs);
  } finally {
    if (activeNonce && transitioningVotingNonce === activeNonce) {
      transitioningVotingNonce = null;
    }
  }
}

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
    const finalRound = Boolean(latest.meta?.finalRoundActive);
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
        summary = `Objetivo 7.000s. ¡Precisión ganadora ${list[0].detail}!`;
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
          detail: taps >= 0 ? `${taps} toques` : 'Sin respuesta'
        };
      }).sort((a, b) => b.taps - a.taps || a.submittedAt - b.submittedAt);
      ranking = list;
      if (list[0] && list[0].taps >= 0) {
        winnerId = list[0].playerId;
        summary = `¡Corcho fuera con ${list[0].taps} toques en 8s!`;
      } else {
        summary = 'Nadie agitó la botella.';
      }
    } else if (mg.id === 'BELL_REFLEX') {
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r) return { playerId: pid, valid: false, reactionMs: Infinity, detail: 'Sin pulsar' };
        if (r.disqualified) return { playerId: pid, valid: false, reactionMs: Infinity, detail: '❌ Se adelantó' };
        return {
          playerId: pid,
          valid: true,
          reactionMs: Number(r.reactionMs || 0),
          detail: `${Number(r.reactionMs || 0)} ms`
        };
      }).sort((a, b) => (a.valid !== b.valid ? (a.valid ? -1 : 1) : a.reactionMs - b.reactionMs));
      ranking = list;
      if (list[0] && list[0].valid) {
        winnerId = list[0].playerId;
        summary = `¡Reflejo relámpago de ${list[0].reactionMs} ms!`;
      } else {
        summary = '¡Todos se adelantaron o no pulsaron a tiempo!';
      }
    } else if (mg.id === 'GROUP_VOTE') {
      const counts = {};
      for (const pid of turnOrder) counts[pid] = 0;
      for (const r of Object.values(results)) {
        if (r && r.targetId && counts[r.targetId] !== undefined) counts[r.targetId] += 1;
      }
      const list = turnOrder
        .map((pid) => ({ playerId: pid, votes: counts[pid] || 0, detail: `${counts[pid] || 0} voto${counts[pid] === 1 ? '' : 's'}` }))
        .sort((a, b) => b.votes - a.votes);
      ranking = list;
      if (list[0] && list[0].votes > 0) {
        const topVotes = list[0].votes;
        const tied = list.filter((item) => item.votes === topVotes);
        winnerId = tied[Math.floor(Math.random() * tied.length)].playerId;
        summary = tied.length > 1 ? `Empate a ${topVotes} votos — ¡sorteo festivo!` : `¡Ganador con ${topVotes} votos!`;
      } else {
        summary = forced ? 'Votación cerrada sin votos.' : 'No se registraron votos.';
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
          detail: `${(Number(r.elapsedMs) / 1000).toFixed(2)}s`
        };
      }).sort((a, b) => (a.completed !== b.completed ? (a.completed ? -1 : 1) : a.elapsedMs - b.elapsedMs || a.submittedAt - b.submittedAt));
      ranking = list;
      if (list[0] && list[0].completed) {
        winnerId = list[0].playerId;
        summary = `¡Completó las 12 uvas en ${(list[0].elapsedMs / 1000).toFixed(2)}s!`;
      } else {
        summary = 'Nadie completó las 12 uvas.';
      }
    } else if (mg.id === 'TRIVIA_FLASH') {
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r || typeof r.answerIndex !== 'number') {
          return { playerId: pid, correct: false, reactionMs: Infinity, submittedAt: Infinity, detail: 'Sin respuesta' };
        }
        const ms = Number(r.reactionMs || 0);
        const ok = Boolean(r.correct);
        return {
          playerId: pid,
          correct: ok,
          reactionMs: ms,
          submittedAt: r.submittedAt || 0,
          detail: ok ? `✅ ${ms} ms` : `❌ ${ms} ms`
        };
      }).sort((a, b) => (a.correct !== b.correct ? (a.correct ? -1 : 1) : a.reactionMs - b.reactionMs || a.submittedAt - b.submittedAt));
      ranking = list;
      if (list[0] && list[0].correct) {
        winnerId = list[0].playerId;
        summary = `¡Acierto más rápido en ${list[0].reactionMs} ms!`;
      } else {
        summary = '¡Nadie acertó la pregunta!';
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
          detail: `${pos.toFixed(1)}% (Δ${err.toFixed(1)}%)`
        };
      }).sort((a, b) => a.errorPct - b.errorPct || a.submittedAt - b.submittedAt);
      ranking = list;
      if (list[0] && Number.isFinite(list[0].errorPct)) {
        winnerId = list[0].playerId;
        summary = `¡Brindis en ${list[0].positionPct.toFixed(1)}% (Δ ${list[0].errorPct.toFixed(2)}%)!`;
      } else {
        summary = 'Nadie brindó a tiempo.';
      }
    } else if (mg.id === 'OLD_YEAR_BOMB') {
      const fuse = Number(mg.bombFuseMs || 8000);
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r || r.exploded || typeof r.elapsedMs !== 'number' || r.elapsedMs >= fuse) {
          return { playerId: pid, safe: false, elapsedMs: -1, detail: '💥 Explotó (0 pts)' };
        }
        const pts = Math.round(r.elapsedMs / 10);
        return {
          playerId: pid,
          safe: true,
          elapsedMs: Number(r.elapsedMs),
          detail: `${(Number(r.elapsedMs) / 1000).toFixed(2)}s (${pts} pts)`
        };
      }).sort((a, b) => (a.safe !== b.safe ? (a.safe ? -1 : 1) : b.elapsedMs - a.elapsedMs));
      ranking = list;
      if (list[0] && list[0].safe) {
        winnerId = list[0].playerId;
        summary = `¡Aguantó hasta ${(list[0].elapsedMs / 1000).toFixed(2)}s antes del BOOM!`;
      } else {
        summary = '💥 ¡Todos volaron por los aires con el Año Viejo!';
      }
    } else if (mg.id === 'PRICE_IS_RIGHT') {
      const ans = Number(mg.estimation?.answer ?? 0);
      const unit = mg.estimation?.unit || '';
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r || typeof r.guess !== 'number') {
          return { playerId: pid, diff: Infinity, submittedAt: Infinity, detail: 'Sin respuesta' };
        }
        const diff = Math.abs(Number(r.guess) - ans);
        return {
          playerId: pid,
          diff,
          submittedAt: r.submittedAt || 0,
          detail: `${r.guess}${unit} (Δ ${diff})`
        };
      }).sort((a, b) => a.diff - b.diff || a.submittedAt - b.submittedAt);
      ranking = list;
      if (list[0] && Number.isFinite(list[0].diff)) {
        winnerId = list[0].playerId;
        summary = `¡Más cerca del ${ans}${unit} (${list[0].detail})!`;
      } else {
        summary = 'Nadie envió estimación.';
      }
    } else if (mg.id === 'STROOP_COLOR') {
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r || typeof r.score !== 'number') {
          return { playerId: pid, score: -999, wrong: 999, detail: 'Sin respuesta' };
        }
        return {
          playerId: pid,
          score: Number(r.score),
          wrong: Number(r.wrongCount || 0),
          detail: `${r.score} pts (${r.correctCount || 0}✅ / ${r.wrongCount || 0}❌)`
        };
      }).sort((a, b) => b.score - a.score || a.wrong - b.wrong);
      ranking = list;
      if (list[0] && list[0].score > -999) {
        winnerId = list[0].playerId;
        summary = `¡Vista de águila con ${list[0].score} puntos en el Test de Stroop!`;
      } else {
        summary = 'Nadie completó el reto de colores.';
      }
    } else if (mg.id === 'RESOLUTION_FACTORY') {
      const entries = Array.isArray(mg.entries) ? mg.entries : [];
      const votes = mg.votes || {};
      const counts = {};
      entries.forEach((e) => { counts[e.id] = 0; });
      for (const v of Object.values(votes)) {
        if (v && v.entryId && counts[v.entryId] !== undefined) counts[v.entryId] += 1;
      }
      const list = entries.map((e) => ({
        playerId: e.authorId,
        votes: counts[e.id] || 0,
        detail: `${counts[e.id] || 0} voto${counts[e.id] === 1 ? '' : 's'} — “${e.text.slice(0, 26)}${e.text.length > 26 ? '…' : ''}”`
      })).sort((a, b) => b.votes - a.votes);
      ranking = list;
      if (list[0] && list[0].votes > 0) {
        const top = list[0].votes;
        const tied = list.filter((x) => x.votes === top);
        winnerId = tied[Math.floor(Math.random() * tied.length)].playerId;
        summary = `¡Propósito más votado con ${top} voto${top === 1 ? '' : 's'}!`;
      } else if (list[0]) {
        winnerId = list[0].playerId;
        summary = 'Sin votos: ¡gana el propósito más rápido!';
      } else {
        summary = 'Nadie escribió un propósito a tiempo.';
      }
    } else if (mg.id === 'DINNER_IMPOSTOR') {
      const impId = mg.impostorData?.impostorId || null;
      const votes = mg.votes || {};
      const voteCounts = {};
      turnOrder.forEach((pid) => { voteCounts[pid] = 0; });
      const impVoters = [];
      for (const [voterId, v] of Object.entries(votes)) {
        if (v && v.targetId && voteCounts[v.targetId] !== undefined) {
          voteCounts[v.targetId] += 1;
          if (v.targetId === impId) {
            impVoters.push({ voterId, submittedAt: v.submittedAt || Infinity });
          }
        }
      }
      const maxVotes = Math.max(0, ...Object.values(voteCounts));
      const topSuspects = Object.keys(voteCounts).filter((pid) => voteCounts[pid] === maxVotes && maxVotes > 0);
      const caught = impId && topSuspects.length === 1 && topSuspects[0] === impId;

      if (caught && impVoters.length > 0) {
        impVoters.sort((a, b) => a.submittedAt - b.submittedAt);
        winnerId = impVoters[0].voterId;
        summary = `¡Impostor cazado con ${maxVotes} voto${maxVotes === 1 ? '' : 's'}! Gana el detective más rápido.`;
      } else if (impId && playersMap[impId]) {
        winnerId = impId;
        summary = '🕵️ ¡El impostor engañó a la mesa y escapó sin ser descubierto!';
      } else {
        summary = 'Ronda de impostor cerrada.';
      }
      ranking = turnOrder.map((pid) => ({
        playerId: pid,
        votes: voteCounts[pid] || 0,
        detail: `${pid === impId ? '🕵️ IMPOSTOR · ' : ''}${voteCounts[pid] || 0} voto${voteCounts[pid] === 1 ? '' : 's'}`
      })).sort((a, b) => b.votes - a.votes);
    } else if (mg.id === 'SIMON_PARTY') {
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r || typeof r.totalCorrect !== 'number') {
          return { playerId: pid, totalCorrect: -1, elapsedMs: Infinity, detail: 'Sin respuesta' };
        }
        return {
          playerId: pid,
          totalCorrect: Number(r.totalCorrect),
          elapsedMs: Number(r.elapsedMs || 0),
          detail: `${r.totalCorrect} pasos (Ronda ${r.maxRound || 1})`
        };
      }).sort((a, b) => b.totalCorrect - a.totalCorrect || a.elapsedMs - b.elapsedMs);
      ranking = list;
      if (list[0] && list[0].totalCorrect >= 0) {
        winnerId = list[0].playerId;
        summary = `¡Memoria de acero con ${list[0].totalCorrect} pasos correctos!`;
      } else {
        summary = 'Nadie completó la secuencia.';
      }
    } else if (mg.id === 'QUICK_MATH') {
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r || typeof r.score !== 'number') {
          return { playerId: pid, score: -1, wrong: 999, detail: 'Sin respuesta' };
        }
        return {
          playerId: pid,
          score: Number(r.score),
          wrong: Number(r.wrongCount || 0),
          detail: `${r.score} aciertos`
        };
      }).sort((a, b) => b.score - a.score || a.wrong - b.wrong);
      ranking = list;
      if (list[0] && list[0].score >= 0) {
        winnerId = list[0].playerId;
        summary = `¡Calculadora humana con ${list[0].score} operaciones en 18s!`;
      } else {
        summary = 'Nadie resolvió operaciones.';
      }
    } else if (mg.id === 'DANCE_FREEZE') {
      const list = turnOrder.map((pid) => {
        const r = results[pid];
        if (!r || typeof r.score !== 'number') {
          return { playerId: pid, score: -999, penalties: 999, detail: 'Sin bailar' };
        }
        return {
          playerId: pid,
          score: Number(r.score),
          penalties: Number(r.freezePenalties || 0),
          detail: `${r.score} pts (${r.freezePenalties || 0} 🧊)`
        };
      }).sort((a, b) => b.score - a.score || a.penalties - b.penalties);
      ranking = list;
      if (list[0] && list[0].score > -999) {
        winnerId = list[0].playerId;
        summary = `¡Rey de la pista con ${list[0].score} puntos!`;
      } else {
        summary = 'Nadie bailó en la pista.';
      }
    }

    let earnedGift = false;
    let rewardBanner = '';
    let nextWins = 0;
    let storedWins = 0;

    if (winnerId && playersMap[winnerId]) {
      const prevTotal = Number(playersMap[winnerId].totalMinigameWins || 0);
      const totalWins = prevTotal + 1;

      if (finalRound) {
        earnedGift = true;
        rewardBanner = '🔥 ¡Victoria en Última Ronda! Ganas un ROBO inmediato.';
        soundEngine.playStealAlarm();
      } else {
        const prevWins = Number(playersMap[winnerId].minigameWins || 0);
        nextWins = prevWins + 1;
        earnedGift = nextWins >= WINS_FOR_GIFT;
        storedWins = earnedGift ? 0 : nextWins;
        if (earnedGift) {
          rewardBanner = `🏆 ¡${WINS_FOR_GIFT}ª victoria en minijuegos! ¡Ganas un REGALO!`;
          soundEngine.playVictoryFanfare();
          confetti.burst(110, false);
          islandArt.triggerFireworkBurst(3);
        } else {
          rewardBanner = `⭐ ¡Victoria ${nextWins}/${WINS_FOR_GIFT}! Con ${WINS_FOR_GIFT} ganas un regalo.`;
          soundEngine.playChestOpen();
        }
      }

      const safeRanking = ranking.map((item) => ({
        playerId: String(item.playerId || ''),
        detail: String(item.detail ?? '')
      }));

      await client.updatePath('', {
        'minigame/phase': 'RESULTS',
        'minigame/winnerId': winnerId,
        'minigame/ranking': safeRanking,
        'minigame/summary': summary,
        'minigame/rewardBanner': rewardBanner,
        'minigame/earnedGift': earnedGift,
        'minigame/winnerWinsAfter': nextWins,
        [`players/${winnerId}/minigameWins`]: finalRound ? Number(playersMap[winnerId].minigameWins || 0) : storedWins,
        [`players/${winnerId}/totalMinigameWins`]: totalWins
      });
    } else {
      soundEngine.playBuzzer();
      const safeRanking = ranking.map((item) => ({
        playerId: String(item.playerId || ''),
        detail: String(item.detail ?? '')
      }));
      await client.updatePath('', {
        'minigame/phase': 'RESULTS',
        'minigame/winnerId': null,
        'minigame/ranking': safeRanking,
        'minigame/summary': summary,
        'minigame/rewardBanner': '',
        'minigame/earnedGift': false,
        'minigame/winnerWinsAfter': 0
      });
    }

    minigamePostResultTimer = setTimeout(async () => {
      minigamePostResultTimer = null;
      const current = await client.getOnce('');
      if (!current || current.meta?.status !== 'MINIGAME' || current.minigame?.nonce !== mg.nonce) return;

      if (winnerId && earnedGift) {
        if (current.meta?.finalRoundActive) {
          await startStealAction(winnerId, '🔥 ¡Premio de Minijuego en Última Ronda! Roba un regalo.', true);
        } else {
          await startChestOrSteal(winnerId, `⭐ ¡${WINS_FOR_GIFT} minijuegos ganados! Elige una caja libre o roba.`, {
            source: 'STARS',
            fromMinigame: true
          });
        }
      } else {
        await advanceTurn();
      }
    }, 5000);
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
    newTurnIndex = removedIdx !== -1 && removedIdx < oldTurnIndex
      ? (oldTurnIndex - 1) % newTurnOrder.length
      : oldTurnIndex % newTurnOrder.length;
  }

  const patch = {
    [`players/${playerId}`]: null,
    turnOrder: newTurnOrder,
    turnIndex: newTurnIndex,
    'meta/lastUpdated': Date.now()
  };

  let releasedGifts = 0;
  for (const [gid, g] of Object.entries(latest.gifts || {})) {
    if (g && g.ownerId === playerId) {
      patch[`gifts/${gid}/ownerId`] = null;
      patch[`gifts/${gid}/stealCount`] = 0;
      patch[`gifts/${gid}/locked`] = false;
      releasedGifts += 1;
    }
  }

  if (latest.meta?.finalRoundActive) {
    if (releasedGifts > 0) {
      patch['meta/finalRoundActive'] = false;
      patch['meta/finalRoundTurnsLeft'] = 0;
      patch.giftTileIndex = pickRandomGiftTile(null, 0);
    } else if (newTurnOrder.length > 0) {
      patch['meta/finalRoundTurnsLeft'] = Math.min(Number(latest.meta.finalRoundTurnsLeft || 1), newTurnOrder.length);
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
    patch['meta/finalRoundActive'] = false;
    patch['meta/finalRoundTurnsLeft'] = 0;
    patch.gameIntro = null;
    patch.pendingAction = null;
    patch.activeEvent = null;
    patch.minigame = null;
    patch.dice = null;
    patch.inputs = null;
  } else if (status !== 'LOBBY') {
    if ((status === 'CHEST_SELECTION' || status === 'STEAL_SELECTION' || status === 'SWAP_SELECTION') && wasPendingActor) {
      patch['meta/status'] = 'BOARD_TURN';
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

  const giftSuffix = releasedGifts > 0 ? ` (${releasedGifts} regalo${releasedGifts === 1 ? '' : 's'} devuelto${releasedGifts === 1 ? '' : 's'})` : '';
  showToast(`🚪 ${removedPlayer.emoji} ${removedPlayer.name} retirado de la sala${giftSuffix}.`, 'red', 2800);
}

async function resetRoomToLobby() {
  if (!client) return;
  clearMinigameTimers();
  clearArmedRemove();
  isAnimatingTurn = false;
  processedNonces.clear();
  confetti.stop();
  islandArt.setCelebration(false);
  islandArt.setFinalRound(false);
  els.overlayCard.dataset.overlayKind = '';
  els.tvOverlay.classList.add('hidden');

  const giftCount = roomState?.meta?.giftCount || DEFAULT_GIFT_COUNT;
  const keptPlayers = roomState?.players || {};
  await client.setPath('', createInitialRoomState(roomCode, giftCount, keptPlayers));
  showToast('🔄 Sala reiniciada al Lobby manteniendo jugadores.', 'blue', 2400);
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
  islandArt.setCelebration(false);
  islandArt.setFinalRound(false);
  els.tokensLayer.innerHTML = '';
  els.overlayCard.dataset.overlayKind = '';
  els.tvOverlay.classList.add('hidden');

  roomCode = normalized;
  localStorage.setItem(TV_ROOM_STORAGE_KEY, roomCode);

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set('room', roomCode);
  if (isDemoMode()) nextUrl.searchParams.set('demo', '1');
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
    showToast('📋 Enlace de invitación copiado.', 'green', 2200);
  } catch {
    showToast(`Enlace: ${url}`, 'blue', 3400);
  }
}

/* ============================================================================
 * EVENTOS UI Y CONTROLES DE EMERGENCIA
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
  if (ev.key === 'Escape' && !els.roomModal.classList.contains('hidden')) closeRoomModal();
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
  while (candidate === roomCode) candidate = generateRoomCode();
  switchRoom(candidate);
});

els.lobbyPlayersGrid.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-remove-player]');
  if (!btn) return;
  const pid = btn.getAttribute('data-remove-player');
  if (pid) removePlayer(pid);
});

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
  showToast(`Pulsa de nuevo para retirar a ${player ? player.name : 'este jugador'}`, 'red', 3000);
  if (roomState) renderGiftsSidebar(roomState);
  armedRemoveTimer = setTimeout(() => {
    clearArmedRemove();
    if (roomState) renderGiftsSidebar(roomState);
  }, 3500);
});

els.overlayCard.addEventListener('click', (ev) => {
  if (ev.target.closest('#podium-play-again-btn')) resetRoomToLobby();
  if (ev.target.closest('#intro-continue-btn')) beginFirstTurn();
});

els.giftMinusBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status !== 'LOBBY') return;
  const next = Math.max(2, (roomState.meta?.giftCount || DEFAULT_GIFT_COUNT) - 1);
  await client.updatePath('', { 'meta/giftCount': next, gifts: buildInitialGifts(next) });
});

els.giftPlusBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status !== 'LOBBY') return;
  const next = Math.min(MAX_GIFTS, (roomState.meta?.giftCount || DEFAULT_GIFT_COUNT) + 1);
  await client.updatePath('', { 'meta/giftCount': next, gifts: buildInitialGifts(next) });
});

els.lobbyStartBtn.addEventListener('click', startGame);
els.hostStartBtn.addEventListener('click', startGame);

els.hostSkipBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status === 'LOBBY') return;
  if (roomState.meta?.status === 'GAME_INTRO') {
    await beginFirstTurn();
    return;
  }
  clearMinigameTimers();
  isAnimatingTurn = false;
  showToast('⏭️ Turno saltado por el anfitrión.', 'gold', 2000);
  await client.updatePath('', {
    inputs: null,
    gameIntro: null,
    activeEvent: null,
    pendingAction: null,
    minigame: null
  });
  await advanceTurn();
});

els.hostForceMgEndBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status !== 'MINIGAME') return;
  const mg = roomState.minigame;
  if (mg && MINIGAME_META[mg.id]?.twoPhase && mg.phase === 'PLAYING' && Object.keys(mg.results || {}).length > 0) {
    showToast('🗳️ Pasando a la fase de votación…', 'gold', 2000);
    await advanceMinigameToVoting(mg.nonce);
    return;
  }
  showToast('⏹️ Minijuego cerrado por el anfitrión.', 'gold', 2000);
  await finishMinigame(mg?.nonce, true);
});

els.hostLaunchMgBtn.addEventListener('click', async () => {
  if (!roomState || roomState.meta?.status === 'LOBBY' || roomState.meta?.status === 'GAME_INTRO' || roomState.meta?.status === 'PODIUM') return;
  await launchMinigame(els.hostMgSelect.value || 'RANDOM');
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
 * ARRANQUE Y SUSCRIPCIÓN
 * ============================================================================ */

async function connectToRoom(targetCode) {
  client = createRoomClient(targetCode);

  const existing = await client.getOnce('');
  if (!existing) {
    await client.setPath('', createInitialRoomState(targetCode, DEFAULT_GIFT_COUNT, {}));
  } else {
    const st = existing.meta?.status;
    if (st === 'GAME_INTRO') {
      const startedAt = Number(existing.gameIntro?.startedAt || existing.meta?.introStartedAt || Date.now());
      const durationMs = Number(existing.gameIntro?.durationMs || GAME_INTRO_DURATION_MS);
      if (startedAt + durationMs <= Date.now()) {
        await client.updatePath('', { gameIntro: null, 'meta/status': 'BOARD_TURN', 'meta/lastUpdated': Date.now() });
      } else {
        scheduleGameIntroTimers(startedAt, durationMs);
      }
    } else if (st === 'ROLLING' || st === 'MOVING' || st === 'EVENT_CARD') {
      await client.updatePath('', { activeEvent: null, 'meta/status': 'BOARD_TURN' });
    } else if (st === 'MINIGAME' && existing.minigame?.phase === 'PLAYING') {
      const remaining = Math.max(2500, (MINIGAME_META[existing.minigame.id]?.timeoutMs || 12000) - 2000);
      minigameTimer = setTimeout(() => finishMinigame(existing.minigame.nonce, true), remaining);
    } else if (st === 'PODIUM') {
      confetti.burst(100, true);
      islandArt.setCelebration(true);
    }
    if (existing.meta?.status !== 'LOBBY' && !existing.meta?.finalRoundActive && existing.giftTileIndex == null && getFreeGifts(existing).length > 0) {
      await client.updatePath('', { giftTileIndex: pickRandomGiftTile(null, 0) });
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

    const status = state.meta?.status;
    if (status === 'BOARD_TURN' && state.inputs?.roll) {
      handleDiceInput(state.inputs.roll);
    } else if (status === 'CHEST_SELECTION' && state.inputs?.chestChoice) {
      handleChestChoice(state.inputs.chestChoice);
    } else if (status === 'STEAL_SELECTION' && state.inputs?.stealChoice) {
      handleStealChoice(state.inputs.stealChoice);
    } else if (status === 'SWAP_SELECTION' && state.inputs?.swapChoice) {
      handleSwapChoice(state.inputs.swapChoice);
    } else if (status === 'MINIGAME' && state.minigame?.phase === 'PLAYING') {
      const turnOrder = normalizeTurnOrder(state.turnOrder, state.players || {});
      const results = state.minigame.results || {};
      const allAnswered = turnOrder.length > 0 && turnOrder.every((pid) => Boolean(results[pid]));
      if (allAnswered) {
        if (MINIGAME_META[state.minigame.id]?.twoPhase) {
          advanceMinigameToVoting(state.minigame.nonce);
        } else {
          finishMinigame(state.minigame.nonce, false);
        }
      }
    } else if (status === 'MINIGAME' && state.minigame?.phase === 'VOTING') {
      const turnOrder = normalizeTurnOrder(state.turnOrder, state.players || {});
      const votes = state.minigame.votes || {};
      const allVoted = turnOrder.length > 0 && turnOrder.every((pid) => Boolean(votes[pid]));
      if (allVoted) finishMinigame(state.minigame.nonce, false);
    }
  });
}

async function bootstrap() {
  buildBoardDom();
  renderQrCodes();

  if (isDemoMode()) els.demoBadge.classList.remove('hidden');

  if (!isFirebaseConfigured() && !isDemoMode()) {
    els.firebaseWarning.classList.remove('hidden');
    els.statusText.textContent = 'Configuración de Firebase pendiente';
    return;
  }

  if (typeof ResizeObserver !== 'undefined' && !resizeObserverAttached) {
    resizeObserverAttached = true;
    const ro = new ResizeObserver(() => {
      if (roomState && roomState.meta?.status !== 'LOBBY') {
        drawBoardConnections();
        renderTokensAndGiftSpot(roomState);
      }
    });
    ro.observe(els.boardWrapper);
  }

  await connectToRoom(roomCode);
}

bootstrap();
