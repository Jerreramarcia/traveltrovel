/**
 * Puerto: devuelve el id del perfil de una persona, creándolo si no existe (`ensureProfile`, de
 * `perfil`). `hint.name` solo se usa si hay que crearlo. Alimenta `Session.user.id`.
 */
export type ProfileIdResolver = (authId: string, hint: { name: string }) => Promise<string>;
