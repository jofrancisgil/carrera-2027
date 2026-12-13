/**
 * ============================================================================
 * CARRERA HACIA 2027 — CONTROLADOR DEL MÓVIL (INVITADO)
 * ============================================================================
 * - Detecta automáticamente `?room=XXXX` en la URL.
 * - Persiste sesión (`roomCode`, `playerId`, nombre, emoji) en `localStorage`.
 * - Usa `navigator.vibrate()` en turnos, minijuegos y robos.
 * - Ejecuta los 7 minijuegos localmente con `performance.now()` enviando solo el
 *   resultado final a Firebase para evitar latencia de red.
 */

import {
  BOARD_TILES,
  TILE_TYPES,
  AVATAR_EMOJIS,
  MINIGAME_META,
  MINIGAME_WINS_FOR_GIFT,
  MAX_STEALS_BEFORE_LOCK
} from './game-data.js';
import {
  createRoomClient,
  isFirebaseConfigured,
  isDemoMode
} from './firebase-config.js';
import { soundEngine } from './audio.js';

const LAST_TILE = BOARD_TILES.length - 1;

const SESSIONS_KEY = 'carrera2027_sessions';
const LAST_ROOM_KEY = 'carrera2027_last_room';
const PROFILE_KEY = 'carrera2027_profile';

/* ============================================================================
 * UTILIDADES Y PERSISTENCIA LOCAL
 * ============================================================================ */

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function vibrate(pattern) {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate(pattern);
  } catch {
    // Ignorar en navegadores sin vibración
  }
}

function createNonce() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createPlayerId() {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getSessionsMap() {
  try {
    return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function saveSession(roomCode, playerId, name, emoji) {
  try {
    const map = getSessionsMap();
    map[roomCode] = { playerId, name, emoji, savedAt: Date.now() };
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(map));
    localStorage.setItem(LAST_ROOM_KEY, roomCode);
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, emoji }));
  } catch {
    // Ignorar cuota llena
  }
}

function removeSession(roomCode) {
  try {
    const map = getSessionsMap();
    delete map[roomCode];
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(map));
    if (localStorage.getItem(LAST_ROOM_KEY) === roomCode) {
      localStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    // Ignorar
  }
}

function getSavedProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function normalizeTurnOrder(rawOrder, playersMap) {
  const arr = Array.isArray(rawOrder)
    ? rawOrder.filter(Boolean)
    : rawOrder && typeof rawOrder === 'object'
      ? Object.keys(rawOrder).sort((a, b) => Number(a) - Number(b)).map((k) => rawOrder[k]).filter(Boolean)
      : [];
  const valid = [];
  const seen = new Set();
  for (const id of arr) {
    if (playersMap[id] && !seen.has(id)) {
      valid.push(id);
      seen.add(id);
    }
  }
  return valid;
}

/* ============================================================================
 * REFERENCIAS DOM Y ESTADO LOCAL
 * ============================================================================ */

const els = {
  headerSub: document.getElementById('m-header-sub'),
  roomPill: document.getElementById('m-room-pill'),
  audioBtn: document.getElementById('m-audio-btn'),
  firebaseWarning: document.getElementById('m-firebase-warning'),

  joinView: document.getElementById('m-join-view'),
  autoRoomBadge: document.getElementById('m-auto-room-badge'),
  detectedRoom: document.getElementById('m-detected-room'),
  changeRoomBtn: document.getElementById('m-change-room-btn'),
  roomField: document.getElementById('m-room-field'),
  roomInput: document.getElementById('m-room-input'),
  nameInput: document.getElementById('m-name-input'),
  emojiGrid: document.getElementById('m-emoji-grid'),
  joinError: document.getElementById('m-join-error'),
  joinBtn: document.getElementById('m-join-btn'),

  playView: document.getElementById('m-play-view'),
  myAvatar: document.getElementById('m-my-avatar'),
  myName: document.getElementById('m-my-name'),
  myPos: document.getElementById('m-my-pos'),
  myStars: document.getElementById('m-my-stars'),
  myGifts: document.getElementById('m-my-gifts'),
  leaveBtn: document.getElementById('m-leave-btn'),
  stage: document.getElementById('m-stage')
};

let selectedEmoji = AVATAR_EMOJIS[0];
let activeClient = null;
let unsubscribeRoom = null;
let myRoomCode = '';
let myPlayerId = '';
let latestState = null;

// Control para no reiniciar DOM de minijuego ni vibrar repetido ante actualizaciones de otros jugadores
let renderedStageKey = '';
let lastWasMyTurn = false;
let lastGiftCount = 0;
let lastStatus = '';
let localMgCleanup = null;
let submittedMgNonces = new Set();
let selectedSwapTargetGiftId = null;

/* ============================================================================
 * AUDIO Y SELECTOR DE EMOJI
 * ============================================================================ */

function updateAudioBtn() {
  els.audioBtn.textContent = soundEngine.isMuted() ? '🔇' : '🔊';
}

document.addEventListener('pointerdown', () => soundEngine.unlock(), { once: true });
els.audioBtn.addEventListener('click', () => {
  soundEngine.toggleMute();
  updateAudioBtn();
});
updateAudioBtn();

function renderEmojiPicker() {
  els.emojiGrid.innerHTML = AVATAR_EMOJIS.map((emoji) => `
    <button type="button" class="emoji-choice ${emoji === selectedEmoji ? 'is-selected' : ''}" data-emoji="${escapeHtml(emoji)}" aria-label="Elegir ${escapeHtml(emoji)}">
      ${escapeHtml(emoji)}
    </button>
  `).join('');

  els.emojiGrid.querySelectorAll('.emoji-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedEmoji = btn.dataset.emoji;
      renderEmojiPicker();
    });
  });
}

function showJoinError(msg) {
  if (!msg) {
    els.joinError.classList.add('hidden');
    els.joinError.textContent = '';
    return;
  }
  els.joinError.textContent = msg;
  els.joinError.classList.remove('hidden');
}

function setDetectedRoomMode(roomCode) {
  if (roomCode && /^[A-Z]{4}$/.test(roomCode)) {
    els.roomInput.value = roomCode;
    els.detectedRoom.textContent = roomCode;
    els.autoRoomBadge.classList.remove('hidden');
    els.roomField.classList.add('hidden');
  } else {
    els.autoRoomBadge.classList.add('hidden');
    els.roomField.classList.remove('hidden');
  }
}

