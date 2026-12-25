/**
 * ============================================================================
 * CARRERA HACIA 2027 — DATOS EDITABLES DE LA PARTIDA
 * ============================================================================
 * Edita este archivo antes de la fiesta para personalizar:
 *   - Los nombres o pistas de las cajas de regalo físicas (GIFT_CATALOG)
 *   - Las cartas de evento sorpresa (EVENTS)
 *   - Las preguntas de votación del grupo (VOTING_PROMPTS)
 *   - Las preguntas de Trivia Relámpago (TRIVIA_QUESTIONS)
 *   - Los emojis disponibles para los invitados (AVATAR_EMOJIS)
 *
 * No hace falta recompilar nada: guarda el archivo, súbelo y recarga la TV.
 * ============================================================================
 */

export const MAX_GIFTS = 20;
export const DEFAULT_GIFT_COUNT = 8;
export const MAX_STEALS_BEFORE_LOCK = 2; // Con 2 robos queda bloqueado (🔒) para el 3er dueño
export const MINIGAME_WINS_FOR_GIFT = 3; // Cada 3 victorias en minijuegos se consigue un regalo (cofre libre o robo)

/**
 * Tipos de casilla del tablero circular (32 casillas: índices 0 a 31).
 * El Cofre Móvil (GIFT_SPOT) se coloca dinámicamente sobre UNA sola casilla
 * (`giftTileIndex`) y salta al azar cada vez que alguien pasa o cae en ella.
 */
export const TILE_TYPES = {
  START: {
    key: 'START',
    name: 'Puerto 2027',
    badge: 'Puerto',
    colorClass: 'tile-start',
    description: '¡Puerto central de la Isla Pixel Party!'
  },
  NORMAL: {
    key: 'NORMAL',
    name: 'Playa Tropical',
    badge: 'Playa',
    colorClass: 'tile-normal',
    description: 'Brisa marina y descanso. Pasa el turno.'
  },
  GIFT_SPOT: {
    key: 'GIFT_SPOT',
    name: 'Cofre Móvil',
    badge: 'Regalo',
    colorClass: 'tile-gift-spot',
    description: '¡Al pasar o caer aquí abres una caja libre y el cofre salta al azar!'
  },
  CHEST: {
    key: 'CHEST',
    name: 'Cofre del Tesoro',
    badge: 'Cofre',
    colorClass: 'tile-gift-spot',
    description: '¡Elige una caja libre de la mesa y ábrela en directo!'
  },
  STEAL: {
    key: 'STEAL',
    name: 'Cala Pirata',
    badge: 'Robo',
    colorClass: 'tile-steal',
    description: '¡Roba un regalo desbloqueado a otro jugador!'
  },
  EVENT: {
    key: 'EVENT',
    name: 'Tótem Tiki',
    badge: 'Evento',
    colorClass: 'tile-event',
    description: 'Se activa una carta sorpresa de la isla.'
  },
  MINIGAME: {
    key: 'MINIGAME',
    name: 'Arena Arcade',
    badge: 'Minijuego',
    colorClass: 'tile-minigame',
    description: 'Todos compiten en el móvil. ¡Cada 3 victorias consigues un regalo!'
  }
};

/**
 * Circuito circular de 32 casillas (perímetro de 11 columnas × 7 filas):
 *   Arriba (izq -> der):    0..10  (fila 0, cols 0..10)
 *   Derecha (arr -> aba):  11..15  (filas 1..5, col 10)
 *   Abajo (der -> izq):    16..26  (fila 6, cols 10..0)
 *   Izquierda (aba -> arr):27..31  (filas 5..1, col 0)
 */
