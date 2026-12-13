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
 * Tipos de casilla del tablero (40 casillas en total: índices 0 a 39).
 * Colores y etiquetas usadas tanto en la TV como en el móvil.
 */
export const TILE_TYPES = {
  START: {
    key: 'START',
    name: 'Salida: 31 Dic',
    badge: 'Salida',
    colorClass: 'tile-start',
    description: '¡Empieza la última carrera del año hacia 2027!'
  },
  NORMAL: {
    key: 'NORMAL',
    name: 'Nochevieja',
    badge: 'Normal',
    colorClass: 'tile-normal',
    description: 'Brindis tranquilo. Pasa el turno al siguiente jugador.'
  },
  CHEST: {
    key: 'CHEST',
    name: 'Cofre de Regalo',
    badge: 'Cofre',
    colorClass: 'tile-chest',
    description: '¡Elige una caja libre de la mesa y ábrela en directo!'
  },
  STEAL: {
    key: 'STEAL',
    name: '¡Robo Festivo!',
    badge: 'Robo',
    colorClass: 'tile-steal',
    description: 'Roba un regalo desbloqueado a cualquier otro jugador.'
  },
  EVENT: {
    key: 'EVENT',
    name: 'Evento Sorpresa',
    badge: 'Evento',
    colorClass: 'tile-event',
    description: 'Se roba una carta aleatoria de Nochevieja.'
  },
  MINIGAME: {
    key: 'MINIGAME',
    name: 'Minijuego Grupal',
    badge: 'Minijuego',
    colorClass: 'tile-minigame',
    description: 'Todos compiten en el móvil. ¡Cada 3 victorias consigues un cofre o robo!'
  },
  FINISH: {
    key: 'FINISH',
    name: 'Meta: 2027',
    badge: 'Meta 2027',
    colorClass: 'tile-finish',
    description: '¡Feliz 2027! Cierra la partida y gana un intercambio final libre (incluso 🔒).'
  }
};

/**
 * Recorrido de 40 casillas en zigzag (5 filas × 8 columnas).
 * Índices:
 *   Fila 0 (izq -> der):  0,  1,  2,  3,  4,  5,  6,  7
 *   Fila 1 (der -> izq): 15, 14, 13, 12, 11, 10,  9,  8
 *   Fila 2 (izq -> der): 16, 17, 18, 19, 20, 21, 22, 23
 *   Fila 3 (der -> izq): 31, 30, 29, 28, 27, 26, 25, 24
 *   Fila 4 (izq -> der): 32, 33, 34, 35, 36, 37, 38, 39
 */
