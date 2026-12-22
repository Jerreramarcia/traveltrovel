import { parseInvitationLink } from "./parseInvitationLink";

// Token válido: 22 caracteres de base64url.
const T = "Ab3_dE-fGh1JkLmNoPqRsT";

describe("parseInvitationLink", () => {
  it.each([
    `Únete: https://app-web-staging.jerreramarcia.workers.dev/i/${T} 👋`,
    `https://app-web-staging.jerreramarcia.workers.dev/i/${T}/`,
    `https://app-web-staging.jerreramarcia.workers.dev/i/${T}?x=1`,
    `  ${T}  `,
    `traveltrovel://invitacion/${T}`,
    `exp://192.168.1.5:8081/--/invitacion/${T}`,
  ])("extrae el token de %j", (text) => {
    expect(parseInvitationLink(text)).toBe(T);
  });

  it.each([
    "hola",
    T.slice(0, 21),
    `https://app-web-staging.jerreramarcia.workers.dev/i/${T.slice(0, 21)}`,
    `texto ${T} suelto`,
    "",
  ])("da null con %j", (text) => {
    expect(parseInvitationLink(text)).toBeNull();
  });
});