export const BOARD_TILES = [
  { index: 0,  type: 'START',    label: 'Puerto 2027',  icon: '⚓' },
  { index: 1,  type: 'NORMAL',   label: 'Playa Coral',  icon: '🏝️' },
  { index: 2,  type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 3,  type: 'EVENT',    label: 'Tótem Tiki',   icon: '🗿' },
  { index: 4,  type: 'STEAL',    label: 'Cala Pirata',  icon: '🏴‍☠️' },
  { index: 5,  type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 6,  type: 'NORMAL',   label: 'Palmera Real', icon: '🌴' },
  { index: 7,  type: 'EVENT',    label: 'Tótem Tiki',   icon: '🗿' },
  { index: 8,  type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 9,  type: 'STEAL',    label: 'Cala Pirata',  icon: '🏴‍☠️' },
  { index: 10, type: 'NORMAL',   label: 'Laguna Azul',  icon: '🌊' },

  { index: 11, type: 'EVENT',    label: 'Tótem Tiki',   icon: '🗿' },
  { index: 12, type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 13, type: 'NORMAL',   label: 'Muelle Este',  icon: '🛶' },
  { index: 14, type: 'STEAL',    label: 'Cala Pirata',  icon: '🏴‍☠️' },
  { index: 15, type: 'MINIGAME', label: 'Arcade', icon: '🎮' },

  { index: 16, type: 'EVENT',    label: 'Tótem Tiki',   icon: '🗿' },
  { index: 17, type: 'NORMAL',   label: 'Arrecife',     icon: '🐚' },
  { index: 18, type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 19, type: 'STEAL',    label: 'Cala Pirata',  icon: '🏴‍☠️' },
  { index: 20, type: 'EVENT',    label: 'Tótem Tiki',   icon: '🗿' },
  { index: 21, type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 22, type: 'NORMAL',   label: 'Duna Dorada',  icon: '☀️' },
  { index: 23, type: 'STEAL',    label: 'Cala Pirata',  icon: '🏴‍☠️' },
  { index: 24, type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 25, type: 'EVENT',    label: 'Tótem Tiki',   icon: '🗿' },
  { index: 26, type: 'NORMAL',   label: 'Isla Coco',    icon: '🥥' },

  { index: 27, type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 28, type: 'STEAL',    label: 'Cala Pirata',  icon: '🏴‍☠️' },
  { index: 29, type: 'EVENT',    label: 'Tótem Tiki',   icon: '🗿' },
  { index: 30, type: 'MINIGAME', label: 'Arcade', icon: '🎮' },
  { index: 31, type: 'STEAL',    label: 'Faro Pirata',  icon: '🏴‍☠️' }
];

/**
 * Catálogo de paquetes físicos en la mesa (hasta 20 configurables desde el Lobby).
 * Puedes editar `subtitle` si quieres poner pistas divertidas o el color del lazo.
 */
export const GIFT_CATALOG = [
  { id: 1,  label: 'Caja #1',  icon: '🎁', subtitle: 'Paquete Misterioso 1' },
  { id: 2,  label: 'Caja #2',  icon: '🎀', subtitle: 'Paquete Misterioso 2' },
  { id: 3,  label: 'Caja #3',  icon: '🪩', subtitle: 'Paquete Misterioso 3' },
  { id: 4,  label: 'Caja #4',  icon: '🍾', subtitle: 'Paquete Misterioso 4' },
  { id: 5,  label: 'Caja #5',  icon: '🌟', subtitle: 'Paquete Misterioso 5' },
  { id: 6,  label: 'Caja #6',  icon: '🎊', subtitle: 'Paquete Misterioso 6' },
  { id: 7,  label: 'Caja #7',  icon: '🧧', subtitle: 'Paquete Misterioso 7' },
  { id: 8,  label: 'Caja #8',  icon: '👑', subtitle: 'Paquete Misterioso 8' },
  { id: 9,  label: 'Caja #9',  icon: '💎', subtitle: 'Paquete Misterioso 9' },
  { id: 10, label: 'Caja #10', icon: '🥂', subtitle: 'Paquete Misterioso 10' },
  { id: 11, label: 'Caja #11', icon: '🎆', subtitle: 'Paquete Misterioso 11' },
  { id: 12, label: 'Caja #12', icon: '🍇', subtitle: 'Paquete Misterioso 12' },
  { id: 13, label: 'Caja #13', icon: '🎩', subtitle: 'Paquete Misterioso 13' },
  { id: 14, label: 'Caja #14', icon: '🕯️', subtitle: 'Paquete Misterioso 14' },
  { id: 15, label: 'Caja #15', icon: '🧸', subtitle: 'Paquete Misterioso 15' },
  { id: 16, label: 'Caja #16', icon: '🍫', subtitle: 'Paquete Misterioso 16' },
  { id: 17, label: 'Caja #17', icon: '🎭', subtitle: 'Paquete Misterioso 17' },
  { id: 18, label: 'Caja #18', icon: '🎺', subtitle: 'Paquete Misterioso 18' },
  { id: 19, label: 'Caja #19', icon: '🔮', subtitle: 'Paquete Misterioso 19' },
  { id: 20, label: 'Caja #20', icon: '🏆', subtitle: 'Paquete Misterioso 20' }
];

