import {
  fireEvent,
  isHiddenFromAccessibility,
  screen,
  within,
} from "@testing-library/react-native";
import "../../lib/i18n";
import { PlanCard, type PlanCardVariant } from "./PlanCard";
import { planFixture, renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  jest.clearAllMocks();
});

const PROFILE = "5b0f2a0e-0000-4000-8000-0000000000aa";
const VARIANTS: PlanCardVariant[] = ["featured", "row", "tile", "saved"];

const paint = async (
  overrides: Parameters<typeof planFixture>[1],
  variant: PlanCardVariant = "row",
  onPress = jest.fn(),
) => {
  await renderApp(
    <PlanCard
      plan={planFixture(1, { title: "Lisboa en 3 días", uses: 126, ...overrides })}
      variant={variant}
      onPress={onPress}
    />,
  );
  return onPress;
};

describe("PlanCard · nota, «Plan probado» y autor", () => {
  it.each(VARIANTS)("%s: sin reseñas no pinta la nota", async (variant) => {
    await paint({ author: { kind: "profile", name: "Marta R.", profileLink: null } }, variant);
    expect(screen.getByText("Marta R. · 126 viajeros")).toBeOnTheScreen();
    expect(screen.queryByText(/\d,\d/)).toBeNull();
  });

  it.each(VARIANTS)("%s: con una reseña o más pinta la nota con un decimal", async (variant) => {
    await paint(
      {
        author: { kind: "profile", name: "Marta R.", profileLink: null },
        rating: { average: 4.86, count: 12 },
      },
      variant,
    );
    expect(screen.getByText("Marta R. · 4,9 · 126 viajeros")).toBeOnTheScreen();
  });

  it.each(VARIANTS)(
    "%s: con la insignia pinta la etiqueta, que abre «Plan probado»",
    async (variant) => {
      const onPress = await paint({ verified: true }, variant);
      await fireEvent.press(screen.getByRole("button", { name: "Plan probado. Qué significa" }));
      expect(mockRouter.push).toHaveBeenCalledWith("/plan-probado");
      expect(onPress).not.toHaveBeenCalled();
    },
  );

  it("sin la insignia no hay etiqueta", async () => {
    await paint({ verified: false });
    expect(screen.queryByText("Plan probado")).toBeNull();
  });

  it("el autor con perfil público lleva a /perfil/<usuario>", async () => {
    const onPress = await paint({
      author: {
        kind: "profile",
        name: "Lucía M.",
        profileLink: { username: "lucia.viaja", profileId: PROFILE },
      },
    });
    await fireEvent.press(screen.getByRole("button", { name: "Ver el perfil de Lucía M." }));
    expect(mockRouter.push).toHaveBeenCalledWith("/perfil/lucia.viaja");
    expect(onPress).not.toHaveBeenCalled();
    // Su línea se sigue leyendo entera.
    expect(screen.getByText("Lucía M.")).toBeOnTheScreen();
    expect(screen.getByText("· 126 viajeros", { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it.each(VARIANTS)("%s: el autor sin perfil público lleva a /creadores/<id>", async (variant) => {
    await paint(
      {
        author: {
          kind: "profile",
          name: "Marta R.",
          profileLink: { username: null, profileId: PROFILE },
        },
      },
      variant,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Ver el perfil de Marta R." }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/creadores/${PROFILE}`);
  });

  it("sin enlace (planes de la app, cuenta borrada) el autor no es un botón", async () => {
    await paint({ author: { kind: "app", name: "TravelTrovel", profileLink: null } });
    expect(screen.queryByRole("button", { name: /Ver el perfil/ })).toBeNull();
  });

  it.each(VARIANTS)(
    "%s: la tarjeta dice su nota, sus viajeros y la insignia, y sus botones no van dentro de ella",
    async (variant) => {
      const onPress = await paint(
        {
          verified: true,
          rating: { average: 4.86, count: 12 },
          author: {
            kind: "profile",
            name: "Marta R.",
            profileLink: { username: null, profileId: PROFILE },
          },
        },
        variant,
      );
      const card = screen.getByRole("button", {
        name: "Lisboa en 3 días, 3 días, valoración 4,9, 126 viajeros, Plan probado",
      });
      await fireEvent.press(card);
      // Lo que ya dice la tarjeta no se vuelve a leer: el título y «· 4,9 · 126 viajeros».
      for (const text of ["Lisboa en 3 días", "· 4,9 · 126 viajeros"]) {
        expect(
          isHiddenFromAccessibility(screen.getByText(text, { includeHiddenElements: true })),
        ).toBe(true);
      }
      expect(onPress).toHaveBeenCalledTimes(1);
      // Un botón dentro de otro no vale en la web ni para el lector de pantalla.
      for (const name of ["Ver el perfil de Marta R.", "Plan probado. Qué significa"]) {
        const inner = screen.getByRole("button", { name });
        expect(within(card).queryByRole("button", { name })).toBeNull();
        let node = inner.parent;
        while (node !== null) {
          expect(node).not.toBe(card);
          node = node.parent;
        }
      }
    },
  );
});
