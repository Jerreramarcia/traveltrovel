// Datos que viajan entre pantallas de acceso. Solo en memoria: nunca se guardan en disco
// (ni contraseñas ni códigos pasan por aquí).

export type PendingSignup = {
  email: string;
  /** Claves `<id>@<versión>` que la persona marcó al crear la cuenta. */
  acceptedDocuments: string[];
  newsByEmail: boolean;
};

let pendingSignup: PendingSignup | null = null;
let recoveryEmail: string | null = null;

export function setPendingSignup(value: PendingSignup): void {
  pendingSignup = value;
}
export function peekPendingSignup(): PendingSignup | null {
  return pendingSignup;
}
export function clearPendingSignup(): void {
  pendingSignup = null;
}

export function setRecoveryEmail(email: string): void {
  recoveryEmail = email;
}
export function peekRecoveryEmail(): string | null {
  return recoveryEmail;
}
export function clearRecoveryEmail(): void {
  recoveryEmail = null;
}