/**
 * Cartas de Evento (Tótem Tiki).
 * Cada evento incluye un efecto ejecutable automático en el circuito circular.
 * Tipos de efecto soportados:
 *   - MOVE_FORWARD (amount)
 *   - MOVE_BACKWARD (amount)
 *   - EXTRA_TURN
 *   - TELEPORT_NEAR_GIFT
 *   - MOVE_GIFT_TILE
 *   - BONUS_STAR
 *   - SWAP_RANDOM_PLAYER
 *   - ALL_FORWARD_1
 *   - FORCE_MINIGAME
 *   - FREE_CHEST_OR_STEAL
 *   - GIFT_ROTATION_RIGHT
 */
export const EVENTS = [
  {
    id: 'ev_mapa_tesoro',
    icon: '🗺️',
    title: 'Mapa del Tesoro',
    description: '¡Atajo secreto! Te teletransportas 2 casillas antes del Cofre Móvil.',
    effectType: 'TELEPORT_NEAR_GIFT',
    amount: 0
  },
  {
    id: 'ev_brisa_tropical',
    icon: '💨',
    title: 'Brisa Tropical',
    description: '¡Un golpe de viento mueve el Cofre Móvil a otra casilla al azar!',
    effectType: 'MOVE_GIFT_TILE',
    amount: 0
  },
  {
    id: 'ev_estrella_mar',
    icon: '⭐',
    title: 'Estrella de Mar Dorada',
    description: '¡Suerte isleña! Ganas +1 estrella de minijuego (con 3 consigues regalo).',
    effectType: 'BONUS_STAR',
    amount: 1
  },
  {
    id: 'ev_cambio_hamaca',
    icon: '🏝️',
    title: 'Cambio de Hamaca',
    description: '¡Al agua! Intercambias tu casilla con otro jugador elegido al azar.',
    effectType: 'SWAP_RANDOM_PLAYER',
    amount: 0
  },
  {
    id: 'ev_turbo_cava',
    icon: '🍾',
    title: 'Propulsión de Champán',
    description: '¡Descorchas en la playa! Avanzas 3 casillas (puedes pillar el Cofre).',
    effectType: 'MOVE_FORWARD',
    amount: 3
  },
  {
    id: 'ev_uvas_atrancadas',
    icon: '🍇',
    title: '¡Atasco con las 12 Uvas!',
    description: 'Te despistas contando cuartos. Retrocedes 2 casillas.',
    effectType: 'MOVE_BACKWARD',
    amount: 2
  },
  {
    id: 'ev_doble_brindis',
    icon: '🥂',
    title: 'Doble Brindis',
    description: '¡La noche es joven! Tiras el dado otra vez al instante.',
    effectType: 'EXTRA_TURN',
    amount: 0
  },
  {
    id: 'ev_ola_2027',
    icon: '🌊',
    title: 'Ola de Medianoche',
    description: '¡Marea festiva! Todo el mundo avanza 1 casilla por la isla.',
    effectType: 'ALL_FORWARD_1',
    amount: 1
  },
  {
    id: 'ev_duelo_sorpresa',
    icon: '⚡',
    title: 'Duelo de Cotillón',
    description: '¡Nadie descansa! Se lanza un Minijuego grupal inmediato.',
    effectType: 'FORCE_MINIGAME',
    amount: 0
  },
  {
    id: 'ev_regalo_caido',
    icon: '🎁',
    title: 'Botella con Mensaje',
    description: '¡Premio directo! Abres una caja libre (o robas si no quedan).',
    effectType: 'FREE_CHEST_OR_STEAL',
    amount: 0
  },
  {
    id: 'ev_zapatos_baile',
    icon: '🪩',
    title: 'Fiesta en el Chiringuito',
    description: '¡Temazo retro! Avanzas 2 casillas bailando por la arena.',
    effectType: 'MOVE_FORWARD',
    amount: 2
  },
  {
    id: 'ev_hielo_copa',
    icon: '🧊',
    title: 'Se acabó el hielo',
    description: 'Vuelves al puerto a por hielo y retrocedes 3 casillas.',
    effectType: 'MOVE_BACKWARD',
    amount: 3
  },
  {
    id: 'ev_amigo_invisible',
    icon: '🌀',
    title: 'Torbellino de Regalos',
    description: 'Cada regalo NO bloqueado rota una posición al siguiente dueño con regalo.',
    effectType: 'GIFT_ROTATION_RIGHT',
    amount: 0
  },
  {
    id: 'ev_confeti_dorado',
    icon: '🎊',
    title: 'Lluvia de Confeti',
    description: 'La corriente te empuja: avanzas 4 casillas de golpe.',
    effectType: 'MOVE_FORWARD',
    amount: 4
  },
  {
    id: 'ev_coco_loco',
    icon: '🥥',
    title: '¡Cocotazo!',
    description: 'Te cae un coco de la palmera y retrocedes 1 casilla.',
    effectType: 'MOVE_BACKWARD',
    amount: 1
  },
  {
    id: 'ev_barco_expres',
    icon: '🛶',
    title: 'Canoa Exprés',
    description: '¡Rema rápido! Consigues un turno extra inmediato.',
    effectType: 'EXTRA_TURN',
    amount: 0
  },
  {
    id: 'ev_estrella_fugaz',
    icon: '🌟',
    title: 'Estrella Fugaz sobre el Mar',
    description: 'Pides un deseo de 2027 y recibes +1 estrella de minijuego.',
    effectType: 'BONUS_STAR',
    amount: 1
  },
  {
    id: 'ev_viento_sur',
    icon: '🧭',
    title: 'Cambio de Rumbo',
    description: 'El Cofre Móvil desaparece en la espuma y reaparece en otro sitio.',
    effectType: 'MOVE_GIFT_TILE',
    amount: 0
  }
];

