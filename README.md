# 🏝️ Carrera hacia 2027 — Isla Pixel Party

Juego multidispositivo en tiempo real con estética **Pixel Art 16-bit (Isla Tropical Festiva)** y dinámica estilo **Mario Party** para celebrar la **Nochevieja en casa**, pensado para proyectar en la televisión (`tv.html`) mientras cada invitado participa desde su móvil (`index.html`), 100% estático en **GitHub Pages** + **Firebase Realtime Database**.

## 📺 Cómo jugar

1. **En la TV / Ordenador:** Abre `tv.html`. Se creará automáticamente una sala de 4 letras y un código QR dinámico. Puedes **cambiar el código de sala** en caliente (aleatorio o personalizado), copiar el enlace o retirar jugadores con `✕`.
2. **Configura los regalos físicos:** En el Lobby de la TV elige cuántas cajas físicas hay sobre la mesa (por defecto `8`, de `Caja #1` a `Caja #8`).
3. **En los móviles:** Los invitados escanean el QR (el código de sala se rellena automáticamente). Solo eligen su nombre y su avatar. Los invitados rezagados pueden escanear el QR pequeño de la esquina en cualquier momento.
4. **¡A girar por la Isla Pixel Party!:**
   - **Circuito circular (32 casillas):** No hay casilla final; los jugadores dan vueltas al perímetro de la isla (`11×7`) con mar animado, palmeras, cabaña tiki, antorchas y fuegos artificiales pixel art.
   - **1 Cofre Móvil único:** Solo hay una casilla de regalo activa en todo el tablero. Al **pasar por encima o caer en ella**, abres una caja libre de la mesa y el Cofre salta inmediatamente al azar a otra casilla del circuito.
   - **Cala Pirata (Robo):** Robas un regalo desbloqueado a otro jugador. Al alcanzar **2 robos**, el regalo queda **bloqueado permanentemente 🔒** para su tercer dueño.
   - **Tótem Tiki (Evento):** Carta sorpresa circular (*Mapa del Tesoro*, *Brisa Tropical*, *Estrella de Mar*, *Cambio de Hamaca*, *Torbellino de Regalos*, etc.).
   - **Arena Arcade (15 Minijuegos):** Competición simultánea medida en local con `performance.now()`: *Cronómetro Ciego (7.00s)*, *Descorchar el Cava*, *Reflejos de Campanadas*, *Votación del Grupo*, *Caza las 12 Uvas*, *Trivia Relámpago*, *Brindis Perfecto*, *La Bomba del Año Viejo*, *Adivina el Número*, *Color Trampa (Stroop)*, *Fábrica de Propósitos*, *El Impostor de la Cena*, *Simón de Fuegos*, *Cálculo Exprés* y *Estatuas de la Pista*. **Cada 3 victorias (`⭐ 3/3`) consigues un regalo** (cofre libre o robo).
   - **🔥 Última Ronda de Robos y Podio:** Cuando se abre el último regalo libre de la mesa, desaparece el Cofre Móvil y se juega **1 última ronda completa de robos** (en la que cualquier victoria en minijuego da un robo directo) antes de cerrar en el Podio Final.

## ✏️ Personalizar datos

Edita directamente [`game-data.js`](./game-data.js) antes de la fiesta:
- `GIFT_CATALOG`: Nombres o pistas de las cajas (`Caja #1`..`Caja #20`).
- `BOARD_TILES`: Las 32 casillas del circuito circular de la isla.
- `EVENTS`: Cartas sorpresa del Tótem Tiki.
- `VOTING_PROMPTS`, `TRIVIA_QUESTIONS`, `ESTIMATION_QUESTIONS`, `RESOLUTION_PROMPTS` e `IMPOSTOR_PAIRS`: Preguntas, frases y pares de palabras de los minijuegos.
- `AVATAR_EMOJIS`: Emojis seleccionables desde el móvil.

## 📁 Estructura de archivos

- `island-art.js`: Sprites SVG pixel-art nítidos (`16×16`) y renderizador animado `<canvas>` de la Isla Tropical Festiva (`352×224` escalado nearest-neighbor).
- `tv.html`, `tv.css`, `tv.js`: Pantalla anfitrión panorámica 16:9, circuito circular `11×7`, Cofre Móvil, Última Ronda de Robos, inventario de regalos, cambio de sala, expulsión de jugadores y barra de emergencia.
- `index.html`, `mobile.css`, `mobile.js`: Mando vertical *mobile-first* pixel art, distancia en vivo al Cofre Móvil, estrellas `⭐ X/3`, banner de Última Ronda, autocompletado por `?room=XXXX`, reconexión `localStorage`, vibración háptica y 7 minijuegos locales.
- `styles.css`: Sistema visual Pixel Art 16-bit (*Press Start 2P* + *Pixelify Sans*, paleta tropical nocturna, botones arcade).
- `audio.js`: Efectos chiptune 8-bit sintetizados con Web Audio API (incluye teletransporte de cofre y alarma de Última Ronda).
- `game-data.js`: Datos editables de la partida.
- `firebase-config.js`, `database.rules.json`, `firebase.json`: Firebase Modular SDK v10+ desde `gstatic.com` + soporte `?demo=1` local multi-pestaña y reglas restringidas a `/rooms/$roomCode`.