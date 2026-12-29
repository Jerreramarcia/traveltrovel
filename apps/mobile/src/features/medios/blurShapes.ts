// Las cuentas de la herramienta de difuminar, sin Skia: tamaños de pincel, trazos y medidas.

/** Radio de cada pincel, en puntos de pantalla. */
export const BRUSH_RADIUS = { small: 16, medium: 28, large: 44 } as const;
export type BrushSize = keyof typeof BRUSH_RADIUS;

/** Lado mayor de la foto difuminada: el de las fotos que se suben (fase 5). */
export const MAX_BLUR_SIDE = 2048;
/** Fuerza del difuminado respecto al lado mayor: igual en pantalla y en el fichero. */
const BLUR_RATIO = 0.025;

export type Circle = { x: number; y: number; radius: number };

export const blurSigma = (width: number, height: number) => Math.max(width, height) * BLUR_RATIO;

/** Medidas de la foto que sale: las de la original, sin pasar de `MAX_BLUR_SIDE`. */
export function blurSize(width: number, height: number) {
  const scale = Math.min(1, MAX_BLUR_SIDE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}

export const scaleCircles = (circles: Circle[], factor: number): Circle[] =>
  circles.map((c) => ({ x: c.x * factor, y: c.y * factor, radius: c.radius * factor }));

/**
 * Los círculos que faltan entre dos puntos de un arrastre (sin el primero, con el último): los
 * eventos llegan separados y sin esto quedarían huecos sin difuminar.
 */
export function circlesAlong(from: Circle, to: { x: number; y: number }): Circle[] {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.ceil(distance / (from.radius / 2));
  return Array.from({ length: steps }, (_, index) => ({
    x: from.x + ((to.x - from.x) * (index + 1)) / steps,
    y: from.y + ((to.y - from.y) * (index + 1)) / steps,
    radius: from.radius,
  }));
}