els.changeRoomBtn.addEventListener('click', () => {
  setDetectedRoomMode('');
  els.roomInput.value = '';
  els.roomInput.focus();
});

/* ============================================================================
 * CONEXIÓN / RECONEXIÓN A LA SALA
 * ============================================================================ */

function cleanupMinigameLoop() {
  if (typeof localMgCleanup === 'function') {
    localMgCleanup();
    localMgCleanup = null;
  }
}

function disconnectToJoinScreen(noticeMsg = '') {
  if (unsubscribeRoom) {
    unsubscribeRoom();
    unsubscribeRoom = null;
  }
  cleanupMinigameLoop();
  if (myRoomCode) removeSession(myRoomCode);
  activeClient = null;
  myRoomCode = '';
  myPlayerId = '';
  latestState = null;
  renderedStageKey = '';
  lastWasMyTurn = false;
  lastGiftCount = 0;
  lastStatus = '';
  selectedSwapTargetGiftId = null;
  els.playView.classList.add('hidden');
  els.roomPill.classList.add('hidden');
  els.headerSub.textContent = 'Mando del invitado';
  els.joinView.classList.remove('hidden');
  showJoinError(noticeMsg);
}

async function connectToRoom(roomCode, playerId, name, emoji, isReconnect = false) {
  if (unsubscribeRoom) {
    unsubscribeRoom();
    unsubscribeRoom = null;
  }
  cleanupMinigameLoop();

  const client = createRoomClient(roomCode);
  const roomSnapshot = await client.getOnce('');
  if (!roomSnapshot || !roomSnapshot.meta) {
    if (isReconnect) {
      removeSession(roomCode);
      return false;
    }
    showJoinError(`No se encontró la sala "${roomCode}". Comprueba el código en la TV.`);
    return false;
  }

  const existingPlayer = roomSnapshot.players?.[playerId];
  if (isReconnect && !existingPlayer) {
    removeSession(roomCode);
    return false;
  }

  if (!existingPlayer) {
    await client.setPath(`players/${playerId}`, {
      id: playerId,
      name,
      emoji,
      pos: 0,
      minigameWins: 0,
      joinedAt: Date.now(),
      connected: true
    });
  } else {
    await client.updatePath(`players/${playerId}`, {
      connected: true
    });
  }

  client.setupDisconnect(`players/${playerId}/connected`, false);

  activeClient = client;
  myRoomCode = roomCode;
  myPlayerId = playerId;
  saveSession(roomCode, playerId, existingPlayer?.name || name, existingPlayer?.emoji || emoji);

  els.joinView.classList.add('hidden');
  els.playView.classList.remove('hidden');
  els.roomPill.textContent = roomCode;
  els.roomPill.classList.remove('hidden');
  els.headerSub.textContent = isDemoMode() ? 'Modo Demo Local' : 'Conectado en directo';

  soundEngine.playJoin();

  renderedStageKey = '';
  unsubscribeRoom = client.subscribe('', (state) => {
    if (!state) {
      disconnectToJoinScreen('La sala se ha cerrado o ha cambiado. Introduce el código actual para entrar.');
      return;
    }
    if (!state.players?.[myPlayerId]) {
      disconnectToJoinScreen('El anfitrión te ha retirado de la sala. Puedes volver a entrar si lo deseas.');
      return;
    }
    latestState = state;
    renderPlayerState(state);
  });

  return true;
}

els.joinBtn.addEventListener('click', async () => {
  showJoinError('');
  if (!isFirebaseConfigured() && !isDemoMode()) {
    showJoinError('Firebase no está configurado todavía en firebase-config.js.');
    return;
  }

  const roomCode = els.roomInput.value.trim().toUpperCase();
  const name = els.nameInput.value.trim();

  if (!/^[A-Z]{4}$/.test(roomCode)) {
    showJoinError('Introduce un código de sala válido de 4 letras.');
    return;
  }
  if (!name) {
    showJoinError('Escribe tu nombre para que todos te vean en el tablero.');
    return;
  }

  els.joinBtn.disabled = true;
  els.joinBtn.textContent = 'Conectando…';
  try {
    const sessions = getSessionsMap();
    const playerId = sessions[roomCode]?.playerId || createPlayerId();
    const ok = await connectToRoom(roomCode, playerId, name, selectedEmoji, false);
    if (!ok) {
      els.joinBtn.disabled = false;
      els.joinBtn.textContent = '🎆 Entrar a la Carrera';
    }
  } catch (err) {
    showJoinError(`Error de conexión: ${err.message || err}`);
  } finally {
    els.joinBtn.disabled = false;
    els.joinBtn.textContent = '🎆 Entrar a la Carrera';
  }
});

els.leaveBtn.addEventListener('click', () => {
  disconnectToJoinScreen('');
});

/* ============================================================================
 * RENDERIZADO DE INTERFAZ DE PARTIDA EN MÓVIL
 * ============================================================================ */

function renderPlayerHeader(state) {
  const me = state.players?.[myPlayerId];
  if (!me) return;
  const pos = Math.max(0, Math.min(LAST_TILE, Number(me.pos || 0)));
  const tile = BOARD_TILES[pos] || BOARD_TILES[0];

  els.myAvatar.textContent = me.emoji;
  els.myName.textContent = me.name;
  els.myPos.textContent = `Casilla ${pos}/${LAST_TILE} · ${tile.icon} ${tile.label}`;

  const wins = Math.max(0, Number(me.minigameWins || 0));
  const isHot = wins >= MINIGAME_WINS_FOR_GIFT - 1;
  if (els.myStars) {
    els.myStars.classList.toggle('is-hot', isHot);
    els.myStars.textContent = isHot
      ? `⭐ ${wins}/${MINIGAME_WINS_FOR_GIFT} para regalo ✨`
      : `⭐ ${wins}/${MINIGAME_WINS_FOR_GIFT} para regalo`;
  }

  const gifts = Object.values(state.gifts || {})
    .filter((g) => g.ownerId === myPlayerId)
    .sort((a, b) => Number(a.id) - Number(b.id));

  // Vibración si te acaban de robar un regalo
  if (lastGiftCount > gifts.length && lastStatus !== 'LOBBY') {
    vibrate([220, 80, 220]);
    soundEngine.playStealAlarm();
  }
  lastGiftCount = gifts.length;

  if (gifts.length === 0) {
    els.myGifts.innerHTML = `<span class="m-gift-tag" style="opacity:0.7;">🎁 Sin regalos aún</span>`;
  } else {
    els.myGifts.innerHTML = gifts.map((g) => `
      <span class="m-gift-tag ${g.locked ? 'is-locked' : ''}">
        <span>${escapeHtml(g.icon || '🎁')}</span>
        <span>${escapeHtml(g.label)}</span>
        ${g.locked ? '<span>🔒</span>' : g.stealCount ? `<span style="opacity:0.75;">(${g.stealCount}/2)</span>` : ''}
      </span>
    `).join('');
  }
}

