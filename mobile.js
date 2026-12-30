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
  CHARACTERS,
  getCharacterById,
  MINIGAME_META,
  MINIGAME_WINS_FOR_GIFT,
  MAX_STEALS_BEFORE_LOCK
} from './game-data.js';
import {
  PIXEL_SPRITES,
  getPixelDieFace,
  getCharacterSprite,
  renderAvatarHtml
} from './island-art.js';
import {
  createRoomClient,
  isFirebaseConfigured,
  isDemoMode
} from './firebase-config.js';
import { soundEngine } from './audio.js';

const BOARD_LEN = BOARD_TILES.length;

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

function saveSession(roomCode, playerId, name, emoji, characterId) {
  try {
    const map = getSessionsMap();
    map[roomCode] = { playerId, name, emoji, characterId, savedAt: Date.now() };
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(map));
    localStorage.setItem(LAST_ROOM_KEY, roomCode);
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, emoji, characterId }));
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
  finalRoundBanner: document.getElementById('m-final-round-banner'),

  joinView: document.getElementById('m-join-view'),
  autoRoomBadge: document.getElementById('m-auto-room-badge'),
  detectedRoom: document.getElementById('m-detected-room'),
  changeRoomBtn: document.getElementById('m-change-room-btn'),
  roomField: document.getElementById('m-room-field'),
  roomInput: document.getElementById('m-room-input'),
  nameInput: document.getElementById('m-name-input'),
  characterGrid: document.getElementById('m-character-grid'),
  selectedCharBadge: document.getElementById('m-selected-char-badge'),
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

let selectedCharacterId = CHARACTERS[0].id;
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
 * AUDIO Y SELECTOR DE PERSONAJE PIXEL ART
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

function renderCharacterPicker() {
  if (!els.characterGrid) return;
  const chosen = getCharacterById(selectedCharacterId) || CHARACTERS[0];
  selectedCharacterId = chosen.id;

  if (els.selectedCharBadge) {
    els.selectedCharBadge.textContent = chosen.name;
  }

  if (els.characterGrid.children.length !== CHARACTERS.length) {
    els.characterGrid.innerHTML = CHARACTERS.map((char) => {
      const isSel = char.id === selectedCharacterId;
      const sprite = getCharacterSprite(char.id) || escapeHtml(char.emoji);
      return `
        <button
          type="button"
          class="character-choice ${isSel ? 'is-selected' : ''}"
          style="--char-accent: ${char.accent};"
          data-char-id="${escapeHtml(char.id)}"
          role="radio"
          aria-checked="${isSel ? 'true' : 'false'}"
          aria-label="${escapeHtml(char.name)}"
        >
          <span class="character-choice-sprite">${sprite}</span>
          <span class="character-choice-name">${escapeHtml(char.shortName)}</span>
        </button>
      `;
    }).join('');
  } else {
    els.characterGrid.querySelectorAll('.character-choice').forEach((btn) => {
      const isSel = btn.dataset.charId === selectedCharacterId;
      btn.classList.toggle('is-selected', isSel);
      btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
    });
  }
}

