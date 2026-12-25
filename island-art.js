/**
 * ============================================================================
 * CARRERA HACIA 2027 — ARTE Y ESCENARIO PIXEL ART (ISLA TROPICAL FESTIVA)
 * ============================================================================
 * Contiene:
 *   1. PIXEL_SPRITES: Sprites SVG inline nítidos (16x16, crispEdges) para
 *      casillas, inventario de regalos, candado, dado y alertas.
 *   2. IslandCanvasRenderer: Fondo animado pixel-art (352×224 con escalado
 *      nearest-neighbor) de la Isla Tropical Festiva con mar, olas, playa,
 *      pradera, flores, palmeras, cabaña tiki, antorchas, muelles y fuegos
 *      artificiales pixelados de Nochevieja.
 */

const makeSvg = (body, extraClass = '') =>
  `<svg class="px-sprite ${extraClass}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;

export const PIXEL_SPRITES = {
  // Cofre dorado del tesoro (casilla de regalo móvil y cajas)
  chest: makeSvg(`
    <rect x="2" y="5" width="12" height="9" fill="#140e24"/>
    <rect x="3" y="4" width="10" height="2" fill="#140e24"/>
    <rect x="3" y="6" width="10" height="3" fill="#c97a16"/>
    <rect x="3" y="5" width="10" height="2" fill="#f7be2e"/>
    <rect x="4" y="5" width="8" height="1" fill="#fff2a6"/>
    <rect x="3" y="9" width="10" height="4" fill="#9c5510"/>
    <rect x="3" y="9" width="10" height="1" fill="#140e24"/>
    <rect x="4" y="10" width="8" height="2" fill="#d9891e"/>
    <rect x="6" y="8" width="4" height="3" fill="#140e24"/>
    <rect x="7" y="8" width="2" height="2" fill="#fff2a6"/>
    <rect x="3" y="6" width="1" height="7" fill="#ffd95a"/>
    <rect x="12" y="6" width="1" height="7" fill="#ffd95a"/>
  `, 'px-chest'),

  // Candado dorado pixel art (2 robos)
  lock: makeSvg(`
    <rect x="5" y="2" width="6" height="2" fill="#140e24"/>
    <rect x="4" y="3" width="2" height="4" fill="#140e24"/>
    <rect x="10" y="3" width="2" height="4" fill="#140e24"/>
    <rect x="5" y="3" width="6" height="1" fill="#d6e2ec"/>
    <rect x="5" y="4" width="1" height="3" fill="#b4c6d4"/>
    <rect x="10" y="4" width="1" height="3" fill="#b4c6d4"/>
    <rect x="2" y="7" width="12" height="8" fill="#140e24"/>
    <rect x="3" y="8" width="10" height="6" fill="#e59e1c"/>
    <rect x="3" y="8" width="10" height="2" fill="#ffd95a"/>
    <rect x="4" y="8" width="8" height="1" fill="#fff5b8"/>
    <rect x="7" y="10" width="2" height="3" fill="#140e24"/>
  `, 'px-lock'),

  // Estrella dorada pixel art (victorias de minijuego)
  star: makeSvg(`
    <rect x="7" y="1" width="2" height="3" fill="#140e24"/>
    <rect x="6" y="4" width="4" height="2" fill="#140e24"/>
    <rect x="1" y="5" width="14" height="3" fill="#140e24"/>
    <rect x="3" y="8" width="10" height="2" fill="#140e24"/>
    <rect x="4" y="10" width="3" height="3" fill="#140e24"/>
    <rect x="9" y="10" width="3" height="3" fill="#140e24"/>
    <rect x="3" y="13" width="3" height="2" fill="#140e24"/>
    <rect x="10" y="13" width="3" height="2" fill="#140e24"/>
    <rect x="7" y="2" width="2" height="3" fill="#fff2a6"/>
    <rect x="2" y="6" width="12" height="1" fill="#ffd95a"/>
    <rect x="3" y="7" width="10" height="1" fill="#f7be2e"/>
    <rect x="4" y="8" width="8" height="2" fill="#f7be2e"/>
    <rect x="5" y="10" width="2" height="2" fill="#e59e1c"/>
    <rect x="9" y="10" width="2" height="2" fill="#e59e1c"/>
    <rect x="4" y="12" width="2" height="2" fill="#d9891e"/>
    <rect x="10" y="12" width="2" height="2" fill="#d9891e"/>
    <rect x="6" y="5" width="2" height="2" fill="#fff8cc"/>
  `, 'px-star'),

  // Calavera / bandana pirata (casilla de robo)
  steal: makeSvg(`
    <rect x="3" y="2" width="10" height="7" fill="#140e24"/>
    <rect x="4" y="3" width="8" height="2" fill="#e11d48"/>
    <rect x="4" y="4" width="8" height="1" fill="#fb7185"/>
    <rect x="12" y="4" width="2" height="2" fill="#e11d48"/>
    <rect x="13" y="6" width="2" height="1" fill="#9f1239"/>
    <rect x="4" y="5" width="8" height="5" fill="#f8f4e3"/>
    <rect x="5" y="10" width="6" height="3" fill="#f8f4e3"/>
    <rect x="4" y="10" width="1" height="3" fill="#140e24"/>
    <rect x="11" y="10" width="1" height="3" fill="#140e24"/>
    <rect x="5" y="13" width="6" height="1" fill="#140e24"/>
    <rect x="5" y="7" width="2" height="2" fill="#140e24"/>
    <rect x="9" y="7" width="2" height="2" fill="#140e24"/>
    <rect x="7" y="9" width="2" height="1" fill="#140e24"/>
    <rect x="6" y="11" width="1" height="2" fill="#140e24"/>
    <rect x="8" y="11" width="1" height="2" fill="#140e24"/>
    <rect x="10" y="11" width="1" height="2" fill="#140e24"/>
  `, 'px-steal'),

  // Tótem Tiki mágico (casilla de evento)
  event: makeSvg(`
    <rect x="3" y="1" width="10" height="14" fill="#140e24"/>
    <rect x="2" y="4" width="12" height="4" fill="#140e24"/>
    <rect x="4" y="2" width="8" height="12" fill="#7e22ce"/>
    <rect x="4" y="2" width="8" height="2" fill="#c084fc"/>
    <rect x="3" y="5" width="10" height="2" fill="#a855f7"/>
    <rect x="5" y="5" width="2" height="2" fill="#fde047"/>
    <rect x="9" y="5" width="2" height="2" fill="#fde047"/>
    <rect x="6" y="8" width="4" height="1" fill="#e9d5ff"/>
    <rect x="5" y="10" width="6" height="3" fill="#140e24"/>
    <rect x="6" y="11" width="1" height="1" fill="#fff"/>
    <rect x="8" y="11" width="1" height="1" fill="#fff"/>
    <rect x="10" y="11" width="1" height="1" fill="#fff"/>
  `, 'px-event'),

  // Mando arcade retro (casilla de minijuego)
  minigame: makeSvg(`
    <rect x="1" y="4" width="14" height="9" fill="#140e24"/>
    <rect x="2" y="5" width="12" height="7" fill="#10b981"/>
    <rect x="2" y="5" width="12" height="2" fill="#6ee7b7"/>
    <rect x="2" y="10" width="12" height="2" fill="#047857"/>
    <rect x="4" y="7" width="1" height="3" fill="#140e24"/>
    <rect x="3" y="8" width="3" height="1" fill="#140e24"/>
    <rect x="10" y="7" width="2" height="2" fill="#facc15"/>
    <rect x="11" y="9" width="2" height="2" fill="#fb3b64"/>
    <rect x="7" y="9" width="2" height="1" fill="#140e24"/>
  `, 'px-minigame'),

  // Ancla de puerto (casilla de salida)
  anchor: makeSvg(`
    <rect x="6" y="1" width="4" height="3" fill="#140e24"/>
    <rect x="7" y="2" width="2" height="1" fill="#ffd95a"/>
    <rect x="7" y="4" width="2" height="9" fill="#fff2a6"/>
    <rect x="4" y="5" width="8" height="2" fill="#ffd95a"/>
    <rect x="2" y="9" width="2" height="4" fill="#ffd95a"/>
    <rect x="12" y="9" width="2" height="4" fill="#ffd95a"/>
    <rect x="4" y="12" width="8" height="2" fill="#e59e1c"/>
    <rect x="1" y="8" width="3" height="2" fill="#fff2a6"/>
    <rect x="12" y="8" width="3" height="2" fill="#fff2a6"/>
  `, 'px-anchor'),

  // Palmera pequeña (casilla normal tropical)
  palm: makeSvg(`
    <rect x="7" y="7" width="2" height="7" fill="#92400e"/>
    <rect x="8" y="8" width="1" height="6" fill="#b45309"/>
    <rect x="5" y="13" width="6" height="2" fill="#f4cf7a"/>
    <rect x="3" y="4" width="4" height="2" fill="#16a34a"/>
    <rect x="9" y="4" width="4" height="2" fill="#16a34a"/>
    <rect x="2" y="5" width="3" height="2" fill="#15803d"/>
    <rect x="11" y="5" width="3" height="2" fill="#15803d"/>
    <rect x="5" y="2" width="6" height="2" fill="#4ade80"/>
    <rect x="6" y="4" width="4" height="2" fill="#22c55e"/>
    <rect x="6" y="6" width="1" height="1" fill="#78350f"/>
    <rect x="9" y="6" width="1" height="1" fill="#78350f"/>
  `, 'px-palm'),

  // Dado pixel art
  dice: makeSvg(`
    <rect x="2" y="2" width="12" height="12" fill="#140e24"/>
    <rect x="3" y="3" width="10" height="10" fill="#fff6d6"/>
    <rect x="3" y="11" width="10" height="2" fill="#e7d39c"/>
    <rect x="4" y="4" width="2" height="2" fill="#140e24"/>
    <rect x="10" y="4" width="2" height="2" fill="#140e24"/>
    <rect x="7" y="7" width="2" height="2" fill="#e11d48"/>
    <rect x="4" y="10" width="2" height="2" fill="#140e24"/>
    <rect x="10" y="10" width="2" height="2" fill="#140e24"/>
  `, 'px-dice')
};

/**
 * Devuelve un SVG pixel-art para una cara de dado del 1 al 6.
 */
export function getPixelDieFace(value) {
  const n = Math.max(1, Math.min(6, Number(value) || 1));
  const pips = {
    1: [[7, 7, '#e11d48']],
    2: [[4, 4, '#140e24'], [10, 10, '#140e24']],
    3: [[4, 4, '#140e24'], [7, 7, '#e11d48'], [10, 10, '#140e24']],
    4: [[4, 4, '#140e24'], [10, 4, '#140e24'], [4, 10, '#140e24'], [10, 10, '#140e24']],
    5: [[4, 4, '#140e24'], [10, 4, '#140e24'], [7, 7, '#e11d48'], [4, 10, '#140e24'], [10, 10, '#140e24']],
    6: [[4, 4, '#140e24'], [10, 4, '#140e24'], [4, 7, '#140e24'], [10, 7, '#140e24'], [4, 10, '#140e24'], [10, 10, '#140e24']]
  };
  const rects = (pips[n] || pips[1])
    .map(([x, y, c]) => `<rect x="${x}" y="${y}" width="2" height="2" fill="${c}"/>`)
    .join('');

  return makeSvg(`
    <rect x="1" y="1" width="14" height="14" fill="#140e24"/>
    <rect x="2" y="2" width="12" height="12" fill="#fff8df"/>
    <rect x="2" y="12" width="12" height="2" fill="#dfd0a0"/>
    <rect x="12" y="2" width="2" height="12" fill="#dfd0a0"/>
    <rect x="2" y="2" width="10" height="1" fill="#ffffff"/>
    ${rects}
  `, 'px-die-face');
}

/**
 * Devuelve el sprite SVG correspondiente a un tipo de casilla.
 */
export function getTileSprite(tileType) {
  switch (tileType) {
    case 'START':
      return PIXEL_SPRITES.anchor;
    case 'STEAL':
      return PIXEL_SPRITES.steal;
    case 'EVENT':
      return PIXEL_SPRITES.event;
    case 'MINIGAME':
      return PIXEL_SPRITES.minigame;
    case 'GIFT_SPOT':
    case 'CHEST':
      return PIXEL_SPRITES.chest;
    default:
      return PIXEL_SPRITES.palm;
  }
}

/* ============================================================================
 * RENDERIZADOR DE LA ISLA TROPICAL FESTIVA EN PIXEL ART (352 × 224)
 * ============================================================================ */

const ART_W = 352;
const ART_H = 224;

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawRoundedPixelRect(ctx, x, y, w, h, r, color) {
  rect(ctx, x + r, y, w - r * 2, h, color);
  rect(ctx, x, y + r, w, h - r * 2, color);
  if (r > 1) {
    rect(ctx, x + 1, y + 1, w - 2, h - 2, color);
  }
}

function drawPalmTree(ctx, bx, by, sway = 0) {
  // Sombra
  rect(ctx, bx - 5, by + 1, 12, 3, 'rgba(20, 14, 36, 0.25)');
  // Tronco curvo pixelado
  for (let i = 0; i < 6; i++) {
    const tx = bx + Math.round(Math.sin(i * 0.45) * 1.6) + (i > 3 ? sway : 0);
    const ty = by - i * 4;
    rect(ctx, tx - 2, ty - 4, 5, 4, '#140e24');
    rect(ctx, tx - 1, ty - 4, 3, 4, i % 2 === 0 ? '#a66224' : '#8d4f1c');
    rect(ctx, tx - 1, ty - 4, 1, 4, '#c77f39');
  }

  const cx = bx + 1 + sway;
  const cy = by - 25;

  // Hojas principales
  const fronds = [
    [-13, -1, 12, 3, '#1f7a3e'],
    [-10, -5, 9, 3, '#2ba84a'],
    [2, -1, 12, 3, '#1f7a3e'],
    [1, -5, 9, 3, '#2ba84a'],
    [-7, 2, 7, 3, '#195e33'],
    [1, 2, 7, 3, '#195e33'],
    [-5, -7, 10, 3, '#57cc5a'],
    [-2, -9, 4, 2, '#80e57a']
  ];
  fronds.forEach(([ox, oy, w, h, col]) => {
    rect(ctx, cx + ox, cy + oy, w, h, col);
  });

  // Puntas caídas
  rect(ctx, cx - 14, cy + 1, 3, 3, '#195e33');
  rect(ctx, cx + 12, cy + 1, 3, 3, '#195e33');

  // Cocos
  rect(ctx, cx - 2, cy + 1, 2, 2, '#5c2f14');
  rect(ctx, cx + 1, cy + 2, 2, 2, '#5c2f14');
}

function drawTikiHut(ctx, x, y, tick) {
  // Sombra
  rect(ctx, x - 3, y + 20, 36, 4, 'rgba(20, 14, 36, 0.28)');
  // Base de madera
  rect(ctx, x + 2, y + 8, 26, 13, '#140e24');
  rect(ctx, x + 3, y + 9, 24, 11, '#7a4419');
  // Postes verticales
  for (let px = 4; px < 26; px += 4) {
    rect(ctx, x + px, y + 9, 1, 11, '#582f11');
  }
  // Puerta iluminada cálida
  rect(ctx, x + 11, y + 12, 8, 8, '#140e24');
  rect(ctx, x + 12, y + 13, 6, 7, tick % 2 === 0 ? '#ffd25a' : '#ffba3b');
  rect(ctx, x + 13, y + 14, 4, 3, '#fff3b0');
  // Ventanitas
  rect(ctx, x + 5, y + 12, 4, 4, '#ffd25a');
  rect(ctx, x + 21, y + 12, 4, 4, '#ffd25a');
  // Techo de paja piramidal
  rect(ctx, x + 10, y - 3, 10, 3, '#d99a32');
  rect(ctx, x + 6, y, 18, 3, '#e7b047');
  rect(ctx, x + 2, y + 3, 26, 3, '#c88424');
  rect(ctx, x - 1, y + 6, 32, 3, '#9c6018');
  rect(ctx, x + 1, y + 6, 28, 1, '#f4cf7a');
  // Guirnalda de luces de Nochevieja
  const bulbColors = ['#ff4d6d', '#ffe066', '#4ade80', '#38bdf8'];
  for (let i = 0; i < 6; i++) {
    const col = bulbColors[(i + tick) % bulbColors.length];
    rect(ctx, x + 2 + i * 5, y + 8, 2, 2, col);
  }
}

function drawTorch(ctx, x, y, tick) {
  rect(ctx, x, y + 4, 2, 7, '#5c3114');
  rect(ctx, x - 1, y + 3, 4, 2, '#140e24');
  const flicker = tick % 2;
  rect(ctx, x - 1, y - flicker, 4, 3 + flicker, '#f97316');
  rect(ctx, x, y + 1 - flicker, 2, 2, '#fde047');
  if (flicker === 1) {
    rect(ctx, x, y - 2, 1, 1, '#fff8c5');
  }
}

function drawWoodBridge(ctx, x, y, w, h, vertical = false) {
  rect(ctx, x, y, w, h, '#140e24');
  rect(ctx, x + 1, y + 1, w - 2, h - 2, '#8b4e22');
  if (vertical) {
    for (let py = y + 3; py < y + h - 2; py += 5) {
      rect(ctx, x + 1, py, w - 2, 1, '#4a260c');
      rect(ctx, x + 2, py + 1, w - 4, 2, '#b06932');
    }
  } else {
    for (let px = x + 3; px < x + w - 2; px += 5) {
      rect(ctx, px, y + 1, 1, h - 2, '#4a260c');
      rect(ctx, px + 1, y + 2, 2, h - 4, '#b06932');
    }
  }
}

function drawFlower(ctx, x, y, color) {
  rect(ctx, x, y, 2, 2, color);
  rect(ctx, x + 1, y, 1, 1, '#fff');
}

function drawStarfish(ctx, x, y) {
  rect(ctx, x + 1, y, 1, 3, '#fb7185');
  rect(ctx, x, y + 1, 3, 1, '#fb7185');
  rect(ctx, x + 1, y + 1, 1, 1, '#fecdd3');
}

function drawShell(ctx, x, y) {
  rect(ctx, x, y, 3, 2, '#ffe4e6');
  rect(ctx, x + 1, y + 2, 1, 1, '#fda4af');
}

export class IslandCanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    if (!canvas) {
      this.ctx = null;
      return;
    }
    this.canvas.width = ART_W;
    this.canvas.height = ART_H;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;

    this.running = false;
    this.timerId = null;
    this.tick = 0;
    this.celebration = false;
    this.finalRound = false;
    this.fireworks = [];

    this.waves = [
      { x: 18, y: 20 }, { x: 120, y: 12 }, { x: 240, y: 16 }, { x: 318, y: 24 },
      { x: 12, y: 108 }, { x: 326, y: 102 }, { x: 20, y: 188 }, { x: 308, y: 192 },
      { x: 94, y: 208 }, { x: 214, y: 204 }, { x: 162, y: 210 }, { x: 290, y: 52 },
      { x: 46, y: 158 }, { x: 298, y: 154 }, { x: 184, y: 14 }, { x: 52, y: 52 }
    ];

    this.flowers = [
      [88, 66, '#ff6b9d'], [98, 72, '#fde047'], [250, 68, '#ff6b9d'],
      [260, 78, '#7dd3fc'], [84, 152, '#fde047'], [102, 158, '#c084fc'],
      [246, 156, '#fde047'], [264, 148, '#fb7185'], [152, 58, '#fff'],
      [196, 56, '#fde047'], [148, 168, '#ff6b9d'], [208, 166, '#7dd3fc']
    ];
  }

  start() {
    if (!this.ctx || this.running) return;
    this.running = true;
    this.render();
    this.timerId = setInterval(() => {
      if (!this.running) return;
      this.tick += 1;
      this.stepFireworks();
      this.render();
    }, 170);
  }

  stop() {
    this.running = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  setCelebration(active) {
    this.celebration = Boolean(active);
    if (this.celebration) this.triggerFireworkBurst(4);
  }

  setFinalRound(active) {
    this.finalRound = Boolean(active);
  }

  triggerFireworkBurst(count = 3) {
    const spots = [
      [34, 30], [318, 30], [36, 192], [316, 192], [176, 22], [176, 200]
    ];
    const palettes = [
      ['#fff3b0', '#facc15', '#fb923c'],
      ['#e0f2fe', '#38bdf8', '#818cf8'],
      ['#ffe4e6', '#fb3b64', '#f472b6'],
      ['#dcfce7', '#4ade80', '#facc15']
    ];
    for (let i = 0; i < count; i++) {
      const [sx, sy] = spots[Math.floor(Math.random() * spots.length)];
      this.fireworks.push({
        x: sx + Math.round((Math.random() - 0.5) * 28),
        y: sy + Math.round((Math.random() - 0.5) * 18),
        age: 0,
        maxAge: 6,
        colors: palettes[Math.floor(Math.random() * palettes.length)]
      });
    }
  }

  stepFireworks() {
    const spawnChance = this.celebration ? 0.55 : this.finalRound ? 0.35 : 0.14;
    if (this.fireworks.length < (this.celebration ? 8 : 4) && Math.random() < spawnChance) {
      this.triggerFireworkBurst(1);
    }
    for (let i = this.fireworks.length - 1; i >= 0; i--) {
      this.fireworks[i].age += 1;
      if (this.fireworks[i].age > this.fireworks[i].maxAge) {
        this.fireworks.splice(i, 1);
      }
    }
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.tick;

    // 1. Océano profundo nocturno festivo (o más rojizo-atardecer sutil en Última Ronda)
    rect(ctx, 0, 0, ART_W, ART_H, this.finalRound ? '#152c57' : '#0b3a66');

    // Bandas horizontales de profundidad pixelada
    for (let y = 0; y < ART_H; y += 16) {
      if ((y / 16) % 2 === 0) {
        rect(ctx, 0, y, ART_W, 8, this.finalRound ? '#193566' : '#0d4475');
      }
    }

    // Estrellas reflejadas en el agua
    const waterTwinkle = [[24, 42], [328, 48], [26, 174], [324, 168], [82, 16], [268, 18], [76, 206], [272, 202]];
    waterTwinkle.forEach(([sx, sy], idx) => {
      if ((t + idx) % 3 === 0) {
        rect(ctx, sx, sy, 2, 2, '#9ee6ff');
      }
    });

    // Olas pixeladas animadas
    this.waves.forEach((w, idx) => {
      const ox = (w.x + ((t + idx * 2) % 6) * 2) % (ART_W - 14);
      const oy = w.y + ((t + idx) % 2);
      rect(ctx, ox, oy, 8, 1, '#3ca3d8');
      rect(ctx, ox + 2, oy - 1, 4, 1, '#8be0ff');
    });

    // 2. Halo de agua turquesa poco profunda
    drawRoundedPixelRect(ctx, 28, 22, 296, 180, 18, '#1775a4');
    drawRoundedPixelRect(ctx, 36, 28, 280, 168, 16, '#239ec4');

    // Espuma animada alrededor de la isla
    const foamPad = t % 2 === 0 ? 0 : 2;
    drawRoundedPixelRect(ctx, 44 - foamPad, 34 - foamPad, 264 + foamPad * 2, 156 + foamPad * 2, 14, '#c7f4ff');

    // 3. Playa de arena dorada pixelada
    drawRoundedPixelRect(ctx, 48, 38, 256, 148, 12, '#d19e49');
    drawRoundedPixelRect(ctx, 48, 36, 256, 146, 12, '#f3ce73');

    // Textura sutil en arena
    rect(ctx, 64, 52, 6, 2, '#e3b859');
    rect(ctx, 276, 56, 5, 2, '#e3b859');
    rect(ctx, 72, 164, 6, 2, '#e3b859');
    rect(ctx, 268, 162, 6, 2, '#e3b859');
    drawStarfish(ctx, 68, 134);
    drawShell(ctx, 278, 130);
    drawStarfish(ctx, 274, 84);

    // 4. Pradera central verde pixelada
    drawRoundedPixelRect(ctx, 70, 50, 212, 124, 10, '#2e8640');
    drawRoundedPixelRect(ctx, 72, 48, 208, 122, 10, '#44b352');
    drawRoundedPixelRect(ctx, 84, 58, 184, 102, 8, '#58c960');

    // Puentes / muelles cardinales hacia el borde del circuito
    drawWoodBridge(ctx, 162, 26, 28, 26, true);
    drawWoodBridge(ctx, 162, 172, 28, 26, true);
    drawWoodBridge(ctx, 30, 100, 42, 24, false);
    drawWoodBridge(ctx, 280, 100, 42, 24, false);

    // Flores pixeladas en la pradera
    this.flowers.forEach(([fx, fy, col]) => drawFlower(ctx, fx, fy, col));

    // 5. Decoraciones tropicales alrededor del HUD central
    const sway = t % 4 < 2 ? 0 : 1;
    drawPalmTree(ctx, 68, 72, sway);
    drawPalmTree(ctx, 282, 74, -sway);
    drawPalmTree(ctx, 66, 168, -sway);
    drawPalmTree(ctx, 284, 166, sway);

    // Cabaña tiki festiva arriba en la pradera y antorchas
    drawTikiHut(ctx, 160, 40, t);
    drawTorch(ctx, 120, 62, t);
    drawTorch(ctx, 232, 62, t + 1);
    drawTorch(ctx, 120, 152, t + 1);
    drawTorch(ctx, 232, 152, t);

    // 6. Barquitos pixelados navegando en las esquinas
    const boatY = 12 + (t % 2);
    rect(ctx, 16, boatY + 4, 12, 4, '#6e3a16');
    rect(ctx, 18, boatY + 6, 8, 2, '#924f22');
    rect(ctx, 21, boatY - 2, 1, 6, '#140e24');
    rect(ctx, 22, boatY - 1, 4, 4, '#fff8dc');

    // 7. Fuegos artificiales pixelados de Nochevieja
    this.fireworks.forEach((fw) => {
      const r = fw.age * 3;
      const [cCore, cMid, cOuter] = fw.colors;
      if (fw.age === 0) {
        rect(ctx, fw.x - 1, fw.y - 1, 2, 2, '#fff');
        return;
      }
      const dirs = [
        [1, 0], [-1, 0], [0, 1], [0, -1],
        [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]
      ];
      dirs.forEach(([dx, dy]) => {
        const px = fw.x + Math.round(dx * r);
        const py = fw.y + Math.round(dy * r);
        rect(ctx, px - 1, py - 1, 2, 2, fw.age < 3 ? cCore : fw.age < 5 ? cMid : cOuter);
      });
      if (fw.age < 4) {
        rect(ctx, fw.x - 1, fw.y - 1, 2, 2, cCore);
      }
    });
  }
}