function renderPlayerState(state) {
  renderPlayerHeader(state);

  const status = state.meta?.status || 'LOBBY';
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const activePlayerId = turnOrder[state.turnIndex || 0] || null;
  const isMyTurn = status === 'BOARD_TURN' && activePlayerId === myPlayerId;
  const pending = state.pendingAction;

  // Háptica al inicio de tu turno o Meta 2027
  if (isMyTurn && !lastWasMyTurn) {
    vibrate([120, 60, 120]);
  }
  lastWasMyTurn = isMyTurn;

  if ((status === 'FINAL_SWAP' || status === 'PODIUM') && lastStatus !== status) {
    vibrate([100, 50, 100, 50, 220]);
  }
  lastStatus = status;

  if (status === 'MINIGAME' && state.minigame) {
    renderMobileMinigame(state);
    return;
  }

  cleanupMinigameLoop();

  const stageKey = `${status}|${activePlayerId}|${pending?.type || ''}|${pending?.playerId || ''}|${pending?.startedAt || ''}|${selectedSwapTargetGiftId || ''}|${state.winnerId || ''}`;
  if (renderedStageKey === stageKey) return;
  renderedStageKey = stageKey;

  if (status === 'LOBBY') {
    const count = Object.keys(playersMap).length;
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center;">
        <div style="font-size: 3rem; margin-bottom: 6px;">🥂</div>
        <h2 style="margin:0 0 8px 0; font-family: var(--font-display); color: var(--gold-100);">¡Ya estás dentro!</h2>
        <p style="margin:0; color: var(--text-muted); line-height: 1.45;">
          Mira tu avatar en la televisión. Hay <strong>${count}</strong> ${count === 1 ? 'jugador' : 'jugadores'} en el Lobby esperando a que el anfitrión inicie la partida.
        </p>
      </div>
    `;
    return;
  }

  if (status === 'BOARD_TURN') {
    if (isMyTurn) {
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center; border-color: var(--border-gold);">
          <div style="color: var(--gold-300); font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; font-size: 0.82rem; margin-bottom: 10px;">
            ¡Es tu turno!
          </div>
          <button id="m-roll-btn" class="btn btn-gold m-big-action-btn" type="button">
            <span class="m-big-action-icon">🎲</span>
            <span>Tirar Dado</span>
          </button>
        </div>
      `;
      document.getElementById('m-roll-btn').addEventListener('click', async (ev) => {
        ev.currentTarget.disabled = true;
        vibrate(45);
        soundEngine.playDiceLand();
        await activeClient.setPath('inputs/roll', {
          playerId: myPlayerId,
          nonce: createNonce(),
          at: Date.now()
        });
      });
    } else {
      const activePlayer = activePlayerId ? playersMap[activePlayerId] : null;
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center;">
          <div style="font-size: 2.8rem; margin-bottom: 6px;">${activePlayer ? escapeHtml(activePlayer.emoji) : '🎲'}</div>
          <h2 style="margin:0 0 8px 0; font-family: var(--font-display); color: var(--gold-100);">
            Turno de ${activePlayer ? escapeHtml(activePlayer.name) : 'otro jugador'}
          </h2>
          <p style="margin:0; color: var(--text-muted);">Sigue la carrera en la televisión y prepárate por si cae un minijuego.</p>
        </div>
      `;
    }
    return;
  }

  if (status === 'ROLLING' || status === 'MOVING' || status === 'EVENT_CARD') {
    const label = status === 'ROLLING'
      ? '🎲 Tirando el dado…'
      : status === 'MOVING'
        ? '🏃 Avanzando por el tablero…'
        : '✨ ¡Carta de Evento en la TV!';
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center;">
        <h2 style="margin:0 0 8px 0; font-family: var(--font-display); color: var(--gold-100);">${label}</h2>
        <p style="margin:0; color: var(--text-muted);">Mira la pantalla de la televisión.</p>
      </div>
    `;
    return;
  }

  if (status === 'CHEST_SELECTION' && pending) {
    if (pending.playerId === myPlayerId) {
      const freeGifts = Object.values(state.gifts || {})
        .filter((g) => !g.ownerId)
        .sort((a, b) => Number(a.id) - Number(b.id));
      els.stage.innerHTML = `
        <div class="m-card" style="border-color: var(--border-gold);">
          <h2 style="margin:0 0 6px 0; font-family: var(--font-display); color: var(--gold-300);">🎁 ¡Elige una caja!</h2>
          <p style="margin:0 0 12px 0; font-size:0.92rem; color: var(--text-muted);">${escapeHtml(pending.reason || 'Elige un paquete libre de la mesa y ábrelo en directo.')}</p>
          <div class="m-choice-list">
            ${freeGifts.map((g) => `
              <button class="m-choice-btn" type="button" data-gift-id="${g.id}">
                <span>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)}</span>
                <span style="color: var(--gold-300);">Abrir →</span>
              </button>
            `).join('')}
          </div>
        </div>
      `;
      els.stage.querySelectorAll('[data-gift-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          vibrate(60);
          soundEngine.playChestOpen();
          await activeClient.setPath('inputs/chestChoice', {
            playerId: myPlayerId,
            giftId: Number(btn.dataset.giftId),
            nonce: createNonce(),
            at: Date.now()
          });
        });
      });
    } else {
      const actor = playersMap[pending.playerId];
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center;">
          <div style="font-size:2.6rem;">🎁</div>
          <h2 style="margin:6px 0; font-family:var(--font-display);">${actor ? escapeHtml(actor.emoji + ' ' + actor.name) : 'Jugador'} está eligiendo cofre</h2>
          <p style="margin:0; color:var(--text-muted);">¡Pronto sabremos qué paquete abre!</p>
        </div>
      `;
    }
    return;
  }

  if (status === 'STEAL_SELECTION' && pending) {
    if (pending.playerId === myPlayerId) {
      vibrate([150, 60, 150]);
      const stealable = Object.values(state.gifts || {})
        .filter((g) => g.ownerId && g.ownerId !== myPlayerId && !g.locked && Number(g.stealCount || 0) < MAX_STEALS_BEFORE_LOCK)
        .sort((a, b) => Number(a.id) - Number(b.id));
      els.stage.innerHTML = `
        <div class="m-card" style="border-color: rgba(251, 59, 100, 0.7);">
          <h2 style="margin:0 0 6px 0; font-family: var(--font-display); color: #fda4af;">🦊 ¡Elige qué regalo robar!</h2>
          <p style="margin:0 0 12px 0; font-size:0.92rem; color: var(--text-muted);">${escapeHtml(pending.reason || '')}</p>
          <div class="m-choice-list">
            ${stealable.map((g) => {
              const owner = playersMap[g.ownerId];
              const nextLock = Number(g.stealCount || 0) + 1 >= MAX_STEALS_BEFORE_LOCK;
              return `
                <button class="m-choice-btn" type="button" data-steal-id="${g.id}">
                  <div>
                    <div>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)}</div>
                    <div class="m-choice-sub">De ${owner ? escapeHtml(owner.emoji + ' ' + owner.name) : '?'}</div>
                  </div>
                  <span style="font-size:0.82rem; color:${nextLock ? 'var(--gold-300)' : '#fda4af'};">
                    ${nextLock ? '2º robo → 🔒' : 'Robo 1/2'}
                  </span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
      els.stage.querySelectorAll('[data-steal-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          vibrate([90, 40, 90]);
          soundEngine.playStealAlarm();
          await activeClient.setPath('inputs/stealChoice', {
            playerId: myPlayerId,
            giftId: Number(btn.dataset.stealId),
            nonce: createNonce(),
            at: Date.now()
          });
        });
      });
    } else {
      const actor = playersMap[pending.playerId];
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center; border-color: rgba(251, 59, 100, 0.5);">
          <div style="font-size:2.6rem;">🦊</div>
          <h2 style="margin:6px 0; font-family:var(--font-display); color:#fda4af;">¡Alerta de robo!</h2>
          <p style="margin:0; color:var(--text-muted);">${actor ? escapeHtml(actor.emoji + ' ' + actor.name) : 'Un jugador'} está eligiendo qué regalo desbloqueado robar…</p>
        </div>
      `;
    }
    return;
  }

  if (status === 'FINAL_SWAP' && pending) {
    if (pending.playerId === myPlayerId) {
      const rivalGifts = Object.values(state.gifts || {})
        .filter((g) => g.ownerId && g.ownerId !== myPlayerId)
        .sort((a, b) => Number(a.id) - Number(b.id));
      const myOwned = Object.values(state.gifts || {})
        .filter((g) => g.ownerId === myPlayerId)
        .sort((a, b) => Number(a.id) - Number(b.id));

      els.stage.innerHTML = `
        <div class="m-card" style="border-color: var(--border-gold);">
          <h2 style="margin:0 0 6px 0; font-family: var(--font-display); color: var(--gold-300);">🏆 ¡Meta 2027! Intercambio Final</h2>
          <p style="margin:0 0 12px 0; font-size:0.9rem; color: var(--text-muted);">
            Por llegar primero, puedes elegir <strong>cualquier regalo de otro jugador (¡incluso 🔒!)</strong>.
          </p>

          <div style="font-size:0.8rem; font-weight:700; color:var(--text-muted); margin-bottom:6px;">
            1. Elige el regalo que quieres llevarte:
          </div>
          <div class="m-choice-list" style="margin-bottom:12px;">
            ${rivalGifts.map((g) => {
              const owner = playersMap[g.ownerId];
              const isSel = selectedSwapTargetGiftId === g.id;
              return `
                <button class="m-choice-btn ${isSel ? 'is-selected' : ''}" type="button" data-target-gift="${g.id}">
                  <div>
                    <div>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)} ${g.locked ? '🔒' : ''}</div>
                    <div class="m-choice-sub">Actual: ${owner ? escapeHtml(owner.emoji + ' ' + owner.name) : '?'}</div>
                  </div>
                  <span>${isSel ? '✅ Elegido' : 'Elegir'}</span>
                </button>
              `;
            }).join('')}
          </div>

          ${selectedSwapTargetGiftId && myOwned.length > 0 ? `
            <div style="font-size:0.8rem; font-weight:700; color:var(--text-muted); margin-bottom:6px;">
              2. ¿Cuál de tus regalos entregas a cambio?
            </div>
            <div class="m-choice-list" style="margin-bottom:12px;">
              ${myOwned.map((mg) => `
                <button class="m-choice-btn" type="button" data-give-gift="${mg.id}">
                  <span>${escapeHtml(mg.icon || '🎁')} Dar ${escapeHtml(mg.label)}</span>
                  <span style="color:var(--gold-300);">Confirmar cambio →</span>
                </button>
              `).join('')}
            </div>
          ` : ''}

          <button id="m-keep-gifts-btn" class="btn btn-ghost" style="width:100%;" type="button">
            Conservar mis regalos (Cerrar 2027)
          </button>
        </div>
      `;

      els.stage.querySelectorAll('[data-target-gift]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const targetId = Number(btn.dataset.targetGift);
          if (myOwned.length === 0) {
            await activeClient.setPath('inputs/finalSwapChoice', {
              playerId: myPlayerId,
              mode: 'SWAP',
              targetGiftId: targetId,
              giveGiftId: null,
              nonce: createNonce(),
              at: Date.now()
            });
            return;
          }
          selectedSwapTargetGiftId = targetId;
          renderedStageKey = '';
          renderPlayerState(latestState);
        });
      });

      els.stage.querySelectorAll('[data-give-gift]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const giveId = Number(btn.dataset.giveGift);
          await activeClient.setPath('inputs/finalSwapChoice', {
            playerId: myPlayerId,
            mode: 'SWAP',
            targetGiftId: selectedSwapTargetGiftId,
            giveGiftId: giveId,
            nonce: createNonce(),
            at: Date.now()
          });
        });
      });

      document.getElementById('m-keep-gifts-btn').addEventListener('click', async () => {
        await activeClient.setPath('inputs/finalSwapChoice', {
          playerId: myPlayerId,
          mode: 'KEEP',
          targetGiftId: null,
          giveGiftId: null,
          nonce: createNonce(),
          at: Date.now()
        });
      });
    } else {
      const winner = playersMap[pending.playerId];
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center;">
          <div style="font-size:2.8rem;">🏆</div>
          <h2 style="margin:6px 0; font-family:var(--font-display); color:var(--gold-300);">
            ¡${winner ? escapeHtml(winner.name) : 'Ganador'} llegó a 2027!
          </h2>
          <p style="margin:0; color:var(--text-muted);">Está realizando su intercambio final libre (incluso sobre cajas 🔒)…</p>
        </div>
      `;
    }
    return;
  }

  if (status === 'PODIUM') {
    const winner = state.winnerId ? playersMap[state.winnerId] : null;
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center; border-color: var(--border-gold);">
        <div style="font-size:3rem;">🎆🥂🏆</div>
        <h2 style="margin:6px 0; font-family:var(--font-display); color:var(--gold-100);">¡Feliz 2027!</h2>
        <p style="margin:0; color:var(--text-muted);">
          ${winner ? `Ganó la carrera <strong>${escapeHtml(winner.emoji)} ${escapeHtml(winner.name)}</strong>.` : ''}
          Mira tus regalos finales arriba y abre la tabla completa en la TV.
        </p>
      </div>
    `;
  }
}

