// Unión pendiente: la invitación desde la que se fue a entrar o a crear la cuenta. Al volver con
// sesión, `InvitationScreen` se une sola si el token coincide. Solo en memoria del módulo.
let pending: string | null = null;

export function setPendingJoin(token: string | null): void {
  pending = token;
}

export function getPendingJoin(): string | null {
  return pending;
}

/** `true` (y la borra) si la unión pendiente es la de `token`: así se une una única vez. */
export function takePendingJoin(token: string): boolean {
  if (pending !== token) return false;
  pending = null;
  return true;
}