/**
 * Preguntas para el minijuego "Votación del Grupo" (GROUP_VOTE).
 * Todos votan en secreto en su móvil; el más votado suma una victoria en minijuegos.
 */
export const VOTING_PROMPTS = [
  '¿Quién es más probable que se atragante con la quinta uva?',
  '¿Quién va a prometer ir al gimnasio en enero y dejarlo en febrero?',
  '¿Quién acabará cantando a gritos a las 4 de la mañana?',
  '¿Quién tiene más papeletas para perder las llaves antes de volver a casa?',
  '¿Quién hará la foto más borrosa de toda la Nochevieja?',
  '¿Quién será el primero en quedarse dormido en el sofá?',
  '¿Quién enviará el mensaje más largo de "Feliz 2027" por WhatsApp?',
  '¿Quién lleva el mejor outfit de esta noche?',
  '¿Quién abriría todos los regalos sin esperar a su turno si pudiera?',
  '¿Quién sobrevivirá mejor a una isla desierta usando solo cotillón?',
  '¿Quién dirá "el año que viene me acuesto pronto" y será mentira?',
  '¿Quién es la mente más peligrosa robando regalos hoy?',
  '¿Quién llorará de risa antes de que acabe la partida?',
  '¿Quién pondrá la mejor música si le dejan el altavoz?',
  '¿Quién hará la mejor imitación de presentador de las Campanadas?',
  '¿Quién llegará más tarde a la comida de Año Nuevo?',
  '¿Quién tendrá la resaca más legendaria mañana 1 de enero?',
  '¿Quién merece llevarse el mejor regalo de la mesa por puro carisma?',
  '¿Quién revisa el móvil cada 30 segundos esperando un mensaje?',
  '¿Quién empezará el 2027 bailando sin parar?'
];

