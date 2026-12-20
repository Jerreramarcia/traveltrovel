import { act, renderHook, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { isGoogleTermsPending, resolveGoogleTerms } from "./googleTermsGate";
import { apiError, installFakeApi, reply, sessionFixture } from "./testing";
import { termsMarker } from "../../lib/session";
import { useGoogleSignIn } from "./useGoogleSignIn";
import { useSession } from "./useSession";

jest.mock("../../lib/api");
jest.mock("./useSession");
jest.mock("expo-secure-store", () =>
  jest.requireActual<typeof import("./secureStoreMock")>("./secureStoreMock").secureStoreMock(),
);

const mockOpenAuthSession = jest.fn();
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (...args: unknown[]) => mockOpenAuthSession(...args) as unknown,
}));
jest.mock("expo-linking", () => ({
  createURL: (path: string) => `exp://192.168.1.2:8081/--/${path}`,
  parse: (url: string) => {
    const query = new URL(url).searchParams;
    return { queryParams: Object.fromEntries(query.entries()) };
  },
}));

const signIn = jest.fn();
const signOut = jest.fn();
const RETURN_TO = "exp://192.168.1.2:8081/--/auth/google";

beforeEach(async () => {
  jest.clearAllMocks();
  await resolveGoogleTerms();
  signIn.mockResolvedValue(undefined);
  jest.mocked(useSession).mockReturnValue({ status: "signedOut", session: null, signIn, signOut });
  mockOpenAuthSession.mockResolvedValue({
    type: "success",
    url: `${RETURN_TO}?neon_auth_session_verifier=verifier-1`,
  });
});

function googleRoutes(session = sessionFixture()) {
  return {
    "GET /v1/identidad/google/iniciar": () =>
      reply(200, { url: "https://accounts.example/auth", challenge: "challenge-1" }),
    "POST /v1/identidad/google/canjear": () => reply(200, session),
  };
}

describe("useGoogleSignIn", () => {
  it("asks for the right returnTo, opens the auth session and redeems verifier + challenge", async () => {
    const session = sessionFixture();
    const calls = installFakeApi(googleRoutes(session));
    const { result } = await renderHook(() => useGoogleSignIn());
    await act(async () => {
      await result.current.start();
    });
    expect(calls[0]?.search).toBe(`?returnTo=${encodeURIComponent(RETURN_TO)}`);
    expect(mockOpenAuthSession).toHaveBeenCalledWith("https://accounts.example/auth", RETURN_TO);
    expect(calls[1]).toMatchObject({
      key: "POST /v1/identidad/google/canjear",
      body: { verifier: "verifier-1", challenge: "challenge-1" },
    });
    expect(signIn).toHaveBeenCalledWith(session);
    expect(isGoogleTermsPending()).toBe(false);
    expect(result.current.errorKey).toBeNull();
  });

  it("holds the terms gate before signing in a brand-new Google user", async () => {
    installFakeApi(googleRoutes(sessionFixture({ isNewUser: true })));
    let pendingWhenSigningIn: boolean | undefined;
    let markerWhenSigningIn: boolean | undefined;
    signIn.mockImplementation(async () => {
      pendingWhenSigningIn = isGoogleTermsPending();
      markerWhenSigningIn = await termsMarker.load();
      return Promise.resolve();
    });
    const { result } = await renderHook(() => useGoogleSignIn());
    await act(async () => {
      await result.current.start();
    });
    expect(pendingWhenSigningIn).toBe(true);
    expect(markerWhenSigningIn).toBe(true);
    expect(isGoogleTermsPending()).toBe(true);
  });

  it("does nothing when the person closes the browser", async () => {
    const calls = installFakeApi(googleRoutes());
    mockOpenAuthSession.mockResolvedValue({ type: "cancel" });
    const { result } = await renderHook(() => useGoogleSignIn());
    await act(async () => {
      await result.current.start();
    });
    expect(calls).toHaveLength(1);
    expect(signIn).not.toHaveBeenCalled();
    expect(result.current.errorKey).toBeNull();
  });

  it("shows the conflict message on GOOGLE_EMAIL_CONFLICT", async () => {
    installFakeApi({
      ...googleRoutes(),
      "POST /v1/identidad/google/canjear": () => apiError(409, "GOOGLE_EMAIL_CONFLICT"),
    });
    const { result } = await renderHook(() => useGoogleSignIn());
    await act(async () => {
      await result.current.start();
    });
    await waitFor(() => {
      expect(result.current.errorKey).toBe("auth.errors.googleEmailConflict");
    });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("shows a generic error when the return URL has no verifier", async () => {
    installFakeApi(googleRoutes());
    mockOpenAuthSession.mockResolvedValue({ type: "success", url: RETURN_TO });
    const { result } = await renderHook(() => useGoogleSignIn());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.errorKey).toBe("auth.errors.generic");
    expect(signIn).not.toHaveBeenCalled();
  });
});
