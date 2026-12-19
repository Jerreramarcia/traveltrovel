export interface SemanticVersion {
  major: number;
  minor: number;
  patch: number;
}

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

export function parseVersion(v: string): SemanticVersion | null {
  const match = VERSION_PATTERN.exec(v);
  if (match === null) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/**
 * Devuelve true solo si `current` es estrictamente menor que `minimum`.
 * Si cualquiera de las dos versiones no es válida, devuelve false: un dato
 * malo nunca bloquea a nadie.
 */
export function isVersionBelow(current: string, minimum: string): boolean {
  const a = parseVersion(current);
  const b = parseVersion(minimum);
  if (a === null || b === null) return false;
  if (a.major !== b.major) return a.major < b.major;
  if (a.minor !== b.minor) return a.minor < b.minor;
  return a.patch < b.patch;
}
