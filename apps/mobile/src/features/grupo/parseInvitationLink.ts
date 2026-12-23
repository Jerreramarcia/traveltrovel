// Token de invitación: 16 bytes en base64url, 22 caracteres.
const TOKEN = "[A-Za-z0-9_-]{22}";
// Tras `/i/` (la web del enlace) o `invitacion/` (`traveltrovel://…` y `exp://…/--/…`). El token no
// puede seguir con más caracteres de token: uno más largo no es válido.
const IN_LINK = new RegExp(`(?:/i/|invitacion/)(${TOKEN})(?![A-Za-z0-9_-])`);
const WHOLE = new RegExp(`^${TOKEN}$`);

/**
 * Saca el token de un texto pegado: el primero que vaya tras `/i/` o `invitacion/` (WhatsApp lo
 * pega con texto alrededor, con `/` final o con `?x=1`), o el texto entero si, sin espacios a los
 * lados, es exactamente un token. Si no hay ninguno, `null`.
 */
export function parseInvitationLink(text: string): string | null {
  const inLink = IN_LINK.exec(text)?.[1];
  if (inLink !== undefined) return inLink;
  const trimmed = text.trim();
  return WHOLE.test(trimmed) ? trimmed : null;
}
