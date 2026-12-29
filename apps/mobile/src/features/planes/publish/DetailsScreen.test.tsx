import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../../lib/testing";
import { renderApp } from "../testing";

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
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  usePreventRemove: () => jest.fn(),
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
import { DetailsScreen } from "./DetailsScreen";
import { draftFixture, PLAN } from "./testing";

const BASE = `/v1/mis-planes/${PLAN}/borrador`;

function serve(budget: number | null = 62, draft = draftFixture()) {
  return installFakeApi({
    [`GET ${BASE}`]: () => reply(200, draft),
    [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: budget }),
    [`PUT ${BASE}`]: () => reply(200, draft),
  });
}

const COMPLETE = {
  ...draftFixture().details,
  summary: "Tres días andando por Kioto, sin prisa.",
  categories: ["gastronomia" as const],
  tips: ["Uno.", "Dos.", "Tres."],
};

const show = (missing?: string) =>
  renderApp(<DetailsScreen planId={PLAN} missing={missing} />, { signedIn: true });

describe("Publicar 2: detalles", () => {
  it("paints «Gratis» with its text, no paid prices and the photo notice", async () => {
    serve();
    await show();
    expect(await screen.findByText("Gratis")).toBeOnTheScreen();
    expect(screen.getByText(/Los planes gratis no generan ingresos\./)).toBeOnTheScreen();
    expect(screen.getByText(/Tus fotos no se publican hasta que las elijas/)).toBeOnTheScreen();
    expect(screen.queryByText(/4,90/)).toBeNull();
    expect(screen.queryByText(/reseñas|reservas y|y reservas/)).toBeNull();
    expect(screen.getByText(/a partir de las paradas y ubicaciones de tu viaje/)).toBeOnTheScreen();
    expect(screen.queryByText(/Plan probado/)).toBeNull();
    expect(screen.getByText(/3 paradas en 2 días · horarios reales/)).toBeOnTheScreen();
  });

  it("«Mostrar mi gasto real como presupuesto» shows the figure and saves it", async () => {
    const calls = serve(62, draftFixture({ details: COMPLETE }));
    await show();
    const budget = await screen.findByRole("checkbox", {
      name: "Mostrar mi gasto real como presupuesto",
    });
    await waitFor(() => {
      expect(budget).toBeEnabled();
    });
    expect(screen.queryByText("≈ 62 € por persona y día")).toBeNull();
    await fireEvent.press(budget);
    expect(await screen.findByText("≈ 62 € por persona y día")).toBeOnTheScreen();
    await press("Continuar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/paradas`);
    });
    expect(calls.find((c) => c.key === `PUT ${BASE}`)?.body).toMatchObject({
      step: 3,
      details: { budgetPerDayEur: 62 },
    });
  });

  it("without expenses the figure cannot be shown", async () => {
    serve(null);
    await show();
    expect(await screen.findByText(/No hay gastos apuntados/)).toBeOnTheScreen();
    expect(
      screen.getByRole("checkbox", { name: "Mostrar mi gasto real como presupuesto" }),
    ).toBeDisabled();
  });

  it("saves every field on moving to the next step, without empty tips", async () => {
    const calls = serve();
    await show();
    await fireEvent.changeText(await screen.findByLabelText("Título del plan"), "Kioto a pie");
    await fireEvent.changeText(screen.getByLabelText("Resumen"), "Tres días andando por Kioto.");
    await fireEvent.changeText(screen.getByLabelText("Para quién es"), "Primera vez");
    await fireEvent.changeText(screen.getByLabelText("Mejor época"), "Otoño");
    await press("Cultura");
    await fireEvent.press(screen.getByRole("radio", { name: "Tranquilo" }));
    await fireEvent.changeText(screen.getByLabelText("Consejo 1"), "Lleva efectivo.");
    await fireEvent.changeText(screen.getByLabelText("Consejo 2"), "Madruga.");
    await fireEvent.changeText(screen.getByLabelText("Consejo 3"), "Compra el pase.");
    await press("Añadir consejo");
    await press("Continuar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalled();
    });
    expect(calls.find((c) => c.key === `PUT ${BASE}`)?.body).toMatchObject({
      details: {
        title: "Kioto a pie",
        summary: "Tres días andando por Kioto.",
        forWhom: "Primera vez",
        bestTime: "Otoño",
        categories: ["cultura"],
        pace: "tranquilo",
        tips: ["Lleva efectivo.", "Madruga.", "Compra el pase."],
      },
    });
  });

  it("if saving fails it stays and says so", async () => {
    installFakeApi({
      [`GET ${BASE}`]: () => reply(200, draftFixture({ details: COMPLETE })),
      [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
      [`PUT ${BASE}`]: () => apiError(409, "ID_CONFLICT"),
    });
    await show();
    await press("Continuar");
    expect(await screen.findByText(/está en revisión/)).toBeOnTheScreen();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("marks what was missing when coming back from submitting", async () => {
    serve();
    await show("summary,tips");
    expect(
      await screen.findByText("Escribe un resumen de al menos 20 caracteres."),
    ).toBeOnTheScreen();
    expect(screen.getByText("Añade al menos 3 consejos generales.")).toBeOnTheScreen();
  });

  it("paso «Detalles», con los 3 consejos ya pintados y «Gratis» como texto", async () => {
    serve();
    await show();
    expect(await screen.findByText("Paso 2 de 4 · Detalles")).toBeOnTheScreen();
    for (const n of [1, 2, 3]) {
      expect(screen.getByLabelText(`Consejo ${String(n)}`)).toBeOnTheScreen();
    }
    expect(screen.queryByLabelText("Consejo 4")).toBeNull();
    expect(screen.queryByRole("button", { name: "Gratis" })).toBeNull();
  });

  it("«Te falta» dice lo que falta, lleva a su campo y desaparece al corregir", async () => {
    serve(62, draftFixture({ details: { ...COMPLETE, summary: "Corto", categories: [] } }));
    await show();
    expect(await screen.findByTestId("missing-bar")).toHaveTextContent(
      "Te falta: resumen, categoría",
    );
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    expect(screen.queryByText("Elige al menos una categoría.")).toBeNull();
    await press("categoría");
    expect(screen.getByText("Elige al menos una categoría.")).toBeOnTheScreen();
    await press("Cultura");
    expect(screen.queryByText("Elige al menos una categoría.")).toBeNull();
    expect(screen.getByTestId("missing-bar")).toHaveTextContent("Te falta: resumen");
    await fireEvent.changeText(screen.getByLabelText("Resumen"), "Tres días andando por Kioto.");
    expect(screen.queryByTestId("missing-bar")).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
  });

  it("an unknown plan says so", async () => {
    installFakeApi({ [`GET ${BASE}`]: () => apiError(404, "NOT_FOUND") });
    await show();
    expect(await screen.findByText("Este borrador no está disponible")).toBeOnTheScreen();
  });
});

describe("Detalles, al corregir un rechazo", () => {
  it("«Guardar» saves the field and goes back to where I was, without moving the step", async () => {
    const calls = serve(62, draftFixture({ details: COMPLETE }));
    await renderApp(<DetailsScreen planId={PLAN} fixing />, { signedIn: true });
    await press("Guardar");
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    const put = calls.find((call) => call.key === `PUT ${BASE}`)?.body as { step: number };
    expect(put.step).toBe(2);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Continuar" })).toBeNull();
  });
});