if (els.characterGrid) {
  els.characterGrid.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.character-choice');
    if (!btn || !els.characterGrid.contains(btn)) return;
    const nextCharId = btn.dataset.charId;
    if (!nextCharId || !getCharacterById(nextCharId)) return;
    selectedCharacterId = nextCharId;
    renderCharacterPicker();
    vibrate(15);
    try {
      if (typeof soundEngine.playTick === 'function') {
        soundEngine.playTick();
      }
    } catch {
      // Ignorar errores de audio para no bloquear la selección
    }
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

async function connectToRoom(roomCode, playerId, name, characterId, isReconnect = false) {
  if (unsubscribeRoom) {
    unsubscribeRoom();
    unsubscribeRoom = null;
  }
  cleanupMinigameLoop();

  const charObj = getCharacterById(characterId) || CHARACTERS[0];
  const resolvedCharId = charObj.id;
  const resolvedEmoji = charObj.emoji;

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
      emoji: resolvedEmoji,
      characterId: resolvedCharId,
      pos: 0,
      minigameWins: 0,
      joinedAt: Date.now(),
      connected: true
    });
  } else if (!isReconnect) {
    await client.updatePath(`players/${playerId}`, {
      name,
      emoji: resolvedEmoji,
      characterId: resolvedCharId,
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
  const savedName = isReconnect ? (existingPlayer?.name || name) : name;
  const savedEmoji = isReconnect ? (existingPlayer?.emoji || resolvedEmoji) : resolvedEmoji;
  const savedCharId = isReconnect ? (existingPlayer?.characterId || resolvedCharId) : resolvedCharId;
  selectedCharacterId = savedCharId;
  renderCharacterPicker();
  saveSession(roomCode, playerId, savedName, savedEmoji, savedCharId);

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
    const ok = await connectToRoom(roomCode, playerId, name, selectedCharacterId, false);
    if (!ok) {
      els.joinBtn.disabled = false;
      els.joinBtn.textContent = '🏝️ Entrar a la Isla';
    }
  } catch (err) {
    showJoinError(`Error de conexión: ${err.message || err}`);
  } finally {
    els.joinBtn.disabled = false;
    els.joinBtn.textContent = '🏝️ Entrar a la Isla';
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
  const pos = ((Number(me.pos || 0) % BOARD_LEN) + BOARD_LEN) % BOARD_LEN;
  const tile = BOARD_TILES[pos] || BOARD_TILES[0];
  const finalRound = Boolean(state.meta?.finalRoundActive);
  const left = Number(state.meta?.finalRoundTurnsLeft || 0);

  if (els.finalRoundBanner) {
    els.finalRoundBanner.classList.toggle('hidden', !finalRound);
    if (finalRound) {
      els.finalRoundBanner.textContent = `🔥 ÚLTIMA RONDA DE ROBOS · Quedan ${left} ${left === 1 ? 'turno' : 'turnos'}`;
    }
  }

  let distText = '';
  if (!finalRound && state.giftTileIndex !== null && state.giftTileIndex !== undefined) {
    const dist = (Number(state.giftTileIndex) - pos + BOARD_LEN) % BOARD_LEN;
    distText = dist === 0 ? ' · 🎁 ¡En el Cofre!' : ` · 🎁 Cofre a ${dist}`;
  }

  const myChar = getCharacterById(me.characterId);
  els.myAvatar.style.setProperty('--char-accent', myChar?.accent || 'var(--gold-300)');
  els.myAvatar.innerHTML = renderAvatarHtml(me);
  els.myName.textContent = me.name;
  els.myPos.textContent = `#${pos} ${tile.label}${distText}`;

  const wins = Math.max(0, Number(me.minigameWins || 0));
  const isHot = wins >= MINIGAME_WINS_FOR_GIFT - 1;
  if (els.myStars) {
    els.myStars.classList.toggle('hidden', finalRound);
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
    els.myGifts.innerHTML = `<span class="m-gift-tag" style="opacity:0.75;">${PIXEL_SPRITES.chest} Sin regalos aún</span>`;
  } else {
    els.myGifts.innerHTML = gifts.map((g) => `
      <span class="m-gift-tag ${g.locked ? 'is-locked' : ''}">
        <span>${escapeHtml(g.icon || '🎁')}</span>
        <span>${escapeHtml(g.label)}</span>
        ${g.locked ? PIXEL_SPRITES.lock : g.stealCount ? `<span style="opacity:0.8;">(${g.stealCount}/2)</span>` : ''}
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

  if (status === 'PODIUM' && lastStatus !== status) {
    vibrate([100, 50, 100, 50, 220]);
  }
  lastStatus = status;

  if (status === 'MINIGAME' && state.minigame) {
    renderMobileMinigame(state);
    return;
  }

  cleanupMinigameLoop();
  if (status !== 'SWAP_SELECTION') {
    selectedSwapTargetGiftId = null;
  }

  const lobbyCount = status === 'LOBBY' ? Object.keys(playersMap).length : '';
  const stageKey = `${status}|${lobbyCount}|${activePlayerId}|${pending?.type || ''}|${pending?.playerId || ''}|${pending?.startedAt || ''}|${selectedSwapTargetGiftId || ''}|${state.winnerId || ''}`;
  if (renderedStageKey === stageKey) return;
  renderedStageKey = stageKey;

  if (status === 'LOBBY') {
    const count = Object.keys(playersMap).length;
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center;">
        <div style="font-size: 3rem; margin-bottom: 6px;">🏝️</div>
        <h2 style="margin:0 0 8px 0; font-family: var(--font-pixel); font-size:0.95rem; color: var(--gold-300);">¡En el Puerto!</h2>
        <p style="margin:0; color: var(--text-muted); line-height: 1.4;">
          Mira tu avatar en la TV. Hay <strong>${count}</strong> ${count === 1 ? 'jugador listo' : 'jugadores listos'} para zarpar por la Isla Pixel Party.
        </p>
      </div>
    `;
    return;
  }

  if (status === 'GAME_INTRO') {
    els.stage.innerHTML = `
      <div class="m-card m-intro-card">
        <h2 class="m-intro-title">📜 Cómo se juega</h2>
        <ul class="m-intro-rules">
          <li><span class="m-intro-ico" aria-hidden="true">🎲</span><span><strong>Tira el dado</strong> en tu turno para recorrer la isla.</span></li>
          <li><span class="m-intro-ico" aria-hidden="true">🎁</span><span><strong>Cofre Móvil</strong> abre regalos al caer en su casilla.</span></li>
          <li><span class="m-intro-ico" aria-hidden="true">⭐</span><span><strong>3 minijuegos = regalo</strong> extra para tu botín.</span></li>
          <li><span class="m-intro-ico" aria-hidden="true">🔒</span><span><strong>2 robos bloquean</strong> un regalo para siempre.</span></li>
        </ul>
        <p class="m-intro-foot">Mira la TV · ¡Empezamos enseguida!</p>
      </div>
    `;
    return;
  }

  if (status === 'BOARD_TURN') {
    if (isMyTurn) {
      const finalRound = Boolean(state.meta?.finalRoundActive);
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
          <div style="color: var(--gold-300); font-weight: 700; text-transform: uppercase; font-size: 0.9rem; margin-bottom: 10px;">
            ${finalRound ? '🔥 ¡Tu turno en Última Ronda!' : '¡Es tu turno!'}
          </div>
          <button id="m-roll-btn" class="btn btn-gold m-big-action-btn" type="button">
            <span class="m-big-action-icon">${getPixelDieFace(6)}</span>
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
          <div style="display:flex; justify-content:center; margin-bottom: 8px;">${activePlayer ? renderAvatarHtml(activePlayer, 'char-avatar--xl') : '<span style="font-size:2.8rem;">🎲</span>'}</div>
          <h2 style="margin:0 0 8px 0; font-family: var(--font-pixel); font-size:0.86rem; color: var(--gold-100);">
            Turno de ${activePlayer ? escapeHtml(activePlayer.name) : 'otro jugador'}
          </h2>
          <p style="margin:0; color: var(--text-muted);">Sigue la isla en la TV y prepárate por si toca Arena Arcade.</p>
        </div>
      `;
    }
    return;
  }

  if (status === 'ROLLING' || status === 'MOVING' || status === 'EVENT_CARD') {
    const label = status === 'ROLLING'
      ? '🎲 Tirando el dado…'
      : status === 'MOVING'
        ? '🏃 Avanzando por la isla…'
        : '🗿 ¡Tótem Tiki en la TV!';
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center;">
        <h2 style="margin:0 0 8px 0; font-family: var(--font-pixel); font-size:0.9rem; color: var(--gold-300);">${label}</h2>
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
        <div class="m-card" style="border-color: var(--gold-300);">
          <h2 style="margin:0 0 6px 0; font-family: var(--font-pixel); font-size:0.88rem; color: var(--gold-300);">🎁 ¡Elige una caja!</h2>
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
          <div style="display:flex; justify-content:center; margin-bottom:6px;">${actor ? renderAvatarHtml(actor, 'char-avatar--lg') : '<span style="font-size:2.6rem;">🎁</span>'}</div>
          <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.88rem;">${actor ? escapeHtml(actor.name) : 'Jugador'} está eligiendo cofre</h2>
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
          <h2 style="margin:0 0 6px 0; font-family: var(--font-pixel); font-size:0.88rem; color: #fda4af;">🦊 ¡Elige qué regalo robar!</h2>
          <p style="margin:0 0 12px 0; font-size:0.92rem; color: var(--text-muted);">${escapeHtml(pending.reason || '')}</p>
          <div class="m-choice-list">
            ${stealable.map((g) => {
              const owner = playersMap[g.ownerId];
              const nextLock = Number(g.stealCount || 0) + 1 >= MAX_STEALS_BEFORE_LOCK;
              return `
                <button class="m-choice-btn" type="button" data-steal-id="${g.id}">
                  <div>
                    <div>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)}</div>
                    <div class="m-choice-sub">De ${owner ? `${renderAvatarHtml(owner, 'char-avatar--xs')} ${escapeHtml(owner.name)}` : '?'}</div>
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
          <div style="display:flex; justify-content:center; margin-bottom:6px;">${actor ? renderAvatarHtml(actor, 'char-avatar--lg') : '<span style="font-size:2.6rem;">🦊</span>'}</div>
          <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.88rem; color:#fda4af;">¡Alerta de robo!</h2>
          <p style="margin:0; color:var(--text-muted);">${actor ? escapeHtml(actor.name) : 'Un jugador'} está eligiendo qué regalo desbloqueado robar…</p>
        </div>
      `;
    }
    return;
  }

  if (status === 'SWAP_SELECTION' && pending) {
    if (pending.playerId === myPlayerId) {
      vibrate([100, 50, 100]);
      const mySwappable = Object.values(state.gifts || {})
        .filter((g) => g.ownerId === myPlayerId && !g.locked)
        .sort((a, b) => Number(a.id) - Number(b.id));
      const otherSwappable = Object.values(state.gifts || {})
        .filter((g) => g.ownerId && g.ownerId !== myPlayerId && !g.locked)
        .sort((a, b) => Number(a.id) - Number(b.id));

      const chosenMyGiftId = mySwappable.length === 1
        ? Number(mySwappable[0].id)
        : (mySwappable.some((g) => Number(g.id) === Number(selectedSwapTargetGiftId))
            ? Number(selectedSwapTargetGiftId)
            : null);

      if (!chosenMyGiftId) {
        els.stage.innerHTML = `
          <div class="m-card" style="border-color: #2dd4bf;">
            <h2 style="margin:0 0 6px 0; font-family: var(--font-pixel); font-size:0.86rem; color: #5eead4;">🔄 Cambio de Regalos</h2>
            <p style="margin:0 0 12px 0; font-size:0.92rem; color: var(--text-muted);">
              Paso 1/2 · Elige cuál de <strong>TUS regalos</strong> vas a entregar:
            </p>
            <div class="m-choice-list">
              ${mySwappable.map((g) => `
                <button class="m-choice-btn" type="button" data-swap-my-id="${g.id}">
                  <span>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)}</span>
                  <span style="color: #5eead4;">Elegir →</span>
                </button>
              `).join('')}
            </div>
          </div>
        `;
        els.stage.querySelectorAll('[data-swap-my-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedSwapTargetGiftId = Number(btn.dataset.swapMyId);
            try { soundEngine.playTick(); } catch {}
            renderPlayerState(latestState || state);
          });
        });
      } else {
        const myGiftObj = mySwappable.find((g) => Number(g.id) === chosenMyGiftId);
        els.stage.innerHTML = `
          <div class="m-card" style="border-color: #2dd4bf;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
              <h2 style="margin:0; font-family: var(--font-pixel); font-size:0.84rem; color: #5eead4;">🔄 Cambio de Regalos</h2>
              ${mySwappable.length > 1 ? `<button id="m-swap-back-btn" class="m-link-btn" type="button">← Otra caja</button>` : ''}
            </div>
            <p style="margin:0 0 12px 0; font-size:0.92rem; color: var(--text-muted);">
              Entregas <strong>${escapeHtml(myGiftObj?.icon || '🎁')} ${escapeHtml(myGiftObj?.label || 'tu regalo')}</strong>. Elige con qué jugador intercambiarlo:
            </p>
            <div class="m-choice-list">
              ${otherSwappable.map((g) => {
                const owner = playersMap[g.ownerId];
                return `
                  <button class="m-choice-btn" type="button" data-swap-target-id="${g.id}">
                    <div>
                      <div>${escapeHtml(g.icon || '🎁')} ${escapeHtml(g.label)}</div>
                      <div class="m-choice-sub">De ${owner ? `${renderAvatarHtml(owner, 'char-avatar--xs')} ${escapeHtml(owner.name)}` : '?'}</div>
                    </div>
                    <span style="font-size:0.84rem; color:#5eead4;">Cambiar 🔄</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        `;
        const backBtn = document.getElementById('m-swap-back-btn');
        if (backBtn) {
          backBtn.addEventListener('click', () => {
            selectedSwapTargetGiftId = null;
            renderPlayerState(latestState || state);
          });
        }
        els.stage.querySelectorAll('[data-swap-target-id]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            vibrate([80, 40, 80]);
            soundEngine.playGiftTeleport();
            const targetGiftId = Number(btn.dataset.swapTargetId);
            selectedSwapTargetGiftId = null;
            await activeClient.setPath('inputs/swapChoice', {
              playerId: myPlayerId,
              myGiftId: chosenMyGiftId,
              targetGiftId,
              nonce: createNonce(),
              at: Date.now()
            });
          });
        });
      }
    } else {
      const actor = playersMap[pending.playerId];
      els.stage.innerHTML = `
        <div class="m-card" style="text-align:center; border-color: rgba(45, 212, 191, 0.55);">
          <div style="display:flex; justify-content:center; margin-bottom:6px;">${actor ? renderAvatarHtml(actor, 'char-avatar--lg') : '<span style="font-size:2.6rem;">🔄</span>'}</div>
          <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.88rem; color:#5eead4;">¡Cambio de Regalos!</h2>
          <p style="margin:0; color:var(--text-muted);">${actor ? escapeHtml(actor.name) : 'Un jugador'} está eligiendo con quién intercambiar su regalo…</p>
        </div>
      `;
    }
    return;
  }

  if (status === 'PODIUM') {
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
        <div style="font-size:3rem;">🎆🏝️🏆</div>
        <h2 style="margin:8px 0; font-family:var(--font-pixel); font-size:0.95rem; color:var(--gold-300);">¡Feliz 2027!</h2>
        <p style="margin:0; color:var(--text-muted);">
          ¡Se acabaron los regalos y la Última Ronda! Mira arriba tu botín y el podio completo en la TV.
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
      <div class="m-card" style="text-align:center; border-color: #22c55e;">
        <div style="font-size:3rem;">${escapeHtml(meta.icon)}</div>
        <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.9rem; color:var(--gold-300);">${escapeHtml(meta.title)}</h2>
        <p style="margin:0 0 12px 0; color:var(--text-muted);">${escapeHtml(meta.shortRule)}</p>
        ${mg.prompt ? `<div style="padding:10px 12px; background:#0b1630; border:2px solid var(--ink); font-weight:700; margin-bottom:10px;">“${escapeHtml(mg.prompt)}”</div>` : ''}
        <div style="color:#86efac; font-weight:700;">¡Prepárate! Empieza en nada…</div>
      </div>
    `;
    return;
  }

  if (mg.phase === 'RESULTS') {
    const winner = mg.winnerId ? state.players?.[mg.winnerId] : null;
    const iWon = mg.winnerId === myPlayerId;
    if (iWon) vibrate([120, 60, 180]);

    const rewardBadgeHtml = mg.rewardBanner
      ? `<div class="mg-reward-badge ${mg.earnedGift ? 'is-gift' : ''}">${escapeHtml(mg.rewardBanner)}</div>`
      : '';

    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center; border-color:${iWon ? 'var(--gold-300)' : 'var(--ink)'};">
        <div style="display:flex; justify-content:center; margin-bottom:6px;">${winner ? renderAvatarHtml(winner, 'char-avatar--lg') : `<span style="font-size:2.8rem;">${iWon ? '🏆' : '🎮'}</span>`}</div>
        <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.86rem; color:var(--gold-100);">
          ${iWon ? '🏆 ¡Has ganado!' : winner ? `Ganó ${escapeHtml(winner.name)}` : 'Ronda cerrada'}
        </h2>
        ${rewardBadgeHtml}
        <p style="margin:8px 0 0; color:var(--text-muted);">${escapeHtml(mg.summary || '')}</p>
      </div>
    `;
    return;
  }

  if (mg.phase === 'VOTING') {
    vibrate(60);
    renderMobileMinigameVoting(state, mg);
    return;
  }

  // PHASE: PLAYING
  vibrate(70);

  if (mg.results?.[myPlayerId] || submittedMgNonces.has(mg.nonce)) {
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center;">
        <div style="font-size:2.6rem;">✅</div>
        <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.88rem;">Resultado enviado</h2>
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
  } else if (mg.id === 'OLD_YEAR_BOMB') {
    runOldYearBombMobile(mg);
  } else if (mg.id === 'PRICE_IS_RIGHT') {
    runPriceIsRightMobile(mg);
  } else if (mg.id === 'STROOP_COLOR') {
    runStroopColorMobile(mg);
  } else if (mg.id === 'RESOLUTION_FACTORY') {
    runResolutionFactoryMobile(mg);
  } else if (mg.id === 'DINNER_IMPOSTOR') {
    runDinnerImpostorMobile(mg);
  } else if (mg.id === 'SIMON_PARTY') {
    runSimonPartyMobile(mg);
  } else if (mg.id === 'QUICK_MATH') {
    runQuickMathMobile(mg);
  } else if (mg.id === 'DANCE_FREEZE') {
    runDanceFreezeMobile(mg);
  }
}

