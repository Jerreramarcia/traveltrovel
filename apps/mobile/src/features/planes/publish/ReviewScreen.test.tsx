import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../../lib/testing";
import { renderApp, stopId } from "../testing";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  dismissAll: jest.fn(),
  canGoBack: () => true,
  canDismiss: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
import { useMyPlans } from "./hooks";
import { ReviewScreen } from "./ReviewScreen";
import { SentScreen } from "./SentScreen";
import { draftFixture, myPlan, PLAN } from "./testing";

const BASE = `/v1/mis-planes/${PLAN}/borrador`;
const SEND = `POST /v1/mis-planes/${PLAN}/enviar`;
// El texto exacto de la casilla (`PLAN_PUBLISH_CHECKBOX` de los contratos).
const CHECKBOX =
  "Confirmo que he estado en estos lugares y que las fotos son mías o de mi grupo de viaje, con su permiso.";

function serve(send: () => Response = () => reply(200, myPlan({ status: "in_review" }))) {
  const draft = draftFixture({ step: 4 });
  return installFakeApi({
    [`GET ${BASE}`]: () => reply(200, draft),
    [`PUT ${BASE}`]: () => reply(200, draft),
    [SEND]: send,
  });
}

const show = () => renderApp(<ReviewScreen planId={PLAN} />, { signedIn: true });

const confirm = async () => {
  await fireEvent.press(await screen.findByRole("checkbox", { name: CHECKBOX }));
};

