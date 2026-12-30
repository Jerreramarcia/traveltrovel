// Iconos de línea 24×24 copiados de los bocetos (trazo, sin relleno). El nombre describe el
// dibujo, no la pantalla. Quedan fuera los que solo salen en piezas de otras fases (tarjeta,
// valoraciones) y los logotipos de marca (Apple, Google).
export type IconShape =
  | { type: "path"; d: string }
  | { type: "circle"; cx: number; cy: number; r: number }
  | { type: "rect"; x: number; y: number; width: number; height: number; rx?: number }
  | { type: "line"; x1: number; y1: number; x2: number; y2: number }
  | { type: "polyline"; points: string }
  | { type: "polygon"; points: string };

export const icons = {
  "chevron-left": [{ type: "path", d: "M15 5l-7 7 7 7" }],
  "chevron-right": [{ type: "path", d: "M9 5l7 7-7 7" }],
  "map-pin": [
    { type: "path", d: "M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z" },
    { type: "circle", cx: 12, cy: 10, r: 2.5 },
  ],
  user: [
    { type: "circle", cx: 12, cy: 8, r: 4 },
    { type: "path", d: "M4 20c1-4 4-6 8-6s7 2 8 6" },
  ],
  trash: [{ type: "path", d: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" }],
  mail: [
    { type: "rect", x: 3, y: 5, width: 18, height: 14, rx: 2 },
    { type: "path", d: "M3 7l9 6 9-6" },
  ],
  bookmark: [{ type: "path", d: "M7 4h10v16l-5-4-5 4z" }],
  heart: [
    { type: "path", d: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" },
  ],
  lock: [
    { type: "rect", x: 5, y: 11, width: 14, height: 9, rx: 2 },
    { type: "path", d: "M8 11V8a4 4 0 0 1 8 0v3" },
  ],
  compass: [
    { type: "circle", cx: 12, cy: 12, r: 9 },
    { type: "path", d: "M15.5 8.5l-2 5-5 2 2-5z" },
  ],
  clock: [
    { type: "circle", cx: 12, cy: 12, r: 9 },
    { type: "path", d: "M12 7v5l3 2" },
  ],
  check: [{ type: "path", d: "M5 12l5 5 9-10" }],
  suitcase: [
    { type: "rect", x: 4, y: 8, width: 16, height: 12, rx: 2 },
    { type: "path", d: "M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" },
  ],
  list: [{ type: "path", d: "M4 6h16M4 12h16M4 18h10" }],
  ticket: [{ type: "path", d: "M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z" }],
  // Vuelo y alojamiento de la Cartera (boceto 7).
  plane: [{ type: "path", d: "M3 13l18-8-7 15-2-6z" }],
  bed: [{ type: "path", d: "M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-8v5" }],
  info: [
    { type: "circle", cx: 12, cy: 12, r: 9 },
    { type: "path", d: "M12 11v6M12 7.5v.5" },
  ],
  "alert-triangle": [
    { type: "path", d: "M12 4l9 16H3z" },
    { type: "path", d: "M12 10v4M12 17.5v.01" },
  ],
  grip: [
    { type: "circle", cx: 9, cy: 6, r: 1.3 },
    { type: "circle", cx: 15, cy: 6, r: 1.3 },
    { type: "circle", cx: 9, cy: 12, r: 1.3 },
    { type: "circle", cx: 15, cy: 12, r: 1.3 },
    { type: "circle", cx: 9, cy: 18, r: 1.3 },
    { type: "circle", cx: 15, cy: 18, r: 1.3 },
  ],
  shield: [{ type: "path", d: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" }],
  file: [
    { type: "path", d: "M6 3h8l4 4v14H6z" },
    { type: "path", d: "M14 3v4h4" },
  ],
  language: [
    { type: "path", d: "M17 6a7 7 0 1 0 0 12" },
    { type: "path", d: "M4 10h9M4 14h9" },
  ],
  link: [
    { type: "path", d: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" },
    { type: "path", d: "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" },
  ],
  download: [{ type: "path", d: "M12 4v11M7 11l5 5 5-5M5 20h14" }],
  search: [
    { type: "circle", cx: 11, cy: 11, r: 7 },
    { type: "path", d: "M20 20l-4-4" },
  ],
  globe: [
    { type: "circle", cx: 12, cy: 12, r: 9 },
    { type: "path", d: "M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" },
  ],
  "log-out": [
    { type: "path", d: "M10 4H5v16h5" },
    { type: "path", d: "M16 8l4 4-4 4M20 12H9" },
  ],
  map: [
    { type: "path", d: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z" },
    { type: "path", d: "M9 4v14M15 6v14" },
  ],
  plus: [{ type: "path", d: "M12 5v14M5 12h14" }],
  "cloud-rain": [
    { type: "path", d: "M7 16a4 4 0 1 1 1-7.9A5 5 0 0 1 18 9a3.5 3.5 0 0 1-1 7z" },
    { type: "path", d: "M9 19l-1 2M13 19l-1 2M17 19l-1 2" },
  ],
  crosshair: [
    { type: "circle", cx: 12, cy: 12, r: 4 },
    { type: "path", d: "M12 2v3M12 19v3M2 12h3M19 12h3" },
  ],
  settings: [
    { type: "circle", cx: 12, cy: 12, r: 3 },
    {
      type: "path",
      d: "M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
    },
  ],
  bell: [
    { type: "path", d: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" },
    { type: "path", d: "M10 21h4" },
  ],
  pencil: [{ type: "path", d: "M4 20h4L19 9l-4-4L4 16z" }],
  calendar: [
    { type: "rect", x: 3, y: 5, width: 18, height: 16, rx: 2 },
    { type: "path", d: "M3 10h18M8 3v4M16 3v4" },
  ],
  star: [
    { type: "path", d: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" },
  ],
  clipboard: [
    { type: "rect", x: 7, y: 5, width: 11, height: 15, rx: 2 },
    { type: "path", d: "M10 5V4h5v1" },
  ],
  users: [
    { type: "circle", cx: 9, cy: 8, r: 3.5 },
    { type: "path", d: "M2.5 19c.8-3.4 3.3-5 6.5-5s5.7 1.6 6.5 5" },
    { type: "path", d: "M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.3c2 .6 3.3 2.1 3.8 4.7" },
  ],
  "user-plus": [
    { type: "circle", cx: 10, cy: 8, r: 4 },
    { type: "path", d: "M3 20c1-4 4-6 7-6 1.6 0 3 .4 4.2 1.2" },
    { type: "path", d: "M19 14v6M16 17h6" },
  ],
  share: [
    { type: "circle", cx: 6, cy: 12, r: 2.5 },
    { type: "circle", cx: 18, cy: 6, r: 2.5 },
    { type: "circle", cx: 18, cy: 18, r: 2.5 },
    { type: "path", d: "M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" },
  ],
  wallet: [
    { type: "rect", x: 3, y: 6, width: 18, height: 13, rx: 3 },
    { type: "path", d: "M3 10h18M16 14h2" },
  ],
  // Importe (el signo de la moneda partido por dos rayas) y pago con tarjeta o transferencia.
  euro: [
    { type: "path", d: "M17 6a7 7 0 1 0 0 12" },
    { type: "path", d: "M4 10h9M4 14h9" },
  ],
  card: [
    { type: "rect", x: 3, y: 6, width: 18, height: 12, rx: 2.5 },
    { type: "path", d: "M3 10.5h18" },
  ],
  // Ayuda de una sección («Gastos y saldos»).
  help: [
    { type: "circle", cx: 12, cy: 12, r: 9 },
    { type: "path", d: "M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 4M12 17h.01" },
  ],
  copy: [
    { type: "rect", x: 8, y: 8, width: 12, height: 12, rx: 2 },
    { type: "path", d: "M4 16V6a2 2 0 0 1 2-2h10" },
  ],
  // Escanear un ticket: cámara, galería y cerrar.
  camera: [
    { type: "path", d: "M4 8h4l2-3h4l2 3h4v11H4z" },
    { type: "circle", cx: 12, cy: 13, r: 3.5 },
  ],
  image: [
    { type: "rect", x: 3, y: 4, width: 18, height: 16, rx: 2 },
    { type: "circle", cx: 9, cy: 10, r: 1.8 },
    { type: "path", d: "M4 18l5-5 4 4 3-3 4 4" },
  ],
  // «Diario» sobre la foto del Plan del viaje (boceto TimelineFoto): un cuaderno con dos líneas.
  notebook: [
    { type: "path", d: "M5 4h13v16H6a1 1 0 0 1-1-1z" },
    { type: "path", d: "M9 9h5M9 13h5" },
  ],
  close: [{ type: "path", d: "M6 6l12 12M18 6L6 18" }],
  // Los tres puntos del menú de un recuerdo (boceto RecuerdoMenu).
  more: [
    { type: "circle", cx: 5, cy: 12, r: 1 },
    { type: "circle", cx: 12, cy: 12, r: 1 },
    { type: "circle", cx: 19, cy: 12, r: 1 },
  ],
  // «Ampliar» del visor y «Mover» de las fotos y vídeos (bocetos VisorAcciones y FotosDia).
  "zoom-in": [
    { type: "circle", cx: 11, cy: 11, r: 6.5 },
    { type: "path", d: "M16 16l4.5 4.5M11 8.5v5M8.5 11h5" },
  ],
  "folder-move": [
    { type: "path", d: "M3 7h6l2 2h10v10H3z" },
    { type: "path", d: "M9 14h6M13 11.5l2.5 2.5-2.5 2.5" },
  ],
  // Triángulo de reproducir (vídeos de los planes); se pinta relleno con `fill`.
  play: [{ type: "path", d: "M8 5l11 7-11 7z" }],
  // «Sin conexión» de Sin resultados (boceto): una nube tachada.
  "cloud-off": [
    {
      type: "path",
      d: "M3 3l18 18M8 8.5A5 5 0 0 0 7 18h10a4 4 0 0 0 1.6-.3M9.5 5.5A5 5 0 0 1 17 9a4 4 0 0 1 3 5",
    },
  ],
  // Filtros de Buscar (boceto Buscar): dos deslizadores.
  sliders: [
    { type: "path", d: "M4 7h9M18 7h2M4 17h2M11 17h9" },
    { type: "circle", cx: 15.5, cy: 7, r: 2.2 },
    { type: "circle", cx: 8.5, cy: 17, r: 2.2 },
  ],
} as const satisfies Record<string, readonly IconShape[]>;

export type IconName = keyof typeof icons;
