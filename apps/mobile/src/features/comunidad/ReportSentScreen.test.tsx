import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { ReportSentScreen } from "./ReportSentScreen";
import {
  CREATOR_ID,
  LIST_ID,
  PLAN_ID,
  planReply,
  publicListFixture,
  renderApp,
  reviewFixture,
  reviewId,
  reviewListFixture,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const AUTHOR_ID = "a3000000-0000-4000-8000-000000000009";
const REVIEWS = `/v1/planes/${PLAN_ID}/resenas`;

function serve() {
  let hidden = false;
  const calls = installFakeApi({
    [`GET /v1/planes/${PLAN_ID}`]: () =>
      reply(
        200,
        planReply({
          author: {
            kind: "profile",
            name: "Marta R.",
            profileLink: { username: null, profileId: AUTHOR_ID },
          },
        }),
      ),
    // Como la API: tras dejar de ver a su autora, su reseña ya no sale.
    [`GET ${REVIEWS}`]: () => reply(200, reviewListFixture(hidden ? [] : [reviewFixture(1)])),
    [`GET /v1/listas/${LIST_ID}`]: () => reply(200, publicListFixture()),
    [`PUT /v1/creadores-ocultos/${AUTHOR_ID}`]: () => reply(204),
    [`PUT /v1/creadores-ocultos/${CREATOR_ID}`]: () => {
      hidden = true;
      return reply(204);
    },
  });
  return calls;
}

describe("ReportSentScreen", () => {
  it("thanks, and «Dejar de ver planes de <autora>» hides her", async () => {
    const calls = serve();
    await renderApp(<ReportSentScreen planId={PLAN_ID} target="plan" targetId={PLAN_ID} />, {
      signedIn: true,
    });
    expect(await screen.findByRole("header", { name: "Gracias por avisarnos" })).toBeTruthy();
    expect(
      screen.getByText(
        "Hemos recibido tu denuncia y la revisaremos. Te escribiremos si necesitamos algo más.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Dejar de ver planes de Marta R." }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === `PUT /v1/creadores-ocultos/${AUTHOR_ID}`)).toBe(
        true,
      );
    });
    expect(await screen.findByText("Ya no verás planes ni reseñas de Marta R.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dejar de ver planes de Marta R." })).toBeNull();
  });

  it("a review offers to stop seeing her reviews, and stays after hiding her", async () => {
    const calls = serve();
    await renderApp(<ReportSentScreen planId={PLAN_ID} target="review" targetId={reviewId(1)} />, {
      signedIn: true,
    });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Dejar de ver las reseñas de Ana G." }),
    );
    await waitFor(() => {
      expect(calls.some((call) => call.key === `PUT /v1/creadores-ocultos/${CREATOR_ID}`)).toBe(
        true,
      );
    });
    expect(await screen.findByText("Ya no verás planes ni reseñas de Ana G.")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Gracias por avisarnos" })).toBeTruthy();
  });

  it("«Volver al plan» goes to the plan and «Ir al inicio» to Descubrir", async () => {
    serve();
    await renderApp(<ReportSentScreen planId={PLAN_ID} target="plan" targetId={PLAN_ID} />, {
      signedIn: true,
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Volver al plan" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/planes/${PLAN_ID}`);
    await fireEvent.press(screen.getByRole("button", { name: "Ir al inicio" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/descubrir");
  });

  it.each([
    ["plan_media", "f6b00000-0000-4000-8000-000000000001"],
    ["review", reviewId(1)],
  ] as const)(
    "a %s report goes back to the plan itself, not to where it was",
    async (target, id) => {
      serve();
      await renderApp(<ReportSentScreen planId={PLAN_ID} target={target} targetId={id} />, {
        signedIn: true,
      });
      await fireEvent.press(await screen.findByRole("button", { name: "Volver al plan" }));
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/planes/${PLAN_ID}`);
      expect(mockRouter.back).not.toHaveBeenCalled();
    },
  );

  it("a list goes back to the list", async () => {
    serve();
    await renderApp(<ReportSentScreen planId={null} target="list" targetId={LIST_ID} />, {
      signedIn: true,
    });
    expect(
      await screen.findByRole("button", { name: "Dejar de ver planes de Lucía F." }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver a la lista" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("a plan of the app has nobody to stop seeing", async () => {
    installFakeApi({
      [`GET /v1/planes/${PLAN_ID}`]: () =>
        reply(200, planReply({ author: { kind: "app", name: "TravelTrovel", profileLink: null } })),
    });
    await renderApp(<ReportSentScreen planId={PLAN_ID} target="plan" targetId={PLAN_ID} />, {
      signedIn: true,
    });
    expect(await screen.findByRole("header", { name: "Gracias por avisarnos" })).toBeTruthy();
    expect(screen.queryByText(/Dejar de ver/)).toBeNull();
  });
});
