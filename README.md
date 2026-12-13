# 🥂 Carrera hacia 2027

Juego multidispositivo en tiempo real para celebrar la **Nochevieja en casa**, pensado para proyectar en la televisión (`tv.html`) mientras cada invitado participa desde su móvil (`index.html`), sin necesidad de servidor ni *bundler* (100% estático en **GitHub Pages** + **Firebase Realtime Database**).

## 📺 Cómo jugar

1. **En la TV / Ordenador:** Abre `tv.html`. Se creará automáticamente una sala de 4 letras y un código QR dinámico. Desde el Lobby o la barra de control puedes **cambiar el código de sala** (para personalizarlo o reiniciar con uno nuevo) y **expulsar jugadores** inactivos o duplicados en cualquier momento.
2. **Configura los regalos físicos:** En el Lobby de la TV elige cuántas cajas físicas hay sobre la mesa (por defecto `8`, de `Caja #1` a `Caja #8`).
3. **En los móviles:** Los invitados escanean el QR (el código de sala se rellena automáticamente). Solo eligen su nombre y su emoji. Los invitados rezagados pueden escanear el QR pequeño de la esquina en cualquier momento.
4. **¡A correr hacia 2027! (40 casillas en zigzag 5×8):**
   - **Casilla Azul (Normal):** Pasa el turno.
   - **Casilla Dorada (Cofre):** Eliges y abres una caja libre de la mesa (si ya no quedan cajas libres, funciona como **Robo**).
   - **Casilla Roja (Robo):** Robas un regalo desbloqueado a otro jugador. Al alcanzar **2 robos**, el regalo queda **bloqueado permanentemente 🔒** para su tercer dueño.
   - **Casilla Morada (Evento):** Carta sorpresa aleatoria de Nochevieja con efecto inmediato.
   - **Casilla Verde (Minijuego):** Competición simultánea medida en local con `performance.now()` entre **7 minijuegos** (*Cronómetro Ciego 7.00s*, *Descorchar el Cava*, *Reflejos de Campanadas*, *Votación del Grupo*, *Caza las 12 Uvas*, *Trivia Relámpago* y *Brindis Perfecto*). Cada jugador acumula sus victorias y al llegar a **3 victorias en minijuegos** consigue un **regalo** (abre un cofre libre o roba un regalo desbloqueado).
   - **Meta 2027 (Casilla 40):** El primero en llegar cierra la partida, obtiene un **intercambio final libre (incluso sobre regalos 🔒)** y muestra el podio con el reparto definitivo.

## ✏️ Personalizar regalos, eventos y preguntas

Edita directamente [`game-data.js`](./game-data.js) antes de la fiesta:
- `BOARD_TILES`: Recorrido de 40 casillas (índices `0` a `39`, 5 filas × 8 columnas).
- `GIFT_CATALOG`: Nombres o pistas de las cajas (`Caja #1`..`Caja #20`).
- `EVENTS`: Cartas de evento moradas y sus efectos.
- `VOTING_PROMPTS`: Preguntas para la Votación del Grupo.
- `TRIVIA_QUESTIONS`: Preguntas de cultura general y Nochevieja para *Trivia Relámpago*.
- `MINIGAME_META` y `MINIGAME_WINS_FOR_GIFT`: Configuración de los 7 minijuegos y victorias necesarias para ganar regalo (`3`).
- `AVATAR_EMOJIS`: Emojis seleccionables desde el móvil.

## 📁 Estructura de archivos

- `tv.html`, `tv.css`, `tv.js`: Pantalla anfitrión panorámica 16:9, tablero zigzag de 40 casillas (5×8), inventario de regalos, QR dinámico, cambio de código de sala, expulsión de jugadores y barra plegable de emergencia.
- `index.html`, `mobile.css`, `mobile.js`: Mando vertical *mobile-first*, autocompletado por `?room=XXXX`, reconexión con `localStorage`, vibración háptica y 7 minijuegos locales.
- `styles.css`: Sistema visual Nochevieja compartida (azul medianoche, dorado champán y acentos neón).
- `audio.js`: Efectos sintetizados con Web Audio API + botón de silencio.
- `game-data.js`: Datos editables de la partida.
- `firebase-config.js`: SDK Modular de Firebase v10+ desde CDN oficial (`gstatic.com`) + soporte `?demo=1` para pruebas locales multi-pestaña.
- `database.rules.json` y `firebase.json`: Reglas de seguridad limitadas estrictamente a `/rooms/$roomCode`.