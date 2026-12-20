const FALLBACK = "viajero";
const MIN = 3;
const MAX = 30;
const VALID = /^[a-z0-9._]+$/;
/** Tras esta cantidad de sufijos correlativos se pasa a uno aleatorio, para no consultar sin fin. */
const SEQUENTIAL_ATTEMPTS = 20;

/** Usuario base de un nombre: sin tildes, en minúsculas y con `.` en lugar de espacios. */
function baseUsername(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ".")
    .slice(0, MAX);
  return base.length >= MIN && VALID.test(base) ? base : FALLBACK;
}

/**
 * Genera un usuario libre a partir del nombre: `"José Ñúñez"` da `jose.nunez`, y `jose.nunez2`,
 * `jose.nunez3`… si está cogido. Si el nombre no da un usuario válido, parte de `viajero`.
 */
export async function generateUsername(
  name: string,
  isTaken: (username: string) => Promise<boolean>,
): Promise<string> {
  const base = baseUsername(name);
  const withSuffix = (suffix: number | string) => {
    const s = String(suffix);
    return `${base.slice(0, MAX - s.length)}${s}`;
  };
  if (!(await isTaken(base))) return base;
  for (let n = 2; n < 2 + SEQUENTIAL_ATTEMPTS; n++) {
    const candidate = withSuffix(n);
    if (!(await isTaken(candidate))) return candidate;
  }
  for (;;) {
    const candidate = withSuffix(Math.floor(Math.random() * 1_000_000) + 100);
    if (!(await isTaken(candidate))) return candidate;
  }
}