/**
 * Preguntas para el minijuego "Trivia Relámpago" (TRIVIA_FLASH).
 * Cada elemento tiene id, prompt, 4 opciones y correctIndex (0..3).
 */
export const TRIVIA_QUESTIONS = [
  {
    id: 'triv_01',
    prompt: '¿Cuántas uvas se comen tradicionalmente en España durante las Campanadas?',
    options: ['10 uvas', '12 uvas', '15 uvas', '24 uvas'],
    correctIndex: 1
  },
  {
    id: 'triv_02',
    prompt: '¿En qué famosa plaza de Madrid se celebran las Campanadas más televisadas de España?',
    options: ['Puerta del Sol', 'Plaza Mayor', 'Plaza de Cibeles', 'Plaza de España'],
    correctIndex: 0
  },
  {
    id: 'triv_03',
    prompt: '¿Qué sonido anuncia justo antes de medianoche que las 12 Campanadas van a empezar?',
    options: ['Las sirenas', 'Los cuartos', 'Los truenos', 'Los redobles'],
    correctIndex: 1
  },
  {
    id: 'triv_04',
    prompt: '¿De qué color es la prenda interior que según la tradición trae buena suerte en Nochevieja?',
    options: ['Azul', 'Verde', 'Rojo', 'Morado'],
    correctIndex: 2
  },
  {
    id: 'triv_05',
    prompt: '¿Qué famoso objeto desciende en Times Square (Nueva York) en la cuenta atrás de Año Nuevo?',
    options: ['Una campana gigante', 'Una bola luminosa', 'Un reloj de arena', 'Una estrella fugaz'],
    correctIndex: 1
  },
  {
    id: 'triv_06',
    prompt: '¿Qué plato tradicional comen en Italia en Nochevieja para atraer la prosperidad?',
    options: ['Lentejas', 'Paella', 'Tacos', 'Fondue'],
    correctIndex: 0
  },
  {
    id: 'triv_07',
    prompt: '¿Cuál de estos países es uno de los primeros del mundo en recibir el Año Nuevo?',
    options: ['Argentina', 'Portugal', 'Kiribati', 'Canadá'],
    correctIndex: 2
  },
  {
    id: 'triv_08',
    prompt: '¿Cuántos días tiene el año 2027?',
    options: ['364 días', '365 días', '366 días', '360 días'],
    correctIndex: 1
  },
  {
    id: 'triv_09',
    prompt: '¿Qué canción escocesa tradicional se canta al dar la medianoche en países anglosajones?',
    options: ['Jingle Bells', 'Happy Birthday', 'Auld Lang Syne', 'We Will Rock You'],
    correctIndex: 2
  },
  {
    id: 'triv_10',
    prompt: '¿En qué ciudad se celebra el famoso Concierto de Año Nuevo cada 1 de enero?',
    options: ['París', 'Viena', 'Roma', 'Praga'],
    correctIndex: 1
  },
  {
    id: 'triv_11',
    prompt: '¿Qué bebida espumosa con Denominación de Origen española es la reina de los brindis?',
    options: ['Sidra asturiana', 'Cava', 'Sangría', 'Horchata'],
    correctIndex: 1
  },
  {
    id: 'triv_12',
    prompt: 'Según la costumbre popular, ¿con qué pie conviene entrar al Año Nuevo para tener suerte?',
    options: ['Con el pie izquierdo', 'Con el pie derecho', 'Saltando con los dos', 'De puntillas'],
    correctIndex: 1
  },
  {
    id: 'triv_13',
    prompt: '¿Qué mes recibe su nombre de Jano, el dios romano de los comienzos y las puertas?',
    options: ['Diciembre', 'Febrero', 'Enero', 'Marzo'],
    correctIndex: 2
  },
  {
    id: 'triv_14',
    prompt: '¿Qué se suele meter dentro de la copa de cava al brindar para atraer la buena fortuna?',
    options: ['Una moneda de cobre', 'Un anillo de oro', 'Una hoja de laurel', 'Un grano de café'],
    correctIndex: 1
  },
  {
    id: 'triv_15',
    prompt: 'En Japón, ¿cuántas campanadas tocan los templos budistas en Nochevieja (Joya no Kane)?',
    options: ['12 campanadas', '24 campanadas', '50 campanadas', '108 campanadas'],
    correctIndex: 3
  },
  {
    id: 'triv_16',
    prompt: '¿En qué país es tradición romper platos viejos en la puerta de los amigos para desear suerte?',
    options: ['Dinamarca', 'México', 'Egipto', 'Suiza'],
    correctIndex: 0
  },
  {
    id: 'triv_17',
    prompt: '¿Qué fruta seca protagoniza la tradición portuguesa de los 12 deseos en Nochevieja?',
    options: ['Dátiles', 'Pasas', 'Higos', 'Cerezas'],
    correctIndex: 1
  },
  {
    id: 'triv_18',
    prompt: '¿Cuál es el planeta más grande de nuestro Sistema Solar?',
    options: ['Saturno', 'Marte', 'Júpiter', 'Neptuno'],
    correctIndex: 2
  },
  {
    id: 'triv_19',
    prompt: '¿Cuántos segundos hay exactamente en una hora entera de fiesta?',
    options: ['600 segundos', '1.800 segundos', '3.600 segundos', '7.200 segundos'],
    correctIndex: 2
  },
  {
    id: 'triv_20',
    prompt: '¿Qué día de la semana cae el 1 de enero de 2027?',
    options: ['Miércoles', 'Jueves', 'Viernes', 'Sábado'],
    correctIndex: 2
  }
];