describe("Publicar 4: revisar y publicar", () => {
  it("shows the preview, the notices and the checkbox, unchecked", async () => {
    serve();
    await show();
    expect(await screen.findByText("Kioto en 3 días")).toBeOnTheScreen();
    expect(screen.getByText("3 paradas en 2 días con horarios")).toBeOnTheScreen();
    expect(screen.getByText("2 paradas sin consejo: puedes añadirlos después")).toBeOnTheScreen();
    expect(screen.getByRole("checkbox", { name: CHECKBOX })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Publicar plan" })).toBeDisabled();
    expect(screen.queryByText(/comisión|Plan probado|€/)).toBeNull();
  });

  it("«Publicar plan» sends it and goes to the sent screen", async () => {
    const calls = serve();
    await show();
    await confirm();
    await press("Publicar plan");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/enviado`);
    });
    expect(mockRouter.dismissAll).toHaveBeenCalled();
    expect(calls.find((c) => c.key === SEND)?.body).toEqual({ confirmed: true });
    expect(calls.find((c) => c.key === `PUT ${BASE}`)?.body).toMatchObject({ step: 4 });
  });

  it("offline, «Publicar plan» waits for the connection", async () => {
    serve();
    await show();
    await confirm();
    await setNetwork({ online: false });
    expect(screen.getByRole("button", { name: "Publicar plan" })).toBeDisabled();
    expect(screen.getByText("Necesita conexión")).toBeOnTheScreen();
  });

  it("asks for my plans again after sending it", async () => {
    const calls = serve();
    function Below() {
      useMyPlans();
      return <Text>debajo</Text>;
    }
    await renderApp(
      <>
        <Below />
        <ReviewScreen planId={PLAN} />
      </>,
      { signedIn: true },
    );
    await confirm();
    await press("Publicar plan");
    await waitFor(() => {
      const keys = calls.map((c) => c.key);
      expect(keys.lastIndexOf("GET /v1/mis-planes")).toBeGreaterThan(keys.indexOf(SEND));
    });
  });

  it("«Guardar como borrador» saves and goes back to my plans", async () => {
    const calls = serve();
    await show();
    await press("Guardar como borrador");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes");
    });
    // Los pasos del asistente no quedan debajo.
    expect(mockRouter.dismissAll).toHaveBeenCalled();
    expect(calls.some((c) => c.key === SEND)).toBe(false);
  });

  it("links the community rules", async () => {
    serve();
    await show();
    await press("Normas de la comunidad");
    expect(mockRouter.push).toHaveBeenCalledWith("/mis-planes/normas");
  });

  it("says what is missing and takes you to the step that fixes it", async () => {
    serve(() =>
      reply(422, {
        error: {
          code: "PLAN_NOT_SUBMITTABLE",
          message: "",
          details: { missing: ["summary", "tips", `stop:${stopId(1)}:priceLevel`, "day:2:stops"] },
        },
      }),
    );
    await show();
    await confirm();
    await press("Publicar plan");
    expect(await screen.findByText("El resumen (mínimo 20 caracteres)")).toBeOnTheScreen();
    expect(screen.getByText("Al menos 3 consejos generales")).toBeOnTheScreen();
    expect(screen.getByText("Desayuno en Nishiki: el nivel de precio")).toBeOnTheScreen();
    expect(screen.getByText("El día 2 no tiene paradas")).toBeOnTheScreen();
    await press("Completar los detalles");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(
      `/publicar/${PLAN}/detalles?faltan=summary,tips`,
    );
    await press("Completar las paradas");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/publicar/${PLAN}/paradas`);
  });

  it("when trip photos are gone, drops them and sends again", async () => {
    let sends = 0;
    const gone = stopId(91);
    const draft = draftFixture({
      step: 4,
      selection: [
        { stopId: stopId(1), source: { kind: "trip", mediaId: gone }, position: 0, people: "none" },
      ],
    });
    const calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, draft),
      [`PUT ${BASE}`]: () => reply(200, draft),
      [SEND]: () =>
        ++sends === 1
          ? reply(409, {
              error: { code: "PLAN_MEDIA_MISSING", message: "", details: { mediaIds: [gone] } },
            })
          : reply(200, myPlan({ status: "in_review" })),
    });
    await show();
    await confirm();
    await press("Publicar plan");
    await press("Quitarlas y publicar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/enviado`);
    });
    const puts = calls.filter((c) => c.key === `PUT ${BASE}`);
    expect(puts.at(-1)?.body).toMatchObject({ selection: [] });
  });

  it("someone who no longer organises the trip is told the new trip photos cannot go, and can drop them and send", async () => {
    const PLAN_PHOTO = "f6c00000-0001-4000-8000-0000000000a1";
    const TRIP_PHOTO = "f6c00000-0001-4000-8000-0000000000a2";
    const draft = draftFixture({
      step: 4,
      selection: [
        {
          stopId: stopId(1),
          source: { kind: "plan", mediaId: PLAN_PHOTO },
          position: 0,
          people: "none",
        },
        {
          stopId: stopId(1),
          source: { kind: "trip", mediaId: TRIP_PHOTO },
          position: 1,
          people: "none",
        },
      ],
    });
    let sends = 0;
    const calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, draft),
      [`PUT ${BASE}`]: () => reply(200, draft),
      [SEND]: () =>
        ++sends === 1 ? apiError(403, "FORBIDDEN") : reply(200, myPlan({ status: "in_review" })),
    });
    await show();
    await confirm();
    await press("Publicar plan");
    expect(
      await screen.findByText(
        "Ya no organizas el viaje de este plan: no se pueden publicar sus fotos y vídeos nuevos. Las que el plan ya tenía, sí.",
      ),
    ).toBeOnTheScreen();
    await press("Quitar las nuevas y publicar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/enviado`);
    });
    const puts = calls.filter((c) => c.key === `PUT ${BASE}`);
    expect((puts[puts.length - 1]?.body as { selection: unknown[] }).selection).toEqual([
      expect.objectContaining({ source: { kind: "plan", mediaId: PLAN_PHOTO } }),
    ]);
  });

  it("if the trip is gone, it says so (only the new trip photos are a problem)", async () => {
    serve(() => apiError(404, "NOT_FOUND"));
    await show();
    await confirm();
    await press("Publicar plan");
    expect(
      await screen.findByText(
        "El viaje de este plan ya no existe: no se pueden publicar sus fotos y vídeos nuevos. Las que el plan ya tenía, sí.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Quitar las nuevas y publicar" })).toBeNull();
  });
});

describe("Enviado a revisión", () => {
  it("names the plan and leads to my plans", async () => {
    installFakeApi({
      "GET /v1/mis-planes": () => reply(200, { plans: [myPlan({ status: "in_review" })] }),
    });
    await renderApp(<SentScreen planId={PLAN} />, { signedIn: true });
    expect(await screen.findByText("Plan enviado a revisión")).toBeOnTheScreen();
    expect(
      await screen.findByText("Revisaremos «Kioto en 3 días» y te avisaremos del resultado."),
    ).toBeOnTheScreen();
    await press("Ver mis planes");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-planes");
  });
});
