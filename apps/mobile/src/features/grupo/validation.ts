// Nombre de una persona invitada o sin cuenta: las mismas reglas que la API (de 1 a 60
// caracteres sin contar los espacios de los extremos). Devuelve la clave del aviso o null.

export const PERSON_NAME_MAX = 60;

export function validatePersonName(
  name: string,
): "grupo.nameRequired" | "grupo.nameTooLong" | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return "grupo.nameRequired";
  if (trimmed.length > PERSON_NAME_MAX) return "grupo.nameTooLong";
  return null;
}
