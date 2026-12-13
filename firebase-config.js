/**
 * ============================================================================
 * CONFIGURACIÓN DE FIREBASE REALTIME DATABASE (MODULAR SDK v10+)
 * ============================================================================
 * Importa la versión modular desde el CDN oficial de Google (gstatic.com)
 * para funcionar directamente en GitHub Pages sin bundler ni Node.js.
 *
 * También incluye un modo de demostración local (?demo=1) mediante
 * localStorage + BroadcastChannel para probar TV y móviles en el mismo
 * navegador sin consumir cuota ni requerir backend.
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getDatabase,
  ref,
  set,
  update,
  get,
  onValue,
  remove,
  onDisconnect,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

/**
 * Credenciales públicas del proyecto web de Firebase.
 * Rellenadas automáticamente (o pendientes de inyección tras crear el proyecto).
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDrA1Lhlyg1KfPWtkAI5nI-ZfQJtBFyJFk',
  authDomain: 'carrera-2027-nye-ea40.firebaseapp.com',
  databaseURL: 'https://carrera-2027-nye-ea40-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'carrera-2027-nye-ea40',
  storageBucket: 'carrera-2027-nye-ea40.firebasestorage.app',
  messagingSenderId: '967879650576',
  appId: '1:967879650576:web:2bc55e82cf66d60ad94995'
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith('REPLACE_') &&
    firebaseConfig.databaseURL &&
    !firebaseConfig.databaseURL.includes('REPLACE_') &&
    firebaseConfig.projectId &&
    !firebaseConfig.projectId.startsWith('REPLACE_')
  );
}

export function isDemoMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('demo') === '1';
  } catch {
    return false;
  }
}

let app = null;
let db = null;

if (isFirebaseConfigured() && !isDemoMode()) {
  app = initializeApp(firebaseConfig);
  db = getDatabase(app);
}

export {
  app,
  db,
  ref,
  set,
  update,
  get,
  onValue,
  remove,
  onDisconnect,
  serverTimestamp
};

/**
 * Utilidades internas para el modo ?demo=1 (sincronización entre pestañas).
 */
const DEMO_STORAGE_PREFIX = 'carrera2027_demo_room_';
const DEMO_CHANNEL_NAME = 'carrera2027_demo_sync';

function cloneData(obj) {
  return obj === undefined ? null : JSON.parse(JSON.stringify(obj));
}

function getDemoRoom(roomCode) {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_PREFIX + roomCode);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveDemoRoom(roomCode, data) {
  if (data === null) {
    localStorage.removeItem(DEMO_STORAGE_PREFIX + roomCode);
  } else {
    localStorage.setItem(DEMO_STORAGE_PREFIX + roomCode, JSON.stringify(data));
  }
}

function getByPath(root, subPath) {
  if (!subPath) return root;
  const parts = subPath.split('/').filter(Boolean);
  let cur = root;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return null;
    cur = cur[part];
  }
  return cur === undefined ? null : cur;
}

function setByPath(root, subPath, value) {
  if (!subPath) {
    return value === null ? null : cloneData(value);
  }
  const copy = root && typeof root === 'object' ? cloneData(root) : {};
  const parts = subPath.split('/').filter(Boolean);
  let cur = copy;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (cur[k] == null || typeof cur[k] !== 'object') {
      cur[k] = {};
    }
    cur = cur[k];
  }
  const last = parts[parts.length - 1];
  if (value === null || value === undefined) {
    delete cur[last];
  } else {
    cur[last] = cloneData(value);
  }
  return copy;
}

function updateByPath(root, subPath, patch) {
  let next = root && typeof root === 'object' ? cloneData(root) : {};
  const prefix = subPath ? `${subPath.replace(/^\/+|\/+$/g, '')}/` : '';
  for (const [k, v] of Object.entries(patch || {})) {
    const targetPath = `${prefix}${k}`.replace(/^\/+|\/+$/g, '');
    next = setByPath(next, targetPath, v);
  }
  return next;
}

/**
 * Crea un cliente unificado para operar siempre dentro de `/rooms/{roomCode}`.
 */
export function createRoomClient(rawRoomCode) {
  const roomCode = String(rawRoomCode || '').trim().toUpperCase();
  const demo = isDemoMode();

  if (!demo) {
    if (!db) {
      throw new Error('Firebase Realtime Database no está configurado en firebase-config.js.');
    }

    const basePath = `rooms/${roomCode}`;
    const fullPath = (subPath) => (subPath ? `${basePath}/${subPath}` : basePath);

    return {
      mode: 'firebase',
      roomCode,
      subscribe(subPath, callback, onError) {
        const targetRef = ref(db, fullPath(subPath));
        return onValue(
          targetRef,
          (snapshot) => {
            callback(snapshot.exists() ? snapshot.val() : null);
          },
          (err) => {
            if (onError) onError(err);
          }
        );
      },
      async getOnce(subPath = '') {
        const snap = await get(ref(db, fullPath(subPath)));
        return snap.exists() ? snap.val() : null;
      },
      async setPath(subPath, value) {
        await set(ref(db, fullPath(subPath)), value === undefined ? null : value);
      },
      async updatePath(subPath, patch) {
        await update(ref(db, fullPath(subPath)), patch);
      },
      async removePath(subPath) {
        await remove(ref(db, fullPath(subPath)));
      },
      setupDisconnect(subPath, valueOnDisconnect) {
        try {
          const targetRef = ref(db, fullPath(subPath));
          const dc = onDisconnect(targetRef);
          dc.set(valueOnDisconnect);
          return dc;
        } catch {
          return null;
        }
      }
    };
  }

  // Modo demo local multi-pestaña (?demo=1)
  const channel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(DEMO_CHANNEL_NAME)
    : null;
  const listeners = new Set();

  const notifyAll = () => {
    const state = getDemoRoom(roomCode);
    for (const entry of listeners) {
      entry.callback(cloneData(getByPath(state, entry.subPath)));
    }
  };

  const onStorage = (ev) => {
    if (ev.key === DEMO_STORAGE_PREFIX + roomCode) {
      notifyAll();
    }
  };
  window.addEventListener('storage', onStorage);

  if (channel) {
    channel.addEventListener('message', (ev) => {
      if (ev.data && ev.data.roomCode === roomCode) {
        notifyAll();
      }
    });
  }

  const broadcast = () => {
    notifyAll();
    if (channel) {
      channel.postMessage({ roomCode, ts: Date.now() });
    }
  };

  return {
    mode: 'demo',
    roomCode,
    subscribe(subPath, callback) {
      const entry = { subPath: subPath || '', callback };
      listeners.add(entry);
      setTimeout(() => {
        const state = getDemoRoom(roomCode);
        callback(cloneData(getByPath(state, entry.subPath)));
      }, 0);
      return () => {
        listeners.delete(entry);
      };
    },
    async getOnce(subPath = '') {
      const state = getDemoRoom(roomCode);
      return cloneData(getByPath(state, subPath));
    },
    async setPath(subPath, value) {
      const state = getDemoRoom(roomCode);
      const next = setByPath(state, subPath, value);
      saveDemoRoom(roomCode, next);
      broadcast();
    },
    async updatePath(subPath, patch) {
      const state = getDemoRoom(roomCode);
      const next = updateByPath(state, subPath, patch);
      saveDemoRoom(roomCode, next);
      broadcast();
    },
    async removePath(subPath) {
      const state = getDemoRoom(roomCode);
      const next = setByPath(state, subPath, null);
      saveDemoRoom(roomCode, next);
      broadcast();
    },
    setupDisconnect() {
      return null;
    }
  };
}