function submitMinigameResult(nonce, payload) {
  submittedMgNonces.add(nonce);
  return activeClient.setPath(`minigame/results/${myPlayerId}`, payload);
}

function submitMinigameVote(payload) {
  return activeClient.setPath(`minigame/votes/${myPlayerId}`, payload);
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
    <div class="m-card" style="border-color: var(--gold-300);">
      <div style="font-size:0.82rem; font-weight:800; color:var(--gold-300); text-transform:uppercase; letter-spacing:0.08em; margin-bottom:6px;">
        🗳️ Votación Secreta del Grupo
      </div>
      <h2 style="margin:0 0 14px 0; font-family:var(--font-pixel); font-size:0.86rem; line-height:1.45; color:var(--gold-100);">
        “${escapeHtml(mg.prompt)}”
      </h2>
      <div class="m-choice-list">
        ${candidates.map((c) => `
          <button class="m-choice-btn" type="button" data-vote-id="${escapeHtml(c.id)}">
            <span style="display:inline-flex; align-items:center; gap:8px; font-size:1.05rem;">${renderAvatarHtml(c, 'char-avatar--sm')} ${escapeHtml(c.name)}</span>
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
          <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.88rem;">Voto secreto enviado</h2>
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
    <div class="m-card" style="border-color: var(--gold-300);">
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
    <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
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

function createSeededRng(seed) {
  let s = (Number(seed) || 123456) >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function renderMobileMinigameVoting(state, mg) {
  if (mg.votes?.[myPlayerId]) {
    els.stage.innerHTML = `
      <div class="m-card" style="text-align:center;">
        <div style="font-size:2.6rem;">🗳️✅</div>
        <h2 style="margin:6px 0; font-family:var(--font-pixel); font-size:0.86rem;">Voto enviado</h2>
        <p style="margin:0; color:var(--text-muted);">Esperando al resto de la mesa…</p>
      </div>
    `;
    return;
  }

  const entries = Array.isArray(mg.entries) ? mg.entries : [];
  if (mg.id === 'RESOLUTION_FACTORY') {
    const votable = entries.length > 1
      ? entries.filter((e) => e.authorId !== myPlayerId)
      : entries;
    els.stage.innerHTML = `
      <div class="m-card" style="border-color: var(--gold-300);">
        <div style="font-size:0.82rem; font-weight:700; color:var(--gold-300); margin-bottom:6px;">✍️ VOTA LA MEJOR RESPUESTA</div>
        <div class="m-choice-list">
          ${votable.map((e, idx) => `
            <button class="m-choice-btn" type="button" data-vote-entry="${escapeHtml(e.id)}">
              <span><strong>#${idx + 1}</strong> “${escapeHtml(e.text)}”</span>
              <span style="color:var(--gold-300);">Votar →</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
    els.stage.querySelectorAll('[data-vote-entry]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        vibrate(55);
        const entryId = btn.dataset.voteEntry;
        els.stage.innerHTML = `<div class="m-card" style="text-align:center;"><div style="font-size:2.4rem;">🗳️✅</div><p>Voto registrado…</p></div>`;
        await submitMinigameVote({ entryId, submittedAt: Date.now() });
      });
    });
    return;
  }

  // DINNER_IMPOSTOR voting
  const playersMap = state.players || {};
  const turnOrder = normalizeTurnOrder(state.turnOrder, playersMap);
  const candidates = turnOrder
    .map((pid) => playersMap[pid])
    .filter((p) => p && (turnOrder.length < 2 || p.id !== myPlayerId));
  const clueByPid = {};
  entries.forEach((e) => { clueByPid[e.playerId] = e.clue; });

  els.stage.innerHTML = `
    <div class="m-card" style="border-color: #fb7185;">
      <div style="font-size:0.82rem; font-weight:700; color:#fda4af; margin-bottom:6px;">🕵️ ¿QUIÉN ES EL IMPOSTOR?</div>
      <div class="m-choice-list">
        ${candidates.map((c) => `
          <button class="m-choice-btn" type="button" data-vote-imp="${escapeHtml(c.id)}">
            <div>
              <div style="display:inline-flex; align-items:center; gap:6px;">${renderAvatarHtml(c, 'char-avatar--sm')} ${escapeHtml(c.name)}</div>
              <div class="m-choice-sub">Pista: “${escapeHtml(clueByPid[c.id] || '…')}”</div>
            </div>
            <span style="color:#fda4af;">Acusar →</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;
  els.stage.querySelectorAll('[data-vote-imp]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      vibrate(65);
      const targetId = btn.dataset.voteImp;
      els.stage.innerHTML = `<div class="m-card" style="text-align:center;"><div style="font-size:2.4rem;">🕵️✅</div><p>Sospechoso señalado…</p></div>`;
      await submitMinigameVote({ targetId, submittedAt: Date.now() });
    });
  });
}

function runOldYearBombMobile(mg) {
  const fuseMs = Number(mg.bombFuseMs || 8000);
  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
      <div style="font-weight:700; color:var(--gold-300);">💣 LA BOMBA DEL AÑO VIEJO</div>
      <div id="mg-bomb-pts" class="mg-bomb-score">0 PTS</div>
      <p id="mg-bomb-hint" style="margin:0 0 12px; color:var(--text-muted); font-size:0.9rem;">
        ¡Aguanta todo lo que puedas y pulsa SOLTAR antes de que explote!
      </p>
      <button id="mg-bomb-bail-btn" class="btn btn-danger m-big-action-btn" style="min-height:145px;" type="button">
        <span style="font-size:2.6rem;">🏃💨</span>
        <span>¡SOLTAR YA!</span>
      </button>
    </div>
  `;

  const ptsEl = document.getElementById('mg-bomb-pts');
  const hintEl = document.getElementById('mg-bomb-hint');
  const btn = document.getElementById('mg-bomb-bail-btn');
  const startPerf = performance.now();
  let done = false;
  let rafId = null;

  const explode = async () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(rafId);
    vibrate([220, 60, 220]);
    soundEngine.playBuzzer();
    ptsEl.textContent = '💥 BOOM (0 PTS)';
    hintEl.textContent = '¡Te explotó la bomba del Año Viejo en las manos!';
    btn.disabled = true;
    btn.textContent = '💥 Explotaste';
    await submitMinigameResult(mg.nonce, {
      exploded: true,
      elapsedMs: fuseMs,
      submittedAt: Date.now()
    });
  };

  const loop = () => {
    if (done) return;
    const elapsed = performance.now() - startPerf;
    if (elapsed >= fuseMs) {
      explode();
      return;
    }
    ptsEl.textContent = `${Math.round(elapsed / 10)} PTS`;
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  btn.addEventListener('pointerdown', async (ev) => {
    if (done) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    done = true;
    cancelAnimationFrame(rafId);
    const elapsedMs = Math.round(performance.now() - startPerf);
    vibrate(60);
    soundEngine.playChestOpen();
    ptsEl.textContent = `✅ ${Math.round(elapsedMs / 10)} PTS`;
    hintEl.textContent = `¡Te salvaste en ${(elapsedMs / 1000).toFixed(2)}s!`;
    btn.disabled = true;
    btn.textContent = '✅ A salvo';
    await submitMinigameResult(mg.nonce, {
      exploded: false,
      elapsedMs,
      submittedAt: Date.now()
    });
  });

  localMgCleanup = () => {
    done = true;
    cancelAnimationFrame(rafId);
  };
}

function runPriceIsRightMobile(mg) {
  const est = mg.estimation || { prompt: 'Adivina el número', min: 0, max: 100, step: 1, unit: '' };
  const min = Number(est.min ?? 0);
  const max = Number(est.max ?? 100);
  const step = Number(est.step ?? 1);
  const unit = est.unit || '';
  const initial = Math.round(((min + max) / 2) / step) * step;

  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
      <div style="font-size:0.82rem; font-weight:700; color:var(--gold-300); margin-bottom:6px;">🎯 ADIVINA EL NÚMERO</div>
      <div class="mg-trivia-prompt">${escapeHtml(est.prompt)}</div>
      <div id="mg-est-val" class="mg-bomb-score">${initial}${escapeHtml(unit)}</div>
      <input id="mg-est-slider" class="mg-range-slider" type="range" min="${min}" max="${max}" step="${step}" value="${initial}" />
      <div class="mg-est-controls">
        <button id="mg-est-minus" class="btn btn-ghost" type="button">−${step}</button>
        <button id="mg-est-plus" class="btn btn-ghost" type="button">+${step}</button>
      </div>
      <button id="mg-est-send" class="btn btn-gold" style="width:100%; padding:14px;" type="button">✅ Enviar estimación</button>
    </div>
  `;

  const valEl = document.getElementById('mg-est-val');
  const slider = document.getElementById('mg-est-slider');
  const minusBtn = document.getElementById('mg-est-minus');
  const plusBtn = document.getElementById('mg-est-plus');
  const sendBtn = document.getElementById('mg-est-send');

  const sync = (v) => {
    const clamped = Math.max(min, Math.min(max, Number(v)));
    slider.value = String(clamped);
    valEl.textContent = `${clamped}${unit}`;
  };

  slider.addEventListener('input', () => sync(slider.value));
  minusBtn.addEventListener('click', () => sync(Number(slider.value) - step));
  plusBtn.addEventListener('click', () => sync(Number(slider.value) + step));
  sendBtn.addEventListener('click', async () => {
    const guess = Number(slider.value);
    sendBtn.disabled = true;
    vibrate(55);
    soundEngine.playDiceLand();
    await submitMinigameResult(mg.nonce, { guess, submittedAt: Date.now() });
  });
}

function runStroopColorMobile(mg) {
  const durationMs = MINIGAME_META.STROOP_COLOR.durationMs || 18000;
  const mode = mg.stroopMode === 'WORD' ? 'WORD' : 'INK';
  const colors = [
    { key: 'RED', label: 'ROJO', hex: '#ef4444' },
    { key: 'BLUE', label: 'AZUL', hex: '#38bdf8' },
    { key: 'GREEN', label: 'VERDE', hex: '#22c55e' },
    { key: 'GOLD', label: 'AMARILLO', hex: '#facc15' }
  ];
  const rng = createSeededRng(mg.seed);

  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
      <div class="mg-grapes-hud">
        <span id="mg-stroop-score" style="color:var(--gold-300);">Puntos: 0</span>
        <span id="mg-stroop-time" class="mono" style="font-size:0.75rem;">18.0s</span>
      </div>
      <div style="font-size:0.86rem; font-weight:700; color:#86efac;">
        ${mode === 'WORD' ? '📝 Pulsa lo que DICE LA PALABRA' : '🎨 Pulsa el COLOR DE LA TINTA'}
      </div>
      <div id="mg-stroop-word" class="mg-stroop-word">ROJO</div>
      <div class="mg-color-grid">
        ${colors.map((c) => `
          <button class="mg-color-btn" type="button" data-color="${c.key}" style="background:${c.hex};">
            ${c.label}
          </button>
        `).join('')}
      </div>
    </div>
  `;

  const scoreEl = document.getElementById('mg-stroop-score');
  const timeEl = document.getElementById('mg-stroop-time');
  const wordEl = document.getElementById('mg-stroop-word');
  const btns = els.stage.querySelectorAll('[data-color]');

  let score = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let currentAnswer = 'RED';
  let finished = false;
  let rafId = null;
  const startPerf = performance.now();

  const nextPrompt = () => {
    const wordObj = colors[Math.floor(rng() * colors.length)];
    let inkObj = colors[Math.floor(rng() * colors.length)];
    if (inkObj.key === wordObj.key) {
      inkObj = colors[(colors.indexOf(wordObj) + 1 + Math.floor(rng() * 3)) % colors.length];
    }
    wordEl.textContent = wordObj.label;
    wordEl.style.color = inkObj.hex;
    currentAnswer = mode === 'WORD' ? wordObj.key : inkObj.key;
  };
  nextPrompt();

  const finish = async () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    btns.forEach((b) => { b.disabled = true; });
    vibrate([70, 40, 70]);
    await submitMinigameResult(mg.nonce, {
      score,
      correctCount,
      wrongCount,
      submittedAt: Date.now()
    });
  };

  const loop = () => {
    if (finished) return;
    const rem = Math.max(0, durationMs - (performance.now() - startPerf));
    timeEl.textContent = `${(rem / 1000).toFixed(1)}s`;
    if (rem <= 0) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  btns.forEach((btn) => {
    btn.addEventListener('pointerdown', (ev) => {
      if (finished) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (btn.dataset.color === currentAnswer) {
        score += 1;
        correctCount += 1;
        soundEngine.playStep(correctCount);
      } else {
        score = Math.max(0, score - 1);
        wrongCount += 1;
        vibrate(90);
        soundEngine.playBuzzer();
      }
      scoreEl.textContent = `Puntos: ${score}`;
      nextPrompt();
    });
  });

  localMgCleanup = () => {
    finished = true;
    cancelAnimationFrame(rafId);
  };
}

function runResolutionFactoryMobile(mg) {
  els.stage.innerHTML = `
    <div class="m-card" style="border-color: var(--gold-300);">
      <div style="font-size:0.82rem; font-weight:700; color:var(--gold-300); margin-bottom:6px;">✍️ FÁBRICA DE PROPÓSITOS</div>
      <div class="mg-trivia-prompt">“${escapeHtml(mg.prompt || 'En 2027 prometo…')}”</div>
      <input id="mg-res-input" class="m-input" type="text" maxlength="75" placeholder="Escribe tu remate gracioso…" autocomplete="off" />
      <button id="mg-res-send" class="btn btn-gold" style="width:100%; margin-top:12px; padding:14px;" type="button">
        🚀 Enviar anónimamente
      </button>
    </div>
  `;

  const inputEl = document.getElementById('mg-res-input');
  const sendBtn = document.getElementById('mg-res-send');
  setTimeout(() => inputEl.focus(), 60);

  const send = async () => {
    const text = inputEl.value.trim();
    if (!text) return;
    sendBtn.disabled = true;
    inputEl.disabled = true;
    vibrate(50);
    soundEngine.playJoin();
    await submitMinigameResult(mg.nonce, { text, submittedAt: Date.now() });
  };

  sendBtn.addEventListener('click', send);
  inputEl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') send();
  });
}

function runDinnerImpostorMobile(mg) {
  const imp = mg.impostorData || {};
  const isImp = imp.impostorId === myPlayerId;
  els.stage.innerHTML = `
    <div class="m-card" style="border-color:${isImp ? '#fb7185' : 'var(--gold-300)'};">
      <div style="font-size:0.82rem; font-weight:700; color:var(--gold-300); margin-bottom:8px;">🕵️ EL IMPOSTOR DE LA CENA</div>
      <div class="mg-impostor-badge ${isImp ? 'is-impostor' : ''}">
        ${isImp
          ? `🕵️ ¡ERES EL IMPOSTOR!<br/><span style="font-size:0.9rem;">Palabra parecida: <strong>${escapeHtml(imp.decoyWord || '?')}</strong></span>`
          : `🤫 Palabra secreta:<br/><strong style="font-size:1.35rem; color:var(--gold-300);">${escapeHtml(imp.secretWord || '?')}</strong>`}
      </div>
      <input id="mg-imp-input" class="m-input" type="text" maxlength="24" placeholder="Escribe 1 palabra pista…" autocomplete="off" />
      <button id="mg-imp-send" class="btn btn-gold" style="width:100%; margin-top:12px; padding:14px;" type="button">
        Enviar pista
      </button>
    </div>
  `;

  const inputEl = document.getElementById('mg-imp-input');
  const sendBtn = document.getElementById('mg-imp-send');
  setTimeout(() => inputEl.focus(), 60);

  const send = async () => {
    const clue = inputEl.value.trim();
    if (!clue) return;
    sendBtn.disabled = true;
    inputEl.disabled = true;
    vibrate(50);
    soundEngine.playJoin();
    await submitMinigameResult(mg.nonce, { clue, submittedAt: Date.now() });
  };

  sendBtn.addEventListener('click', send);
  inputEl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') send();
  });
}

function runSimonPartyMobile(mg) {
  const durationMs = MINIGAME_META.SIMON_PARTY.durationMs || 22000;
  const rng = createSeededRng(mg.seed);
  const fullSeq = Array.from({ length: 24 }, () => Math.floor(rng() * 4));
  const pads = [
    { idx: 0, bg: '#e11d48', icon: '🔴', freq: 392 },
    { idx: 1, bg: '#2563eb', icon: '🔵', freq: 523.25 },
    { idx: 2, bg: '#16a34a', icon: '🟢', freq: 659.25 },
    { idx: 3, bg: '#d97706', icon: '🟡', freq: 783.99 }
  ];

  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
      <div class="mg-grapes-hud">
        <span id="mg-simon-status" style="color:var(--gold-300);">👀 Mira la secuencia…</span>
        <span id="mg-simon-time" class="mono" style="font-size:0.75rem;">22.0s</span>
      </div>
      <div class="mg-simon-grid">
        ${pads.map((p) => `
          <button class="mg-simon-pad" type="button" data-pad="${p.idx}" style="background:${p.bg};">
            ${p.icon}
          </button>
        `).join('')}
      </div>
    </div>
  `;

  const statusEl = document.getElementById('mg-simon-status');
  const timeEl = document.getElementById('mg-simon-time');
  const padBtns = [...els.stage.querySelectorAll('[data-pad]')];
  const startPerf = performance.now();

  let roundLen = 3;
  let stepPos = 0;
  let totalCorrect = 0;
  let accepting = false;
  let done = false;
  let rafId = null;
  const timeouts = [];

  const schedule = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timeouts.push(id);
  };

  const finish = async (reason) => {
    if (done) return;
    done = true;
    accepting = false;
    cancelAnimationFrame(rafId);
    timeouts.forEach(clearTimeout);
    statusEl.textContent = reason;
    await submitMinigameResult(mg.nonce, {
      maxRound: Math.max(1, roundLen - 2),
      totalCorrect,
      elapsedMs: Math.round(performance.now() - startPerf),
      submittedAt: Date.now()
    });
  };

  const flashPad = (idx, ms = 280) => {
    const btn = padBtns[idx];
    if (!btn) return;
    btn.classList.add('is-lit');
    soundEngine.playTone({ freq: pads[idx].freq, duration: 0.14, type: 'square', gain: 0.07 });
    schedule(() => btn.classList.remove('is-lit'), ms);
  };

  const playSequence = () => {
    if (done) return;
    accepting = false;
    stepPos = 0;
    statusEl.textContent = `👀 Ronda ${roundLen - 2} (${roundLen} pasos)…`;
    for (let i = 0; i < roundLen; i++) {
      schedule(() => {
        if (!done) flashPad(fullSeq[i], 280);
      }, 360 + i * 440);
    }
    schedule(() => {
      if (!done) {
        accepting = true;
        statusEl.textContent = `👆 ¡Repite (${roundLen} pasos)!`;
      }
    }, 360 + roundLen * 440);
  };

  padBtns.forEach((btn) => {
    btn.addEventListener('pointerdown', (ev) => {
      if (!accepting || done) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const idx = Number(btn.dataset.pad);
      flashPad(idx, 180);
      if (idx === fullSeq[stepPos]) {
        totalCorrect += 1;
        stepPos += 1;
        if (stepPos >= roundLen) {
          vibrate(45);
          roundLen = Math.min(fullSeq.length, roundLen + 1);
          accepting = false;
          schedule(playSequence, 450);
        }
      } else {
        vibrate([160, 50, 160]);
        soundEngine.playBuzzer();
        finish(`❌ Fallo tras ${totalCorrect} pasos`);
      }
    });
  });

  const loop = () => {
    if (done) return;
    const rem = Math.max(0, durationMs - (performance.now() - startPerf));
    timeEl.textContent = `${(rem / 1000).toFixed(1)}s`;
    if (rem <= 0) {
      finish(`⏱️ ¡Tiempo! ${totalCorrect} pasos`);
      return;
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
  playSequence();

  localMgCleanup = () => {
    done = true;
    cancelAnimationFrame(rafId);
    timeouts.forEach(clearTimeout);
  };
}

function runQuickMathMobile(mg) {
  const durationMs = MINIGAME_META.QUICK_MATH.durationMs || 18000;
  const rng = createSeededRng(mg.seed);

  const makeQuestion = () => {
    const op = Math.floor(rng() * 3);
    let a; let b; let ans; let expr;
    if (op === 0) {
      a = 4 + Math.floor(rng() * 25);
      b = 3 + Math.floor(rng() * 22);
      ans = a + b;
      expr = `${a} + ${b}`;
    } else if (op === 1) {
      a = 12 + Math.floor(rng() * 30);
      b = 3 + Math.floor(rng() * (a - 2));
      ans = a - b;
      expr = `${a} − ${b}`;
    } else {
      a = 2 + Math.floor(rng() * 9);
      b = 2 + Math.floor(rng() * 9);
      ans = a * b;
      expr = `${a} × ${b}`;
    }
    const opts = new Set([ans]);
    while (opts.size < 4) {
      const delta = (Math.floor(rng() * 9) - 4) || 3;
      const cand = Math.max(0, ans + delta);
      opts.add(cand);
    }
    const arr = [...opts];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return { expr, ans, options: arr };
  };

  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
      <div class="mg-grapes-hud">
        <span id="mg-math-score" style="color:var(--gold-300);">Aciertos: 0</span>
        <span id="mg-math-time" class="mono" style="font-size:0.75rem;">18.0s</span>
      </div>
      <div id="mg-math-expr" class="mg-math-expr">?</div>
      <div id="mg-math-opts" class="mg-color-grid"></div>
    </div>
  `;

  const scoreEl = document.getElementById('mg-math-score');
  const timeEl = document.getElementById('mg-math-time');
  const exprEl = document.getElementById('mg-math-expr');
  const optsEl = document.getElementById('mg-math-opts');
  const startPerf = performance.now();

  let score = 0;
  let wrongCount = 0;
  let locked = false;
  let finished = false;
  let rafId = null;
  let curQ = null;

  const renderQ = () => {
    curQ = makeQuestion();
    exprEl.textContent = `${curQ.expr} = ?`;
    optsEl.innerHTML = curQ.options.map((n) => `
      <button class="btn btn-ghost" style="padding:16px; font-family:var(--font-pixel); font-size:0.95rem;" type="button" data-ans="${n}">
        ${n}
      </button>
    `).join('');
    optsEl.querySelectorAll('[data-ans]').forEach((btn) => {
      btn.addEventListener('pointerdown', (ev) => {
        if (finished || locked) return;
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        if (Number(btn.dataset.ans) === curQ.ans) {
          score += 1;
          scoreEl.textContent = `Aciertos: ${score}`;
          soundEngine.playStep(score);
          renderQ();
        } else {
          wrongCount += 1;
          locked = true;
          vibrate(80);
          soundEngine.playBuzzer();
          btn.style.background = '#be123c';
          setTimeout(() => {
            locked = false;
            if (!finished) renderQ();
          }, 420);
        }
      });
    });
  };
  renderQ();

  const finish = async () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    vibrate([70, 40, 70]);
    await submitMinigameResult(mg.nonce, { score, wrongCount, submittedAt: Date.now() });
  };

  const loop = () => {
    if (finished) return;
    const rem = Math.max(0, durationMs - (performance.now() - startPerf));
    timeEl.textContent = `${(rem / 1000).toFixed(1)}s`;
    if (rem <= 0) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  localMgCleanup = () => {
    finished = true;
    cancelAnimationFrame(rafId);
  };
}

function runDanceFreezeMobile(mg) {
  const durationMs = MINIGAME_META.DANCE_FREEZE.durationMs || 15000;
  const rng = createSeededRng(mg.seed);
  // Generar ventanas deterministas de BAILA / ESTATUA
  const phases = [];
  let cursor = 0;
  let dancing = true;
  while (cursor < durationMs) {
    const span = dancing
      ? 2200 + Math.floor(rng() * 1900)
      : 1500 + Math.floor(rng() * 1400);
    phases.push({ start: cursor, end: cursor + span, dancing });
    cursor += span;
    dancing = !dancing;
  }

  els.stage.innerHTML = `
    <div class="m-card" style="text-align:center; border-color: var(--gold-300);">
      <div class="mg-grapes-hud">
        <span id="mg-df-score" style="color:var(--gold-300);">Puntos: 0</span>
        <span id="mg-df-time" class="mono" style="font-size:0.75rem;">15.0s</span>
      </div>
      <button id="mg-df-pad" class="mg-dance-pad state-dance" type="button">
        <span style="font-size:2.8rem;">🪩</span>
        <span>¡BAILA! ¡PULSA!</span>
      </button>
    </div>
  `;

  const scoreEl = document.getElementById('mg-df-score');
  const timeEl = document.getElementById('mg-df-time');
  const pad = document.getElementById('mg-df-pad');
  const startPerf = performance.now();

  let score = 0;
  let danceTaps = 0;
  let freezePenalties = 0;
  let isDancing = true;
  let finished = false;
  let rafId = null;

  const finish = async () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    pad.disabled = true;
    vibrate([70, 40, 70]);
    await submitMinigameResult(mg.nonce, {
      score,
      danceTaps,
      freezePenalties,
      submittedAt: Date.now()
    });
  };

  const loop = () => {
    if (finished) return;
    const elapsed = performance.now() - startPerf;
    const rem = Math.max(0, durationMs - elapsed);
    timeEl.textContent = `${(rem / 1000).toFixed(1)}s`;
    if (rem <= 0) {
      finish();
      return;
    }
    const curPhase = phases.find((p) => elapsed >= p.start && elapsed < p.end) || phases[phases.length - 1];
    if (curPhase && curPhase.dancing !== isDancing) {
      isDancing = curPhase.dancing;
      pad.className = `mg-dance-pad ${isDancing ? 'state-dance' : 'state-freeze'}`;
      pad.innerHTML = isDancing
        ? `<span style="font-size:2.8rem;">🪩</span><span>¡BAILA! ¡PULSA!</span>`
        : `<span style="font-size:2.8rem;">🧊</span><span>¡ESTATUA! ¡NO TOQUES!</span>`;
      if (!isDancing) vibrate(80);
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  pad.addEventListener('pointerdown', (ev) => {
    if (finished) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (isDancing) {
      score += 1;
      danceTaps += 1;
      soundEngine.playDiceTick();
    } else {
      score = Math.max(0, score - 5);
      freezePenalties += 1;
      vibrate([160, 40, 160]);
      soundEngine.playBuzzer();
      pad.classList.add('state-penalty');
      setTimeout(() => pad.classList.remove('state-penalty'), 200);
    }
    scoreEl.textContent = `Puntos: ${score}`;
  });

  localMgCleanup = () => {
    finished = true;
    cancelAnimationFrame(rafId);
  };
}

/* ============================================================================
 * ARRANQUE E INTENTO DE RECONEXIÓN AUTOMÁTICA
 * ============================================================================ */

async function bootstrap() {
  renderCharacterPicker();

  if (!isFirebaseConfigured() && !isDemoMode()) {
    els.firebaseWarning.classList.remove('hidden');
  }

  const profile = getSavedProfile();
  if (profile.name) {
    els.nameInput.value = profile.name;
  }
  if (profile.characterId && getCharacterById(profile.characterId)) {
    selectedCharacterId = profile.characterId;
    renderCharacterPicker();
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
        s.characterId || selectedCharacterId,
        true
      );
      if (reconnected) return;
    }
  }
}

bootstrap();