export const BOARD_TILES = [
  { index: 0,  type: 'START',    label: 'Salida: 31 Dic', icon: '🎆' },
  { index: 1,  type: 'NORMAL',   label: 'Último Día',     icon: '🥂' },
  { index: 2,  type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 3,  type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 4,  type: 'EVENT',    label: 'Evento',         icon: '✨' },
  { index: 5,  type: 'STEAL',    label: 'Robo',           icon: '🦊' },
  { index: 6,  type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 7,  type: 'NORMAL',   label: 'Cotillón',       icon: '🥳' },

  { index: 8,  type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 9,  type: 'EVENT',    label: 'Evento',         icon: '✨' },
  { index: 10, type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 11, type: 'STEAL',    label: 'Robo',           icon: '🦊' },
  { index: 12, type: 'NORMAL',   label: 'Uvas Listas',    icon: '🍇' },
  { index: 13, type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 14, type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 15, type: 'EVENT',    label: 'Evento',         icon: '✨' },

  { index: 16, type: 'STEAL',    label: 'Robo',           icon: '🦊' },
  { index: 17, type: 'NORMAL',   label: 'Brindis',        icon: '🍾' },
  { index: 18, type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 19, type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 20, type: 'STEAL',    label: 'Robo',           icon: '🦊' },
  { index: 21, type: 'EVENT',    label: 'Evento',         icon: '✨' },
  { index: 22, type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 23, type: 'NORMAL',   label: 'Confeti',        icon: '🎊' },

  { index: 24, type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 25, type: 'STEAL',    label: 'Robo',           icon: '🦊' },
  { index: 26, type: 'EVENT',    label: 'Evento',         icon: '✨' },
  { index: 27, type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 28, type: 'NORMAL',   label: 'Pista Baile',    icon: '🪩' },
  { index: 29, type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 30, type: 'STEAL',    label: 'Robo',           icon: '🦊' },
  { index: 31, type: 'EVENT',    label: 'Evento',         icon: '✨' },

  { index: 32, type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 33, type: 'CHEST',    label: 'Cofre Dorado',   icon: '🎁' },
  { index: 34, type: 'STEAL',    label: 'Robo',           icon: '🦊' },
  { index: 35, type: 'EVENT',    label: 'Evento',         icon: '✨' },
  { index: 36, type: 'MINIGAME', label: 'Minijuego',      icon: '🎮' },
  { index: 37, type: 'STEAL',    label: 'Último Robo',    icon: '🦊' },
  { index: 38, type: 'NORMAL',   label: 'Cuenta Atrás',   icon: '⏳' },
  { index: 39, type: 'FINISH',   label: 'Meta: 2027',     icon: '🏆' }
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
 * Cartas de Evento (Casillas Moradas).
 * Cada evento incluye un efecto ejecutable automático en el tablero.
 * Tipos de efecto soportados:
 *   - MOVE_FORWARD (amount)
 *   - MOVE_BACKWARD (amount)
 *   - EXTRA_TURN
 *   - SWAP_POSITION_LEADER
 *   - SWAP_POSITION_LAST
 *   - ALL_FORWARD_1
 *   - FORCE_MINIGAME
 *   - FREE_CHEST_OR_STEAL
 *   - GIFT_ROTATION_RIGHT
 */
export const EVENTS = [
  {
    id: 'ev_turbo_cava',
    icon: '🍾',
    title: 'Propulsión de Champán',
    description: '¡Descorchas con estilo! Avanzas 3 casillas hacia 2027.',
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
    id: 'ev_ascensor_vip',
    icon: '🛗',
    title: 'Pase VIP de Año Nuevo',
    description: 'Intercambias tu posición en el tablero con quien va en cabeza.',
    effectType: 'SWAP_POSITION_LEADER',
    amount: 0
  },
  {
    id: 'ev_karma_festivo',
    icon: '🔄',
    title: 'Espíritu Solidario',
    description: '¡Generosidad de última hora! Cambias de casilla con el último jugador.',
    effectType: 'SWAP_POSITION_LAST',
    amount: 0
  },
  {
    id: 'ev_ola_2027',
    icon: '🌊',
    title: 'Ola de Medianoche',
    description: '¡Todo el mundo brinda y avanza 1 casilla en el tablero!',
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
    title: 'Hallazgo bajo el Árbol',
    description: 'Abres una caja libre de la mesa (o robas una si ya están todas abiertas).',
    effectType: 'FREE_CHEST_OR_STEAL',
    amount: 0
  },
  {
    id: 'ev_zapatos_baile',
    icon: '🪩',
    title: 'Fiebre en la Pista',
    description: '¡Temazo de Nochevieja! Avanzas 2 casillas bailando.',
    effectType: 'MOVE_FORWARD',
    amount: 2
  },
  {
    id: 'ev_hielo_copa',
    icon: '🧊',
    title: 'Se acabó el hielo',
    description: 'Vas a por más hielo a la cocina y retrocedes 3 casillas.',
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
    description: 'La suerte te sonríe: avanzas 4 casillas de golpe.',
    effectType: 'MOVE_FORWARD',
    amount: 4
  },
  {
    id: 'ev_bateria_baja',
    icon: '🪫',
    title: 'Cargando el Móvil',
    description: 'Buscando un enchufe libre retrocedes 1 casilla.',
    effectType: 'MOVE_BACKWARD',
    amount: 1
  },
  {
    id: 'ev_ultimo_tren',
    icon: '🚄',
    title: 'Último Tren a 2027',
    description: '¡Acelerón final! Consigues un turno extra inmediato.',
    effectType: 'EXTRA_TURN',
    amount: 0
  },
  {
    id: 'ev_fuegos_artificiales',
    icon: '🎆',
    title: 'Fuegos Artificiales',
    description: '¡El cielo se ilumina! Avanzas 3 casillas impulsado por los cohetes.',
    effectType: 'MOVE_FORWARD',
    amount: 3
  },
  {
    id: 'ev_selfie_grupal',
    icon: '📸',
    title: 'Selfie Grupal',
    description: '¡Todos a posar para el recuerdo! Todo el mundo avanza 1 casilla.',
    effectType: 'ALL_FORWARD_1',
    amount: 1
  },
  {
    id: 'ev_desafio_medianoche',
    icon: '🎯',
    title: 'Desafío de Medianoche',
    description: '¡Se enciende la competición! Empieza un Minijuego grupal al instante.',
    effectType: 'FORCE_MINIGAME',
    amount: 0
  },
  {
    id: 'ev_abrigo_perdido',
    icon: '🧥',
    title: '¿Dónde está mi abrigo?',
    description: 'Vuelves al recibidor a buscar tu chaqueta. Retrocedes 2 casillas.',
    effectType: 'MOVE_BACKWARD',
    amount: 2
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