/* ============================================================================
 * 7 MINIJUEGOS LOCALES CON performance.now()
 * ============================================================================ */

function renderMobileMinigame(state) {
  const mg = state.minigame;
  const meta = MINIGAME_META[mg.id] || { title: mg.id, icon: '🎮', shortRule: '' };
  const mgKey = `${mg.nonce}:${mg.phase}`;

  if (renderedStageKey === mgKey) return;
  renderedStageKey = mgKey;
  cleanupMinigameLoop();

  if (mg.phase === 'INTRO') {
    vibrate([90, 50, 150]);
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center; border-color: rgba(16, 185, 129, 0.6);">
        <div style="font-size:3rem;">${escapeHtml(meta.icon)}</div>
        <h2 style="margin:6px 0; font-family:var(--font-display); color:var(--gold-100);">${escapeHtml(meta.title)}</h2>
        <p style="margin:0 0 12px 0; color:var(--text-muted);">${escapeHtml(meta.shortRule)}</p>
        ${mg.prompt ? `<div style="padding:10px 12px; border-radius:12px; background:rgba(255,255,255,0.08); font-weight:700; margin-bottom:10px;">“${escapeHtml(mg.prompt)}”</div>` : ''}
        <div style="color:#6ee7b7; font-weight:800;">¡Prepárate! Empieza en unos segundos…</div>
      </div>
    `;
    return;
  }

  if (mg.phase === 'RESULTS') {
    const winner = mg.winnerId ? state.players?.[mg.winnerId] : null;
    const iWon = mg.winnerId === myPlayerId;
    if (iWon) vibrate([120, 60, 180]);

    let rewardBadgeHtml = '';
    if (mg.winnerId && winner) {
      const winnerStars = Math.max(0, Number(winner.minigameWins || 0));
      const reachedGift = Boolean(mg.wonGift || mg.grantedGift || winnerStars === 0);
      rewardBadgeHtml = reachedGift
        ? `<div class="m-mg-result-badge is-gift">🎁 ¡${MINIGAME_WINS_FOR_GIFT}/${MINIGAME_WINS_FOR_GIFT} estrellas! Premio de regalo</div>`
        : `<div class="m-mg-result-badge">⭐ +1 estrella (${winnerStars}/${MINIGAME_WINS_FOR_GIFT} para regalo)</div>`;
    }

    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center; border-color:${iWon ? 'var(--border-gold)' : 'var(--border-subtle)'};">
        <div style="font-size:2.8rem;">${iWon ? '🏆' : '🎮'}</div>
        <h2 style="margin:6px 0; font-family:var(--font-display); color:var(--gold-100);">
          ${iWon ? '¡Has ganado el minijuego!' : winner ? `Ganó ${escapeHtml(winner.emoji)} ${escapeHtml(winner.name)}` : 'Ronda cerrada'}
        </h2>
        ${rewardBadgeHtml}
        <p style="margin:0; color:var(--text-muted);">${escapeHtml(mg.summary || '')}</p>
      </div>
    `;
    return;
  }

  // PHASE: PLAYING
  vibrate(70);

  if (mg.results?.[myPlayerId] || submittedMgNonces.has(mg.nonce)) {
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center;">
        <div style="font-size:2.6rem;">✅</div>
        <h2 style="margin:6px 0; font-family:var(--font-display);">Resultado enviado</h2>
        <p style="margin:0; color:var(--text-muted);">Esperando a que terminen los demás jugadores…</p>
      </div>
    `;
    return;
  }

  if (mg.id === 'BLIND_TIMER') {
    runBlindTimerMobile(mg);
  } else if (mg.id === 'CAVA_TAP') {
    runCavaTapMobile(mg);
  } else if (mg.id === 'BELL_REFLEX') {
    runBellReflexMobile(mg);
  } else if (mg.id === 'GROUP_VOTE') {
    runGroupVoteMobile(state, mg);
  } else if (mg.id === 'GRAPES_HUNT') {
    runGrapesHuntMobile(mg);
  } else if (mg.id === 'TRIVIA_FLASH') {
    runTriviaFlashMobile(mg);
  } else if (mg.id === 'TOAST_BALANCE') {
    runToastBalanceMobile(mg);
  }
}

function submitMinigameResult(nonce, payload) {
  submittedMgNonces.add(nonce);
  return activeClient.setPath(`minigame/results/${myPlayerId}`, payload);
}

function runBlindTimerMobile(mg) {
  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center;">
      <div style="font-weight:700; color:var(--gold-300); margin-bottom:8px;">⏱️ Objetivo: 7.000 segundos</div>
      <div id="mg-timer-display" class="mg-timer-readout">0.00 s</div>
      <p id="mg-timer-hint" style="margin:10px 0 14px 0; font-size:0.9rem; color:var(--text-muted);">
        Visible hasta los 2.00s. ¡Luego cuenta en tu cabeza!
      </p>
      <button id="mg-stop-timer-btn" class="btn btn-gold m-big-action-btn" style="min-height:130px;" type="button">
        <span>✋ ¡PARAR EN 7.00s!</span>
      </button>
    </div>
  `;

  const display = document.getElementById('mg-timer-display');
  const hint = document.getElementById('mg-timer-hint');
  const btn = document.getElementById('mg-stop-timer-btn');
  const startPerf = performance.now();
  let stopped = false;
  let rafId = null;

  const tick = () => {
    if (stopped) return;
    const elapsed = performance.now() - startPerf;
    if (elapsed < 2000) {
      display.textContent = `${(elapsed / 1000).toFixed(2)} s`;
    } else {
      if (!display.classList.contains('is-blind')) {
        display.classList.add('is-blind');
        display.textContent = '✨ ??.?? s ✨';
        hint.textContent = '¡Cronómetro oculto! Pulsa cuando creas que van 7.000s.';
      }
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  btn.addEventListener('pointerdown', async (ev) => {
    if (stopped) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    stopped = true;
    cancelAnimationFrame(rafId);
    vibrate(60);

    const elapsedMs = Math.round(performance.now() - startPerf);
    const diffMs = Math.abs(elapsedMs - 7000);
    display.classList.remove('is-blind');
    display.textContent = `${(elapsedMs / 1000).toFixed(3)} s`;
    hint.textContent = `Diferencia respecto a 7.000s: ${(diffMs / 1000).toFixed(3)}s`;
    btn.disabled = true;
    btn.textContent = '✅ Tiempo enviado';

    await submitMinigameResult(mg.nonce, {
      elapsedMs,
      diffMs,
      submittedAt: Date.now()
    });
  });

  localMgCleanup = () => {
    stopped = true;
    cancelAnimationFrame(rafId);
  };
}

function runCavaTapMobile(mg) {
  const durationMs = MINIGAME_META.CAVA_TAP.durationMs || 8000;
  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-weight:700; color:var(--gold-300);">🍾 Descorchar el Cava</span>
        <span id="mg-cava-time" class="mono" style="font-weight:800;">8.0 s</span>
      </div>
      <div class="mg-progress-track" style="margin-bottom:14px;">
        <div id="mg-cava-bar" class="mg-progress-fill"></div>
      </div>
      <button id="mg-cava-btn" class="mg-cava-btn" type="button">
        <span style="font-size:3.2rem; line-height:1;">🍾</span>
        <span>¡AGITAR!</span>
        <span id="mg-cava-count" class="mono" style="font-size:1.8rem;">0 toques</span>
      </button>
    </div>
  `;

  const timeEl = document.getElementById('mg-cava-time');
  const barEl = document.getElementById('mg-cava-bar');
  const btn = document.getElementById('mg-cava-btn');
  const countEl = document.getElementById('mg-cava-count');

  const startPerf = performance.now();
  let taps = 0;
  let finished = false;
  let rafId = null;

  const finish = async () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    timeEl.textContent = '0.0 s';
    barEl.style.width = '0%';
    btn.disabled = true;
    btn.style.opacity = '0.75';
    vibrate([80, 40, 80]);
    await submitMinigameResult(mg.nonce, {
      taps,
      submittedAt: Date.now()
    });
  };

  const loop = () => {
    if (finished) return;
    const elapsed = performance.now() - startPerf;
    const remaining = Math.max(0, durationMs - elapsed);
    timeEl.textContent = `${(remaining / 1000).toFixed(1)} s`;
    barEl.style.width = `${(remaining / durationMs) * 100}%`;
    if (remaining <= 0) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  btn.addEventListener('pointerdown', (ev) => {
    if (finished) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    taps += 1;
    countEl.textContent = `${taps} ${taps === 1 ? 'toque' : 'toques'}`;
    soundEngine.playDiceTick();
  });

  localMgCleanup = () => {
    finished = true;
    cancelAnimationFrame(rafId);
  };
}

function runBellReflexMobile(mg) {
  els.stage.innerHTML = `
    <div class="m-card" style="padding:12px;">
      <button id="mg-bell-pad" class="mg-bell-pad" type="button">
        <span style="font-size:2.8rem;">🍅</span>
        <span>Cuartos…</span>
        <span style="font-size:0.95rem; font-family:var(--font-sans); font-weight:600;">¡NO pulses hasta que sea DORADO!</span>
      </button>
    </div>
  `;

  const pad = document.getElementById('mg-bell-pad');
  const delayMs = Number(mg.bellDelayMs || 3000);
  let litAtPerf = null;
  let done = false;

  const timerId = setTimeout(() => {
    if (done) return;
    litAtPerf = performance.now();
    pad.classList.add('is-gold');
    pad.innerHTML = `
      <span style="font-size:3.2rem;">🔔</span>
      <span>¡CAMPANADA!</span>
      <span style="font-size:1.05rem; font-family:var(--font-sans);">¡PULSA AHORA!</span>
    `;
    soundEngine.playBellFlash();
    vibrate(90);
  }, delayMs);

  pad.addEventListener('pointerdown', async (ev) => {
    if (done) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    done = true;
    clearTimeout(timerId);

    if (litAtPerf === null) {
      // Se adelantó durante los cuartos -> descalificado
      vibrate([180, 60, 180]);
      soundEngine.playBuzzer();
      pad.classList.add('is-dq');
      pad.innerHTML = `
        <span style="font-size:2.8rem;">❌</span>
        <span>¡Te adelantaste!</span>
        <span style="font-size:0.95rem; font-family:var(--font-sans);">Descalificado en los Cuartos.</span>
      `;
      await submitMinigameResult(mg.nonce, {
        disqualified: true,
        reactionMs: 99999,
        submittedAt: Date.now()
      });
    } else {
      const reactionMs = Math.max(1, Math.round(performance.now() - litAtPerf));
      vibrate(50);
      pad.innerHTML = `
        <span style="font-size:2.8rem;">⚡</span>
        <span>${reactionMs} ms</span>
        <span style="font-size:0.95rem; font-family:var(--font-sans);">¡Reflejo enviado!</span>
      `;
      await submitMinigameResult(mg.nonce, {
        disqualified: false,
        reactionMs,
        submittedAt: Date.now()
      });
    }
  });

  localMgCleanup = () => {
    done = true;
    clearTimeout(timerId);
  };
}

function runGroupVoteMobile(state, mg) {
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const candidates = turnOrder
    .map((pid) => playersMap[pid])
    .filter((p) => p && (turnOrder.length < 2 || p.id !== myPlayerId));

  els.stage.innerHTML = `
    <div class="m-card" style="border-color: var(--border-gold);">
      <div style="font-size:0.82rem; font-weight:800; color:var(--gold-300); text-transform:uppercase; letter-spacing:0.08em; margin-bottom:6px;">
        🗳️ Votación Secreta del Grupo
      </div>
      <h2 style="margin:0 0 14px 0; font-family:var(--font-display); font-size:1.35rem; color:var(--gold-100);">
        “${escapeHtml(mg.prompt)}”
      </h2>
      <div class="m-choice-list">
        ${candidates.map((c) => `
          <button class="m-choice-btn" type="button" data-vote-id="${escapeHtml(c.id)}">
            <span style="font-size:1.15rem;">${escapeHtml(c.emoji)} ${escapeHtml(c.name)}</span>
            <span style="color:var(--gold-300);">Votar →</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;

  els.stage.querySelectorAll('[data-vote-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      vibrate(55);
      const targetId = btn.dataset.voteId;
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center;">
          <div style="font-size:2.6rem;">🤫✅</div>
          <h2 style="margin:6px 0; font-family:var(--font-display);">Voto secreto enviado</h2>
          <p style="margin:0; color:var(--text-muted);">Esperando al resto del grupo…</p>
        </div>
      `;
      await submitMinigameResult(mg.nonce, {
        targetId,
        submittedAt: Date.now()
      });
    });
  });
}

function runGrapesHuntMobile(mg) {
  const TARGET_GRAPES = 12;
  const GRAPE_SIZE = 68;
  const EDGE_PAD = 8;

  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center;">
      <div class="mg-grapes-hud">
        <span id="mg-grapes-count" style="color:var(--gold-300);">Uvas: 0 / ${TARGET_GRAPES}</span>
        <span id="mg-grapes-time" class="mono" style="color:var(--gold-100);">0.00 s</span>
      </div>
      <div id="mg-grapes-arena" class="mg-grapes-arena">
        <button id="mg-grape-btn" class="mg-grape-target" type="button" aria-label="Cazar uva">🍇</button>
      </div>
      <p id="mg-grapes-hint" style="margin:10px 0 0 0; font-size:0.86rem; color:var(--text-muted);">
        ¡Pulsa cada uva lo más rápido posible hasta completar las 12!
      </p>
    </div>
  `;

  const countEl = document.getElementById('mg-grapes-count');
  const timeEl = document.getElementById('mg-grapes-time');
  const arenaEl = document.getElementById('mg-grapes-arena');
  const grapeBtn = document.getElementById('mg-grape-btn');
  const hintEl = document.getElementById('mg-grapes-hint');

  const startPerf = performance.now();
  let caught = 0;
  let finished = false;
  let rafId = null;
  let lastX = -1;
  let lastY = -1;

  const placeGrape = () => {
    const arenaW = arenaEl.clientWidth || 300;
    const arenaH = arenaEl.clientHeight || 300;
    const maxX = Math.max(EDGE_PAD, arenaW - GRAPE_SIZE - EDGE_PAD);
    const maxY = Math.max(EDGE_PAD, arenaH - GRAPE_SIZE - EDGE_PAD);

    let nextX = EDGE_PAD;
    let nextY = EDGE_PAD;
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = EDGE_PAD + Math.random() * Math.max(0, maxX - EDGE_PAD);
      const y = EDGE_PAD + Math.random() * Math.max(0, maxY - EDGE_PAD);
      nextX = x;
      nextY = y;
      if (lastX < 0 || Math.hypot(x - lastX, y - lastY) >= 72) {
        break;
      }
    }
    lastX = nextX;
    lastY = nextY;
    grapeBtn.style.left = `${Math.round(nextX)}px`;
    grapeBtn.style.top = `${Math.round(nextY)}px`;
  };

  placeGrape();

  const tick = () => {
    if (finished) return;
    const elapsed = performance.now() - startPerf;
    timeEl.textContent = `${(elapsed / 1000).toFixed(2)} s`;
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  grapeBtn.addEventListener('pointerdown', async (ev) => {
    if (finished) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;

    caught += 1;
    countEl.textContent = `Uvas: ${caught} / ${TARGET_GRAPES}`;

    if (caught < TARGET_GRAPES) {
      vibrate(25);
      soundEngine.playStep(caught - 1);
      placeGrape();
      return;
    }

    finished = true;
    cancelAnimationFrame(rafId);
    const elapsedMs = Math.max(1, Math.round(performance.now() - startPerf));
    timeEl.textContent = `${(elapsedMs / 1000).toFixed(2)} s`;
    vibrate([60, 30, 90]);
    soundEngine.playChestOpen();

    grapeBtn.disabled = true;
    grapeBtn.style.display = 'none';
    arenaEl.innerHTML = `
      <div style="height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; padding:16px;">
        <div style="font-size:3rem;">🍇✨</div>
        <div class="mono" style="font-size:1.75rem; font-weight:800; color:var(--gold-300);">${(elapsedMs / 1000).toFixed(2)} s</div>
        <div style="font-weight:700; color:#6ee7b7;">¡12 uvas cazadas! Resultado enviado</div>
      </div>
    `;
    hintEl.textContent = 'Esperando a que terminen los demás jugadores…';

    await submitMinigameResult(mg.nonce, {
      elapsedMs,
      completed: true,
      submittedAt: Date.now()
    });
  });

  localMgCleanup = () => {
    finished = true;
    cancelAnimationFrame(rafId);
  };
}

function runTriviaFlashMobile(mg) {
  const letters = ['A', 'B', 'C', 'D'];
  const q = mg.question || {
    prompt: '¿Listo para 2027?',
    options: ['Sí', 'Claro', 'Por supuesto', '¡Vamos!'],
    correctIndex: 0
  };
  const options = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
  const correctIndex = Number(q.correctIndex ?? 0);

  els.stage.innerHTML = `
    <div class="m-card" style="border-color: var(--border-gold);">
      <div style="font-size:0.8rem; font-weight:800; color:var(--gold-300); text-transform:uppercase; letter-spacing:0.08em; margin-bottom:8px;">
        ⚡ Trivia Relámpago
      </div>
      <h2 class="mg-trivia-prompt">${escapeHtml(q.prompt || '')}</h2>
      <div class="mg-trivia-options">
        ${options.map((opt, idx) => `
          <button class="mg-trivia-opt" type="button" data-trivia-idx="${idx}">
            <span class="mg-trivia-letter">${letters[idx] || idx + 1}</span>
            <span style="flex:1;">${escapeHtml(opt)}</span>
          </button>
        `).join('')}
      </div>
      <div id="mg-trivia-feedback" class="mg-trivia-feedback hidden"></div>
    </div>
  `;

  const startPerf = performance.now();
  let answered = false;
  const optionBtns = Array.from(els.stage.querySelectorAll('[data-trivia-idx]'));
  const feedbackEl = document.getElementById('mg-trivia-feedback');

  optionBtns.forEach((btn) => {
    btn.addEventListener('pointerdown', async (ev) => {
      if (answered) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      answered = true;

      const idx = Number(btn.dataset.triviaIdx);
      const reactionMs = Math.max(1, Math.round(performance.now() - startPerf));
      const correct = idx === correctIndex;

      optionBtns.forEach((b) => {
        b.disabled = true;
        const bIdx = Number(b.dataset.triviaIdx);
        if (bIdx === idx) {
          b.classList.add(correct ? 'is-correct' : 'is-wrong');
        } else if (!correct && bIdx === correctIndex) {
          b.classList.add('is-correct');
        }
      });

      feedbackEl.classList.remove('hidden');
      feedbackEl.classList.add(correct ? 'is-correct' : 'is-wrong');
      if (correct) {
        vibrate(55);
        soundEngine.playChestOpen();
        feedbackEl.textContent = `✅ ¡Correcto en ${(reactionMs / 1000).toFixed(2)} s!`;
      } else {
        vibrate([140, 50, 140]);
        soundEngine.playBuzzer();
        const rightLetter = letters[correctIndex] || '';
        feedbackEl.textContent = `❌ ¡Fallaste! La correcta era la ${rightLetter}.`;
      }

      await submitMinigameResult(mg.nonce, {
        answerIndex: idx,
        correct,
        reactionMs,
        submittedAt: Date.now()
      });
    });
  });

  localMgCleanup = () => {
    answered = true;
  };
}

function runToastBalanceMobile(mg) {
  const SWEEP_MS = 1150;

  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center; border-color: var(--border-gold);">
      <div style="font-weight:800; color:var(--gold-300); margin-bottom:4px;">🥂 Brindis Perfecto</div>
      <div style="font-size:0.86rem; color:var(--text-muted); margin-bottom:10px;">
        ¡Para las copas exactamente en el <strong>50.0%</strong> dorado!
      </div>

      <div id="mg-toast-readout" class="mg-toast-readout">0.0%</div>

      <div class="mg-toast-track-wrap">
        <div class="mg-toast-rail">
          <div class="mg-toast-track">
            <div class="mg-toast-zone"></div>
            <div class="mg-toast-center-line"></div>
          </div>
          <div id="mg-toast-cursor" class="mg-toast-cursor" aria-hidden="true">🥂</div>
        </div>
        <div class="mg-toast-labels">
          <span>0%</span>
          <span style="color:var(--gold-300); font-weight:800;">50%</span>
          <span>100%</span>
        </div>
      </div>

      <p id="mg-toast-hint" style="margin:0 0 12px 0; font-size:0.88rem; color:var(--text-muted);">
        Pulsa cuando el brillo cruce la línea central.
      </p>

      <button id="mg-toast-btn" class="btn btn-gold mg-toast-btn" type="button">
        🥂 ¡BRINDAR!
      </button>
    </div>
  `;

  const readoutEl = document.getElementById('mg-toast-readout');
  const cursorEl = document.getElementById('mg-toast-cursor');
  const hintEl = document.getElementById('mg-toast-hint');
  const btn = document.getElementById('mg-toast-btn');

  const startPerf = performance.now();
  let stopped = false;
  let rafId = null;
  let currentPct = 0;

  const computePct = (nowPerf) => {
    const elapsed = Math.max(0, nowPerf - startPerf);
    const cycle = (elapsed / SWEEP_MS) % 2;
    return cycle <= 1 ? cycle * 100 : (2 - cycle) * 100;
  };

  const loop = () => {
    if (stopped) return;
    currentPct = computePct(performance.now());
    cursorEl.style.left = `${currentPct.toFixed(2)}%`;
    readoutEl.textContent = `${currentPct.toFixed(1)}%`;
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  btn.addEventListener('pointerdown', async (ev) => {
    if (stopped) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    stopped = true;
    cancelAnimationFrame(rafId);

    const exactPct = computePct(performance.now());
    const positionPct = Number(exactPct.toFixed(1));
    const errorPct = Number(Math.abs(positionPct - 50).toFixed(2));

    cursorEl.style.left = `${positionPct}%`;
    readoutEl.textContent = `${positionPct.toFixed(1)}%`;
    hintEl.textContent = errorPct <= 2
      ? `✨ ¡Brindis de oro! Desviación: ±${errorPct.toFixed(2)}%`
      : `Desviación respecto al 50.0%: ±${errorPct.toFixed(2)}%`;

    btn.disabled = true;
    btn.textContent = '✅ Brindis enviado';

    if (errorPct <= 5) {
      vibrate([60, 30, 90]);
      soundEngine.playBellFlash();
    } else {
      vibrate(50);
      soundEngine.playDiceLand();
    }

    await submitMinigameResult(mg.nonce, {
      positionPct,
      errorPct,
      submittedAt: Date.now()
    });
  });

  localMgCleanup = () => {
    stopped = true;
    cancelAnimationFrame(rafId);
  };
}

/* ============================================================================
 * ARRANQUE E INTENTO DE RECONEXIÓN AUTOMÁTICA
 * ============================================================================ */

async function bootstrap() {
  renderEmojiPicker();

  if (!isFirebaseConfigured() && !isDemoMode()) {
    els.firebaseWarning.classList.remove('hidden');
  }

  const profile = getSavedProfile();
  if (profile.name) {
    els.nameInput.value = profile.name;
  }
  if (profile.emoji && AVATAR_EMOJIS.includes(profile.emoji)) {
    selectedEmoji = profile.emoji;
    renderEmojiPicker();
  }

  const params = new URLSearchParams(window.location.search);
  const urlRoom = (params.get('room') || '').trim().toUpperCase();
  const hasValidUrlRoom = /^[A-Z]{4}$/.test(urlRoom);

  if (hasValidUrlRoom) {
    setDetectedRoomMode(urlRoom);
  }

  // Reconexión automática por localStorage
  if (isFirebaseConfigured() || isDemoMode()) {
    const sessions = getSessionsMap();
    const candidateRoom = hasValidUrlRoom
      ? urlRoom
      : (localStorage.getItem(LAST_ROOM_KEY) || '').trim().toUpperCase();

    if (/^[A-Z]{4}$/.test(candidateRoom) && sessions[candidateRoom]?.playerId) {
      const s = sessions[candidateRoom];
      const reconnected = await connectToRoom(
        candidateRoom,
        s.playerId,
        s.name || profile.name || 'Invitado',
        s.emoji || selectedEmoji,
        true
      );
      if (reconnected) return;
    }
  }
}

bootstrap();
