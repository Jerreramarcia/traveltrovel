import { controlHeight } from "./tokens";

// Lo que falta por cada lado para que una zona táctil de `size` llegue a los 44 mínimos.
export const hitSlopTo44 = (size: number): number =>
  Math.max(0, Math.ceil((controlHeight.min - size) / 2));