/**
 * Metadatos de los 7 minijuegos simultáneos.
 */
export const MINIGAME_META = {
  BLIND_TIMER: {
    id: 'BLIND_TIMER',
    title: 'Cronómetro Ciego',
    icon: '⏱️',
    shortRule: 'El reloj desaparece a los 2.0s. ¡Pulsa PARAR lo más cerca posible de 7.000s!',
    timeoutMs: 16000
  },
  CAVA_TAP: {
    id: 'CAVA_TAP',
    title: 'Descorchar el Cava',
    icon: '🍾',
    shortRule: '¡Agita la botella pulsando el botón sin parar durante 8 segundos!',
    durationMs: 8000,
    timeoutMs: 12000
  },
  BELL_REFLEX: {
    id: 'BELL_REFLEX',
    title: 'Reflejos de Campanadas',
    icon: '🔔',
    shortRule: 'Espera en rojo ("Cuartos...") y pulsa en cuanto cambie a dorado ("¡CAMPANADA!").',
    timeoutMs: 13000
  },
  GROUP_VOTE: {
    id: 'GROUP_VOTE',
    title: 'Votación del Grupo',
    icon: '🗳️',
    shortRule: 'Vota en secreto en tu móvil. ¡La persona más votada gana el minijuego!',
    timeoutMs: 22000
  },
  GRAPES_HUNT: {
    id: 'GRAPES_HUNT',
    title: 'Caza las 12 Uvas',
    icon: '🍇',
    shortRule: 'Toca las 12 uvas en tu pantalla lo más rápido posible.',
    targetCount: 12,
    timeoutMs: 18000
  },
  TRIVIA_FLASH: {
    id: 'TRIVIA_FLASH',
    title: 'Trivia Relámpago',
    icon: '⚡',
    shortRule: 'Responde bien a la pregunta de Nochevieja más rápido que nadie.',
    timeoutMs: 16000
  },
  TOAST_BALANCE: {
    id: 'TOAST_BALANCE',
    title: 'Brindis Perfecto',
    icon: '🥂',
    shortRule: 'Detén la copa justo en el centro dorado (50.0%) de la barra.',
    timeoutMs: 14000
  }
};

/**
 * Emojis de avatar entre los que pueden elegir los jugadores en el móvil.
 */
export const AVATAR_EMOJIS = [
  '🥳', '🦊', '🐯', '🦁', '🐸', '🐙',
  '🦄', '🐼', '🐨', '🐧', '🦉', '🐲',
  '🥂', '🍾', '🎆', '🪩', '👑', '💎',
  '🚀', '⚡', '🎸', '🎭', '🍕', '🍇'
];
